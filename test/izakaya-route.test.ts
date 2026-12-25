// 詳細の経路のテスト（app/routes/izakaya.tsx の loader。specs/004-izakaya の contracts/http.md の R06・R07、research.md R-08・S-09、
// data-model.md の 4 `IzakayaDetailData`、tasks.md T034）。ローカルの D1（合成データ）で確かめる。
// loader を直接呼ぶ。Maps の設定は env を上書きして確かめる（手元の .dev.vars に MAPS_BROWSER_KEY があっても結果が変わらないように）。
// F23（specs/023-izakaya-reviews の data-model.md の 4、research.md R-06、contracts/http.md の 3、tasks.md T005）: reviews と viewer を足す。
// F24（specs/024-izakaya-checkins の data-model.md の 4.1、research.md R-07・R-09、tasks.md T005）: checkin を足す（ログインしていなければ null）。
import { env } from "cloudflare:workers";
import { RouterContextProvider, type ShouldRevalidateFunctionArgs } from "react-router";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import { toDbDateTime } from "../app/lib/db-datetime";
import { izakayaLinks } from "../app/lib/izakaya-links";
import { loader, shouldRevalidate } from "../app/routes/izakaya";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";

const ORIGIN = "https://example.com";
const DATASET = SYNTHETIC_SEED_DATASET;

const UNLISTED_IDS = SYNTHETIC_SEED_EXTRAS.filter((e) => e.hidden || e.placeId === null).map((e) => e.izakayaId);
const WITH_DESCRIPTION = DATASET.izakayas.find((i) => i.description !== null && !UNLISTED_IDS.includes(i.id))!;
const placeIdOf = (id: number) => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.placeId!;

const mutableEnv = env as unknown as Record<string, string | undefined>;
const MAPS_KEYS = ["MAPS_BROWSER_KEY", "MAPS_MAP_ID"] as const;
const originalMaps = Object.fromEntries(MAPS_KEYS.map((k) => [k, mutableEnv[k]]));

/** env の Maps の設定を上書きする（undefined なら消す）。afterEach で戻す */
function setMapsEnv(values: { MAPS_BROWSER_KEY?: string; MAPS_MAP_ID?: string }): void {
  for (const key of MAPS_KEYS) {
    const value = values[key];
    if (value === undefined) delete mutableEnv[key];
    else mutableEnv[key] = value;
  }
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_checkins", "izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map(
      (t) => env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(new Date()), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
  setMapsEnv({});
});

afterAll(async () => {
  // ほかのファイルのテストが users・izakayas を消せるように、クチコミとチェックインの行を残さない
  await env.DB.batch([env.DB.prepare(`DELETE FROM izakaya_reviews`), env.DB.prepare(`DELETE FROM izakaya_checkins`)]);
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const key of MAPS_KEYS) {
    const value = originalMaps[key];
    if (value === undefined) delete mutableEnv[key];
    else mutableEnv[key] = value;
  }
});

type DetailData = Awaited<ReturnType<typeof loader>>;

const USER_1: SessionUser = { id: 1, name: "合成ユーザー1" };

async function run(id: string | undefined, user: SessionUser | null = null, query = "?locale=ja"): Promise<DetailData> {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  const args = {
    request: new Request(`${ORIGIN}/izakayas/${id ?? ""}${query}`),
    context,
    params: id === undefined ? {} : { id },
  };
  return await (loader as (args: unknown) => Promise<DetailData>)(args);
}

/** loader が投げた Response の状態コード（投げなければ null） */
async function thrownStatus(id: string | undefined): Promise<number | null> {
  try {
    await run(id);
    return null;
  } catch (error) {
    if (error instanceof Response) return error.status;
    throw error;
  }
}

describe("誤った番号・載せていない店は 404 を投げる（R06・R07、S-09）", () => {
  it.each(["0", "01", "1-x", "favorites", "1234567890", "abc", "-1", "1.5", " 1", "1 ", "１", "1e3", ""])(
    ":id が %j なら 404",
    async (id) => {
      expect(await thrownStatus(id)).toBe(404);
    },
  );

  it(":id が無いときも 404", async () => {
    expect(await thrownStatus(undefined)).toBe(404);
  });

  it("無い番号（形は正しい）は 404", async () => {
    expect(await thrownStatus("999999")).toBe(404);
  });

  it("載せていない店（非表示・place_id の無い店）は 404。無い番号と同じ応答", async () => {
    expect(UNLISTED_IDS.length).toBeGreaterThanOrEqual(2);
    for (const id of UNLISTED_IDS) expect(await thrownStatus(String(id))).toBe(404);
  });

  it("投げる Response は本文が空（エラーページは root の ErrorBoundary が出す）で、404 の理由を漏らさない", async () => {
    const thrown = await run("999999").catch((e: unknown) => e as Response);
    expect(thrown).toBeInstanceOf(Response);
    expect(await (thrown as Response).text()).toBe("");
  });
});

describe("loader の値（IzakayaDetailData）", () => {
  it("shop・links・maps・isLoggedIn・plans・reviews・viewer・checkin だけを返す（reviews・viewer は F23、checkin は F24）", async () => {
    const result = await run(String(WITH_DESCRIPTION.id));
    expect(Object.keys(result).sort()).toEqual(["checkin", "isLoggedIn", "links", "maps", "plans", "reviews", "shop", "viewer"]);
    expect(Object.keys(result.shop).sort()).toEqual(["description", "favoriteId", "id", "name", "placeId", "tags"]);
  });

  it("shop は自前の店名・place_id・タグ・紹介文", async () => {
    const result = await run(String(WITH_DESCRIPTION.id));
    expect(result.shop.id).toBe(WITH_DESCRIPTION.id);
    expect(result.shop.name).toBe(WITH_DESCRIPTION.name);
    expect(result.shop.placeId).toBe(placeIdOf(WITH_DESCRIPTION.id));
    expect(result.shop.description).toBe(WITH_DESCRIPTION.description);
    expect(result.shop.tags.length).toBeGreaterThan(0);
  });

  it("links は izakayaLinks(shop) の値", async () => {
    const result = await run(String(WITH_DESCRIPTION.id));
    expect(result.links).toEqual(izakayaLinks({ name: WITH_DESCRIPTION.name, placeId: placeIdOf(WITH_DESCRIPTION.id) }));
  });

  it("秘密・ユーザーの番号・座標・Google アカウントの ID は返さない", async () => {
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-maps-key", MAPS_MAP_ID: "synthetic-map-id" });
    const json = JSON.stringify(await run(String(WITH_DESCRIPTION.id)));
    expect(json).not.toContain("synthetic-user");
    expect(json).not.toContain("userId");
    expect(json).not.toContain("example.invalid");
    expect(json).not.toMatch(/"lat"|"lng"/);
    expect(json).not.toContain("synthetic-map-id");
  });

  it("先頭の 0 のない最大の桁（9 桁）の番号は形として受ける（店が無ければ 404）", async () => {
    expect(await thrownStatus("999999999")).toBe(404);
  });
});

describe("紹介文（空白だけなら無いものとして返す）", () => {
  const setDescription = (id: number, value: string | null) =>
    env.DB.prepare(`UPDATE "izakayas" SET "description" = ? WHERE "id" = ?`).bind(value, id).run();

  it("NULL は null", async () => {
    await setDescription(WITH_DESCRIPTION.id, null);
    expect((await run(String(WITH_DESCRIPTION.id))).shop.description).toBeNull();
  });

  it.each(["", " ", "   ", "\n", " \n\t \r\n ", "　"])("空白だけの %j は null", async (value) => {
    await setDescription(WITH_DESCRIPTION.id, value);
    expect((await run(String(WITH_DESCRIPTION.id))).shop.description).toBeNull();
  });

  it("文字のある紹介文は、改行も HTML の記号もそのまま返す（加工しない）", async () => {
    const raw = "一行目\n<b>二行目</b> & \"三行目\"";
    await setDescription(WITH_DESCRIPTION.id, raw);
    expect((await run(String(WITH_DESCRIPTION.id))).shop.description).toBe(raw);
  });
});

describe("loader の maps（env を上書きして確かめる）", () => {
  it("キーがあれば { browserKey } だけ。Map ID は返さない", async () => {
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-maps-key", MAPS_MAP_ID: "synthetic-map-id" });
    expect((await run(String(WITH_DESCRIPTION.id))).maps).toEqual({ browserKey: "synthetic-maps-key" });
  });

  it("キーが無ければ null（Map ID があっても）", async () => {
    setMapsEnv({ MAPS_MAP_ID: "synthetic-map-id" });
    expect((await run(String(WITH_DESCRIPTION.id))).maps).toBeNull();
    setMapsEnv({});
    expect((await run(String(WITH_DESCRIPTION.id))).maps).toBeNull();
  });

  it("maps 以外の値は、設定の有無で変わらない", async () => {
    const without = await run(String(WITH_DESCRIPTION.id));
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-maps-key" });
    const withKey = await run(String(WITH_DESCRIPTION.id));
    const { maps: _a, ...restWithout } = without;
    const { maps: _b, ...restWith } = withKey;
    expect(restWith).toEqual(restWithout);
  });
});

describe("旅程表に追加の値（F15。specs/015-detail-add-to-plan の FR-007、research.md R-02）", () => {
  it("未ログイン: isLoggedIn は偽、plans は空の配列", async () => {
    const result = await run(String(WITH_DESCRIPTION.id));
    expect(result.isLoggedIn).toBe(false);
    expect(result.plans).toEqual([]);
  });

  it("ログイン中: plans は自分の旅程表の { id, name } だけ（作った日時の新しい順）。他人の旅程表・持ち主の番号は入らない", async () => {
    const result = await run(String(WITH_DESCRIPTION.id), USER_1);
    expect(result.isLoggedIn).toBe(true);
    // ユーザー1: 旅程表 1・3・6・7（作った日時は 7 > 6 > 3 > 1）。名前の無い旅程表 3 は name が null
    expect(result.plans.map((p) => p.id)).toEqual([7, 6, 3, 1]);
    for (const plan of result.plans) expect(Object.keys(plan).sort()).toEqual(["id", "name"]);
    expect(result.plans.find((p) => p.id === 3)!.name).toBeNull();
    const json = JSON.stringify(result.plans);
    expect(json).not.toContain("他人の公開");
    expect(json).not.toContain("合成の旅程表（非公開）");
    expect(json).not.toContain("user_id");
    expect(json).not.toContain("userId");
  });

  it("ログイン中でも旅程表が無ければ plans は空の配列", async () => {
    const result = await run(String(WITH_DESCRIPTION.id), { id: 3, name: "合成ユーザー3" });
    expect(result.isLoggedIn).toBe(true);
    expect(result.plans).toEqual([]);
  });

  it("要求の値で別のユーザーの旅程表を読ませない（user_id・plan_id のクエリは無視する）", async () => {
    expect((await run(String(WITH_DESCRIPTION.id), null, "?user_id=2&userId=2&plan_id=4")).plans).toEqual([]);
    expect((await run(String(WITH_DESCRIPTION.id), USER_1, "?user_id=2&userId=2")).plans.map((p) => p.id)).toEqual([7, 6, 3, 1]);
  });

  it("店（見ている人のお気に入り〈A-010〉を除く）・リンク・maps は、ログインの有無で変わらない", async () => {
    const anonymous = await run(String(WITH_DESCRIPTION.id));
    const loggedIn = await run(String(WITH_DESCRIPTION.id), USER_1);
    expect(anonymous.shop.favoriteId).toBeNull();
    expect({ ...loggedIn.shop, favoriteId: null }).toEqual(anonymous.shop);
    expect(loggedIn.links).toEqual(anonymous.links);
    expect(loggedIn.maps).toEqual(anonymous.maps);
  });
});

describe("shouldRevalidate（F15 の FR-003）", () => {
  const base = (overrides: Partial<ShouldRevalidateFunctionArgs>): ShouldRevalidateFunctionArgs =>
    ({
      currentUrl: new URL(`${ORIGIN}/izakayas/1?locale=ja`),
      nextUrl: new URL(`${ORIGIN}/izakayas/1?locale=ja`),
      currentParams: { id: "1" },
      nextParams: { id: "1" },
      defaultShouldRevalidate: true,
      ...overrides,
    }) as ShouldRevalidateFunctionArgs;

  it("店の追加（POST /izakaya_plans）の後は呼び直さない", () => {
    expect(shouldRevalidate(base({ formMethod: "POST", formAction: "/izakaya_plans?locale=ja" }))).toBe(false);
    expect(shouldRevalidate(base({ formMethod: "POST", formAction: "/izakaya_plans" }))).toBe(false);
  });

  it("チェックイン（POST /izakaya_checkins。F24）の後は、成功でも失敗でも呼び直さない（回数は応答で替える。contracts/http.md の 5）", () => {
    expect(shouldRevalidate(base({ formMethod: "POST", formAction: "/izakaya_checkins?locale=ja", actionResult: { ok: true } }))).toBe(false);
    expect(shouldRevalidate(base({ formMethod: "POST", formAction: "/izakaya_checkins", actionResult: { ok: false, error: "limited" } }))).toBe(false);
  });

  it("お気に入りの登録・解除（A-010）の後は呼び直さない（状態は応答で決まる）", () => {
    expect(shouldRevalidate(base({ formMethod: "POST", formAction: "/favorites?izakaya_id=1&locale=ja" }))).toBe(false);
    expect(shouldRevalidate(base({ formMethod: "DELETE", formAction: "/favorites/12?locale=ja" }))).toBe(false);
  });

  it("ほかの送信と移動は既定のまま", () => {
    expect(shouldRevalidate(base({}))).toBe(true);
    expect(shouldRevalidate(base({ defaultShouldRevalidate: false }))).toBe(false);
  });
  // F23（specs/023-izakaya-reviews の contracts/http.md の 3、research.md R-04、tasks.md T030）
  it("クチコミの送信（書く・消す）の後は既定のまま（成功の後は読み直して節の一番上に出す）", () => {
    for (const [formMethod, formAction] of [
      ["POST", "/izakaya_reviews?locale=ja"],
      ["POST", "/izakaya_reviews"],
      ["DELETE", "/izakaya_reviews/12?locale=en"],
    ] as const) {
      expect(shouldRevalidate(base({ formMethod, formAction, actionResult: { ok: true } })), `${formMethod} ${formAction}`).toBe(true);
      expect(shouldRevalidate(base({ formMethod, formAction, actionResult: { ok: true }, defaultShouldRevalidate: false }))).toBe(false);
    }
  });

  it("クチコミの送信の結果が失敗の値（通信・サーバー・ログイン）なら読み直さない", () => {
    for (const error of ["network", "server", "unauthenticated"]) {
      for (const [formMethod, formAction] of [
        ["POST", "/izakaya_reviews?locale=ja"],
        ["DELETE", "/izakaya_reviews/12?locale=ja"],
      ] as const) {
        expect(shouldRevalidate(base({ formMethod, formAction, actionResult: { ok: false, error } })), `${formMethod} ${error}`).toBe(false);
      }
    }
  });

  it("消す口（DELETE）の 404 の値（すでに無い）は、既定が偽でも読み直す（C2）", () => {
    expect(
      shouldRevalidate(
        base({ formMethod: "DELETE", formAction: "/izakaya_reviews/12?locale=ja", actionResult: { ok: false, error: "not_found" }, defaultShouldRevalidate: false }),
      ),
    ).toBe(true);
  });

  it("書く口（POST）の 404・409・422・429 の値は既定のまま（4xx の既定は偽。読み直すと詳細そのものが 404 になりうるため）", () => {
    for (const result of [
      { ok: false, error: "not_found" },
      { ok: false, error: "conflict" },
      { ok: false, error: "validation", reasons: ["blank"] },
      { ok: false, error: "limited" },
    ]) {
      expect(shouldRevalidate(base({ formMethod: "POST", formAction: "/izakaya_reviews?locale=ja", actionResult: result, defaultShouldRevalidate: false }))).toBe(false);
    }
  });

  it("店の追加の後は、クチコミを足した後も今どおり偽", () => {
    expect(shouldRevalidate(base({ formMethod: "POST", formAction: "/izakaya_plans?locale=ja", actionResult: { ok: true, planId: 3 } }))).toBe(false);
  });
});

// ---- クチコミ（F23。data-model.md の 4、research.md R-06 の確かめ方〈T1〉、contracts/http.md の 3） ----

/** クチコミを書く人（番号・Google の ID・名前に一意の印。テストの中だけで作る。合成データのユーザーは 1〜3） */
const NAMED_AUTHOR = { id: 990_001, googleSub: "zz-review-author-sub-9001", name: "合成の名前で書く人" };
const ANON_AUTHOR = { id: 990_002, googleSub: "zz-review-author-sub-9002", name: "zz-review-author-anon-9002" };
/** クチコミの番号（一意の値で探せるように、決めた番号で入れる） */
const NAMED_REVIEW_ID = 790_001;
const ANON_REVIEW_ID = 790_002;
const VIEWER_REVIEW_ID = 790_003;
const AUTHOR_REQUEST_ID = "00000000-0000-4000-8000-0000000a0001";

/** 数の前後に数字が続かない形で探す */
const numberPattern = (n: number) => new RegExp(`(?<![0-9])${n}(?![0-9])`);

async function insertAuthorsAndReviews(shopId: number): Promise<void> {
  const time = toDbDateTime(new Date("2026-12-16T03:00:00.000Z"));
  await env.DB.batch([
    ...[NAMED_AUTHOR, ANON_AUTHOR].map((u) =>
      env.DB.prepare(`INSERT INTO users (id, name, google_sub, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)`).bind(u.id, u.name, u.googleSub, time),
    ),
    env.DB.prepare(
      `INSERT INTO izakaya_reviews (id, izakaya_id, user_id, request_id, display, display_name, body, day_jst, created_at, updated_at) VALUES ` +
        `(?1, ?2, ?3, ?4, 'named', ?5, '合成の名前のクチコミ', '2026-12-14', ?7, ?7), ` +
        `(?6, ?2, ?8, '00000000-0000-4000-8000-0000000a0002', 'anonymous', NULL, '合成の匿名のクチコミ', '2026-12-15', ?7, ?7), ` +
        `(?9, ?2, 1, '00000000-0000-4000-8000-0000000a0003', 'anonymous', NULL, '合成の本人のクチコミ', '2026-12-16', ?7, ?7)`,
    ).bind(NAMED_REVIEW_ID, shopId, NAMED_AUTHOR.id, AUTHOR_REQUEST_ID, NAMED_AUTHOR.name, ANON_REVIEW_ID, time, ANON_AUTHOR.id, VIEWER_REVIEW_ID),
  ]);
}

describe("クチコミの値（reviews・viewer。F23）", () => {
  const SHOP_ID = WITH_DESCRIPTION.id;

  beforeEach(async () => {
    await insertAuthorsAndReviews(SHOP_ID);
  });

  it("ログイン中は viewer: { name }（本人の今の名前だけ。requestId は持たない）、ログインしていないときは viewer: null", async () => {
    const loggedIn = await run(String(SHOP_ID), USER_1);
    expect(loggedIn.viewer).toStrictEqual({ name: USER_1.name });
    expect((await run(String(SHOP_ID))).viewer).toBeNull();
  });

  it("viewer の名前は userContext の名前（要求の値の name は読まない）", async () => {
    const result = await run(String(SHOP_ID), { id: 1, name: "合成の今の名前" }, "?locale=ja&name=zz-forged-name");
    expect(result.viewer).toStrictEqual({ name: "合成の今の名前" });
    expect(JSON.stringify(result)).not.toContain("zz-forged-name");
  });

  it("他人として見たとき: 欄の名前の一覧を固定する（どの1件にも mine が無い）", async () => {
    const result = await run(String(SHOP_ID), { id: 2, name: "合成ユーザー2" });
    expect(Object.keys(result.reviews).sort()).toStrictEqual(["capped", "items", "total"]);
    expect(result.reviews.total).toBe(3);
    const [own, anon, named] = result.reviews.items;
    for (const item of [own, anon, named]) expect(Object.keys(item!).sort()).toStrictEqual(["author", "body", "date"]);
    expect(Object.keys(anon!.author)).toStrictEqual(["anonymous"]);
    expect(Object.keys(named!.author).sort()).toStrictEqual(["anonymous", "name"]);
    expect(named!.author).toStrictEqual({ anonymous: false, name: NAMED_AUTHOR.name });
    expect(Object.keys(result.viewer!)).toStrictEqual(["name"]);
  });

  it("本人として見たとき: 本人の1件だけ mine（中は id だけ）", async () => {
    const result = await run(String(SHOP_ID), USER_1);
    const [own, anon, named] = result.reviews.items;
    expect(Object.keys(own!).sort()).toStrictEqual(["author", "body", "date", "mine"]);
    expect(own!.mine).toStrictEqual({ id: VIEWER_REVIEW_ID });
    expect(Object.keys(own!.author)).toStrictEqual(["anonymous"]);
    expect(Object.keys(anon!).sort()).toStrictEqual(["author", "body", "date"]);
    expect(Object.keys(named!).sort()).toStrictEqual(["author", "body", "date"]);
  });

  it("ログインしていないとき: viewer が null で、どの1件にも mine が無い", async () => {
    const result = await run(String(SHOP_ID));
    expect(result.viewer).toBeNull();
    for (const item of result.reviews.items) expect(Object.keys(item).sort()).toStrictEqual(["author", "body", "date"]);
  });

  it.each([
    ["他人として見たとき", { id: 2, name: "合成ユーザー2" } as SessionUser | null],
    ["ログインしていないとき", null],
    ["本人として見たとき", USER_1 as SessionUser | null],
  ])("%s: 値の文字に、書いた人の番号・Google の ID・匿名で書いた人の名前・他人のクチコミの番号・request_id が無い（FR-009）", async (_label, user) => {
    const json = JSON.stringify(await run(String(SHOP_ID), user));
    expect(json).not.toMatch(numberPattern(NAMED_AUTHOR.id));
    expect(json).not.toMatch(numberPattern(ANON_AUTHOR.id));
    expect(json).not.toContain("zz-review-author-sub-");
    expect(json).not.toContain("zz-review-author-anon-");
    expect(json).not.toMatch(numberPattern(NAMED_REVIEW_ID));
    expect(json).not.toMatch(numberPattern(ANON_REVIEW_ID));
    expect(json).not.toContain(AUTHOR_REQUEST_ID);
    expect(json).not.toContain("user_id");
    expect(json).not.toContain("created_at");
    // 本人のクチコミの番号は、本人として見たときだけ出る
    if (user?.id === 1) expect(json).toMatch(numberPattern(VIEWER_REVIEW_ID));
    else expect(json).not.toMatch(numberPattern(VIEWER_REVIEW_ID));
  });

  it("他人として見たときは \"mine\" の文字も無い", async () => {
    expect(JSON.stringify(await run(String(SHOP_ID), { id: 2, name: "合成ユーザー2" }))).not.toContain('"mine"');
    expect(JSON.stringify(await run(String(SHOP_ID)))).not.toContain('"mine"');
  });

  it("要求の値で見ている人を変えられない（user_id のクエリは無視する）", async () => {
    const result = await run(String(SHOP_ID), { id: 2, name: "合成ユーザー2" }, "?locale=ja&user_id=1&userId=1");
    expect(JSON.stringify(result)).not.toContain('"mine"');
  });

  it("D1 の往復は今のまま: 店の batch() の1回（4文。ログイン中はお気に入り〈A-010〉と来店回数〈F24〉の2文を足して6文）と、ログイン中だけ旅程表の1文", async () => {
    const batch = vi.spyOn(env.DB, "batch");
    const prepare = vi.spyOn(env.DB, "prepare");
    await run(String(SHOP_ID));
    expect(batch).toHaveBeenCalledTimes(1);
    expect((batch.mock.calls[0]![0] as unknown[]).length).toBe(4);
    expect(prepare).toHaveBeenCalledTimes(4);

    batch.mockClear();
    prepare.mockClear();
    await run(String(SHOP_ID), USER_1);
    expect(batch).toHaveBeenCalledTimes(1);
    expect((batch.mock.calls[0]![0] as unknown[]).length).toBe(6);
    expect(prepare).toHaveBeenCalledTimes(7);
  });
});

describe("チェックインの値（checkin。F24）", () => {
  const FRESH = SYNTHETIC_SEED_EXTRAS.find((e) => !e.hidden && e.placeId !== null && e.location?.age === "fresh")!;

  async function insertCheckins(rows: { userId: number; izakayaId: number; day: string }[]) {
    await env.DB.batch(
      rows.map((r) =>
        env.DB.prepare(`INSERT INTO izakaya_checkins (izakaya_id, user_id, visit_day, created_at) VALUES (?1, ?2, ?3, ?4)`).bind(
          r.izakayaId,
          r.userId,
          r.day,
          toDbDateTime(new Date()),
        ),
      ),
    );
  }

  it("ログインしていないときは null", async () => {
    expect((await run(String(FRESH.izakayaId))).checkin).toBeNull();
  });

  it("ログイン中は location と visits（count・lastDay・today）だけ。チェックインの番号・作った日時・ユーザーの番号の欄が無い", async () => {
    await insertCheckins([
      { userId: 1, izakayaId: FRESH.izakayaId, day: "2026-11-01" },
      { userId: 1, izakayaId: FRESH.izakayaId, day: "2026-11-02" },
    ]);
    const result = await run(String(FRESH.izakayaId), USER_1);
    expect(result.checkin).toStrictEqual({
      location: { lat: FRESH.location!.lat, lng: FRESH.location!.lng },
      visits: { count: 2, lastDay: "2026-11-02", today: false },
    });
    expect(Object.keys(result.shop).sort()).toEqual(["description", "favoriteId", "id", "name", "placeId", "tags"]);
  });

  it("ほかの人の回数は値に入らない（A は 3 回、B と未ログインには A の回数が無い。R-09）", async () => {
    await insertCheckins([
      { userId: 1, izakayaId: FRESH.izakayaId, day: "2026-11-01" },
      { userId: 1, izakayaId: FRESH.izakayaId, day: "2026-11-02" },
      { userId: 1, izakayaId: FRESH.izakayaId, day: "2026-11-03" },
    ]);
    const other = await run(String(FRESH.izakayaId), { id: 2, name: "合成ユーザー2" });
    expect(other.checkin!.visits).toStrictEqual({ count: 0, lastDay: null, today: false });
    expect(JSON.stringify(other)).not.toContain("2026-11-03");
    expect(JSON.stringify(await run(String(FRESH.izakayaId)))).not.toContain("2026-11-03");
  });
});
