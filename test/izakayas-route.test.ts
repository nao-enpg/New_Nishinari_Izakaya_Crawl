// 一覧の経路のテスト（app/routes/izakayas.tsx の loader と shouldRevalidate。specs/004-izakaya の contracts/http.md の R05、research.md R-04・R-09、
// data-model.md の 4 `IzakayaListData`、tasks.md T026）。ローカルの D1（合成データ）で確かめる。
// loader を直接呼ぶ。ログイン中かどうかは、root の middleware が入れる userContext で決まる（test/db/profile-update.test.ts に倣う）。
// Maps の設定は env を上書きして確かめる（手元の .dev.vars に MAPS_BROWSER_KEY があっても結果が変わらないように。tasks のレビューの 13）。
import { env } from "cloudflare:workers";
import { RouterContextProvider, type ShouldRevalidateFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import { loader, shouldRevalidate } from "../app/routes/izakayas";
import { seededShuffle } from "../app/lib/seeded-shuffle";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";

const ORIGIN = "https://example.com";
const USER_1: SessionUser = { id: 1, name: "合成ユーザー1" };
/** 載せている店の番号（番号の順） */
const LISTED_IDS = [1, 2, 4, 5, 6, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28];

const mutableEnv = env as unknown as Record<string, string | undefined>;
const MAPS_KEYS = ["MAPS_BROWSER_KEY", "MAPS_MAP_ID", "APP_ENV", "LIST_SEED_FOR_TEST"] as const;
const originalMaps = Object.fromEntries(MAPS_KEYS.map((k) => [k, mutableEnv[k]]));

/** env の Maps の設定を上書きする（undefined なら消す）。afterEach で戻す */
function setMapsEnv(values: { MAPS_BROWSER_KEY?: string; MAPS_MAP_ID?: string }): void {
  for (const key of ["MAPS_BROWSER_KEY", "MAPS_MAP_ID"] as const) {
    const value = values[key];
    if (value === undefined) delete mutableEnv[key];
    else mutableEnv[key] = value;
  }
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_checkins", "izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  // loader は今の時刻で座標の有効を決める。座標の取得日時は、入れた時刻から決まるので、今の時刻で入れる
  await env.DB.batch([...buildSeedStatements(new Date()), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

afterEach(() => {
  for (const key of MAPS_KEYS) {
    const value = originalMaps[key];
    if (value === undefined) delete mutableEnv[key];
    else mutableEnv[key] = value;
  }
});

type ListData = Awaited<ReturnType<typeof loader>>;

function contextWith(user: SessionUser | null): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  return context;
}

async function run(path: string, user: SessionUser | null = null): Promise<ListData> {
  const args = { request: new Request(`${ORIGIN}${path}`), context: contextWith(user), params: {} };
  return await (loader as (args: unknown) => Promise<ListData>)(args);
}

describe("loader の値（IzakayaListData）", () => {
  it("未ログイン: 店・タグ・今の条件・isLoggedIn・maps だけを返す。お気に入りの番号はすべて null", async () => {
    setMapsEnv({});
    const result = await run("/izakayas?locale=ja");
    expect(Object.keys(result).sort()).toEqual(["isLoggedIn", "maps", "query", "seed", "shops", "tags", "visitCounts"]);
    expect(result.isLoggedIn).toBe(false);
    // 19〜28 は F8 で足した座標とタグの無い店（scripts/seed/synthetic.ts）。並びは loader が決めた種で混ぜる（F13）
    expect(result.shops.map((s) => s.id)).toEqual(seededShuffle(LISTED_IDS, result.seed));
    expect(result.shops.every((s) => s.favoriteId === null)).toBe(true);
    expect(result.tags).toHaveLength(5);
    expect(result.query).toEqual({ name: "", tagIds: [] });
  });

  it("ログイン中: isLoggedIn が真で、そのユーザーのお気に入りの番号が入る。ユーザーの番号・名前は返さない", async () => {
    setMapsEnv({});
    const result = await run("/izakayas?locale=ja", USER_1);
    expect(result.isLoggedIn).toBe(true);
    expect(result.shops.find((s) => s.id === 1)!.favoriteId).toBe(1);
    expect(result.shops.find((s) => s.id === 2)!.favoriteId).toBeNull();
    expect(Object.keys(result).sort()).toEqual(["isLoggedIn", "maps", "query", "seed", "shops", "tags", "visitCounts"]);
    const json = JSON.stringify(result);
    expect(json).not.toContain(USER_1.name);
    expect(json).not.toContain("userId");
    expect(json).not.toContain("synthetic-user");
  });

  it("visitCounts（F24）: 未ログインは {}、ログイン中は本人の1回以上の店だけ。ほかの人の回数は入らない", async () => {
    setMapsEnv({});
    const insert = (userId: number, izakayaId: number, day: string) =>
      env.DB.prepare(`INSERT INTO izakaya_checkins (izakaya_id, user_id, visit_day, created_at) VALUES (?1, ?2, ?3, ?4)`).bind(
        izakayaId,
        userId,
        day,
        "2026-12-01T03:00:00.000+00:00",
      );
    await env.DB.batch([insert(1, 1, "2026-12-01"), insert(1, 1, "2026-12-02"), insert(1, 1, "2026-12-03"), insert(2, 2, "2026-12-01")]);
    try {
      expect((await run("/izakayas?locale=ja")).visitCounts).toStrictEqual({});
      expect((await run("/izakayas?locale=ja", USER_1)).visitCounts).toStrictEqual({ 1: 3 });
      expect((await run("/izakayas?locale=ja", { id: 3, name: "合成ユーザー3" })).visitCounts).toStrictEqual({});
    } finally {
      // ほかのファイルのテストが users・izakayas を消せるように、チェックインの行を残さない
      await env.DB.prepare(`DELETE FROM izakaya_checkins`).run();
    }
  });

  it("ログイン中でも旅程表は返さない（F15。追加は居酒屋の詳細へ移した）", async () => {
    setMapsEnv({});
    const result = await run("/izakayas?locale=ja", USER_1);
    expect(result).not.toHaveProperty("plans");
    expect(JSON.stringify(result)).not.toContain("合成の旅程表");
  });

  it("要求の値で別のユーザーのお気に入りを読ませない（user_id・userId のクエリは無視する）", async () => {
    setMapsEnv({});
    const result = await run("/izakayas?user_id=1&userId=1&q[user_id_eq]=1", null);
    expect(result.isLoggedIn).toBe(false);
    expect(result.shops.every((s) => s.favoriteId === null)).toBe(true);
  });

  it("許可していないパラメータは無視し、エラーにしない（q[s]・lat・lng・ほかの q[…]）", async () => {
    setMapsEnv({});
    // 種は同じにして比べる（F13。種の無い要求は毎回違う種になる）
    const plain = await run("/izakayas?random=777");
    const withExtras = await run(
      "/izakayas?q[s]=name+desc&q[id_eq]=2&q[name_eq]=x&q[description_cont]=合成&lat=34.6&lng=135.5&foo=bar&locale=en&random=777",
    );
    expect(withExtras).toEqual(plain);
  });

  it("店名とタグの条件を読み、読み取った後の値を query に返す", async () => {
    setMapsEnv({});
    const result = await run(`/izakayas?${new URLSearchParams({ "q[name_cont]": "  いろは " }).toString()}&q[tags_id_all][]=1`);
    expect(result.query).toEqual({ name: "いろは", tagIds: [1] });
    expect(result.shops.map((s) => s.id)).toEqual([1]);
  });

  it("数でないタグの値は 0 件（shops は空。tags は、タグの欄のために、すべてのタグを表示順に出す。2026-12-07 T061 のレビュー）", async () => {
    setMapsEnv({});
    const result = await run("/izakayas?q[tags_id_all][]=abc");
    expect(result.shops).toEqual([]);
    expect(result.tags).toEqual((await run("/izakayas")).tags);
    expect(result.tags.length).toBeGreaterThan(0);
  });
});

describe("loader の maps（env を上書きして確かめる）", () => {
  it("キーがあれば { browserKey, mapId }", async () => {
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-maps-key", MAPS_MAP_ID: "synthetic-map-id" });
    expect((await run("/izakayas")).maps).toEqual({ browserKey: "synthetic-maps-key", mapId: "synthetic-map-id" });
  });

  it("キーがあって Map ID が無ければ mapId は null", async () => {
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-maps-key" });
    expect((await run("/izakayas")).maps).toEqual({ browserKey: "synthetic-maps-key", mapId: null });
  });

  it("キーが無ければ null（Map ID があっても）", async () => {
    setMapsEnv({ MAPS_MAP_ID: "synthetic-map-id" });
    expect((await run("/izakayas")).maps).toBeNull();
    setMapsEnv({});
    expect((await run("/izakayas")).maps).toBeNull();
  });

  it("maps 以外の値は、設定の有無で変わらない", async () => {
    setMapsEnv({});
    const without = await run("/izakayas?q[tags_id_all][]=2&random=777");
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-maps-key", MAPS_MAP_ID: "synthetic-map-id" });
    const withKey = await run("/izakayas?q[tags_id_all][]=2&random=777");
    const { maps: _a, ...restWithout } = without;
    const { maps: _b, ...restWith } = withKey;
    expect(restWith).toEqual(restWithout);
  });
});

describe("shouldRevalidate（URL が同じで送信が無いときは呼び直さない。research.md R-04）", () => {
  function args(overrides: Partial<ShouldRevalidateFunctionArgs> & { current: string; next: string }): ShouldRevalidateFunctionArgs {
    const { current, next, ...rest } = overrides;
    return {
      currentUrl: new URL(current, ORIGIN),
      nextUrl: new URL(next, ORIGIN),
      currentParams: {},
      nextParams: {},
      defaultShouldRevalidate: true,
      ...rest,
    } as ShouldRevalidateFunctionArgs;
  }

  it("パスとクエリが同じで formMethod が無ければ、defaultShouldRevalidate が真でも false", () => {
    expect(shouldRevalidate(args({ current: "/izakayas?locale=ja", next: "/izakayas?locale=ja" }))).toBe(false);
    expect(
      shouldRevalidate(
        args({ current: "/izakayas?q%5Bname_cont%5D=a&locale=en", next: "/izakayas?q%5Bname_cont%5D=a&locale=en", defaultShouldRevalidate: true }),
      ),
    ).toBe(false);
  });

  it("クエリが違えば defaultShouldRevalidate のまま（真も偽もそのまま）", () => {
    expect(shouldRevalidate(args({ current: "/izakayas?locale=ja", next: "/izakayas?q%5Bname_cont%5D=a&locale=ja" }))).toBe(true);
    expect(
      shouldRevalidate(args({ current: "/izakayas?locale=ja", next: "/izakayas?locale=en", defaultShouldRevalidate: false })),
    ).toBe(false);
  });

  it("パスが違えば defaultShouldRevalidate のまま", () => {
    expect(shouldRevalidate(args({ current: "/izakayas?locale=ja", next: "/izakayas/1?locale=ja" }))).toBe(true);
  });

  it("送信（formMethod）があるときは、URL が同じでも defaultShouldRevalidate のまま", () => {
    expect(shouldRevalidate(args({ current: "/izakayas?locale=ja", next: "/izakayas?locale=ja", formMethod: "POST" }))).toBe(true);
    expect(
      shouldRevalidate(args({ current: "/izakayas?locale=ja", next: "/izakayas?locale=ja", formMethod: "POST", defaultShouldRevalidate: false })),
    ).toBe(false);
  });

  it("# だけが違うときは、パスとクエリが同じなので false", () => {
    expect(shouldRevalidate(args({ current: "/izakayas?locale=ja", next: "/izakayas?locale=ja#top" }))).toBe(false);
  });
});

describe("並びの種（F13。spec の FR-001・FR-002、research.md R-02・S-01）", () => {
  it("random の付いた要求: seed がその値で、店は番号の順に並べて seededShuffle で混ぜた並び", async () => {
    setMapsEnv({});
    const result = await run("/izakayas?locale=ja&random=777");
    expect(result.seed).toBe(777);
    expect(result.shops.map((s) => s.id)).toEqual(seededShuffle(LISTED_IDS, 777));
    expect((await run("/izakayas?locale=ja&random=777")).shops.map((s) => s.id)).toEqual(result.shops.map((s) => s.id));
  });

  it("種の無い・形に合わない要求: seed は 1〜999,999,999 の数で、2回の要求で違う種になる（US1 の AS3、SC-001）", async () => {
    setMapsEnv({});
    const first = await run("/izakayas?locale=ja");
    const second = await run("/izakayas?locale=ja&random=abc");
    for (const result of [first, second]) {
      expect(Number.isInteger(result.seed)).toBe(true);
      expect(result.seed).toBeGreaterThanOrEqual(1);
      expect(result.seed).toBeLessThanOrEqual(999_999_999);
    }
    expect(first.seed).not.toBe(second.seed);
  });

  it("APP_ENV が e2e で LIST_SEED_FOR_TEST があるときだけ、種の無い要求の seed がその値（S-01）", async () => {
    setMapsEnv({});
    mutableEnv.LIST_SEED_FOR_TEST = "4242";
    mutableEnv.APP_ENV = "e2e";
    expect((await run("/izakayas?locale=ja")).seed).toBe(4242);
    // URL の種が先
    expect((await run("/izakayas?locale=ja&random=777")).seed).toBe(777);
    for (const appEnv of ["local", "staging", "production"]) {
      mutableEnv.APP_ENV = appEnv;
      expect((await run("/izakayas?locale=ja")).seed).not.toBe(4242);
    }
  });

  it("「0件の印」（長すぎる店名）でも seed を返す", async () => {
    setMapsEnv({});
    const result = await run(`/izakayas?locale=ja&random=777&q%5Bname_cont%5D=${"a".repeat(201)}`);
    expect(result.shops).toEqual([]);
    expect(result.seed).toBe(777);
  });
});
