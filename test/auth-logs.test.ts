// ログのテスト（specs/003-auth-mypage の contracts/logs-and-jobs.md、FR-003・FR-026・SC-005、tasks.md T031）。
// - type: "auth" の行の形
// - 入口・セッションを作る口・中継を通した要求のログに、トークン・セッション ID・Google アカウントの ID・メールアドレスの形が無い
// - 中継の要求で、ログの関数が1回も呼ばれない
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildAuthLog, formatAuthLog } from "../app/lib/auth/auth-log.server";
import { IdTokenError } from "../app/lib/auth/verify-id-token.server";
import { handleRequest, type HandleRequestOptions } from "../workers/handler";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";

const SITE = "https://nishinari.example";
const NOW = new Date("2026-12-06T03:00:00.000Z");
const SECRET_SUB = "900000000000000777";
const SECRET_NAME = "合成の名前ログ確認";
// 3つの部分の形の、合成のトークン（本物ではない）
const FAKE_TOKEN = "eyJzeW50aGV0aWMiOiJoZWFkZXIifQ.eyJzeW50aGV0aWMiOiJwYXlsb2FkIn0.c3ludGhldGljLXNpZw";
const FIREBASE_ENV = {
  FIREBASE_PROJECT_ID: "synthetic-project",
  FIREBASE_AUTH_DOMAIN: "synthetic-project.firebaseapp.example",
  FIREBASE_API_KEY: "synthetic-api-key",
};

describe("buildAuthLog・formatAuthLog（type: auth の行の形）", () => {
  it("login", () => {
    expect(formatAuthLog(buildAuthLog({ event: "login", newUser: false, via: "firebase" }))).toBe(
      '{"type":"auth","event":"login","newUser":false,"via":"firebase"}',
    );
    expect(formatAuthLog(buildAuthLog({ event: "login", newUser: true, via: "e2e" }))).toBe(
      '{"type":"auth","event":"login","newUser":true,"via":"e2e"}',
    );
  });

  it("login_failed", () => {
    expect(formatAuthLog(buildAuthLog({ event: "login_failed", reason: "stale_login", via: "firebase" }))).toBe(
      '{"type":"auth","event":"login_failed","reason":"stale_login","via":"firebase"}',
    );
    expect(formatAuthLog(buildAuthLog({ event: "login_failed", reason: "no_name", via: "firebase" }))).toBe(
      '{"type":"auth","event":"login_failed","reason":"no_name","via":"firebase"}',
    );
  });

  it("logout（US2 が使う）", () => {
    expect(formatAuthLog(buildAuthLog({ event: "logout", hadSession: true }))).toBe('{"type":"auth","event":"logout","hadSession":true}');
    expect(formatAuthLog(buildAuthLog({ event: "logout", hadSession: false }))).toBe('{"type":"auth","event":"logout","hadSession":false}');
  });

  it("入力に余計な項目があっても、決まった項目だけを出す", () => {
    const input = { event: "login", newUser: false, via: "firebase", googleSub: SECRET_SUB, name: SECRET_NAME, email: "x@example.com" } as const;
    const line = formatAuthLog(buildAuthLog(input));
    expect(line).not.toContain(SECRET_SUB);
    expect(line).not.toContain(SECRET_NAME);
    expect(line).not.toContain("@");
  });
});

/** 集めたログの全部の文字列に、出してはいけない形が無いことを確かめる */
function expectNoSecrets(lines: string[], secrets: string[]) {
  const all = lines.join("\n");
  for (const secret of secrets) expect(all, `ログに ${secret} が入っている`).not.toContain(secret);
  expect(all).not.toMatch(/eyJ[\w-]+\.[\w-]+\.[\w-]+/); // 3つの部分のトークンの形
  expect(all).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/); // メールアドレスの形
  expect(all).not.toMatch(/__Host-session/);
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(NOW), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

afterEach(() => {
  vi.restoreAllMocks();
});

type Verify = NonNullable<NonNullable<HandleRequestOptions["sessionRoute"]>["verify"]>;

/** 入口を通して呼び、要求のログ・失敗のログ・console に出た行を全部集める */
async function viaHandler(request: Request, options: { verify?: Verify; db?: HandleRequestOptions["env"]["DB"]; firebase?: boolean } = {}) {
  const requestLogs: string[] = [];
  const errorLogs: string[] = [];
  const consoleLines: string[] = [];
  for (const name of ["log", "error", "warn", "info", "debug"] as const) {
    vi.spyOn(console, name).mockImplementation((...args: unknown[]) => {
      consoleLines.push(args.map(String).join(" "));
    });
  }
  const response = await handleRequest(request, {
    appEnv: "production",
    app: async () => new Response("from app"),
    env: { DB: options.db ?? env.DB, ...(options.firebase === false ? {} : FIREBASE_ENV) },
    sessionRoute: { verify: options.verify, now: () => NOW },
    log: (line) => requestLogs.push(line),
    logError: (line) => errorLogs.push(line),
  });
  return { response, requestLogs, errorLogs, consoleLines };
}

function sessionRequest(init: { origin?: string; body?: unknown; cookie?: string } = {}): Request {
  return new Request(`${SITE}/auth/session?locale=ja`, {
    method: "POST",
    headers: {
      Origin: init.origin ?? SITE,
      "Content-Type": "application/json",
      ...(init.cookie ? { Cookie: init.cookie } : {}),
    },
    body: JSON.stringify(init.body ?? { idToken: FAKE_TOKEN, returnTo: "/?locale=ja" }),
  });
}

const verifyOk: Verify = async () => ({ googleSub: SECRET_SUB, name: SECRET_NAME, authTime: Math.floor(NOW.getTime() / 1000) });

describe("入口を通したログに、出してはいけない値が無い（FR-003・FR-026・SC-005）", () => {
  it("成功: セッション ID・トークン・Google アカウントの ID・名前が無く、auth の行は決まった形", async () => {
    const { response, requestLogs, errorLogs, consoleLines } = await viaHandler(sessionRequest(), { verify: verifyOk });
    expect(response.status).toBe(200);
    const cookies = response.headers.getSetCookie();
    const sessionId = /^__Host-session=([^;]+)/.exec(cookies[0]!)![1]!;

    const all = [...requestLogs, ...errorLogs, ...consoleLines];
    expectNoSecrets(all, [FAKE_TOKEN, sessionId, SECRET_SUB, SECRET_NAME, "synthetic-api-key"]);
    // 要求のログ（入口の 6）と auth の行
    const parsed = all.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(parsed.filter((l) => l["type"] === "request")).toHaveLength(1);
    expect(parsed.filter((l) => l["type"] === "auth")).toEqual([{ type: "auth", event: "login", newUser: true, via: "firebase" }]);
    // 要求のログの path はクエリを含まない
    expect(parsed.find((l) => l["type"] === "request")).toMatchObject({ path: "/auth/session", status: 200 });
  });

  it("401（確かめの失敗）: 理由のコードだけが出る", async () => {
    const verify: Verify = async () => {
      throw new IdTokenError("expired");
    };
    const { response, requestLogs, errorLogs, consoleLines } = await viaHandler(sessionRequest(), { verify });
    expect(response.status).toBe(401);
    const all = [...requestLogs, ...errorLogs, ...consoleLines];
    expectNoSecrets(all, [FAKE_TOKEN, SECRET_SUB]);
    expect(all.map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => l["type"] === "auth")).toEqual([
      { type: "auth", event: "login_failed", reason: "expired", via: "firebase" },
    ]);
  });

  it("確かめの関数が値を含む例外を投げても（500）、その文は出ない", async () => {
    const verify: Verify = async () => {
      throw new Error(`jwt failed for ${SECRET_SUB} ${FAKE_TOKEN} someone@example.com`);
    };
    const { response, requestLogs, errorLogs, consoleLines } = await viaHandler(sessionRequest(), { verify });
    expect(response.status).toBe(500);
    const all = [...requestLogs, ...errorLogs, ...consoleLines];
    expectNoSecrets(all, [FAKE_TOKEN, SECRET_SUB]);
    expect(errorLogs).toHaveLength(1);
  });

  it("D1 の失敗（500）: D1 のエラーの文（Google アカウントの ID を含みうる）は出ない", async () => {
    const db = {
      prepare: env.DB.prepare.bind(env.DB),
      batch: async () => {
        throw new Error(`D1_ERROR: UNIQUE constraint failed: users.google_sub = ${SECRET_SUB}`);
      },
    } as unknown as HandleRequestOptions["env"]["DB"];
    const { response, requestLogs, errorLogs, consoleLines } = await viaHandler(sessionRequest(), { verify: verifyOk, db });
    expect(response.status).toBe(500);
    const all = [...requestLogs, ...errorLogs, ...consoleLines];
    expectNoSecrets(all, [FAKE_TOKEN, SECRET_SUB]);
    expect(all.join("\n")).not.toContain("UNIQUE");
    expect(errorLogs).toHaveLength(1);
    expect(JSON.parse(errorLogs[0]!)).toEqual({ type: "error", path: "/auth/session", status: 500, name: "Error" });
  });

  it("前のセッションの Cookie が付いた要求でも、Cookie の値が出ない", async () => {
    const previous = "A".repeat(43);
    const { requestLogs, errorLogs, consoleLines } = await viaHandler(
      sessionRequest({ cookie: `__Host-session=${previous}; flash=success:x` }),
      { verify: verifyOk },
    );
    expectNoSecrets([...requestLogs, ...errorLogs, ...consoleLines], [previous]);
  });

  it("CSRF の 403・400・415 では auth の行を出さない", async () => {
    const forbidden = await viaHandler(sessionRequest({ origin: "https://evil.example" }), { verify: verifyOk });
    expect(forbidden.response.status).toBe(403);
    const badBody = await viaHandler(sessionRequest({ body: "[]" }), { verify: verifyOk });
    expect(badBody.response.status).toBe(400);
    const wrongType = await viaHandler(
      new Request(`${SITE}/auth/session`, { method: "POST", headers: { Origin: SITE, "Content-Type": "text/plain" }, body: FAKE_TOKEN }),
      { verify: verifyOk },
    );
    expect(wrongType.response.status).toBe(415);
    for (const result of [forbidden, badBody, wrongType]) {
      const all = [...result.requestLogs, ...result.errorLogs, ...result.consoleLines];
      expectNoSecrets(all, [FAKE_TOKEN]);
      expect(all.map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => l["type"] === "auth")).toEqual([]);
    }
  });
});

describe("中継の要求は、ログの関数を1回も呼ばない（R-18）", () => {
  it("成功・405・502 のどれでも、log・logError・console が呼ばれない", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(new Response("handler page"));
    const ok = await viaHandler(new Request(`${SITE}/__/auth/handler?code=synthetic-code&state=synthetic-state`));
    expect(ok.response.status).toBe(200);

    const notAllowed = await viaHandler(
      new Request(`${SITE}/__/auth/handler?code=synthetic-code`, { method: "POST", headers: { Origin: SITE }, body: "a=1" }),
    );
    expect(notAllowed.response.status).toBe(405);

    fetchSpy.mockRejectedValueOnce(new Error("connect failed"));
    const failed = await viaHandler(new Request(`${SITE}/__/auth/handler?code=synthetic-code`));
    expect(failed.response.status).toBe(502);

    for (const result of [ok, notAllowed, failed]) {
      expect(result.requestLogs).toEqual([]);
      expect(result.errorLogs).toEqual([]);
      expect(result.consoleLines).toEqual([]);
    }
  });
});

describe("ログアウトの要求のログに、出してはいけない値が無い（FR-003・FR-026・SC-005、tasks.md T049）", () => {
  const SESSION_ID = "B".repeat(43);

  function logoutRequest(): Request {
    return new Request(`${SITE}/logout?locale=ja`, {
      method: "POST",
      headers: { Origin: SITE, Cookie: `__Host-session=${SESSION_ID}; flash=success:x` },
    });
  }

  it("成功: セッション ID・Cookie の値・Cookie の名前が出ず、auth の行は決まった形", async () => {
    const { response, requestLogs, errorLogs, consoleLines } = await viaHandler(logoutRequest());
    expect(response.status).toBe(303);
    const all = [...requestLogs, ...errorLogs, ...consoleLines];
    expectNoSecrets(all, [SESSION_ID]);
    const parsed = all.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(parsed.filter((l) => l["type"] === "request")).toHaveLength(1);
    expect(parsed.find((l) => l["type"] === "request")).toMatchObject({ path: "/logout", status: 303 });
    expect(parsed.filter((l) => l["type"] === "auth")).toEqual([{ type: "auth", event: "logout", hadSession: false }]);
  });

  it("D1 の失敗: 303 のまま。D1 のエラーの文（セッション ID を含みうる）は出ない", async () => {
    const db = {
      prepare: () => {
        const fail = () => Promise.reject(new Error(`D1_ERROR: SECRET_D1_MESSAGE ${SESSION_ID}`));
        const statement = { bind: () => statement, first: fail, run: fail, all: fail, raw: fail };
        return statement;
      },
      batch: async () => {
        throw new Error(`D1_ERROR: SECRET_D1_MESSAGE ${SESSION_ID}`);
      },
    } as unknown as HandleRequestOptions["env"]["DB"];
    const { response, requestLogs, errorLogs, consoleLines } = await viaHandler(logoutRequest(), { db });
    expect(response.status).toBe(303);
    const all = [...requestLogs, ...errorLogs, ...consoleLines];
    expectNoSecrets(all, [SESSION_ID]);
    expect(all.join("\n")).not.toContain("SECRET_D1_MESSAGE");
    expect(errorLogs).toHaveLength(1);
    expect(JSON.parse(errorLogs[0]!)).toEqual({ type: "error", path: "/logout", status: 500, name: "Error" });
  });
});
