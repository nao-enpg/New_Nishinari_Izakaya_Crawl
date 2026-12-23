// テスト用ログインの口（POST /__e2e/login）のテスト（specs/003-auth-mypage の contracts/test-login.md の「テスト用ログインの口」、research.md R-21、
// FR-028、tasks.md T042）。ローカルの D1（合成データ）で確かめる。口の関数 handleE2eLogin は、APP_ENV を引数で受けるので、4つの環境の値を渡して試す。
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { action, loader } from "../app/routes/e2e-login";
import { handleE2eLogin } from "../app/lib/auth/test-login.server";
import { hashSessionId, generateSessionId } from "../app/lib/auth/session-rules";
import { toDbDateTime } from "../app/lib/db-datetime";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";

const SITE = "https://nishinari.example";
const NOW = new Date("2026-12-06T03:00:00.000Z");
const LEGACY_SUB = "synthetic-user-0001";
const NEW_SUB = "e2e-new-person-0001";
// 目印の値。経路のファイル（app/routes/e2e-login.ts）と同じ値を、文字のまま書く（scripts/test/check-build-artifacts.test.ts が3つのファイルの一致を確かめる）
const MARKER = "e2e-test-login-marker-f479742e20e8901a";

type AppEnv = "local" | "e2e" | "staging" | "production";

function postRequest(body: unknown, init: { path?: string; headers?: Record<string, string>; method?: string } = {}): Request {
  return new Request(`${SITE}${init.path ?? "/__e2e/login"}`, {
    method: init.method ?? "POST",
    headers: { "Content-Type": "application/json", ...init.headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** 口を呼び、auth の行と error の行を集める */
async function call(request: Request, appEnv: AppEnv = "e2e") {
  const logs: string[] = [];
  const errors: string[] = [];
  const response = await handleE2eLogin(request, {
    appEnv,
    marker: MARKER,
    db: env.DB,
    now: () => NOW,
    log: (line) => logs.push(line),
    logError: (line) => errors.push(line),
  });
  return { response, logs, errors };
}

async function sessionCount(): Promise<number> {
  return (await env.DB.prepare(`SELECT COUNT(*) AS n FROM "sessions"`).first<{ n: number }>())!.n;
}

async function userCount(): Promise<number> {
  return (await env.DB.prepare(`SELECT COUNT(*) AS n FROM "users"`).first<{ n: number }>())!.n;
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(NOW), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

async function expectError(response: Response, status: number, error: string): Promise<void> {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("content-type")).toBe("application/json");
  expect(response.headers.get("x-e2e-marker")).toBeNull();
  expect(await response.json()).toEqual({ error });
  expect(response.headers.getSetCookie()).toEqual([]);
}

describe("動く環境（APP_ENV）", () => {
  it("e2e だけで動く（200）", async () => {
    const { response } = await call(postRequest({ googleSub: LEGACY_SUB, marker: MARKER }), "e2e");
    expect(response.status).toBe(200);
  });

  it.each(["local", "staging", "production"] as const)("%s では 404 で、セッションを作らない", async (appEnv) => {
    const before = await sessionCount();
    const { response, logs, errors } = await call(postRequest({ googleSub: LEGACY_SUB, marker: MARKER }), appEnv);
    expect(response.status).toBe(404);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(response.headers.get("x-e2e-marker")).toBeNull();
    expect(await sessionCount()).toBe(before);
    expect(logs).toEqual([]);
    expect(errors).toEqual([]);
  });
});

describe("POST 以外は 404（action は PUT なども受けるため）", () => {
  it.each(["GET", "HEAD", "PUT", "PATCH", "DELETE"])("%s", async (method) => {
    const before = await sessionCount();
    const request = new Request(`${SITE}/__e2e/login`, {
      method,
      ...(method === "GET" || method === "HEAD" ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ googleSub: LEGACY_SUB, marker: MARKER }) }),
    });
    const { response } = await call(request);
    expect(response.status).toBe(404);
    expect(await sessionCount()).toBe(before);
  });
});

describe("本文の形（400）", () => {
  it.each([
    ["JSON でない", "not json"],
    ["空の本文", ""],
    ["配列", "[]"],
    ["null", "null"],
    ["googleSub が無い", { marker: MARKER }],
    ["googleSub が数", { googleSub: 123, marker: MARKER }],
    ["googleSub が空", { googleSub: "", marker: MARKER }],
    ["googleSub が 65 文字", { googleSub: "a".repeat(65), marker: MARKER }],
    ["googleSub に大文字", { googleSub: "Synthetic-User", marker: MARKER }],
    ["googleSub に空白", { googleSub: "synthetic user", marker: MARKER }],
    ["googleSub に下線", { googleSub: "synthetic_user", marker: MARKER }],
    ["googleSub に記号", { googleSub: "a'; DROP TABLE users;--", marker: MARKER }],
    ["googleSub の末尾に改行", { googleSub: "abc\n", marker: MARKER }],
    ["name が数", { googleSub: NEW_SUB, name: 1, marker: MARKER }],
    ["marker が無い", { googleSub: LEGACY_SUB }],
    ["marker が数", { googleSub: LEGACY_SUB, marker: 1 }],
    ["marker が違う", { googleSub: LEGACY_SUB, marker: "e2e-test-login-marker-0000000000000000" }],
    ["marker が空", { googleSub: LEGACY_SUB, marker: "" }],
    ["returnTo が数", { googleSub: LEGACY_SUB, marker: MARKER, returnTo: 1 }],
  ])("%s", async (_name, body) => {
    const sessions = await sessionCount();
    const users = await userCount();
    const { response, logs, errors } = await call(postRequest(body));
    await expectError(response, 400, "bad_request");
    expect(await sessionCount()).toBe(sessions);
    expect(await userCount()).toBe(users);
    expect(logs).toEqual([]);
    expect(errors).toEqual([]);
  });

  it.each(["0", "a", "abc-123", "synthetic-user-0001", "9".repeat(64), "123456789012345678901"])("googleSub %j は受ける", async (googleSub) => {
    const { response } = await call(postRequest({ googleSub, name: "合成の名前", marker: MARKER }));
    expect(response.status).toBe(200);
  });
});

describe("成功（200）", () => {
  it("旧ユーザー: 200 { redirectTo }、Set-Cookie が2つ、no-store、x-e2e-marker、auth の行（via: e2e）", async () => {
    const { response, logs, errors } = await call(
      postRequest({ googleSub: LEGACY_SUB, marker: MARKER, returnTo: "/contact?locale=en" }, { path: "/__e2e/login?locale=en" }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("x-e2e-marker")).toBe(MARKER);
    expect(await response.json()).toEqual({ redirectTo: "/contact?locale=en" });

    const cookies = response.headers.getSetCookie();
    expect(cookies).toHaveLength(2);
    expect(cookies[0]).toMatch(/^__Host-session=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000$/);
    expect(cookies[1]).toBe("flash=success:oauth_login_success; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60");

    // D1: 旧ユーザーの番号（1）のセッションが1つ。ID のハッシュだけが入る
    const sessionId = /^__Host-session=([^;]+)/.exec(cookies[0]!)![1]!;
    const rows = (await env.DB.prepare(`SELECT "id_hash", "user_id" FROM "sessions"`).all<{ id_hash: string; user_id: number }>()).results;
    expect(rows).toEqual([{ id_hash: await hashSessionId(sessionId), user_id: 1 }]);

    expect(logs).toEqual([JSON.stringify({ type: "auth", event: "login", newUser: false, via: "e2e" })]);
    expect(errors).toEqual([]);
  });

  it("旧ユーザーの名前は変えない（name を送っても）", async () => {
    const before = await env.DB.prepare(`SELECT "name" FROM "users" WHERE "google_sub" = ?`).bind(LEGACY_SUB).first<{ name: string }>();
    await call(postRequest({ googleSub: LEGACY_SUB, name: "別の名前", marker: MARKER }));
    const after = await env.DB.prepare(`SELECT "name" FROM "users" WHERE "google_sub" = ?`).bind(LEGACY_SUB).first<{ name: string }>();
    expect(after).toEqual(before);
  });

  it("新しい人: 名前があればユーザーを作り、newUser: true の行を出す（名前の前後の空白は除く）", async () => {
    const users = await userCount();
    const { response, logs } = await call(postRequest({ googleSub: NEW_SUB, name: "  新しい合成ユーザー  ", marker: MARKER }));
    expect(response.status).toBe(200);
    expect(await userCount()).toBe(users + 1);
    const row = await env.DB.prepare(`SELECT "name" FROM "users" WHERE "google_sub" = ?`).bind(NEW_SUB).first<{ name: string }>();
    expect(row).toEqual({ name: "新しい合成ユーザー" });
    expect(logs).toEqual([JSON.stringify({ type: "auth", event: "login", newUser: true, via: "e2e" })]);
  });

  it.each([
    ["戻り先が無く、?locale=en", undefined, "/__e2e/login?locale=en", "/?locale=en"],
    ["戻り先が無く、?locale= も無い", undefined, "/__e2e/login", "/?locale=ja"],
    ["外のサイト", "https://evil.example/", "/__e2e/login?locale=en", "/?locale=en"],
    ["//で始まる", "//evil.example/x", "/__e2e/login?locale=en", "/?locale=en"],
    ["内部の口（/login）", "/login?locale=en", "/__e2e/login?locale=en", "/?locale=en"],
    ["テスト用ログインの口の下", "/__e2e/server-error", "/__e2e/login?locale=en", "/?locale=en"],
    ["不正な ?locale=（ja にする）", "javascript:alert(1)", "/__e2e/login?locale=fr", "/?locale=ja"],
    ["サイトの中のパス", "/contact?locale=en", "/__e2e/login?locale=en", "/contact?locale=en"],
  ])("戻り先: %s", async (_name, returnTo, path, expected) => {
    const body = returnTo === undefined ? { googleSub: LEGACY_SUB, marker: MARKER } : { googleSub: LEGACY_SUB, marker: MARKER, returnTo };
    const { response } = await call(postRequest(body, { path }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ redirectTo: expected });
  });

  it("前のセッションの Cookie の行が消え、新しい行ができる。ほかの人の行は残る", async () => {
    const previous = generateSessionId();
    const later = toDbDateTime(new Date(NOW.getTime() + 86_400_000));
    await env.DB.prepare(`INSERT INTO "sessions" ("id_hash", "user_id", "created_at", "expires_at") VALUES (?, ?, ?, ?)`)
      .bind(await hashSessionId(previous), 2, toDbDateTime(NOW), later)
      .run();
    const other = generateSessionId();
    await env.DB.prepare(`INSERT INTO "sessions" ("id_hash", "user_id", "created_at", "expires_at") VALUES (?, ?, ?, ?)`)
      .bind(await hashSessionId(other), 3, toDbDateTime(NOW), later)
      .run();

    const { response } = await call(postRequest({ googleSub: LEGACY_SUB, marker: MARKER }, { headers: { Cookie: `__Host-session=${previous}` } }));
    expect(response.status).toBe(200);
    const hashes = (await env.DB.prepare(`SELECT "id_hash" FROM "sessions"`).all<{ id_hash: string }>()).results.map((r) => r.id_hash);
    expect(hashes).toHaveLength(2);
    expect(hashes).not.toContain(await hashSessionId(previous));
    expect(hashes).toContain(await hashSessionId(other));
  });
});

describe("名前の無い新しい人（401 no_name）", () => {
  it.each([["name が無い", undefined], ["name が空", ""], ["name が空白だけ", "   "]])("%s: 何も残らない", async (_label, name) => {
    const users = await userCount();
    const sessions = await sessionCount();
    const body = name === undefined ? { googleSub: NEW_SUB, marker: MARKER } : { googleSub: NEW_SUB, name, marker: MARKER };
    const { response, logs, errors } = await call(postRequest(body));
    await expectError(response, 401, "no_name");
    expect(await userCount()).toBe(users);
    expect(await sessionCount()).toBe(sessions);
    expect(logs).toEqual([JSON.stringify({ type: "auth", event: "login_failed", reason: "no_name", via: "e2e" })]);
    expect(errors).toEqual([]);
  });

  it("旧ユーザーは、名前が無くてもログインできる", async () => {
    const { response } = await call(postRequest({ googleSub: LEGACY_SUB, marker: MARKER }));
    expect(response.status).toBe(200);
  });
});

describe("D1 の失敗（500）", () => {
  it("500 server_error。Google アカウントの ID を含むエラーの文を出さない詳細の無い行だけを出す", async () => {
    const failing = {
      prepare: () => {
        throw new Error(`D1 の失敗 ${LEGACY_SUB}`);
      },
      batch: async () => {
        throw new Error(`D1 の失敗 ${LEGACY_SUB}`);
      },
    } as unknown as D1Database;
    const logs: string[] = [];
    const errors: string[] = [];
    const response = await handleE2eLogin(postRequest({ googleSub: LEGACY_SUB, marker: MARKER }), {
      appEnv: "e2e",
      marker: MARKER,
      db: failing,
      now: () => NOW,
      log: (line) => logs.push(line),
      logError: (line) => errors.push(line),
    });
    await expectError(response, 500, "server_error");
    expect(logs).toEqual([]);
    expect(errors).toEqual([JSON.stringify({ type: "error", path: "/__e2e/login", status: 500, name: "Error" })]);
    expect(errors.join("")).not.toContain(LEGACY_SUB);
  });
});

// 経路の action と loader（APP_ENV は、テストの設定（wrangler.jsonc の最上位）で local。e2e でない環境では、どちらも 404 を投げる）
describe("経路（app/routes/e2e-login.ts）の action と loader", () => {
  async function thrownStatus(run: () => unknown): Promise<number | null> {
    try {
      await run();
    } catch (error) {
      return error instanceof Response ? error.status : null;
    }
    return null;
  }

  it("loader は、いつも 404 を投げる", async () => {
    expect(await thrownStatus(() => loader())).toBe(404);
  });

  it("action は、APP_ENV が e2e でない環境では 404 を投げ、セッションを作らない", async () => {
    expect(env.APP_ENV).not.toBe("e2e");
    const before = await sessionCount();
    const status = await thrownStatus(() => action({ request: postRequest({ googleSub: LEGACY_SUB, marker: MARKER }) }));
    expect(status).toBe(404);
    expect(await sessionCount()).toBe(before);
  });
});
