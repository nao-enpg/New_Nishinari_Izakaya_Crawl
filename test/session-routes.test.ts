// セッションを作る口（POST /auth/session）のテスト（specs/003-auth-mypage の contracts/http.md「セッションを作る口」、research.md R-08・R-19、
// contracts/logs-and-jobs.md の type: "auth"）。ローカルの D1（合成データ）で確かめる。
// 確かめの関数（トークンの検証）と時刻は差し替える。トークンの偽物は作らず、確かめの関数が決まった結果を返す。
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { IdTokenError, type GoogleIdentity, type IdTokenErrorCode } from "../app/lib/auth/verify-id-token.server";
import { generateSessionId, hashSessionId } from "../app/lib/auth/session-rules";
import { toDbDateTime } from "../app/lib/db-datetime";
import { handleSessionRoute, type SessionRouteOptions } from "../workers/session-routes";
import { buildSeedStatements } from "../scripts/seed/seed-sql.ts";

const SITE = "https://nishinari.example";
const NOW = new Date("2026-12-06T03:00:00.000Z");
const FIREBASE = { projectId: "synthetic-project", authDomain: "synthetic-project.firebaseapp.example", apiKey: "synthetic-api-key" };
const LEGACY_SUB = "synthetic-user-0001";
const NEW_SUB = "900000000000000001";
const FAKE_TOKEN = "fake-token-for-test";

type VerifyFn = NonNullable<SessionRouteOptions["verify"]>;

/** 確かめの関数の代わり。渡した結果を返す（Error なら投げる）。呼ばれた引数を集める */
function verifyReturning(result: GoogleIdentity | Error) {
  const calls: Parameters<VerifyFn>[] = [];
  const verify: VerifyFn = async (...args) => {
    calls.push(args);
    if (result instanceof Error) throw result;
    return result;
  };
  return { verify, calls };
}

function identity(googleSub: string, name: string | null): GoogleIdentity {
  return { googleSub, name, authTime: Math.floor(NOW.getTime() / 1000) };
}

function jsonRequest(body: unknown, init: { path?: string; headers?: Record<string, string> } = {}): Request {
  return new Request(`${SITE}${init.path ?? "/auth/session"}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...init.headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** 口を呼び、auth の行と error の行を集める */
async function call(request: Request, overrides: Partial<SessionRouteOptions> & { result?: GoogleIdentity | Error } = {}) {
  const { result = identity(LEGACY_SUB, "合成の名前"), ...rest } = overrides;
  const verifier = verifyReturning(result);
  const logs: string[] = [];
  const errors: string[] = [];
  const response = await handleSessionRoute(request, {
    db: env.DB,
    firebase: FIREBASE,
    verify: verifier.verify,
    now: () => NOW,
    log: (line) => logs.push(line),
    logError: (line) => errors.push(line),
    ...rest,
  });
  return { response, logs, errors, verifyCalls: verifier.calls };
}

async function sessionCount(): Promise<number> {
  return (await env.DB.prepare(`SELECT COUNT(*) AS n FROM "sessions"`).first<{ n: number }>())!.n;
}

async function userCount(): Promise<number> {
  return (await env.DB.prepare(`SELECT COUNT(*) AS n FROM "users"`).first<{ n: number }>())!.n;
}

beforeEach(async () => {
  await env.DB.batch(
    ["sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch(buildSeedStatements(NOW).map((s) => env.DB.prepare(s)));
});

async function expectError(
  response: Response | null,
  status: number,
  error: string,
): Promise<void> {
  expect(response).not.toBeNull();
  expect(response!.status).toBe(status);
  expect(response!.headers.get("cache-control")).toBe("no-store");
  expect(response!.headers.get("content-type")).toBe("application/json");
  expect(await response!.json()).toEqual({ error });
  expect(response!.headers.getSetCookie()).toEqual([]);
}

describe("入口の口に当たらないもの（null を返し、React Router に渡す）", () => {
  it("GET・PUT・DELETE・PATCH /auth/session", async () => {
    for (const method of ["GET", "PUT", "DELETE", "PATCH"]) {
      const { response, verifyCalls } = await call(new Request(`${SITE}/auth/session`, { method }));
      expect(response, method).toBeNull();
      expect(verifyCalls).toHaveLength(0);
    }
  });

  it("Firebase の設定が無い環境の POST", async () => {
    const { response, verifyCalls } = await call(jsonRequest({ idToken: FAKE_TOKEN }), { firebase: null });
    expect(response).toBeNull();
    expect(verifyCalls).toHaveLength(0);
  });

  it("別の URL の POST", async () => {
    for (const path of ["/auth/session/x", "/auth", "/sessions", "/auth/sessions"]) {
      const { response } = await call(jsonRequest({ idToken: FAKE_TOKEN }, { path }));
      expect(response, path).toBeNull();
    }
  });

  it("クエリ（?locale=）があっても当たる", async () => {
    const { response } = await call(jsonRequest({ idToken: FAKE_TOKEN }, { path: "/auth/session?locale=en" }));
    expect(response!.status).toBe(200);
  });
});

describe("Content-Type（415）", () => {
  it.each([
    ["text/plain"],
    ["application/x-www-form-urlencoded"],
    ["multipart/form-data; boundary=x"],
    ["application/jsonx"],
    ["application/json; boundary=x"],
    ["application/json; charset=utf-16"],
    ["application/json; charset=utf-8; boundary=x"],
    ["application/json;"],
    ["text/json"],
  ])("%s は 415 で、確かめの関数を呼ばない", async (contentType) => {
    const { response, verifyCalls, logs } = await call(jsonRequest({ idToken: FAKE_TOKEN }, { headers: { "Content-Type": contentType } }));
    await expectError(response, 415, "unsupported_media_type");
    expect(verifyCalls).toHaveLength(0);
    expect(logs).toEqual([]);
  });

  it("Content-Type が無いと 415", async () => {
    const request = new Request(`${SITE}/auth/session`, { method: "POST", body: new Uint8Array(0) });
    request.headers.delete("content-type");
    const { response } = await call(request);
    await expectError(response, 415, "unsupported_media_type");
  });

  it.each([
    ["application/json"],
    ["application/json; charset=utf-8"],
    ["application/json;charset=UTF-8"],
    ["APPLICATION/JSON ;  Charset=Utf-8 "],
  ])("%s は受ける", async (contentType) => {
    const { response } = await call(jsonRequest({ idToken: FAKE_TOKEN }, { headers: { "Content-Type": contentType } }));
    expect(response!.status).toBe(200);
  });
});

describe("本文の大きさ（413）", () => {
  /** 8,192 バイトちょうどの、空白で埋めた JSON */
  function paddedBody(size: number): string {
    const base = JSON.stringify({ idToken: FAKE_TOKEN });
    return base + " ".repeat(size - base.length);
  }

  it("8,192 バイトちょうどは受ける", async () => {
    const { response } = await call(jsonRequest(paddedBody(8192)));
    expect(response!.status).toBe(200);
  });

  it("8,193 バイトは 413（Content-Length が無くても、読んだ量で止める）", async () => {
    const { response, verifyCalls } = await call(jsonRequest(paddedBody(8193)));
    await expectError(response, 413, "too_large");
    expect(verifyCalls).toHaveLength(0);
  });

  it("Content-Length が 8,192 を超えていたら、本文を読まずに 413", async () => {
    let pulled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled = true;
        controller.enqueue(new TextEncoder().encode("{}"));
        controller.close();
      },
    }, { highWaterMark: 0 }); // 先読みしない（読みに行ったときだけ pull が呼ばれる）
    const request = new Request(`${SITE}/auth/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": "8193" },
      body,
      // @ts-expect-error Workers の Request は duplex の指定が要らない（型には無い）
      duplex: "half",
    });
    const { response } = await call(request);
    await expectError(response, 413, "too_large");
    expect(pulled).toBe(false);
  });

  it("Content-Length が小さく偽られていても、読んだ量が 8,192 を超えたら 413（ストリームで止める）", async () => {
    const chunk = new TextEncoder().encode(" ".repeat(4096));
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        // 終わりなく送り続ける。止めずに読み切ろうとすると、このテストは終わらない
        sent += 1;
        controller.enqueue(chunk);
      },
    });
    const request = new Request(`${SITE}/auth/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": "10" },
      body,
      // @ts-expect-error Workers の Request は duplex の指定が要らない（型には無い）
      duplex: "half",
    });
    const { response } = await call(request);
    await expectError(response, 413, "too_large");
    expect(sent).toBeLessThan(10);
  });
});

describe("本文の形（400）", () => {
  it.each([
    ["JSON でない", "not json"],
    ["空の本文", ""],
    ["配列", "[]"],
    ["文字列", '"abc"'],
    ["null", "null"],
    ["数", "1"],
    ["idToken が無い", "{}"],
    ["idToken が空の文字列", '{"idToken":""}'],
    ["idToken が数", '{"idToken":1}'],
    ["idToken が null", '{"idToken":null}'],
    ["idToken が配列", '{"idToken":["a"]}'],
    ["returnTo が数", '{"idToken":"a","returnTo":1}'],
    ["returnTo が null", '{"idToken":"a","returnTo":null}'],
    ["returnTo がオブジェクト", '{"idToken":"a","returnTo":{}}'],
  ])("%s は 400 で、確かめの関数を呼ばない", async (_name, body) => {
    const { response, verifyCalls, logs } = await call(jsonRequest(body));
    await expectError(response, 400, "bad_request");
    expect(verifyCalls).toHaveLength(0);
    expect(logs).toEqual([]);
  });

  it("UTF-8 として読めない本文は 400", async () => {
    const request = new Request(`${SITE}/auth/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: new Uint8Array([0x7b, 0x22, 0xff, 0xfe, 0x22, 0x7d]),
    });
    const { response } = await call(request);
    await expectError(response, 400, "bad_request");
  });

  it("ほかのキーは無視する", async () => {
    const { response, verifyCalls } = await call(jsonRequest({ idToken: FAKE_TOKEN, returnTo: "/", email: "x", extra: 1 }));
    expect(response!.status).toBe(200);
    expect(verifyCalls).toHaveLength(1);
  });
});

describe("トークンの確かめの失敗", () => {
  const CODES: IdTokenErrorCode[] = [
    "malformed",
    "unsupported_alg",
    "unknown_kid",
    "bad_signature",
    "expired",
    "claim_invalid",
    "not_google",
    "stale_login",
  ];

  it.each(CODES)("%s は 401 で、理由のコードだけを返し、D1 を変えない", async (code) => {
    const { response, logs, errors } = await call(jsonRequest({ idToken: FAKE_TOKEN }), { result: new IdTokenError(code) });
    await expectError(response, 401, code);
    expect(await sessionCount()).toBe(0);
    expect(logs).toEqual([JSON.stringify({ type: "auth", event: "login_failed", reason: code, via: "firebase" })]);
    expect(errors).toEqual([]);
  });

  it("公開鍵が取れないとき（keys_unavailable）は 503", async () => {
    const { response, logs, errors } = await call(jsonRequest({ idToken: FAKE_TOKEN }), { result: new IdTokenError("keys_unavailable") });
    await expectError(response, 503, "keys_unavailable");
    expect(logs).toEqual([JSON.stringify({ type: "auth", event: "login_failed", reason: "keys_unavailable", via: "firebase" })]);
    expect(errors).toEqual([]);
  });

  it("IdTokenError でない例外は 500 server_error で、auth の行を出さず、エラーの文も出さない", async () => {
    const { response, logs, errors } = await call(jsonRequest({ idToken: FAKE_TOKEN }), {
      result: new Error(`unexpected for ${NEW_SUB}`),
    });
    await expectError(response, 500, "server_error");
    expect(logs).toEqual([]);
    expect(errors).toHaveLength(1);
    expect(JSON.parse(errors[0]!)).toEqual({ type: "error", path: "/auth/session", status: 500, name: "Error" });
    expect(errors[0]).not.toContain(NEW_SUB);
  });

  it("確かめの関数に、トークン・プロジェクトの ID・今の時刻を渡す", async () => {
    const { verifyCalls } = await call(jsonRequest({ idToken: FAKE_TOKEN }));
    expect(verifyCalls).toHaveLength(1);
    const [token, params] = verifyCalls[0]!;
    expect(token).toBe(FAKE_TOKEN);
    expect(params.projectId).toBe(FIREBASE.projectId);
    expect(params.now).toEqual(NOW);
  });
});

describe("名前の無い新しい人（no_name）", () => {
  it("401 no_name。ユーザーもセッションも作らない", async () => {
    const usersBefore = await userCount();
    const { response, logs } = await call(jsonRequest({ idToken: FAKE_TOKEN }), { result: identity(NEW_SUB, null) });
    await expectError(response, 401, "no_name");
    expect(await userCount()).toBe(usersBefore);
    expect(await sessionCount()).toBe(0);
    expect(logs).toEqual([JSON.stringify({ type: "auth", event: "login_failed", reason: "no_name", via: "firebase" })]);
  });

  it("名前の無い旧ユーザーはログインできる", async () => {
    const { response } = await call(jsonRequest({ idToken: FAKE_TOKEN }), { result: identity(LEGACY_SUB, null) });
    expect(response!.status).toBe(200);
  });
});

describe("D1 の失敗（500）", () => {
  it("batch の失敗は 500 server_error。type: error の行を1行出し、D1 のエラーの文は出さない。auth の行は出さない", async () => {
    const message = `D1_ERROR: UNIQUE constraint failed: users.google_sub (${NEW_SUB})`;
    const failingDb = {
      prepare: env.DB.prepare.bind(env.DB),
      batch: async () => {
        throw new Error(message);
      },
    } as unknown as SessionRouteOptions["db"];
    const { response, logs, errors } = await call(jsonRequest({ idToken: FAKE_TOKEN }), {
      db: failingDb,
      result: identity(NEW_SUB, "合成の名前"),
    });
    await expectError(response, 500, "server_error");
    expect(logs).toEqual([]);
    expect(errors).toHaveLength(1);
    expect(JSON.parse(errors[0]!)).toEqual({ type: "error", path: "/auth/session", status: 500, name: "Error" });
    expect(errors[0]).not.toContain("UNIQUE");
    expect(errors[0]).not.toContain(NEW_SUB);
  });
});

describe("成功（200）", () => {
  it("旧ユーザー: 200 { redirectTo }、Set-Cookie が2つ（セッションとフラッシュ）、no-store、auth の行", async () => {
    const { response, logs, errors } = await call(jsonRequest({ idToken: FAKE_TOKEN, returnTo: "/izakayas?tag=1&locale=en" }, { path: "/auth/session?locale=en" }));
    expect(response!.status).toBe(200);
    expect(response!.headers.get("cache-control")).toBe("no-store");
    expect(response!.headers.get("content-type")).toBe("application/json");
    expect(await response!.json()).toEqual({ redirectTo: "/izakayas?tag=1&locale=en" });

    const cookies = response!.headers.getSetCookie();
    expect(cookies).toHaveLength(2);
    expect(cookies[0]).toMatch(/^__Host-session=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000$/);
    expect(cookies[1]).toBe("flash=success:oauth_login_success; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60");

    // D1: 旧ユーザーの番号（1）のセッションが1つ。ID のハッシュだけが入る
    const sessionId = /^__Host-session=([^;]+)/.exec(cookies[0]!)![1]!;
    const rows = (await env.DB.prepare(`SELECT "id_hash", "user_id" FROM "sessions"`).all<{ id_hash: string; user_id: number }>()).results;
    expect(rows).toEqual([{ id_hash: await hashSessionId(sessionId), user_id: 1 }]);

    expect(logs).toEqual([JSON.stringify({ type: "auth", event: "login", newUser: false, via: "firebase" })]);
    expect(errors).toEqual([]);
  });

  it("新しい人: ユーザーを作り、newUser: true の行を出す", async () => {
    const usersBefore = await userCount();
    const { response, logs } = await call(jsonRequest({ idToken: FAKE_TOKEN }), { result: identity(NEW_SUB, "新しい合成ユーザー") });
    expect(response!.status).toBe(200);
    expect(await userCount()).toBe(usersBefore + 1);
    expect(logs).toEqual([JSON.stringify({ type: "auth", event: "login", newUser: true, via: "firebase" })]);
  });

  it.each([
    ["戻り先が無い", undefined, "/auth/session?locale=en", "/?locale=en"],
    ["戻り先が無く、?locale= も無い", undefined, "/auth/session", "/?locale=ja"],
    ["外のサイト", "https://evil.example/", "/auth/session?locale=en", "/?locale=en"],
    ["//で始まる", "//evil.example/x", "/auth/session?locale=en", "/?locale=en"],
    ["内部の口（/login）", "/login?locale=en", "/auth/session?locale=en", "/?locale=en"],
    ["内部の口（/__/auth/handler）", "/__/auth/handler", "/auth/session", "/?locale=ja"],
    ["不正な ?locale=（ja にする）", "javascript:alert(1)", "/auth/session?locale=fr", "/?locale=ja"],
    ["サイトの中のパス", "/profile?locale=en", "/auth/session?locale=en", "/profile?locale=en"],
  ])("戻り先: %s", async (_name, returnTo, path, expected) => {
    const body = returnTo === undefined ? { idToken: FAKE_TOKEN } : { idToken: FAKE_TOKEN, returnTo };
    const { response } = await call(jsonRequest(body, { path }));
    expect(response!.status).toBe(200);
    expect(await response!.json()).toEqual({ redirectTo: expected });
  });

  it("前のセッションの Cookie の行が消え、新しい行ができる", async () => {
    const previous = generateSessionId();
    await env.DB.prepare(`INSERT INTO "sessions" ("id_hash", "user_id", "created_at", "expires_at") VALUES (?, ?, ?, ?)`)
      .bind(await hashSessionId(previous), 2, toDbDateTime(NOW), toDbDateTime(new Date(NOW.getTime() + 86_400_000)))
      .run();
    // ほかの人のセッションは残る
    const other = generateSessionId();
    await env.DB.prepare(`INSERT INTO "sessions" ("id_hash", "user_id", "created_at", "expires_at") VALUES (?, ?, ?, ?)`)
      .bind(await hashSessionId(other), 3, toDbDateTime(NOW), toDbDateTime(new Date(NOW.getTime() + 86_400_000)))
      .run();

    const { response } = await call(jsonRequest({ idToken: FAKE_TOKEN }, { headers: { Cookie: `__Host-session=${previous}` } }));
    expect(response!.status).toBe(200);
    const hashes = (await env.DB.prepare(`SELECT "id_hash" FROM "sessions"`).all<{ id_hash: string }>()).results.map((r) => r.id_hash);
    expect(hashes).toHaveLength(2);
    expect(hashes).not.toContain(await hashSessionId(previous));
    expect(hashes).toContain(await hashSessionId(other));
  });

  it("形の違う前の Cookie は無視する（ログインは成功する）", async () => {
    const { response } = await call(jsonRequest({ idToken: FAKE_TOKEN }, { headers: { Cookie: "__Host-session=short" } }));
    expect(response!.status).toBe(200);
    expect(await sessionCount()).toBe(1);
  });
});
