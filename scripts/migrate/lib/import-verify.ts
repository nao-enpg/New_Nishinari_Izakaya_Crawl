// 取り込みの後の突き合わせと、読むだけの問い合わせ（specs/002-data-migration の research.md R-06・R-07、spec の FR-021・FR-022、
// contracts/migrate-import.md の「流れ」の 4・5 と「--check」）。
//
// - 問い合わせは読むだけで、番号・数・DB の印（と、当たった行を調べるときの作成日時）だけを返す。
//   名前・紹介文・メールアドレス・Google アカウントの ID は SELECT しない。
//   place_id は、店の確認のテーブル（--places）の突き合わせと、検査で止まったときの調べでだけ SELECT して手元で比べる
//   （research.md R-07。突き合わせでは sheet_place_id だけを読み、place_id の列は「空かどうか」だけを読む）。
//   タグの名前も、検査で止まったときの調べでだけ読む。どの値も画面・ログ・ファイルに出さない。
// - 突き合わせは、移行データの行が DB に同じ形（番号と関連と並び順）であるかを、テーブルごとに「一致・不一致」で出す。
//   移行データに無い DB の行（取り込みの後に新しいサイトで作った行）は、数だけを出し、不一致にしない。
// - 旅程表と旅程表の店は、DB の更新日時が移行データより新しい行（新しいサイトで変えた行。取り込みは上書きしない。S-04）を、
//   値が違っても不一致にせず、数だけを出す（レビューの LOW-3）。
// - 旧 DB の件数との差が、移さなかった行（理由ごと）の数と同じであることも示す（spec の Edge Cases）。
//
// workerd のテスト（test/db/import.test.ts）からも読むので、Node の部品も外の部品も読み込まない。

import { fromLegacyTimestamp } from "../../../app/lib/db-datetime.ts";
import type { Dataset, DatasetReport, LegacySourceTable } from "./dataset-types.ts";
import type { PlacesSheet } from "./places-sheet.ts";

type Query<K extends string> = { readonly key: K; readonly sql: string };

// ---- 突き合わせの問い合わせ ----

export type VerifyKey = "tags" | "izakayas" | "users" | "plans" | "izakaya_tags" | "plan_items" | "favorites" | "db_meta";

const MARKER_SQL = `SELECT "value" FROM "db_meta" WHERE "key" = 'dataset'`;

export const VERIFY_QUERIES: readonly Query<VerifyKey>[] = [
  { key: "tags", sql: 'SELECT "id" FROM "tags" ORDER BY "id"' },
  { key: "izakayas", sql: 'SELECT "id" FROM "izakayas" ORDER BY "id"' },
  { key: "users", sql: 'SELECT "id" FROM "users" ORDER BY "id"' },
  { key: "plans", sql: 'SELECT "id", "user_id", "is_public", "updated_at" FROM "plans" ORDER BY "id"' },
  { key: "izakaya_tags", sql: 'SELECT "izakaya_id", "tag_id" FROM "izakaya_tags" ORDER BY "izakaya_id", "tag_id"' },
  { key: "plan_items", sql: 'SELECT "id", "plan_id", "izakaya_id", "position", "updated_at" FROM "plan_items" ORDER BY "id"' },
  { key: "favorites", sql: 'SELECT "id", "user_id", "izakaya_id" FROM "favorites" ORDER BY "id"' },
  { key: "db_meta", sql: MARKER_SQL },
];

export type VerifySnapshot = {
  tags: number[];
  izakayas: number[];
  users: number[];
  /** updatedAt は DB の形の文字列（新しいサイトで変えた行を見分ける） */
  plans: { id: number; userId: number; isPublic: boolean; updatedAt: string }[];
  izakayaTags: { izakayaId: number; tagId: number }[];
  planItems: { id: number; planId: number; izakayaId: number; position: number; updatedAt: string }[];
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

function str(row: unknown, column: string): string {
  const value = (row as Record<string, unknown> | null)?.[column];
  if (typeof value !== "string") throw new ShapeError();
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
      return { id: int(r, "id"), userId: int(r, "user_id"), isPublic: isPublic === 1, updatedAt: str(r, "updated_at") };
    }),
    izakayaTags: at("izakaya_tags").map((r) => ({ izakayaId: int(r, "izakaya_id"), tagId: int(r, "tag_id") })),
    planItems: at("plan_items").map((r) => ({
      id: int(r, "id"),
      planId: int(r, "plan_id"),
      izakayaId: int(r, "izakaya_id"),
      position: int(r, "position"),
      updatedAt: str(r, "updated_at"),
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
  /** 値は違うが、DB の更新日時が移行データより新しい行の数（新しいサイトで変えた行。不一致にしない） */
  changed: number;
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

/**
 * 移行データの行（key と、比べる値）と DB の行を比べる。changedOnSite が true の行（DB の更新日時が移行データより新しい行）は、
 * 値が違っても不一致にせず、changed に数える
 */
function compare<K>(
  label: string,
  expected: readonly { key: K; name: string; value: string; changedOnSite?: boolean }[],
  actual: ReadonlyMap<K, string>,
): VerifyItem {
  const expectedKeys = new Set(expected.map((e) => e.key));
  const differs = expected.filter((e) => actual.get(e.key) !== e.value);
  const changed = differs.filter((e) => actual.has(e.key) && e.changedOnSite === true);
  const misses = differs.filter((e) => !changed.includes(e));
  const extra = [...actual.keys()].filter((k) => !expectedKeys.has(k)).length;
  return {
    label,
    expected: expected.length,
    found: expected.length - misses.length,
    extra,
    changed: changed.length,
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
  // DB の更新日時が移行データより新しい行（取り込みが上書きしない行と同じ比べ方。import-sql.ts の upsert の WHERE）
  const newerOnSite = (dbRows: readonly { id: number; updatedAt: string }[]) => {
    const at = new Map(dbRows.map((r) => [r.id, r.updatedAt] as const));
    return (row: { id: number; updatedAt: string }) => {
      const db = at.get(row.id);
      return db !== undefined && db > fromLegacyTimestamp(row.updatedAt);
    };
  };
  const planChanged = newerOnSite(s.plans);
  const itemChanged = newerOnSite(s.planItems);

  const items: VerifyItem[] = [
    compare("タグ", idRows(d.tags), idSet(s.tags)),
    compare("店", idRows(d.izakayas), idSet(s.izakayas)),
    compare("ユーザー", idRows(d.users), idSet(s.users)),
    compare(
      "旅程表（持ち主・公開設定）",
      d.plans.map((p) => ({ key: p.id, name: String(p.id), value: `${p.userId}:${p.isPublic}`, changedOnSite: planChanged(p) })),
      new Map(s.plans.map((p) => [p.id, `${p.userId}:${p.isPublic}`] as const)),
    ),
    compare(
      "店とタグの組",
      d.izakayaTags.map((t) => ({ key: `${t.izakayaId}:${t.tagId}`, name: `店 ${t.izakayaId}・タグ ${t.tagId}`, value: "" })),
      new Map(s.izakayaTags.map((t) => [`${t.izakayaId}:${t.tagId}`, ""] as const)),
    ),
    compare(
      "旅程表の店（旅程表・店・並び順）",
      d.planItems.map((i) => ({
        key: i.id,
        name: String(i.id),
        value: `${i.planId}:${i.izakayaId}:${i.position}`,
        changedOnSite: itemChanged(i),
      })),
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
    if (item.changed > 0) verdict += `（新しいサイトで変えた行 ${item.changed}。上書きしていない）`;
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

// ---- 店の確認のテーブルとの突き合わせ（--places） ----

export const PLACES_VERIFY_QUERIES: readonly Query<"izakaya_places">[] = [
  {
    key: "izakaya_places",
    sql: 'SELECT "id", "hidden", "sheet_place_id", ("place_id" IS NULL) AS "no_place_id", ("place_id_status" IS NOT NULL) AS "problem" FROM "izakayas" ORDER BY "id"',
  },
];

export type PlacesSnapshot = {
  shops: { id: number; hidden: boolean; sheetPlaceId: string | null; hasPlaceId: boolean; problem: boolean }[];
};

function flag(row: unknown, column: string): boolean {
  const n = int(row, column);
  if (n !== 0 && n !== 1) throw new ShapeError();
  return n === 1;
}

/** PLACES_VERIFY_QUERIES の順の結果の行を読む（形が違えば、値を出さずに止める） */
export function parsePlacesRows(results: readonly unknown[][]): PlacesSnapshot {
  if (results.length !== PLACES_VERIFY_QUERIES.length) throw new ShapeError();
  return {
    shops: results[0]!.map((r) => {
      const sheetPlaceId = (r as Record<string, unknown> | null)?.["sheet_place_id"];
      if (sheetPlaceId !== null && typeof sheetPlaceId !== "string") throw new ShapeError();
      return { id: int(r, "id"), hidden: flag(r, "hidden"), sheetPlaceId, hasPlaceId: !flag(r, "no_place_id"), problem: flag(r, "problem") };
    }),
  };
}

export type PlacesVerifyResult = {
  ok: boolean;
  /** 店の数（テーブルの行の数と、テーブルに無くなった店を除いた DB の店の数） */
  shops: { old: number; added: number; actual: number; ok: boolean };
  /** テーブルの行ごとの確かめ（旧番号の店の place_id と非表示、新しい店があって非表示が合うか） */
  items: VerifyItem[];
  /** テーブルの数（place_id を決めた・なし・未定・非表示） */
  counts: { placeId: number; none: number; undecided: number; hidden: number };
  /** テーブルに無くなった店の番号（非表示にしたはずの店） */
  disappeared: number[];
  /** テーブルに無くなったのに、表示されたままの店の番号 */
  disappearedVisible: number[];
  /** place_id の確認で問題のある店の番号 */
  problemShops: number[];
};

/**
 * 店の確認のテーブルと DB を比べる（FR-021・FR-025・FR-050）。
 * - 旧番号の行: DB に店があり、非表示がテーブルのとおり。place_id を決めた行は sheet_place_id がテーブルの値（「なし」なら
 *   sheet_place_id も place_id も空）。place_id は定期の処理が置き換えることがあるので比べない。未定の行は place_id を見ない。
 * - 新しい店の行: テーブルの旧番号の店でない DB の店に、sheet_place_id がその値の店があり、非表示がテーブルのとおり。
 * - テーブルに無くなった店（番号がテーブルに無く、sheet_place_id が新しい店の行に無い店）は、非表示であること。
 */
export function verifyPlaces(input: { sheet: PlacesSheet; snapshot: PlacesSnapshot }): PlacesVerifyResult {
  const { sheet, snapshot } = input;
  const byId = new Map(snapshot.shops.map((s) => [s.id, s] as const));
  const sheetIds = new Set(sheet.shops.map((s) => s.id));
  const newPlaceIds = new Set(sheet.newShops.map((n) => n.placeId));
  const others = snapshot.shops.filter((s) => !sheetIds.has(s.id));
  const byNewPlaceId = new Map(others.filter((s) => s.sheetPlaceId !== null).map((s) => [s.sheetPlaceId!, s] as const));

  const oldMisses = sheet.shops.filter((row) => {
    const db = byId.get(row.id);
    if (!db || db.hidden !== row.hidden) return true;
    if (!row.decided) return false;
    return row.placeId === null ? db.sheetPlaceId !== null || db.hasPlaceId : db.sheetPlaceId !== row.placeId;
  });
  const newMisses = sheet.newShops.filter((row) => byNewPlaceId.get(row.placeId)?.hidden !== row.hidden);
  const item = (label: string, expected: number, misses: { line: number; id?: number }[]): VerifyItem => ({
    label,
    expected,
    found: expected - misses.length,
    extra: 0,
    changed: 0,
    mismatch: misses.slice(0, MISMATCH_LIMIT).map((m) => `${m.line} 行目${m.id === undefined ? "" : `（番号 ${m.id}）`}`),
    mismatchCount: misses.length,
    ok: misses.length === 0,
  });
  const items = [
    item("旧番号の店（place_id・非表示）", sheet.shops.length, oldMisses),
    item("新しい店（非表示）", sheet.newShops.length, newMisses.map((m) => ({ line: m.line }))),
  ];

  const disappearedShops = others.filter((s) => s.sheetPlaceId === null || !newPlaceIds.has(s.sheetPlaceId));
  const disappeared = disappearedShops.map((s) => s.id);
  const disappearedVisible = disappearedShops.filter((s) => !s.hidden).map((s) => s.id);
  const actual = snapshot.shops.length - disappeared.length;
  const shops = { old: sheet.shops.length, added: sheet.newShops.length, actual, ok: actual === sheet.shops.length + sheet.newShops.length };
  const counts = {
    placeId: sheet.shops.filter((s) => s.decided && s.placeId !== null).length,
    none: sheet.shops.filter((s) => s.decided && s.placeId === null).length,
    undecided: sheet.shops.filter((s) => !s.decided).length,
    hidden: sheet.shops.filter((s) => s.hidden).length + sheet.newShops.filter((s) => s.hidden).length,
  };
  const problemShops = snapshot.shops.filter((s) => s.problem).map((s) => s.id);
  return {
    ok: shops.ok && items.every((i) => i.ok) && disappearedVisible.length === 0,
    shops,
    items,
    counts,
    disappeared,
    disappearedVisible,
    problemShops,
  };
}

/** 突き合わせの行（--data と --places のどちらか、または両方）。最後に全体の結果を1行で出す */
export function formatVerifyAll(results: { data?: VerifyResult; places?: PlacesVerifyResult }): string[] {
  const lines = ["== 突き合わせ"];
  if (results.data) lines.push(...formatVerify(results.data).slice(1, -1));
  if (results.places) lines.push(...formatPlacesVerify(results.places));
  const ok = (results.data?.ok ?? true) && (results.places?.ok ?? true);
  lines.push(`== 突き合わせの結果: ${ok ? "すべて一致" : "不一致あり"}`);
  return lines;
}

/** 店の確認のテーブルとの突き合わせの行（件数・番号・行の番号・合否だけ。place_id の値は出さない） */
function formatPlacesVerify(r: PlacesVerifyResult): string[] {
  const ids = (list: readonly number[]) =>
    list.length === 0 ? "なし" : `番号 ${list.slice(0, MISMATCH_LIMIT).join(", ")}${list.length > MISMATCH_LIMIT ? ` ほか ${list.length - MISMATCH_LIMIT} 件` : ""}`;
  const lines = ["   店の確認のテーブル"];
  const s = r.shops;
  lines.push(`     店の数  期待 ${s.old + s.added}（旧番号 ${s.old} + 新しい店 ${s.added}）  DB ${s.actual}（テーブルに無くなった店を除く）  ${s.ok ? "一致" : "不一致"}`);
  for (const item of r.items) {
    const verdict = item.ok
      ? "一致"
      : `不一致（${item.mismatch.join(", ")}${item.mismatchCount > item.mismatch.length ? ` ほか ${item.mismatchCount - item.mismatch.length} 件` : ""}）`;
    lines.push(`     ${item.label}  テーブル ${item.expected}  DB ${item.found}  ${verdict}`);
  }
  const c = r.counts;
  lines.push(`     テーブル: place_id ${c.placeId}・なし ${c.none}・未定 ${c.undecided}・非表示 ${c.hidden}`);
  lines.push(
    `   テーブルに無くなって非表示にした店: ${ids(r.disappeared)}${r.disappearedVisible.length > 0 ? `（表示されたまま: ${ids(r.disappearedVisible)}。不一致）` : ""}`,
  );
  lines.push(`   place_id の確認で問題のある店: ${ids(r.problemShops)}`);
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

// ---- --places の検査で止まったときに、当たったテーブルの行を調べる ----

export type PlacesDiagnoseKey = "izakaya_place_ids" | "tag_names";

/**
 * place_id とタグの名前は、手元で比べるためだけに読む（research.md R-07）。画面には、テーブルの行の番号と店の番号だけを出す。
 */
export const PLACES_DIAGNOSE_QUERIES: readonly Query<PlacesDiagnoseKey>[] = [
  { key: "izakaya_place_ids", sql: 'SELECT "id", "place_id", "sheet_place_id", "hidden" FROM "izakayas" ORDER BY "id"' },
  { key: "tag_names", sql: 'SELECT "name", count(*) AS "n" FROM "tags" GROUP BY "name"' },
];

/**
 * --places の検査の名前から、当たったテーブルの行（「店の確認のテーブルの N 行目（番号 X）」）を返す（最大 20 と、残りの数）。
 * results は PLACES_DIAGNOSE_QUERIES の順。形の違う行は読み飛ばす。SQL の検査（import-sql.ts の PLACES_GUARD_SQL）と同じ決まりで数える。
 */
export function placesGuardHits(guard: string, results: readonly unknown[][], sheet: PlacesSheet): string[] {
  const at = (key: PlacesDiagnoseKey) => results[PLACES_DIAGNOSE_QUERIES.findIndex((q) => q.key === key)] ?? [];
  const text = (v: unknown) => (typeof v === "string" ? v : null);
  const db = new Map<number, { placeId: string | null; sheetPlaceId: string | null; hidden: boolean }>();
  for (const r of at("izakaya_place_ids")) {
    const row = r as { id?: unknown; place_id?: unknown; sheet_place_id?: unknown; hidden?: unknown } | null;
    if (typeof row?.id === "number") {
      db.set(row.id, { placeId: text(row.place_id), sheetPlaceId: text(row.sheet_place_id), hidden: row.hidden !== 0 });
    }
  }
  const tagCount = new Map<string, number>();
  for (const r of at("tag_names")) {
    const row = r as { name?: unknown; n?: unknown } | null;
    if (typeof row?.name === "string" && typeof row.n === "number") tagCount.set(row.name, row.n);
  }
  const sheetIds = new Set(sheet.shops.map((s) => s.id));
  const reselected = new Set(
    sheet.shops.filter((s) => s.decided && db.has(s.id) && db.get(s.id)!.sheetPlaceId !== s.placeId).map((s) => s.id),
  );
  const holders = (placeId: string) =>
    [...db.entries()].filter(([id, i]) => !reselected.has(id) && (i.placeId === placeId || i.sheetPlaceId === placeId));
  const oldLabel = (s: { line: number; id: number }) => `店の確認のテーブルの ${s.line} 行目（番号 ${s.id}）`;
  const newLabel = (n: { line: number }) => `店の確認のテーブルの ${n.line} 行目`;

  let hits: string[] = [];
  if (guard === "shops_missing_for_table") {
    hits = sheet.shops.filter((s) => !db.has(s.id)).map(oldLabel);
  } else if (guard === "place_id_taken_by_other_shop") {
    hits = sheet.shops.filter((s) => reselected.has(s.id) && s.placeId !== null && holders(s.placeId).length > 0).map(oldLabel);
  } else if (guard === "new_shop_place_id_taken") {
    hits = sheet.newShops
      .filter(
        (n) =>
          holders(n.placeId).some(([id, i]) => !(i.sheetPlaceId === n.placeId && !sheetIds.has(id))) ||
          sheet.shops.some((s) => reselected.has(s.id) && s.placeId === n.placeId),
      )
      .map(newLabel);
  } else if (guard === "unknown_tag_names") {
    hits = sheet.newShops.filter((n) => n.tags.some((t) => !tagCount.has(t))).map(newLabel);
  } else if (guard === "tag_name_not_unique") {
    hits = sheet.newShops.filter((n) => n.tags.some((t) => (tagCount.get(t) ?? 0) > 1)).map(newLabel);
  } else if (guard === "visible_shops_not_in_table") {
    // テーブルに無い表示中の店（番号がテーブルの旧番号の行に無く、sheet_place_id が新しい店の行に無い、表示中の店）
    const newPlaceIds = new Set(sheet.newShops.map((n) => n.placeId));
    hits = [...db.entries()]
      .filter(([id, i]) => !i.hidden && !sheetIds.has(id) && (i.sheetPlaceId === null || !newPlaceIds.has(i.sheetPlaceId)))
      .map(([id]) => `店の番号 ${id}`);
  }
  if (hits.length <= MISMATCH_LIMIT) return hits;
  return [...hits.slice(0, MISMATCH_LIMIT), `ほか ${hits.length - MISMATCH_LIMIT} 件`];
}
