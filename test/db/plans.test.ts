// 旅程表の文の結合テスト（app/lib/plans.server.ts の listPlans・getPlanDetail・createPlan。specs/005-plans の data-model.md の 3「一覧」「詳細」「作成」、
// research.md R-02・R-03・R-11、tasks.md T014）。ローカルの D1（合成データ。モックにしない）で確かめる。
// 合成データは scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET（pnpm db:seed と同じ文）。
// - 旅程表 1: ユーザー1・公開（店 1・2・1 の順）、3: ユーザー1・非公開・名前なし・店なし、4: ユーザー2・非公開（店 4・7）、
//   5: ユーザー2・公開（店 1・9）、6: ユーザー1・非公開（店 8〔非表示〕・7〔place_id なし〕・1・2）、7: ユーザー1・公開（店 7 件）
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { toDbDateTime } from "../../app/lib/db-datetime";
import { createPlan, getOwnPlan, getPlanDetail, listPlans, updatePlan } from "../../app/lib/plans.server";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const NOW = new Date("2026-12-09T04:05:06.789Z");

const placeIdOf = (izakayaId: number): string => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === izakayaId)!.placeId!;
const nameOf = (izakayaId: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === izakayaId)!.name;

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

type PlanRow = {
  id: number;
  user_id: number;
  name: string | null;
  is_public: number;
  description: string | null;
  created_at: string;
  updated_at: string;
};

async function planRows(): Promise<PlanRow[]> {
  return (
    await env.DB.prepare(`SELECT id, user_id, name, is_public, description, created_at, updated_at FROM plans ORDER BY id`).all<PlanRow>()
  ).results;
}

describe("listPlans（一覧。R10）", () => {
  it("未ログイン（null）は公開中だけ。作った日時の新しい順", async () => {
    const plans = await listPlans(env.DB, null);
    expect(plans.map((p) => p.id)).toEqual([7, 5, 1]);
    expect(plans.every((p) => p.mine === false)).toBe(true);
  });

  it("ログイン中は、公開中と自分の旅程表（非公開を含む）を重ねずに。他人の非公開は出ない", async () => {
    const user1 = await listPlans(env.DB, 1);
    expect(user1.map((p) => p.id)).toEqual([7, 6, 5, 3, 1]);
    expect(user1.map((p) => p.mine)).toEqual([true, true, false, true, true]);

    const user2 = await listPlans(env.DB, 2);
    // 旅程表 4 は自分の非公開、旅程表 6・3 はユーザー1の非公開
    expect(user2.map((p) => p.id)).toEqual([7, 5, 4, 1]);
    expect(user2.map((p) => p.mine)).toEqual([false, true, true, false]);

    // 旅程表を持たないユーザー3は、公開中だけ
    expect((await listPlans(env.DB, 3)).map((p) => p.id)).toEqual([7, 5, 1]);
  });

  it("作った日時が同じなら、番号の大きい順", async () => {
    await env.DB.prepare(`UPDATE plans SET created_at = (SELECT created_at FROM plans WHERE id = 7) WHERE id IN (5, 1)`).run();
    expect((await listPlans(env.DB, null)).map((p) => p.id)).toEqual([7, 5, 1]);
  });

  it("名前は NULL のまま返す（表示の「名前なし」は画面が決める）", async () => {
    const plan3 = (await listPlans(env.DB, 1)).find((p) => p.id === 3)!;
    expect(plan3.name).toBeNull();
    const plan1 = (await listPlans(env.DB, 1)).find((p) => p.id === 1)!;
    expect(plan1.name).toBe("合成の旅程表（公開）");
  });

  it("coverPlaceId は、並べた順（position、同じなら番号）の載せている店の1件目の place_id", async () => {
    const plans = await listPlans(env.DB, 1);
    // 旅程表 1: 店 1・2・1 の順 → 店 1
    expect(plans.find((p) => p.id === 1)!.coverPlaceId).toBe(placeIdOf(1));
    // 旅程表 7: 先頭の店 1
    expect(plans.find((p) => p.id === 7)!.coverPlaceId).toBe(placeIdOf(1));
  });

  it("先頭が載せていない店（非表示・place_id なし）なら、次の載せている店の place_id", async () => {
    // 旅程表 6: 店 8（非表示）・店 7（place_id なし）の後の店 1
    expect((await listPlans(env.DB, 1)).find((p) => p.id === 6)!.coverPlaceId).toBe(placeIdOf(1));
  });

  it("itemCount は旅程表の店の数（載せていない店・同じ店の2件目も数える。改善点の洗い出しの 9）", async () => {
    const plans = await listPlans(env.DB, 1);
    const countOf = (id: number) => plans.find((p) => p.id === id)!.itemCount;
    // 旅程表 1: 店 1・2・1（同じ店の2件目も数える）、3: 店なし、6: 載せていない店2件を含む4件、7: 店 7 件
    expect(countOf(1)).toBe(3);
    expect(countOf(3)).toBe(0);
    expect(countOf(6)).toBe(4);
    expect(countOf(7)).toBe(7);
    // 他人の公開の旅程表（5: 店 1・9）も数える
    expect(countOf(5)).toBe(2);
  });

  it("店が無い・載せている店が無いときは null", async () => {
    // 旅程表 3 は店が無い
    expect((await listPlans(env.DB, 1)).find((p) => p.id === 3)!.coverPlaceId).toBeNull();
    // 旅程表 4（店 4・7）の店 4 を非表示にし、店 7 は place_id が無い → 載せている店が無い
    await env.DB.prepare(`UPDATE izakayas SET hidden = 1 WHERE id = 4`).run();
    expect((await listPlans(env.DB, 2)).find((p) => p.id === 4)!.coverPlaceId).toBeNull();
  });

  it("position の並びが変われば、1件目の店も変わる（番号の順ではなく position の順）", async () => {
    // 旅程表 1 の店の行 3（店 1）を先頭に、行 1（店 1）を最後に
    await env.DB.prepare(`UPDATE plan_items SET position = 9 WHERE id = 1`).run();
    await env.DB.prepare(`UPDATE plan_items SET position = 0 WHERE id = 2`).run();
    await env.DB.prepare(`UPDATE plan_items SET position = 1 WHERE id = 3`).run();
    expect((await listPlans(env.DB, 1)).find((p) => p.id === 1)!.coverPlaceId).toBe(placeIdOf(2));
  });

  it("返す列は id・name・mine・coverPlaceId・itemCount だけ（持ち主の番号などを返さない）", async () => {
    const [first] = await listPlans(env.DB, 1);
    expect(Object.keys(first!).sort()).toEqual(["coverPlaceId", "id", "itemCount", "mine", "name"]);
  });
});

describe("getPlanDetail（詳細。R13）", () => {
  it("旅程表と、旅程表の店を並び順で返す（同じ店が2回入っていても2件）", async () => {
    const detail = await getPlanDetail(env.DB, 1);
    expect(detail).not.toBeNull();
    expect(detail!.plan).toEqual({
      id: 1,
      userId: 1,
      name: "合成の旅程表（公開）",
      description: "合成の説明です。",
      isPublic: true,
    });
    expect(detail!.items).toEqual([
      { id: 1, izakayaId: 1, name: nameOf(1), listed: true, placeId: placeIdOf(1) },
      { id: 2, izakayaId: 2, name: nameOf(2), listed: true, placeId: placeIdOf(2) },
      { id: 3, izakayaId: 1, name: nameOf(1), listed: true, placeId: placeIdOf(1) },
    ]);
  });

  it("名前・説明が NULL の旅程表（店なし）は、そのまま返す。非公開は isPublic が false", async () => {
    const detail = await getPlanDetail(env.DB, 3);
    expect(detail!.plan).toEqual({ id: 3, userId: 1, name: null, description: null, isPublic: false });
    expect(detail!.items).toEqual([]);
  });

  it("載せていない店は listed が false で、placeId は null（place_id を返さない）", async () => {
    const detail = await getPlanDetail(env.DB, 6);
    expect(detail!.items.map((i) => [i.izakayaId, i.listed, i.placeId])).toEqual([
      [8, false, null],
      [7, false, null],
      [1, true, placeIdOf(1)],
      [2, true, placeIdOf(2)],
    ]);
    // 載せていない店も、店名は返す（自前の店名）
    expect(detail!.items[0]!.name).toBe(nameOf(8));
    // 非表示の店の place_id は、どの値にも入っていない
    expect(JSON.stringify(detail)).not.toContain(placeIdOf(8));
  });

  it("並びは position の順（同じなら番号の順）", async () => {
    await env.DB.prepare(`UPDATE plan_items SET position = 5 WHERE id = 13`).run();
    await env.DB.prepare(`UPDATE plan_items SET position = 1 WHERE id = 14`).run();
    const items = (await getPlanDetail(env.DB, 7))!.items;
    expect(items.map((i) => i.id)).toEqual([14, 15, 16, 17, 13, 18, 19]);
  });

  it("無い番号は null", async () => {
    expect(await getPlanDetail(env.DB, 999_999)).toBeNull();
    // 欠番（旅程表 2）
    expect(await getPlanDetail(env.DB, 2)).toBeNull();
  });
});

describe("createPlan（作成。R12）", () => {
  it("持ち主は渡した userId。日時は toDbDateTime(now)。is_public は 1/0。新しい番号を返す", async () => {
    const before = await planRows();
    const id = await createPlan(env.DB, 3, { name: "  合成の新しい旅程表  ", isPublic: true, description: "合成の説明\n2 行目" }, NOW);

    const after = await planRows();
    expect(after).toHaveLength(before.length + 1);
    expect(after.filter((r) => r.id !== id)).toEqual(before);
    expect(after.find((r) => r.id === id)).toEqual({
      id,
      user_id: 3,
      name: "  合成の新しい旅程表  ",
      is_public: 1,
      description: "合成の説明\n2 行目",
      created_at: toDbDateTime(NOW),
      updated_at: toDbDateTime(NOW),
    });
    // 既存の番号と重ならない
    expect(before.map((r) => r.id)).not.toContain(id);
  });

  it("非公開は 0、説明が null なら NULL で保存する", async () => {
    const id = await createPlan(env.DB, 2, { name: "合成の非公開", isPublic: false, description: null }, NOW);
    const row = (await planRows()).find((r) => r.id === id)!;
    expect(row.is_public).toBe(0);
    expect(row.description).toBeNull();
    expect(row.user_id).toBe(2);
  });

  it("作った旅程表は、持ち主の一覧と詳細に出る。ほかのユーザーには、非公開なら出ない", async () => {
    const id = await createPlan(env.DB, 3, { name: "合成の新しい旅程表", isPublic: false, description: null }, NOW);
    expect((await listPlans(env.DB, 3)).map((p) => p.id)).toContain(id);
    expect((await listPlans(env.DB, 2)).map((p) => p.id)).not.toContain(id);
    expect((await listPlans(env.DB, null)).map((p) => p.id)).not.toContain(id);
    expect((await getPlanDetail(env.DB, id))!.plan).toMatchObject({ id, userId: 3, isPublic: false });
  });

  it("旅程表の店は作らない", async () => {
    const before = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM plan_items`).first<{ n: number }>())!.n;
    await createPlan(env.DB, 3, { name: "合成の新しい旅程表", isPublic: true, description: null }, NOW);
    expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM plan_items`).first<{ n: number }>())!.n).toBe(before);
  });
});

describe("getOwnPlan（編集の画面と更新の前の確かめ。R14・R15）", () => {
  it("自分の旅程表だけ、編集に要る値（id・name・isPublic・description）を返す。持ち主の番号は返さない", async () => {
    const own = await getOwnPlan(env.DB, 1, 1);
    expect(own).toEqual({ id: 1, name: "合成の旅程表（公開）", isPublic: true, description: "合成の説明です。" });
    expect(Object.keys(own!).sort()).toEqual(["description", "id", "isPublic", "name"]);
  });

  it("名前・説明が NULL の旅程表は、NULL のまま返す。非公開は isPublic が false", async () => {
    expect(await getOwnPlan(env.DB, 1, 3)).toEqual({ id: 3, name: null, isPublic: false, description: null });
  });

  it("他人の旅程表は、公開中でも非公開でも null", async () => {
    // 旅程表 1・7 はユーザー1の公開中、旅程表 4 はユーザー2の非公開、旅程表 5 はユーザー2の公開中
    expect(await getOwnPlan(env.DB, 2, 1)).toBeNull();
    expect(await getOwnPlan(env.DB, 2, 7)).toBeNull();
    expect(await getOwnPlan(env.DB, 1, 4)).toBeNull();
    expect(await getOwnPlan(env.DB, 1, 5)).toBeNull();
    expect(await getOwnPlan(env.DB, 3, 1)).toBeNull();
  });

  it("無い番号は null（欠番の旅程表 2 を含む）", async () => {
    expect(await getOwnPlan(env.DB, 1, 999_999)).toBeNull();
    expect(await getOwnPlan(env.DB, 1, 2)).toBeNull();
  });
});

describe("updatePlan（更新。R15）", () => {
  it("自分の旅程表の名前・公開・説明・更新日時だけを変えて true。作った日時・持ち主・ほかの旅程表は変わらない", async () => {
    const before = await planRows();
    const ok = await updatePlan(env.DB, 1, 1, { name: "  合成の更新後  ", isPublic: false, description: "合成の新しい説明\n2 行目" }, NOW);
    expect(ok).toBe(true);

    const after = await planRows();
    expect(after).toHaveLength(before.length);
    expect(after.filter((r) => r.id !== 1)).toEqual(before.filter((r) => r.id !== 1));
    const original = before.find((r) => r.id === 1)!;
    expect(after.find((r) => r.id === 1)).toEqual({
      id: 1,
      user_id: original.user_id,
      name: "  合成の更新後  ",
      is_public: 0,
      description: "合成の新しい説明\n2 行目",
      created_at: original.created_at,
      updated_at: toDbDateTime(NOW),
    });
  });

  it("公開は 1/0、説明が null なら NULL にする", async () => {
    const original = (await planRows()).find((r) => r.id === 3)!;
    expect(await updatePlan(env.DB, 1, 3, { name: "合成の名前", isPublic: true, description: null }, NOW)).toBe(true);
    const row = (await planRows()).find((r) => r.id === 3)!;
    expect(row).toMatchObject({ name: "合成の名前", is_public: 1, description: null, updated_at: toDbDateTime(NOW) });
    expect(row.created_at).toBe(original.created_at);
  });

  it("他人の旅程表（公開中を含む）は false で、何も変わらない", async () => {
    const before = await planRows();
    expect(await updatePlan(env.DB, 2, 1, { name: "乗っ取り", isPublic: false, description: "x" }, NOW)).toBe(false);
    expect(await updatePlan(env.DB, 1, 4, { name: "乗っ取り", isPublic: true, description: null }, NOW)).toBe(false);
    expect(await updatePlan(env.DB, 3, 5, { name: "乗っ取り", isPublic: true, description: null }, NOW)).toBe(false);
    expect(await planRows()).toEqual(before);
  });

  it("無い番号は false で、何も変わらない", async () => {
    const before = await planRows();
    expect(await updatePlan(env.DB, 1, 999_999, { name: "合成", isPublic: true, description: null }, NOW)).toBe(false);
    expect(await updatePlan(env.DB, 1, 2, { name: "合成", isPublic: true, description: null }, NOW)).toBe(false);
    expect(await planRows()).toEqual(before);
  });

  it("旅程表の店は変えない", async () => {
    const items = async () => (await env.DB.prepare(`SELECT id, plan_id, izakaya_id, position, updated_at FROM plan_items ORDER BY id`).all()).results;
    const before = await items();
    await updatePlan(env.DB, 1, 7, { name: "合成の更新後", isPublic: false, description: null }, NOW);
    expect(await items()).toEqual(before);
  });

  it("更新した値は、詳細と一覧に出る", async () => {
    await updatePlan(env.DB, 1, 3, { name: "合成の更新後", isPublic: true, description: "合成の説明" }, NOW);
    expect((await getPlanDetail(env.DB, 3))!.plan).toMatchObject({ name: "合成の更新後", isPublic: true, description: "合成の説明" });
    // 公開にしたので、未ログインの一覧にも出る
    expect((await listPlans(env.DB, null)).find((p) => p.id === 3)?.name).toBe("合成の更新後");
  });
});
