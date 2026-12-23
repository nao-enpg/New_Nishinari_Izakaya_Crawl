// お気に入りの結合テスト（app/lib/favorites.server.ts の addFavorite・removeFavorite。specs/004-izakaya の research.md R-09、
// data-model.md の 3「お気に入り」、tasks.md T039）。ローカルの D1（合成データ。モックにしない）で確かめる。
// 合成データは scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET（pnpm db:seed と同じ文）。
// 合成のユーザー1は、お気に入りを 6 件（番号 1〜6）もつ。ユーザー2・3 は 0 件。
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { toDbDateTime } from "../../app/lib/db-datetime";
import { addFavorite, removeFavorite } from "../../app/lib/favorites.server";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const NOW = new Date("2026-12-07T04:05:06.789Z");

/** 載せている店（hidden = 0 かつ place_id あり）で、ユーザー2・3 がまだお気に入りにしていない店 */
const LISTED_SHOP = 2;
/** 非表示の店と place_id の無い店（合成データ） */
const HIDDEN_SHOP = 8;
const NO_PLACE_ID_SHOP = 7;
const MISSING_SHOP = 9999;

type FavoriteRow = { id: number; user_id: number; izakaya_id: number; created_at: string };

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

async function favorites(): Promise<FavoriteRow[]> {
  return (await env.DB.prepare(`SELECT id, user_id, izakaya_id, created_at FROM favorites ORDER BY id`).all<FavoriteRow>()).results;
}

async function sequence(): Promise<number | null> {
  const row = await env.DB.prepare(`SELECT seq FROM sqlite_sequence WHERE name = 'favorites'`).first<{ seq: number }>();
  return row?.seq ?? null;
}

describe("addFavorite（登録）", () => {
  it("1件でき、番号を返す。持ち主は渡したユーザー、作成日時は toDbDateTime(now)", async () => {
    const before = await favorites();
    const id = await addFavorite(env.DB, 2, LISTED_SHOP, NOW);

    expect(id).not.toBeNull();
    const after = await favorites();
    expect(after).toHaveLength(before.length + 1);
    const row = after.find((r) => r.id === id)!;
    expect(row).toEqual({ id, user_id: 2, izakaya_id: LISTED_SHOP, created_at: toDbDateTime(NOW) });
    // ほかの行は変わらない
    expect(after.filter((r) => r.id !== id)).toEqual(before);
  });

  it("続けて登録すると同じ番号で、行が増えず、番号の記録（sqlite_sequence の favorites）が進まない", async () => {
    const first = await addFavorite(env.DB, 2, LISTED_SHOP, NOW);
    const rowsAfterFirst = await favorites();
    const seqAfterFirst = await sequence();

    for (let i = 0; i < 3; i += 1) {
      expect(await addFavorite(env.DB, 2, LISTED_SHOP, new Date(NOW.getTime() + 60_000 * (i + 1)))).toBe(first);
    }

    expect(await favorites()).toEqual(rowsAfterFirst);
    expect(await sequence()).toBe(seqAfterFirst);

    // 次の新しい行の番号は、重ねた分だけ進まない（最後の番号の次）
    const next = await addFavorite(env.DB, 3, LISTED_SHOP, NOW);
    expect(next).toBe(first! + 1);
  });

  it("既にあるお気に入り（合成のユーザー1）を登録しても、その番号を返し、作成日時を変えない", async () => {
    const before = await favorites();
    const existing = before.find((r) => r.user_id === 1 && r.izakaya_id === 1)!;
    expect(await addFavorite(env.DB, 1, 1, NOW)).toBe(existing.id);
    expect(await favorites()).toEqual(before);
  });

  it("同時の登録（Promise.all で2つ）でも1件。2つとも同じ番号を返し、エラーにならない", async () => {
    const before = await favorites();
    const [a, b] = await Promise.all([addFavorite(env.DB, 2, LISTED_SHOP, NOW), addFavorite(env.DB, 2, LISTED_SHOP, NOW)]);

    expect(a).not.toBeNull();
    expect(b).toBe(a);
    const after = await favorites();
    expect(after).toHaveLength(before.length + 1);
    expect(after.filter((r) => r.user_id === 2 && r.izakaya_id === LISTED_SHOP)).toHaveLength(1);
  });

  it("ほかのユーザーが同じ店を登録しても、別の行になる（組は user_id と izakaya_id）", async () => {
    const a = await addFavorite(env.DB, 2, LISTED_SHOP, NOW);
    const b = await addFavorite(env.DB, 3, LISTED_SHOP, NOW);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(b).not.toBe(a);
    const rows = (await favorites()).filter((r) => r.izakaya_id === LISTED_SHOP);
    expect(rows.map((r) => r.user_id).sort()).toEqual([2, 3]);
  });

  it.each([
    ["非表示の店", HIDDEN_SHOP],
    ["place_id の無い店", NO_PLACE_ID_SHOP],
    ["無い店", MISSING_SHOP],
  ])("%s: 行を作らず null。番号の記録も進まない", async (_name, izakayaId) => {
    const before = await favorites();
    const seqBefore = await sequence();
    expect(await addFavorite(env.DB, 2, izakayaId, NOW)).toBeNull();
    expect(await favorites()).toEqual(before);
    expect(await sequence()).toBe(seqBefore);
  });

  it("載せていない店を既にお気に入りにしている人（合成のユーザー1）の登録は null（載せている店だけを返す）", async () => {
    const before = await favorites();
    // 合成のユーザー1は、非表示の店と place_id の無い店をお気に入りにしている（行は残る）
    expect(before.some((r) => r.user_id === 1 && r.izakaya_id === HIDDEN_SHOP)).toBe(true);
    expect(await addFavorite(env.DB, 1, HIDDEN_SHOP, NOW)).toBeNull();
    expect(await favorites()).toEqual(before);
  });
});

describe("removeFavorite（解除）", () => {
  it("本人の行を消し、その行の店の番号を返す。ほかの行は変わらない", async () => {
    const id = (await addFavorite(env.DB, 2, LISTED_SHOP, NOW))!;
    const before = await favorites();

    expect(await removeFavorite(env.DB, 2, id)).toBe(LISTED_SHOP);

    const after = await favorites();
    expect(after).toEqual(before.filter((r) => r.id !== id));
  });

  it("他人の番号では何も消えず、null", async () => {
    const id = (await addFavorite(env.DB, 2, LISTED_SHOP, NOW))!;
    const before = await favorites();

    expect(await removeFavorite(env.DB, 3, id)).toBeNull();
    // 合成のユーザー1の行（番号 1）も、ユーザー2 では消えない
    expect(await removeFavorite(env.DB, 2, 1)).toBeNull();

    expect(await favorites()).toEqual(before);
  });

  it("無い番号は null で、何も消えない", async () => {
    const before = await favorites();
    expect(await removeFavorite(env.DB, 2, 987654)).toBeNull();
    expect(await favorites()).toEqual(before);
  });

  it("載せていない店（非表示・place_id なし）のお気に入りも消せる", async () => {
    const before = await favorites();
    const hidden = before.find((r) => r.user_id === 1 && r.izakaya_id === HIDDEN_SHOP)!;
    const noPlace = before.find((r) => r.user_id === 1 && r.izakaya_id === NO_PLACE_ID_SHOP)!;

    expect(await removeFavorite(env.DB, 1, hidden.id)).toBe(HIDDEN_SHOP);
    expect(await removeFavorite(env.DB, 1, noPlace.id)).toBe(NO_PLACE_ID_SHOP);

    expect((await favorites()).map((r) => r.id)).toEqual(before.map((r) => r.id).filter((id) => id !== hidden.id && id !== noPlace.id));
  });

  it("消した後に、もう一度登録できる（新しい番号）。同じ番号をもう一度消すと null", async () => {
    const first = (await addFavorite(env.DB, 2, LISTED_SHOP, NOW))!;
    expect(await removeFavorite(env.DB, 2, first)).toBe(LISTED_SHOP);
    expect(await removeFavorite(env.DB, 2, first)).toBeNull();
    const second = await addFavorite(env.DB, 2, LISTED_SHOP, NOW);
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
  });
});
