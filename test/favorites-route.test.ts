// お気に入りの経路のテスト（app/routes/favorites.tsx・app/routes/favorite.tsx。specs/004-izakaya の contracts/http.md の「経路」「登録」「解除」、
// research.md R-09、tasks.md T040）。ローカルの D1（合成データ）で確かめる。
// action・loader を直接呼ぶ。ログイン中かどうかは、root の middleware が入れる userContext で決まる（test/db/profile-update.test.ts に倣う）。
// 合成のユーザー2・3 は、お気に入りが 0 件（合成のユーザー1は 6 件）。
import { env } from "cloudflare:workers";
import { RouterContextProvider, type ShouldRevalidateFunctionArgs } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import { toDbDateTime } from "../app/lib/db-datetime";
import { serializeFlash } from "../app/lib/flash.server";
import { shouldRevalidate as rootShouldRevalidate } from "../app/root";
import * as favoriteRoute from "../app/routes/favorite";
import * as favoritesRoute from "../app/routes/favorites";
import { shouldRevalidate as listShouldRevalidate } from "../app/routes/izakayas";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";

const ORIGIN = "https://example.com";
const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const USER_2: SessionUser = { id: 2, name: "合成ユーザー2" };
const USER_3: SessionUser = { id: 3, name: "合成ユーザー3" };
// F7 の S-03 の A（失敗は赤）で、種類を alert から danger にした（specs/007-error-notices の contracts/http.md の 4、tasks.md T041）
const NOT_FOUND_COOKIE = serializeFlash({ type: "danger", key: "favorites_not_found" });

/** 載せている店・非表示の店・place_id の無い店・無い店（合成データ） */
const LISTED_SHOP = 2;
const HIDDEN_SHOP = 8;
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

function contextWith(user: SessionUser | null): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  return context;
}

type Outcome = { kind: "returned"; value: unknown } | { kind: "thrown"; value: unknown };
type Handler = (args: unknown) => unknown;

async function runAction(
  route: { action: unknown },
  request: Request,
  user: SessionUser | null,
  params: Record<string, string> = {},
): Promise<Outcome> {
  try {
    const value = await (route.action as Handler)({ request, context: contextWith(user), params });
    return { kind: "returned", value };
  } catch (thrown) {
    return { kind: "thrown", value: thrown };
  }
}

/** 登録の要求（POST /favorites?izakaya_id=…） */
function addRequest(izakayaId: string | number | null, { body = {}, query = "", method = "POST" } = {}): Request {
  const params = new URLSearchParams(query);
  if (izakayaId !== null) params.set("izakaya_id", String(izakayaId));
  if (!params.has("locale")) params.set("locale", "ja");
  return new Request(`${ORIGIN}/favorites?${params}`, { method, body: method === "GET" ? undefined : new URLSearchParams(body) });
}

/** 解除の要求（DELETE か POST /favorites/:id） */
function removeRequest(favoriteId: string | number, { body = {}, query = "?locale=ja", method = "DELETE" } = {}): Request {
  return new Request(`${ORIGIN}/favorites/${favoriteId}${query}`, { method, body: new URLSearchParams(body) });
}

function addAction(request: Request, user: SessionUser | null): Promise<Outcome> {
  return runAction(favoritesRoute, request, user);
}

function removeAction(id: string, request: Request, user: SessionUser | null): Promise<Outcome> {
  return runAction(favoriteRoute, request, user, { id });
}

function thrownResponse(outcome: Outcome): Response {
  expect(outcome.kind).toBe("thrown");
  expect(outcome.value).toBeInstanceOf(Response);
  return outcome.value as Response;
}

/** 返された（または投げられた）応答 */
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

function expectLoginRedirect(outcome: Outcome, location: string): void {
  const response = thrownResponse(outcome);
  expect(response.status).toBe(302);
  expect(response.headers.get("Location")).toBe(location);
}

describe("loader（GET・HEAD は、いつも 404 を投げる。画面の経路）", () => {
  it.each([
    ["favorites", favoritesRoute],
    ["favorite（:id）", favoriteRoute],
  ])("%s: loader が 404 の Response を投げる", (_name, route) => {
    let thrown: unknown;
    try {
      (route.loader as Handler)({ request: new Request(`${ORIGIN}/favorites`), context: contextWith(null), params: { id: "1" } });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(404);
  });

  it.each([
    ["favorites", favoritesRoute],
    ["favorite（:id）", favoriteRoute],
  ])("%s: 部品は null を返す（描かれない）", (_name, route) => {
    expect((route.default as () => unknown)()).toBeNull();
  });
});

describe("未ログイン（何も変えない）", () => {
  // F7（specs/007-error-notices の contracts/http.md の 1・2、research.md R-04・R-05、tasks.md T029）:
  // inline でない要求は、今どおり 302 で /login へ移し、理由の Cookie（alert:session_expired）を付ける。
  // inline=1（JavaScript があるとき）は、画面を移らずに 401 の { favoriteId: null, error: "unauthenticated" } を返す（投げずに data() で返す）。
  // 確かめの順は「方法 → 本文 → ログイン → 番号 → 書く」。番号の形が合わなくても、未ログインなら 401（店があるかを明かさない）
  const SESSION_EXPIRED_COOKIE = serializeFlash({ type: "alert", key: "session_expired" });

  function expectExplainedLoginRedirect(outcome: Outcome, location: string): void {
    expectLoginRedirect(outcome, location);
    expect(thrownResponse(outcome).headers.getSetCookie()).toEqual([SESSION_EXPIRED_COOKIE]);
  }

  function expectUnauthenticated(outcome: Outcome): void {
    const { data, init } = dataResult(outcome);
    expect(init.status).toBe(401);
    expect(data).toEqual({ favoriteId: null, error: "unauthenticated" });
    expect(new Headers(init.headers).get("Set-Cookie")).toBeNull();
  }

  it("登録（inline なし）: 302 で /login?locale=…&return_to=/izakayas?locale=… へ。理由の Cookie を付ける。行は変わらない", async () => {
    const before = await favorites();
    expectExplainedLoginRedirect(
      await addAction(addRequest(LISTED_SHOP, { query: "locale=en" }), null),
      `/login?locale=en&return_to=${encodeURIComponent("/izakayas?locale=en")}`,
    );
    expect(await favorites()).toEqual(before);
  });

  it("解除（inline なし。DELETE・POST とも）: 302 で /login へ。理由の Cookie を付ける。行は変わらない", async () => {
    const before = await favorites();
    expectExplainedLoginRedirect(
      await removeAction("1", removeRequest(1, { query: "?locale=ja" }), null),
      `/login?locale=ja&return_to=${encodeURIComponent("/izakayas?locale=ja")}`,
    );
    expectExplainedLoginRedirect(
      await removeAction("1", removeRequest(1, { query: "?locale=en", method: "POST" }), null),
      `/login?locale=en&return_to=${encodeURIComponent("/izakayas?locale=en")}`,
    );
    expect(await favorites()).toEqual(before);
  });

  it("locale が無ければ日本語", async () => {
    const request = new Request(`${ORIGIN}/favorites?izakaya_id=${LISTED_SHOP}`, { method: "POST" });
    expectExplainedLoginRedirect(await addAction(request, null), `/login?locale=ja&return_to=${encodeURIComponent("/izakayas?locale=ja")}`);
  });

  it("inline なしで番号の形が合わないときも、ログインの確かめが先（302）", async () => {
    expectExplainedLoginRedirect(await addAction(addRequest("abc"), null), `/login?locale=ja&return_to=${encodeURIComponent("/izakayas?locale=ja")}`);
    expectExplainedLoginRedirect(await removeAction("0", removeRequest("0"), null), `/login?locale=ja&return_to=${encodeURIComponent("/izakayas?locale=ja")}`);
  });

  it("登録（inline=1）: 401 の { favoriteId: null, error: \"unauthenticated\" }。行は変わらない", async () => {
    const before = await favorites();
    expectUnauthenticated(await addAction(addRequest(LISTED_SHOP, { body: { inline: "1" }, query: "locale=en" }), null));
    expect(await favorites()).toEqual(before);
  });

  it("解除（inline=1。DELETE・POST とも）: 401。行は変わらない", async () => {
    const before = await favorites();
    expectUnauthenticated(await removeAction("1", removeRequest(1, { body: { inline: "1" } }), null));
    expectUnauthenticated(await removeAction("1", removeRequest(1, { body: { inline: "1" }, method: "POST" }), null));
    expect(await favorites()).toEqual(before);
  });

  it.each([
    ["無い店", String(MISSING_SHOP)],
    ["載せていない店", String(HIDDEN_SHOP)],
    ["番号の形が合わない", "abc"],
    ["番号が無い", null],
  ])("登録（inline=1）で %s も 401（番号の確かめより前。店があるかを明かさない）", async (_name, value) => {
    const before = await favorites();
    expectUnauthenticated(await addAction(addRequest(value, { body: { inline: "1" } }), null));
    expect(await favorites()).toEqual(before);
  });

  it.each(["0", "01", "abc", "1234567890", "987654"])("解除（inline=1）で :id が %j も 401", async (id) => {
    const before = await favorites();
    expectUnauthenticated(await removeAction(id, removeRequest(id, { body: { inline: "1" } }), null));
    expect(await favorites()).toEqual(before);
  });

  it("本文が上限（1,024 バイト）を超える未ログインは、inline なしとして 302（理由の Cookie 付き）", async () => {
    const body = { inline: "1", pad: "x".repeat(1100) };
    expectExplainedLoginRedirect(await addAction(addRequest(LISTED_SHOP, { body }), null), `/login?locale=ja&return_to=${encodeURIComponent("/izakayas?locale=ja")}`);
    expectExplainedLoginRedirect(
      await removeAction("1", removeRequest(1, { body }), null),
      `/login?locale=ja&return_to=${encodeURIComponent("/izakayas?locale=ja")}`,
    );
  });

  it("申告された長さが上限を超える未ログインも、本文を読まずに 302", async () => {
    const request = new Request(`${ORIGIN}/favorites?izakaya_id=${LISTED_SHOP}&locale=ja`, {
      method: "POST",
      headers: { "Content-Length": "5000", "Content-Type": "application/x-www-form-urlencoded" },
      body: "inline=1",
    });
    expectExplainedLoginRedirect(await addAction(request, null), `/login?locale=ja&return_to=${encodeURIComponent("/izakayas?locale=ja")}`);
    expect(request.bodyUsed).toBe(false);
  });

  it("受けない方法は、本文に inline=1 があっても、未ログインで 404（方法の確かめが最初）", async () => {
    expectNotFound(await addAction(addRequest(LISTED_SHOP, { method: "PUT", body: { inline: "1" } }), null));
    expectNotFound(await removeAction("1", removeRequest(1, { method: "PATCH", body: { inline: "1" } }), null));
  });
});

describe("受けない方法（方法の確かめは、ログインの確かめより先。未ログインでも 404）", () => {
  it.each(["DELETE", "PUT", "PATCH"])("/favorites の %s は 404（未ログイン・ログイン中とも）", async (method) => {
    const before = await favorites();
    expectNotFound(await addAction(addRequest(LISTED_SHOP, { method }), null));
    expectNotFound(await addAction(addRequest(LISTED_SHOP, { method }), USER_2));
    expect(await favorites()).toEqual(before);
  });

  it.each(["PUT", "PATCH"])("/favorites/:id の %s は 404（未ログイン・ログイン中とも）", async (method) => {
    const before = await favorites();
    expectNotFound(await removeAction("1", removeRequest(1, { method }), null));
    expectNotFound(await removeAction("1", removeRequest(1, { method }), USER_2));
    expect(await favorites()).toEqual(before);
  });

  it("方法は大文字小文字を問わない（小文字の delete は DELETE として受ける）", async () => {
    const id = (await env.DB.prepare(`SELECT id FROM favorites WHERE user_id = 1 AND izakaya_id = 1`).first<{ id: number }>())!.id;
    const outcome = await removeAction(String(id), removeRequest(id, { method: "delete", body: { inline: "1" } }), { id: 1, name: "合成ユーザー1" });
    expect(dataResult(outcome).init.status ?? 200).toBe(200);
  });
});

describe("番号の形（誤った形は 404。ログイン中）", () => {
  it.each([
    ["izakaya_id が無い", null],
    ["izakaya_id が空", ""],
    ["先頭が 0", "01"],
    ["0", "0"],
    ["負の数", "-1"],
    ["文字を含む", "1-x"],
    ["10 桁", "1234567890"],
    ["小数", "1.5"],
  ])("登録: %s は 404 で、行は変わらない", async (_name, value) => {
    const before = await favorites();
    expectNotFound(await addAction(addRequest(value), USER_2));
    expect(await favorites()).toEqual(before);
  });

  it.each(["0", "01", "-1", "1-x", "abc", "1234567890"])("解除: :id が %j のときは 404 で、行は変わらない", async (id) => {
    const before = await favorites();
    expectNotFound(await removeAction(id, removeRequest(id), USER_2));
    expectNotFound(await removeAction(id, removeRequest(id, { method: "POST" }), USER_2));
    expect(await favorites()).toEqual(before);
  });

  it("izakaya_id は、本文ではなくクエリから読む（本文の izakaya_id だけでは 404）", async () => {
    const before = await favorites();
    expectNotFound(await addAction(addRequest(null, { body: { izakaya_id: String(LISTED_SHOP) } }), USER_2));
    expect(await favorites()).toEqual(before);
  });
});

describe("JavaScript があるとき（本文に inline=1）", () => {
  it("登録: 200 { favoriteId }。行ができ、持ち主はログイン中のユーザー", async () => {
    const before = await favorites();
    const { data, init } = dataResult(await addAction(addRequest(LISTED_SHOP, { body: { inline: "1" } }), USER_2));

    expect(init.status ?? 200).toBe(200);
    const after = await favorites();
    expect(after).toHaveLength(before.length + 1);
    const row = after.find((r) => r.user_id === 2 && r.izakaya_id === LISTED_SHOP)!;
    expect(data).toEqual({ favoriteId: row.id });
    expect(row.created_at).toBe(toDbDateTime(new Date(row.created_at)));
  });

  it("登録を重ねても、同じ番号で 200 のまま（行は増えない）", async () => {
    const first = dataResult(await addAction(addRequest(LISTED_SHOP, { body: { inline: "1" } }), USER_2));
    const rows = await favorites();
    const second = dataResult(await addAction(addRequest(LISTED_SHOP, { body: { inline: "1" } }), USER_2));
    expect(second.data).toEqual(first.data);
    expect(second.init.status ?? 200).toBe(200);
    expect(await favorites()).toEqual(rows);
  });

  it.each([
    ["無い店", MISSING_SHOP],
    ["載せていない店", HIDDEN_SHOP],
  ])("%s の登録: 404 の { favoriteId: null }（投げずに data() で返す）。行は作らない", async (_name, shop) => {
    const before = await favorites();
    const { data, init } = dataResult(await addAction(addRequest(shop, { body: { inline: "1" } }), USER_2));
    expect(init.status).toBe(404);
    expect(data).toEqual({ favoriteId: null });
    expect(await favorites()).toEqual(before);
  });

  it("解除: 200 { favoriteId: null }。本人の行が消える", async () => {
    const id = (dataResult(await addAction(addRequest(LISTED_SHOP, { body: { inline: "1" } }), USER_2)).data as { favoriteId: number }).favoriteId;
    const before = await favorites();

    const { data, init } = dataResult(await removeAction(String(id), removeRequest(id, { body: { inline: "1" } }), USER_2));
    expect(init.status ?? 200).toBe(200);
    expect(data).toEqual({ favoriteId: null });
    expect(await favorites()).toEqual(before.filter((r) => r.id !== id));
  });

  it("見つからない解除: 404 の { favoriteId: null, notFound: true }（投げずに data() で返す。Cookie のフラッシュは付けない）", async () => {
    const before = await favorites();
    const { data, init } = dataResult(await removeAction("987654", removeRequest(987654, { body: { inline: "1" } }), USER_2));
    expect(init.status).toBe(404);
    expect(data).toEqual({ favoriteId: null, notFound: true });
    expect(new Headers(init.headers).get("Set-Cookie")).toBeNull();
    expect(await favorites()).toEqual(before);
  });

  it("他人の行の解除は、見つからない解除と同じ応答で、何も消えない", async () => {
    const id = (dataResult(await addAction(addRequest(LISTED_SHOP, { body: { inline: "1" } }), USER_2)).data as { favoriteId: number }).favoriteId;
    const before = await favorites();

    const { data, init } = dataResult(await removeAction(String(id), removeRequest(id, { body: { inline: "1" } }), USER_3));
    expect(init.status).toBe(404);
    expect(data).toEqual({ favoriteId: null, notFound: true });
    expect(await favorites()).toEqual(before);
  });

  it("POST /favorites/:id も解除の意味（JavaScript が無いときのフォームの送信と同じ）", async () => {
    const id = (dataResult(await addAction(addRequest(LISTED_SHOP, { body: { inline: "1" } }), USER_2)).data as { favoriteId: number }).favoriteId;
    const { data } = dataResult(await removeAction(String(id), removeRequest(id, { method: "POST", body: { inline: "1" } }), USER_2));
    expect(data).toEqual({ favoriteId: null });
    expect((await favorites()).some((r) => r.id === id)).toBe(false);
  });

  it("載せていない店のお気に入りも、本人なら解除できる（合成のユーザー1）", async () => {
    const hidden = (await favorites()).find((r) => r.user_id === 1 && r.izakaya_id === HIDDEN_SHOP)!;
    const { data } = dataResult(await removeAction(String(hidden.id), removeRequest(hidden.id, { body: { inline: "1" } }), { id: 1, name: "合成ユーザー1" }));
    expect(data).toEqual({ favoriteId: null });
    expect((await favorites()).some((r) => r.id === hidden.id)).toBe(false);
  });
});

describe("JavaScript が無いとき（inline なし。ふつうのフォームの送信）", () => {
  it.each(["ja", "en"])("登録: 303 で /izakayas?locale=%s へ。行ができる", async (locale) => {
    const before = await favorites();
    const response = responseOf(await addAction(addRequest(LISTED_SHOP, { query: `locale=${locale}` }), USER_2));
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe(`/izakayas?locale=${locale}`);
    expect(response.headers.get("Set-Cookie")).toBeNull();
    expect(await favorites()).toHaveLength(before.length + 1);
  });

  it("無い店・載せていない店の登録は、404 を投げる（行は作らない）", async () => {
    const before = await favorites();
    expectNotFound(await addAction(addRequest(MISSING_SHOP), USER_2));
    expectNotFound(await addAction(addRequest(HIDDEN_SHOP), USER_2));
    expect(await favorites()).toEqual(before);
  });

  it.each(["DELETE", "POST"])("解除（%s）: 303 で /izakayas?locale=en へ。本人の行が消える", async (method) => {
    const id = (dataResult(await addAction(addRequest(LISTED_SHOP, { body: { inline: "1" } }), USER_2)).data as { favoriteId: number }).favoriteId;
    const before = await favorites();

    const response = responseOf(await removeAction(String(id), removeRequest(id, { method, query: "?locale=en" }), USER_2));
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/izakayas?locale=en");
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await favorites()).toEqual(before.filter((r) => r.id !== id));
  });

  it("見つからない解除（他人の行を含む）: Cookie のフラッシュ（danger・favorites_not_found）付きの 303。何も消えない", async () => {
    const id = (dataResult(await addAction(addRequest(LISTED_SHOP, { body: { inline: "1" } }), USER_2)).data as { favoriteId: number }).favoriteId;
    const before = await favorites();

    for (const [target, user] of [
      [987654, USER_2],
      [id, USER_3],
    ] as const) {
      const response = responseOf(await removeAction(String(target), removeRequest(target, { method: "POST", query: "?locale=en" }), user));
      expect(response.status).toBe(303);
      expect(response.headers.get("Location")).toBe("/izakayas?locale=en");
      expect(response.headers.getSetCookie()).toEqual([NOT_FOUND_COOKIE]);
    }
    expect(await favorites()).toEqual(before);
  });

  it("本文が 1,024 バイトを超えたら、読まずに inline なしとして扱う（inline=1 が先頭にあっても 303）", async () => {
    const body = { inline: "1", pad: "x".repeat(1100) };
    const response = responseOf(await addAction(addRequest(LISTED_SHOP, { body }), USER_2));
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/izakayas?locale=ja");
  });

  it("申告された長さ（Content-Length）が上限を超えるときも、読まずに inline なしとして扱う", async () => {
    const request = new Request(`${ORIGIN}/favorites?izakaya_id=${LISTED_SHOP}&locale=ja`, {
      method: "POST",
      headers: { "Content-Length": "5000", "Content-Type": "application/x-www-form-urlencoded" },
      body: "inline=1",
    });
    const response = responseOf(await addAction(request, USER_2));
    expect(response.status).toBe(303);
  });

  it("ちょうど 1,024 バイトの本文は読む（inline=1 が効く）", async () => {
    const prefix = "inline=1&pad=";
    const body = prefix + "x".repeat(1024 - prefix.length);
    expect(new TextEncoder().encode(body).byteLength).toBe(1024);
    const request = new Request(`${ORIGIN}/favorites?izakaya_id=${LISTED_SHOP}&locale=ja`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const outcome = await addAction(request, USER_2);
    expect(dataResult(outcome).init.status ?? 200).toBe(200);
  });

  it("本文がフォームでなくても、エラーにせず inline なしとして扱う（303）", async () => {
    const request = new Request(`${ORIGIN}/favorites?izakaya_id=${LISTED_SHOP}&locale=ja`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inline: "1" }),
    });
    expect(responseOf(await addAction(request, USER_2)).status).toBe(303);
  });
});

describe("持ち主（本文やクエリの user_id などは読まない。行の持ち主はログイン中のユーザーだけ）", () => {
  it("登録: 本文とクエリに user_id を入れても無視され、行の持ち主はログイン中のユーザー", async () => {
    const before = await favorites();
    const { data } = dataResult(
      await addAction(addRequest(LISTED_SHOP, { body: { inline: "1", user_id: "3", "favorite[user_id]": "3" }, query: "user_id=3&locale=ja" }), USER_2),
    );

    const after = await favorites();
    expect(after).toHaveLength(before.length + 1);
    const row = after.find((r) => r.izakaya_id === LISTED_SHOP && !before.some((b) => b.id === r.id))!;
    expect(row.user_id).toBe(2);
    expect(data).toEqual({ favoriteId: row.id });
    // 指した人（3）の行はできない
    expect(after.some((r) => r.user_id === 3)).toBe(false);
  });

  it("解除: 他人の番号は、本文・クエリで持ち主を名乗っても消えない（ログイン中のユーザーの行だけが対象）", async () => {
    const id = (dataResult(await addAction(addRequest(LISTED_SHOP, { body: { inline: "1" } }), USER_2)).data as { favoriteId: number }).favoriteId;
    const before = await favorites();

    const { data, init } = dataResult(
      await removeAction(String(id), removeRequest(id, { body: { inline: "1", user_id: "2" }, query: "?user_id=2&locale=ja" }), USER_3),
    );
    expect(init.status).toBe(404);
    expect(data).toEqual({ favoriteId: null, notFound: true });
    expect(await favorites()).toEqual(before);
  });

  it("合成のユーザー1の行は、ほかのユーザーでは消えない", async () => {
    const before = await favorites();
    const ownedByUser1 = before.filter((r) => r.user_id === 1);
    expect(ownedByUser1.length).toBeGreaterThan(0);
    for (const row of ownedByUser1) {
      const { init } = dataResult(await removeAction(String(row.id), removeRequest(row.id, { body: { inline: "1" } }), USER_2));
      expect(init.status).toBe(404);
    }
    expect(await favorites()).toEqual(before);
  });
});

// 送信の後に、一覧と root の loader を呼び直さない（research.md R-09。tasks.md T045。ハートの表示は応答で決まるので、要求1回分の CPU と D1 を省く）
describe("shouldRevalidate（formAction が /favorites で始まるときは false。ほかは今のまま）", () => {
  function args(overrides: Partial<ShouldRevalidateFunctionArgs> & { current?: string; next?: string } = {}): ShouldRevalidateFunctionArgs {
    const { current = "/izakayas?locale=ja", next = "/izakayas?locale=ja", ...rest } = overrides;
    return {
      currentUrl: new URL(current, ORIGIN),
      nextUrl: new URL(next, ORIGIN),
      currentParams: {},
      nextParams: {},
      defaultShouldRevalidate: true,
      ...rest,
    } as ShouldRevalidateFunctionArgs;
  }

  const targets = [
    ["一覧", listShouldRevalidate],
    ["root", rootShouldRevalidate],
  ] as const;

  describe.each(targets)("%s", (_name, shouldRevalidate) => {
    it.each([
      ["/favorites?izakaya_id=2&locale=ja", "POST"],
      ["/favorites/5?locale=en", "DELETE"],
      ["/favorites/5?locale=ja", "POST"],
    ] as const)("formAction が %s（%s）のときは、defaultShouldRevalidate が真でも false", (formAction, formMethod) => {
      expect(shouldRevalidate(args({ formAction, formMethod, defaultShouldRevalidate: true }))).toBe(false);
      expect(shouldRevalidate(args({ formAction, formMethod, defaultShouldRevalidate: false }))).toBe(false);
    });

    it("formAction が /favorites で始まらない送信（名前の更新など）は、defaultShouldRevalidate のまま", () => {
      for (const formAction of ["/profile?locale=ja", "/izakayas?locale=ja", "/login?locale=ja"]) {
        expect(shouldRevalidate(args({ current: "/profile?locale=ja", next: "/profile?locale=ja", formAction, formMethod: "POST", defaultShouldRevalidate: true }))).toBe(true);
        expect(shouldRevalidate(args({ current: "/profile?locale=ja", next: "/profile?locale=ja", formAction, formMethod: "POST", defaultShouldRevalidate: false }))).toBe(false);
      }
    });

    it("formAction が無い（移動）ときは、今の決まりのまま", () => {
      // 別のクエリへの移動は defaultShouldRevalidate のまま
      expect(shouldRevalidate(args({ next: "/izakayas?q%5Bname_cont%5D=a&locale=ja", defaultShouldRevalidate: true }))).toBe(true);
      expect(shouldRevalidate(args({ next: "/izakayas?q%5Bname_cont%5D=a&locale=ja", defaultShouldRevalidate: false }))).toBe(false);
    });
  });

  it("一覧: URL が同じで送信が無いときは、今までどおり false（近い10件の「戻る」「進む」）", () => {
    expect(listShouldRevalidate(args({ defaultShouldRevalidate: true }))).toBe(false);
  });

  it("root: URL が同じでも、送信が /favorites 以外なら defaultShouldRevalidate のまま（今の決まりは変えない）", () => {
    expect(rootShouldRevalidate(args({ formAction: "/profile?locale=ja", formMethod: "POST", defaultShouldRevalidate: true }))).toBe(true);
    expect(rootShouldRevalidate(args({ defaultShouldRevalidate: true }))).toBe(true);
  });
});
