// 計測に送る referrer（app/lib/analytics-referrer.ts。specs/003-auth-mypage の tasks.md T039、research.md R-18）。
// Google ログインの中継（自サイトの /__/auth/ の URL）を経由した page_view の referrer を、オリジンだけにする。
// 中継の URL のクエリには、ログインの途中の値が入りうるため、計測の送り先に出さない。
import { describe, expect, it } from "vitest";

import { analyticsReferrer } from "../app/lib/analytics-referrer";

const ORIGIN = "https://nishinari.example";

describe("analyticsReferrer", () => {
  it.each([
    [`${ORIGIN}/__/auth/handler?apiKey=dummy&state=abc`],
    [`${ORIGIN}/__/auth/handler`],
    [`${ORIGIN}/__/auth/iframe?apiKey=dummy`],
  ])("自サイトの /__/auth/ の URL はオリジンだけにする: %s", (referrer) => {
    expect(analyticsReferrer(referrer, ORIGIN)).toBe(`${ORIGIN}/`);
  });

  it.each([
    [`${ORIGIN}/`],
    [`${ORIGIN}/izakayas?locale=en`],
    [`${ORIGIN}/__/authx`],
    [`${ORIGIN}/__/auth`],
    [`${ORIGIN}/profile?next=/__/auth/handler`],
  ])("自サイトのほかの URL はそのまま: %s", (referrer) => {
    expect(analyticsReferrer(referrer, ORIGIN)).toBe(referrer);
  });

  it.each([
    ["https://example.com/"],
    ["https://example.com/__/auth/handler?apiKey=dummy"],
    ["https://nishinari.example.evil.example/__/auth/handler"],
    ["http://nishinari.example/__/auth/handler"],
  ])("外のサイトはそのまま（オリジンが同じでないものを含む）: %s", (referrer) => {
    expect(analyticsReferrer(referrer, ORIGIN)).toBe(referrer);
  });

  it("空はそのまま", () => {
    expect(analyticsReferrer("", ORIGIN)).toBe("");
  });

  it.each([["not a url"], ["/__/auth/handler"], ["::::"]])("URL として読めない値はそのまま: %s", (referrer) => {
    expect(analyticsReferrer(referrer, ORIGIN)).toBe(referrer);
  });
});
