// Worker の入口: セキュリティヘッダーと HTTPS への転送（specs/001-foundation/contracts/http.md、research.md R-02・R-03・S-04）。
// 入口の関数は APP_ENV を引数で受ける。Workers 上の Vitest では env が手元の値に固定されるため、4つの環境の値をここで渡す。
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { handleRequest } from "../workers/handler";

const APP_ENVS = ["local", "e2e", "staging", "production"] as const;

const EXPECTED_HEADERS = {
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "x-frame-options": "SAMEORIGIN",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
} as const;

function expectSecurityHeaders(response: Response) {
  for (const [name, value] of Object.entries(EXPECTED_HEADERS)) {
    expect(response.headers.get(name), name).toBe(value);
  }
}

const quiet = () => {};

/** React Router の代わり。渡した応答をそのまま返す */
function appReturning(response: () => Response) {
  return async () => response();
}

describe("セキュリティヘッダー", () => {
  it.each(APP_ENVS)("%s: React Router の応答に4つのヘッダーを付ける", async (appEnv) => {
    const response = await handleRequest(new Request("https://example.com/"), {
      env: { DB: env.DB },
      appEnv,
      app: appReturning(() => new Response("ok", { headers: { "content-type": "text/html" } })),
      log: quiet,
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("ok");
    expect(response.headers.get("content-type")).toBe("text/html");
    expectSecurityHeaders(response);
  });

  it("同じ名前のヘッダーがあっても、決まった値で上書きする", async () => {
    const response = await handleRequest(new Request("https://example.com/"), {
      env: { DB: env.DB },
      appEnv: "production",
      app: appReturning(
        () =>
          new Response("ok", {
            headers: { "X-Frame-Options": "ALLOWALL", "Referrer-Policy": "unsafe-url" },
          }),
      ),
      log: quiet,
    });
    expectSecurityHeaders(response);
  });

  it("変えられない（immutable な）ヘッダーの応答にも付ける", async () => {
    const response = await handleRequest(new Request("https://example.com/"), {
      env: { DB: env.DB },
      appEnv: "production",
      app: appReturning(() => Response.redirect("https://example.com/other", 302)),
      log: quiet,
    });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://example.com/other");
    expectSecurityHeaders(response);
  });

  it("staging だけ X-Robots-Tag: noindex, nofollow を付ける（S-04）", async () => {
    for (const appEnv of APP_ENVS) {
      const response = await handleRequest(new Request("https://example.com/"), {
        env: { DB: env.DB },
        appEnv,
        app: appReturning(() => new Response("ok")),
        log: quiet,
      });
      expect(response.headers.get("x-robots-tag"), appEnv).toBe(appEnv === "staging" ? "noindex, nofollow" : null);
    }
  });

  it.each(APP_ENVS)("%s: 404 と 500 の応答にも付ける", async (appEnv) => {
    for (const status of [404, 500]) {
      const response = await handleRequest(new Request("https://example.com/no-such-page"), {
        env: { DB: env.DB },
        appEnv,
        app: appReturning(() => new Response("error", { status })),
        log: quiet,
      });
      expect(response.status).toBe(status);
      expectSecurityHeaders(response);
    }
  });

  it("React Router が例外を投げたら、500 を返し、ヘッダーを付ける", async () => {
    const response = await handleRequest(new Request("https://example.com/"), {
      env: { DB: env.DB },
      appEnv: "production",
      app: async () => {
        throw new Error("boom");
      },
      log: quiet,
    });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("boom");
    expectSecurityHeaders(response);
  });
});

describe("HTTPS への転送（現行の Rails 7.1 の force_ssl と同じ）", () => {
  it.each(APP_ENVS)("%s: http の GET は https の同じパスとクエリへ 301", async (appEnv) => {
    let called = false;
    const response = await handleRequest(new Request("http://example.com/x?y=1"), {
      env: { DB: env.DB },
      appEnv,
      app: async () => {
        called = true;
        return new Response("ok");
      },
      log: quiet,
    });
    expect(called).toBe(false);
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("https://example.com/x?y=1");
    expectSecurityHeaders(response);
    expect(response.headers.get("x-robots-tag")).toBe(appEnv === "staging" ? "noindex, nofollow" : null);
  });

  it("http の HEAD も 301", async () => {
    const response = await handleRequest(new Request("http://example.com/x?y=1", { method: "HEAD" }), {
      env: { DB: env.DB },
      appEnv: "production",
      app: appReturning(() => new Response("ok")),
      log: quiet,
    });
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("https://example.com/x?y=1");
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])("http の %s は 308（方法と本文を保つ）", async (method) => {
    const response = await handleRequest(new Request("http://example.com/x?y=1", { method, body: method === "DELETE" ? null : "a=1" }), {
      env: { DB: env.DB },
      appEnv: "production",
      app: appReturning(() => new Response("ok")),
      log: quiet,
    });
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("https://example.com/x?y=1");
    expectSecurityHeaders(response);
  });

  it.each(["http://localhost:5173/", "http://127.0.0.1:4173/contact?locale=en"])("手元（%s）は転送しない", async (url) => {
    const response = await handleRequest(new Request(url), {
      env: { DB: env.DB },
      appEnv: "local",
      app: appReturning(() => new Response("ok")),
      log: quiet,
    });
    expect(response.status).toBe(200);
    expectSecurityHeaders(response);
  });

  it("https はそのまま React Router に渡す", async () => {
    const response = await handleRequest(new Request("https://example.com/x?y=1"), {
      env: { DB: env.DB },
      appEnv: "production",
      app: async (request) => new Response(new URL(request.url).search),
      log: quiet,
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("?y=1");
  });
});

describe("要求のログ", () => {
  it("1つの要求で、要求のログを1行だけ出す", async () => {
    const lines: string[] = [];
    await handleRequest(new Request("https://example.com/?locale=en"), {
      env: { DB: env.DB },
      appEnv: "production",
      app: appReturning(() => new Response("ok")),
      log: (line) => lines.push(line),
    });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ type: "request", method: "GET", path: "/", locale: "en", status: 200 });
  });

  it("転送の応答も、状態コードつきでログに出す", async () => {
    const lines: string[] = [];
    await handleRequest(new Request("http://example.com/x?y=1"), {
      env: { DB: env.DB },
      appEnv: "production",
      app: appReturning(() => new Response("ok")),
      log: (line) => lines.push(line),
    });
    expect(lines.map((line) => JSON.parse(line).status)).toEqual([301]);
  });

  it("React Router が例外を投げたら、失敗のログと要求のログ（500）を出す", async () => {
    const lines: string[] = [];
    const errors: string[] = [];
    await handleRequest(new Request("https://example.com/x?secret=1"), {
      env: { DB: env.DB },
      appEnv: "production",
      app: async () => {
        throw new Error("boom at https://example.com/x?secret=1");
      },
      log: (line) => lines.push(line),
      logError: (line) => errors.push(line),
    });
    expect(lines.map((line) => JSON.parse(line).status)).toEqual([500]);
    expect(errors).toHaveLength(1);
    expect(JSON.parse(errors[0]!)).toMatchObject({ type: "error", path: "/x", status: 500, name: "Error" });
    expect(errors[0]).not.toContain("secret");
  });
});
