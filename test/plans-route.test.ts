// 旅程表の経路のテスト（app/routes/plans.tsx・plan-new.tsx・plan.tsx の loader と action。specs/005-plans の contracts/http.md の R10〜R13、
// research.md R-01・S-04・S-07・S-10、tasks.md T015）。ローカルの D1（合成データ）で確かめる。
// loader・action を直接呼ぶ。ログイン中かどうかは、root の middleware が入れる userContext で決まる（test/favorites-route.test.ts に倣う）。
// Maps の設定は env を上書きして確かめる（手元の .dev.vars にキーがあっても結果が変わらないように）。
// 応答の Cache-Control（ログイン中は private, no-store）は root の middleware が付ける（test/session-middleware.test.ts と e2e/plans.spec.ts が確かめる）。
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import { toDbDateTime } from "../app/lib/db-datetime";
import { serializeFlash } from "../app/lib/flash.server";
import * as planNewRoute from "../app/routes/plan-new";
import * as planRoute from "../app/routes/plan";
import * as plansRoute from "../app/routes/plans";
import { buildSeedStatements } from "../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";

const ORIGIN = "https://example.com";
const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const USER_1: SessionUser = { id: 1, name: "合成ユーザー1" };
const USER_2: SessionUser = { id: 2, name: "合成ユーザー2" };
const USER_3: SessionUser = { id: 3, name: "合成ユーザー3" };
const PRIVATE_COOKIE = serializeFlash({ type: "alert", key: "plans_public_false" });
const CREATE_COOKIE = serializeFlash({ type: "notice", key: "plans_create_success" });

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
    ["sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch(buildSeedStatements(SEED_TIME).map((s) => env.DB.prepare(s)));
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
  type ListData = { plans: { id: number; name: string | null; mine: boolean; coverPlaceId: string | null }[]; isLoggedIn: boolean; maps: { browserKey: string } | null };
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
    for (const plan of result.plans) expect(Object.keys(plan).sort()).toEqual(["coverPlaceId", "id", "mine", "name"]);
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
    maps: { browserKey: string } | null;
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

  it("公開中は誰でも 200（未ログインを含む）。値は plan・items・maps だけで、mine は持ち主だけ真", async () => {
    setMapsEnv({});
    const anonymous = returned<DetailData>(await detail("1", null));
    expect(Object.keys(anonymous).sort()).toEqual(["items", "maps", "plan"]);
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

  it("載せていない店は listed が偽で placeId は null。載せていない店の place_id は、どの値にも入らない", async () => {
    const result = returned<DetailData>(await detail("6", USER_1));
    expect(result.items.map((i) => [i.izakayaId, i.listed, i.placeId])).toEqual([
      [8, false, null],
      [7, false, null],
      [1, true, placeIdOf(1)],
      [2, true, placeIdOf(2)],
    ]);
    expect(result.items[0]!.name).toBe(nameOf(8));
    expect(JSON.stringify(result)).not.toContain(placeIdOf(8));
  });

  it("名前の無い旅程表は name が null のまま（「名前なし」は画面が出す）", async () => {
    const result = returned<DetailData>(await detail("3", USER_1));
    expect(result.plan.name).toBeNull();
    expect(result.items).toEqual([]);
  });

  it("maps: キーがあれば { browserKey } だけ。無ければ null", async () => {
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-browser-key", MAPS_MAP_ID: "synthetic-map-id" });
    expect(returned<DetailData>(await detail("1", null)).maps).toEqual({ browserKey: "synthetic-browser-key" });
    setMapsEnv({});
    expect(returned<DetailData>(await detail("1", null)).maps).toBeNull();
  });

  it("locale 以外のクエリは読まない（user_id=1 を付けても、他人の非公開は開けない）", async () => {
    const response = thrownResponse(await runLoader(planRoute, new Request(`${ORIGIN}/plans/6?locale=ja&user_id=1&userId=1`), USER_2, { id: "6" }));
    expect(response.status).toBe(302);
  });
});
