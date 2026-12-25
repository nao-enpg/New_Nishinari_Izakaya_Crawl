// 旅程表の経路のテスト（app/routes/plans.tsx・plan-new.tsx・plan.tsx の loader と action。specs/005-plans の contracts/http.md の R10〜R13、
// research.md R-01・S-04・S-07・S-10、tasks.md T015）。ローカルの D1（合成データ）で確かめる。
// loader・action を直接呼ぶ。ログイン中かどうかは、root の middleware が入れる userContext で決まる（test/favorites-route.test.ts に倣う）。
// Maps の設定は env を上書きして確かめる（手元の .dev.vars にキーがあっても結果が変わらないように）。
// 編集・更新・削除（specs/005-plans の contracts/http.md の R14〜R16、research.md R-01・S-05、tasks.md T044）も、同じ作りで確かめる。
// 応答の Cache-Control（ログイン中は private, no-store）は root の middleware が付ける（test/session-middleware.test.ts と e2e/plans.spec.ts が確かめる）。
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import { toDbDateTime } from "../app/lib/db-datetime";
import { serializeFlash } from "../app/lib/flash.server";
import * as planEditRoute from "../app/routes/plan-edit";
import * as planNewRoute from "../app/routes/plan-new";
import * as planRoute from "../app/routes/plan";
import * as plansRoute from "../app/routes/plans";
import { listProfileFavorites } from "../app/lib/favorites.server";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";

const ORIGIN = "https://example.com";
const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const USER_1: SessionUser = { id: 1, name: "合成ユーザー1" };
const USER_2: SessionUser = { id: 2, name: "合成ユーザー2" };
const USER_3: SessionUser = { id: 3, name: "合成ユーザー3" };
const PRIVATE_COOKIE = serializeFlash({ type: "alert", key: "plans_public_false" });
const CREATE_COOKIE = serializeFlash({ type: "notice", key: "plans_create_success" });
const UPDATE_COOKIE = serializeFlash({ type: "notice", key: "plans_update_success" });
const DESTROY_COOKIE = serializeFlash({ type: "success", key: "plans_destroy_success" });

const mutableEnv = env as unknown as Record<string, string | undefined>;
const MAPS_KEYS = ["MAPS_BROWSER_KEY", "MAPS_MAP_ID"] as const;
const originalMaps = Object.fromEntries(MAPS_KEYS.map((k) => [k, mutableEnv[k]]));

function setMapsEnv(values: { MAPS_BROWSER_KEY?: string; MAPS_MAP_ID?: string }): void {
  for (const key of MAPS_KEYS) {
    const value = values[key];
    if (value === undefined) delete mutableEnv[key];
    else mutableEnv[key] = value;
  }
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

afterEach(() => {
  for (const key of MAPS_KEYS) {
    const value = originalMaps[key];
    if (value === undefined) delete mutableEnv[key];
    else mutableEnv[key] = value;
  }
});

type PlanRow = { id: number; user_id: number; name: string | null; is_public: number; description: string | null; created_at: string; updated_at: string };

async function planRows(): Promise<PlanRow[]> {
  return (
    await env.DB.prepare(`SELECT id, user_id, name, is_public, description, created_at, updated_at FROM plans ORDER BY id`).all<PlanRow>()
  ).results;
}

function contextWith(user: SessionUser | null): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  return context;
}

type Outcome = { kind: "returned"; value: unknown } | { kind: "thrown"; value: unknown };
type Handler = (args: unknown) => unknown;

async function runAction(route: { action: unknown }, request: Request, user: SessionUser | null, params: Record<string, string> = {}): Promise<Outcome> {
  try {
    return { kind: "returned", value: await (route.action as Handler)({ request, context: contextWith(user), params }) };
  } catch (thrown) {
    return { kind: "thrown", value: thrown };
  }
}

async function runLoader(route: { loader: unknown }, request: Request, user: SessionUser | null, params: Record<string, string> = {}): Promise<Outcome> {
  try {
    return { kind: "returned", value: await (route.loader as Handler)({ request, context: contextWith(user), params }) };
  } catch (thrown) {
    return { kind: "thrown", value: thrown };
  }
}

function thrownResponse(outcome: Outcome): Response {
  expect(outcome.kind).toBe("thrown");
  expect(outcome.value).toBeInstanceOf(Response);
  return outcome.value as Response;
}

function returned<T>(outcome: Outcome): T {
  expect(outcome.kind, outcome.kind === "thrown" ? "loader が投げた" : "").toBe("returned");
  return outcome.value as T;
}

function responseOf(outcome: Outcome): Response {
  expect(outcome.value).toBeInstanceOf(Response);
  return outcome.value as Response;
}

/** `data()` の戻り値（React Router の DataWithResponseInit）から、本体と init を取り出す。投げずに返したことも確かめる */
function dataResult(outcome: Outcome): { data: unknown; init: ResponseInit } {
  expect(outcome.kind).toBe("returned");
  const value = outcome.value as { type?: string; data: unknown; init: ResponseInit | null };
  expect(value.type).toBe("DataWithResponseInit");
  return { data: value.data, init: value.init ?? {} };
}

function expectNotFound(outcome: Outcome): void {
  expect(thrownResponse(outcome).status).toBe(404);
}

function expectRedirect(outcome: Outcome, status: number, location: string): Response {
  const response = thrownResponse(outcome);
  expect(response.status).toBe(status);
  expect(response.headers.get("Location")).toBe(location);
  return response;
}

function createRequest(entries: [string, string][], { locale = "ja", method = "POST" }: { locale?: string; method?: string } = {}): Request {
  const params = new URLSearchParams();
  for (const [key, value] of entries) params.append(key, value);
  return new Request(`${ORIGIN}/plans?locale=${locale}`, { method, body: method === "GET" ? undefined : params });
}

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
const placeIdOf = (id: number): string => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.placeId!;

// ---- 一覧 -----------------------------------------------------------------------------------

describe("/plans の loader（R10）", () => {
  type ListData = { plans: { id: number; name: string | null; mine: boolean; coverPlaceId: string | null; itemCount: number }[]; isLoggedIn: boolean; maps: { browserKey: string } | null };
  const list = async (path: string, user: SessionUser | null) => returned<ListData>(await runLoader(plansRoute, new Request(`${ORIGIN}${path}`), user));

  it("未ログイン: 公開中の旅程表だけ。plans・isLoggedIn・maps だけを返す", async () => {
    setMapsEnv({});
    const result = await list("/plans?locale=ja", null);
    expect(Object.keys(result).sort()).toEqual(["isLoggedIn", "maps", "plans"]);
    expect(result.isLoggedIn).toBe(false);
    expect(result.plans.map((p) => p.id)).toEqual([7, 5, 1]);
    expect(result.plans.every((p) => !p.mine)).toBe(true);
    expect(result.maps).toBeNull();
  });

  it("ログイン中: 自分の旅程表（非公開を含む）と公開中。mine は真偽。ユーザーの番号・名前は返さない", async () => {
    setMapsEnv({});
    const result = await list("/plans?locale=ja", USER_1);
    expect(result.isLoggedIn).toBe(true);
    expect(result.plans.map((p) => [p.id, p.mine])).toEqual([
      [7, true],
      [6, true],
      [5, false],
      [3, true],
      [1, true],
    ]);
    expect(result.plans.find((p) => p.id === 6)!.coverPlaceId).toBe(placeIdOf(1));
    for (const plan of result.plans) expect(Object.keys(plan).sort()).toEqual(["coverPlaceId", "id", "itemCount", "mine", "name"]);
    // 店の数（改善点の洗い出しの 9。C-048）: 旅程表 6 は載せていない店2件を含む4件、3 は店なし
    expect(result.plans.find((p) => p.id === 6)!.itemCount).toBe(4);
    expect(result.plans.find((p) => p.id === 3)!.itemCount).toBe(0);
    const json = JSON.stringify(result);
    expect(json).not.toContain(USER_1.name);
    expect(json).not.toContain("userId");
    expect(json).not.toContain("user_id");
    expect(json).not.toContain("synthetic-user");
  });

  it("locale 以外のクエリを読まない（user_id・q[user_id_eq] などで別のユーザーの旅程表を読ませない）", async () => {
    setMapsEnv({});
    const result = await list("/plans?locale=ja&user_id=1&userId=1&q[user_id_eq]=1&mine=1", null);
    expect(result.plans.map((p) => p.id)).toEqual([7, 5, 1]);
  });

  it("maps: キーがあれば { browserKey } だけ（Map ID は返さない）。無ければ null", async () => {
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-browser-key", MAPS_MAP_ID: "synthetic-map-id" });
    expect((await list("/plans", null)).maps).toEqual({ browserKey: "synthetic-browser-key" });
    setMapsEnv({});
    expect((await list("/plans", null)).maps).toBeNull();
  });
});

// ---- 作成 -----------------------------------------------------------------------------------

describe("/plans の action（R12。作成）", () => {
  it.each(["ja", "en"])("未ログイン: 302 で /login?locale=%s&return_to=/plans/new?locale=%s へ。行が増えない", async (locale) => {
    const before = await planRows();
    expectRedirect(
      await runAction(plansRoute, createRequest([["plan[name]", "合成の旅程表"]], { locale }), null),
      302,
      `/login?locale=${locale}&return_to=${encodeURIComponent(`/plans/new?locale=${locale}`)}`,
    );
    expect(await planRows()).toEqual(before);
  });

  it.each(["GET", "PUT", "PATCH", "DELETE"])("%s は 404 を投げる（未ログインでもログイン中でも。ログインの確かめより前）。行が増えない", async (method) => {
    const before = await planRows();
    expectNotFound(await runAction(plansRoute, createRequest([["plan[name]", "x"]], { method }), null));
    expectNotFound(await runAction(plansRoute, createRequest([["plan[name]", "x"]], { method }), USER_2));
    expect(await planRows()).toEqual(before);
  });

  it("通ると 303 で /plans/<新しい番号>?locale=<言語> へ。Cookie の知らせ（notice・plans_create_success）。持ち主はログイン中のユーザー", async () => {
    const before = await planRows();
    const response = responseOf(
      await runAction(
        plansRoute,
        createRequest([
          ["plan[name]", " 合成の新しい旅程表 "],
          ["plan[public]", "1"],
          ["plan[description]", "合成の説明\n2 行目"],
        ]),
        USER_3,
      ),
    );
    const after = await planRows();
    expect(after).toHaveLength(before.length + 1);
    const created = after.find((r) => !before.some((b) => b.id === r.id))!;

    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe(`/plans/${created.id}?locale=ja`);
    expect(response.headers.getSetCookie()).toEqual([CREATE_COOKIE]);
    expect(created).toMatchObject({
      user_id: 3,
      name: " 合成の新しい旅程表 ",
      is_public: 1,
      description: "合成の説明\n2 行目",
    });
    expect(created.created_at).toBe(toDbDateTime(new Date(created.created_at)));
    expect(created.updated_at).toBe(created.created_at);
  });

  it("言語を保つ（locale=en なら /plans/<番号>?locale=en）。公開の欄が無ければ非公開、説明が空なら NULL", async () => {
    const response = responseOf(await runAction(plansRoute, createRequest([["plan[name]", "合成の旅程表"], ["plan[description]", "  "]], { locale: "en" }), USER_2));
    const created = (await planRows()).at(-1)!;
    expect(response.headers.get("Location")).toBe(`/plans/${created.id}?locale=en`);
    expect(created.is_public).toBe(0);
    expect(created.description).toBeNull();
  });

  it("本文に plan[user_id]・user_id・id・created_at があっても無視する（持ち主はログイン中のユーザー）", async () => {
    await runAction(
      plansRoute,
      createRequest([
        ["plan[name]", "合成の旅程表"],
        ["plan[user_id]", "1"],
        ["user_id", "1"],
        ["plan[id]", "1"],
        ["id", "1"],
        ["plan[created_at]", "2000-01-01T00:00:00.000+00:00"],
      ]),
      USER_3,
    );
    const rows = await planRows();
    const created = rows.at(-1)!;
    expect(created.user_id).toBe(3);
    expect(created.id).toBeGreaterThan(7);
    expect(created.created_at).not.toBe("2000-01-01T00:00:00.000+00:00");
    // ユーザー1の旅程表は変わらない
    expect(rows.filter((r) => r.user_id === 1).map((r) => r.id)).toEqual([1, 3, 6, 7]);
  });

  it.each([
    ["名前が空", [["plan[name]", ""]] as [string, string][], ["blank"]],
    ["名前が空白だけ（全角を含む）", [["plan[name]", " 　 "]] as [string, string][], ["blank"]],
    ["名前が欄ごと無い", [] as [string, string][], ["blank"]],
    ["名前が 51 文字", [["plan[name]", "あ".repeat(51)]] as [string, string][], ["name_too_long"]],
    ["説明が 501 文字", [["plan[name]", "合成"], ["plan[description]", "い".repeat(501)]] as [string, string][], ["description_too_long"]],
    ["名前も説明も通らない", [["plan[name]", ""], ["plan[description]", "い".repeat(501)]] as [string, string][], ["blank", "description_too_long"]],
  ])("検証に通らない（%s）: 422 の { failure: validation, values, reasons }。何も作らない", async (_name, entries, reasons) => {
    const before = await planRows();
    const { data, init } = dataResult(await runAction(plansRoute, createRequest(entries), USER_2));
    expect(init.status).toBe(422);
    expect((data as { failure: string; reasons: string[] }).failure).toBe("validation");
    expect((data as { reasons: string[] }).reasons).toEqual(reasons);
    expect(await planRows()).toEqual(before);
  });

  it("失敗の values は、入れた値のまま（名前・公開・説明）。ブラウザに返す", async () => {
    const { data } = dataResult(
      await runAction(plansRoute, createRequest([["plan[name]", ""], ["plan[public]", "1"], ["plan[description]", "合成の説明\n2 行目"]]), USER_2),
    );
    expect((data as { values: unknown }).values).toEqual({ name: "", isPublic: true, description: "合成の説明\n2 行目" });
    expect(Object.keys(data as object).sort()).toEqual(["failure", "reasons", "values"]);
  });

  it("本文が大きすぎる（131,072 バイト超）ときは、値が無いのと同じ扱いで 422。何も作らない", async () => {
    const before = await planRows();
    const body = new URLSearchParams([["plan[name]", "合成の旅程表"], ["plan[description]", "あ".repeat(60_000)]]);
    const request = new Request(`${ORIGIN}/plans?locale=ja`, { method: "POST", body });
    const { init } = dataResult(await runAction(plansRoute, request, USER_2));
    expect(init.status).toBe(422);
    expect(await planRows()).toEqual(before);
  });

  it("作った旅程表は、持ち主の一覧に出る", async () => {
    const response = responseOf(await runAction(plansRoute, createRequest([["plan[name]", "合成の旅程表"]]), USER_3));
    const id = Number(/\/plans\/(\d+)/.exec(response.headers.get("Location")!)![1]);
    const result = returned<{ plans: { id: number; mine: boolean }[] }>(await runLoader(plansRoute, new Request(`${ORIGIN}/plans`), USER_3));
    expect(result.plans.find((p) => p.id === id)).toMatchObject({ id, mine: true });
  });
});

// ---- 作成の画面 -------------------------------------------------------------------------------

describe("/plans/new の loader（R11）", () => {
  it.each(["ja", "en"])("未ログイン: requireUser の 302（戻り先は /plans/new?locale=%s）", async (locale) => {
    expectRedirect(
      await runLoader(planNewRoute, new Request(`${ORIGIN}/plans/new?locale=${locale}`), null),
      302,
      `/login?locale=${locale}&return_to=${encodeURIComponent(`/plans/new?locale=${locale}`)}`,
    );
  });

  it("ログイン中: 投げずに返す", async () => {
    const outcome = await runLoader(planNewRoute, new Request(`${ORIGIN}/plans/new?locale=ja`), USER_2);
    expect(outcome.kind).toBe("returned");
  });

  it("画面のデータの URL（/plans/new.data）でも、戻り先から .data と _routes を外す", async () => {
    expectRedirect(
      await runLoader(planNewRoute, new Request(`${ORIGIN}/plans/new.data?locale=en&_routes=routes%2Fplan-new`), null),
      302,
      `/login?locale=en&return_to=${encodeURIComponent("/plans/new?locale=en")}`,
    );
  });
});

// ---- 詳細 -----------------------------------------------------------------------------------

describe("/plans/:id の loader（R13）", () => {
  type DetailData = {
    plan: { id: number; name: string | null; description: string | null; isPublic: boolean; mine: boolean };
    items: { id: number; izakayaId: number; name: string; listed: boolean; placeId: string | null }[];
    favorites: { id: number; name: string }[];
  };
  const detail = (id: string, user: SessionUser | null, locale = "ja") =>
    runLoader(planRoute, new Request(`${ORIGIN}/plans/${id}?locale=${locale}`), user, { id });

  it.each(["0", "01", "1-x", "1234567890", "abc", "-1", "1.5", ""])(":id が %j なら 404", async (id) => {
    expectNotFound(await detail(id, USER_1));
    expectNotFound(await detail(id, null));
  });

  it.each([999_999, 2])("無い番号 %i は 404", async (id) => {
    expectNotFound(await detail(String(id), USER_1));
  });

  it("公開中は誰でも 200（未ログインを含む）。値は plan・items・favorites だけで（F17: Maps の設定は返さない）、mine は持ち主だけ真", async () => {
    setMapsEnv({});
    const anonymous = returned<DetailData>(await detail("1", null));
    expect(Object.keys(anonymous).sort()).toEqual(["favorites", "items", "plan"]);
    expect(anonymous.plan).toEqual({ id: 1, name: "合成の旅程表（公開）", description: "合成の説明です。", isPublic: true, mine: false });
    expect(anonymous.items.map((i) => i.izakayaId)).toEqual([1, 2, 1]);

    expect(returned<DetailData>(await detail("1", USER_2)).plan.mine).toBe(false);
    expect(returned<DetailData>(await detail("1", USER_1)).plan.mine).toBe(true);
  });

  it("ブラウザに渡す値に、持ち主の番号（userId・user_id）や名前・Google アカウントの ID を入れない", async () => {
    const result = returned<DetailData>(await detail("1", USER_1));
    expect(Object.keys(result.plan).sort()).toEqual(["description", "id", "isPublic", "mine", "name"]);
    const json = JSON.stringify(result);
    expect(json).not.toContain("userId");
    expect(json).not.toContain("user_id");
    expect(json).not.toContain(USER_1.name);
    expect(json).not.toContain("synthetic-user");
  });

  it("お気に入りから追加のシートの店（改善点の洗い出しの 10。A-011）: 持ち主には本人のお気に入り（載せている店。新しい順）の番号と店名だけ。ほかの人・未ログインには空", async () => {
    const own = returned<DetailData>(await detail("1", USER_1));
    const expected = (await listProfileFavorites(env.DB, USER_1.id)).map(({ id, name }) => ({ id, name }));
    expect(expected.length).toBeGreaterThan(1);
    expect(own.favorites).toEqual(expected);
    for (const favorite of own.favorites) expect(Object.keys(favorite).sort()).toEqual(["id", "name"]);
    expect(returned<DetailData>(await detail("1", USER_2)).favorites).toEqual([]);
    expect(returned<DetailData>(await detail("1", null)).favorites).toEqual([]);
  });

  it("非公開は持ち主だけ 200。mine は真、isPublic は偽", async () => {
    const result = returned<DetailData>(await detail("6", USER_1));
    expect(result.plan).toMatchObject({ id: 6, isPublic: false, mine: true });
  });

  it.each([
    ["未ログイン", null],
    ["他のユーザー", USER_2],
  ])("非公開の旅程表を %s が開くと、302 /plans?locale=ja と Cookie の知らせ（alert・plans_public_false）", async (_name, user) => {
    const response = expectRedirect(await detail("6", user), 302, "/plans?locale=ja");
    expect(response.headers.getSetCookie()).toEqual([PRIVATE_COOKIE]);
  });

  it("移り先は言語を保つ（locale=en なら /plans?locale=en）", async () => {
    expectRedirect(await detail("6", null, "en"), 302, "/plans?locale=en");
    expectRedirect(await detail("4", USER_1, "en"), 302, "/plans?locale=en");
  });

  it("非公開の旅程表の中身（名前・店）は、移すときの値のどこにも入らない", async () => {
    const outcome = await detail("4", null);
    const response = thrownResponse(outcome);
    expect(response.status).toBe(302);
    expect(await response.text()).not.toContain("合成の旅程表");
  });

  it("載せていない店は listed が偽。items の各行は番号・店の番号・店名・載せているか・place_id だけで、place_id は載せている店だけ（「ここへ行く」の経路に使う。C-050 で C-035 を改めた）", async () => {
    const result = returned<DetailData>(await detail("6", USER_1));
    expect(result.items.map((i) => [i.izakayaId, i.listed])).toEqual([
      [8, false],
      [7, false],
      [1, true],
      [2, true],
    ]);
    for (const item of result.items) expect(Object.keys(item).sort()).toEqual(["id", "izakayaId", "listed", "name", "placeId"]);
    expect(result.items[0]!.name).toBe(nameOf(8));
    expect(result.items.map((i) => i.placeId)).toEqual([null, null, placeIdOf(1), placeIdOf(2)]);
    // 載せていない店（非表示の店 8）の place_id は、どの値にも入らない
    expect(JSON.stringify(result)).not.toContain(placeIdOf(8));
  });

  it("名前の無い旅程表は name が null のまま（「名前なし」は画面が出す）", async () => {
    const result = returned<DetailData>(await detail("3", USER_1));
    expect(result.plan.name).toBeNull();
    expect(result.items).toEqual([]);
  });

  it("Maps のキーがあっても、Maps の設定（ブラウザ用キー）は返さない（F17。旅程表の詳細では Maps を読み込まない）", async () => {
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-browser-key", MAPS_MAP_ID: "synthetic-map-id" });
    const result = returned<Record<string, unknown>>(await detail("1", null));
    expect(Object.keys(result).sort()).toEqual(["favorites", "items", "plan"]);
    expect(JSON.stringify(result)).not.toContain("synthetic-browser-key");
    setMapsEnv({});
  });

  it("locale 以外のクエリは読まない（user_id=1 を付けても、他人の非公開は開けない）", async () => {
    const response = thrownResponse(await runLoader(planRoute, new Request(`${ORIGIN}/plans/6?locale=ja&user_id=1&userId=1`), USER_2, { id: "6" }));
    expect(response.status).toBe(302);
  });
});

// ---- 編集の画面 -------------------------------------------------------------------------------

describe("/plans/:id/edit の loader（R14）", () => {
  type EditData = { plan: { id: number; name: string; isPublic: boolean; description: string } };
  const edit = (id: string, user: SessionUser | null, locale = "ja") =>
    runLoader(planEditRoute, new Request(`${ORIGIN}/plans/${id}/edit?locale=${locale}`), user, { id });

  it.each(["ja", "en"])("未ログイン: requireUser の 302（戻り先はこの URL。locale=%s）", async (locale) => {
    expectRedirect(await edit("1", null, locale), 302, `/login?locale=${locale}&return_to=${encodeURIComponent(`/plans/1/edit?locale=${locale}`)}`);
  });

  it("画面のデータの URL（/plans/1/edit.data）でも、戻り先から .data と _routes を外す", async () => {
    expectRedirect(
      await runLoader(planEditRoute, new Request(`${ORIGIN}/plans/1/edit.data?locale=en&_routes=routes%2Fplan-edit`), null, { id: "1" }),
      302,
      `/login?locale=en&return_to=${encodeURIComponent("/plans/1/edit?locale=en")}`,
    );
  });

  it.each(["0", "01", "1-x", "1234567890", "abc", "-1", "1.5"])(":id が %j なら 404（ログイン中）", async (id) => {
    expectNotFound(await edit(id, USER_1));
  });

  it("無い番号は 404", async () => {
    expectNotFound(await edit("999999", USER_1));
    expectNotFound(await edit("2", USER_1));
  });

  it.each([
    ["他人の公開中の旅程表", "1", USER_2],
    ["他人の非公開の旅程表", "6", USER_2],
    ["旅程表を持たないユーザーが、他人の旅程表", "7", USER_3],
    ["ユーザー1が、ユーザー2の旅程表", "5", USER_1],
  ])("%s は 404（存在を明かさない）", async (_name, id, user) => {
    expectNotFound(await edit(id, user));
  });

  it("持ち主: 今の値（id・name・isPublic・description）だけを返す。持ち主の番号・名前は返さない", async () => {
    const result = returned<EditData>(await edit("1", USER_1));
    expect(Object.keys(result)).toEqual(["plan"]);
    expect(result.plan).toEqual({ id: 1, name: "合成の旅程表（公開）", isPublic: true, description: "合成の説明です。" });
    const json = JSON.stringify(result);
    expect(json).not.toContain("userId");
    expect(json).not.toContain("user_id");
    expect(json).not.toContain(USER_1.name);
  });

  it("持ち主: 名前・説明が無い旅程表は、空の欄（空の文字）で返す。非公開は isPublic が false（読むだけで、何も変えない）", async () => {
    const before = await planRows();
    const result = returned<EditData>(await edit("3", USER_1));
    expect(result.plan).toEqual({ id: 3, name: "", isPublic: false, description: "" });
    expect(await planRows()).toEqual(before);
  });

  it("locale 以外のクエリは読まない（user_id=1 を付けても、他人の旅程表は開けない）", async () => {
    const outcome = await runLoader(planEditRoute, new Request(`${ORIGIN}/plans/1/edit?locale=ja&user_id=1&userId=1`), USER_2, { id: "1" });
    expectNotFound(outcome);
  });
});

// ---- 更新 -----------------------------------------------------------------------------------

describe("/plans/:id の action（R15。更新）", () => {
  const FORM: [string, string][] = [
    ["plan[name]", " 合成の更新後 "],
    ["plan[public]", "1"],
    ["plan[description]", "合成の新しい説明\n2 行目"],
  ];

  function updateRequest(id: string | number, entries: [string, string][], { locale = "ja", method = "PATCH" }: { locale?: string; method?: string } = {}): Request {
    const params = new URLSearchParams();
    for (const [key, value] of entries) params.append(key, value);
    return new Request(`${ORIGIN}/plans/${id}?locale=${locale}`, { method, body: ["GET", "HEAD"].includes(method) ? undefined : params });
  }
  const update = (id: string | number, entries: [string, string][], user: SessionUser | null, options: { locale?: string; method?: string } = {}) =>
    runAction(planRoute, updateRequest(id, entries, options), user, { id: String(id) });

  it.each(["PATCH", "PUT", "POST"])("%s は更新。303 で /plans/<番号>?locale=ja へ。知らせは notice・plans_update_success", async (method) => {
    const before = await planRows();
    const response = responseOf(await update(1, FORM, USER_1, { method }));
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/plans/1?locale=ja");
    expect(response.headers.getSetCookie()).toEqual([UPDATE_COOKIE]);

    const after = await planRows();
    expect(after.filter((r) => r.id !== 1)).toEqual(before.filter((r) => r.id !== 1));
    const original = before.find((r) => r.id === 1)!;
    const changed = after.find((r) => r.id === 1)!;
    expect(changed).toMatchObject({ user_id: original.user_id, name: " 合成の更新後 ", is_public: 1, description: "合成の新しい説明\n2 行目", created_at: original.created_at });
    expect(changed.updated_at).not.toBe(original.updated_at);
    expect(changed.updated_at).toBe(toDbDateTime(new Date(changed.updated_at)));
  });

  it("言語を保つ（locale=en なら /plans/<番号>?locale=en）。公開の欄が無ければ非公開、説明が空なら NULL", async () => {
    const response = responseOf(await update(1, [["plan[name]", "合成の名前"], ["plan[description]", "  "]], USER_1, { locale: "en" }));
    expect(response.headers.get("Location")).toBe("/plans/1?locale=en");
    expect((await planRows()).find((r) => r.id === 1)).toMatchObject({ is_public: 0, description: null });
  });

  it("本文に plan[user_id]・user_id・id・created_at があっても無視する（持ち主・番号・作った日時は変わらない）", async () => {
    const before = (await planRows()).find((r) => r.id === 1)!;
    await update(
      1,
      [
        ...FORM,
        ["plan[user_id]", "2"],
        ["user_id", "2"],
        ["plan[id]", "999"],
        ["id", "999"],
        ["plan[created_at]", "2000-01-01T00:00:00.000+00:00"],
      ],
      USER_1,
    );
    const rows = await planRows();
    expect(rows.find((r) => r.id === 999)).toBeUndefined();
    expect(rows.find((r) => r.id === 1)).toMatchObject({ user_id: 1, created_at: before.created_at });
  });

  it.each(["ja", "en"])("未ログイン: 何も変えずに 302 /login?locale=%s&return_to=/plans/1/edit?locale=%s", async (locale) => {
    const before = await planRows();
    expectRedirect(
      await update(1, FORM, null, { locale }),
      302,
      `/login?locale=${locale}&return_to=${encodeURIComponent(`/plans/1/edit?locale=${locale}`)}`,
    );
    expect(await planRows()).toEqual(before);
  });

  it.each(["GET", "HEAD", "OPTIONS"])("%s は 404 を投げる（未ログインでもログイン中でも。ログインの確かめより前）。何も変わらない", async (method) => {
    const before = await planRows();
    expectNotFound(await update(1, FORM, null, { method }));
    expectNotFound(await update(1, FORM, USER_1, { method }));
    expect(await planRows()).toEqual(before);
  });

  it.each([
    ["他人の公開中の旅程表", 1, USER_2],
    ["他人の非公開の旅程表", 6, USER_2],
    ["旅程表を持たないユーザー", 7, USER_3],
    ["ユーザー1が、ユーザー2の旅程表", 5, USER_1],
    ["無い番号", 999_999, USER_1],
    ["欠番", 2, USER_1],
  ])("%s の更新は 404 を投げ、何も変わらない", async (_name, id, user) => {
    const before = await planRows();
    expectNotFound(await update(id, FORM, user));
    expect(await planRows()).toEqual(before);
  });

  it("検証に通らない値でも、持ち主でなければ 404 が先（422 にしない）。何も変わらない", async () => {
    const before = await planRows();
    expectNotFound(await update(1, [["plan[name]", ""]], USER_2));
    expectNotFound(await update(999_999, [["plan[name]", ""]], USER_1));
    expectNotFound(await update(1, [["plan[name]", "あ".repeat(51)]], USER_3));
    expect(await planRows()).toEqual(before);
  });

  it.each(["0", "01", "1-x", "1234567890", "abc", "-1", "1.5"])(":id が %j なら 404（ログイン中）。何も変わらない", async (id) => {
    const before = await planRows();
    expectNotFound(await runAction(planRoute, updateRequest(id, FORM), USER_1, { id }));
    expect(await planRows()).toEqual(before);
  });

  it.each([
    ["名前が空", [["plan[name]", ""]] as [string, string][], ["blank"]],
    ["名前が空白だけ", [["plan[name]", " 　 "]] as [string, string][], ["blank"]],
    ["名前が欄ごと無い", [] as [string, string][], ["blank"]],
    ["名前が 51 文字", [["plan[name]", "あ".repeat(51)]] as [string, string][], ["name_too_long"]],
    ["説明が 501 文字", [["plan[name]", "合成"], ["plan[description]", "い".repeat(501)]] as [string, string][], ["description_too_long"]],
    ["名前も説明も通らない", [["plan[name]", ""], ["plan[description]", "い".repeat(501)]] as [string, string][], ["blank", "description_too_long"]],
  ])("持ち主で検証に通らない（%s）: 422 の { failure: validation, values, reasons }。何も変わらない", async (_name, entries, reasons) => {
    const before = await planRows();
    const { data, init } = dataResult(await update(1, entries, USER_1));
    expect(init.status).toBe(422);
    expect((data as { failure: string }).failure).toBe("validation");
    expect((data as { reasons: string[] }).reasons).toEqual(reasons);
    expect(await planRows()).toEqual(before);
  });

  it("失敗の values は、入れた値のまま（名前・公開・説明）。値のキーは failure・values・reasons だけ", async () => {
    const { data } = dataResult(await update(1, [["plan[name]", ""], ["plan[public]", "1"], ["plan[description]", "合成の説明\n2 行目"]], USER_1));
    expect((data as { values: unknown }).values).toEqual({ name: "", isPublic: true, description: "合成の説明\n2 行目" });
    expect(Object.keys(data as object).sort()).toEqual(["failure", "reasons", "values"]);
  });

  it("本文が大きすぎる（131,072 バイト超）ときは、値が無いのと同じ扱いで 422。何も変わらない", async () => {
    const before = await planRows();
    const body = new URLSearchParams([["plan[name]", "合成の旅程表"], ["plan[description]", "あ".repeat(60_000)]]);
    const request = new Request(`${ORIGIN}/plans/1?locale=ja`, { method: "PATCH", body });
    const { init } = dataResult(await runAction(planRoute, request, USER_1, { id: "1" }));
    expect(init.status).toBe(422);
    expect(await planRows()).toEqual(before);
  });

  it("旅程表の店は変えない", async () => {
    const items = async () => (await env.DB.prepare(`SELECT id, plan_id, izakaya_id, position, updated_at FROM plan_items ORDER BY id`).all()).results;
    const before = await items();
    await update(7, FORM, USER_1);
    expect(await items()).toEqual(before);
  });
});

// ---- 削除 -----------------------------------------------------------------------------------

describe("/plans/:id の action（R16。削除）", () => {
  const remove = (id: string | number, user: SessionUser | null, { locale = "ja", body }: { locale?: string; body?: URLSearchParams } = {}) =>
    runAction(planRoute, new Request(`${ORIGIN}/plans/${id}?locale=${locale}`, { method: "DELETE", body: body ?? new URLSearchParams() }), user, { id: String(id) });

  type ItemRow = { id: number; plan_id: number };
  async function itemRows(): Promise<ItemRow[]> {
    return (await env.DB.prepare(`SELECT id, plan_id FROM plan_items ORDER BY id`).all<ItemRow>()).results;
  }

  it("持ち主: 旅程表と旅程表の店が消え、303 で /plans?locale=ja へ。知らせは success・plans_destroy_success。ほかの旅程表と店は残る", async () => {
    const plansBefore = await planRows();
    const itemsBefore = await itemRows();
    expect(itemsBefore.filter((i) => i.plan_id === 7).length).toBeGreaterThan(0);

    const response = responseOf(await remove(7, USER_1));
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/plans?locale=ja");
    expect(response.headers.getSetCookie()).toEqual([DESTROY_COOKIE]);

    expect(await planRows()).toEqual(plansBefore.filter((r) => r.id !== 7));
    expect(await itemRows()).toEqual(itemsBefore.filter((i) => i.plan_id !== 7));
  });

  it("言語を保つ（locale=en なら /plans?locale=en）。店の無い旅程表も消せる", async () => {
    const response = responseOf(await remove(3, USER_1, { locale: "en" }));
    expect(response.headers.get("Location")).toBe("/plans?locale=en");
    expect((await planRows()).find((r) => r.id === 3)).toBeUndefined();
  });

  it.each(["ja", "en"])("未ログイン: 何も消さずに 302 /login?locale=%s&return_to=/plans?locale=%s", async (locale) => {
    const plansBefore = await planRows();
    const itemsBefore = await itemRows();
    expectRedirect(await remove(1, null, { locale }), 302, `/login?locale=${locale}&return_to=${encodeURIComponent(`/plans?locale=${locale}`)}`);
    expect(await planRows()).toEqual(plansBefore);
    expect(await itemRows()).toEqual(itemsBefore);
  });

  it.each([
    ["他人の公開中の旅程表", 1, USER_2],
    ["他人の非公開の旅程表", 6, USER_2],
    ["旅程表を持たないユーザー", 7, USER_3],
    ["ユーザー1が、ユーザー2の旅程表（店あり）", 4, USER_1],
    ["無い番号", 999_999, USER_1],
    ["欠番", 2, USER_1],
  ])("%s の削除は 404 を投げ、旅程表も旅程表の店も何も消えない", async (_name, id, user) => {
    const plansBefore = await planRows();
    const itemsBefore = await itemRows();
    expectNotFound(await remove(id, user));
    expect(await planRows()).toEqual(plansBefore);
    expect(await itemRows()).toEqual(itemsBefore);
  });

  it.each(["0", "01", "1-x", "1234567890", "abc", "-1", "1.5"])(":id が %j なら 404（ログイン中）。何も消えない", async (id) => {
    const plansBefore = await planRows();
    const itemsBefore = await itemRows();
    expectNotFound(await runAction(planRoute, new Request(`${ORIGIN}/plans/${id}?locale=ja`, { method: "DELETE" }), USER_1, { id }));
    expect(await planRows()).toEqual(plansBefore);
    expect(await itemRows()).toEqual(itemsBefore);
  });

  it("消した旅程表をもう一度消すと 404。詳細の loader も 404", async () => {
    responseOf(await remove(7, USER_1));
    expectNotFound(await remove(7, USER_1));
    expectNotFound(await runLoader(planRoute, new Request(`${ORIGIN}/plans/7?locale=ja`), USER_1, { id: "7" }));
    expectNotFound(await runLoader(planEditRoute, new Request(`${ORIGIN}/plans/7/edit?locale=ja`), USER_1, { id: "7" }));
  });

  it("本文の値（plan[user_id] など）は読まない（持ち主はログイン中のユーザー）。他人の旅程表は、本文で持ち主を名乗っても消えない", async () => {
    const plansBefore = await planRows();
    expectNotFound(await remove(1, USER_2, { body: new URLSearchParams([["plan[user_id]", "2"], ["user_id", "2"]]) }));
    expect(await planRows()).toEqual(plansBefore);
  });
});

// ---- 削除（画面を移らない送信。specs/014-in-page-actions の research.md R-02） ---------------------------

describe("/plans/:id の action の削除（inline=1）", () => {
  const removeInline = (id: string | number, user: SessionUser | null) =>
    runAction(planRoute, new Request(`${ORIGIN}/plans/${id}?locale=ja`, { method: "DELETE", body: new URLSearchParams([["inline", "1"]]) }), user, {
      id: String(id),
    });
  const itemRows = async () => (await env.DB.prepare(`SELECT id, plan_id FROM plan_items ORDER BY id`).all<{ id: number; plan_id: number }>()).results;

  it("持ち主: 旅程表と店が消え、200 の { ok: true }。Cookie の知らせは付けない", async () => {
    const plansBefore = await planRows();
    const itemsBefore = await itemRows();
    const { data, init } = dataResult(await removeInline(7, USER_1));
    expect(init.status ?? 200).toBe(200);
    expect(data).toEqual({ ok: true });
    expect(new Headers(init.headers).get("Set-Cookie")).toBeNull();
    expect(await planRows()).toEqual(plansBefore.filter((r) => r.id !== 7));
    expect(await itemRows()).toEqual(itemsBefore.filter((i) => i.plan_id !== 7));
  });

  it("未ログイン: 401 の { ok: false, error: unauthenticated }（/login へ移さない）。何も消えない", async () => {
    const plansBefore = await planRows();
    const { data, init } = dataResult(await removeInline(1, null));
    expect(init.status).toBe(401);
    expect(data).toEqual({ ok: false, error: "unauthenticated" });
    expect(await planRows()).toEqual(plansBefore);
  });

  it.each([
    ["他人の旅程表", "1", USER_2],
    ["無い番号", "999999", USER_1],
    ["形が合わない番号", "abc", USER_1],
  ])("%s: 404 の { ok: false, error: not_found } を返す（投げない）。何も消えない", async (_name, id, user) => {
    const plansBefore = await planRows();
    const { data, init } = dataResult(await removeInline(id, user));
    expect(init.status).toBe(404);
    expect(data).toEqual({ ok: false, error: "not_found" });
    expect(new Headers(init.headers).get("Set-Cookie")).toBeNull();
    expect(await planRows()).toEqual(plansBefore);
  });

  it("更新（PATCH）は inline=1 でも今までどおり（inline を読まない）", async () => {
    const outcome = await runAction(
      planRoute,
      new Request(`${ORIGIN}/plans/7?locale=ja`, { method: "PATCH", body: new URLSearchParams([["inline", "1"], ["plan[name]", "新しい名前"], ["plan[public]", "1"]]) }),
      USER_1,
      { id: "7" },
    );
    expect(responseOf(outcome).status).toBe(303);
  });
});
