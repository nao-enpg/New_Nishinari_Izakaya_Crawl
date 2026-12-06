// 取り込みの SQL を作る（specs/002-data-migration の research.md R-05、contracts/migrate-import.md、data-model.md）。
//
// 入力（移行データとレポート、店の確認のテーブル、DB の印の種類）から、D1 に当てる文の配列を返す純粋な関数。
// ファイル（.migration/import-<対象>.sql）にするときは1行に1文（toSqlFile）。ファイル全体が1つのまとまりで当たる
// （wrangler d1 execute --file。テストでは batch()）ので、どこかで失敗すれば何も残らない（research.md S-02）。
//
// - 値は SQL の文字列の中に書く（1文の束縛の値の上限 100 に当たらないように）。文字列は ' を '' にし、
//   改行は char() でつなぐ（1行に1文）。NUL の文字を含む値は止める。数は整数だけ。
// - ユーザーのメールアドレス（移行データの email）と、旧の店のリンク（legacyUrl）・CID は読まない（FR-011・FR-006、C-018・C-004）。
// - DB の状態に依る確かめ（ぶつかり・生き返り・DB の印・place_id の重複・タグの名前）は、_import_guard のテーブルの検査で行う
//   （列の名前が失敗の理由になる）。読んでから書くまでの間に DB が変わっても、検査と書き込みが同じまとまりなので食い違わない（research.md R-06）。
// - 店の確認のテーブル（--places）は、一時のテーブル（_sheet・_sheet_new・_sheet_tags）に入れてから、SQL の中で DB と比べて書く
//   （research.md R-05 の 1・2・5、S-05）。--places の検査は、移行データの行を入れた後に UPDATE で数える（CHECK は UPDATE でも効く。
//   --data と一緒に当てるとき、テーブルの店がまだ DB に無いことで止まらないように）。
// - 合成データ（pnpm db:seed。research.md S-07）は、同じ文で入れた後に、合成データ専用の値（place_id・非表示・座標）を書く。
//   生き返りとぶつかりの検査を外し、合成の行はいつも元の値に戻す（新しいサイトで作った、合成データに無い番号の行は残す）。
//
// workerd のテスト（test/db/import.test.ts）からも読むので、Node の部品も外の部品も読み込まない。

import { fromLegacyTimestamp, toDbDateTime } from "../../../app/lib/db-datetime.ts";
import type { Dataset, DatasetReport } from "./dataset-types.ts";
import type { PlacesSheet } from "./places-sheet.ts";

/** DB の印（db_meta の dataset）。移行データは migration、合成データ（pnpm db:seed）は synthetic（research.md S-07） */
export type ImportMarker = "migration" | "synthetic";

export type ImportInput = {
  marker: ImportMarker;
  /** 移行データ（--data）。レポートからは新しい番号の振り始めだけを使う */
  data?: { dataset: Dataset; report: Pick<DatasetReport, "nextIds"> };
  /**
   * 店の確認のテーブル（--places）。now は新しい店の作成日時・更新日時に使う取り込みの時刻。
   * hideMissing（--hide-missing）が無ければ、テーブルに無い表示中の店があると止まる（visible_shops_not_in_table）
   */
  places?: { sheet: PlacesSheet; now: Date; hideMissing?: boolean };
  /** 合成データ専用の店の値（marker が synthetic で、data があるときだけ） */
  synthetic?: readonly SyntheticShop[];
  /** 最後に、番号の記録を同じ値で書き直す文と、わざと失敗する文を足す（--rehearse-failure） */
  rehearseFailure?: boolean;
};

/**
 * 合成データ専用の店の値（data-model.md の izakayas.place_id・izakayas.sheet_place_id・izakayas.hidden・izakayas.lat・
 * izakayas.lng・izakayas.location_fetched_at。research.md S-07）。
 * - location.fetchedAt: 入れる時刻から決めた取得日時
 * - location.keep: 今の緯度・経度が同じで、取得日時がこの範囲（after より後、atOrBefore 以前。null は端なし）なら、
 *   取得日時を書き直さない（2回目で値を変えない。入れる時刻から見て古さの区分が変わったときだけ入れ直す）
 */
export type SyntheticShop = {
  izakayaId: number;
  placeId: string | null;
  hidden: boolean;
  location: { lat: number; lng: number; fetchedAt: Date; keep: { after: Date | null; atOrBefore: Date | null } } | null;
};

/** --data の検査の列（移行データ）。列の名前が、失敗したときの理由になる */
export const DATA_GUARDS = [
  "ids_collide_with_new_rows",
  "deleted_rows_would_revive",
  "db_has_rows_without_marker",
  "db_is_synthetic",
] as const;

/** 合成データ（db:seed）の検査の列 */
export const SYNTHETIC_GUARDS = ["db_has_rows_without_marker", "db_is_migration"] as const;

/**
 * --places の検査の列（店の確認のテーブル）。--data と一緒のときは db_not_migrated を外す（印は最後に書くため）。
 * --hide-missing のときは visible_shops_not_in_table を外す（テーブルに無い表示中の店を、非表示にしてよいと Nao が決めた）
 */
export const PLACES_GUARDS = [
  "db_not_migrated",
  "shops_missing_for_table",
  "new_shop_place_id_taken",
  "place_id_taken_by_other_shop",
  "unknown_tag_names",
  "tag_name_not_unique",
  "visible_shops_not_in_table",
] as const;

/** わざと失敗させる検査の列（--rehearse-failure。いつも作り、ふだんは 0 のまま） */
export const REHEARSE_GUARD = "rehearse_failure";

/** 移行データの行で止まったときのエラー。メッセージは「テーブルの名前 の 番号: 理由」だけ（値は出さない） */
export class ImportSqlError extends Error {
  override name = "ImportSqlError";
}

// ---- 値の書き方 ----

/**
 * wrangler が --local の --file から、文字列の中かどうかを見ずに消す並び（wrangler 4.171 の trimSqlQuery。T040 で確かめた）。
 * 遠隔の --file は wrangler が消さずに D1 に送るが、D1 の側の扱いは確かめられないので、どちらでも文字列を分けて書く。
 */
const TRIMMED_BY_WRANGLER = /BEGIN TRANSACTION|COMMIT;/gi;
const HAS_TRIMMED = /BEGIN TRANSACTION|COMMIT;/i;

/**
 * SQL の文字列にする。' を '' にし、改行は char(10)・char(13) でつなぐ（1行に1文）。
 * BEGIN TRANSACTION と COMMIT; の並びは、最後の1文字の前で文字列を分けて || でつなぐ。NUL の文字を含む値は止める（値は出さない）
 */
export function sqlString(value: string): string {
  if (value.includes("\u0000")) throw new Error("NUL の文字を含む値");
  if (!/[\r\n]/.test(value) && !HAS_TRIMMED.test(value)) return quote(value);
  const parts: string[] = [];
  for (const piece of value.split(/(\r|\n)/)) {
    if (piece === "\n") parts.push("char(10)");
    else if (piece === "\r") parts.push("char(13)");
    else if (piece !== "") parts.push(...splitTrimmed(piece).map(quote));
  }
  return parts.length === 1 ? parts[0]! : `(${parts.join(" || ")})`;
}

/** wrangler が消す並びの最後の1文字の前で、文字列を分ける */
function splitTrimmed(text: string): string[] {
  const cuts = [...text.matchAll(TRIMMED_BY_WRANGLER)].map((m) => m.index + m[0].length - 1);
  if (cuts.length === 0) return [text];
  const pieces: string[] = [];
  let from = 0;
  for (const cut of cuts) {
    pieces.push(text.slice(from, cut));
    from = cut;
  }
  pieces.push(text.slice(from));
  return pieces;
}

function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function sqlNullableString(value: string | null): string {
  return value === null ? "NULL" : sqlString(value);
}

/** 整数だけを書く（安全な整数でなければ止める） */
export function sqlInt(value: number): string {
  if (!Number.isSafeInteger(value)) throw new Error("整数でない値");
  return String(value);
}

function sqlBool(value: boolean): string {
  return value ? "1" : "0";
}

/** 有限の数（緯度・経度）を書く */
function sqlReal(value: number): string {
  if (!Number.isFinite(value)) throw new Error("有限の数でない値");
  return String(value);
}

/** 旧 DB の日時（マイクロ秒まで、Z 付き）を、DB の形（ミリ秒まで、+00:00 付き）の文字列にする */
function sqlLegacyTime(value: string): string {
  return quote(fromLegacyTimestamp(value));
}

/** 文をファイルにする（1行に1文。文ごとに ; と改行で終わる） */
export function toSqlFile(statements: readonly string[]): string {
  return statements.map((s) => `${s};\n`).join("");
}

// ---- 文を作る ----

const MARKER_VALUE = `(SELECT "value" FROM "db_meta" WHERE "key" = 'dataset')`;

/** 番号のある、移行データのテーブル（親から子の順）と、レポートの新しい番号の振り始めの名前 */
const ID_TABLES = [
  { table: "tags", nextId: "tags", rows: (d: Dataset) => d.tags },
  { table: "izakayas", nextId: "izakayas", rows: (d: Dataset) => d.izakayas },
  { table: "users", nextId: "users", rows: (d: Dataset) => d.users },
  { table: "plans", nextId: "plans", rows: (d: Dataset) => d.plans },
  { table: "plan_items", nextId: "planItems", rows: (d: Dataset) => d.planItems },
  { table: "favorites", nextId: "favorites", rows: (d: Dataset) => d.favorites },
] as const satisfies readonly {
  table: string;
  nextId: keyof DatasetReport["nextIds"];
  rows: (d: Dataset) => readonly { id: number; createdAt: string }[];
}[];

/** 印の無い DB に行があるかを見るテーブル */
const DATA_TABLES = ["tags", "izakayas", "users", "plans", "izakaya_tags", "plan_items", "favorites"] as const;

/** _data_keys に1文で入れる行の数 */
const KEYS_PER_STATEMENT = 100;

export function buildImportStatements(input: ImportInput): string[] {
  const { data, places } = input;
  if (!data && !places) throw new Error("取り込むものが無い（--data か --places が要る）");
  const migration = input.marker === "migration";
  if (places && !migration) throw new Error("店の確認のテーブルは、移行データの DB にだけ取り込む");
  if (input.synthetic && (migration || !data)) throw new Error("合成データ専用の値は、合成データ（synthetic）の行と一緒にだけ書く");
  const statements: string[] = [];

  // 1〜2. 検査のテーブルと一時のテーブル
  const dataGuards: readonly string[] = data ? (migration ? DATA_GUARDS : SYNTHETIC_GUARDS) : [];
  const placesGuards: readonly string[] = places
    ? PLACES_GUARDS.filter((g) => !(data && g === "db_not_migrated") && !(places.hideMissing && g === "visible_shops_not_in_table"))
    : [];
  const columns = [...dataGuards, ...placesGuards, REHEARSE_GUARD].map(
    (name) => `"${name}" INTEGER NOT NULL DEFAULT 0 CONSTRAINT "${name}" CHECK ("${name}" = 0)`,
  );
  statements.push(`CREATE TABLE "_import_guard" (${columns.join(", ")})`);
  if (data && migration) statements.push(...dataKeyStatements(data.dataset));
  if (places) statements.push(...sheetStatements(places.sheet));

  if (data) {
    statements.push(
      `INSERT INTO "_import_guard" (${dataGuards.map((g) => `"${g}"`).join(", ")}) SELECT ${dataGuards.map((g) => DATA_GUARD_SQL[g]).join(", ")}`,
    );
    // 3〜4. 番号の記録を上げてから、移行データの行を入れる
    statements.push(...dataStatements(data, migration));
    if (input.synthetic) statements.push(...syntheticStatements(data.dataset, input.synthetic));
  } else {
    statements.push(`INSERT INTO "_import_guard" DEFAULT VALUES`);
  }

  // 5. 店の確認のテーブル
  if (places) statements.push(...placesStatements(placesGuards, toDbDateTime(places.now)));

  // 6. DB の印（--places だけのときは、もう migration なので書かない）
  if (data) {
    statements.push(
      `INSERT INTO "db_meta" ("key", "value") VALUES ('dataset', '${input.marker}') ON CONFLICT ("key") DO UPDATE SET "value" = excluded."value"`,
    );
  }

  // 7. 片付け（--rehearse-failure では、検査のテーブルを消す代わりに、わざと失敗する文を置く）
  if (data && migration) statements.push(`DROP TABLE "_data_keys"`);
  if (places) statements.push(`DROP TABLE "_sheet_tags"`, `DROP TABLE "_sheet_new"`, `DROP TABLE "_sheet"`);
  if (input.rehearseFailure) {
    statements.push(`UPDATE "sqlite_sequence" SET "seq" = "seq"`);
    statements.push(`INSERT INTO "_import_guard" ("${REHEARSE_GUARD}") VALUES (1)`);
  } else {
    statements.push(`DROP TABLE "_import_guard"`);
  }
  return statements;
}

// ---- --data ----

/** 移行データの行の番号と作成日時（ぶつかりと生き返りの検査に使う） */
function dataKeyStatements(dataset: Dataset): string[] {
  const statements = [`CREATE TABLE "_data_keys" ("tbl" TEXT NOT NULL, "id" INTEGER NOT NULL, "created_at" TEXT NOT NULL)`];
  const keys = ID_TABLES.flatMap(({ table, rows }) =>
    rows(dataset).map((r) => onRow(table, r.id, () => `(${quote(table)}, ${sqlInt(r.id)}, ${sqlLegacyTime(r.createdAt)})`)),
  );
  for (let i = 0; i < keys.length; i += KEYS_PER_STATEMENT) {
    statements.push(`INSERT INTO "_data_keys" ("tbl", "id", "created_at") VALUES ${keys.slice(i, i + KEYS_PER_STATEMENT).join(", ")}`);
  }
  return statements;
}

const DATA_GUARD_SQL: Record<string, string> = {
  ids_collide_with_new_rows: whenMigrated(
    ID_TABLES.map(
      ({ table }) =>
        `(SELECT count(*) FROM "_data_keys" AS "k" JOIN "${table}" AS "t" ON "t"."id" = "k"."id" WHERE "k"."tbl" = '${table}' AND "t"."created_at" <> "k"."created_at")`,
    ).join(" + "),
  ),
  deleted_rows_would_revive: whenMigrated(
    ID_TABLES.map(
      ({ table }) =>
        `(SELECT count(*) FROM "_data_keys" AS "k" WHERE "k"."tbl" = '${table}' AND NOT EXISTS (SELECT 1 FROM "${table}" AS "t" WHERE "t"."id" = "k"."id") AND "k"."id" <= COALESCE((SELECT "seq" FROM "sqlite_sequence" WHERE "name" = '${table}'), 0))`,
    ).join(" + "),
  ),
  db_has_rows_without_marker: `CASE WHEN ${MARKER_VALUE} IS NULL AND (${DATA_TABLES.map((t) => `EXISTS (SELECT 1 FROM "${t}")`).join(" OR ")}) THEN 1 ELSE 0 END`,
  db_is_synthetic: `CASE WHEN ${MARKER_VALUE} = 'synthetic' THEN 1 ELSE 0 END`,
  db_is_migration: `CASE WHEN ${MARKER_VALUE} = 'migration' THEN 1 ELSE 0 END`,
};

function dataStatements(data: NonNullable<ImportInput["data"]>, migration: boolean): string[] {
  const { dataset, report } = data;
  const statements: string[] = [];
  // 3. 番号の記録を上げる（レポートの振り始め − 1 が、旧番号の最大値より大きいテーブルだけ。行を入れる前。下げない）
  for (const { table, nextId, rows } of ID_TABLES) {
    const seq = report.nextIds[nextId] - 1;
    const maxId = Math.max(0, ...rows(dataset).map((r) => r.id));
    if (seq <= maxId) continue;
    const n = sqlInt(seq);
    statements.push(`UPDATE "sqlite_sequence" SET "seq" = ${n} WHERE "name" = '${table}' AND "seq" < ${n}`);
    statements.push(
      `INSERT INTO "sqlite_sequence" ("name", "seq") SELECT '${table}', ${n} WHERE NOT EXISTS (SELECT 1 FROM "sqlite_sequence" WHERE "name" = '${table}')`,
    );
  }

  // 4. 親から子の順に upsert（タグ → 店 → ユーザー → 旅程表 → 店とタグの組 → 旅程表の店 → お気に入り）
  // 旧番号の行の更新は、DB の updated_at が移行データより新しくない行だけ（新しいサイトで変えた行を上書きしない。S-04）。
  // 合成データは、いつも上書きする。
  const upsert = (table: string, cols: string[], values: string[], setCols: string[]) => {
    const set = setCols.map((c) => `"${c}" = excluded."${c}"`).join(", ");
    const where = migration ? ` WHERE "${table}"."updated_at" <= excluded."updated_at"` : "";
    return `INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${values.join(", ")}) ON CONFLICT ("id") DO UPDATE SET ${set}${where}`;
  };

  for (const t of dataset.tags) {
    statements.push(
      onRow("tags", t.id, () =>
        upsert(
          "tags",
          ["id", "name", "sort_order", "created_at", "updated_at"],
          [sqlInt(t.id), sqlString(t.name), sqlInt(t.sortOrder), sqlLegacyTime(t.createdAt), sqlLegacyTime(t.updatedAt)],
          ["name", "sort_order", "created_at", "updated_at"],
        ),
      ),
    );
  }
  for (const s of dataset.izakayas) {
    // 表示順は、最初に入れるときだけ旧番号（合成データは、いつも旧番号に戻す）。座標・place_id・非表示は、店の確認のテーブルと
    // 定期の処理が書くので触らない（合成データは syntheticStatements で書く）
    statements.push(
      onRow("izakayas", s.id, () =>
        upsert(
          "izakayas",
          ["id", "name", "description", "sort_order", "created_at", "updated_at"],
          [sqlInt(s.id), sqlString(s.name), sqlNullableString(s.description), sqlInt(s.id), sqlLegacyTime(s.createdAt), sqlLegacyTime(s.updatedAt)],
          ["name", "description", ...(migration ? [] : ["sort_order"]), "created_at", "updated_at"],
        ),
      ),
    );
  }
  for (const u of dataset.users) {
    statements.push(
      onRow("users", u.id, () => {
        if (u.googleSub === null) throw new Error("Google アカウントの ID が無い");
        return upsert(
          "users",
          ["id", "name", "google_sub", "created_at", "updated_at"],
          [sqlInt(u.id), sqlString(u.name), sqlString(u.googleSub), sqlLegacyTime(u.createdAt), sqlLegacyTime(u.updatedAt)],
          ["name", "google_sub", "created_at", "updated_at"],
        );
      }),
    );
  }
  for (const p of dataset.plans) {
    statements.push(
      onRow("plans", p.id, () =>
        upsert(
          "plans",
          ["id", "user_id", "name", "is_public", "description", "created_at", "updated_at"],
          [
            sqlInt(p.id),
            sqlInt(p.userId),
            sqlNullableString(p.name),
            sqlBool(p.isPublic),
            sqlNullableString(p.description),
            sqlLegacyTime(p.createdAt),
            sqlLegacyTime(p.updatedAt),
          ],
          ["user_id", "name", "is_public", "description", "created_at", "updated_at"],
        ),
      ),
    );
  }
  for (const t of dataset.izakayaTags) {
    statements.push(
      onRow("izakaya_tags", `店 ${t.izakayaId}・タグ ${t.tagId}`, () =>
        `INSERT INTO "izakaya_tags" ("izakaya_id", "tag_id") VALUES (${sqlInt(t.izakayaId)}, ${sqlInt(t.tagId)}) ON CONFLICT DO NOTHING`,
      ),
    );
  }
  for (const i of dataset.planItems) {
    statements.push(
      onRow("plan_items", i.id, () =>
        upsert(
          "plan_items",
          ["id", "plan_id", "izakaya_id", "position", "created_at", "updated_at"],
          [sqlInt(i.id), sqlInt(i.planId), sqlInt(i.izakayaId), sqlInt(i.position), sqlLegacyTime(i.createdAt), sqlLegacyTime(i.updatedAt)],
          ["plan_id", "izakaya_id", "position", "created_at", "updated_at"],
        ),
      ),
    );
  }
  for (const f of dataset.favorites) {
    // お気に入りは組がぶつかれば足さない（同じ番号の行がある場合も含めて、何もしない）
    statements.push(
      onRow("favorites", f.id, () =>
        `INSERT INTO "favorites" ("id", "user_id", "izakaya_id", "created_at") VALUES (${sqlInt(f.id)}, ${sqlInt(f.userId)}, ${sqlInt(f.izakayaId)}, ${sqlLegacyTime(f.createdAt)}) ON CONFLICT DO NOTHING`,
      ),
    );
  }
  return statements;
}

// ---- 合成データ専用の値（research.md S-07） ----

/**
 * 合成の店の place_id・非表示・座標を、合成データのとおりに書く。更新日時は変えない（R-01）。
 * - place_id はいったん NULL にしてから書く（E2E などで2つの店の ID を入れ替えていても、一意の索引に途中で当たらないように）。
 *   店の確認のテーブルで選んだ ID（sheet_place_id）も同じ値にし、確認の結果と問い合わせの日時は消す
 * - 緯度・経度・取得日時は、いつも1つの文で3つを書く（FR-005）
 */
function syntheticStatements(dataset: Dataset, shops: readonly SyntheticShop[]): string[] {
  const known = new Set(dataset.izakayas.map((s) => s.id));
  const seen = new Set<number>();
  for (const shop of shops) {
    onRow("izakayas", shop.izakayaId, () => {
      if (!known.has(shop.izakayaId)) throw new Error("合成データ専用の値の店が、合成データの店に無い");
      if (seen.has(shop.izakayaId)) throw new Error("合成データ専用の値が2つある");
      return "";
    });
    seen.add(shop.izakayaId);
  }
  if (shops.length === 0) return [];
  const ids = shops.map((s) => sqlInt(s.izakayaId)).join(", ");
  const statements = [`UPDATE "izakayas" SET "place_id" = NULL, "sheet_place_id" = NULL WHERE "id" IN (${ids})`];
  for (const shop of shops) {
    statements.push(
      onRow("izakayas", shop.izakayaId, () => {
        const placeId = sqlNullableString(shop.placeId);
        return `UPDATE "izakayas" SET "place_id" = ${placeId}, "sheet_place_id" = ${placeId}, "hidden" = ${sqlBool(shop.hidden)}, "place_id_status" = NULL, "location_checked_at" = NULL WHERE "id" = ${sqlInt(shop.izakayaId)}`;
      }),
    );
  }
  for (const shop of shops) {
    statements.push(onRow("izakayas", shop.izakayaId, () => syntheticLocationStatement(shop)));
  }
  return statements;
}

function syntheticLocationStatement(shop: SyntheticShop): string {
  const id = sqlInt(shop.izakayaId);
  const location = shop.location;
  if (location === null) {
    return `UPDATE "izakayas" SET "lat" = NULL, "lng" = NULL, "location_fetched_at" = NULL WHERE "id" = ${id}`;
  }
  const lat = sqlReal(location.lat);
  const lng = sqlReal(location.lng);
  // 今の値がそのまま使えるとき（緯度・経度が同じで、取得日時が同じ古さの区分）は書かない
  const same = [`"lat" IS ${lat}`, `"lng" IS ${lng}`, `"location_fetched_at" IS NOT NULL`];
  if (location.keep.after !== null) same.push(`"location_fetched_at" > ${quote(toDbDateTime(location.keep.after))}`);
  if (location.keep.atOrBefore !== null) same.push(`"location_fetched_at" <= ${quote(toDbDateTime(location.keep.atOrBefore))}`);
  return `UPDATE "izakayas" SET "lat" = ${lat}, "lng" = ${lng}, "location_fetched_at" = ${quote(toDbDateTime(location.fetchedAt))} WHERE "id" = ${id} AND NOT (${same.join(" AND ")})`;
}

// ---- --places ----

/** 1文の長さの目安（D1 の1文の上限 100,000 バイトより十分小さく） */
const MAX_STATEMENT_BYTES = 50_000;

const encoder = new TextEncoder();

/** 行の値の並びを、行の数（100 まで）と長さの目安で分けて、INSERT の文にする */
function insertRows(head: string, rows: readonly string[]): string[] {
  const statements: string[] = [];
  let chunk: string[] = [];
  let bytes = 0;
  for (const row of rows) {
    const size = encoder.encode(row).length + 2;
    if (chunk.length > 0 && (chunk.length >= KEYS_PER_STATEMENT || bytes + size > MAX_STATEMENT_BYTES)) {
      statements.push(`${head} VALUES ${chunk.join(", ")}`);
      chunk = [];
      bytes = 0;
    }
    chunk.push(row);
    bytes += size;
  }
  if (chunk.length > 0) statements.push(`${head} VALUES ${chunk.join(", ")}`);
  return statements;
}

/** テーブルの行を、一時のテーブル（_sheet・_sheet_new・_sheet_tags）に入れる */
function sheetStatements(sheet: PlacesSheet): string[] {
  const where = (line: number) => `${line} 行目`;
  const shops = sheet.shops.map((s) =>
    onRow("店の確認のテーブル", where(s.line), () =>
      `(${sqlInt(s.id)}, ${sqlInt(s.line)}, ${sqlNullableString(s.placeId)}, ${sqlBool(s.decided)}, ${sqlBool(s.hidden)})`,
    ),
  );
  const created = sheet.newShops.map((n) =>
    onRow("店の確認のテーブル", where(n.line), () =>
      `(${sqlString(n.placeId)}, ${sqlInt(n.line)}, ${sqlString(n.name)}, ${sqlNullableString(n.description)}, ${sqlBool(n.hidden)})`,
    ),
  );
  const tags = sheet.newShops.flatMap((n) =>
    n.tags.map((name) => onRow("店の確認のテーブル", where(n.line), () => `(${sqlString(n.placeId)}, ${sqlInt(n.line)}, ${sqlString(name)})`)),
  );
  return [
    `CREATE TABLE "_sheet" ("id" INTEGER NOT NULL PRIMARY KEY, "line" INTEGER NOT NULL, "place_id" TEXT, "decided" INTEGER NOT NULL, "hidden" INTEGER NOT NULL, "reselect" INTEGER NOT NULL DEFAULT 0)`,
    ...insertRows(`INSERT INTO "_sheet" ("id", "line", "place_id", "decided", "hidden")`, shops),
    `CREATE TABLE "_sheet_new" ("place_id" TEXT NOT NULL PRIMARY KEY, "line" INTEGER NOT NULL, "name" TEXT NOT NULL, "description" TEXT, "hidden" INTEGER NOT NULL)`,
    ...insertRows(`INSERT INTO "_sheet_new" ("place_id", "line", "name", "description", "hidden")`, created),
    `CREATE TABLE "_sheet_tags" ("place_id" TEXT NOT NULL, "line" INTEGER NOT NULL, "name" TEXT NOT NULL)`,
    ...insertRows(`INSERT INTO "_sheet_tags" ("place_id", "line", "name")`, tags),
  ];
}

/** 選び直した（place_id が DB の sheet_place_id と違う）旧番号の店 */
const RESELECTED = `(SELECT "id" FROM "_sheet" WHERE "reselect" = 1)`;
/** テーブルの旧番号の店（それ以外の DB の店は、新しい店か、テーブルに無くなった店） */
const SHEET_IDS = `(SELECT "id" FROM "_sheet")`;
/** テーブルに無くなった店（番号が _sheet に無く、sheet_place_id が _sheet_new に無い店）の条件 */
const NOT_IN_TABLE = `"id" NOT IN ${SHEET_IDS} AND ("sheet_place_id" IS NULL OR "sheet_place_id" NOT IN (SELECT "place_id" FROM "_sheet_new"))`;

const PLACES_GUARD_SQL: Record<(typeof PLACES_GUARDS)[number], string> = {
  // 移行データを取り込んだ DB にだけ当てる（印が無い・合成データの DB には当てない）
  db_not_migrated: `CASE WHEN ${MARKER_VALUE} IS 'migration' THEN 0 ELSE 1 END`,
  // テーブルの旧番号の店が DB に無い
  shops_missing_for_table: `(SELECT count(*) FROM "_sheet" AS "s" WHERE NOT EXISTS (SELECT 1 FROM "izakayas" AS "i" WHERE "i"."id" = "s"."id"))`,
  // 新しい店の place_id を、ほかの店（その新しい店の行と、選び直す店を除く）が持っている。選び直す店が同じ ID を書く
  new_shop_place_id_taken:
    `(SELECT count(*) FROM "_sheet_new" AS "n" WHERE EXISTS (SELECT 1 FROM "izakayas" AS "i" WHERE ("i"."place_id" = "n"."place_id" OR "i"."sheet_place_id" = "n"."place_id")` +
    ` AND "i"."id" NOT IN ${RESELECTED} AND NOT ("i"."sheet_place_id" IS "n"."place_id" AND "i"."id" NOT IN ${SHEET_IDS}))` +
    ` OR EXISTS (SELECT 1 FROM "_sheet" AS "s" WHERE "s"."reselect" = 1 AND "s"."place_id" = "n"."place_id"))`,
  // 選び直した place_id を、ほかの店（選び直す店を除く。テーブルに無くなった店、定期の処理が置き換えた ID も含む）が持っている
  place_id_taken_by_other_shop:
    `(SELECT count(*) FROM "_sheet" AS "s" WHERE "s"."reselect" = 1 AND "s"."place_id" IS NOT NULL AND EXISTS (SELECT 1 FROM "izakayas" AS "i"` +
    ` WHERE ("i"."place_id" = "s"."place_id" OR "i"."sheet_place_id" = "s"."place_id") AND "i"."id" NOT IN ${RESELECTED}))`,
  // 新しい店のタグの名前が DB のタグに無い・同じ名前のタグが2つ以上ある
  unknown_tag_names: `(SELECT count(*) FROM "_sheet_tags" AS "t" WHERE NOT EXISTS (SELECT 1 FROM "tags" AS "g" WHERE "g"."name" = "t"."name"))`,
  tag_name_not_unique: `(SELECT count(*) FROM "_sheet_tags" AS "t" WHERE (SELECT count(*) FROM "tags" AS "g" WHERE "g"."name" = "t"."name") > 1)`,
  // テーブルに無い表示中の店（取り込むと非表示になる店。一部だけのテーブルで、店がまとめて非表示にならないように。
  // --hide-missing のときは外す。レビューの MEDIUM-1）。既に非表示の店は数えない（同じテーブルの取り込み直しで止まらない）
  visible_shops_not_in_table: `(SELECT count(*) FROM "izakayas" WHERE "hidden" = 0 AND ${NOT_IN_TABLE})`,
};

/**
 * 店の確認のテーブルを DB に書く文（research.md R-05 の 5、S-05、data-model.md の izakayas）。
 * - 旧番号の店: 選び直した店だけ place_id と sheet_place_id を書き、座標・取得日時・問い合わせ日時・確認の結果を消す。非表示はテーブルのとおり。
 *   どちらも更新日時は変えない（店の中身は変わらない）。未定の行（decided = 0）は place_id を変えない。
 * - 新しい店: sheet_place_id をキーにする（テーブルの旧番号の店でない DB の店）。無ければ足し、あれば店名・紹介文・非表示が
 *   変わったときだけ書いて更新日時を取り込みの時刻にする。タグの組はテーブルのとおりにそろえる。place_id は足すときだけ書く
 *   （定期の処理が置き換えた ID を戻さない）。
 * - テーブルに無くなった店は消さずに非表示にする（旅程表とお気に入りを壊さない）。--hide-missing が無ければ、表示中の店が
 *   テーブルに無いと検査（visible_shops_not_in_table）で止まるので、この文が書くのは --hide-missing のときだけ。
 */
function placesStatements(guards: readonly string[], now: string): string[] {
  const at = quote(now);
  const ownRow = `"i"."id" NOT IN ${SHEET_IDS}`;
  return [
    `UPDATE "_sheet" SET "reselect" = 1 WHERE "decided" = 1 AND "place_id" IS NOT (SELECT "sheet_place_id" FROM "izakayas" WHERE "izakayas"."id" = "_sheet"."id")`,
    `UPDATE "_import_guard" SET ${guards.map((g) => `"${g}" = ${PLACES_GUARD_SQL[g as (typeof PLACES_GUARDS)[number]]}`).join(", ")}`,
    // 入れ替え（2つの店の ID を取り替える）でも一意の索引に当たらないように、先にいったん消す
    `UPDATE "izakayas" SET "place_id" = NULL, "sheet_place_id" = NULL WHERE "id" IN ${RESELECTED}`,
    `UPDATE "izakayas" SET "place_id" = (SELECT "s"."place_id" FROM "_sheet" AS "s" WHERE "s"."id" = "izakayas"."id"), "sheet_place_id" = (SELECT "s"."place_id" FROM "_sheet" AS "s" WHERE "s"."id" = "izakayas"."id"), "lat" = NULL, "lng" = NULL, "location_fetched_at" = NULL, "location_checked_at" = NULL, "place_id_status" = NULL WHERE "id" IN ${RESELECTED}`,
    `UPDATE "izakayas" SET "hidden" = (SELECT "s"."hidden" FROM "_sheet" AS "s" WHERE "s"."id" = "izakayas"."id") WHERE "id" IN (SELECT "s"."id" FROM "_sheet" AS "s" WHERE "s"."hidden" IS NOT "izakayas"."hidden")`,
    `UPDATE "izakayas" SET "name" = "n"."name", "description" = "n"."description", "hidden" = "n"."hidden", "updated_at" = ${at} FROM "_sheet_new" AS "n" WHERE "izakayas"."sheet_place_id" = "n"."place_id" AND "izakayas"."id" NOT IN ${SHEET_IDS} AND ("izakayas"."name" IS NOT "n"."name" OR "izakayas"."description" IS NOT "n"."description" OR "izakayas"."hidden" IS NOT "n"."hidden")`,
    `INSERT INTO "izakayas" ("name", "description", "sort_order", "hidden", "place_id", "sheet_place_id", "created_at", "updated_at") SELECT "n"."name", "n"."description", (SELECT COALESCE(max("sort_order"), 0) FROM "izakayas") + row_number() OVER (ORDER BY "n"."line"), "n"."hidden", "n"."place_id", "n"."place_id", ${at}, ${at} FROM "_sheet_new" AS "n" WHERE NOT EXISTS (SELECT 1 FROM "izakayas" AS "i" WHERE "i"."sheet_place_id" = "n"."place_id" AND ${ownRow}) ORDER BY "n"."line"`,
    `DELETE FROM "izakaya_tags" WHERE "izakaya_id" IN (SELECT "i"."id" FROM "izakayas" AS "i" JOIN "_sheet_new" AS "n" ON "n"."place_id" = "i"."sheet_place_id" WHERE ${ownRow}) AND NOT EXISTS (SELECT 1 FROM "izakayas" AS "i" JOIN "_sheet_tags" AS "t" ON "t"."place_id" = "i"."sheet_place_id" JOIN "tags" AS "g" ON "g"."name" = "t"."name" WHERE "i"."id" = "izakaya_tags"."izakaya_id" AND "g"."id" = "izakaya_tags"."tag_id")`,
    `INSERT INTO "izakaya_tags" ("izakaya_id", "tag_id") SELECT "i"."id", "g"."id" FROM "_sheet_tags" AS "t" JOIN "izakayas" AS "i" ON "i"."sheet_place_id" = "t"."place_id" JOIN "tags" AS "g" ON "g"."name" = "t"."name" WHERE ${ownRow} ON CONFLICT DO NOTHING`,
    `UPDATE "izakayas" SET "hidden" = 1 WHERE "hidden" = 0 AND ${NOT_IN_TABLE}`,
  ];
}

// ---- 共通 ----

/** DB の印が migration のときだけ数える（印が無い・合成データのときは、ほかの検査が理由になる） */
function whenMigrated(count: string): string {
  return `CASE WHEN ${MARKER_VALUE} = 'migration' THEN ${count} ELSE 0 END`;
}

/** 1行の文を作る。値の問題で止まったら、テーブルの名前と番号だけを付けて投げ直す */
function onRow(table: string, id: number | string, build: () => string): string {
  try {
    return build();
  } catch (error) {
    const reason = error instanceof Error ? error.message : "不明";
    throw new ImportSqlError(`${table} の ${id}: ${reason}`);
  }
}
