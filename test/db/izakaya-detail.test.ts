// 詳細の問い合わせの結合テスト（app/lib/izakaya-list.server.ts の getIzakayaDetail。specs/004-izakaya の research.md R-08、
// data-model.md の 3「詳細」・4 `IzakayaDetailData`、tasks.md T033）。ローカルの D1（合成データ。モックにしない）で確かめる。
// 合成データは scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET（pnpm db:seed と同じ文）。
// F23（specs/023-izakaya-reviews の data-model.md の 3.1・4、research.md R-03・R-06、tasks.md T004）: 同じ batch() にクチコミの件数と一覧の2文を足し、
// reviews（total・items・capped）を返す。クチコミの行は、このファイルの中で直接入れる（合成データのクチコミには頼らない）。
// 詳細のお気に入り（差分台帳 A-010）: 同じ batch() に見ている人のお気に入りの1文を足し、favoriteId（入っていなければ null）を返す。
// F24（specs/024-izakaya-checkins の data-model.md の 3.1・4.1、research.md R-07・R-09、tasks.md T004）: ログイン中だけ、同じ batch() に
// 本人の来店回数の1文を足し、checkin（店の有効な座標と回数）を返す。ログインしていなければ checkin は null で、文を足さない。
import { env } from "cloudflare:workers";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { toDbDateTime } from "../../app/lib/db-datetime";
import { getIzakayaDetail } from "../../app/lib/izakaya-list.server";
import { REVIEW_LIST_MAX } from "../../app/lib/reviews/rules";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";

const NOW = new Date("2026-12-06T03:00:00.000Z");

const DATASET = SYNTHETIC_SEED_DATASET;
const shopOf = (id: number) => DATASET.izakayas.find((i) => i.id === id)!;
const extraOf = (id: number) => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!;
const tagName = (id: number) => DATASET.tags.find((t) => t.id === id)!.name;

/** 載せていない店（非表示か place_id なし）の番号 */
const UNLISTED_IDS = SYNTHETIC_SEED_EXTRAS.filter((e) => e.hidden || e.placeId === null).map((e) => e.izakayaId);
/** 紹介文のある店・無い店（合成データから選ぶ） */
const WITH_DESCRIPTION = DATASET.izakayas.find((i) => i.description !== null && !UNLISTED_IDS.includes(i.id))!;
const WITHOUT_DESCRIPTION = DATASET.izakayas.find((i) => i.description === null && !UNLISTED_IDS.includes(i.id))!;
/** タグを2つ以上もつ載せている店 */
const MULTI_TAG = DATASET.izakayas.find(
  (i) => !UNLISTED_IDS.includes(i.id) && DATASET.izakayaTags.filter((t) => t.izakayaId === i.id).length >= 2,
)!;

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_checkins", "izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map(
      (t) => env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(NOW), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

afterAll(async () => {
  // ほかのファイルのテストが users・izakayas を消せるように、クチコミとチェックインの行を残さない
  await env.DB.batch([env.DB.prepare(`DELETE FROM izakaya_reviews`), env.DB.prepare(`DELETE FROM izakaya_checkins`)]);
});

/** batch() の呼ばれた回数と、1回ごとの文の数、prepare() に渡った文を記録する D1 の包み（中身は本物のローカルの D1） */
function recordingDb() {
  const batchSizes: number[] = [];
  const queries: string[] = [];
  const db = {
    prepare: (query: string) => {
      queries.push(query);
      return env.DB.prepare(query);
    },
    batch: <T>(statements: D1PreparedStatement[]) => {
      batchSizes.push(statements.length);
      return env.DB.batch<T>(statements);
    },
  };
  return { db, batchSizes, queries };
}

describe("載せている店の詳細", () => {
  it("店の値は id・name・description・placeId・tags と reviews・favoriteId・checkin だけ（ログインしていなければ座標・表示順・取得日時を返さない）", async () => {
    const shop = await getIzakayaDetail(env.DB, WITH_DESCRIPTION.id);
    expect(shop).not.toBeNull();
    expect(Object.keys(shop!).sort()).toEqual(["checkin", "description", "favoriteId", "id", "name", "placeId", "reviews", "tags"]);
    expect(shop!.checkin).toBeNull();
    const json = JSON.stringify(shop);
    expect(json).not.toContain("lat");
    expect(json).not.toContain("lng");
    expect(json).not.toContain("fetched");
    expect(json).not.toContain("sort_order");
  });

  it("自前の店名・紹介文・place_id・番号を返す", async () => {
    const shop = await getIzakayaDetail(env.DB, WITH_DESCRIPTION.id);
    expect(shop).toMatchObject({
      id: WITH_DESCRIPTION.id,
      name: WITH_DESCRIPTION.name,
      description: WITH_DESCRIPTION.description,
      placeId: extraOf(WITH_DESCRIPTION.id).placeId,
    });
  });

  it("紹介文が NULL の店は、description が null のまま返る（空文字にしない）", async () => {
    const shop = await getIzakayaDetail(env.DB, WITHOUT_DESCRIPTION.id);
    expect(shop).not.toBeNull();
    expect(shop!.description).toBeNull();
  });

  it("紹介文は加工せずに返す（前後の空白・改行・HTML の記号もそのまま。整えるのは loader）", async () => {
    const raw = "  一行目\n<b>二行目</b> & \"三行目\"\n  ";
    await env.DB.prepare(`UPDATE "izakayas" SET "description" = ? WHERE "id" = ?`).bind(raw, WITH_DESCRIPTION.id).run();
    const shop = await getIzakayaDetail(env.DB, WITH_DESCRIPTION.id);
    expect(shop!.description).toBe(raw);
  });

  it("タグを持つ店は、タグの表示順（sort_order、同じなら番号）で、番号と名前を返す", async () => {
    const shop = await getIzakayaDetail(env.DB, MULTI_TAG.id);
    const ids = DATASET.izakayaTags.filter((t) => t.izakayaId === MULTI_TAG.id).map((t) => t.tagId);
    const expected = DATASET.tags
      .filter((t) => ids.includes(t.id))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
      .map((t) => ({ id: t.id, name: t.name }));
    expect(shop!.tags).toEqual(expected);
    expect(shop!.tags.length).toBeGreaterThanOrEqual(2);
  });

  it("タグの sort_order を入れ替えると、その順になる。同じ値なら番号の順", async () => {
    const ids = DATASET.izakayaTags.filter((t) => t.izakayaId === MULTI_TAG.id).map((t) => t.tagId);
    const [first, second] = ids as [number, number];
    // 2つ目のタグを先頭に、1つ目を最後にする
    await env.DB.batch([
      env.DB.prepare(`UPDATE "tags" SET "sort_order" = 0 WHERE "id" = ?`).bind(second),
      env.DB.prepare(`UPDATE "tags" SET "sort_order" = 1000 WHERE "id" = ?`).bind(first),
    ]);
    const shop = await getIzakayaDetail(env.DB, MULTI_TAG.id);
    expect(shop!.tags[0]).toEqual({ id: second, name: tagName(second) });
    expect(shop!.tags.at(-1)).toEqual({ id: first, name: tagName(first) });

    // 同じ値なら番号の順
    await env.DB.prepare(`UPDATE "tags" SET "sort_order" = 7`).run();
    const tied = await getIzakayaDetail(env.DB, MULTI_TAG.id);
    expect(tied!.tags.map((t) => t.id)).toEqual([...ids].sort((a, b) => a - b));
  });

  it("タグの無い店は、空の配列", async () => {
    await env.DB.prepare(`DELETE FROM "izakaya_tags" WHERE "izakaya_id" = ?`).bind(MULTI_TAG.id).run();
    const shop = await getIzakayaDetail(env.DB, MULTI_TAG.id);
    expect(shop!.tags).toEqual([]);
  });

  it("ほかの店のタグは混ざらない", async () => {
    const shop = await getIzakayaDetail(env.DB, WITH_DESCRIPTION.id);
    const own = DATASET.izakayaTags.filter((t) => t.izakayaId === WITH_DESCRIPTION.id).map((t) => t.tagId);
    expect(shop!.tags.map((t) => t.id).sort()).toEqual([...own].sort());
  });

  it("座標が古い（有効でない）店も、詳細には載る（座標を使わない）", async () => {
    const stale = SYNTHETIC_SEED_EXTRAS.find((e) => e.location?.age === "over30" && !e.hidden && e.placeId !== null)!;
    const shop = await getIzakayaDetail(env.DB, stale.izakayaId);
    expect(shop).not.toBeNull();
    expect(shop!.id).toBe(stale.izakayaId);
  });
});

describe("載せていない店・無い番号は null", () => {
  it("非表示の店は null", async () => {
    const hidden = SYNTHETIC_SEED_EXTRAS.find((e) => e.hidden)!;
    expect(await getIzakayaDetail(env.DB, hidden.izakayaId)).toBeNull();
  });

  it("place_id の無い店は null", async () => {
    const noPlace = SYNTHETIC_SEED_EXTRAS.find((e) => e.placeId === null)!;
    expect(await getIzakayaDetail(env.DB, noPlace.izakayaId)).toBeNull();
  });

  it("無い番号は null", async () => {
    expect(await getIzakayaDetail(env.DB, 999_999)).toBeNull();
  });

  it("載せていない店すべてが null（合成データの全部）", async () => {
    for (const id of UNLISTED_IDS) expect(await getIzakayaDetail(env.DB, id)).toBeNull();
  });

  it("非表示にすると null になり、表示に戻すと返る（行は消えない）", async () => {
    const id = WITH_DESCRIPTION.id;
    await env.DB.prepare(`UPDATE "izakayas" SET "hidden" = 1 WHERE "id" = ?`).bind(id).run();
    expect(await getIzakayaDetail(env.DB, id)).toBeNull();
    await env.DB.prepare(`UPDATE "izakayas" SET "hidden" = 0 WHERE "id" = ?`).bind(id).run();
    expect((await getIzakayaDetail(env.DB, id))?.id).toBe(id);
  });

  it("place_id を外すと null になる", async () => {
    const id = WITH_DESCRIPTION.id;
    await env.DB.prepare(`UPDATE "izakayas" SET "place_id" = NULL WHERE "id" = ?`).bind(id).run();
    expect(await getIzakayaDetail(env.DB, id)).toBeNull();
  });
});

describe("問い合わせの形（S-05）", () => {
  it("ログインしていないときは batch() は1回で、文は4つ（店・タグ・クチコミの件数・クチコミの一覧。F23。お気に入りの文は足さない。A-010）", async () => {
    const { db, batchSizes, queries } = recordingDb();
    await getIzakayaDetail(db, WITH_DESCRIPTION.id);
    expect(batchSizes).toEqual([4]);
    expect(queries.some((q) => q.includes("favorites"))).toBe(false);
  });

  it("載せていない店でも batch() は1回", async () => {
    const { db, batchSizes } = recordingDb();
    await getIzakayaDetail(db, UNLISTED_IDS[0]!);
    expect(batchSizes).toEqual([4]);
  });

  it("見ている人がいれば batch() は1回で6文（お気に入りの1文〈A-010〉と来店回数の1文〈F24〉を足す）", async () => {
    const { db, batchSizes } = recordingDb();
    await getIzakayaDetail(db, WITH_DESCRIPTION.id, 1, NOW);
    expect(batchSizes).toEqual([6]);
  });

  it("ログインしていないときは来店回数の文を流さない", async () => {
    const { db, queries } = recordingDb();
    await getIzakayaDetail(db, WITH_DESCRIPTION.id, 0, NOW);
    expect(queries.some((q) => q.includes("izakaya_checkins"))).toBe(false);
  });

  it("値は文に埋め込まない（prepare に渡る文に店と見ている人の番号が入らない）", async () => {
    const { db, queries } = recordingDb();
    await getIzakayaDetail(db, 123456, 654321, NOW);
    expect(queries.length).toBe(6);
    for (const query of queries) {
      expect(query).not.toContain("123456");
      expect(query).not.toContain("654321");
      expect(query).toContain("?");
    }
  });
});

// ---- お気に入り（A-010） ----

describe("お気に入り（favoriteId）", () => {
  const SHOP_ID = WITH_DESCRIPTION.id;
  const OTHER_SHOP_ID = MULTI_TAG.id === SHOP_ID ? WITHOUT_DESCRIPTION.id : MULTI_TAG.id;

  async function insertFavorite(userId: number, izakayaId: number): Promise<number> {
    const row = await env.DB.prepare(`INSERT INTO favorites (user_id, izakaya_id, created_at) VALUES (?1, ?2, ?3) RETURNING id`)
      .bind(userId, izakayaId, toDbDateTime(NOW))
      .first<{ id: number }>();
    return row!.id;
  }

  it("見ている人がその店をお気に入りに入れていれば、そのお気に入りの番号", async () => {
    await env.DB.prepare(`DELETE FROM favorites`).run();
    const id = await insertFavorite(1, SHOP_ID);
    expect((await getIzakayaDetail(env.DB, SHOP_ID, 1))!.favoriteId).toBe(id);
  });

  it("入れていなければ null。ほかの人のお気に入り・ほかの店のお気に入りは数えない", async () => {
    await env.DB.prepare(`DELETE FROM favorites`).run();
    await insertFavorite(2, SHOP_ID);
    await insertFavorite(1, OTHER_SHOP_ID);
    expect((await getIzakayaDetail(env.DB, SHOP_ID, 1))!.favoriteId).toBeNull();
  });

  it("ログインしていない（既定の 0）ときは、いつも null", async () => {
    await env.DB.prepare(`DELETE FROM favorites`).run();
    await insertFavorite(1, SHOP_ID);
    expect((await getIzakayaDetail(env.DB, SHOP_ID))!.favoriteId).toBeNull();
    expect((await getIzakayaDetail(env.DB, SHOP_ID, 0))!.favoriteId).toBeNull();
  });
});

// ---- クチコミ（F23。data-model.md の 3.1・4、research.md R-03・R-06、tasks.md T004） ----

const REVIEW_TIME = toDbDateTime(new Date("2026-12-16T03:00:00.000Z"));
let reviewRequestCounter = 0;

/** クチコミの行を直接入れる。作った行の番号を返す */
async function insertReview(row: {
  izakayaId: number;
  userId: number;
  display: "named" | "anonymous";
  displayName?: string | null;
  body?: string;
  day?: string;
}): Promise<number> {
  reviewRequestCounter += 1;
  const inserted = await env.DB.prepare(
    `INSERT INTO izakaya_reviews (izakaya_id, user_id, request_id, display, display_name, body, day_jst, created_at, updated_at) ` +
      `VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8) RETURNING id`,
  )
    .bind(
      row.izakayaId,
      row.userId,
      `00000000-0000-4000-8000-${reviewRequestCounter.toString(16).padStart(12, "0")}`,
      row.display,
      row.displayName ?? null,
      row.body ?? "合成のクチコミです。",
      row.day ?? "2026-12-16",
      REVIEW_TIME,
    )
    .first<{ id: number }>();
  return inserted!.id;
}

describe("クチコミ（reviews）", () => {
  const SHOP_ID = WITH_DESCRIPTION.id;

  it("クチコミの無い店は { total: 0, items: [], capped: false }", async () => {
    const shop = await getIzakayaDetail(env.DB, SHOP_ID);
    expect(shop!.reviews).toStrictEqual({ total: 0, items: [], capped: false });
  });

  it("名前で出したものは { anonymous: false, name }、匿名は { anonymous: true }（name の欄が無い）。date は day_jst、本文はそのまま", async () => {
    await insertReview({ izakayaId: SHOP_ID, userId: 2, display: "named", displayName: "合成の呑み助", body: "一行目\n<b>二行目</b>", day: "2026-12-01" });
    await insertReview({ izakayaId: SHOP_ID, userId: 3, display: "anonymous", day: "2026-12-02" });
    const shop = await getIzakayaDetail(env.DB, SHOP_ID);
    // 新しい順
    expect(shop!.reviews).toStrictEqual({
      total: 2,
      capped: false,
      items: [
        { author: { anonymous: true }, date: "2026-12-02", body: "合成のクチコミです。" },
        { author: { anonymous: false, name: "合成の呑み助" }, date: "2026-12-01", body: "一行目\n<b>二行目</b>" },
      ],
    });
    expect(Object.keys(shop!.reviews.items[0]!.author)).toStrictEqual(["anonymous"]);
  });

  it("名前で出したが表示名が無い（名前の無いユーザー）ものは匿名として写す", async () => {
    await insertReview({ izakayaId: SHOP_ID, userId: 2, display: "named", displayName: null });
    const shop = await getIzakayaDetail(env.DB, SHOP_ID);
    expect(shop!.reviews.items[0]!.author).toStrictEqual({ anonymous: true });
  });

  it("見ている人の行だけ mine: { id }。ほかの値には mine の欄自体が無い（欄の名前の一覧を固定する。T1）", async () => {
    const others = await insertReview({ izakayaId: SHOP_ID, userId: 2, display: "named", displayName: "合成の呑み助" });
    const mine = await insertReview({ izakayaId: SHOP_ID, userId: 1, display: "anonymous" });
    const shop = await getIzakayaDetail(env.DB, SHOP_ID, 1);
    const { reviews } = shop!;
    expect(Object.keys(reviews).sort()).toStrictEqual(["capped", "items", "total"]);
    const [own, other] = reviews.items;
    expect(Object.keys(own!).sort()).toStrictEqual(["author", "body", "date", "mine"]);
    expect(own!.mine).toStrictEqual({ id: mine });
    expect(Object.keys(own!.author)).toStrictEqual(["anonymous"]);
    expect(Object.keys(other!).sort()).toStrictEqual(["author", "body", "date"]);
    expect(Object.keys(other!.author).sort()).toStrictEqual(["anonymous", "name"]);
    // 他人の行の番号は、どこにも出ない
    expect(JSON.stringify(reviews)).not.toMatch(new RegExp(`(?<![0-9])${others}(?![0-9])`));
  });

  it("ログインしていない（既定の 0）ときは、どの行にも mine が無い", async () => {
    await insertReview({ izakayaId: SHOP_ID, userId: 1, display: "anonymous" });
    await insertReview({ izakayaId: SHOP_ID, userId: 2, display: "anonymous" });
    for (const shop of [await getIzakayaDetail(env.DB, SHOP_ID), await getIzakayaDetail(env.DB, SHOP_ID, 0)]) {
      for (const item of shop!.reviews.items) expect(Object.keys(item).sort()).toStrictEqual(["author", "body", "date"]);
      expect(JSON.stringify(shop)).not.toContain("mine");
    }
  });

  it("51 件を超える店は、新しい 50 件と実際の件数、capped が真", async () => {
    for (let i = 0; i < REVIEW_LIST_MAX + 1; i += 1) {
      await insertReview({ izakayaId: SHOP_ID, userId: 2, display: "anonymous", body: `合成のクチコミ${i + 1}` });
    }
    const { reviews } = (await getIzakayaDetail(env.DB, SHOP_ID))!;
    expect(reviews.total).toBe(REVIEW_LIST_MAX + 1);
    expect(reviews.items).toHaveLength(REVIEW_LIST_MAX);
    expect(reviews.capped).toBe(true);
    expect(reviews.items[0]!.body).toBe(`合成のクチコミ${REVIEW_LIST_MAX + 1}`);
    expect(reviews.items.at(-1)!.body).toBe("合成のクチコミ2");
  });

  it("ちょうど 50 件なら capped は偽", async () => {
    for (let i = 0; i < REVIEW_LIST_MAX; i += 1) await insertReview({ izakayaId: SHOP_ID, userId: 2, display: "anonymous" });
    const { reviews } = (await getIzakayaDetail(env.DB, SHOP_ID))!;
    expect(reviews.total).toBe(REVIEW_LIST_MAX);
    expect(reviews.capped).toBe(false);
  });

  it("ほかの店のクチコミは混ざらない", async () => {
    await insertReview({ izakayaId: MULTI_TAG.id === SHOP_ID ? WITHOUT_DESCRIPTION.id : MULTI_TAG.id, userId: 2, display: "anonymous" });
    expect((await getIzakayaDetail(env.DB, SHOP_ID))!.reviews.total).toBe(0);
  });

  it("載せていない店は、クチコミがあっても今どおり null", async () => {
    const hidden = SYNTHETIC_SEED_EXTRAS.find((e) => e.hidden)!.izakayaId;
    const noPlace = SYNTHETIC_SEED_EXTRAS.find((e) => e.placeId === null)!.izakayaId;
    await insertReview({ izakayaId: hidden, userId: 1, display: "anonymous" });
    await insertReview({ izakayaId: noPlace, userId: 1, display: "anonymous" });
    expect(await getIzakayaDetail(env.DB, hidden, 1)).toBeNull();
    expect(await getIzakayaDetail(env.DB, noPlace, 1)).toBeNull();
  });
});

// ---- チェックイン（F24。data-model.md の 4.1、research.md R-07・R-09） ----

describe("チェックイン（checkin）", () => {
  /** 合成データの座標の新しい店・古い（30 日を過ぎた）店・座標の無い店 */
  const FRESH = SYNTHETIC_SEED_EXTRAS.find((e) => !e.hidden && e.placeId !== null && e.location?.age === "fresh")!;
  const EXPIRED = SYNTHETIC_SEED_EXTRAS.find((e) => !e.hidden && e.placeId !== null && e.location?.age === "over30")!;
  const NO_LOCATION = SYNTHETIC_SEED_EXTRAS.find((e) => !e.hidden && e.placeId !== null && e.location === null)!;
  /** 日本時間 2026-12-06 の昼（朝5時区切りの日付も 2026-12-06） */
  const TODAY = "2026-12-06";

  async function insertCheckins(rows: { userId: number; izakayaId: number; day: string }[]) {
    await env.DB.batch(
      rows.map((r) =>
        env.DB.prepare(`INSERT INTO izakaya_checkins (izakaya_id, user_id, visit_day, created_at) VALUES (?1, ?2, ?3, ?4)`).bind(
          r.izakayaId,
          r.userId,
          r.day,
          toDbDateTime(NOW),
        ),
      ),
    );
  }

  it("ログイン中は、店の有効な座標と本人の回数（回数・最後の日・今日の有無）を返す。欄の名前を固定する", async () => {
    await insertCheckins([
      { userId: 1, izakayaId: FRESH.izakayaId, day: "2026-11-30" },
      { userId: 1, izakayaId: FRESH.izakayaId, day: "2026-12-01" },
      { userId: 1, izakayaId: FRESH.izakayaId, day: TODAY },
    ]);
    const shop = await getIzakayaDetail(env.DB, FRESH.izakayaId, 1, NOW);
    expect(shop!.checkin).toStrictEqual({
      location: { lat: FRESH.location!.lat, lng: FRESH.location!.lng },
      visits: { count: 3, lastDay: TODAY, today: true },
    });
  });

  it("0回なら回数 0・最後の日 null・今日は偽", async () => {
    const shop = await getIzakayaDetail(env.DB, FRESH.izakayaId, 1, NOW);
    expect(shop!.checkin).toStrictEqual({
      location: { lat: FRESH.location!.lat, lng: FRESH.location!.lng },
      visits: { count: 0, lastDay: null, today: false },
    });
  });

  it("座標が 30 日を過ぎた店・座標の無い店は location が null", async () => {
    expect((await getIzakayaDetail(env.DB, EXPIRED.izakayaId, 1, NOW))!.checkin!.location).toBeNull();
    expect((await getIzakayaDetail(env.DB, NO_LOCATION.izakayaId, 1, NOW))!.checkin!.location).toBeNull();
  });

  it("ログインしていない（0）ときは null（座標も回数も返さない）", async () => {
    await insertCheckins([{ userId: 1, izakayaId: FRESH.izakayaId, day: TODAY }]);
    const shop = await getIzakayaDetail(env.DB, FRESH.izakayaId, 0, NOW);
    expect(shop!.checkin).toBeNull();
    expect(JSON.stringify(shop)).not.toContain(String(FRESH.location!.lat));
  });

  it("ほかの人の回数は入らない（A は 3 回、B は 0 回。R-09）", async () => {
    await insertCheckins([
      { userId: 1, izakayaId: FRESH.izakayaId, day: "2026-11-30" },
      { userId: 1, izakayaId: FRESH.izakayaId, day: "2026-12-01" },
      { userId: 1, izakayaId: FRESH.izakayaId, day: "2026-12-02" },
    ]);
    expect((await getIzakayaDetail(env.DB, FRESH.izakayaId, 2, NOW))!.checkin!.visits).toStrictEqual({ count: 0, lastDay: null, today: false });
  });

  it("朝5時の前は前の日を「今日」とする（日本時間 4:59 に前の日の記録があれば today は真）", async () => {
    await insertCheckins([{ userId: 1, izakayaId: FRESH.izakayaId, day: TODAY }]);
    const beforeFive = new Date("2026-12-06T19:59:00.000Z"); // 日本時間 12月7日 4:59
    expect((await getIzakayaDetail(env.DB, FRESH.izakayaId, 1, beforeFive))!.checkin!.visits.today).toBe(true);
    const afterFive = new Date("2026-12-06T20:00:00.000Z"); // 日本時間 12月7日 5:00
    expect((await getIzakayaDetail(env.DB, FRESH.izakayaId, 1, afterFive))!.checkin!.visits.today).toBe(false);
  });
});
