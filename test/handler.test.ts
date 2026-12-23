// Worker の入口の CSRF の確かめ（specs/003-auth-mypage/contracts/http.md「Worker の入口の順序」の 3 と「CSRF の確かめ」、research.md S-02・R-17）。
// GET・HEAD 以外は、Origin（無ければ Sec-Fetch-Site）が同じオリジンでなければ 403。React Router にも D1 にも届かない。
// 合成の URL だけを使う。
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

import { handleRequest, type HandleRequestOptions } from "../workers/handler";

const SITE = "https://nishinari.example";
const EVIL = "https://evil.example";

const EXPECTED_HEADERS = {
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "x-frame-options": "SAMEORIGIN",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "geolocation=(self), camera=(), microphone=(), payment=(), usb=()",
} as const;

// 手元の設定には Firebase の3つが無い（wrangler.jsonc の最上位に置かない）ので、既定は「設定が無い環境」
const NO_FIREBASE = { DB: env.DB };
const WITH_FIREBASE = {
  DB: env.DB,
  FIREBASE_PROJECT_ID: "synthetic-project",
  FIREBASE_AUTH_DOMAIN: "synthetic-project.firebaseapp.example",
  FIREBASE_API_KEY: "synthetic-api-key",
};

afterEach(() => {
  vi.restoreAllMocks();
});

/** `app` が呼ばれた回数と、ログの行を集めて入口を呼ぶ */
async function call(request: Request, options: Partial<HandleRequestOptions> = {}) {
  let appCalls = 0;
  const lines: string[] = [];
  const response = await handleRequest(request, {
    appEnv: "production",
    env: NO_FIREBASE,
    app: async () => {
      appCalls += 1;
      return new Response("from app", { status: 200 });
    },
    log: (line) => lines.push(line),
    ...options,
  });
  return { response, appCalls, lines };
}

function post(url: string, headers: Record<string, string> = {}, method = "POST") {
  return new Request(url, { method, headers, body: method === "DELETE" ? null : "a=1" });
}

async function expectForbidden(request: Request) {
  const { response, appCalls, lines } = await call(request);
  expect(response.status).toBe(403);
  expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  expect(await response.text()).toBe("Forbidden");
  for (const [name, value] of Object.entries(EXPECTED_HEADERS)) {
    expect(response.headers.get(name), name).toBe(value);
  }
  expect(appCalls).toBe(0);
  expect(lines).toHaveLength(1);
  expect(JSON.parse(lines[0]!)).toMatchObject({ type: "request", status: 403 });
}

describe("CSRF の確かめ: 403 になるもの", () => {
  it("他のオリジンの POST", async () => {
    await expectForbidden(post(`${SITE}/contact`, { Origin: EVIL }));
  });

  it("Origin: null の POST", async () => {
    await expectForbidden(post(`${SITE}/contact`, { Origin: "null" }));
  });

  it("Origin も Sec-Fetch-Site も無い POST", async () => {
    await expectForbidden(post(`${SITE}/contact`));
  });

  it("Origin が無く Sec-Fetch-Site が same-site・cross-site・none の POST", async () => {
    for (const site of ["same-site", "cross-site", "none"]) {
      await expectForbidden(post(`${SITE}/contact`, { "Sec-Fetch-Site": site }));
    }
  });

  it("ルートの無い URL への POST（ルートを見る前に確かめる）", async () => {
    await expectForbidden(post(`${SITE}/no-such-page`));
  });

  it(".data の URL への POST", async () => {
    await expectForbidden(post(`${SITE}/profile.data`, { Origin: EVIL }));
  });

  it.each(["PUT", "PATCH", "DELETE"])("%s も同じ", async (method) => {
    await expectForbidden(post(`${SITE}/contact`, { Origin: EVIL }, method));
    await expectForbidden(post(`${SITE}/contact`, {}, method));
  });
});

// クチコミの書く口・消す口（F23。specs/023-izakaya-reviews の contracts/http.md の 0、tasks.md T028）: 入口の確かめは経路を見ずに当たる
describe("CSRF の確かめ: クチコミの口（F23）", () => {
  it("よそのオリジンの POST /izakaya_reviews と DELETE /izakaya_reviews/1 は、入口で 403（口まで届かない）", async () => {
    await expectForbidden(post(`${SITE}/izakaya_reviews?locale=ja`, { Origin: EVIL }));
    await expectForbidden(post(`${SITE}/izakaya_reviews/1?locale=ja`, { Origin: EVIL }, "DELETE"));
    // Origin も Sec-Fetch-Site も無いものも 403
    await expectForbidden(post(`${SITE}/izakaya_reviews?locale=ja`));
    await expectForbidden(post(`${SITE}/izakaya_reviews/1?locale=ja`, {}, "DELETE"));
  });

  it("Origin が無く Sec-Fetch-Site: same-origin なら通る（POST も DELETE も）", async () => {
    for (const [url, method] of [
      [`${SITE}/izakaya_reviews?locale=ja`, "POST"],
      [`${SITE}/izakaya_reviews/1?locale=ja`, "DELETE"],
    ] as const) {
      const { response, appCalls } = await call(post(url, { "Sec-Fetch-Site": "same-origin" }, method));
      expect(response.status).toBe(200);
      expect(appCalls).toBe(1);
    }
  });
});

describe("CSRF の確かめ: React Router に渡るもの", () => {
  it("同じオリジンの POST（Origin がサイトのオリジン）", async () => {
    const { response, appCalls } = await call(post(`${SITE}/contact`, { Origin: SITE }));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("from app");
    expect(appCalls).toBe(1);
  });

  it("Origin が無く Sec-Fetch-Site: same-origin の POST", async () => {
    const { response, appCalls } = await call(post(`${SITE}/contact`, { "Sec-Fetch-Site": "same-origin" }));
    expect(response.status).toBe(200);
    expect(appCalls).toBe(1);
  });

  it.each(["PUT", "PATCH", "DELETE"])("同じオリジンの %s", async (method) => {
    const { response, appCalls } = await call(post(`${SITE}/contact`, { Origin: SITE }, method));
    expect(response.status).toBe(200);
    expect(appCalls).toBe(1);
  });

  it("GET は Origin が他のオリジンでも渡す", async () => {
    const { response, appCalls } = await call(new Request(`${SITE}/`, { headers: { Origin: EVIL } }));
    expect(response.status).toBe(200);
    expect(appCalls).toBe(1);
  });

  it("HEAD は渡す", async () => {
    const { appCalls, response } = await call(new Request(`${SITE}/`, { method: "HEAD", headers: { Origin: EVIL } }));
    expect(response.status).toBe(200);
    expect(appCalls).toBe(1);
  });
});

describe("CSRF の確かめと https への転送の順序", () => {
  it("http の POST は、Origin が無くても CSRF の確かめより前に 308 になる", async () => {
    const { response, appCalls } = await call(post("http://nishinari.example/contact"));
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(`${SITE}/contact`);
    expect(appCalls).toBe(0);
  });
});

describe("入口の 2: /__/auth/* の中継（specs/003-auth-mypage の contracts/http.md、research.md R-18）", () => {
  it("中継先のセキュリティヘッダーは、自サイトの値で上書きしない", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("handler", { headers: { "X-Frame-Options": "DENY", "Referrer-Policy": "origin", "Strict-Transport-Security": "max-age=1" } }),
    );
    const { response, appCalls, lines } = await call(new Request(`${SITE}/__/auth/handler?x=1`), { env: WITH_FIREBASE });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("handler");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("referrer-policy")).toBe("origin");
    expect(response.headers.get("strict-transport-security")).toBe("max-age=1");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(appCalls).toBe(0);
    // 要求のログも出さない
    expect(lines).toEqual([]);
  });

  it("中継先に無いときは、Referrer-Policy は no-referrer（自サイトの strict-origin-when-cross-origin で上書きしない）", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("handler"));
    const { response } = await call(new Request(`${SITE}/__/auth/iframe`), { env: WITH_FIREBASE });
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("中継の応答には、自サイトの CSP と Permissions-Policy を足さない（Firebase のページが壊れないように。差分台帳 A-003）", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("<html></html>", { headers: { "Content-Type": "text/html" } }));
    const { response } = await call(new Request(`${SITE}/__/auth/iframe`), { env: WITH_FIREBASE });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toBeNull();
    expect(response.headers.get("permissions-policy")).toBeNull();
  });

  it("中継は CSRF の確かめより前（Origin の無い POST も 403 でなく 405）", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { response, appCalls } = await call(post(`${SITE}/__/auth/handler`), { env: WITH_FIREBASE });
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, HEAD");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(appCalls).toBe(0);
  });

  it("Firebase の設定が3つそろわない環境では中継せず、React Router に渡す（404 のエラーページ）", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    for (const incomplete of [NO_FIREBASE, { ...WITH_FIREBASE, FIREBASE_API_KEY: undefined }, { ...WITH_FIREBASE, FIREBASE_AUTH_DOMAIN: " " }]) {
      const { response, appCalls, lines } = await call(new Request(`${SITE}/__/auth/x`), { env: incomplete });
      expect(response.status).toBe(200); // app（React Router の代わり）の応答
      expect(appCalls).toBe(1);
      expect(lines).toHaveLength(1);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("エンコードされた区切りを含むパスは中継せず、React Router に渡す", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { appCalls } = await call(new Request(`${SITE}/__/auth/a%2fb`), { env: WITH_FIREBASE });
    expect(appCalls).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("http の要求は、中継より前に https へ転送する（1 が先）", async () => {
    const { response } = await call(new Request("http://nishinari.example/__/auth/handler"), { env: WITH_FIREBASE });
    expect(response.status).toBe(301);
  });
});

describe("入口の 4: POST /auth/session の口（contracts/http.md）", () => {
  function sessionPost(headers: Record<string, string>, body = "{}") {
    return new Request(`${SITE}/auth/session`, { method: "POST", headers, body });
  }

  it("CSRF の確かめの後に当たる（Origin の無い POST は 403）", async () => {
    const { response, appCalls } = await call(sessionPost({ "Content-Type": "application/json" }), { env: WITH_FIREBASE });
    expect(response.status).toBe(403);
    expect(appCalls).toBe(0);
  });

  it("口の応答（400）は React Router に渡らず、セキュリティヘッダーと要求のログが付く", async () => {
    const { response, appCalls, lines } = await call(sessionPost({ Origin: SITE, "Content-Type": "application/json" }), { env: WITH_FIREBASE });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "bad_request" });
    expect(appCalls).toBe(0);
    for (const [name, value] of Object.entries(EXPECTED_HEADERS)) expect(response.headers.get(name), name).toBe(value);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ type: "request", method: "POST", path: "/auth/session", status: 400 });
  });

  it("Firebase の設定が無い環境の POST は React Router に渡る", async () => {
    const { response, appCalls } = await call(sessionPost({ Origin: SITE, "Content-Type": "application/json" }), { env: NO_FIREBASE });
    expect(response.status).toBe(200);
    expect(appCalls).toBe(1);
  });

  it("GET・PUT /auth/session は React Router に渡る", async () => {
    const get = await call(new Request(`${SITE}/auth/session`), { env: WITH_FIREBASE });
    expect(get.appCalls).toBe(1);
    const put = await call(post(`${SITE}/auth/session`, { Origin: SITE, "Content-Type": "application/json" }, "PUT"), { env: WITH_FIREBASE });
    expect(put.appCalls).toBe(1);
  });

  it("口で想定外の例外が出ても、500 の素の文字（D1 のエラーの文を出さない）", async () => {
    const errors: string[] = [];
    const brokenEnv = {
      ...WITH_FIREBASE,
      DB: {
        prepare: () => {
          throw new Error("D1_ERROR with synthetic detail");
        },
        batch: async () => {
          throw new Error("D1_ERROR with synthetic detail");
        },
      } as unknown as D1Database,
    };
    const verified = async () => ({ googleSub: "900000000000000001", name: "合成", authTime: 0 });
    const { response, appCalls } = await call(sessionPost({ Origin: SITE, "Content-Type": "application/json" }, JSON.stringify({ idToken: "x" })), {
      env: brokenEnv,
      sessionRoute: { verify: verified },
      logError: (line) => errors.push(line),
    });
    expect(response.status).toBe(500);
    expect(appCalls).toBe(0);
    expect(errors.join("")).not.toContain("synthetic detail");
  });
});
