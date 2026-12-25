// CSRF の確かめ（workers/csrf.ts。specs/003-auth-mypage の contracts/http.md の「CSRF の確かめ」、research.md R-17）。
// GET・HEAD は確かめない（真を返す）。サイトのオリジンは要求の URL から取る。
import { describe, expect, it } from "vitest";

import { isSameOriginRequest } from "../workers/csrf";

const SITE = "https://nishinari.example";

function post(headers: Record<string, string>, url = `${SITE}/profile`, method = "POST"): Request {
  return new Request(url, { method, headers });
}

describe("isSameOriginRequest: Origin がある", () => {
  it("要求の URL のオリジンと同じなら、Sec-Fetch-Site が何でも通す", () => {
    expect(isSameOriginRequest(post({ Origin: SITE }))).toBe(true);
    expect(isSameOriginRequest(post({ Origin: SITE, "Sec-Fetch-Site": "same-origin" }))).toBe(true);
    expect(isSameOriginRequest(post({ Origin: SITE, "Sec-Fetch-Site": "cross-site" }))).toBe(true);
    expect(isSameOriginRequest(post({ Origin: SITE, "Sec-Fetch-Site": "none" }))).toBe(true);
  });

  it("違うオリジンは、Sec-Fetch-Site が same-origin でも 拒む", () => {
    expect(isSameOriginRequest(post({ Origin: "https://evil.example" }))).toBe(false);
    expect(isSameOriginRequest(post({ Origin: "https://evil.example", "Sec-Fetch-Site": "same-origin" }))).toBe(false);
    expect(isSameOriginRequest(post({ Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" }))).toBe(false);
  });

  it("Origin: null は拒む（Sec-Fetch-Site が same-origin でも）", () => {
    expect(isSameOriginRequest(post({ Origin: "null" }))).toBe(false);
    expect(isSameOriginRequest(post({ Origin: "null", "Sec-Fetch-Site": "same-origin" }))).toBe(false);
  });

  it("URL でない Origin は拒む", () => {
    expect(isSameOriginRequest(post({ Origin: "not a url" }))).toBe(false);
    expect(isSameOriginRequest(post({ Origin: "not a url", "Sec-Fetch-Site": "same-origin" }))).toBe(false);
    expect(isSameOriginRequest(post({ Origin: "" }))).toBe(false);
  });

  it("ポート・スキーム・サブドメインの違うオリジンは拒む", () => {
    expect(isSameOriginRequest(post({ Origin: `${SITE}:8443` }))).toBe(false);
    expect(isSameOriginRequest(post({ Origin: "http://nishinari.example" }))).toBe(false);
    expect(isSameOriginRequest(post({ Origin: "https://sub.nishinari.example" }))).toBe(false);
  });

  it("ポートつきの要求の URL では、同じポートのオリジンだけ通す", () => {
    const url = "http://localhost:5173/profile";
    expect(isSameOriginRequest(post({ Origin: "http://localhost:5173" }, url))).toBe(true);
    expect(isSameOriginRequest(post({ Origin: "http://localhost:4173" }, url))).toBe(false);
    expect(isSameOriginRequest(post({ Origin: "http://localhost" }, url))).toBe(false);
  });
});

describe("isSameOriginRequest: Origin が無い", () => {
  it("Sec-Fetch-Site が same-origin なら通す", () => {
    expect(isSameOriginRequest(post({ "Sec-Fetch-Site": "same-origin" }))).toBe(true);
  });

  it.each(["same-site", "cross-site", "none", ""])("Sec-Fetch-Site が %j なら拒む", (value) => {
    expect(isSameOriginRequest(post({ "Sec-Fetch-Site": value }))).toBe(false);
  });

  it("どちらも無ければ拒む（curl や Playwright の request）", () => {
    expect(isSameOriginRequest(post({}))).toBe(false);
  });
});

describe("isSameOriginRequest: 方法", () => {
  it("GET・HEAD は確かめない（Origin も Sec-Fetch-Site も無くても通す）", () => {
    expect(isSameOriginRequest(new Request(`${SITE}/`, { method: "GET" }))).toBe(true);
    expect(isSameOriginRequest(new Request(`${SITE}/`, { method: "HEAD" }))).toBe(true);
    expect(isSameOriginRequest(new Request(`${SITE}/`, { method: "GET", headers: { Origin: "https://evil.example" } }))).toBe(true);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE", "OPTIONS"])("%s は確かめる", (method) => {
    expect(isSameOriginRequest(post({}, `${SITE}/anything`, method))).toBe(false);
    expect(isSameOriginRequest(post({ Origin: SITE }, `${SITE}/anything`, method))).toBe(true);
  });

  it("チェックインの口（F24。/izakaya_checkins と .data）も、よそのオリジンは拒む", () => {
    for (const path of ["/izakaya_checkins?locale=ja", "/izakaya_checkins.data?locale=ja"]) {
      expect(isSameOriginRequest(post({ Origin: "https://evil.example" }, `${SITE}${path}`))).toBe(false);
      expect(isSameOriginRequest(post({ "Sec-Fetch-Site": "cross-site" }, `${SITE}${path}`))).toBe(false);
      expect(isSameOriginRequest(post({ Origin: SITE }, `${SITE}${path}`))).toBe(true);
    }
  });

  it("存在しない URL・.data・内部の口にも同じ決まりを当てる", () => {
    for (const path of ["/contact", "/profile.data", "/auth/session", "/logout", "/__e2e/login"]) {
      expect(isSameOriginRequest(post({}, `${SITE}${path}`))).toBe(false);
      expect(isSameOriginRequest(post({ Origin: SITE }, `${SITE}${path}`))).toBe(true);
    }
  });
});
