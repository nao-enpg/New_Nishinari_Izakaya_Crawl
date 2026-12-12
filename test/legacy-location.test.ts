// 入口の 0 番: URL の座標（lat・lng）を外す（workers/legacy-location.ts。specs/004-izakaya の research.md R-13・S-01、contracts/http.md「入口の 0 番」）。
// 当たったら、セキュリティヘッダーを付けた 302 をそのまま返し、要求のログも失敗のログも出さない。合成の値だけを使う。
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

import { handleRequest } from "../workers/handler";
import { stripLocationParams } from "../workers/legacy-location";

const SITE = "https://nishinari.example";

const EXPECTED_HEADERS = {
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "x-frame-options": "SAMEORIGIN",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
} as const;

afterEach(() => {
  vi.restoreAllMocks();
});

function get(url: string, method = "GET") {
  return new Request(url, { method });
}

function location(request: Request): string | null {
  const response = stripLocationParams(request);
  if (response === null) return null;
  expect(response.status).toBe(302);
  return response.headers.get("Location");
}

describe("stripLocationParams: 当てる", () => {
  it.each([
    [`${SITE}/izakayas?lat=34.64&lng=135.50`, `${SITE}/izakayas`],
    [`${SITE}/izakayas?lat=34.64`, `${SITE}/izakayas`],
    [`${SITE}/izakayas?lng=135.50`, `${SITE}/izakayas`],
    [`${SITE}/izakayas/?lat=34.64&lng=135.50`, `${SITE}/izakayas/`],
    [`${SITE}/Izakayas?lat=34.64&lng=135.50`, `${SITE}/Izakayas`],
    [`${SITE}/izakayas.data?lat=34.64&lng=135.50`, `${SITE}/izakayas.data`],
    [`${SITE}/profile?lat=34.64&lng=135.50`, `${SITE}/profile`],
    [`${SITE}/?lat=1`, `${SITE}/`],
    // /__/auth/ の下も、この関数は外す（中継する要求かどうかは入口〈handleRequest〉が決め、中継するときはこの関数を呼ばない。T071）
    [`${SITE}/__/auth/handler?lat=1&lng=2`, `${SITE}/__/auth/handler`],
    [`${SITE}/__/auth/%2Fx?lat=1&a=2`, `${SITE}/__/auth/%2Fx?a=2`],
  ])("%s", (from, to) => {
    expect(location(get(from))).toBe(to);
  });

  it("HEAD も当てる", () => {
    expect(location(get(`${SITE}/izakayas?lat=1&lng=2`, "HEAD"))).toBe(`${SITE}/izakayas`);
  });

  it("lat と lng のすべての値を外す", () => {
    expect(location(get(`${SITE}/izakayas?lat=1&lat=2&lng=3&lng=4`))).toBe(`${SITE}/izakayas`);
  });

  it("本文は無い", async () => {
    const response = stripLocationParams(get(`${SITE}/izakayas?lat=1&lng=2`));
    expect(response?.body).toBeNull();
    expect(await response?.text()).toBe("");
  });

  it("Location に座標が残らない", () => {
    const value = location(get(`${SITE}/izakayas?locale=en&lat=34.123456&lng=135.654321&q%5Bname_cont%5D=abc`));
    expect(value).not.toMatch(/lat|lng|34\.123456|135\.654321/);
  });
});

describe("stripLocationParams: ほかのクエリは元の文字のまま、順を保つ", () => {
  it.each([
    ["q%5Bname_cont%5D=a+b&lat=1", "?q%5Bname_cont%5D=a+b"],
    ["lat=1&q%5Bname_cont%5D=a+b", "?q%5Bname_cont%5D=a+b"],
    ["a=1&lat=2&b=3&lng=4&c=5", "?a=1&b=3&c=5"],
    ["q[name_cont]=a%20b&lng=1&q[tags_id_all][]=2", "?q[name_cont]=a%20b&q[tags_id_all][]=2"],
    ["locale=en&q%5Btags_id_all%5D%5B%5D=1&lat=1&q%5Btags_id_all%5D%5B%5D=2", "?locale=en&q%5Btags_id_all%5D%5B%5D=1&q%5Btags_id_all%5D%5B%5D=2"],
    ["x=%E3%81%82+%2B&lat=1", "?x=%E3%81%82+%2B"],
    ["lat=1&lng=2&a", "?a"],
    ["a=&lat=1", "?a="],
  ])("%s", (query, expected) => {
    expect(location(get(`${SITE}/izakayas?${query}`))).toBe(`${SITE}/izakayas${expected}`);
  });

  // F8（specs/008-izakaya-list-more の contracts/http.md の R05「入口の 0 番」、tasks.md T013a）: 出す件数 shown は座標でないので残す
  it("一覧の出す件数（shown）は外さず、元の文字と順のまま残す", () => {
    expect(location(get(`${SITE}/izakayas?locale=ja&lat=1&shown=20&lng=2`))).toBe(`${SITE}/izakayas?locale=ja&shown=20`);
  });

  it("残るクエリが無ければ ? を付けない", () => {
    expect(location(get(`${SITE}/izakayas?lat=1&lng=2`))).toBe(`${SITE}/izakayas`);
  });

  it("lat・lng のキーだけを外す（latitude・xlat・LAT・値に lat を含むものは残す）", () => {
    expect(location(get(`${SITE}/izakayas?latitude=1&xlat=2&LAT=3&a=lat&lng=4`))).toBe(
      `${SITE}/izakayas?latitude=1&xlat=2&LAT=3&a=lat`,
    );
  });

  it("エンコードされたキーも lat・lng として外す", () => {
    expect(location(get(`${SITE}/izakayas?la%74=1&l%6eg=2&a=3`))).toBe(`${SITE}/izakayas?a=3`);
  });

  it("= の無い項目（lat だけ）も外す", () => {
    expect(location(get(`${SITE}/izakayas?lat&a=1`))).toBe(`${SITE}/izakayas?a=1`);
  });

  it("空の項目は変えずに残す", () => {
    expect(location(get(`${SITE}/izakayas?a=1&&lat=2`))).toBe(`${SITE}/izakayas?a=1&`);
  });
});

describe("stripLocationParams: 当てない（null）", () => {
  it.each([
    [`${SITE}/izakayas`],
    [`${SITE}/izakayas?q%5Bname_cont%5D=a`],
    [`${SITE}/izakayas?latitude=1`],
    [`${SITE}/izakayas?a=lat`],
  ])("%s", (url) => {
    expect(stripLocationParams(get(url))).toBeNull();
  });

  it.each(["POST", "PUT", "DELETE", "PATCH"])("%s は扱わない", (method) => {
    const request = new Request(`${SITE}/izakayas?lat=1&lng=2`, { method, body: "a=1" });
    expect(stripLocationParams(request)).toBeNull();
  });
});

describe("stripLocationParams: スキームとホスト", () => {
  it("http://localhost は HTTPS に変えない", () => {
    expect(location(get("http://localhost:5173/izakayas?lat=1"))).toBe("http://localhost:5173/izakayas");
  });

  it("http のほかのホストも、この段では HTTPS に変えない（次の段で転送される）", () => {
    expect(location(get("http://nishinari.example/izakayas?lat=1"))).toBe("http://nishinari.example/izakayas");
  });

  it("ポートを残す", () => {
    expect(location(get("https://nishinari.example:8443/izakayas?lat=1&a=2"))).toBe("https://nishinari.example:8443/izakayas?a=2");
  });
});

describe("handleRequest の 0 番", () => {
  const WITH_FIREBASE = {
    FIREBASE_PROJECT_ID: "synthetic-project",
    FIREBASE_AUTH_DOMAIN: "synthetic-project.firebaseapp.example",
    FIREBASE_API_KEY: "synthetic-api-key",
  };

  async function call(request: Request, appEnv: "production" | "staging" = "production", firebaseEnv: Partial<typeof WITH_FIREBASE> = {}) {
    let appCalls = 0;
    const lines: string[] = [];
    const errors: string[] = [];
    const consoleSpies = [
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
    ];
    const response = await handleRequest(request, {
      appEnv,
      env: { DB: env.DB, ...firebaseEnv },
      app: async () => {
        appCalls += 1;
        return new Response("from app", { status: 200 });
      },
      log: (line) => lines.push(line),
      logError: (line) => errors.push(line),
    });
    const consoleCalls = consoleSpies.reduce((sum, spy) => sum + spy.mock.calls.length, 0);
    return { response, appCalls, lines, errors, consoleCalls };
  }

  it("302 にセキュリティヘッダーが付き、React Router に渡らず、ログが出ない", async () => {
    const { response, appCalls, lines, errors, consoleCalls } = await call(get(`${SITE}/izakayas?lat=34.1&lng=135.2&locale=en`));
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(`${SITE}/izakayas?locale=en`);
    for (const [name, value] of Object.entries(EXPECTED_HEADERS)) {
      expect(response.headers.get(name), name).toBe(value);
    }
    expect(response.body).toBeNull();
    expect(appCalls).toBe(0);
    expect(lines).toEqual([]);
    expect(errors).toEqual([]);
    expect(consoleCalls).toBe(0);
  });

  it("http の要求も、HTTPS への転送より前に、同じスキームのまま 302 にする（ログは出ない）", async () => {
    const { response, lines } = await call(get("http://nishinari.example/izakayas?lat=1&lng=2"));
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("http://nishinari.example/izakayas");
    expect(lines).toEqual([]);
  });

  it("staging では X-Robots-Tag も付く", async () => {
    const { response } = await call(get(`${SITE}/izakayas?lat=1`), "staging");
    expect(response.status).toBe(302);
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("Location に座標が残らない", async () => {
    const { response } = await call(get(`${SITE}/izakayas?lat=34.123456&lng=135.654321`));
    expect(response.headers.get("Location")).not.toMatch(/lat|lng|34\.123456|135\.654321/);
  });

  it("当たらなければ、これまでどおり React Router に渡り、ログの行が 1 つ出る", async () => {
    const { response, appCalls, lines } = await call(get(`${SITE}/izakayas?locale=en`));
    expect(response.status).toBe(200);
    expect(appCalls).toBe(1);
    expect(lines).toHaveLength(1);
  });

  // 0 番で外さないのは、実際に中継する /__/auth/ の要求だけ（spec の FR-023「/__/auth/ の中継を除く」。T071）
  it("中継する /__/auth/ の要求（Firebase の設定があり、中継の形のパス）は、0 番で扱わず、クエリごと中継する", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("handler"));
    const { response, appCalls, lines } = await call(get(`${SITE}/__/auth/handler?lat=1&x=2`), "production", WITH_FIREBASE);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("handler");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const relayed = fetchSpy.mock.calls[0]![0];
    const relayedUrl = new URL(relayed instanceof Request ? relayed.url : String(relayed));
    expect(relayedUrl.pathname).toBe("/__/auth/handler");
    expect(relayedUrl.search).toBe("?lat=1&x=2");
    expect(appCalls).toBe(0);
    expect(lines).toEqual([]);
  });

  it("Firebase の設定が無い環境の /__/auth/ は、中継しないので、0 番で外す（302。ログは出ない）", async () => {
    const { response, appCalls, lines, errors, consoleCalls } = await call(get(`${SITE}/__/auth/handler?lat=1&lng=2&a=3`));
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(`${SITE}/__/auth/handler?a=3`);
    expect(appCalls).toBe(0);
    expect(lines).toEqual([]);
    expect(errors).toEqual([]);
    expect(consoleCalls).toBe(0);
  });

  it("Firebase の設定があっても、中継しない /__/auth/ の要求（エンコードした区切りを含むパス）は、0 番で外す", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { response, appCalls, lines } = await call(get(`${SITE}/__/auth/%2Fx?lat=1`), "production", WITH_FIREBASE);
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(`${SITE}/__/auth/%2Fx`);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(appCalls).toBe(0);
    expect(lines).toEqual([]);
  });

  it("POST は 0 番で扱わない（CSRF の確かめで 403）", async () => {
    const { response, appCalls } = await call(new Request(`${SITE}/izakayas?lat=1`, { method: "POST", body: "a=1" }));
    expect(response.status).toBe(403);
    expect(appCalls).toBe(0);
  });
});
