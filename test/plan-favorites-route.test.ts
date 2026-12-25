// お気に入りから旅程表に足す経路のテスト（app/routes/plan-favorites.tsx。改善点の洗い出しの 10。差分台帳 A-011）。
// ローカルの D1（合成データ）で確かめる。action・loader を直接呼ぶ（test/izakaya-plans-route.test.ts に倣う）。
// 旅程表 1: ユーザー1（店 1・2・1）、3: ユーザー1（店なし）、4: ユーザー2。店 8 は非表示、店 7 は place_id が無い。
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import { serializeFlash } from "../app/lib/flash.server";
import { MAX_ADD_FAVORITES } from "../app/lib/plans/rules";
import * as planFavoritesRoute from "../app/routes/plan-favorites";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";

const ORIGIN = "https://example.com";
const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const USER_1: SessionUser = { id: 1, name: "合成ユーザー1" };
const SUCCESS_COOKIE = serializeFlash({ type: "notice", key: "plans_add_favorites_success" });
const FAILURE_COOKIE = serializeFlash({ type: "danger", key: "izakaya_plans_create_failure" });

const OWN_PLAN = 1;
const OWN_EMPTY_PLAN = 3;
const OTHER_PLAN = 4;
const HIDDEN_SHOP = 8;
const NO_PLACE_SHOP = 7;

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

type ItemRow = { id: number; plan_id: number; izakaya_id: number; position: number };

async function items(): Promise<ItemRow[]> {
  return (await env.DB.prepare(`SELECT id, plan_id, izakaya_id, position FROM plan_items ORDER BY id`).all<ItemRow>()).results;
}

function contextWith(user: SessionUser | null): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  return context;
}

type Outcome = { kind: "returned"; value: unknown } | { kind: "thrown"; value: unknown };
type Handler = (args: unknown) => unknown;

async function runAction(request: Request, user: SessionUser | null, id: string): Promise<Outcome> {
  try {
    return { kind: "returned", value: await (planFavoritesRoute.action as Handler)({ request, context: contextWith(user), params: { id } }) };
  } catch (thrown) {
    return { kind: "thrown", value: thrown };
  }
}

function addRequest(
  id: string | number,
  izakayaIds: (string | number)[],
  { locale = "ja", method = "POST", inline = false }: { locale?: string; method?: string; inline?: boolean } = {},
): Request {
  const params = new URLSearchParams();
  for (const shop of izakayaIds) params.append("izakaya_ids", String(shop));
  if (inline) params.append("inline", "1");
  return new Request(`${ORIGIN}/plans/${id}/favorites?locale=${locale}`, { method, body: method === "GET" ? undefined : params });
}

function thrownResponse(outcome: Outcome): Response {
  expect(outcome.kind).toBe("thrown");
  expect(outcome.value).toBeInstanceOf(Response);
  return outcome.value as Response;
}

/** 値で返った応答（data()）の状態と中身 */
function returnedData(outcome: Outcome): { status: number; body: unknown } {
  expect(outcome.kind).toBe("returned");
  const value = outcome.value as { data: unknown; init?: { status?: number } | null };
  return { status: value.init?.status ?? 200, body: value.data };
}

function expectRedirect(outcome: Outcome, location: string, cookie: string): void {
  expect(outcome.kind).toBe("returned");
  const response = outcome.value as Response;
  expect(response).toBeInstanceOf(Response);
  expect(response.status).toBe(303);
  expect(response.headers.get("Location")).toBe(location);
  expect(response.headers.getSetCookie()).toEqual([cookie]);
}

describe("loader（GET・HEAD は、いつも 404。画面の経路）", () => {
  it("loader が 404 の Response を投げ、部品は null", () => {
    let thrown: unknown;
    try {
      (planFavoritesRoute.loader as Handler)({ request: new Request(`${ORIGIN}/plans/1/favorites`), context: contextWith(USER_1), params: { id: "1" } });
    } catch (error) {
      thrown = error;
    }
    expect((thrown as Response).status).toBe(404);
    expect((planFavoritesRoute.default as () => unknown)()).toBeNull();
  });
});

describe("action: 画面を移らない送信（inline=1。JavaScript があるとき）", () => {
  it("足せたら 200 の { ok: true, planId, added }。選んだ順で旅程表の最後に入る", async () => {
    const { status, body } = returnedData(await runAction(addRequest(OWN_PLAN, [4, 1], { inline: true }), USER_1, String(OWN_PLAN)));
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, planId: OWN_PLAN, added: 2 });
    const rows = (await items()).filter((r) => r.plan_id === OWN_PLAN);
    expect(rows.slice(-2).map((r) => [r.izakaya_id, r.position])).toEqual([
      [4, 3],
      [1, 4],
    ]);
  });

  it("載せていない店が混ざっても、足せた分だけを数える", async () => {
    const { body } = returnedData(await runAction(addRequest(OWN_EMPTY_PLAN, [HIDDEN_SHOP, 4], { inline: true }), USER_1, String(OWN_EMPTY_PLAN)));
    expect(body).toEqual({ ok: true, planId: OWN_EMPTY_PLAN, added: 1 });
  });

  it("未ログイン: 401 の { ok: false, error: unauthenticated }（移さない）。行が増えない", async () => {
    const before = await items();
    const { status, body } = returnedData(await runAction(addRequest(OWN_PLAN, [4], { inline: true }), null, String(OWN_PLAN)));
    expect(status).toBe(401);
    expect(body).toEqual({ ok: false, error: "unauthenticated" });
    expect(await items()).toEqual(before);
  });

  it.each([
    ["店を選んでいない", []],
    ["番号の形が合わない", ["4", "x"]],
    ["多すぎる", Array.from({ length: MAX_ADD_FAVORITES + 1 }, (_, i) => i + 1)],
  ] as [string, (string | number)[]][])("%s: 422 の { ok: false, error: validation }。行が増えない", async (_name, ids) => {
    const before = await items();
    const { status, body } = returnedData(await runAction(addRequest(OWN_PLAN, ids, { inline: true }), USER_1, String(OWN_PLAN)));
    expect(status).toBe(422);
    expect(body).toEqual({ ok: false, error: "validation" });
    expect(await items()).toEqual(before);
  });

  it.each([
    ["他人の旅程表", String(OTHER_PLAN), [4]],
    ["無い旅程表", "9999", [4]],
    ["旅程表の番号の形が合わない", "03", [4]],
    ["足せる店が無い", String(OWN_PLAN), [HIDDEN_SHOP, NO_PLACE_SHOP, 9999]],
  ] as [string, string, number[]][])("%s: どれも 404 の { ok: false, error: not_found }（区別しない）。行が増えない", async (_name, id, ids) => {
    const before = await items();
    const { status, body } = returnedData(await runAction(addRequest(id, ids, { inline: true }), USER_1, id));
    expect(status).toBe(404);
    expect(body).toEqual({ ok: false, error: "not_found" });
    expect(await items()).toEqual(before);
  });
});

describe("action: ふつうの送信（inline なし）と方法", () => {
  it.each(["GET", "PUT", "PATCH", "DELETE"])("%s は 404 を投げる（ログインの確かめより前）", async (method) => {
    const before = await items();
    expect(thrownResponse(await runAction(addRequest(OWN_PLAN, [4], { method }), null, String(OWN_PLAN))).status).toBe(404);
    expect(thrownResponse(await runAction(addRequest(OWN_PLAN, [4], { method }), USER_1, String(OWN_PLAN))).status).toBe(404);
    expect(await items()).toEqual(before);
  });

  it.each(["ja", "en"])("未ログイン: 302 で /login?locale=%s&return_to=<旅程表の詳細> へ。行が増えない", async (locale) => {
    const before = await items();
    const response = thrownResponse(await runAction(addRequest(OWN_PLAN, [4], { locale }), null, String(OWN_PLAN)));
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(`/login?locale=${locale}&return_to=${encodeURIComponent(`/plans/${OWN_PLAN}?locale=${locale}`)}`);
    expect(await items()).toEqual(before);
  });

  it("足せたら 303 で /plans/<番号>?locale=<言語> と知らせ（notice・plans_add_favorites_success）", async () => {
    expectRedirect(await runAction(addRequest(OWN_PLAN, [4], { locale: "en" }), USER_1, String(OWN_PLAN)), `/plans/${OWN_PLAN}?locale=en`, SUCCESS_COOKIE);
  });

  it("足せない（選んでいない・他人の旅程表）: 303 で旅程表の詳細か一覧へ、知らせ（danger・izakaya_plans_create_failure）", async () => {
    expectRedirect(await runAction(addRequest(OWN_PLAN, []), USER_1, String(OWN_PLAN)), `/plans/${OWN_PLAN}?locale=ja`, FAILURE_COOKIE);
    expectRedirect(await runAction(addRequest(OTHER_PLAN, [4]), USER_1, String(OTHER_PLAN)), `/plans/${OTHER_PLAN}?locale=ja`, FAILURE_COOKIE);
    expectRedirect(await runAction(addRequest("03", [4]), USER_1, "03"), "/plans?locale=ja", FAILURE_COOKIE);
  });
});
