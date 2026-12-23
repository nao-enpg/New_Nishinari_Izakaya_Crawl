// 並べ替えの経路のテスト（app/routes/izakaya-plan-reorder.tsx。specs/005-plans の contracts/http.md の「並べ替え」、research.md R-05・R-06、tasks.md T035）。
// ローカルの D1（合成データ）で確かめる。action・clientAction・loader を直接呼ぶ（test/izakaya-plans-route.test.ts に倣う）。
// 旅程表 7: ユーザー1（行 13〜19。位置 0〜6）、4: ユーザー2（行 5・6）。旅程表 7 の名前は「合成の旅程表（店が多い）」（ログに出ないことを確かめる）。
// D1 の失敗は、plan_items に一時的なトリガー（BEFORE UPDATE … RAISE(ABORT)）を置いて起こす（経路は cloudflare:workers の env.DB を使うので、偽の DB は渡せない）
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import * as reorderRoute from "../app/routes/izakaya-plan-reorder";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";

const ORIGIN = "https://example.com";
const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const USER_1: SessionUser = { id: 1, name: "合成ユーザー1" };
const USER_2: SessionUser = { id: 2, name: "合成ユーザー2" };

const MANY_ITEM_IDS = [13, 14, 15, 16, 17, 18, 19];
const REVERSED = [19, 18, 17, 16, 15, 14, 13];
const OTHER_ITEM = 5;

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

afterEach(async () => {
  await env.DB.prepare(`DROP TRIGGER IF EXISTS plan_items_reorder_route_test`).run();
  vi.restoreAllMocks();
});

type ItemRow = { id: number; plan_id: number; izakaya_id: number; position: number; updated_at: string };

async function items(): Promise<ItemRow[]> {
  return (await env.DB.prepare(`SELECT id, plan_id, izakaya_id, position, updated_at FROM plan_items ORDER BY id`).all<ItemRow>()).results;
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
    return { kind: "returned", value: await (reorderRoute.action as Handler)({ request, context: contextWith(user), params: { id } }) };
  } catch (thrown) {
    return { kind: "thrown", value: thrown };
  }
}

function jsonRequest(id: string | number, body: unknown, { method = "PATCH", locale = "ja", contentType = "application/json" } = {}): Request {
  return new Request(`${ORIGIN}/izakaya_plans/${id}/reorder?locale=${locale}`, {
    method,
    headers: { "Content-Type": contentType },
    body: method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** `data()` の戻り値（DataWithResponseInit）から、本体と状態を取り出す。投げずに返したことも確かめる */
function dataResult(outcome: Outcome): { data: unknown; status: number } {
  expect(outcome.kind).toBe("returned");
  const value = outcome.value as { type?: string; data: unknown; init: ResponseInit | null };
  expect(value.type).toBe("DataWithResponseInit");
  return { data: value.data, status: value.init?.status ?? 200 };
}

function thrownResponse(outcome: Outcome): Response {
  expect(outcome.kind).toBe("thrown");
  expect(outcome.value).toBeInstanceOf(Response);
  return outcome.value as Response;
}

describe("loader（GET・HEAD は、いつも 404 を投げる。画面の経路）", () => {
  it("loader が 404 の Response を投げる", () => {
    let thrown: unknown;
    try {
      (reorderRoute.loader as Handler)({ request: new Request(`${ORIGIN}/izakaya_plans/13/reorder`), context: contextWith(USER_1), params: { id: "13" } });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(404);
  });

  it("部品は null を返す（描かれない）", () => {
    expect((reorderRoute.default as () => unknown)()).toBeNull();
  });
});

describe("action（R19。並べ替え）", () => {
  it.each(["POST", "PUT", "DELETE", "GET"])("%s は 404 を投げる（未ログインでもログイン中でも。ログインの確かめより前）。位置は変わらない", async (method) => {
    const before = await items();
    expect(thrownResponse(await runAction(jsonRequest(13, { order: REVERSED }, { method }), null, "13")).status).toBe(404);
    expect(thrownResponse(await runAction(jsonRequest(13, { order: REVERSED }, { method }), USER_1, "13")).status).toBe(404);
    expect(await items()).toEqual(before);
  });

  it("未ログイン: 401 の { ok: false, error: \"unauthenticated\" }（転送しない。投げずに返す）。位置は変わらない", async () => {
    const before = await items();
    expect(dataResult(await runAction(jsonRequest(19, { order: REVERSED }), null, "19"))).toEqual({
      data: { ok: false, error: "unauthenticated" },
      status: 401,
    });
    expect(await items()).toEqual(before);
  });

  it("書き換えたら 200 の { ok: true }。位置が 0 からの連番になる", async () => {
    expect(dataResult(await runAction(jsonRequest(19, { order: REVERSED }), USER_1, "19"))).toEqual({ data: { ok: true }, status: 200 });
    const after = (await items()).filter((r) => r.plan_id === 7).sort((a, b) => a.position - b.position);
    expect(after.map((r) => [r.id, r.position])).toEqual(REVERSED.map((id, i) => [id, i]));
  });

  it("order の番号は、数字だけの文字列でもよい", async () => {
    expect(dataResult(await runAction(jsonRequest(19, { order: REVERSED.map(String) }), USER_1, "19"))).toEqual({ data: { ok: true }, status: 200 });
  });

  it.each([
    ["JSON でない本文", "これは JSON ではない", "application/json"],
    ["Content-Type が JSON でない", JSON.stringify({ order: REVERSED }), "text/plain"],
    ["Content-Type が無い", JSON.stringify({ order: REVERSED }), ""],
    ["大きすぎる（65,536 バイト超）", JSON.stringify({ order: REVERSED, padding: "x".repeat(70_000) }), "application/json"],
    ["order が無い", JSON.stringify({}), "application/json"],
    ["order が配列でない", JSON.stringify({ order: "13,14" }), "application/json"],
    ["order が空", JSON.stringify({ order: [] }), "application/json"],
    ["番号の形が合わない（0）", JSON.stringify({ order: [0, 19] }), "application/json"],
    ["番号の形が合わない（小数）", JSON.stringify({ order: [19, 1.5] }), "application/json"],
    ["番号の形が合わない（先頭の 0）", JSON.stringify({ order: ["019", 18] }), "application/json"],
    ["重なり", JSON.stringify({ order: [19, 19, 18] }), "application/json"],
    [":id を含まない", JSON.stringify({ order: [13, 14] }), "application/json"],
    ["配列が値", JSON.stringify([19, 18]), "application/json"],
  ])("本文が合わない（%s）は 400 の { ok: false, error: \"invalid\" }。位置は変わらない", async (_name, body, contentType) => {
    const before = await items();
    const request = new Request(`${ORIGIN}/izakaya_plans/19/reorder?locale=ja`, {
      method: "PATCH",
      headers: contentType === "" ? {} : { "Content-Type": contentType },
      body,
    });
    expect(dataResult(await runAction(request, USER_1, "19"))).toEqual({ data: { ok: false, error: "invalid" }, status: 400 });
    expect(await items()).toEqual(before);
  });

  it("本文が JSON でなく、order が JSON の外にある（クエリの order）ときも、読まない", async () => {
    const before = await items();
    const request = new Request(`${ORIGIN}/izakaya_plans/19/reorder?locale=ja&order=19,18`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(dataResult(await runAction(request, USER_1, "19")).status).toBe(400);
    expect(await items()).toEqual(before);
  });

  it.each(["abc", "0", "01", "-1", "1234567890"])(":id の形が合わない（%j）は 404 の { ok: false, error: \"not_found\" }。位置は変わらない", async (id) => {
    const before = await items();
    expect(dataResult(await runAction(jsonRequest(id, { order: REVERSED }), USER_1, id))).toEqual({
      data: { ok: false, error: "not_found" },
      status: 404,
    });
    expect(await items()).toEqual(before);
  });

  it(":id が他人の旅程表の行・無い行は 404 の not_found。位置は変わらない（組が合っていても）", async () => {
    const before = await items();
    expect(dataResult(await runAction(jsonRequest(OTHER_ITEM, { order: [5, 6] }), USER_1, String(OTHER_ITEM)))).toEqual({
      data: { ok: false, error: "not_found" },
      status: 404,
    });
    // ユーザー2が、ユーザー1の行を動かす
    expect(dataResult(await runAction(jsonRequest(19, { order: REVERSED }), USER_2, "19")).status).toBe(404);
    // 無い行
    expect(dataResult(await runAction(jsonRequest(9999, { order: [9999] }), USER_1, "9999")).status).toBe(404);
    expect(await items()).toEqual(before);
  });

  it("組が合わない（1件足りない・ほかの旅程表の行を含む）は 409 の { ok: false, error: \"conflict\" }。位置は変わらない", async () => {
    const before = await items();
    expect(dataResult(await runAction(jsonRequest(19, { order: REVERSED.slice(0, 6) }), USER_1, "19"))).toEqual({
      data: { ok: false, error: "conflict" },
      status: 409,
    });
    expect(dataResult(await runAction(jsonRequest(19, { order: [...REVERSED, 5] }), USER_1, "19")).status).toBe(409);
    expect(await items()).toEqual(before);
  });

  it("クエリ・本文のほかの項目（user_id・position・plan_id）は読まない（持ち主はログイン中のユーザー）", async () => {
    const before = await items();
    // ユーザー2が、user_id: 1 を本文に書いても、ユーザー1の行は動かせない
    const request = jsonRequest(19, { order: REVERSED, user_id: 1, plan_id: 7, position: 99 });
    expect(dataResult(await runAction(request, USER_2, "19")).status).toBe(404);
    expect(await items()).toEqual(before);
  });
});

describe("D1 の失敗（500）", () => {
  it("D1 が例外を投げたら、投げずに 500 の { ok: false, error: \"server\" } を返す。位置は変わらない。ログは type: error の1行で、旅程表名・番号の並び・D1 のエラーの文を含まない", async () => {
    const before = await items();
    await env.DB.prepare(
      `CREATE TRIGGER plan_items_reorder_route_test BEFORE UPDATE ON plan_items WHEN NEW.id = 17 BEGIN SELECT RAISE(ABORT, 'plan_items_reorder_route_test_message'); END`,
    ).run();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    const outcome = await runAction(jsonRequest(19, { order: REVERSED }, { locale: "en" }), USER_1, "19");
    expect(dataResult(outcome)).toEqual({ data: { ok: false, error: "server" }, status: 500 });
    expect(await items()).toEqual(before);

    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0]![0]);
    const log = JSON.parse(line) as Record<string, unknown>;
    expect(log).toEqual({ type: "error", path: "/izakaya_plans/19/reorder", status: 500, name: expect.any(String) });
    expect(Object.keys(log).sort()).toEqual(["name", "path", "status", "type"]);
    // 旅程表名・番号の並び・D1 のエラーの文・クエリ（言語を含む）を含まない
    for (const forbidden of ["合成の旅程表", "19,18", "[19", "plan_items_reorder_route_test", "abort", "ABORT", "locale", "?"]) {
      expect(line.includes(forbidden), forbidden).toBe(false);
    }
  });
});

describe("clientAction（通信の失敗とサーバーの失敗を、画面に返す形に直す）", () => {
  const request = jsonRequest(19, { order: REVERSED });
  const run = (serverAction: () => Promise<unknown>) =>
    (reorderRoute.clientAction as Handler)({ request, params: { id: "19" }, context: undefined, serverAction }) as Promise<unknown>;

  it("serverAction() の値をそのまま返す", async () => {
    const value = { ok: true };
    expect(await run(async () => value)).toBe(value);
    const failure = { ok: false, error: "conflict" };
    expect(await run(async () => failure)).toBe(failure);
  });

  it("serverAction() が状態 500 以上の React Router のエラーの応答を投げたら、{ ok: false, error: \"server\" }（投げない）", async () => {
    // React Router のエラーの応答（single fetch が投げる ErrorResponseImpl と同じ形。isRouteErrorResponse が真になる: internal・status・statusText・data）
    for (const status of [500, 502, 503]) {
      const thrown = { status, statusText: "Error", internal: false, data: "x" };
      expect(await run(async () => Promise.reject(thrown))).toEqual({ ok: false, error: "server" });
    }
  });

  // F7（specs/007-error-notices の research.md R-03、tasks.md T036）: 共通の runServerAction に替えた。
  // 通信の失敗（TypeError）は network、中身を消した Error（本番の捕まえない例外）は server、400〜499 のエラーの応答（404 など）とリダイレクトは投げ直す
  it("TypeError は { ok: false, error: \"network\" }、ほかの Error は { ok: false, error: \"server\" }（投げない）", async () => {
    expect(await run(async () => Promise.reject(new TypeError("Failed to fetch")))).toEqual({ ok: false, error: "network" });
    expect(await run(async () => Promise.reject(new Error("Unexpected Server Error")))).toEqual({ ok: false, error: "server" });
  });

  it("状態 500 未満のエラーの応答（404）とリダイレクトは、同じ値を投げ直す（React Router に任せる）", async () => {
    const notFound = { status: 404, statusText: "Not Found", internal: false, data: "x" };
    await expect(run(async () => Promise.reject(notFound))).rejects.toBe(notFound);
    const redirect = new Response(null, { status: 302, headers: { Location: "/login?locale=ja" } });
    await expect(run(async () => Promise.reject(redirect))).rejects.toBe(redirect);
  });
});
