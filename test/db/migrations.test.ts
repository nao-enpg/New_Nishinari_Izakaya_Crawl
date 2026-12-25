// マイグレーションの結合テスト（specs/002-data-migration の spec の US5 の受け入れシナリオ 4・5、FR-016・FR-046、
// research.md R-04・R-13 の「マイグレーション」、contracts/checks-and-seed.md の「マイグレーションを途中の版まで当てる道具」）。
//
// 前もってマイグレーションを当てない D1（env.MIGRATION_TEST_DB）に、test/helpers/migrate-to.ts で途中の版まで当て、
// 合成データを入れてから残りを当てる。F2 にはテーブルの作り直しのマイグレーションが無いので、Prisma が作るのと同じ形の
// 試しの作り直し（テストの中だけの SQL。旅程表のテーブル）を足して、作り直しの決まった文（scripts/lib/redefine-guard.ts）が
// 働くことを確かめる。後の機能で作り直しのマイグレーションを足すときは、同じ流れで本物のマイグレーションを確かめる。

import type { D1Migration } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { toDbDateTime } from "../../app/lib/db-datetime";
import { TAG_CATEGORY_SEED_SQL } from "../../app/lib/tag-categories";
import { REDEFINE_GUARD_HEAD, REDEFINE_GUARD_TAIL_FK, REDEFINE_GUARD_TAIL_SEQ } from "../../scripts/lib/redefine-guard.ts";
import { buildSeedStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_DATASET } from "../../scripts/seed/synthetic.ts";
import { migrateRest, migrateTo, resetMigrationTestDb } from "../helpers/migrate-to";

const db = env.MIGRATION_TEST_DB;
const NOW = new Date("2026-12-06T03:00:00.000Z");
const T = toDbDateTime(NOW);
const TRIAL = "9999_試しの作り直し.sql";
const DATA_TABLES = ["tags", "izakayas", "users", "plans", "izakaya_tags", "plan_items", "favorites"] as const;

async function seed(): Promise<void> {
  // タグの見出しを入れる文（C-054）は、tags.category の列（マイグレーション 0006）が要るので、途中の版に入れるときは除く
  await db.batch(
    buildSeedStatements(NOW)
      .filter((s) => s !== TAG_CATEGORY_SEED_SQL)
      .map((s) => db.prepare(s)),
  );
}

async function counts(): Promise<Record<string, number>> {
  const results = await db.batch(DATA_TABLES.map((t) => db.prepare(`SELECT count(*) AS "n" FROM "${t}"`)));
  return Object.fromEntries(DATA_TABLES.map((t, i) => [t, (results[i]!.results[0] as { n: number }).n]));
}

async function fkViolations(): Promise<unknown[]> {
  return (await db.prepare("PRAGMA foreign_key_check").all()).results;
}

async function seq(table: string): Promise<number | null> {
  const row = await db.prepare(`SELECT "seq" FROM "sqlite_sequence" WHERE "name" = ?`).bind(table).first<{ seq: number }>();
  return row?.seq ?? null;
}

/** 旅程表の店ごとの、指す旅程表と店 */
async function itemParents(): Promise<unknown[]> {
  return (await db.prepare(`SELECT "id", "plan_id", "izakaya_id", "position" FROM "plan_items" ORDER BY "id"`).all()).results;
}

async function tableNames(): Promise<string[]> {
  return (await db.prepare(`SELECT "name" FROM "sqlite_master" WHERE "type" = 'table' ORDER BY "name"`).all<{ name: string }>()).results.map(
    (r) => r.name,
  );
}

async function appliedMigrations(): Promise<string[]> {
  return (await db.prepare(`SELECT "name" FROM "d1_migrations" ORDER BY "id"`).all<{ name: string }>()).results.map((r) => r.name);
}

/** 新しいサイトで旅程表を1つ作り（番号は記録の続き）、消す。番号の記録だけが進む（消した番号を作り直しの後に使わないかを見る） */
async function createAndDeletePlan(): Promise<number> {
  const row = await db
    .prepare(`INSERT INTO "plans" ("user_id", "name", "is_public", "description", "created_at", "updated_at") VALUES (3, '消す旅程表', 0, NULL, ?, ?) RETURNING "id"`)
    .bind(T, T)
    .first<{ id: number }>();
  await db.prepare(`DELETE FROM "plans" WHERE "id" = ?`).bind(row!.id).run();
  return row!.id;
}

async function insertPlan(): Promise<number> {
  const row = await db
    .prepare(`INSERT INTO "plans" ("user_id", "name", "is_public", "description", "created_at", "updated_at") VALUES (3, '新しい旅程表', 0, NULL, ?, ?) RETURNING "id"`)
    .bind(T, T)
    .first<{ id: number }>();
  return row!.id;
}

/**
 * 試しの作り直し（Prisma が列の型や既定値を変えるときに作る SQL と同じ形）。旅程表のテーブルを、今の定義のまま作り直す:
 * 新しいテーブルを作る → 行を写す → 古いテーブルを消す → 名前を変える → 索引を作り直す。
 * where を渡すと写す行を絞る（子の行が指す親を消して、参照の壊れを作る）
 */
async function redefinePlans(where = ""): Promise<string[]> {
  const table = await db.prepare(`SELECT "sql" FROM "sqlite_master" WHERE "type" = 'table' AND "name" = 'plans'`).first<{ sql: string }>();
  const indexes = (
    await db
      .prepare(`SELECT "sql" FROM "sqlite_master" WHERE "type" = 'index' AND "tbl_name" = 'plans' AND "sql" IS NOT NULL ORDER BY "name"`)
      .all<{ sql: string }>()
  ).results.map((r) => r.sql);
  const columns = (await db.prepare(`SELECT "name" FROM pragma_table_info('plans') ORDER BY "cid"`).all<{ name: string }>()).results
    .map((r) => `"${r.name}"`)
    .join(", ");
  expect(table!.sql).toMatch(/^CREATE TABLE "plans" \(/);
  return [
    "PRAGMA defer_foreign_keys=ON",
    "PRAGMA foreign_keys=OFF",
    table!.sql.replace(/^CREATE TABLE "plans"/, 'CREATE TABLE "new_plans"'),
    `INSERT INTO "new_plans" (${columns}) SELECT ${columns} FROM "plans"${where}`,
    `DROP TABLE "plans"`,
    `ALTER TABLE "new_plans" RENAME TO "plans"`,
    ...indexes,
    "PRAGMA foreign_keys=ON",
    "PRAGMA defer_foreign_keys=OFF",
  ];
}

/** 作り直しの SQL に、決まった文（前に1文、後ろに6文）を付ける */
function guarded(body: string[]): string[] {
  return [...REDEFINE_GUARD_HEAD, ...body, ...REDEFINE_GUARD_TAIL_SEQ, ...REDEFINE_GUARD_TAIL_FK];
}

function withTrial(queries: string[]): D1Migration[] {
  return [...env.TEST_MIGRATIONS, { name: TRIAL, queries }];
}

beforeEach(async () => {
  await resetMigrationTestDb(db);
});

describe("合成データを入れた DB に、すべてのマイグレーションを当てる（シナリオ 4、FR-046）", () => {
  it("最初の版の後に合成データを入れ、残りを当てても、行の数と参照が変わらない", async () => {
    // F2 のマイグレーションは 1 つ。後の機能でマイグレーションが増えると、残りの分が当たる
    await migrateTo(db, 1);
    await seed();
    const before = await counts();
    const parents = await itemParents();
    await migrateRest(db);
    expect(await counts()).toEqual(before);
    expect(await itemParents()).toEqual(parents);
    expect(await fkViolations()).toEqual([]);
    expect(await appliedMigrations()).toEqual(env.TEST_MIGRATIONS.map((m) => m.name));
    const d = SYNTHETIC_SEED_DATASET;
    expect(before).toEqual({
      tags: d.tags.length,
      izakayas: d.izakayas.length,
      users: d.users.length,
      plans: d.plans.length,
      izakaya_tags: d.izakayaTags.length,
      plan_items: d.planItems.length,
      favorites: d.favorites.length,
    });
  });

  it("途中の版を超える n は受け付けない（道具の約束）", async () => {
    await expect(migrateTo(db, env.TEST_MIGRATIONS.length + 1)).rejects.toThrow(RangeError);
  });
});

describe("テーブルの作り直しの決まった文（シナリオ 5、FR-016、research.md R-04）", () => {
  it("決まった文を付けた作り直しでは、行の数・子の行が指す親・番号の記録（消した番号を使わない）が保たれる", async () => {
    await migrateRest(db);
    await seed();
    const deleted = await createAndDeletePlan();
    const before = await counts();
    const parents = await itemParents();
    const seqBefore = await seq("plans");
    expect(seqBefore).toBe(deleted);

    await migrateRest(db, withTrial(guarded(await redefinePlans())));

    expect(await appliedMigrations()).toContain(TRIAL);
    expect(await counts()).toEqual(before);
    expect(await itemParents()).toEqual(parents);
    expect(await fkViolations()).toEqual([]);
    expect(await seq("plans")).toBe(seqBefore);
    expect(await insertPlan()).toBe(deleted + 1);
    // 決まった文の一時のテーブルは残らない
    const names = await tableNames();
    for (const temp of ["_seq_keep", "_fk_guard", "new_plans"]) expect(names).not.toContain(temp);
  });

  it("決まった文が無いと、番号の記録が「今ある最大の番号」に戻り、消した番号をもう一度使う（決まった文が要る理由）", async () => {
    await migrateRest(db);
    await seed();
    const deleted = await createAndDeletePlan();
    const maxExisting = Math.max(...SYNTHETIC_SEED_DATASET.plans.map((p) => p.id));
    expect(deleted).toBeGreaterThan(maxExisting);

    await migrateRest(db, withTrial(await redefinePlans()));

    expect(await seq("plans")).toBe(maxExisting);
    expect(await insertPlan()).toBe(deleted); // 消した番号をもう一度使ってしまう
  });

  it("参照の壊れがあると、決まった文でマイグレーションごと失敗し、何も変わらない", async () => {
    await migrateRest(db);
    await seed();
    const before = await counts();
    const parents = await itemParents();
    const seqBefore = await seq("plans");
    // 旅程表 1（旅程表の店がある）を写さない作り直し
    await expect(migrateRest(db, withTrial(guarded(await redefinePlans(` WHERE "id" <> 1`))))).rejects.toThrow(/constraint failed/i);

    expect(await appliedMigrations()).not.toContain(TRIAL);
    expect(await counts()).toEqual(before);
    expect(await itemParents()).toEqual(parents);
    expect(await seq("plans")).toBe(seqBefore);
    const names = await tableNames();
    for (const temp of ["_seq_keep", "_fk_guard", "new_plans"]) expect(names).not.toContain(temp);
  });
});

// F3 の sessions テーブル（specs/003-auth-mypage の data-model.md の sessions、research.md R-02）。
// 全部のマイグレーションを当てた env.DB の定義を読む。作り直しは無いので、users の列は F2 のままであること
describe("sessions テーブル（F3。data-model.md の sessions、research.md R-02）", () => {
  type Column = { name: string; type: string; notnull: number; pk: number };

  async function columns(table: string): Promise<Column[]> {
    return (
      await env.DB.prepare(`SELECT "name", "type", "notnull", "pk" FROM pragma_table_info(?) ORDER BY "cid"`).bind(table).all<Column>()
    ).results;
  }

  it("列は id_hash・user_id・created_at・expires_at で、id_hash が主キー", async () => {
    expect(await columns("sessions")).toEqual([
      { name: "id_hash", type: "TEXT", notnull: 1, pk: 1 },
      { name: "user_id", type: "INTEGER", notnull: 1, pk: 0 },
      { name: "created_at", type: "DATETIME", notnull: 1, pk: 0 },
      { name: "expires_at", type: "DATETIME", notnull: 1, pk: 0 },
    ]);
  });

  it("索引は sessions_user_id_idx（user_id）と sessions_expires_at_idx（expires_at）", async () => {
    const indexes = (
      await env.DB.prepare(`SELECT "name" FROM pragma_index_list('sessions') WHERE "origin" = 'c' ORDER BY "name"`).all<{ name: string }>()
    ).results.map((r) => r.name);
    expect(indexes).toEqual(["sessions_expires_at_idx", "sessions_user_id_idx"]);
    for (const [index, column] of [
      ["sessions_user_id_idx", "user_id"],
      ["sessions_expires_at_idx", "expires_at"],
    ] as const) {
      const cols = (await env.DB.prepare(`SELECT "name" FROM pragma_index_info(?) ORDER BY "seqno"`).bind(index).all<{ name: string }>()).results;
      expect(cols.map((c) => c.name), index).toEqual([column]);
    }
  });

  it("user_id の参照は users.id で、ON DELETE NO ACTION・ON UPDATE NO ACTION", async () => {
    const fks = (
      await env.DB.prepare(`SELECT "table", "from", "to", "on_update", "on_delete" FROM pragma_foreign_key_list('sessions')`).all()
    ).results;
    expect(fks).toEqual([{ table: "users", from: "user_id", to: "id", on_update: "NO ACTION", on_delete: "NO ACTION" }]);
  });

  it("users の列は F2 のまま変わらない", async () => {
    expect((await columns("users")).map((c) => c.name)).toEqual(["id", "name", "google_sub", "created_at", "updated_at"]);
  });

  it("migrations/ の2つ目が sessions を作り、F2 の0001の後に当てても行の数と参照が変わらない", async () => {
    await resetMigrationTestDb(db);
    await migrateTo(db, 1);
    await seed();
    const before = await counts();
    await migrateRest(db);
    expect(await counts()).toEqual(before);
    expect(await fkViolations()).toEqual([]);
    expect(await tableNames()).toContain("sessions");
    expect(await appliedMigrations()).toEqual(env.TEST_MIGRATIONS.map((m) => m.name));
  });
});
