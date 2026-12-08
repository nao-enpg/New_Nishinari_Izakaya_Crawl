// アプリ内ブラウザの判定（app/lib/auth/in-app-browser.ts。specs/003-auth-mypage の contracts/session.md の「アプリ内ブラウザの判定」、
// research.md R-13、tasks.md T066）。利用者エージェントの文字列はすべて合成（実在の人の値ではない、ふつうの形）。
import { describe, expect, it } from "vitest";

import { isInAppBrowser } from "../../app/lib/auth/in-app-browser";

describe("アプリ内ブラウザ（真）", () => {
  it.each([
    [
      "X（Twitter）",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/10.0",
    ],
    [
      "LINE",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/13.0.0",
    ],
    [
      "Instagram",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0.0",
    ],
    [
      "Facebook（FBAN）",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBDV/iPhone14,2]",
    ],
    [
      "Facebook（FBAV）",
      "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 [FBAV/400.0.0.0.0]",
    ],
    [
      "Facebook（FB_IAB）",
      "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 FB_IAB/FB4A;",
    ],
    [
      "TikTok（BytedanceWebview）",
      "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 BytedanceWebview/d8a21c6",
    ],
    [
      "TikTok（musical_ly）",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_30.0.0",
    ],
    [
      "Android の WebView 一般",
      "Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230901.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36",
    ],
  ])("%s", (_name, userAgent) => {
    expect(isInAppBrowser(userAgent)).toBe(true);
  });
});

describe("ふつうのブラウザ・対象にしないもの（偽）", () => {
  it.each([
    [
      "iPhone の Safari",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    ],
    [
      "Android の Chrome",
      "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
    ],
    [
      "パソコンの Chrome",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    ],
    [
      "パソコンの Edge",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
    ],
    ["パソコンの Firefox", "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0"],
    [
      "パソコンの Safari",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
    ],
    [
      "iOS の WebView 一般（Safari/ を含まない。対象にしない。R-13）",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
    ],
    ["空の文字列", ""],
  ])("%s", (_name, userAgent) => {
    expect(isInAppBrowser(userAgent)).toBe(false);
  });

  it("大文字小文字はそのまま比べる（小文字の twitter は対象にしない）", () => {
    expect(isInAppBrowser("Mozilla/5.0 synthetic twitter-like")).toBe(false);
  });
});
