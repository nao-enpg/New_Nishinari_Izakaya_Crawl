// マイページのお気に入りの結合テスト（app/lib/favorites.server.ts の listProfileFavorites。specs/004-izakaya の research.md R-10、
// data-model.md の 3「マイページ」、tasks.md T046）。ローカルの D1（合成データ。モックにしない）で確かめる。
// 合成のユーザー1は、お気に入りを 6 件もつ（scripts/seed/synthetic.ts）。
// 番号 1（店 1）・2（店 4）・5（店 15）・6（店 12）は載せている店、3（店 8）は非表示、4（店 7）は place_id が無い。
// 作成日時の新しい順は、5（店 15）→ 2（店 4）→ 1（店 1）→ 6（店 12）。
// F24（specs/024-izakaya-checkins の data-model.md の 3.1・4.3、research.md R-09、tasks.md T004）: listProfileFavoritesAndVisits は、
// お気に入りと本人の来店回数（お気に入りに出す店のうち1回以上の店だけ）を batch() の1回で返す。
import { env } from "cloudflare:workers";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { toDbDateTime } from "../../app/lib/db-datetime";
import { listProfileFavorites, listProfileFavoritesAndVisits } from "../../app/lib/favorites.server";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_DATASET } from "../../scripts/seed/synthetic.ts";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_checkins", "izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

afterAll(async () => {
  // ほかのファイルのテストが users・izakayas を消せるように、チェックインの行を残さない
  await env.DB.prepare(`DELETE FROM izakaya_checkins`).run();
});

async function count(): Promise<number> {
  return (await env.DB.prepare(`SELECT COUNT(*) AS n FROM favorites`).first<{ n: number }>())!.n;
}

describe("listProfileFavorites", () => {
  it("本人の載せている店だけを、作成日時の新しい順に返す。値は favoriteId・id・name・placeId の4つだけ", async () => {
    const rows = await listProfileFavorites(env.DB, 1);
    expect(rows.map((r) => r.id)).toEqual([15, 4, 1, 12]);
    expect(rows.map((r) => r.favoriteId)).toEqual([5, 2, 1, 6]);
    expect(rows[0]).toEqual({ favoriteId: 5, id: 15, name: SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === 15)!.name, placeId: "synthetic-place-0015" });
    for (const row of rows) expect(Object.keys(row).sort()).toEqual(["favoriteId", "id", "name", "placeId"]);
  });

  it("非表示の店（8）と place_id の無い店（7）は出さないが、お気に入りの行は残る", async () => {
    const before = await count();
    const ids = (await listProfileFavorites(env.DB, 1)).map((r) => r.id);
    expect(ids).not.toContain(8);
    expect(ids).not.toContain(7);
    expect(await count()).toBe(before);
    const rows = (await env.DB.prepare(`SELECT izakaya_id FROM favorites WHERE user_id = 1 AND izakaya_id IN (7, 8)`).all()).results;
    expect(rows).toHaveLength(2);
  });

  it("店が表示に戻れば（hidden を 0、place_id を入れる）、また出る", async () => {
    await env.DB.prepare(`UPDATE izakayas SET hidden = 0 WHERE id = 8`).run();
    await env.DB.prepare(`UPDATE izakayas SET place_id = 'synthetic-place-0007' WHERE id = 7`).run();
    // 作成日時: 店 7（10:03）・店 8（10:02）。店 15（10:04）より古く、店 4（10:01）より新しい
    expect((await listProfileFavorites(env.DB, 1)).map((r) => r.id)).toEqual([15, 7, 8, 4, 1, 12]);
  });

  it("他人のお気に入りは出ない（ユーザー2・3 は 0 件）。ユーザー2に足した行も、ユーザー1の結果に出ない", async () => {
    expect(await listProfileFavorites(env.DB, 2)).toEqual([]);
    expect(await listProfileFavorites(env.DB, 3)).toEqual([]);
    await env.DB.prepare(`INSERT INTO favorites (user_id, izakaya_id, created_at) VALUES (2, 2, '2026-12-07T00:00:00.000000Z')`).run();
    expect((await listProfileFavorites(env.DB, 2)).map((r) => r.id)).toEqual([2]);
    expect((await listProfileFavorites(env.DB, 1)).map((r) => r.id)).toEqual([15, 4, 1, 12]);
  });

  it("存在しないユーザーの番号は空", async () => {
    expect(await listProfileFavorites(env.DB, 9999)).toEqual([]);
  });

  it("作成日時が同じなら、お気に入りの番号の大きい順", async () => {
    const same = "2026-12-07T00:00:00.000000Z";
    await env.DB.batch(
      [2, 5, 9].map((izakayaId) =>
        env.DB.prepare(`INSERT INTO favorites (user_id, izakaya_id, created_at) VALUES (3, ?1, ?2)`).bind(izakayaId, same),
      ),
    );
    const rows = await listProfileFavorites(env.DB, 3);
    expect(rows.map((r) => r.id)).toEqual([9, 5, 2]);
    expect(rows.map((r) => r.favoriteId)).toEqual([...rows.map((r) => r.favoriteId)].sort((a, b) => b - a));
  });

  it("作成日時が新しい行が先に出る（番号が小さくても）", async () => {
    await env.DB.prepare(`UPDATE favorites SET created_at = '2030-01-01T00:00:00.000000Z' WHERE id = 6`).run();
    expect((await listProfileFavorites(env.DB, 1)).map((r) => r.favoriteId)).toEqual([6, 5, 2, 1]);
  });
});

describe("listProfileFavoritesAndVisits（F24）", () => {
  async function insertCheckins(rows: { userId: number; izakayaId: number; day: string }[]) {
    await env.DB.batch(
      rows.map((r) =>
        env.DB.prepare(`INSERT INTO izakaya_checkins (izakaya_id, user_id, visit_day, created_at) VALUES (?1, ?2, ?3, ?4)`).bind(
          r.izakayaId,
          r.userId,
          r.day,
          toDbDateTime(SEED_TIME),
        ),
      ),
    );
  }

  /** batch() の呼ばれた回数と、1回ごとの文の数を数える D1 の包み */
  function countingDb() {
    const batchSizes: number[] = [];
    const db = {
      prepare: (query: string) => env.DB.prepare(query),
      batch: <T>(statements: D1PreparedStatement[]) => {
        batchSizes.push(statements.length);
        return env.DB.batch<T>(statements);
      },
    };
    return { db, batchSizes };
  }

  it("お気に入りは listProfileFavorites と同じ。回数はお気に入りに出す店のうち本人の1回以上の店だけ。往復は batch() の1回", async () => {
    // A（1）: お気に入りの店 15 に 3 回・店 1 に 1 回、お気に入りでない店 2 に 1 回。B（2）: 店 4 に 2 回
    await insertCheckins([
      { userId: 1, izakayaId: 15, day: "2026-11-30" },
      { userId: 1, izakayaId: 15, day: "2026-12-01" },
      { userId: 1, izakayaId: 15, day: "2026-12-02" },
      { userId: 1, izakayaId: 1, day: "2026-12-01" },
      { userId: 1, izakayaId: 2, day: "2026-12-01" },
      { userId: 2, izakayaId: 4, day: "2026-12-01" },
      { userId: 2, izakayaId: 4, day: "2026-12-02" },
    ]);
    const { db, batchSizes } = countingDb();
    const result = await listProfileFavoritesAndVisits(db, 1);
    expect(batchSizes).toEqual([2]);
    expect(Object.keys(result).sort()).toEqual(["favorites", "visitCounts"]);
    expect(result.favorites).toStrictEqual(await listProfileFavorites(env.DB, 1));
    expect(result.visitCounts).toStrictEqual({ 15: 3, 1: 1 });
  });

  it("ほかの人の回数は入らない（来店の無い人は {}）", async () => {
    await insertCheckins([{ userId: 2, izakayaId: 15, day: "2026-12-01" }]);
    expect((await listProfileFavoritesAndVisits(env.DB, 1)).visitCounts).toStrictEqual({});
  });
});
