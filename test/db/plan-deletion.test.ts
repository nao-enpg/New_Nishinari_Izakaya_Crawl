// 旅程表の削除のテスト（specs/002-data-migration の FR-044・SC-003、data-model.md の「関係（参照）」、research.md R-13、憲法 II・III）。
// 旅程表の店 → 旅程表の2文を1つの batch() で消すこと、途中の失敗で何も残らないこと、持ち主でないユーザーの番号では
// 1件も消えないことを、合成データを入れたローカルの D1 で確かめる。
// 注: deletePlan はユーザーの番号を必ず受け取るので、未ログインの場合はこの関数では起きない。未ログインで消せないことは、
// F5 の画面のテストで確かめる（憲法 VI）。

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { deletePlan } from "../../app/lib/plan-deletion.server";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";

const NOW = new Date("2026-12-06T03:00:00.000Z");
const TABLES = ["tags", "izakayas", "users", "plans", "izakaya_tags", "plan_items", "favorites"] as const;

/** 合成データ（scripts/seed/synthetic.ts）: 旅程表 1（ユーザー 1、店 3 つ）・3（ユーザー 1、店なし）・4（ユーザー 2、店 2 つ）。F5 の合成データで、番号の続きに旅程表が増えている */
const PLAN_OF_USER1 = 1;
const EMPTY_PLAN_OF_USER1 = 3;
const PLAN_OF_USER2 = 4;

async function dump(): Promise<Record<string, unknown[]>> {
  const results = await env.DB.batch(TABLES.map((t) => env.DB.prepare(`SELECT * FROM "${t}" ORDER BY 1, 2`)));
  return Object.fromEntries(TABLES.map((t, i) => [t, results[i]!.results]));
}

async function planIds(): Promise<number[]> {
  return (await env.DB.prepare(`SELECT "id" FROM "plans" ORDER BY "id"`).all<{ id: number }>()).results.map((r) => r.id);
}

async function itemsOf(planId: number): Promise<number> {
  const row = await env.DB.prepare(`SELECT count(*) AS "n" FROM "plan_items" WHERE "plan_id" = ?`).bind(planId).first<{ n: number }>();
  return row!.n;
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(NOW), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
  await env.DB.prepare(`DROP TRIGGER IF EXISTS "fail_plan_delete"`).run();
});

describe("持ち主が消す", () => {
  it("旅程表の店と旅程表が消え、ほかの旅程表・店・お気に入りは残る", async () => {
    const before = await dump();
    expect(await itemsOf(PLAN_OF_USER1)).toBeGreaterThan(0);

    expect(await deletePlan(env.DB, { planId: PLAN_OF_USER1, userId: 1 })).toEqual({ deleted: true });

    // 合成データの旅程表が増えても通るよう、番号を書き並べず、「消す前の番号から消した旅程表だけが無くなった」を確かめる
    const remaining = await planIds();
    expect(remaining).not.toContain(PLAN_OF_USER1);
    expect(remaining).toEqual(expect.arrayContaining([EMPTY_PLAN_OF_USER1, PLAN_OF_USER2]));
    expect(remaining).toEqual((before.plans as { id: number }[]).map((r) => r.id).filter((id) => id !== PLAN_OF_USER1));
    expect(await itemsOf(PLAN_OF_USER1)).toBe(0);
    const after = await dump();
    const keptItems = (before.plan_items as { plan_id: number }[]).filter((r) => r.plan_id !== PLAN_OF_USER1);
    expect(after.plan_items).toEqual(keptItems);
    for (const table of ["tags", "izakayas", "users", "izakaya_tags", "favorites"]) expect(after[table], table).toEqual(before[table]);
    expect(await env.DB.prepare("PRAGMA foreign_key_check").all().then((r) => r.results)).toEqual([]);
  });

  it("店の無い旅程表も消える", async () => {
    const beforeIds = await planIds();
    expect(await deletePlan(env.DB, { planId: EMPTY_PLAN_OF_USER1, userId: 1 })).toEqual({ deleted: true });
    const remaining = await planIds();
    expect(remaining).not.toContain(EMPTY_PLAN_OF_USER1);
    expect(remaining).toEqual(expect.arrayContaining([PLAN_OF_USER1, PLAN_OF_USER2]));
    expect(remaining).toEqual(beforeIds.filter((id) => id !== EMPTY_PLAN_OF_USER1));
  });
});

describe("持ち主でない・無い旅程表（憲法 III）", () => {
  it("持ち主でないユーザーの番号では、旅程表の店も旅程表も1件も消えない", async () => {
    const before = await dump();
    expect(await deletePlan(env.DB, { planId: PLAN_OF_USER2, userId: 1 })).toEqual({ deleted: false });
    expect(await deletePlan(env.DB, { planId: PLAN_OF_USER1, userId: 2 })).toEqual({ deleted: false });
    expect(await deletePlan(env.DB, { planId: PLAN_OF_USER1, userId: 3 })).toEqual({ deleted: false });
    expect(await dump()).toEqual(before);
  });

  it("無い旅程表の番号では、何も消えない", async () => {
    const before = await dump();
    expect(await deletePlan(env.DB, { planId: 2, userId: 1 })).toEqual({ deleted: false }); // 欠番
    expect(await deletePlan(env.DB, { planId: 999, userId: 1 })).toEqual({ deleted: false });
    expect(await dump()).toEqual(before);
  });
});

describe("1つのまとまりで消す（FR-044、SC-003）", () => {
  it("旅程表を消す文が失敗すると、先に消した旅程表の店も残る（何も残らない＝何も消えない）", async () => {
    const before = await dump();
    // テストの中だけのトリガーで、旅程表 1 の削除を失敗させる
    await env.DB.prepare(
      `CREATE TRIGGER "fail_plan_delete" BEFORE DELETE ON "plans" WHEN OLD."id" = ${PLAN_OF_USER1} BEGIN SELECT RAISE(ABORT, 'synthetic delete failure'); END`,
    ).run();
    await expect(deletePlan(env.DB, { planId: PLAN_OF_USER1, userId: 1 })).rejects.toThrow(/synthetic delete failure/);
    await env.DB.prepare(`DROP TRIGGER "fail_plan_delete"`).run();
    expect(await dump()).toEqual(before);
    expect(await itemsOf(PLAN_OF_USER1)).toBeGreaterThan(0);
  });
});
