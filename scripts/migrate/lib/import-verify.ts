// 取り込みの後の突き合わせと、読むだけの問い合わせ（specs/002-data-migration の research.md R-06・R-07、spec の FR-021・FR-022、
// contracts/migrate-import.md の「流れ」の 4・5 と「--check」）。
//
// - 問い合わせは読むだけで、番号・数・DB の印（と、当たった行を調べるときの作成日時）だけを返す。
//   名前・紹介文・メールアドレス・Google アカウントの ID・place_id の値は SELECT しない。
// - 突き合わせは、移行データの行が DB に同じ形（番号と関連と並び順）であるかを、テーブルごとに「一致・不一致」で出す。
//   移行データに無い DB の行（取り込みの後に新しいサイトで作った行）は、数だけを出し、不一致にしない。
// - 旧 DB の件数との差が、移さなかった行（理由ごと）の数と同じであることも示す（spec の Edge Cases）。
//
// workerd のテスト（test/db/import.test.ts）からも読むので、Node の部品も外の部品も読み込まない。

import { fromLegacyTimestamp } from "../../../app/lib/db-datetime.ts";
import type { Dataset, DatasetReport, LegacySourceTable } from "./dataset-types.ts";

type Query<K extends string> = { readonly key: K; readonly sql: string };

// ---- 突き合わせの問い合わせ ----

export type VerifyKey = "tags" | "izakayas" | "users" | "plans" | "izakaya_tags" | "plan_items" | "favorites" | "db_meta";

const MARKER_SQL = `SELECT "value" FROM "db_meta" WHERE "key" = 'dataset'`;

export const VERIFY_QUERIES: readonly Query<VerifyKey>[] = [
  { key: "tags", sql: 'SELECT "id" FROM "tags" ORDER BY "id"' },
  { key: "izakayas", sql: 'SELECT "id" FROM "izakayas" ORDER BY "id"' },
  { key: "users", sql: 'SELECT "id" FROM "users" ORDER BY "id"' },
  { key: "plans", sql: 'SELECT "id", "user_id", "is_public" FROM "plans" ORDER BY "id"' },
  { key: "izakaya_tags", sql: 'SELECT "izakaya_id", "tag_id" FROM "izakaya_tags" ORDER BY "izakaya_id", "tag_id"' },
  { key: "plan_items", sql: 'SELECT "id", "plan_id", "izakaya_id", "position" FROM "plan_items" ORDER BY "id"' },
  { key: "favorites", sql: 'SELECT "id", "user_id", "izakaya_id" FROM "favorites" ORDER BY "id"' },
  { key: "db_meta", sql: MARKER_SQL },
];

export type VerifySnapshot = {
  tags: number[];
  izakayas: number[];
  users: number[];
  plans: { id: number; userId: number; isPublic: boolean }[];
  izakayaTags: { izakayaId: number; tagId: number }[];
  planItems: { id: number; planId: number; izakayaId: number; position: number }[];
  favorites: { id: number; userId: number; izakayaId: number }[];
  marker: string | null;
};

class ShapeError extends Error {
  constructor() {
    super("突き合わせの結果の形が違う");
  }
}

function int(row: unknown, column: string): number {
  const value = (row as Record<string, unknown> | null)?.[column];
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new ShapeError();
  return value;
}

/** VERIFY_QUERIES の順の結果の行を読む（形が違えば、値を出さずに止める） */
export function parseVerifyRows(results: readonly unknown[][]): VerifySnapshot {
  if (results.length !== VERIFY_QUERIES.length) throw new ShapeError();
  const at = (key: VerifyKey) => results[VERIFY_QUERIES.findIndex((q) => q.key === key)]!;
  const ids = (key: VerifyKey) => at(key).map((r) => int(r, "id"));
  const markerRows = at("db_meta");
  const markerValue = (markerRows[0] as { value?: unknown } | undefined)?.value;
  if (markerRows.length > 1 || (markerRows.length === 1 && typeof markerValue !== "string")) throw new ShapeError();
  return {
    tags: ids("tags"),
    izakayas: ids("izakayas"),
    users: ids("users"),
    plans: at("plans").map((r) => {
      const isPublic = int(r, "is_public");
      if (isPublic !== 0 && isPublic !== 1) throw new ShapeError();
      return { id: int(r, "id"), userId: int(r, "user_id"), isPublic: isPublic === 1 };
    }),
    izakayaTags: at("izakaya_tags").map((r) => ({ izakayaId: int(r, "izakaya_id"), tagId: int(r, "tag_id") })),
    planItems: at("plan_items").map((r) => ({
      id: int(r, "id"),
      planId: int(r, "plan_id"),
      izakayaId: int(r, "izakaya_id"),
      position: int(r, "position"),
    })),
    favorites: at("favorites").map((r) => ({ id: int(r, "id"), userId: int(r, "user_id"), izakayaId: int(r, "izakaya_id") })),
    marker: markerRows.length === 0 ? null : (markerValue as string),
  };
}

// ---- 突き合わせ ----

/** 合わない行の番号を、画面に出す数の上限 */
const MISMATCH_LIMIT = 20;

export type VerifyItem = {
  label: string;
  /** 移行データの行の数 */
  expected: number;
  /** 移行データの行のうち、DB に同じ形であった数 */
  found: number;
  /** 移行データに無い DB の行の数（不一致にしない） */
  extra: number;
  /** 合わなかった行（番号か組。最大 20） */
  mismatch: string[];
  /** 合わなかった行の数 */
  mismatchCount: number;
  ok: boolean;
};

export type SourceItem = { table: LegacySourceTable; source: number; dropped: number; output: number; ok: boolean };

export type VerifyResult = {
  ok: boolean;
  items: VerifyItem[];
  marker: { expected: string; actual: string | null; ok: boolean };
  source: SourceItem[];
};

export type VerifyInput = {
  data: { dataset: Dataset; report: DatasetReport };
  snapshot: VerifySnapshot;
  /** DB にあるべき印（既定は migration） */
  marker?: string;
};

function compare<K>(
  label: string,
  expected: readonly { key: K; name: string; value: string }[],
  actual: ReadonlyMap<K, string>,
): VerifyItem {
  const expectedKeys = new Set(expected.map((e) => e.key));
  const misses = expected.filter((e) => actual.get(e.key) !== e.value);
  const extra = [...actual.keys()].filter((k) => !expectedKeys.has(k)).length;
  return {
    label,
    expected: expected.length,
    found: expected.length - misses.length,
    extra,
    mismatch: misses.slice(0, MISMATCH_LIMIT).map((m) => m.name),
    mismatchCount: misses.length,
    ok: misses.length === 0,
  };
}

const SOURCE_TABLES: readonly LegacySourceTable[] = [
  "tags",
  "izakayas",
  "users",
  "authentications",
  "plans",
  "izakaya_tags",
  "izakaya_plans",
  "favorites",
];

export function verifyImport(input: VerifyInput): VerifyResult {
  const { dataset: d, report } = input.data;
  const s = input.snapshot;
  const idSet = (ids: readonly number[]) => new Map(ids.map((id) => [id, ""] as const));
  const idRows = (rows: readonly { id: number }[]) => rows.map((r) => ({ key: r.id, name: String(r.id), value: "" }));

  const items: VerifyItem[] = [
    compare("タグ", idRows(d.tags), idSet(s.tags)),
    compare("店", idRows(d.izakayas), idSet(s.izakayas)),
    compare("ユーザー", idRows(d.users), idSet(s.users)),
    compare(
      "旅程表（持ち主・公開設定）",
      d.plans.map((p) => ({ key: p.id, name: String(p.id), value: `${p.userId}:${p.isPublic}` })),
      new Map(s.plans.map((p) => [p.id, `${p.userId}:${p.isPublic}`] as const)),
    ),
    compare(
      "店とタグの組",
      d.izakayaTags.map((t) => ({ key: `${t.izakayaId}:${t.tagId}`, name: `店 ${t.izakayaId}・タグ ${t.tagId}`, value: "" })),
      new Map(s.izakayaTags.map((t) => [`${t.izakayaId}:${t.tagId}`, ""] as const)),
    ),
    compare(
      "旅程表の店（旅程表・店・並び順）",
      d.planItems.map((i) => ({ key: i.id, name: String(i.id), value: `${i.planId}:${i.izakayaId}:${i.position}` })),
      new Map(s.planItems.map((i) => [i.id, `${i.planId}:${i.izakayaId}:${i.position}`] as const)),
    ),
    compare(
      "お気に入り（ユーザー・店）",
      d.favorites.map((f) => ({ key: f.id, name: String(f.id), value: `${f.userId}:${f.izakayaId}` })),
      new Map(s.favorites.map((f) => [f.id, `${f.userId}:${f.izakayaId}`] as const)),
    ),
  ];

  const expectedMarker = input.marker ?? "migration";
  const marker = { expected: expectedMarker, actual: s.marker, ok: s.marker === expectedMarker };

  const output: Record<LegacySourceTable, number> = {
    tags: d.tags.length,
    izakayas: d.izakayas.length,
    users: d.users.length,
    authentications: d.users.filter((u) => u.googleSub !== null).length,
    plans: d.plans.length,
    izakaya_tags: d.izakayaTags.length,
    izakaya_plans: d.planItems.length,
    favorites: d.favorites.length,
  };
  const source = SOURCE_TABLES.map((table) => {
    const dropped = Object.entries(report.dropped)
      .filter(([reason]) => reason.startsWith(`${table}: `))
      .reduce((sum, [, n]) => sum + n, 0);
    const from = report.source[table];
    return { table, source: from, dropped, output: output[table], ok: from - dropped === output[table] };
  });

  return { ok: items.every((i) => i.ok) && marker.ok && source.every((x) => x.ok), items, marker, source };
}

/** 画面に出す行（件数・番号・合否だけ） */
export function formatVerify(result: VerifyResult): string[] {
  const lines = ["== 突き合わせ"];
  const width = Math.max(...result.items.map((i) => displayWidth(i.label)));
  for (const item of result.items) {
    let verdict = item.ok ? "一致" : `不一致（番号: ${item.mismatch.join(", ")}${item.mismatchCount > item.mismatch.length ? ` ほか ${item.mismatchCount - item.mismatch.length} 件` : ""}）`;
    if (item.extra > 0) verdict += `（移行データに無い行 ${item.extra}）`;
    lines.push(`   ${item.label}${" ".repeat(width - displayWidth(item.label) + 2)}移行データ ${item.expected}  DB ${item.found}  ${verdict}`);
  }
  const m = result.marker;
  lines.push(`   DB の印: ${m.actual ?? "なし"}  ${m.ok ? "一致" : `不一致（${m.expected} のはず）`}`);
  lines.push("   旧 DB の件数との差（移さなかった行の数と合うか）");
  for (const x of result.source) {
    lines.push(
      `     ${x.table.padEnd(16)} 旧 DB ${x.source} − 移さなかった ${x.dropped} = 移行データ ${x.output}  ${x.ok ? "一致" : "不一致"}`,
    );
  }
  lines.push(`== 突き合わせの結果: ${result.ok ? "すべて一致" : "不一致あり"}`);
  return lines;
}

/** 端末での幅（全角の文字を 2 と数える） */
function displayWidth(text: string): number {
  let width = 0;
  for (const ch of text) width += ch.codePointAt(0)! > 0xff ? 2 : 1;
  return width;
}

// ---- 件数（失敗の練習・--check） ----

/** 件数を数えるテーブル（突き合わせのテーブルと同じ） */
export type CountKey = VerifyKey;

export const COUNT_QUERIES: readonly Query<CountKey>[] = (
  ["tags", "izakayas", "users", "plans", "izakaya_tags", "plan_items", "favorites", "db_meta"] as const
).map((t) => ({ key: t, sql: `SELECT count(*) AS "n" FROM "${t}"` }));

/** 件数の結果を読む（COUNT_QUERIES の順） */
export function parseCounts(results: readonly unknown[][]): Record<CountKey, number> {
  if (results.length !== COUNT_QUERIES.length) throw new ShapeError();
  return Object.fromEntries(COUNT_QUERIES.map((q, i) => [q.key, int(results[i]![0], "n")])) as Record<CountKey, number>;
}

// ---- --check ----

export type CheckKey = CountKey | "foreign_key_check" | "sqlite_sequence" | "marker" | "located_missing" | "place_id_problems";

export const CHECK_QUERIES: readonly Query<CheckKey>[] = [
  ...COUNT_QUERIES,
  { key: "foreign_key_check", sql: 'SELECT count(*) AS "n" FROM pragma_foreign_key_check' },
  { key: "sqlite_sequence", sql: 'SELECT count(*) AS "n" FROM "sqlite_sequence"' },
  { key: "marker", sql: MARKER_SQL },
  {
    key: "located_missing",
    sql: 'SELECT count(*) AS "n" FROM "izakayas" WHERE "place_id" IS NOT NULL AND "location_fetched_at" IS NULL',
  },
  { key: "place_id_problems", sql: 'SELECT "id" FROM "izakayas" WHERE "place_id_status" IS NOT NULL ORDER BY "id"' },
];

export type CheckResult = {
  counts: Record<CountKey, number>;
  foreignKeyViolations: number;
  sequenceRows: number;
  marker: string | null;
  locatedMissing: number;
  placeIdProblems: number[];
};

export function parseCheck(results: readonly unknown[][]): CheckResult {
  if (results.length !== CHECK_QUERIES.length) throw new ShapeError();
  const at = (key: CheckKey) => results[CHECK_QUERIES.findIndex((q) => q.key === key)]!;
  const n = (key: CheckKey) => int(at(key)[0], "n");
  const markerRows = at("marker");
  const markerValue = (markerRows[0] as { value?: unknown } | undefined)?.value;
  if (markerRows.length === 1 && typeof markerValue !== "string") throw new ShapeError();
  return {
    counts: parseCounts(COUNT_QUERIES.map((q) => at(q.key))),
    foreignKeyViolations: n("foreign_key_check"),
    sequenceRows: n("sqlite_sequence"),
    marker: markerRows.length === 0 ? null : (markerValue as string),
    locatedMissing: n("located_missing"),
    placeIdProblems: at("place_id_problems").map((r) => int(r, "id")),
  };
}

// ---- 取り込みが検査で止まったときに、当たった行を調べる ----

type DiagnoseTable = "tags" | "izakayas" | "users" | "plans" | "plan_items" | "favorites";
export type DiagnoseKey = DiagnoseTable | "sqlite_sequence";

const DIAGNOSE_TABLES: readonly { table: DiagnoseTable; rows: (d: Dataset) => readonly { id: number; createdAt: string }[] }[] = [
  { table: "tags", rows: (d) => d.tags },
  { table: "izakayas", rows: (d) => d.izakayas },
  { table: "users", rows: (d) => d.users },
  { table: "plans", rows: (d) => d.plans },
  { table: "plan_items", rows: (d) => d.planItems },
  { table: "favorites", rows: (d) => d.favorites },
];

export const DIAGNOSE_QUERIES: readonly Query<DiagnoseKey>[] = [
  ...DIAGNOSE_TABLES.map(({ table }) => ({ key: table, sql: `SELECT "id", "created_at" FROM "${table}" ORDER BY "id"` })),
  { key: "sqlite_sequence", sql: 'SELECT "name", "seq" FROM "sqlite_sequence"' },
];

/**
 * 検査の名前から、当たった行（「テーブル の 番号」）を返す（最大 20 と、残りの数）。
 * results は DIAGNOSE_QUERIES の順。形の違う行は読み飛ばす。
 */
export function guardHits(guard: string, results: readonly unknown[][], dataset: Dataset): string[] {
  const at = (key: DiagnoseKey) => results[DIAGNOSE_QUERIES.findIndex((q) => q.key === key)] ?? [];
  const dbRows = (table: DiagnoseTable) => {
    const map = new Map<number, string>();
    for (const r of at(table)) {
      const row = r as { id?: unknown; created_at?: unknown } | null;
      if (typeof row?.id === "number" && typeof row.created_at === "string") map.set(row.id, row.created_at);
    }
    return map;
  };
  const hits: string[] = [];
  if (guard === "ids_collide_with_new_rows") {
    for (const { table, rows } of DIAGNOSE_TABLES) {
      const db = dbRows(table);
      for (const r of rows(dataset)) {
        const created = db.get(r.id);
        if (created !== undefined && created !== fromLegacyTimestamp(r.createdAt)) hits.push(`${table} の ${r.id}`);
      }
    }
  } else if (guard === "deleted_rows_would_revive") {
    const seq = new Map<string, number>();
    for (const r of at("sqlite_sequence")) {
      const row = r as { name?: unknown; seq?: unknown } | null;
      if (typeof row?.name === "string" && typeof row.seq === "number") seq.set(row.name, row.seq);
    }
    for (const { table, rows } of DIAGNOSE_TABLES) {
      const db = dbRows(table);
      for (const r of rows(dataset)) if (!db.has(r.id) && r.id <= (seq.get(table) ?? 0)) hits.push(`${table} の ${r.id}`);
    }
  } else if (guard === "db_has_rows_without_marker") {
    for (const { table } of DIAGNOSE_TABLES) {
      const n = at(table).length;
      if (n > 0) hits.push(`${table} に ${n} 行`);
    }
  }
  if (hits.length <= MISMATCH_LIMIT) return hits;
  return [...hits.slice(0, MISMATCH_LIMIT), `ほか ${hits.length - MISMATCH_LIMIT} 件`];
}
