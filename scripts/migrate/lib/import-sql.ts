// 取り込みの SQL を作る（specs/002-data-migration の research.md R-05、contracts/migrate-import.md、data-model.md）。
//
// 入力（移行データとレポート、DB の印の種類）から、D1 に当てる文の配列を返す純粋な関数。
// ファイル（.migration/import-<対象>.sql）にするときは1行に1文（toSqlFile）。ファイル全体が1つのまとまりで当たる
// （wrangler d1 execute --file。テストでは batch()）ので、どこかで失敗すれば何も残らない（research.md S-02）。
//
// - 値は SQL の文字列の中に書く（1文の束縛の値の上限 100 に当たらないように）。文字列は ' を '' にし、
//   改行は char() でつなぐ（1行に1文）。NUL の文字を含む値は止める。数は整数だけ。
// - ユーザーのメールアドレス（移行データの email）と、旧の店のリンク（legacyUrl）・CID は読まない（FR-011・FR-006、C-018・C-004）。
// - DB の状態に依る確かめ（ぶつかり・生き返り・DB の印）は、_import_guard のテーブルの検査で行う（列の名前が失敗の理由になる）。
//   読んでから書くまでの間に DB が変わっても、検査と書き込みが同じまとまりなので食い違わない（research.md R-06）。
//
// workerd のテスト（test/db/import.test.ts）からも読むので、Node の部品も外の部品も読み込まない。

import { fromLegacyTimestamp } from "../../../app/lib/db-datetime.ts";
import type { Dataset, DatasetReport } from "./dataset-types.ts";

/** DB の印（db_meta の dataset）。移行データは migration、合成データ（pnpm db:seed）は synthetic（research.md S-07） */
export type ImportMarker = "migration" | "synthetic";

export type ImportInput = {
  marker: ImportMarker;
  /** 移行データ（--data）。レポートからは新しい番号の振り始めだけを使う */
  data?: { dataset: Dataset; report: Pick<DatasetReport, "nextIds"> };
  /** 最後に、番号の記録を同じ値で書き直す文と、わざと失敗する文を足す（--rehearse-failure） */
  rehearseFailure?: boolean;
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
  if (!input.data) throw new Error("取り込むものが無い（--data が要る）");
  const { dataset, report } = input.data;
  const migration = input.marker === "migration";
  const statements: string[] = [];

  // 1〜2. 検査
  const guards: readonly string[] = migration ? DATA_GUARDS : SYNTHETIC_GUARDS;
  const columns = [...guards, REHEARSE_GUARD].map(
    (name) => `"${name}" INTEGER NOT NULL DEFAULT 0 CONSTRAINT "${name}" CHECK ("${name}" = 0)`,
  );
  statements.push(`CREATE TABLE "_import_guard" (${columns.join(", ")})`);
  if (migration) {
    statements.push(`CREATE TABLE "_data_keys" ("tbl" TEXT NOT NULL, "id" INTEGER NOT NULL, "created_at" TEXT NOT NULL)`);
    const keys = ID_TABLES.flatMap(({ table, rows }) =>
      rows(dataset).map((r) => onRow(table, r.id, () => `(${quote(table)}, ${sqlInt(r.id)}, ${sqlLegacyTime(r.createdAt)})`)),
    );
    for (let i = 0; i < keys.length; i += KEYS_PER_STATEMENT) {
      statements.push(`INSERT INTO "_data_keys" ("tbl", "id", "created_at") VALUES ${keys.slice(i, i + KEYS_PER_STATEMENT).join(", ")}`);
    }
  }
  const expressions: Record<string, string> = {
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
  statements.push(
    `INSERT INTO "_import_guard" (${guards.map((g) => `"${g}"`).join(", ")}) SELECT ${guards.map((g) => expressions[g]).join(", ")}`,
  );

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
    // 表示順は、最初に入れるときだけ旧番号。座標・place_id・非表示は、店の確認のテーブルと定期の処理が書くので触らない
    statements.push(
      onRow("izakayas", s.id, () =>
        upsert(
          "izakayas",
          ["id", "name", "description", "sort_order", "created_at", "updated_at"],
          [sqlInt(s.id), sqlString(s.name), sqlNullableString(s.description), sqlInt(s.id), sqlLegacyTime(s.createdAt), sqlLegacyTime(s.updatedAt)],
          ["name", "description", "created_at", "updated_at"],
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

  // 6. DB の印
  statements.push(
    `INSERT INTO "db_meta" ("key", "value") VALUES ('dataset', '${input.marker}') ON CONFLICT ("key") DO UPDATE SET "value" = excluded."value"`,
  );

  // 7. 片付け（--rehearse-failure では、検査のテーブルを消す代わりに、わざと失敗する文を置く）
  if (migration) statements.push(`DROP TABLE "_data_keys"`);
  if (input.rehearseFailure) {
    statements.push(`UPDATE "sqlite_sequence" SET "seq" = "seq"`);
    statements.push(`INSERT INTO "_import_guard" ("${REHEARSE_GUARD}") VALUES (1)`);
  } else {
    statements.push(`DROP TABLE "_import_guard"`);
  }
  return statements;
}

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
