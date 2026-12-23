// root の middleware（セッション → フラッシュ）のテスト（specs/003-auth-mypage の research.md R-04、contracts/session.md の
// 「同じ名前の Set-Cookie を重ねない」、contracts/http.md の「ログイン中の応答のキャッシュ」）。
// middleware の関数を直接呼び、next() を差し替える。D1 はローカル（合成データ）。

import { env } from "cloudflare:workers";
import { createRequestHandler, RouterContextProvider, type ServerBuild } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { requireUser } from "../app/lib/auth/require-user.server";
import { userContext } from "../app/lib/auth/user-context";
import { createSessionMiddleware } from "../app/lib/auth/session-middleware.server";
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  generateSessionId,
  hashSessionId,
  serializeSessionCookie,
} from "../app/lib/auth/session-rules";
import { toDbDateTime } from "../app/lib/db-datetime";
import { flashContext } from "../app/lib/flash-context";
import { createFlashMiddleware } from "../app/lib/flash-middleware.server";
import { clearFlashCookie, serializeFlash } from "../app/lib/flash.server";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";

const NOW = new Date("2026-12-06T03:00:00.000Z");
const DAY = 86_400_000;
const FLASH_KEYS = ["logout", "login"] as const;

async function insertSession(userId: number, expiresInMs: number): Promise<string> {
  const sessionId = generateSessionId();
  await env.DB.prepare(`INSERT INTO "sessions" ("id_hash", "user_id", "created_at", "expires_at") VALUES (?, ?, ?, ?)`)
    .bind(await hashSessionId(sessionId), userId, toDbDateTime(NOW), toDbDateTime(new Date(NOW.getTime() + expiresInMs)))
    .run();
  return sessionId;
}

function request(cookie?: string): Request {
  return new Request("https://example.com/profile?locale=en", { headers: cookie ? { cookie } : {} });
}

function sessionMiddleware(logs: string[] = []) {
  return createSessionMiddleware({ getDb: () => env.DB, now: () => NOW, log: (line) => logs.push(line) });
}

type Args = { request: Request; params: Record<string, never>; context: RouterContextProvider };
function args(req: Request): Args {
  return { request: req, params: {}, context: new RouterContextProvider() };
}

/** next() の代わり。既定の応答に、与えた Set-Cookie と見出しを付ける */
function nextWith(init: { setCookies?: string[]; headers?: Record<string, string> } = {}) {
  let calls = 0;
  const next = async () => {
    calls += 1;
    const headers = new Headers(init.headers);
    for (const cookie of init.setCookies ?? []) headers.append("Set-Cookie", cookie);
    return new Response("body", { status: 200, headers });
  };
  return { next, calls: () => calls };
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(NOW), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

describe("セッションの middleware", () => {
  it("ログイン中なら userContext にユーザー（番号と名前）が入り、next() を呼び、応答に Cache-Control: private, no-store が付く", async () => {
    const sessionId = await insertSession(2, 30 * DAY);
    const a = args(request(`${SESSION_COOKIE_NAME}=${sessionId}`));
    const { next, calls } = nextWith();
    const response = await sessionMiddleware()(a, next);
    expect(a.context.get(userContext)).toEqual({ id: 2, name: "合成ユーザー2" });
    expect(calls()).toBe(1);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    // 延長は要らないので、Cookie は触らない
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("応答に Cache-Control が既にあれば変えない", async () => {
    const sessionId = await insertSession(1, 30 * DAY);
    const a = args(request(`${SESSION_COOKIE_NAME}=${sessionId}`));
    const response = await sessionMiddleware()(a, nextWith({ headers: { "Cache-Control": "public, max-age=60" } }).next);
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");
  });

  it("Cookie が無い訪問者: userContext は null、Cache-Control も Set-Cookie も足さず、D1 に問い合わせない", async () => {
    let prepares = 0;
    const middleware = createSessionMiddleware({
      getDb: () => ({
        prepare: (query: string) => {
          prepares += 1;
          return env.DB.prepare(query);
        },
      }),
      now: () => NOW,
    });
    const a = args(request());
    const response = await middleware(a, nextWith().next);
    expect(a.context.get(userContext)).toBeNull();
    expect(response.headers.get("Cache-Control")).toBeNull();
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(prepares).toBe(0);
  });

  it("無効な Cookie: userContext は null、Cache-Control は足さず、Cookie を消す", async () => {
    for (const cookie of [`${SESSION_COOKIE_NAME}=short`, `${SESSION_COOKIE_NAME}=${generateSessionId()}`]) {
      const a = args(request(cookie));
      const response = await sessionMiddleware()(a, nextWith().next);
      expect(a.context.get(userContext)).toBeNull();
      expect(response.headers.get("Cache-Control")).toBeNull();
      expect(response.headers.getSetCookie()).toEqual([clearSessionCookie()]);
    }
  });

  it("延長が要るセッション: 同じ ID の Cookie を付け直す", async () => {
    const sessionId = await insertSession(3, 5 * DAY);
    const response = await sessionMiddleware()(args(request(`${SESSION_COOKIE_NAME}=${sessionId}`)), nextWith().next);
    expect(response.headers.getSetCookie()).toEqual([serializeSessionCookie(sessionId)]);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("同じ名前の Set-Cookie を重ねない: next() の応答が __Host-session を既に持っていれば、延長の Cookie も、消す Cookie も足さない", async () => {
    // 延長が要るセッション
    const sessionId = await insertSession(3, 5 * DAY);
    const existing = serializeSessionCookie(generateSessionId());
    const extended = await sessionMiddleware()(args(request(`${SESSION_COOKIE_NAME}=${sessionId}`)), nextWith({ setCookies: [existing] }).next);
    expect(extended.headers.getSetCookie()).toEqual([existing]);

    // 無効な Cookie（消す）
    const cleared = await sessionMiddleware()(args(request(`${SESSION_COOKIE_NAME}=short`)), nextWith({ setCookies: [existing] }).next);
    expect(cleared.headers.getSetCookie()).toEqual([existing]);
  });

  it("名前が前方一致するだけの Set-Cookie（__Host-session2 など）は、同じ名前とみなさず、足す", async () => {
    const sessionId = await insertSession(3, 5 * DAY);
    const other = "__Host-session2=x; Path=/";
    const response = await sessionMiddleware()(args(request(`${SESSION_COOKIE_NAME}=${sessionId}`)), nextWith({ setCookies: [other] }).next);
    expect(response.headers.getSetCookie()).toEqual([other, serializeSessionCookie(sessionId)]);
  });

  it("読み取りの失敗（D1 の一時の失敗）: 要求は失敗にならず、userContext は null、Cookie は消さず、D1 のエラーの文はログに出ない", async () => {
    const sessionId = await insertSession(1, 30 * DAY);
    const logs: string[] = [];
    const middleware = createSessionMiddleware({
      getDb: () => ({
        prepare: () => {
          throw new Error("D1_ERROR: SECRET_D1_MESSAGE");
        },
      }),
      now: () => NOW,
      log: (line) => logs.push(line),
    });
    const a = args(request(`${SESSION_COOKIE_NAME}=${sessionId}`));
    const { next, calls } = nextWith();
    const response = await middleware(a, next);
    expect(response.status).toBe(200);
    expect(calls()).toBe(1);
    expect(a.context.get(userContext)).toBeNull();
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(logs).toHaveLength(1);
    expect(logs[0]).not.toContain("SECRET_D1_MESSAGE");
    expect(logs[0]).not.toContain(sessionId);
  });
});

describe("フラッシュの middleware（F1 の middleware を移したもの）", () => {
  const middleware = createFlashMiddleware({ allowedKeys: FLASH_KEYS });

  it("読んでいないフラッシュがあれば、context に入れ、応答で Cookie を消す", async () => {
    const a = args(request(serializeFlash({ type: "success", key: "logout" }).split(";")[0]!));
    const response = await middleware(a, nextWith().next);
    expect(a.context.get(flashContext)).toEqual({ type: "success", key: "logout" });
    expect(response.headers.getSetCookie()).toEqual([clearFlashCookie()]);
  });

  it("壊れた値は、出さないが、消す", async () => {
    const a = args(request("flash=bad"));
    const response = await middleware(a, nextWith().next);
    expect(a.context.get(flashContext)).toBeNull();
    expect(response.headers.getSetCookie()).toEqual([clearFlashCookie()]);
  });

  it("Cookie が無ければ、何も足さない", async () => {
    const a = args(request());
    const response = await middleware(a, nextWith().next);
    expect(a.context.get(flashContext)).toBeNull();
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("同じ名前の Set-Cookie を重ねない: next() の応答が flash を既に持っていれば（成功の知らせ）、消す Cookie を足さない", async () => {
    const success = serializeFlash({ type: "success", key: "login" });
    const response = await middleware(args(request("flash=notice:logout")), nextWith({ setCookies: [success] }).next);
    expect(response.headers.getSetCookie()).toEqual([success]);
  });

  it("名前が前方一致するだけの Set-Cookie（flashy など）は、同じ名前とみなさず、足す", async () => {
    const response = await middleware(args(request("flash=notice:logout")), nextWith({ setCookies: ["flashy=1; Path=/"] }).next);
    expect(response.headers.getSetCookie()).toEqual(["flashy=1; Path=/", clearFlashCookie()]);
  });

  it("既定の許す文言のキー（辞書の flash.messages）で動く", async () => {
    const a = args(request("flash=success:no_such_key"));
    const response = await createFlashMiddleware()(a, nextWith().next);
    expect(a.context.get(flashContext)).toBeNull();
    expect(response.headers.getSetCookie()).toEqual([clearFlashCookie()]);
  });
});

describe("セッション → フラッシュの順に並べたとき（root.tsx と同じ並べ方）", () => {
  it("延長の Cookie と、読んでいないフラッシュの消す Cookie が、1つずつ付く。成功のフラッシュが既にあれば、消す Cookie は付かない", async () => {
    const sessionId = await insertSession(1, 5 * DAY);
    const flash = createFlashMiddleware({ allowedKeys: FLASH_KEYS });
    const session = sessionMiddleware();
    const cookie = `${SESSION_COOKIE_NAME}=${sessionId}; flash=notice:logout`;

    const a = args(request(cookie));
    const response = await session(a, () => flash(a, nextWith().next));
    expect(a.context.get(userContext)).toEqual({ id: 1, name: "合成ユーザー1" });
    expect(a.context.get(flashContext)).toEqual({ type: "notice", key: "logout" });
    expect(response.headers.getSetCookie().sort()).toEqual([clearFlashCookie(), serializeSessionCookie(sessionId)].sort());

    // 名前の更新が成功のフラッシュを付けた応答: そのフラッシュが残り、消す Cookie は足されない
    // （最初の要求で期限を延ばしたので、延長が要る別のセッションで試す）
    const secondId = await insertSession(1, 5 * DAY);
    const secondCookie = `${SESSION_COOKIE_NAME}=${secondId}; flash=notice:logout`;
    const success = serializeFlash({ type: "success", key: "login" });
    const b = args(request(secondCookie));
    const kept = await session(b, () => flash(b, nextWith({ setCookies: [success] }).next));
    expect(kept.headers.getSetCookie().sort()).toEqual([success, serializeSessionCookie(secondId)].sort());
  });
});

// 「ログインが切れた」の理由の Cookie が、フラッシュの middleware の「消す」で上書きされないこと（specs/007-error-notices の contracts/http.md の 1・5、
// research.md R-04、tasks.md T028）。React Router の要求の処理（createRequestHandler）に、root の middleware（フラッシュ）と、
// requireUser で未ログインを 302 にする action だけの合成の経路を渡し、ふつうの POST と画面のデータの要求（.data）の両方で確かめる。
// 読んでいないフラッシュ（flash=success:user_sessions_logout_success）を持つ要求で、経路が投げた 302 の session_expired が残り、消す Cookie は足されない
describe("経路が投げた 302 の session_expired（フラッシュの middleware の後）", () => {
  const SESSION_EXPIRED_COOKIE = serializeFlash({ type: "alert", key: "session_expired" });

  function handler() {
    const build = {
      entry: { module: { default: () => new Response("document") } },
      routes: {
        root: { id: "root", path: "", module: { middleware: [createFlashMiddleware()], default: () => null } },
        "routes/guarded": {
          id: "routes/guarded",
          parentId: "root",
          path: "guarded",
          module: {
            action: ({ request, context }: { request: Request; context: RouterContextProvider }) => {
              requireUser(context, request, "/guarded?locale=ja");
              return null;
            },
            default: () => null,
          },
        },
      },
      assets: { routes: {}, entry: { imports: [], module: "" }, url: "", version: "synthetic" },
      publicPath: "/",
      assetsBuildDirectory: "",
      future: {},
      ssr: true,
      isSpaMode: false,
      prerender: [],
      routeDiscovery: { mode: "lazy", manifestPath: "/__manifest" },
    };
    return createRequestHandler(build as unknown as ServerBuild, "production");
  }

  async function post(path: string): Promise<Response> {
    const context = new RouterContextProvider();
    context.set(userContext, null);
    const request = new Request(`https://example.com${path}`, {
      method: "POST",
      headers: { cookie: "flash=success:user_sessions_logout_success", "Content-Type": "application/x-www-form-urlencoded" },
      body: "a=1",
    });
    return handler()(request, context);
  }

  it("ふつうの POST: 302 で /login へ。Set-Cookie は session_expired の1つだけ（消す Cookie は足さない）", async () => {
    const response = await post("/guarded?locale=ja");
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/login?locale=ja&return_to=%2Fguarded%3Flocale%3Dja");
    expect(response.headers.getSetCookie()).toEqual([SESSION_EXPIRED_COOKIE]);
  });

  it("画面のデータの要求（.data）の POST: 202 の転送の応答に、session_expired の Set-Cookie が1つだけ残る", async () => {
    const response = await post("/guarded.data?locale=ja");
    expect(response.status).toBe(202);
    expect(response.headers.getSetCookie()).toEqual([SESSION_EXPIRED_COOKIE]);
    expect(await response.text()).toContain("/login?locale=ja");
  });
});
