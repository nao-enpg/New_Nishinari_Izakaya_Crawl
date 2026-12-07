// 要求のログと失敗のログ（specs/001-foundation/contracts/http.md「要求のログ」、data-model.md の RequestLog・ErrorLog、FR-027、憲法 III）。
// 出してよいのは許可した項目だけ。クエリ・Cookie・Authorization・本文などは、どこにも出さない。
import { describe, expect, it } from "vitest";

import { buildDetaillessErrorLog, buildErrorLog, buildRequestLog, formatErrorLog, formatRequestLog, logError } from "../workers/request-log";

const SECRET_COOKIE = "session=SECRET_SESSION_VALUE; _ga=GA1.1.SECRET_GA";
const SECRET_AUTH = "Bearer SECRET_ID_TOKEN";

function sensitiveRequest(url = "https://example.com/contact?locale=en&lat=34.65&lng=135.50&q=secret#frag") {
  return new Request(url, {
    method: "POST",
    headers: { cookie: SECRET_COOKIE, authorization: SECRET_AUTH, "x-forwarded-for": "203.0.113.9" },
    body: "email=someone%40example.com",
    cf: { colo: "KIX", country: "JP" },
  } as RequestInit);
}

describe("要求のログ（data-model.md の RequestLog）", () => {
  it("項目は RequestLog.type・method・path・locale・status・ms・colo・country だけ", () => {
    const log = buildRequestLog(sensitiveRequest(), 200, 3);
    expect(Object.keys(log).sort()).toEqual(["colo", "country", "locale", "method", "ms", "path", "status", "type"]);
    expect(log).toEqual({
      type: "request",
      method: "POST",
      path: "/contact",
      locale: "en",
      status: 200,
      ms: 3,
      colo: "KIX",
      country: "JP",
    });
  });

  it("出力の文字列に、クエリ・Cookie・Authorization・IP アドレス・本文が出ない", () => {
    const line = formatRequestLog(buildRequestLog(sensitiveRequest(), 404, 1));
    for (const secret of ["SECRET", "lat=", "34.65", "135.50", "q=", "frag", "203.0.113.9", "example.com", "email"]) {
      expect(line).not.toContain(secret);
    }
    expect(JSON.parse(line)).toMatchObject({ type: "request", path: "/contact", status: 404 });
  });

  it("表示言語は URL の ?locale= から決める（無効な値は ja）", () => {
    expect(buildRequestLog(new Request("https://example.com/?locale=fr"), 200, 0).locale).toBe("ja");
    expect(buildRequestLog(new Request("https://example.com/?locale=en"), 200, 0).locale).toBe("en");
  });

  it("request.cf が無いとき（手元のテストなど）は colo と country を出さない", () => {
    const log = buildRequestLog(new Request("https://example.com/"), 200, 0);
    expect(log.colo).toBeUndefined();
    expect(log.country).toBeUndefined();
    expect(JSON.parse(formatRequestLog(log))).not.toHaveProperty("colo");
  });

  it("ms は整数のミリ秒", () => {
    expect(buildRequestLog(new Request("https://example.com/"), 200, 2.7).ms).toBe(3);
  });
});

describe("失敗のログ（data-model.md の ErrorLog）", () => {
  it("React Router の内部のエラー（405）は ErrorLog.type・path・status だけで、クエリを出さない", () => {
    // React Router の 405 の ErrorResponse（isRouteErrorResponse が真になる形）。メッセージに URL とクエリが入る
    const routeError = {
      status: 405,
      statusText: "Method Not Allowed",
      internal: true,
      data: 'Error: You made a POST request to "/contact?locale=en&secret=1" but did not provide an `action`',
      error: new Error('You made a POST request to "/contact?locale=en&secret=1" but did not provide an `action`'),
    };
    const log = buildErrorLog(sensitiveRequest("https://example.com/contact?locale=en&secret=1"), routeError);
    expect(log).toEqual({ type: "error", path: "/contact", status: 405 });
    expect(formatErrorLog(log)).not.toContain("secret");
  });

  it("ふつうの失敗は ErrorLog.name・message・stack も出し、? から後ろを ?… に伏せる", () => {
    const error = new TypeError('fetch failed for https://api.example.com/x?key=SECRET&lat=34.6 "quoted?a=1" end');
    error.stack = `TypeError: fetch failed for https://api.example.com/x?key=SECRET&lat=34.6\n    at loader (app/routes/x.tsx:10:5)\n    at /assets/x.js?v=SECRET2:1:1`;
    const log = buildErrorLog(new Request("https://example.com/x?y=SECRET3"), error);
    expect(log.type).toBe("error");
    expect(log.path).toBe("/x");
    expect(log.status).toBe(500);
    expect(log.name).toBe("TypeError");
    expect(log.message).toBe('fetch failed for https://api.example.com/x?… "quoted?…" end');
    expect(log.stack).toBe(
      "TypeError: fetch failed for https://api.example.com/x?…\n    at loader (app/routes/x.tsx:10:5)\n    at /assets/x.js?…",
    );
    const line = formatErrorLog(log);
    for (const secret of ["SECRET", "34.6"]) expect(line).not.toContain(secret);
  });

  it("Error でない値が投げられても、型の名前だけを出して失敗しない", () => {
    const log = buildErrorLog(new Request("https://example.com/"), "token=SECRET");
    expect(log).toEqual({ type: "error", path: "/", status: 500, name: "string" });
    expect(formatErrorLog(log)).not.toContain("SECRET");
  });

  it("サーバーの失敗でないもの（405 などの 4xx と、他のオリジンからの POST の拒否）は出さない（状態コードは要求のログに残る）", () => {
    const lines: string[] = [];
    const write = (line: string) => lines.push(line);
    const request = new Request("https://example.com/contact", { method: "POST" });
    logError(request, { status: 405, statusText: "Method Not Allowed", internal: true, data: "x" }, write);
    // React Router 8.5.3 の lib/actions.ts（throwIfPotentialCSRFAttack）が投げる2つの文言。応答は 400。
    // F3 からは、入口の CSRF の確かめ（403）が先に止めるので、ふつうは届かない二重の守り。届いたときの判定は残す（S-02）
    logError(request, new Error("`origin` header is not a valid URL. Aborting the action."), write);
    logError(
      request,
      new Error("The `request.url` origin does not match `origin` header from a forwarded action request. Aborting the action."),
      write,
    );
    expect(lines).toEqual([]);

    logError(request, { status: 500, statusText: "Internal Server Error", internal: true, data: "x" }, write);
    logError(request, new Error("loader failed"), write);
    expect(lines).toHaveLength(2);
  });

  it("項目は ErrorLog の6つまで", () => {
    const log = buildErrorLog(new Request("https://example.com/"), new Error("x"));
    expect(Object.keys(log).every((key) => ["type", "path", "status", "name", "message", "stack"].includes(key))).toBe(true);
  });
});

describe("詳細を持たない失敗のログ（D1 の失敗など、文に値を含みうるもの。specs/003-auth-mypage の contracts/logs-and-jobs.md）", () => {
  it("type・path（クエリを除く）・status（500）・name だけを出し、message と stack を持たない", () => {
    const error = new Error("D1_ERROR: SECRET_MESSAGE synthetic-user-0001");
    const log = buildDetaillessErrorLog(sensitiveRequest(), error);
    expect(log).toEqual({ type: "error", path: "/contact", status: 500, name: "Error" });
    const line = formatErrorLog(log);
    for (const secret of ["SECRET_MESSAGE", "synthetic-user-0001", "secret", "lat=", SECRET_COOKIE, "SECRET_SESSION_VALUE"]) {
      expect(line).not.toContain(secret);
    }
  });

  it("Error でない値は型の名前だけ。名前を持つエラーはその名前", () => {
    expect(buildDetaillessErrorLog(new Request("https://example.com/"), "token=SECRET")).toEqual({
      type: "error",
      path: "/",
      status: 500,
      name: "string",
    });
    class D1Failure extends Error {
      override name = "D1Failure";
    }
    expect(buildDetaillessErrorLog(new Request("https://example.com/a?b=c"), new D1Failure("x")).name).toBe("D1Failure");
  });
});
