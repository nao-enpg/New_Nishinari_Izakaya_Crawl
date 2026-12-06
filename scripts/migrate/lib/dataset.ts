// 旧 DB の書き出しを、移行データにする（工程計画 P2-3）。
//
// 移行データは新しいスキーマ（F2 で決める）に依らない中間の形で、取り込み（P2-4、F2）がこれを D1 に入れる。
// 決まっていること（plan.md 第0章・P2、legacy/data.md、差分台帳）
// - 店・旅程表・ユーザー・お気に入りの番号と作成日時は引き継ぐ。欠番は再利用しない。
// - Google 由来の列とパスワードの列は移さない（書き出しの時点で除いている）。
// - 旅程表の店の並び順は、row_order の順に 0, 1, 2… と振り直す（NULL は最後、同じ値と NULL どうしは id 順）。
// - 公開設定の NULL は非公開にする。お気に入りと店のタグの重複は1件にまとめる。
// - Google アカウントの ID（authentications.uid）を users.googleSub にする（F3 の紐付けに使う）。
// まだ決まっていないこと（ここでは値を変えずに移し、警告だけ出す）
// - 旅程表名が空のもの（D-015）、同じ店を同じ旅程表に重ねたもの（D-014）、同じ名前のタグ
//
// レポート（DatasetReport）は件数と番号だけで、名前やメールアドレスを入れない（ログに出してよい）。

import { extractCid } from "./google-maps-url.ts";
import type { LegacyExport, LegacyTable } from "./legacy-export.ts";

export type Dataset = {
  users: {
    id: number;
    name: string;
    email: string;
    googleSub: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
  tags: { id: number; name: string; sortOrder: number; createdAt: string; updatedAt: string }[];
  izakayas: {
    id: number;
    name: string;
    description: string | null;
    /** 旧「Google Mapで見る」の URL。DB には入れない（C-004・FR-006）。店の確認のテーブルで、Nao が確かめるリンクに使う */
    legacyUrl: string | null;
    /** place_id の照合（pnpm migrate:places）に使う。DB には入れない（FR-006） */
    cid: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
  izakayaTags: { izakayaId: number; tagId: number }[];
  plans: {
    id: number;
    userId: number;
    name: string | null;
    isPublic: boolean;
    description: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
  planItems: { id: number; planId: number; izakayaId: number; position: number; createdAt: string; updatedAt: string }[];
  favorites: { id: number; userId: number; izakayaId: number; createdAt: string }[];
};

type NextIdTable = "users" | "izakayas" | "tags" | "plans" | "planItems" | "favorites";

export type DatasetReport = {
  source: Record<Exclude<LegacyTable, "sequences">, number>;
  output: Record<keyof Dataset, number>;
  /** 移さなかった行の数（理由ごと） */
  dropped: Record<string, number>;
  /** 値を補ったり直したりした行の数（理由ごと） */
  adjusted: Record<string, number>;
  /** 新しい行の番号の振り始め（旧番号の最大値とシーケンスの値の大きい方 + 1） */
  nextIds: Record<NextIdTable, number>;
  /** 確認が要ること（番号だけ） */
  warnings: string[];
};

export function buildDataset(src: LegacyExport): { dataset: Dataset; report: DatasetReport } {
  const dropped: Record<string, number> = {};
  const adjusted: Record<string, number> = {};
  const warnings: string[] = [];
  const count = (map: Record<string, number>, key: string, n = 1) => {
    if (n > 0) map[key] = (map[key] ?? 0) + n;
  };

  // --- users と Google アカウントの ID ---
  const userIds = new Set(src.users.map((u) => u.id));
  const subByUser = new Map<number, string>();
  const userBySub = new Map<string, number>();
  for (const a of byId(src.authentications)) {
    if (!userIds.has(a.user_id)) {
      count(dropped, "authentications: ユーザーが存在しない");
      continue;
    }
    if (a.provider.toLowerCase() !== "google") {
      count(dropped, "authentications: Google 以外");
      warnings.push(`authentications ${a.id}: provider が google ではない`);
      continue;
    }
    if (!/^\d+$/.test(a.uid)) warnings.push(`authentications ${a.id}: uid が数字だけではない`);
    const owner = userBySub.get(a.uid);
    if (owner === a.user_id) {
      count(dropped, "authentications: 同じユーザーに同じ Google アカウントの重複");
    } else if (owner !== undefined) {
      count(dropped, "authentications: 別のユーザーと同じ Google アカウント");
      warnings.push(`authentications ${a.id}: ユーザー ${owner} と同じ Google アカウント（ユーザー ${a.user_id} には紐付けない）`);
    } else if (subByUser.has(a.user_id)) {
      count(dropped, "authentications: 1人に2つ目以降の Google アカウント");
      warnings.push(`ユーザー ${a.user_id}: Google アカウントが複数ある（authentications ${a.id} は使わない）`);
    } else {
      subByUser.set(a.user_id, a.uid);
      userBySub.set(a.uid, a.user_id);
    }
  }
  const users = byId(src.users).map((u) => {
    const googleSub = subByUser.get(u.id) ?? null;
    if (googleSub === null) warnings.push(`ユーザー ${u.id}: Google アカウントの ID が無い（新しいログインと紐付けられない）`);
    if (u.name.trim() === "") warnings.push(`ユーザー ${u.id}: 名前が空`);
    return { id: u.id, name: u.name, email: u.email, googleSub, createdAt: u.created_at, updatedAt: u.updated_at };
  });

  // --- tags（表示順は旧番号の順） ---
  const tagByName = new Map<string, number>();
  const tags = byId(src.tags).map((t, sortOrder) => {
    const name = t.name.trim();
    if (name !== t.name) count(adjusted, "tags: 名前の前後の空白を除いた");
    const same = tagByName.get(name);
    if (same !== undefined) warnings.push(`タグ ${t.id}: タグ ${same} と同じ名前（前後の空白を除くと）`);
    else tagByName.set(name, t.id);
    return { id: t.id, name, sortOrder, createdAt: t.created_at, updatedAt: t.updated_at };
  });

  // --- izakayas ---
  const izakayas = byId(src.izakayas).map((z) => {
    const raw = z.name ?? "";
    const name = raw.trim();
    if (name !== raw) count(adjusted, "izakayas: 店名の前後の空白を除いた");
    if (name === "") warnings.push(`店 ${z.id}: 店名が空`);
    const description = blankToNull(z.description);
    if (z.description !== null && description === null) count(adjusted, "izakayas: 空の紹介文を NULL にした");
    const legacyUrl = blankToNull(z.url);
    const cid = legacyUrl ? extractCid(legacyUrl) : null;
    if (cid === null) warnings.push(`店 ${z.id}: URL から CID を取り出せない`);
    return { id: z.id, name, description, legacyUrl, cid, createdAt: z.created_at, updatedAt: z.updated_at };
  });
  const izakayaIds = new Set(izakayas.map((z) => z.id));
  const tagIds = new Set(tags.map((t) => t.id));

  // --- izakaya_tags（重複を除く） ---
  const tagPairs = new Set<string>();
  const izakayaTags: Dataset["izakayaTags"] = [];
  for (const r of byId(src.izakaya_tags)) {
    if (!izakayaIds.has(r.izakaya_id) || !tagIds.has(r.tag_id)) {
      count(dropped, "izakaya_tags: 店かタグが存在しない");
      continue;
    }
    const key = `${r.izakaya_id}:${r.tag_id}`;
    if (tagPairs.has(key)) {
      count(dropped, "izakaya_tags: 同じ店とタグの組の重複");
      continue;
    }
    tagPairs.add(key);
    izakayaTags.push({ izakayaId: r.izakaya_id, tagId: r.tag_id });
  }
  izakayaTags.sort((a, b) => a.izakayaId - b.izakayaId || a.tagId - b.tagId);

  // --- plans ---
  const plans: Dataset["plans"] = [];
  for (const p of byId(src.plans)) {
    if (!userIds.has(p.user_id)) {
      count(dropped, "plans: ユーザーが存在しない");
      warnings.push(`旅程表 ${p.id}: ユーザー ${p.user_id} が存在しない（移さない）`);
      continue;
    }
    if (p.public === null) count(adjusted, "plans: 公開設定の NULL を非公開にした");
    if (p.name === null || p.name.trim() === "") warnings.push(`旅程表 ${p.id}: 名前が空（D-015）`);
    plans.push({
      id: p.id,
      userId: p.user_id,
      name: p.name,
      isPublic: p.public ?? false,
      description: p.description,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    });
  }
  const planIds = new Set(plans.map((p) => p.id));

  // --- izakaya_plans → planItems（並び順を振り直す） ---
  const itemsByPlan = new Map<number, LegacyExport["izakaya_plans"]>();
  for (const r of src.izakaya_plans) {
    if (!planIds.has(r.plan_id) || !izakayaIds.has(r.izakaya_id)) {
      count(dropped, "izakaya_plans: 旅程表か店が存在しない");
      continue;
    }
    itemsByPlan.set(r.plan_id, [...(itemsByPlan.get(r.plan_id) ?? []), r]);
  }
  const planItems: Dataset["planItems"] = [];
  for (const [planId, rows] of [...itemsByPlan].sort((a, b) => a[0] - b[0])) {
    count(adjusted, "izakaya_plans: row_order が NULL（最後に id 順で並べた）", rows.filter((r) => r.row_order === null).length);
    const values = rows.flatMap((r) => (r.row_order === null ? [] : [r.row_order]));
    const tied = values.filter((v) => values.indexOf(v) !== values.lastIndexOf(v)).length;
    count(adjusted, "izakaya_plans: row_order が同じ値（id 順で並べた）", tied);
    const izakayaCounts = new Map<number, number>();
    for (const r of rows) izakayaCounts.set(r.izakaya_id, (izakayaCounts.get(r.izakaya_id) ?? 0) + 1);
    for (const [izakayaId, n] of izakayaCounts) {
      if (n > 1) warnings.push(`旅程表 ${planId}: 店 ${izakayaId} が ${n} 回入っている（D-014。そのまま移す）`);
    }
    [...rows]
      .sort((a, b) => compareRowOrder(a.row_order, b.row_order) || a.id - b.id)
      .forEach((r, position) =>
        planItems.push({
          id: r.id,
          planId,
          izakayaId: r.izakaya_id,
          position,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        }),
      );
  }

  // --- favorites（重複を除く） ---
  const favoritePairs = new Set<string>();
  const favorites: Dataset["favorites"] = [];
  for (const f of byId(src.favorites)) {
    if (!userIds.has(f.user_id) || !izakayaIds.has(f.izakaya_id)) {
      count(dropped, "favorites: ユーザーか店が存在しない");
      continue;
    }
    const key = `${f.user_id}:${f.izakaya_id}`;
    if (favoritePairs.has(key)) {
      count(dropped, "favorites: 同じユーザーと店の組の重複（最初の1件を残した）");
      continue;
    }
    favoritePairs.add(key);
    favorites.push({ id: f.id, userId: f.user_id, izakayaId: f.izakaya_id, createdAt: f.created_at });
  }

  const sequence = new Map(src.sequences.map((s) => [s.table_name, s.last_value ?? 0]));
  const nextId = (table: Exclude<LegacyTable, "sequences">) =>
    Math.max(sequence.get(table) ?? 0, ...src[table].map((r) => r.id), 0) + 1;

  const dataset: Dataset = { users, tags, izakayas, izakayaTags, plans, planItems, favorites };
  const report: DatasetReport = {
    source: {
      izakayas: src.izakayas.length,
      tags: src.tags.length,
      izakaya_tags: src.izakaya_tags.length,
      users: src.users.length,
      authentications: src.authentications.length,
      plans: src.plans.length,
      izakaya_plans: src.izakaya_plans.length,
      favorites: src.favorites.length,
    },
    output: Object.fromEntries(Object.entries(dataset).map(([k, v]) => [k, v.length])) as DatasetReport["output"],
    dropped,
    adjusted,
    nextIds: {
      users: nextId("users"),
      izakayas: nextId("izakayas"),
      tags: nextId("tags"),
      plans: nextId("plans"),
      planItems: nextId("izakaya_plans"),
      favorites: nextId("favorites"),
    },
    warnings,
  };
  return { dataset, report };
}

/** レポートを読みやすい文字列にする（名前やメールアドレスは含まない） */
export function formatReport(report: DatasetReport): string {
  const lines = ["件数（旧 DB → 移行データ）"];
  const pairs: [string, keyof Dataset][] = [
    ["users", "users"],
    ["tags", "tags"],
    ["izakayas", "izakayas"],
    ["izakaya_tags", "izakayaTags"],
    ["plans", "plans"],
    ["izakaya_plans", "planItems"],
    ["favorites", "favorites"],
  ];
  for (const [from, to] of pairs) {
    lines.push(`  ${from.padEnd(16)} ${String(report.source[from as keyof DatasetReport["source"]]).padStart(5)} → ${report.output[to]}`);
  }
  lines.push(`  authentications  ${String(report.source.authentications).padStart(5)} → users.googleSub`);
  const section = (title: string, map: Record<string, number>) => {
    const entries = Object.entries(map);
    lines.push(title + (entries.length === 0 ? ": なし" : ""));
    for (const [k, v] of entries) lines.push(`  ${k}: ${v}`);
  };
  section("移さなかった行", report.dropped);
  section("直した行", report.adjusted);
  lines.push("新しい番号の振り始め");
  for (const [k, v] of Object.entries(report.nextIds)) lines.push(`  ${k}: ${v}`);
  lines.push(`確認が要ること${report.warnings.length === 0 ? ": なし" : ""}`);
  for (const w of report.warnings) lines.push(`  ${w}`);
  return lines.join("\n");
}

function byId<T extends { id: number }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => a.id - b.id);
}

function blankToNull(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** 現行（ranked-model）と同じく、NULL は最後 */
function compareRowOrder(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}
