// マイグレーションを途中の版まで当てる道具（specs/002-data-migration の research.md R-04、
// contracts/checks-and-seed.md の「マイグレーションを途中の版まで当てる道具」）。
//
// テストの前に全部のマイグレーションを当てる env.DB とは別の、何も当てていない D1（env.MIGRATION_TEST_DB。vitest.config.ts）に使う。
// テーブルを作り直すマイグレーションを足す機能は、次の流れで確かめる（F2 では、決まった文を付けた試しの作り直しで確かめる。T062）。
//   1. resetMigrationTestDb(db) でまっさらにする
//   2. migrateTo(db, n) で、作り直しの直前の版まで当てる
//   3. その版の生の SQL で合成の行を入れる（番号を消した行も作る）
//   4. migrateRest(db) で残りを当てる
//   5. 行の数・子の行が指す親・PRAGMA foreign_key_check・番号の記録（消した番号を使わない）を確かめる
//
// 当て方は cloudflare:test の applyD1Migrations と同じ（マイグレーションごとに1つの batch。当てた名前を d1_migrations に記録し、2回は当てない）。
import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env } from "cloudflare:workers";

/** migrations/ の最初から n 個（1 から数える）を当てる。当て済みのものは飛ばす */
export async function migrateTo(db: D1Database, n: number, migrations: D1Migration[] = env.TEST_MIGRATIONS): Promise<void> {
  if (!Number.isInteger(n) || n < 0 || n > migrations.length) {
    throw new RangeError(`n は 0 から ${migrations.length} まで（受け取ったのは ${n}）`);
  }
  await applyD1Migrations(db, migrations.slice(0, n));
}

/**
 * まだ当てていない残りを当てる。テストの中だけの試しのマイグレーション（作り直しの SQL など）を足すときは、
 * migrations に [...env.TEST_MIGRATIONS, { name: "9999_試し.sql", queries: [...] }] を渡す
 */
export async function migrateRest(db: D1Database, migrations: D1Migration[] = env.TEST_MIGRATIONS): Promise<void> {
  await applyD1Migrations(db, migrations);
}

/** 何も当てていない状態に戻す（テーブル・索引・番号の記録を消す）。同じファイルの中のテストの間で使う */
export async function resetMigrationTestDb(db: D1Database): Promise<void> {
  const { results } = await db
    .prepare(`SELECT "name" FROM "sqlite_master" WHERE "type" = 'table' AND "name" NOT LIKE 'sqlite_%' AND "name" NOT LIKE '_cf_%'`)
    .all<{ name: string }>();
  const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
  const statements = [
    // 子のテーブルが残っていても親を消せるように、参照の検査をまとまりの終わりまで待たせる（全部消すので、終わりには違反が無い）
    db.prepare("PRAGMA defer_foreign_keys = ON"),
    ...results.map((r) => db.prepare(`DROP TABLE ${quote(r.name)}`)),
  ];
  await db.batch(statements);
  const seq = await db.prepare(`SELECT 1 FROM "sqlite_master" WHERE "name" = 'sqlite_sequence'`).first();
  if (seq) await db.prepare('DELETE FROM "sqlite_sequence"').run();
}
