// 取り込みの書く前の確かめ（specs/002-data-migration の research.md R-06、spec の US1 の 6、FR-020・FR-022）。
//
// DB に触らずに、PC の上だけで、移行データ（dataset.json）とレポート（dataset-report.json）を確かめる。
// - 形（zod）: 項目と型、日時は旧 DB の書き出しの形（マイクロ秒まで、Z 付き）
// - 必須の値: 店名（空白だけも空とみなす）、ユーザーの Google アカウントの ID
// - 親の無い行、組の重複、旧番号の重複、Google アカウントの ID の重複
// - レポートとの食い違い: 件数、新しい番号の振り始め（旧番号の最大値より大きいこと）
// 外れたら、テーブルの名前・行（何件目か、旧番号、組）・理由だけを返す。値は返さない（zod のメッセージも使わない）。
// DB の状態に依る確かめ（ぶつかり・生き返り・DB の印）は、取り込みの SQL の中の検査で行う（import-sql.ts）。

import { z } from "zod";

import type { Dataset, DatasetReport } from "./dataset-types.ts";

export type Problem = { where: string; reason: string };

export type ValidateResult = { ok: true; dataset: Dataset; report: DatasetReport } | { ok: false; problems: Problem[] };

const LEGACY_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const time = z.string().regex(LEGACY_TIME);
const text = z.string();
const nullableText = z.string().nullable();

const datasetSchema = z.object({
  users: z.array(
    z.object({ id, name: text, email: text, googleSub: nullableText, createdAt: time, updatedAt: time }),
  ),
  tags: z.array(z.object({ id, name: text, sortOrder: z.number().int(), createdAt: time, updatedAt: time })),
  izakayas: z.array(
    z.object({
      id,
      name: text,
      description: nullableText,
      legacyUrl: nullableText,
      cid: nullableText,
      createdAt: time,
      updatedAt: time,
    }),
  ),
  izakayaTags: z.array(z.object({ izakayaId: id, tagId: id })),
  plans: z.array(
    z.object({
      id,
      userId: id,
      name: nullableText,
      isPublic: z.boolean(),
      description: nullableText,
      createdAt: time,
      updatedAt: time,
    }),
  ),
  planItems: z.array(
    z.object({ id, planId: id, izakayaId: id, position: z.number().int().nonnegative(), createdAt: time, updatedAt: time }),
  ),
  favorites: z.array(z.object({ id, userId: id, izakayaId: id, createdAt: time })),
}) satisfies z.ZodType<Dataset>;

const reportSchema = z.object({
  source: z.object({
    izakayas: count,
    tags: count,
    izakaya_tags: count,
    users: count,
    authentications: count,
    plans: count,
    izakaya_plans: count,
    favorites: count,
  }),
  output: z.object({
    users: count,
    tags: count,
    izakayas: count,
    izakayaTags: count,
    plans: count,
    planItems: count,
    favorites: count,
  }),
  dropped: z.record(z.string(), count),
  adjusted: z.record(z.string(), count),
  nextIds: z.object({ users: id, izakayas: id, tags: id, plans: id, planItems: id, favorites: id }),
  warnings: z.array(z.string()),
}) satisfies z.ZodType<DatasetReport>;

/** 移行データのキーと、画面に出すテーブルの名前（DB の名前）と日本語の名前 */
const TABLES = {
  users: { table: "users", label: "ユーザー" },
  tags: { table: "tags", label: "タグ" },
  izakayas: { table: "izakayas", label: "店" },
  izakayaTags: { table: "izakaya_tags", label: "店とタグの組" },
  plans: { table: "plans", label: "旅程表" },
  planItems: { table: "plan_items", label: "旅程表の店" },
  favorites: { table: "favorites", label: "お気に入り" },
} as const satisfies Record<keyof Dataset, { table: string; label: string }>;

export function validateDataInput(datasetInput: unknown, reportInput: unknown): ValidateResult {
  const problems: Problem[] = [];
  const dataset = datasetSchema.safeParse(datasetInput);
  if (!dataset.success) problems.push(...dataset.error.issues.map(datasetShapeProblem));
  const report = reportSchema.safeParse(reportInput);
  if (!report.success) {
    for (const issue of report.error.issues) {
      const path = issue.path.map(String).join(".");
      problems.push({ where: "dataset-report", reason: `${path === "" ? "全体" : path} の形が違う` });
    }
  }
  if (!dataset.success || !report.success) return { ok: false, problems: dedupe(problems) };

  const d = dataset.data;
  problems.push(...checkValues(d), ...checkReport(d, report.data));
  return problems.length === 0 ? { ok: true, dataset: d, report: report.data } : { ok: false, problems: dedupe(problems) };
}

export function formatProblems(problems: readonly Problem[]): string[] {
  return problems.map((p) => `${p.where}: ${p.reason}`);
}

function datasetShapeProblem(issue: z.core.$ZodIssue): Problem {
  const [key, index, ...rest] = issue.path;
  const table = typeof key === "string" && key in TABLES ? TABLES[key as keyof Dataset].table : undefined;
  if (table === undefined) return { where: "移行データ", reason: "形が違う" };
  if (typeof index !== "number") return { where: table, reason: "形が違う" };
  const where = `${table} の ${index + 1} 件目`;
  return rest.length === 0 ? { where, reason: "形が違う" } : { where, reason: `${rest.map(String).join(".")} の形が違う` };
}

function checkValues(d: Dataset): Problem[] {
  const problems: Problem[] = [];
  const add = (table: string, row: number | string, reason: string) => problems.push({ where: `${table} の ${row}`, reason });

  // 旧番号の重複
  for (const key of ["users", "tags", "izakayas", "plans", "planItems", "favorites"] as const) {
    const seen = new Set<number>();
    for (const row of d[key]) {
      if (seen.has(row.id)) add(TABLES[key].table, row.id, "番号の重複");
      seen.add(row.id);
    }
  }

  // 必須の値
  for (const s of d.izakayas) if (s.name.trim() === "") add("izakayas", s.id, "店名が空");
  const subs = new Set<string>();
  for (const u of d.users) {
    if (u.googleSub === null || u.googleSub.trim() === "") {
      add("users", u.id, "Google アカウントの ID が無い");
    } else {
      if (subs.has(u.googleSub)) add("users", u.id, "Google アカウントの ID の重複");
      subs.add(u.googleSub);
    }
  }

  // 親の無い行と組の重複
  const users = new Set(d.users.map((u) => u.id));
  const tags = new Set(d.tags.map((t) => t.id));
  const shops = new Set(d.izakayas.map((s) => s.id));
  const plans = new Set(d.plans.map((p) => p.id));

  const pairs = new Set<string>();
  for (const t of d.izakayaTags) {
    const row = `店 ${t.izakayaId}・タグ ${t.tagId}`;
    if (!shops.has(t.izakayaId)) add("izakaya_tags", row, "店が無い");
    if (!tags.has(t.tagId)) add("izakaya_tags", row, "タグが無い");
    if (pairs.has(row)) add("izakaya_tags", row, "組の重複");
    pairs.add(row);
  }
  for (const p of d.plans) if (!users.has(p.userId)) add("plans", p.id, "ユーザーが無い");
  for (const i of d.planItems) {
    if (!plans.has(i.planId)) add("plan_items", i.id, "旅程表が無い");
    if (!shops.has(i.izakayaId)) add("plan_items", i.id, "店が無い");
  }
  const favorites = new Set<string>();
  for (const f of d.favorites) {
    if (!users.has(f.userId)) add("favorites", f.id, "ユーザーが無い");
    if (!shops.has(f.izakayaId)) add("favorites", f.id, "店が無い");
    const pair = `${f.userId}:${f.izakayaId}`;
    if (favorites.has(pair)) add("favorites", f.id, "同じユーザーと店の組の重複");
    favorites.add(pair);
  }
  return problems;
}

function checkReport(d: Dataset, r: DatasetReport): Problem[] {
  const problems: Problem[] = [];
  for (const key of Object.keys(TABLES) as (keyof Dataset)[]) {
    if (r.output[key] !== d[key].length) {
      problems.push({ where: "dataset-report", reason: `${TABLES[key].label}の件数が移行データと違う` });
    }
  }
  for (const key of ["users", "tags", "izakayas", "plans", "planItems", "favorites"] as const) {
    const maxId = Math.max(0, ...d[key].map((row) => row.id));
    if (r.nextIds[key] <= maxId) {
      problems.push({ where: "dataset-report", reason: `${TABLES[key].label}の新しい番号の振り始めが、旧番号の最大値以下` });
    }
  }
  return problems;
}

function dedupe(problems: Problem[]): Problem[] {
  const seen = new Set<string>();
  return problems.filter((p) => {
    const key = `${p.where}\u0000${p.reason}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
