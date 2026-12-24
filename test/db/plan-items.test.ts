// 旅程表の店の文の結合テスト（app/lib/plans.server.ts の addPlanItem・removePlanItem・reorderPlanItems。specs/005-plans の data-model.md の 3「店の追加」「店を外す」「並べ替え」、
// research.md R-02・R-03・R-04、tasks.md T023・T033）。
// ローカルの D1（合成データ。モックにしない）で確かめる。合成データは scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET（pnpm db:seed と同じ文）。
// - 旅程表 1: ユーザー1・店 1・2・1（位置 0〜2。行の番号 1〜3）、3: ユーザー1・店なし、4: ユーザー2・店 4・7（位置 0・1。行の番号 5・6）、7: ユーザー1・店 7 件（位置 0〜6。行の番号 13〜19）
// - 店 8 は非表示、店 7 は place_id が無い（どちらも載せていない店）
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { toDbDateTime } from "../../app/lib/db-datetime";
import { addPlanItem, addPlanItems, removePlanItem, reorderPlanItems } from "../../app/lib/plans.server";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";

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
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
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

// ---- 外す・並べ替え（US3。T033） ----

/** 旅程表 7（ユーザー1・店 7 件）の行の番号（位置の順） */
const MANY_ITEM_IDS = [13, 14, 15, 16, 17, 18, 19];
/** 旅程表 1（ユーザー1・店 3 件）の行の番号（位置の順） */
const OWN_ITEM_IDS = [1, 2, 3];
/** 旅程表 4（ユーザー2）の行の番号 */
const OTHER_ITEM_IDS = [5, 6];

async function orderOf(planId: number): Promise<number[]> {
  return (await itemRows(planId)).map((r) => r.id);
}

describe("removePlanItem（店を外す。R18）", () => {
  it("自分の旅程表の行を消し、旅程表の番号を返す。残りの位置・日時は変わらない（間が空いてもよい）", async () => {
    const before = await itemRows(OWN_MANY_PLAN);
    expect(await removePlanItem(env.DB, 1, MANY_ITEM_IDS[2]!)).toBe(OWN_MANY_PLAN);
    const after = await itemRows(OWN_MANY_PLAN);
    expect(after).toEqual(before.filter((r) => r.id !== MANY_ITEM_IDS[2]));
    expect(after.map((r) => r.position)).toEqual([0, 1, 3, 4, 5, 6]);
  });

  it("ほかの旅程表の行・同じ店の別の行には触らない", async () => {
    const others = (await itemRows()).filter((r) => r.plan_id !== OWN_PLAN);
    // 旅程表 1 は店 1 が2回入っている（行 1 と 3）。1 件だけ外す
    expect(await removePlanItem(env.DB, 1, OWN_ITEM_IDS[0]!)).toBe(OWN_PLAN);
    expect(await orderOf(OWN_PLAN)).toEqual([2, 3]);
    expect((await itemRows()).filter((r) => r.plan_id !== OWN_PLAN)).toEqual(others);
  });

  it("他人の旅程表の行は null で、何も消えない（持ち主は文の中で確かめる）", async () => {
    const before = await itemRows();
    expect(await removePlanItem(env.DB, 1, OTHER_ITEM_IDS[0]!)).toBeNull();
    expect(await removePlanItem(env.DB, 2, OWN_ITEM_IDS[0]!)).toBeNull();
    expect(await itemRows()).toEqual(before);
  });

  it("無い行は null で、何も消えない。2回目は null", async () => {
    const before = await itemRows();
    expect(await removePlanItem(env.DB, 1, 9999)).toBeNull();
    expect(await itemRows()).toEqual(before);
    expect(await removePlanItem(env.DB, 1, OWN_ITEM_IDS[0]!)).toBe(OWN_PLAN);
    expect(await removePlanItem(env.DB, 1, OWN_ITEM_IDS[0]!)).toBeNull();
  });
});

describe("reorderPlanItems（並べ替え。R19）", () => {
  it("組がちょうど同じなら、位置を 0 からの連番に書き換えて ok。updated_at は今、created_at は変わらない", async () => {
    const before = await itemRows(OWN_MANY_PLAN);
    const order = [19, 13, 14, 15, 16, 17, 18];
    expect(await reorderPlanItems(env.DB, 1, 19, order, NOW)).toBe("ok");
    const after = await itemRows(OWN_MANY_PLAN);
    expect(after.map((r) => r.id)).toEqual(order);
    expect(after.map((r) => r.position)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    for (const row of after) {
      expect(row.updated_at).toBe(toDbDateTime(NOW));
      expect(row.created_at).toBe(before.find((b) => b.id === row.id)!.created_at);
    }
  });

  it("間の空いた位置（外した後）も、0 からの連番に書き直す", async () => {
    await removePlanItem(env.DB, 1, 15);
    await removePlanItem(env.DB, 1, 16);
    expect((await itemRows(OWN_MANY_PLAN)).map((r) => r.position)).toEqual([0, 1, 4, 5, 6]);
    expect(await reorderPlanItems(env.DB, 1, 13, [14, 13, 17, 18, 19], NOW)).toBe("ok");
    const after = await itemRows(OWN_MANY_PLAN);
    expect(after.map((r) => [r.id, r.position])).toEqual([
      [14, 0],
      [13, 1],
      [17, 2],
      [18, 3],
      [19, 4],
    ]);
  });

  it("同じ店が2回入った旅程表（行が別）も並べ替えられる", async () => {
    // 旅程表 1: 行 1（店 1）・2（店 2）・3（店 1）
    expect(await reorderPlanItems(env.DB, 1, 3, [3, 2, 1], NOW)).toBe("ok");
    expect((await itemRows(OWN_PLAN)).map((r) => [r.id, r.izakaya_id, r.position])).toEqual([
      [3, 1, 0],
      [2, 2, 1],
      [1, 1, 2],
    ]);
  });

  it("今と同じ順を送っても ok（位置は連番のまま）", async () => {
    expect(await reorderPlanItems(env.DB, 1, 13, MANY_ITEM_IDS, NOW)).toBe("ok");
    expect((await itemRows(OWN_MANY_PLAN)).map((r) => [r.id, r.position])).toEqual(MANY_ITEM_IDS.map((id, i) => [id, i]));
  });

  it("ほかの旅程表の位置・行には触らない", async () => {
    const others = (await itemRows()).filter((r) => r.plan_id !== OWN_MANY_PLAN);
    expect(await reorderPlanItems(env.DB, 1, 19, [19, 18, 17, 16, 15, 14, 13], NOW)).toBe("ok");
    expect((await itemRows()).filter((r) => r.plan_id !== OWN_MANY_PLAN)).toEqual(others);
  });

  it.each([
    ["1件足りない", [13, 14, 15, 16, 17, 18]],
    ["1件多い（無い行）", [13, 14, 15, 16, 17, 18, 19, 9999]],
    ["ほかの旅程表の行を含む", [13, 14, 15, 16, 17, 18, 5]],
    ["ほかの旅程表の行に差し替わっている", [13, 14, 15, 16, 17, 18, 6]],
    ["空", []],
  ])("組が合わない（%s）は conflict で、何も変わらない", async (_name, order) => {
    const before = await itemRows();
    expect(await reorderPlanItems(env.DB, 1, 13, order, NOW)).toBe("conflict");
    expect(await itemRows()).toEqual(before);
  });

  it("動かした行が他人の旅程表の行・無い行は not_found で、何も変わらない（組が合っていても）", async () => {
    const before = await itemRows();
    // 他人（旅程表 4）の行を、自分の行として動かそうとする
    expect(await reorderPlanItems(env.DB, 1, 5, [5, 6], NOW)).toBe("not_found");
    // 自分の旅程表の組を送っても、動かした行が他人の行なら not_found
    expect(await reorderPlanItems(env.DB, 1, 5, MANY_ITEM_IDS, NOW)).toBe("not_found");
    // ユーザー2が、ユーザー1の行を動かす
    expect(await reorderPlanItems(env.DB, 2, 13, [19, 18, 17, 16, 15, 14, 13], NOW)).toBe("not_found");
    // 無い行
    expect(await reorderPlanItems(env.DB, 1, 9999, [9999], NOW)).toBe("not_found");
    expect(await itemRows()).toEqual(before);
  });

  it("ユーザー2は、自分の旅程表を並べ替えられる", async () => {
    expect(await reorderPlanItems(env.DB, 2, 6, [6, 5], NOW)).toBe("ok");
    expect(await orderOf(OTHER_PLAN)).toEqual([6, 5]);
  });

  it("追加と並べ替えを同時に出しても、店が消えたり位置が重なったりしない（SC-004）", async () => {
    const reversed = [19, 18, 17, 16, 15, 14, 13];
    const [added, reordered] = await Promise.all([
      addPlanItem(env.DB, 1, OWN_MANY_PLAN, LISTED_SHOP, NOW),
      reorderPlanItems(env.DB, 1, 19, reversed, NOW),
    ]);
    expect(added).toBe(OWN_MANY_PLAN);
    const rows = await itemRows(OWN_MANY_PLAN);
    expect(rows).toHaveLength(8);
    expect(new Set(rows.map((r) => r.position)).size).toBe(8);
    expect(["ok", "conflict"]).toContain(reordered);
    if (reordered === "ok") {
      // 並べ替えが先: 逆順の後ろに、新しい店が最後に入る
      expect(rows.slice(0, 7).map((r) => r.id)).toEqual(reversed);
    } else {
      // 追加が先: 並べ替えは失敗で、元の順の後ろに新しい店
      expect(rows.slice(0, 7).map((r) => r.id)).toEqual(MANY_ITEM_IDS);
    }
    expect(rows[7]!.izakaya_id).toBe(LISTED_SHOP);
  });

  it("文が途中で失敗しても、どの行の位置も変わらない（一時的なトリガーで失敗させる）", async () => {
    const before = await itemRows();
    await env.DB.prepare(
      `CREATE TRIGGER plan_items_reorder_test BEFORE UPDATE ON plan_items WHEN NEW.id = 17 BEGIN SELECT RAISE(ABORT, 'test'); END`,
    ).run();
    try {
      await expect(reorderPlanItems(env.DB, 1, 19, [19, 18, 17, 16, 15, 14, 13], NOW)).rejects.toThrow();
      expect(await itemRows()).toEqual(before);
    } finally {
      await env.DB.prepare(`DROP TRIGGER IF EXISTS plan_items_reorder_test`).run();
    }
    // トリガーを消した後は、同じ並べ替えが通る
    expect(await reorderPlanItems(env.DB, 1, 19, [19, 18, 17, 16, 15, 14, 13], NOW)).toBe("ok");
  });
});

describe("addPlanItems（お気に入りから追加。改善点の洗い出しの 10）", () => {
  it("自分の旅程表の最後に、渡した順で続けて足し、足した数を返す。日時は今。既にあった行は変わらない", async () => {
    const before = await itemRows(OWN_PLAN);
    expect(await addPlanItems(env.DB, 1, OWN_PLAN, [4, LISTED_SHOP, 5], NOW)).toBe(3);

    const after = await itemRows(OWN_PLAN);
    expect(after.slice(0, before.length)).toEqual(before);
    const added = after.slice(before.length);
    expect(added.map((r) => r.izakaya_id)).toEqual([4, LISTED_SHOP, 5]);
    expect(added.map((r) => r.position)).toEqual([3, 4, 5]);
    for (const row of added) {
      expect(row.created_at).toBe(toDbDateTime(NOW));
      expect(row.updated_at).toBe(toDbDateTime(NOW));
    }
  });

  it("店の無い旅程表では位置 0 から", async () => {
    expect(await addPlanItems(env.DB, 1, OWN_EMPTY_PLAN, [5, 4], NOW)).toBe(2);
    expect((await itemRows(OWN_EMPTY_PLAN)).map((r) => [r.izakaya_id, r.position])).toEqual([
      [5, 0],
      [4, 1],
    ]);
  });

  it("載せていない店・無い店は飛ばし、残りだけを渡した順で足す", async () => {
    expect(await addPlanItems(env.DB, 1, OWN_EMPTY_PLAN, [HIDDEN_SHOP, 4, NO_PLACE_SHOP, MISSING_SHOP, 5], NOW)).toBe(2);
    const rows = await itemRows(OWN_EMPTY_PLAN);
    expect(rows.map((r) => r.izakaya_id)).toEqual([4, 5]);
    // 位置は並びが保たれていればよい（飛ばした分の間は空いてもよい。R-04）
    expect(rows[0]!.position).toBeLessThan(rows[1]!.position);
  });

  it("旅程表に既にある店も、もう1件として入る（1件ずつの追加と同じ）", async () => {
    expect(await addPlanItems(env.DB, 1, OWN_PLAN, [1], NOW)).toBe(1);
    expect((await itemRows(OWN_PLAN)).filter((r) => r.izakaya_id === 1)).toHaveLength(3);
  });

  it("他人の旅程表・無い旅程表には何も足さず 0", async () => {
    const before = await itemRows();
    expect(await addPlanItems(env.DB, 1, OTHER_PLAN, [4, 5], NOW)).toBe(0);
    expect(await addPlanItems(env.DB, 1, MISSING_PLAN, [4, 5], NOW)).toBe(0);
    expect(await itemRows()).toEqual(before);
  });

  it("足せる店が1つも無ければ 0（行は作らない）", async () => {
    const before = await itemRows();
    expect(await addPlanItems(env.DB, 1, OWN_PLAN, [HIDDEN_SHOP, NO_PLACE_SHOP], NOW)).toBe(0);
    expect(await itemRows()).toEqual(before);
  });
});
