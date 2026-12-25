// 自動で動くブラウザの見分け（app/lib/google/automated-agent.ts。Places UI Kit の回数を減らす案 A）。User-Agent は合成の文字。
import { describe, expect, it } from "vitest";

import { isAutomatedAgent } from "../app/lib/google/automated-agent";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const MAC_CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

describe("isAutomatedAgent", () => {
  it.each([
    ["iPhone の Safari", IPHONE_SAFARI],
    ["Android の Chrome", ANDROID_CHROME],
    ["Mac の Chrome", MAC_CHROME],
    ["機種名に bot を含むスマホ", "Mozilla/5.0 (Linux; Android 14; CUBOT X70) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36"],
  ])("人のブラウザ（%s）は false", (_name, userAgent) => {
    expect(isAutomatedAgent({ userAgent, webdriver: false })).toBe(false);
  });

  it.each([
    ["Googlebot（スマホ）", "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"],
    ["Google-InspectionTool", "Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)"],
    ["Bingbot", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/143.0.0.0 Safari/537.36"],
    ["名乗りの形の知らないクローラー", "Mozilla/5.0 (compatible; ExampleCrawler/1.0; +https://example.com/crawler)"],
    ["ヘッドレスの Chrome", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/143.0.0.0 Safari/537.36"],
    ["Lighthouse", `${MAC_CHROME} Chrome-Lighthouse`],
  ])("クローラーと道具（%s）は true", (_name, userAgent) => {
    expect(isAutomatedAgent({ userAgent })).toBe(true);
  });

  it("navigator.webdriver が true なら、User-Agent が人のものでも true", () => {
    expect(isAutomatedAgent({ userAgent: IPHONE_SAFARI, webdriver: true })).toBe(true);
  });

  it("navigator が無い・User-Agent が無いときは false（判断できないときは人として扱う）", () => {
    expect(isAutomatedAgent(null)).toBe(false);
    expect(isAutomatedAgent(undefined)).toBe(false);
    expect(isAutomatedAgent({})).toBe(false);
  });
});
