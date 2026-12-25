// マイページと名前の更新のテスト（app/routes/profile.tsx の loader と action。specs/003-auth-mypage の contracts/http.md の「名前の更新」、
// research.md R-15、FR-013・FR-015〜FR-018、SC-003・SC-005、tasks.md T060）。ローカルの D1（合成データ）で確かめる。
// action・loader を直接呼ぶ。ログイン中かどうかは、root の middleware が入れる userContext で決まる（test/login-route.test.ts に倣う）。
// 旧ユーザーは、合成データ（scripts/seed/synthetic.ts。synthetic-user-0001〜0003）を入れて使う。
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { userContext, type SessionUser } from "../../app/lib/auth/user-context";
import { toDbDateTime } from "../../app/lib/db-datetime";
import { flashContext } from "../../app/lib/flash-context";
import { serializeFlash } from "../../app/lib/flash.server";
import { action, loader } from "../../app/routes/profile";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_DATASET } from "../../scripts/seed/synthetic.ts";

const ORIGIN = "https://example.com";
const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const USER_2: SessionUser = { id: 2, name: "合成ユーザー2" };
const USER_3: SessionUser = { id: 3, name: "合成ユーザー3" };
const SUCCESS_COOKIE = serializeFlash({ type: "success", key: "profiles_update_success" });

type UserRow = { id: number; name: string; google_sub: string; created_at: string; updated_at: string };

async function users(): Promise<UserRow[]> {
  return (
    await env.DB.prepare(`SELECT "id", "name", "google_sub", "created_at", "updated_at" FROM "users" ORDER BY "id"`).all<UserRow>()
  ).results;
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_checkins", "izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

function contextWith(user: SessionUser | null): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(flashContext, null);
  return context;
}

type ActionOutcome = { kind: "returned"; value: unknown } | { kind: "thrown"; value: unknown };

/**
 * 本物の要求のように Content-Length を付ける（ブラウザのフォーム送信は必ず付く。new Request で作った要求には付かない）。
 * 本文の大きさの上限（レビュー LOW-1）が、長さの分からない要求を 422 にするため
 */
async function withContentLength(request: Request): Promise<Request> {
  const body = await request.clone().arrayBuffer();
  const headers = new Headers(request.headers);
  headers.set("Content-Length", String(body.byteLength));
  return new Request(request.url, { method: request.method, headers, body });
}

/**
 * action を直接呼ぶ。投げられた応答（redirect・404）も控える。
 * 既定では Content-Length を付ける。付けずに渡したいとき（長さの分からない要求、長さを自分で決める要求）は raw を真にする
 */
async function runAction(
  request: Request,
  user: SessionUser | null,
  options: { raw?: boolean } = {},
): Promise<ActionOutcome & { context: RouterContextProvider }> {
  const context = contextWith(user);
  try {
    const sent = options.raw ? request : await withContentLength(request);
    const value = await (action as (args: unknown) => unknown)({ request: sent, context, params: {} });
    return { kind: "returned", value, context };
  } catch (thrown) {
    return { kind: "thrown", value: thrown, context };
  }
}

function formRequest(fields: Record<string, string>, { method = "POST", query = "?locale=ja" } = {}): Request {
  return new Request(`${ORIGIN}/profile${query}`, { method, body: new URLSearchParams(fields) });
}

function thrownResponse(outcome: ActionOutcome): Response {
  expect(outcome.kind).toBe("thrown");
  expect(outcome.value).toBeInstanceOf(Response);
  return outcome.value as Response;
}

/** 返された（または投げられた）応答。成功の 303 は、返しても投げても同じ */
function responseOf(outcome: ActionOutcome): Response {
  expect(outcome.value).toBeInstanceOf(Response);
  return outcome.value as Response;
}

/** `data()` の戻り値（React Router の DataWithResponseInit）から、本体と init を取り出す */
function dataResult(outcome: ActionOutcome): { data: unknown; init: ResponseInit } {
  expect(outcome.kind).toBe("returned");
  const value = outcome.value as { type?: string; data: unknown; init: ResponseInit | null };
  expect(value.type).toBe("DataWithResponseInit");
  return { data: value.data, init: value.init ?? {} };
}

function setCookieOf(init: ResponseInit): string | null {
  return new Headers(init.headers).get("Set-Cookie");
}

describe("成功（本人の行だけが変わる）", () => {
  it("ふつうの POST: 本人の行の name と updated_at だけが変わり、303 で /profile?locale=<言語> へ移る。flash は success:profiles_update_success", async () => {
    const before = await users();
    const startedAt = new Date();
    const outcome = await runAction(formRequest({ "user[name]": "新しい名前" }, { query: "?locale=en" }), USER_2);
    const finishedAt = new Date();

    const response = responseOf(outcome);
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/profile?locale=en");
    expect(response.headers.getSetCookie()).toEqual([SUCCESS_COOKIE]);

    const after = await users();
    expect(after).toHaveLength(before.length);
    for (const row of after) {
      const prev = before.find((u) => u.id === row.id)!;
      if (row.id !== USER_2.id) {
        expect(row, `ユーザー${row.id}は変わらない`).toEqual(prev);
        continue;
      }
      expect(row.name).toBe("新しい名前");
      expect(row.google_sub).toBe(prev.google_sub);
      expect(row.created_at).toBe(prev.created_at);
      expect(row.updated_at >= toDbDateTime(startedAt) && row.updated_at <= toDbDateTime(finishedAt)).toBe(true);
    }
  });

  it("言語が無ければ日本語で移る（?locale=ja）", async () => {
    const outcome = await runAction(formRequest({ "user[name]": "新しい名前" }, { query: "" }), USER_2);
    expect(responseOf(outcome).headers.get("Location")).toBe("/profile?locale=ja");
  });

  it("inline=1: 200 の { ok: true } を返し、flash は success:profiles_update_success。D1 は同じく本人の行だけ", async () => {
    const outcome = await runAction(formRequest({ "user[name]": "その場の名前", inline: "1" }), USER_2);
    const { data, init } = dataResult(outcome);
    expect(data).toEqual({ ok: true });
    expect(init.status ?? 200).toBe(200);
    expect(setCookieOf(init)).toBe(SUCCESS_COOKIE);
    const rows = await users();
    expect(rows.find((u) => u.id === 2)!.name).toBe("その場の名前");
    expect(rows.find((u) => u.id === 1)!.name).toBe("合成ユーザー1");
    expect(rows.find((u) => u.id === 3)!.name).toBe("合成ユーザー3");
  });

  it("inline が 1 以外（0・true・空）のときは、ふつうの POST として扱う（303）", async () => {
    for (const inline of ["0", "true", ""]) {
      const outcome = await runAction(formRequest({ "user[name]": `名前${inline}`, inline }), USER_2);
      expect(responseOf(outcome).status, `inline=${inline}`).toBe(303);
    }
  });

  it("保存する値は入力どおり（前後の空白も残る）", async () => {
    await runAction(formRequest({ "user[name]": "  空白つき  " }), USER_2);
    expect((await users()).find((u) => u.id === 2)!.name).toBe("  空白つき  ");
  });

  it("名前を続けて変えられる（3回）", async () => {
    for (const name of ["一回目", "二回目", "三回目"]) {
      const outcome = await runAction(formRequest({ "user[name]": name, inline: "1" }), USER_2);
      expect(dataResult(outcome).data).toEqual({ ok: true });
      expect((await users()).find((u) => u.id === 2)!.name).toBe(name);
    }
  });

  it("50 書記素ちょうどは通る（家族の絵文字・結合文字は1つと数える）", async () => {
    for (const name of ["あ".repeat(50), "👨‍👩‍👧".repeat(50), "é".repeat(50)]) {
      const outcome = await runAction(formRequest({ "user[name]": name, inline: "1" }), USER_2);
      expect(dataResult(outcome).data, name).toEqual({ ok: true });
      expect((await users()).find((u) => u.id === 2)!.name).toBe(name);
    }
  });
});

describe("本人以外の行は変わらない（FR-018、SC-003）", () => {
  it("フォームに他人の番号・Google アカウントの ID などを足しても、本人の行だけが変わる", async () => {
    const before = await users();
    const outcome = await runAction(
      formRequest({
        "user[name]": "本人の新しい名前",
        "user[id]": "1",
        id: "1",
        user_id: "3",
        "user[google_sub]": "synthetic-user-0001",
        google_sub: "synthetic-user-0003",
        "user[updated_at]": "2000-01-01T00:00:00.000+00:00",
        "user[created_at]": "2000-01-01T00:00:00.000+00:00",
      }),
      USER_2,
    );
    expect(responseOf(outcome).status).toBe(303);

    const after = await users();
    expect(after.find((u) => u.id === 1)).toEqual(before.find((u) => u.id === 1));
    expect(after.find((u) => u.id === 3)).toEqual(before.find((u) => u.id === 3));
    const me = after.find((u) => u.id === 2)!;
    const prev = before.find((u) => u.id === 2)!;
    expect(me.name).toBe("本人の新しい名前");
    expect(me.google_sub).toBe(prev.google_sub);
    expect(me.created_at).toBe(prev.created_at);
    expect(me.updated_at).not.toBe("2000-01-01T00:00:00.000+00:00");
    expect(me.id).toBe(2);
  });

  it("クエリに他人の番号を付けても、本人の行だけが変わる", async () => {
    const before = await users();
    const outcome = await runAction(formRequest({ "user[name]": "本人だけ" }, { query: "?locale=ja&id=1&user_id=1" }), USER_2);
    expect(responseOf(outcome).status).toBe(303);
    const after = await users();
    expect(after.filter((u) => u.id !== 2)).toEqual(before.filter((u) => u.id !== 2));
    expect(after.find((u) => u.id === 2)!.name).toBe("本人だけ");
  });

  it("multipart/form-data の形でも、同じ", async () => {
    const before = await users();
    const form = new FormData();
    form.set("user[name]", "マルチパートの名前");
    form.set("user[id]", "1");
    form.set("inline", "1");
    const outcome = await runAction(new Request(`${ORIGIN}/profile?locale=ja`, { method: "POST", body: form }), USER_2);
    expect(dataResult(outcome).data).toEqual({ ok: true });
    const after = await users();
    expect(after.find((u) => u.id === 2)!.name).toBe("マルチパートの名前");
    expect(after.filter((u) => u.id !== 2)).toEqual(before.filter((u) => u.id !== 2));
  });
});

describe("未ログイン・ユーザーの行が無い（FR-010・FR-011）", () => {
  // F7（specs/007-error-notices の contracts/http.md の 1・2、research.md R-04・R-05、tasks.md T030）:
  // ふつうの POST は、今どおり 302 で /login へ移し、理由の Cookie（alert:session_expired）を付ける。
  // inline=1（その場の編集）は、画面を移らずに 401 の { error: "unauthenticated" } を返す。ユーザーの行が無い（!updated）ときも同じ。
  // 確かめの順は「方法 → 本文 → ログイン → 検証 → 書く」。未ログインのときは本文の inline だけを使い、名前の値は使わない
  const SESSION_EXPIRED_COOKIE = serializeFlash({ type: "alert", key: "session_expired" });

  function expectExplainedLoginRedirect(outcome: ActionOutcome, location: string): void {
    const response = thrownResponse(outcome);
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(location);
    expect(response.headers.getSetCookie()).toEqual([SESSION_EXPIRED_COOKIE]);
  }

  function expectUnauthenticated(outcome: ActionOutcome): void {
    const { data, init } = dataResult(outcome);
    expect(init.status).toBe(401);
    expect(data).toEqual({ error: "unauthenticated" });
    expect(setCookieOf(init)).toBeNull();
  }

  it("未ログインのふつうの POST は 302 で /login へ（戻り先は /profile?locale=<言語>）。理由の Cookie を付ける。D1 は変わらない", async () => {
    const before = await users();
    for (const [query, expected] of [
      ["?locale=en", "/login?locale=en&return_to=%2Fprofile%3Flocale%3Den"],
      ["?locale=ja", "/login?locale=ja&return_to=%2Fprofile%3Flocale%3Dja"],
      ["", "/login?locale=ja&return_to=%2Fprofile%3Flocale%3Dja"],
    ] as const) {
      expectExplainedLoginRedirect(await runAction(formRequest({ "user[name]": "未ログインの名前" }, { query }), null), expected);
    }
    expect(await users()).toEqual(before);
  });

  it("未ログインのふつうの POST で名前が誤っていても、ログインの確かめが先（302。422 にしない）", async () => {
    expectExplainedLoginRedirect(
      await runAction(formRequest({ "user[name]": "" }, { query: "?locale=ja" }), null),
      "/login?locale=ja&return_to=%2Fprofile%3Flocale%3Dja",
    );
  });

  it("未ログインの inline=1 は 401 の { error: \"unauthenticated\" }（移らない）。名前が誤っていても同じ。D1 は変わらない", async () => {
    const before = await users();
    expectUnauthenticated(await runAction(formRequest({ "user[name]": "x", inline: "1" }, { query: "?locale=en" }), null));
    expectUnauthenticated(await runAction(formRequest({ "user[name]": "", inline: "1" }, { query: "?locale=en" }), null));
    expectUnauthenticated(await runAction(formRequest({ "user[name]": "あ".repeat(51), inline: "1" }), null));
    expect(await users()).toEqual(before);
  });

  it("ログイン中のユーザーの行が無い（meta.changes が 0）ふつうの POST は、未ログインとして 302（理由の Cookie 付き）。D1 は変わらない", async () => {
    const before = await users();
    const outcome = await runAction(formRequest({ "user[name]": "行の無い人の名前" }, { query: "?locale=en" }), { id: 999, name: "消えた人" });
    expectExplainedLoginRedirect(outcome, "/login?locale=en&return_to=%2Fprofile%3Flocale%3Den");
    expect(await users()).toEqual(before);
  });

  it("ログイン中のユーザーの行が無い inline=1 は 401（移らない）。D1 は変わらない", async () => {
    const before = await users();
    expectUnauthenticated(await runAction(formRequest({ "user[name]": "行の無い人の名前", inline: "1" }), { id: 999, name: "消えた人" }));
    expect(await users()).toEqual(before);
  });
});

describe("検証の失敗は 422（FR-016、C-020）", () => {
  const long51 = "あ".repeat(51);
  // F7（specs/007-error-notices の contracts/http.md の 3）: 422 に理由（reason）を足した。本文に名前が無いときは blank と空の name
  const cases: [string, Record<string, string>, "blank" | "too_long"][] = [
    ["空", { "user[name]": "" }, "blank"],
    ["空白だけ", { "user[name]": "   " }, "blank"],
    ["全角の空白と改行だけ", { "user[name]": "　\n\t" }, "blank"],
    ["51 書記素", { "user[name]": long51 }, "too_long"],
    ["前後の空白を含めて 51 書記素", { "user[name]": ` ${"あ".repeat(50)}` }, "too_long"],
    ["家族の絵文字 51 個", { "user[name]": "👨‍👩‍👧".repeat(51) }, "too_long"],
    ["値が無い", {}, "blank"],
  ];

  it.each(cases)(
    "%s（ふつうの POST）: 422 でフォームを出す（理由と入力した値を返す）。flashContext に知らせを入れない（欄の下の理由に替わる。F7）。D1 は変わらない",
    async (_label, fields, reason) => {
      const before = await users();
      const outcome = await runAction(formRequest(fields), USER_2);
      const { data, init } = dataResult(outcome);
      expect(init.status).toBe(422);
      expect(data).toEqual({ error: "invalid_name", reason, name: fields["user[name]"] ?? "" });
      expect(outcome.context.get(flashContext)).toBeNull();
      expect(setCookieOf(init)).toBeNull();
      expect(await users()).toEqual(before);
    },
  );

  it.each(cases)("%s（inline=1）: 422 の { error, reason, name }。flashContext は触らない。D1 は変わらない", async (_label, fields, reason) => {
    const before = await users();
    const outcome = await runAction(formRequest({ ...fields, inline: "1" }), USER_2);
    const { data, init } = dataResult(outcome);
    expect(init.status).toBe(422);
    expect(data).toEqual({ error: "invalid_name", reason, name: fields["user[name]"] ?? "" });
    expect(outcome.context.get(flashContext)).toBeNull();
    expect(setCookieOf(init)).toBeNull();
    expect(await users()).toEqual(before);
  });

  it("user[name] がファイルのときも 422（理由は blank、名前は空で返す）。D1 は変わらない", async () => {
    const before = await users();
    const form = new FormData();
    form.set("user[name]", new File(["abc"], "name.txt", { type: "text/plain" }));
    form.set("inline", "1");
    const outcome = await runAction(new Request(`${ORIGIN}/profile?locale=ja`, { method: "POST", body: form }), USER_2);
    const { data, init } = dataResult(outcome);
    expect(init.status).toBe(422);
    expect(data).toEqual({ error: "invalid_name", reason: "blank", name: "" });
    expect(await users()).toEqual(before);
  });

  it("フォームでない本文でも、500 にならず 422 になる（理由は blank、名前は空）。flashContext に知らせを入れない。D1 は変わらない", async () => {
    const before = await users();
    const outcome = await runAction(
      new Request(`${ORIGIN}/profile?locale=ja`, { method: "POST", body: "not a form", headers: { "Content-Type": "text/plain" } }),
      USER_2,
    );
    const { data, init } = dataResult(outcome);
    expect(init.status).toBe(422);
    expect(data).toEqual({ error: "invalid_name", reason: "blank", name: "" });
    expect(outcome.context.get(flashContext)).toBeNull();
    expect(await users()).toEqual(before);
  });

  it("失敗の後に直して送ると、成功する", async () => {
    expect(dataResult(await runAction(formRequest({ "user[name]": "", inline: "1" }), USER_2)).init.status).toBe(422);
    expect(dataResult(await runAction(formRequest({ "user[name]": "直した名前", inline: "1" }), USER_2)).data).toEqual({ ok: true });
    expect((await users()).find((u) => u.id === 2)!.name).toBe("直した名前");
  });
});

describe("本文の大きさの上限（レビュー LOW-1、R-15）", () => {
  const encoder = new TextEncoder();

  /** 本文がちょうど bytes バイトの、名前は正しいフォーム（足りない分は別の値 pad で埋める。読まれない値） */
  function formOfSize(bytes: number, extra: Record<string, string> = {}): URLSearchParams {
    const base = new URLSearchParams({ "user[name]": "上限の確かめ", ...extra });
    const room = bytes - encoder.encode(`${base.toString()}&pad=`).length;
    base.set("pad", "x".repeat(room));
    expect(encoder.encode(base.toString()).length).toBe(bytes);
    return base;
  }

  /** Content-Length を自分で決めた要求（null なら付けない） */
  function requestWithLength(body: URLSearchParams, contentLength: string | null): Request {
    const headers = new Headers();
    if (contentLength !== null) headers.set("Content-Length", contentLength);
    return new Request(`${ORIGIN}/profile?locale=ja`, { method: "POST", body, headers });
  }

  it("8192 バイトちょうどなら、ふつうに更新できる", async () => {
    const body = formOfSize(8192, { inline: "1" });
    const outcome = await runAction(requestWithLength(body, "8192"), USER_2, { raw: true });
    expect(dataResult(outcome).data).toEqual({ ok: true });
    expect((await users()).find((u) => u.id === 2)!.name).toBe("上限の確かめ");
  });

  it("8193 バイトなら、本文を読まずに 422（値が無いのと同じ形。理由は blank）。D1 は変わらず、flashContext に知らせを入れない", async () => {
    const before = await users();
    const request = requestWithLength(formOfSize(8193, { inline: "1" }), "8193");
    const outcome = await runAction(request, USER_2, { raw: true });
    const { data, init } = dataResult(outcome);
    expect(init.status).toBe(422);
    expect(data).toEqual({ error: "invalid_name", reason: "blank", name: "" });
    // 本文を読んでいないので inline も読めず、ふつうの POST と同じ扱い（値が無いときと同じ。F7 から知らせは欄の下）
    expect(outcome.context.get(flashContext)).toBeNull();
    expect(setCookieOf(init)).toBeNull();
    expect(request.bodyUsed).toBe(false);
    expect(await users()).toEqual(before);
  });

  it("Content-Length の無い要求でも、8192 バイト以内なら読んで更新できる（本番の経路でヘッダーが落ちても、名前の更新を壊さない）", async () => {
    const request = requestWithLength(new URLSearchParams({ "user[name]": "長さの分からない要求", inline: "1" }), null);
    expect(request.headers.get("Content-Length")).toBeNull();
    const outcome = await runAction(request, USER_2, { raw: true });
    expect(dataResult(outcome).data).toEqual({ ok: true });
    expect((await users()).find((u) => u.id === 2)!.name).toBe("長さの分からない要求");
  });

  it("Content-Length の無い 8193 バイトの要求は、上限で読むのを止めて 422（値が無いのと同じ形）。D1 は変わらない", async () => {
    const before = await users();
    const request = requestWithLength(formOfSize(8193, { inline: "1" }), null);
    expect(request.headers.get("Content-Length")).toBeNull();
    const outcome = await runAction(request, USER_2, { raw: true });
    const { data, init } = dataResult(outcome);
    expect(init.status).toBe(422);
    expect(data).toEqual({ error: "invalid_name", reason: "blank", name: "" });
    expect(outcome.context.get(flashContext)).toBeNull();
    expect(await users()).toEqual(before);
  });

  it("Content-Length が数でない要求も、本文を読まずに 422", async () => {
    const before = await users();
    const request = requestWithLength(new URLSearchParams({ "user[name]": "壊れた長さ" }), "abc");
    const outcome = await runAction(request, USER_2, { raw: true });
    expect(dataResult(outcome).init.status).toBe(422);
    expect(request.bodyUsed).toBe(false);
    expect(await users()).toEqual(before);
  });

  it("未ログイン: 本文は上限まで読み（F7。ログインの確かめより先）、inline=1 なら 401。長さの分からない要求でも同じ", async () => {
    const outcome = await runAction(requestWithLength(new URLSearchParams({ "user[name]": "x", inline: "1" }), null), null, { raw: true });
    const { data, init } = dataResult(outcome);
    expect(init.status).toBe(401);
    expect(data).toEqual({ error: "unauthenticated" });
    // inline なしは、長さに関わらずログインへ誘導（302）
    expect(thrownResponse(await runAction(requestWithLength(new URLSearchParams({ "user[name]": "x" }), null), null, { raw: true })).status).toBe(302);
  });

  it("未ログインで本文が上限を超えるときは、本文を読まずに inline なしとして 302（本文の名前を使わない）。D1 は変わらない", async () => {
    const before = await users();
    for (const contentLength of ["8193", null]) {
      const request = requestWithLength(formOfSize(8193, { inline: "1" }), contentLength);
      const outcome = await runAction(request, null, { raw: true });
      const response = thrownResponse(outcome);
      expect(response.status, String(contentLength)).toBe(302);
      expect(response.headers.get("Location")).toBe("/login?locale=ja&return_to=%2Fprofile%3Flocale%3Dja");
      if (contentLength !== null) expect(request.bodyUsed).toBe(false);
    }
    expect(await users()).toEqual(before);
  });
});

describe("名前の UTF-16 の長さの上限（レビュー LOW-2、R-15）", () => {
  const COMBINING_ACUTE = "\u0301";

  it("結合文字を重ねて 50 書記素のまま 1001 単位の名前は 422（inline も同じ）。D1 は変わらない", async () => {
    const before = await users();
    const name = "a".repeat(50) + COMBINING_ACUTE.repeat(951);
    expect(name.length).toBe(1001);
    for (const fields of [{ "user[name]": name }, { "user[name]": name, inline: "1" }] as Record<string, string>[]) {
      const { data, init } = dataResult(await runAction(formRequest(fields), USER_2));
      expect(init.status).toBe(422);
      expect(data).toEqual({ error: "invalid_name", reason: "too_long", name });
    }
    expect(await users()).toEqual(before);
  });

  it("1000 単位（50 書記素）なら更新できる", async () => {
    const name = "a".repeat(50) + COMBINING_ACUTE.repeat(950);
    const outcome = await runAction(formRequest({ "user[name]": name, inline: "1" }), USER_2);
    expect(dataResult(outcome).data).toEqual({ ok: true });
    expect((await users()).find((u) => u.id === 2)!.name).toBe(name);
  });
});

describe("方法（R-15）", () => {
  it.each(["POST", "PATCH", "PUT"])("%s は受ける", async (method) => {
    const outcome = await runAction(formRequest({ "user[name]": `${method}の名前`, inline: "1" }, { method }), USER_2);
    expect(dataResult(outcome).data).toEqual({ ok: true });
    expect((await users()).find((u) => u.id === 2)!.name).toBe(`${method}の名前`);
  });

  it("DELETE は 404（ログイン中でも未ログインでも）。D1 は変わらない", async () => {
    const before = await users();
    for (const user of [USER_2, null]) {
      const response = thrownResponse(await runAction(formRequest({ "user[name]": "x" }, { method: "DELETE" }), user));
      expect(response.status).toBe(404);
    }
    expect(await users()).toEqual(before);
  });
});

describe("loader（SC-005。F4 US4 で favorites と maps を、F5 US6 で plans を足し、Issue #69 で plans を外した）", () => {
  // 一覧・詳細の loader のテストに倣い、MAPS_* を上書きして確かめる（手元の .dev.vars の値に左右されないように）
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

  beforeEach(() => setMapsEnv({}));
  afterEach(() => setMapsEnv(originalMaps as { MAPS_BROWSER_KEY?: string; MAPS_MAP_ID?: string }));

  function runLoader(path: string, user: SessionUser | null): unknown {
    return (loader as (args: unknown) => unknown)({ request: new Request(`${ORIGIN}${path}`), context: contextWith(user), params: {} });
  }

  it("ログイン中は { name, favorites, maps } だけを返す。番号（ユーザー）・Google アカウントの ID・セッション ID を含まない", async () => {
    // ユーザー3: お気に入りも旅程表も無い
    const data = await runLoader("/profile?locale=ja", USER_3);
    expect(data).toEqual({ name: "合成ユーザー3", favorites: [], visitCounts: {}, maps: null });
    expect(Object.keys(data as object)).toEqual(["name", "favorites", "visitCounts", "maps"]);
    const text = JSON.stringify(data);
    expect(text).not.toContain("synthetic-user");
    expect(text).not.toContain("user_id");
    expect(text).not.toContain("userId");
  });

  it("旅程表は返さない（Issue #69 でマイページから旅程表の節を外した）。旅程表のある合成のユーザー1でも、plans の欄も旅程表の名前も無い", async () => {
    const user1: SessionUser = { id: 1, name: "合成ユーザー1" };
    const data = await runLoader("/profile?locale=ja", user1);
    expect(Object.keys(data as object)).toEqual(["name", "favorites", "visitCounts", "maps"]);
    const text = JSON.stringify(data);
    for (const plan of SYNTHETIC_SEED_DATASET.plans.filter((p) => p.name !== null)) expect(text).not.toContain(plan.name!);
    expect(text).not.toContain("coverPlaceId");
  });

  it("お気に入りは、本人の載せている店だけを、新しい順に { favoriteId, id, name, placeId } で返す（合成のユーザー1）", async () => {
    const user1: SessionUser = { id: 1, name: "合成ユーザー1" };
    const data = (await runLoader("/profile?locale=ja", user1)) as { favorites: { favoriteId: number; id: number; name: string; placeId: string }[] };
    expect(data.favorites.map((f) => f.id)).toEqual([15, 4, 1, 12]);
    expect(data.favorites[0]).toEqual({ favoriteId: 5, id: 15, name: SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === 15)!.name, placeId: "synthetic-place-0015" });
    // 他人のお気に入りは入らない
    const other = (await runLoader("/profile?locale=ja", USER_2)) as { favorites: unknown[] };
    expect(other.favorites).toEqual([]);
  });

  it("visitCounts は、お気に入りに出す店のうち本人の1回以上の店の回数だけ（F24。ほかの人の回数は入らない）", async () => {
    const insert = (userId: number, izakayaId: number, day: string) =>
      env.DB.prepare(`INSERT INTO izakaya_checkins (izakaya_id, user_id, visit_day, created_at) VALUES (?1, ?2, ?3, ?4)`).bind(
        izakayaId,
        userId,
        day,
        toDbDateTime(SEED_TIME),
      );
    await env.DB.batch([insert(1, 15, "2026-12-01"), insert(1, 15, "2026-12-02"), insert(1, 2, "2026-12-01"), insert(2, 4, "2026-12-01")]);
    try {
      const user1: SessionUser = { id: 1, name: "合成ユーザー1" };
      expect(((await runLoader("/profile?locale=ja", user1)) as { visitCounts: unknown }).visitCounts).toStrictEqual({ 15: 2 });
      expect(((await runLoader("/profile?locale=ja", USER_2)) as { visitCounts: unknown }).visitCounts).toStrictEqual({});
    } finally {
      // ほかのファイルのテストが users・izakayas を消せるように、チェックインの行を残さない
      await env.DB.prepare(`DELETE FROM izakaya_checkins`).run();
    }
  });

  it("maps は { browserKey } だけ（Map ID は返さない）。キーが無ければ null", async () => {
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-maps-key", MAPS_MAP_ID: "synthetic-map-id" });
    expect(((await runLoader("/profile", USER_2)) as { maps: unknown }).maps).toEqual({ browserKey: "synthetic-maps-key" });
    setMapsEnv({ MAPS_MAP_ID: "synthetic-map-id" });
    expect(((await runLoader("/profile", USER_2)) as { maps: unknown }).maps).toBeNull();
  });

  it("未ログインは 302 で /login へ（戻り先は要求のパスとクエリ）。お気に入りは読まない", async () => {
    try {
      await runLoader("/profile?locale=en", null);
    } catch (thrown) {
      const response = thrown as Response;
      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe("/login?locale=en&return_to=%2Fprofile%3Flocale%3Den");
      return;
    }
    throw new Error("応答が投げられるはず");
  });
});
