// 店を外す経路のテスト（app/routes/izakaya-plan.tsx。specs/005-plans の contracts/http.md の R18・「店を外す」、research.md R-01・S-03・S-05、tasks.md T034）。
// ローカルの D1（合成データ）で確かめる。action・loader を直接呼ぶ。ログイン中かどうかは、root の middleware が入れる userContext で決まる（test/izakaya-plans-route.test.ts に倣う）。
// 旅程表 1: ユーザー1（行 1〜3）、4: ユーザー2（行 5・6）、7: ユーザー1（行 13〜19）。
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import { serializeFlash } from "../app/lib/flash.server";
import * as izakayaPlanRoute from "../app/routes/izakaya-plan";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";

const ORIGIN = "https://example.com";
const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const USER_1: SessionUser = { id: 1, name: "合成ユーザー1" };
const USER_2: SessionUser = { id: 2, name: "合成ユーザー2" };
const DESTROY_COOKIE = serializeFlash({ type: "notice", key: "izakaya_plans_destroy_success" });

const OWN_ITEM = 15;
const OWN_PLAN = 7;
const OTHER_ITEM = 5;

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

type ItemRow = { id: number; plan_id: number; izakaya_id: number; position: number; created_at: string; updated_at: string };

async function items(): Promise<ItemRow[]> {
  return (await env.DB.prepare(`SELECT id, plan_id, izakaya_id, position, created_at, updated_at FROM plan_items ORDER BY id`).all<ItemRow>()).results;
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
    return { kind: "returned", value: await (izakayaPlanRoute.action as Handler)({ request, context: contextWith(user), params: { id } }) };
  } catch (thrown) {
    return { kind: "thrown", value: thrown };
  }
}

function removeRequest(id: string | number, { locale = "ja", method = "DELETE", body }: { locale?: string; method?: string; body?: URLSearchParams } = {}): Request {
  return new Request(`${ORIGIN}/izakaya_plans/${id}?locale=${locale}`, { method, body: method === "GET" ? undefined : (body ?? new URLSearchParams()) });
}

function thrownResponse(outcome: Outcome): Response {
  expect(outcome.kind).toBe("thrown");
  expect(outcome.value).toBeInstanceOf(Response);
  return outcome.value as Response;
}

function expectNotFound(outcome: Outcome): void {
  expect(thrownResponse(outcome).status).toBe(404);
}

describe("loader（GET・HEAD は、いつも 404 を投げる。画面の経路）", () => {
  it("loader が 404 の Response を投げる（未ログインでもログイン中でも）", () => {
    for (const method of ["GET", "HEAD"]) {
      let thrown: unknown;
      try {
        (izakayaPlanRoute.loader as Handler)({ request: new Request(`${ORIGIN}/izakaya_plans/1`, { method }), context: contextWith(USER_1), params: { id: "1" } });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(Response);
      expect((thrown as Response).status).toBe(404);
    }
  });

  it("部品は null を返す（描かれない）", () => {
    expect((izakayaPlanRoute.default as () => unknown)()).toBeNull();
  });
});

describe("action（R18。店を外す）", () => {
  it.each(["POST", "PUT", "PATCH", "GET"])("%s は 404 を投げる（未ログインでもログイン中でも。ログインの確かめより前）。行は消えない", async (method) => {
    const before = await items();
    expectNotFound(await runAction(removeRequest(OWN_ITEM, { method }), null, String(OWN_ITEM)));
    expectNotFound(await runAction(removeRequest(OWN_ITEM, { method }), USER_1, String(OWN_ITEM)));
    expect(await items()).toEqual(before);
  });

  it.each(["ja", "en"])("未ログイン: 302 で /login?locale=%s&return_to=/plans?locale=%s へ。行は消えない", async (locale) => {
    const before = await items();
    const response = thrownResponse(await runAction(removeRequest(OWN_ITEM, { locale }), null, String(OWN_ITEM)));
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(`/login?locale=${locale}&return_to=${encodeURIComponent(`/plans?locale=${locale}`)}`);
    expect(await items()).toEqual(before);
  });

  it("外せたら 303 で /plans/<旅程表の番号>?locale=<言語> へ。Cookie の知らせ（notice・izakaya_plans_destroy_success）。残りの位置は変わらない", async () => {
    const before = await items();
    const outcome = await runAction(removeRequest(OWN_ITEM), USER_1, String(OWN_ITEM));
    expect(outcome.kind).toBe("returned");
    const response = outcome.value as Response;
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe(`/plans/${OWN_PLAN}?locale=ja`);
    expect(response.headers.getSetCookie()).toEqual([DESTROY_COOKIE]);
    expect(await items()).toEqual(before.filter((r) => r.id !== OWN_ITEM));
  });

  it("言語を保つ（locale=en なら /plans/<番号>?locale=en）", async () => {
    const response = (await runAction(removeRequest(OWN_ITEM, { locale: "en" }), USER_1, String(OWN_ITEM))).value as Response;
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe(`/plans/${OWN_PLAN}?locale=en`);
  });

  it("他人の旅程表の行・無い行は 404 を投げ、何も消えない（存在を明かさない）", async () => {
    const before = await items();
    expectNotFound(await runAction(removeRequest(OTHER_ITEM), USER_1, String(OTHER_ITEM)));
    expectNotFound(await runAction(removeRequest(OWN_ITEM), USER_2, String(OWN_ITEM)));
    expectNotFound(await runAction(removeRequest(9999), USER_1, "9999"));
    expect(await items()).toEqual(before);
  });

  it.each(["abc", "0", "01", "-1", "1x", "1234567890", " 1", "1.5"])("番号の形が合わない（%j）は 404 を投げ、何も消えない", async (id) => {
    const before = await items();
    expectNotFound(await runAction(removeRequest(id), USER_1, id));
    expect(await items()).toEqual(before);
  });

  it("本文は読まない（user_id・id・React Router のフォームが付ける値を書いても、ログイン中のユーザーの行だけが消える）", async () => {
    const before = await items();
    const body = new URLSearchParams({ user_id: "2", id: String(OTHER_ITEM), "izakaya_plan[user_id]": "2" });
    expectNotFound(await runAction(removeRequest(OTHER_ITEM, { body }), USER_1, String(OTHER_ITEM)));
    expect(await items()).toEqual(before);
    // 自分の行は、本文に別の行の番号が入っていても、:id の行だけが消える
    const outcome = await runAction(removeRequest(OWN_ITEM, { body }), USER_1, String(OWN_ITEM));
    expect((outcome.value as Response).status).toBe(303);
    expect(await items()).toEqual(before.filter((r) => r.id !== OWN_ITEM));
  });

  it("クエリの値（id・plan_id）は読まない", async () => {
    const before = await items();
    const request = new Request(`${ORIGIN}/izakaya_plans/${OTHER_ITEM}?locale=ja&id=${OWN_ITEM}&plan_id=${OWN_PLAN}`, { method: "DELETE" });
    expectNotFound(await runAction(request, USER_1, String(OTHER_ITEM)));
    expect(await items()).toEqual(before);
  });
});

// 画面を移らない送信（specs/014-in-page-actions の research.md R-02）
describe("action の inline=1（店を外す）", () => {
  const inlineBody = () => new URLSearchParams([["inline", "1"]]);
  function dataResult(outcome: Outcome): { data: unknown; status: number; setCookie: string | null } {
    expect(outcome.kind).toBe("returned");
    const value = outcome.value as { type?: string; data: unknown; init: ResponseInit | null };
    expect(value.type).toBe("DataWithResponseInit");
    const init = value.init ?? {};
    return { data: value.data, status: init.status ?? 200, setCookie: new Headers(init.headers).get("Set-Cookie") };
  }

  it("外せたら 200 の { ok: true }。Cookie の知らせは付けない。ほかの行は残る", async () => {
    const before = await items();
    const { data, status, setCookie } = dataResult(await runAction(removeRequest(OWN_ITEM, { body: inlineBody() }), USER_1, String(OWN_ITEM)));
    expect(status).toBe(200);
    expect(data).toEqual({ ok: true });
    expect(setCookie).toBeNull();
    expect(await items()).toEqual(before.filter((row) => row.id !== OWN_ITEM));
  });

  it("未ログイン: 401 の { ok: false, error: unauthenticated }（/login へ移さない）。行は消えない", async () => {
    const before = await items();
    const { data, status } = dataResult(await runAction(removeRequest(OWN_ITEM, { body: inlineBody() }), null, String(OWN_ITEM)));
    expect(status).toBe(401);
    expect(data).toEqual({ ok: false, error: "unauthenticated" });
    expect(await items()).toEqual(before);
  });

  it.each([
    ["他人の旅程表の行", String(OTHER_ITEM)],
    ["無い行", "999999"],
    ["形が合わない番号", "abc"],
  ])("%s: 404 の { ok: false, error: not_found } を返す（投げない）。行は消えない", async (_name, id) => {
    const before = await items();
    const { data, status, setCookie } = dataResult(await runAction(removeRequest(id, { body: inlineBody() }), USER_1, id));
    expect(status).toBe(404);
    expect(data).toEqual({ ok: false, error: "not_found" });
    expect(setCookie).toBeNull();
    expect(await items()).toEqual(before);
  });

  it("受けない方法は inline=1 でも 404 を投げる（ログインの確かめより前）", async () => {
    expectNotFound(await runAction(removeRequest(OWN_ITEM, { method: "POST", body: inlineBody() }), null, String(OWN_ITEM)));
  });

  it("inline が無いときは今までどおり 303 と Cookie の知らせ", async () => {
    const outcome = await runAction(removeRequest(OWN_ITEM), USER_1, String(OWN_ITEM));
    expect(outcome.kind).toBe("returned");
    expect((outcome.value as Response).headers.getSetCookie()).toEqual([DESTROY_COOKIE]);
  });
});
