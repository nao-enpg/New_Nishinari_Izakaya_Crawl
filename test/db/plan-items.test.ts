// 旅程表の店の文の結合テスト（app/lib/plans.server.ts の addPlanItem。specs/005-plans の data-model.md の 3「店の追加」、research.md R-02・R-03、tasks.md T023）。
// ローカルの D1（合成データ。モックにしない）で確かめる。合成データは scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET（pnpm db:seed と同じ文）。
// - 旅程表 1: ユーザー1・店 1・2・1（位置 0〜2）、3: ユーザー1・店なし、4: ユーザー2・店 4・7（位置 0・1）、7: ユーザー1・店 7 件（位置 0〜6）
// - 店 8 は非表示、店 7 は place_id が無い（どちらも載せていない店）
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { toDbDateTime } from "../../app/lib/db-datetime";
import { addPlanItem } from "../../app/lib/plans.server";
import { buildSeedStatements } from "../../scripts/seed/seed-sql.ts";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const NOW = new Date("2026-12-09T04:05:06.789Z");

const OWN_PLAN = 1;
const OWN_EMPTY_PLAN = 3;
const OWN_MANY_PLAN = 7;
const OTHER_PLAN = 4;
const LISTED_SHOP = 2;
const HIDDEN_SHOP = 8;
const NO_PLACE_SHOP = 7;
const MISSING_SHOP = 9999;
const MISSING_PLAN = 9999;

beforeEach(async () => {
  await env.DB.batch(
    ["sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch(buildSeedStatements(SEED_TIME).map((s) => env.DB.prepare(s)));
});

type ItemRow = { id: number; plan_id: number; izakaya_id: number; position: number; created_at: string; updated_at: string };

async function itemRows(planId?: number): Promise<ItemRow[]> {
  const sql = `SELECT id, plan_id, izakaya_id, position, created_at, updated_at FROM plan_items`;
  const result =
    planId === undefined
      ? await env.DB.prepare(`${sql} ORDER BY id`).all<ItemRow>()
      : await env.DB.prepare(`${sql} WHERE plan_id = ?1 ORDER BY position, id`).bind(planId).all<ItemRow>();
  return result.results;
}

describe("addPlanItem（店の追加。R17）", () => {
  it("自分の旅程表の最後（今の最大 + 1）に足し、旅程表の番号を返す。日時は今", async () => {
    const before = await itemRows(OWN_PLAN);
    expect(before.map((r) => r.position)).toEqual([0, 1, 2]);

    expect(await addPlanItem(env.DB, 1, OWN_PLAN, LISTED_SHOP, NOW)).toBe(OWN_PLAN);

    const after = await itemRows(OWN_PLAN);
    expect(after).toHaveLength(before.length + 1);
    const added = after.at(-1)!;
    expect(added).toMatchObject({ plan_id: OWN_PLAN, izakaya_id: LISTED_SHOP, position: 3 });
    expect(added.created_at).toBe(toDbDateTime(NOW));
    expect(added.updated_at).toBe(toDbDateTime(NOW));
    // 既にあった行は変わらない
    expect(after.slice(0, 3)).toEqual(before);
  });

  it("店の無い旅程表では位置 0", async () => {
    expect(await addPlanItem(env.DB, 1, OWN_EMPTY_PLAN, LISTED_SHOP, NOW)).toBe(OWN_EMPTY_PLAN);
    expect(await itemRows(OWN_EMPTY_PLAN)).toMatchObject([{ izakaya_id: LISTED_SHOP, position: 0 }]);
  });

  it("同じ店をもう一度足すと、もう1件として最後に入る（D-014）", async () => {
    await addPlanItem(env.DB, 1, OWN_EMPTY_PLAN, LISTED_SHOP, NOW);
    await addPlanItem(env.DB, 1, OWN_EMPTY_PLAN, LISTED_SHOP, NOW);
    const rows = await itemRows(OWN_EMPTY_PLAN);
    expect(rows.map((r) => [r.izakaya_id, r.position])).toEqual([
      [LISTED_SHOP, 0],
      [LISTED_SHOP, 1],
    ]);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2);
  });

  it("外した後の間の空いた位置でも、今の最大 + 1 の最後に入る", async () => {
    // 位置 0〜6 のうち、位置 3・4 の行を外して間を空ける（最大は 6 のまま）
    const rows = await itemRows(OWN_MANY_PLAN);
    await env.DB.prepare(`DELETE FROM plan_items WHERE id IN (?1, ?2)`).bind(rows[3]!.id, rows[4]!.id).run();
    expect((await itemRows(OWN_MANY_PLAN)).map((r) => r.position)).toEqual([0, 1, 2, 5, 6]);

    await addPlanItem(env.DB, 1, OWN_MANY_PLAN, LISTED_SHOP, NOW);
    expect((await itemRows(OWN_MANY_PLAN)).map((r) => r.position)).toEqual([0, 1, 2, 5, 6, 7]);

    // 最後の行を外しても、残った最大 + 1
    const last = (await itemRows(OWN_MANY_PLAN)).at(-1)!;
    await env.DB.prepare(`DELETE FROM plan_items WHERE id = ?1`).bind(last.id).run();
    await addPlanItem(env.DB, 1, OWN_MANY_PLAN, LISTED_SHOP, NOW);
    expect((await itemRows(OWN_MANY_PLAN)).map((r) => r.position)).toEqual([0, 1, 2, 5, 6, 7]);
  });

  it("ほかの旅程表の位置・行に触らない", async () => {
    const others = await itemRows(OWN_MANY_PLAN);
    await addPlanItem(env.DB, 1, OWN_PLAN, LISTED_SHOP, NOW);
    expect(await itemRows(OWN_MANY_PLAN)).toEqual(others);
  });

  it("他人の旅程表は null で、行が増えない（持ち主は文の中で確かめる）", async () => {
    const before = await itemRows();
    expect(await addPlanItem(env.DB, 1, OTHER_PLAN, LISTED_SHOP, NOW)).toBeNull();
    expect(await itemRows()).toEqual(before);
  });

  it("無い旅程表は null で、行が増えない", async () => {
    const before = await itemRows();
    expect(await addPlanItem(env.DB, 1, MISSING_PLAN, LISTED_SHOP, NOW)).toBeNull();
    expect(await itemRows()).toEqual(before);
  });

  it("無い店は null で、行が増えない", async () => {
    const before = await itemRows();
    expect(await addPlanItem(env.DB, 1, OWN_PLAN, MISSING_SHOP, NOW)).toBeNull();
    expect(await itemRows()).toEqual(before);
  });

  it("非表示の店・place_id の無い店は null で、行が増えない", async () => {
    const before = await itemRows();
    expect(await addPlanItem(env.DB, 1, OWN_PLAN, HIDDEN_SHOP, NOW)).toBeNull();
    expect(await addPlanItem(env.DB, 1, OWN_PLAN, NO_PLACE_SHOP, NOW)).toBeNull();
    expect(await itemRows()).toEqual(before);
  });

  it("後から非表示にした店・place_id を消した店も足せない", async () => {
    await env.DB.prepare(`UPDATE izakayas SET hidden = 1 WHERE id = ?1`).bind(LISTED_SHOP).run();
    expect(await addPlanItem(env.DB, 1, OWN_PLAN, LISTED_SHOP, NOW)).toBeNull();
    await env.DB.prepare(`UPDATE izakayas SET hidden = 0, place_id = NULL WHERE id = ?1`).bind(LISTED_SHOP).run();
    expect(await addPlanItem(env.DB, 1, OWN_PLAN, LISTED_SHOP, NOW)).toBeNull();
    expect(await itemRows(OWN_PLAN)).toHaveLength(3);
  });

  it("持ち主はユーザーの番号で決まる（ユーザー2は、ユーザー1の旅程表に足せない。自分の旅程表には足せる）", async () => {
    expect(await addPlanItem(env.DB, 2, OWN_PLAN, LISTED_SHOP, NOW)).toBeNull();
    expect(await addPlanItem(env.DB, 2, OTHER_PLAN, LISTED_SHOP, NOW)).toBe(OTHER_PLAN);
    expect((await itemRows(OTHER_PLAN)).map((r) => [r.izakaya_id, r.position])).toEqual([
      [4, 0],
      [7, 1],
      [LISTED_SHOP, 2],
    ]);
  });
});
