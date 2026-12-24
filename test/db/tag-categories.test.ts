// タグの見出しを入れるマイグレーションと取り込み（差分台帳 C-054。app/lib/tag-categories.ts）。
// - マイグレーション: 0005 まで当てた D1 にタグを入れてから 0006 を当て、今あるタグに見出しが入ること
// - 取り込み: 本番（P7）はマイグレーションの後にタグを取り込むので、取り込みでも見出しが入り、DB で変えた見出しは上書きしないこと

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset, DatasetReport } from "../../scripts/migrate/lib/dataset-types.ts";
import { buildImportStatements } from "../../scripts/migrate/lib/import-sql.ts";
import { SYNTHETIC_DATASET } from "../../scripts/seed/synthetic.ts";
import { migrateRest, migrateTo, resetMigrationTestDb } from "../helpers/migrate-to";

const T = "2026-12-24 10:00:00.000";

describe("マイグレーション 0006（今あるタグに見出しを入れる）", () => {
  const db = env.MIGRATION_TEST_DB;

  beforeEach(async () => {
    await resetMigrationTestDb(db);
  });

  it("名前の前後の空白を無視して見出しを入れ、知らない名前と公衆トイレは空のまま。行の数は変わらない", async () => {
    await migrateTo(db, 5);
    const names = ["西成エリア", " 立ち呑み ", "朝呑み", "串カツ", "喫茶店", "銭湯", "公衆トイレ", "合成のタグ"];
    await db.batch(
      names.map((name, i) =>
        db
          .prepare(`INSERT INTO "tags" ("id", "name", "sort_order", "created_at", "updated_at") VALUES (?, ?, ?, ?, ?)`)
          .bind(i + 1, name, i + 1, T, T),
      ),
    );
    await migrateRest(db);
    const { results } = await db.prepare(`SELECT "id", "category" FROM "tags" ORDER BY "id"`).all<{ id: number; category: string | null }>();
    expect(results).toEqual([
      { id: 1, category: "area" },
      { id: 2, category: "style" },
      { id: 3, category: "time" },
      { id: 4, category: "food" },
      { id: 5, category: "mood" },
      { id: 6, category: "after" },
      { id: 7, category: null },
      { id: 8, category: null },
    ]);
  });
});

describe("取り込み（本番はマイグレーションの後にタグが入る）", () => {
  const NEXT_IDS: DatasetReport["nextIds"] = { users: 4, izakayas: 9, tags: 6, plans: 5, planItems: 7, favorites: 3 };
  const importData = async (d: Dataset) => {
    const statements = buildImportStatements({ marker: "migration", data: { dataset: d, report: { nextIds: NEXT_IDS } }, rehearseFailure: false });
    await env.DB.batch(statements.map((s) => env.DB.prepare(s)));
  };
  const categories = async () =>
    (await env.DB.prepare(`SELECT "id", "category" FROM "tags" ORDER BY "id"`).all<{ id: number; category: string | null }>()).results;

  beforeEach(async () => {
    await env.DB.batch(
      ["izakaya_reviews", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
        env.DB.prepare(`DELETE FROM "${t}"`),
      ),
    );
  });

  it("取り込んだタグのうち、名前が分かるものに見出しが入る（合成データのカラオケ・ホルモン）", async () => {
    await importData(structuredClone(SYNTHETIC_DATASET));
    expect(await categories()).toEqual([
      { id: 1, category: null },
      { id: 2, category: null },
      { id: 3, category: null },
      { id: 4, category: "after" },
      { id: 5, category: "food" },
    ]);
  });

  it("DB で変えた見出しは、取り込み直しても上書きしない", async () => {
    await importData(structuredClone(SYNTHETIC_DATASET));
    await env.DB.prepare(`UPDATE "tags" SET "category" = 'mood' WHERE "id" = 4`).run();
    await importData(structuredClone(SYNTHETIC_DATASET));
    expect((await categories()).find((r) => r.id === 4)).toEqual({ id: 4, category: "mood" });
  });
});
