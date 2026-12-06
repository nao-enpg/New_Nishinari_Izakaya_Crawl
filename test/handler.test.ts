// Worker の入口の CSRF の確かめ（specs/003-auth-mypage/contracts/http.md「Worker の入口の順序」の 3 と「CSRF の確かめ」、research.md S-02・R-17）。
// GET・HEAD 以外は、Origin（無ければ Sec-Fetch-Site）が同じオリジンでなければ 403。React Router にも D1 にも届かない。
// 合成の URL だけを使う。
import { describe, expect, it } from "vitest";

import { handleRequest } from "../workers/handler";

const SITE = "https://nishinari.example";
const EVIL = "https://evil.example";

const EXPECTED_HEADERS = {
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "x-frame-options": "SAMEORIGIN",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
} as const;

/** `app` が呼ばれた回数と、ログの行を集めて入口を呼ぶ */
async function call(request: Request) {
  let appCalls = 0;
  const lines: string[] = [];
  const response = await handleRequest(request, {
    appEnv: "production",
    app: async () => {
      appCalls += 1;
      return new Response("from app", { status: 200 });
    },
    log: (line) => lines.push(line),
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
