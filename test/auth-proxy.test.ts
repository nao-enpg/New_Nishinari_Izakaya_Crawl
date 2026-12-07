// /__/auth/* の中継のテスト（specs/003-auth-mypage の contracts/http.md「中継」のテーブルの全部の行、research.md R-18、tasks.md T030）。
// `fetch` は差し替える。中継先は合成の名前（.example）で、実在のサイトに要求しない。
import { describe, expect, it, vi } from "vitest";

import { AUTH_PROXY_TIMEOUT_MS, isAuthProxyRequest, proxyFirebaseAuth } from "../workers/auth-proxy";
import { SECURITY_HEADERS } from "../workers/security-headers";

const SITE = "https://nishinari.example";
const AUTH_DOMAIN = "synthetic-project.firebaseapp.example";
const UPSTREAM = `https://${AUTH_DOMAIN}`;

type Fetcher = (request: Request) => Promise<Response>;

function get(path: string, init: RequestInit = {}): Request {
  return new Request(`${SITE}${path}`, init);
}

/** 中継先の代わり。渡した応答を返し、受け取った要求を集める */
function upstream(respond: () => Response | Promise<Response> = () => new Response("from upstream")) {
  const requests: Request[] = [];
  const fetcher: Fetcher = async (request) => {
    requests.push(request);
    return respond();
  };
  return { fetcher, requests };
}

function proxy(request: Request, fetcher: Fetcher, extra: { appEnv?: "local" | "e2e" | "staging" | "production"; timeoutMs?: number } = {}) {
  return proxyFirebaseAuth(request, { authDomain: AUTH_DOMAIN, appEnv: extra.appEnv ?? "production", fetcher, timeoutMs: extra.timeoutMs });
}

describe("isAuthProxyRequest（中継するかの判定）", () => {
  it.each([
    ["/__/auth/handler?apiKey=x", true],
    ["/__/auth/iframe", true],
    ["/__/auth/iframe.js", true],
    ["/__/auth/", true],
    ["/__/auth/a/b/c", true],
    ["/__/auth", false],
    ["/__/authx", false],
    ["/__/other", false],
    ["/auth/session", false],
    ["/", false],
    // URL の解釈で .. が正規化され、/__/auth/ の外になる
    ["/__/auth/../x", false],
    ["/__/auth/%2e%2e/x", false],
    ["/__/auth/%2E%2E/x", false],
    ["/__/auth/./handler", true],
    // 正規化できない形（エンコードされた . と / と \）は中継しない
    // %2e だけの区間は、URL の解釈が . として解く（/__/auth/handler になる）
    ["/__/auth/%2e/handler", true],
    ["/__/auth/a%2eb", false],
    ["/__/auth/a%2fb", false],
    ["/__/auth/a%2Fb", false],
    ["/__/auth/a%5cb", false],
    ["/__/auth/a%5Cb", false],
    ["/__/auth/a%2e%2e%2fb", false],
    // \ は、URL の解釈が / に直す（/__/auth/a/b になり、/__/auth/ の下のまま）
    ["/__/auth/a\\b", true],
    // 先頭が /__/auth/ でなければ、正規化の後でも中継しない
    ["/x/../__/auth/handler", true],
    ["/__/auth/handler/../../../etc", false],
  ])("%s → %s", (path, expected) => {
    expect(isAuthProxyRequest(new URL(`${SITE}${path}`))).toBe(expected);
  });
});

describe("中継先の URL", () => {
  it("authDomain の同じパスとクエリ", async () => {
    const { fetcher, requests } = upstream();
    await proxy(get("/__/auth/handler?apiKey=synthetic&mode=x"), fetcher);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.url).toBe(`${UPSTREAM}/__/auth/handler?apiKey=synthetic&mode=x`);
    expect(requests[0]!.method).toBe("GET");
  });

  it("要求の URL のホストは使わない（authDomain に固定）", async () => {
    const { fetcher, requests } = upstream();
    await proxy(new Request("https://evil.example/__/auth/iframe"), fetcher);
    expect(new URL(requests[0]!.url).host).toBe(AUTH_DOMAIN);
  });

  it(".. で /__/auth/ の外に出られない（URL の解釈で正規化された後の pathname を使う）", async () => {
    // 呼ぶ側（入口）は isAuthProxyRequest で外すが、関数に直接渡されても、中継先の URL が /__/auth/ の外にならない
    const { fetcher, requests } = upstream();
    const response = await proxy(get("/__/auth/../secret"), fetcher);
    expect(requests).toHaveLength(0);
    expect(response.status).toBe(404);
  });

  it("エンコードされた区切り（%2f・%5c・%2e）を含むパスは中継先に送らない", async () => {
    const { fetcher, requests } = upstream();
    for (const path of ["/__/auth/a%2fb", "/__/auth/a%5Cb", "/__/auth/a%2eb"]) {
      const response = await proxy(get(path), fetcher);
      expect(response.status, path).toBe(404);
    }
    expect(requests).toHaveLength(0);
  });
});

describe("方法", () => {
  it("GET と HEAD を中継する", async () => {
    const { fetcher, requests } = upstream();
    await proxy(get("/__/auth/iframe"), fetcher);
    await proxy(get("/__/auth/iframe", { method: "HEAD" }), fetcher);
    expect(requests.map((r) => r.method)).toEqual(["GET", "HEAD"]);
  });

  it.each(["POST", "PUT", "DELETE", "PATCH", "OPTIONS"])("%s は 405（Allow: GET, HEAD）で、中継先に送らない", async (method) => {
    const { fetcher, requests } = upstream();
    const response = await proxy(get("/__/auth/handler", { method, body: ["POST", "PUT", "PATCH"].includes(method) ? "a=1" : null }), fetcher);
    expect(requests).toHaveLength(0);
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, HEAD");
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("Method Not Allowed");
    // 自サイトが作る応答なので、自サイトのセキュリティヘッダー（Referrer-Policy も自サイトの値）
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(response.headers.get(name), name).toBe(value);
  });

  it("405 は staging で X-Robots-Tag も付く", async () => {
    const { fetcher } = upstream();
    const response = await proxy(get("/__/auth/handler", { method: "POST", body: "a=1" }), fetcher, { appEnv: "staging" });
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
});

describe("要求のヘッダー", () => {
  it("渡すヘッダーだけを渡す（Cookie・authorization・Origin・Referer などは渡さない）", async () => {
    const { fetcher, requests } = upstream();
    await proxy(
      get("/__/auth/handler", {
        headers: {
          Accept: "text/html",
          "Accept-Language": "ja",
          "User-Agent": "synthetic-agent",
          "If-None-Match": '"abc"',
          "If-Modified-Since": "Sat, 01 Jan 2000 00:00:00 GMT",
          Cookie: "__Host-session=synthetic-session; flash=success:x",
          Authorization: "Bearer synthetic",
          Origin: SITE,
          Referer: `${SITE}/x`,
          "X-Custom": "1",
          "Accept-Encoding": "gzip",
        },
      }),
      fetcher,
    );
    const sent = requests[0]!.headers;
    expect(sent.get("accept")).toBe("text/html");
    expect(sent.get("accept-language")).toBe("ja");
    expect(sent.get("user-agent")).toBe("synthetic-agent");
    expect(sent.get("if-none-match")).toBe('"abc"');
    expect(sent.get("if-modified-since")).toBe("Sat, 01 Jan 2000 00:00:00 GMT");
    for (const name of ["cookie", "authorization", "origin", "referer", "x-custom"]) {
      expect(sent.has(name), name).toBe(false);
    }
  });

  it("リダイレクトをたどらない（redirect: manual）", async () => {
    const { fetcher, requests } = upstream();
    await proxy(get("/__/auth/handler"), fetcher);
    expect(requests[0]!.redirect).toBe("manual");
  });
});

describe("リダイレクト（Location の書き換え）", () => {
  function redirectTo(location: string) {
    return upstream(() => new Response(null, { status: 302, headers: { Location: location } }));
  }

  it("authDomain を指す絶対の URL は、自サイトのオリジンに書き換える（パス・クエリ・# を保つ）", async () => {
    const { fetcher } = redirectTo(`${UPSTREAM}/__/auth/handler?a=1#frag`);
    const response = await proxy(get("/__/auth/x"), fetcher);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${SITE}/__/auth/handler?a=1#frag`);
  });

  it("相対の Location も、中継先で解決して authDomain なら自サイトに書き換える", async () => {
    const { fetcher } = redirectTo("/__/auth/iframe?x=1");
    const response = await proxy(get("/__/auth/x"), fetcher);
    expect(response.headers.get("location")).toBe(`${SITE}/__/auth/iframe?x=1`);
  });

  it.each([
    ["別のホスト", "https://accounts.example/o/oauth2?x=1"],
    ["authDomain の接頭辞だけ同じ別のホスト", `https://${AUTH_DOMAIN}.evil.example/x`],
    ["authDomain をユーザー情報に持つ別のホスト", `https://${AUTH_DOMAIN}@evil.example/x`],
    ["http（スキームが違う）", `http://${AUTH_DOMAIN}/x`],
    ["ポートが違う", `https://${AUTH_DOMAIN}:8443/x`],
  ])("%s は書き換えない", async (_name, location) => {
    const { fetcher } = redirectTo(location);
    const response = await proxy(get("/__/auth/x"), fetcher);
    expect(response.headers.get("location")).toBe(location);
  });
});

describe("応答のヘッダー", () => {
  it("落とすヘッダーを落とし、本文と状態をそのまま返し、Cache-Control を no-store にする", async () => {
    const { fetcher } = upstream(
      () =>
        new Response("<html>handler</html>", {
          status: 200,
          statusText: "OK",
          headers: [
            ["Content-Type", "text/html; charset=utf-8"],
            ["Set-Cookie", "upstream=1; Path=/"],
            ["Set-Cookie", "upstream2=1; Path=/"],
            ["Connection", "keep-alive"],
            ["Keep-Alive", "timeout=5"],
            ["Alt-Svc", 'h3=":443"'],
            ["Cache-Control", "public, max-age=3600"],
            ["ETag", '"abc"'],
          ],
        }),
    );
    const response = await proxy(get("/__/auth/handler"), fetcher);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<html>handler</html>");
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("etag")).toBe('"abc"');
    expect(response.headers.get("cache-control")).toBe("no-store");
    for (const name of ["set-cookie", "connection", "keep-alive", "alt-svc", "transfer-encoding"]) {
      expect(response.headers.has(name), name).toBe(false);
    }
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("中継先に無いときだけ、HSTS・X-Frame-Options・nosniff・Referrer-Policy: no-referrer を足す", async () => {
    const { fetcher } = upstream();
    const response = await proxy(get("/__/auth/handler"), fetcher);
    expect(response.headers.get("strict-transport-security")).toBe(SECURITY_HEADERS["Strict-Transport-Security"]);
    expect(response.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.has("x-robots-tag")).toBe(false);
  });

  it("中継先のセキュリティヘッダーは上書きしない", async () => {
    const { fetcher } = upstream(
      () =>
        new Response("ok", {
          headers: {
            "Strict-Transport-Security": "max-age=1",
            "X-Frame-Options": "DENY",
            "X-Content-Type-Options": "nosniff, other",
            "Referrer-Policy": "origin",
          },
        }),
    );
    const response = await proxy(get("/__/auth/handler"), fetcher);
    expect(response.headers.get("strict-transport-security")).toBe("max-age=1");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff, other");
    expect(response.headers.get("referrer-policy")).toBe("origin");
  });

  it("staging では、中継先に無いときだけ X-Robots-Tag: noindex, nofollow を足す（上書きしない）", async () => {
    const plain = upstream();
    const added = await proxy(get("/__/auth/handler"), plain.fetcher, { appEnv: "staging" });
    expect(added.headers.get("x-robots-tag")).toBe("noindex, nofollow");

    const own = upstream(() => new Response("ok", { headers: { "X-Robots-Tag": "all" } }));
    const kept = await proxy(get("/__/auth/handler"), own.fetcher, { appEnv: "staging" });
    expect(kept.headers.get("x-robots-tag")).toBe("all");
  });

  it.each(["local", "e2e", "production"] as const)("%s では X-Robots-Tag を足さない", async (appEnv) => {
    const { fetcher } = upstream();
    const response = await proxy(get("/__/auth/handler"), fetcher, { appEnv });
    expect(response.headers.has("x-robots-tag")).toBe(false);
  });

  it("中継先の 404 などの状態もそのまま返す", async () => {
    const { fetcher } = upstream(() => new Response("nope", { status: 404 }));
    const response = await proxy(get("/__/auth/nothing"), fetcher);
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("HEAD の応答は本文を持たない", async () => {
    const { fetcher } = upstream(() => new Response("body that must not be sent", { headers: { "Content-Type": "text/plain" } }));
    const response = await proxy(get("/__/auth/iframe", { method: "HEAD" }), fetcher);
    expect(response.status).toBe(200);
    expect(response.body).toBeNull();
  });
});

describe("時間切れと届かないとき（502）", () => {
  it("時間切れは 10 秒", () => {
    expect(AUTH_PROXY_TIMEOUT_MS).toBe(10_000);
  });

  it("中継先が応答しないとき、時間切れで 502（素の文字。自サイトのセキュリティヘッダーと no-store）", async () => {
    const fetcher: Fetcher = () => new Promise(() => {});
    const response = await proxy(get("/__/auth/handler"), fetcher, { timeoutMs: 30 });
    expect(response.status).toBe(502);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("Bad Gateway");
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(response.headers.get(name), name).toBe(value);
  });

  it("時間切れで、中継先への要求の signal を中止する", async () => {
    let signal: AbortSignal | undefined;
    const fetcher: Fetcher = (request) => {
      signal = request.signal;
      return new Promise(() => {});
    };
    await proxy(get("/__/auth/handler"), fetcher, { timeoutMs: 30 });
    expect(signal?.aborted).toBe(true);
  });

  it("fetch が例外を投げたら 502（例外の中身を出さない）", async () => {
    const fetcher: Fetcher = async () => {
      throw new Error("connect failed to synthetic host");
    };
    const response = await proxy(get("/__/auth/handler"), fetcher);
    expect(response.status).toBe(502);
    expect(await response.text()).toBe("Bad Gateway");
  });

  it("staging の 502 にも X-Robots-Tag が付く", async () => {
    const fetcher: Fetcher = async () => {
      throw new Error("x");
    };
    const response = await proxy(get("/__/auth/handler"), fetcher, { appEnv: "staging" });
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
});

describe("ログを出さない", () => {
  it("中継の間、console に何も出さない（成功・405・502）", async () => {
    const spies = (["log", "error", "warn", "info", "debug"] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
    try {
      const ok = upstream();
      await proxy(get("/__/auth/handler?code=synthetic-code"), ok.fetcher);
      await proxy(get("/__/auth/handler", { method: "POST", body: "a=1" }), ok.fetcher);
      const failing: Fetcher = async () => {
        throw new Error("x");
      };
      await proxy(get("/__/auth/handler?code=synthetic-code"), failing);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});
