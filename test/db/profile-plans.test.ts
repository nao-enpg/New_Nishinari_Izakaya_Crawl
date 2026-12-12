// マイページの一覧の結合テスト（app/lib/plans.server.ts の listProfileLists。specs/005-plans の data-model.md の 3「マイページの旅程表」、
// FR-023、tasks.md T050）。ローカルの D1（合成データ。モックにしない）で確かめる。
// 合成データは scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET（pnpm db:seed と同じ文）。
// - 旅程表 1: ユーザー1・公開（店 1・2・1）、3: ユーザー1・非公開・名前なし・店なし、4: ユーザー2・非公開（店 4・7）、
//   5: ユーザー2・公開（店 1・9）、6: ユーザー1・非公開（店 8〔非表示〕・7〔place_id なし〕・1・2）、7: ユーザー1・公開（店 7 件）
// - お気に入り（ユーザー1）: 作成日時の新しい順に、店 15・4・1・12（F4 の listProfileFavorites と同じ）
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { listProfileFavorites } from "../../app/lib/favorites.server";
import { listProfileLists } from "../../app/lib/plans.server";
import { buildSeedStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");

const placeIdOf = (izakayaId: number): string => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === izakayaId)!.placeId!;

beforeEach(async () => {
  await env.DB.batch(
    ["sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch(buildSeedStatements(SEED_TIME).map((s) => env.DB.prepare(s)));
});

describe("listProfileLists（マイページの一覧。FR-023）", () => {
  it("お気に入りは F4 の listProfileFavorites と同じ値、旅程表は { id, name, coverPlaceId } の3つだけ", async () => {
    const lists = await listProfileLists(env.DB, 1);
    expect(Object.keys(lists)).toEqual(["favorites", "plans"]);
    expect(lists.favorites).toEqual(await listProfileFavorites(env.DB, 1));
    expect(lists.favorites.map((f) => f.id)).toEqual([15, 4, 1, 12]);
    for (const plan of lists.plans) expect(Object.keys(plan).sort()).toEqual(["coverPlaceId", "id", "name"]);
  });

  it("旅程表は自分のものだけ（公開・非公開とも）を、作った日時の新しい順に返す。他人の公開中（5）は入らない", async () => {
    expect((await listProfileLists(env.DB, 1)).plans.map((p) => p.id)).toEqual([7, 6, 3, 1]);
    // ユーザー2は自分の非公開（4）と公開中（5）。ユーザー1の公開中（7・1）は入らない
    expect((await listProfileLists(env.DB, 2)).plans.map((p) => p.id)).toEqual([5, 4]);
  });

  it("旅程表を持たないユーザー（3）は空。ほかの人の公開中は入らない", async () => {
    const lists = await listProfileLists(env.DB, 3);
    expect(lists.plans).toEqual([]);
    expect(lists.favorites).toEqual([]);
  });

  it("作った日時が同じなら、番号の大きい順", async () => {
    await env.DB.prepare(`UPDATE plans SET created_at = (SELECT created_at FROM plans WHERE id = 7) WHERE id IN (6, 3, 1)`).run();
    expect((await listProfileLists(env.DB, 1)).plans.map((p) => p.id)).toEqual([7, 6, 3, 1]);
  });

  it("名前は NULL のまま返す（「名前なし」は画面が出す）", async () => {
    const plans = (await listProfileLists(env.DB, 1)).plans;
    expect(plans.find((p) => p.id === 3)!.name).toBeNull();
    expect(plans.find((p) => p.id === 1)!.name).toBe("合成の旅程表（公開）");
  });

  it("coverPlaceId は、一覧と同じ決まり（並べた順の載せている店の1件目。載せていない店は飛ばす。無ければ null）", async () => {
    const plans = (await listProfileLists(env.DB, 1)).plans;
    expect(plans.find((p) => p.id === 1)!.coverPlaceId).toBe(placeIdOf(1));
    // 旅程表 6: 店 8（非表示）・店 7（place_id なし）の後の店 1
    expect(plans.find((p) => p.id === 6)!.coverPlaceId).toBe(placeIdOf(1));
    // 旅程表 3 は店が無い
    expect(plans.find((p) => p.id === 3)!.coverPlaceId).toBeNull();
    // 旅程表 4（店 4・7）の店 4 を非表示にすると、載せている店が無い
    await env.DB.prepare(`UPDATE izakayas SET hidden = 1 WHERE id = 4`).run();
    expect((await listProfileLists(env.DB, 2)).plans.find((p) => p.id === 4)!.coverPlaceId).toBeNull();
    // position の順（番号の順ではない）
    await env.DB.prepare(`UPDATE plan_items SET position = 9 WHERE id = 1`).run();
    await env.DB.prepare(`UPDATE plan_items SET position = 0 WHERE id = 2`).run();
    await env.DB.prepare(`UPDATE plan_items SET position = 1 WHERE id = 3`).run();
    expect((await listProfileLists(env.DB, 1)).plans.find((p) => p.id === 1)!.coverPlaceId).toBe(placeIdOf(2));
  });

  it("D1 への往復は batch() の1回だけ（prepare した文は2つ、batch は1回）", async () => {
    const batches: number[] = [];
    let prepared = 0;
    const spy = {
      prepare: (sql: string) => {
        prepared++;
        return env.DB.prepare(sql);
      },
      batch: <T>(statements: D1PreparedStatement[]) => {
        batches.push(statements.length);
        return env.DB.batch<T>(statements);
      },
    };
    await listProfileLists(spy, 1);
    expect(batches).toEqual([2]);
    expect(prepared).toBe(2);
  });

  it("旅程表の行を足しても、他人の行は出ない（ユーザー3に足した行はユーザー1に出ない）", async () => {
    await env.DB.prepare(
      `INSERT INTO plans (user_id, name, is_public, description, created_at, updated_at) VALUES (3, '合成の追加', 1, NULL, '2026-12-07T00:00:00.000000Z', '2026-12-07T00:00:00.000000Z')`,
    ).run();
    expect((await listProfileLists(env.DB, 3)).plans.map((p) => p.name)).toEqual(["合成の追加"]);
    expect((await listProfileLists(env.DB, 1)).plans.map((p) => p.id)).toEqual([7, 6, 3, 1]);
  });
});
