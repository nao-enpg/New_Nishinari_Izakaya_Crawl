// テーブルの作り直しの決まった文（specs/002-data-migration の research.md R-04、S-01・S-04、FR-016）。
//
// Prisma の作った作り直しの SQL（PRAGMA defer_foreign_keys=ON … PRAGMA defer_foreign_keys=OFF）の
// 前（ファイルの最初の文）に HEAD を、後ろ（ファイルの最後の 6 文）に TAIL_SEQ と TAIL_FK をこの順で、1行に1文で写す。
// - HEAD・TAIL_SEQ: 作り直しで番号の記録（sqlite_sequence）が「今ある最大の番号」に戻るのを防ぎ、消した番号を使わないようにする
// - TAIL_FK: 参照の壊れがあれば、マイグレーションごと失敗させる（D1 はマイグレーションのファイル全体を1つのまとまりで当てる）
//
// scripts/check-migrations.ts（CI の検査）は、この文字列と比べる。workerd のテスト（test/db/migrations.test.ts）も
// この定数で試しの作り直しを当てるので、外の部品を読み込まない（Node と workerd の両方で読み込める）。

export const REDEFINE_GUARD_HEAD: readonly string[] = [
  'CREATE TABLE "_seq_keep" AS SELECT "name", "seq" FROM "sqlite_sequence";',
];

export const REDEFINE_GUARD_TAIL_SEQ: readonly string[] = [
  'UPDATE "sqlite_sequence" SET "seq" = (SELECT "k"."seq" FROM "_seq_keep" AS "k" WHERE "k"."name" = "sqlite_sequence"."name") WHERE "seq" < (SELECT "k"."seq" FROM "_seq_keep" AS "k" WHERE "k"."name" = "sqlite_sequence"."name");',
  'INSERT INTO "sqlite_sequence" ("name", "seq") SELECT "k"."name", "k"."seq" FROM "_seq_keep" AS "k" WHERE NOT EXISTS (SELECT 1 FROM "sqlite_sequence" AS "s" WHERE "s"."name" = "k"."name") AND EXISTS (SELECT 1 FROM "sqlite_master" AS "m" WHERE "m"."type" = \'table\' AND "m"."name" = "k"."name");',
  'DROP TABLE "_seq_keep";',
];

export const REDEFINE_GUARD_TAIL_FK: readonly string[] = [
  'CREATE TABLE "_fk_guard" ("violations" INTEGER NOT NULL CHECK ("violations" = 0));',
  'INSERT INTO "_fk_guard" SELECT count(*) FROM pragma_foreign_key_check;',
  'DROP TABLE "_fk_guard";',
];

/** Prisma の作った作り直しの SQL に、決まった文を付ける（テストと、作り直しのマイグレーションを書くときに使う） */
export function withRedefineGuard(generatedSql: string): string {
  const lines = (statements: readonly string[]) => statements.join("\n");
  return [
    "-- テーブルの作り直しの決まった文（前）。research.md R-04",
    lines(REDEFINE_GUARD_HEAD),
    "",
    generatedSql.trimEnd(),
    "",
    "-- テーブルの作り直しの決まった文（後ろ）。research.md R-04",
    lines(REDEFINE_GUARD_TAIL_SEQ),
    lines(REDEFINE_GUARD_TAIL_FK),
    "",
  ].join("\n");
}
