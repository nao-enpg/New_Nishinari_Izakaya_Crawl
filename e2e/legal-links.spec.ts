// サイトの情報へのリンク（ログインの画面とマイページの一番下。specs/009-design-refresh の FR-021、C-031、contracts/screens.md の 1・6・8、tasks.md T050）。
// - F9 からフッターをやめた（2026-12-15 Nao が関門2で決めた）。お問い合わせ・利用規約・プライバシーポリシーへのリンクは、
//   ログインの画面（/login。未ログイン）の一番下と、マイページ（/profile。ログイン中）の一番下（お気に入りの節の下。Issue #69 までは、ログアウトのボタンの下）にだけ置く
// - 言語の指定を保つ（D-008。日英）。文言は今のフッターの訳語のまま
// - スマホの幅（390×844）で、いちばん下までスクロールすると、3つのリンクが見えて、下のナビに隠れない（要素の下の端がナビの上の端より上。
//   e2e/bottom-nav.spec.ts と同じ測り方）。押すと、言語を保ってその画面へ移る
// - X の共有のリンクと ©（コピーライト）は、どちらの画面にも無い
// 合成データだけを使う（ログインする人は合成の新しい人）。
import type { Locator, Page } from "@playwright/test";

import { expect, open, test, type Locale } from "./fixtures";
import { waitForAnimations } from "./helpers/f4-screens";
import {
  expectLegalLinksAtBottomOfMain,
  expectNoShareOrCopyright,
  LEGAL_LINK_TEXTS,
  legalLink,
  legalLinksNav,
  legalLinkTargets,
} from "./helpers/legal-links";
import { loginViaNav, mainNav, NAV_TEXTS, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

const MOBILE = { width: 390, height: 844 } as const;
const LOCALES = ["ja", "en"] as const;

/** 合成の名前（ログインする新しい人） */
const SYNTHETIC_USER_NAME = "合成のリンクの確かめ";

/** 文書のいちばん下までスクロールする（滑らかなスクロールにしない） */
async function scrollToBottom(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await waitForAnimations(page);
}

/** 要素の下の端（画面の上からの px） */
async function bottomOf(locator: Locator): Promise<number> {
  await expect(locator).toBeVisible();
  const box = (await locator.boundingBox())!;
  return box.y + box.height;
}

/** 3つのリンクが、下のナビ（スマホの幅）に隠れない */
async function expectNotHiddenByNav(page: Page, locale: Locale): Promise<void> {
  await scrollToBottom(page);
  const nav = mainNav(page, locale);
  await expect(nav).toBeVisible();
  const top = (await nav.boundingBox())!.y;
  expect(await bottomOf(legalLinksNav(page, locale))).toBeLessThanOrEqual(top + 0.5);
  for (const target of legalLinkTargets(locale)) {
    const link = legalLinksNav(page, locale).getByRole("link", { name: target.name, exact: true });
    expect(await bottomOf(link)).toBeLessThanOrEqual(top + 0.5);
    // 押せる大きさ（24px 以上の高さ。docs/design.md の 5）
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(24);
  }
}

/** ログインして、マイページを開き、動き出すのを待つ */
async function openProfile(page: Page, locale: Locale, googleSub: string): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name: SYNTHETIC_USER_NAME });
  await open(page, "/", { locale });
  await loginViaNav(page, locale);
  await page.goto(`/profile?locale=${locale}`);
  await waitForHydration(page);
}

test.describe("ログインの画面の一番下のリンク（/login。未ログイン）", () => {
  test.use({ viewport: MOBILE });

  for (const locale of LOCALES) {
    test(`${locale}: 3つのリンクが本文の一番下にあり、言語を保ち、ナビに隠れない。X の共有と © は無い`, async ({ page }) => {
      await open(page, "/login", { locale });
      await waitForHydration(page);
      await expectLegalLinksAtBottomOfMain(page, locale);
      // ログインのボタンより後（本文の一番下）
      const button = page.getByRole("main").getByRole("button", { name: NAV_TEXTS[locale].loginButton, exact: true });
      const follows = await button.evaluate((el, label) => {
        const nav = [...document.querySelectorAll("main nav")].find((n) => n.getAttribute("aria-label") === label)!;
        return !!(el.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING);
      }, LEGAL_LINK_TEXTS[locale].label);
      expect(follows).toBe(true);
      await expectNotHiddenByNav(page, locale);
      await expectNoShareOrCopyright(page);
    });

    test(`${locale}: 押すと、言語を保って利用規約へ移る`, async ({ page }) => {
      await open(page, "/login", { locale });
      await waitForHydration(page);
      await scrollToBottom(page);
      await legalLink(page, locale, "terms").click();
      await expect(page).toHaveURL((url) => url.pathname === "/terms" && url.searchParams.get("locale") === locale);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
    });
  }

  test("JavaScript を止めても、3つのリンクがあり、ふつうのリンクで動く", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL: baseURL!, javaScriptEnabled: false, viewport: MOBILE });
    try {
      const page = await context.newPage();
      await page.goto("/login?locale=en");
      await expect(page.locator("html[data-hydrated]")).toHaveCount(0);
      await expectLegalLinksAtBottomOfMain(page, "en");
      await legalLink(page, "en", "privacy").click();
      await expect(page).toHaveURL((url) => url.pathname === "/privacy_policy" && url.searchParams.get("locale") === "en");
    } finally {
      await context.close();
    }
  });
});

test.describe("マイページの一番下のリンク（/profile。ログイン中）", () => {
  test.use({ viewport: MOBILE });

  for (const locale of LOCALES) {
    test(`${locale}: 3つのリンクがお気に入りの節の下（本文の一番下）にあり、言語を保ち、ナビに隠れない。X の共有と © は無い`, async ({ page }, testInfo) => {
      await openProfile(page, locale, uniqueGoogleSub(testInfo));
      await expectLegalLinksAtBottomOfMain(page, locale);
      // 並びは、お気に入りの節 → ログアウトの行 → 3つのリンク（C-046。Issue #69〜2026-12-24 は、ログアウトのボタン → お気に入りの節 → 3つのリンク）
      const order = await page.getByRole("main").evaluate((main, label) => {
        const follows = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        const nav = [...main.querySelectorAll("nav")].find((el) => el.getAttribute("aria-label") === label)!;
        const favorites = main.querySelector("section[aria-labelledby]");
        const logoutButton = main.querySelector('form[action^="/logout"] button');
        return {
          favoritesBeforeLogout: logoutButton !== null && favorites !== null && follows(favorites, logoutButton),
          logoutBeforeLinks: logoutButton !== null && follows(logoutButton, nav),
        };
      }, LEGAL_LINK_TEXTS[locale].label);
      expect(order).toEqual({ favoritesBeforeLogout: true, logoutBeforeLinks: true });
      await expectNotHiddenByNav(page, locale);
      await expectNoShareOrCopyright(page);
    });

    test(`${locale}: 押すと、言語を保ってお問い合わせへ移る`, async ({ page }, testInfo) => {
      await openProfile(page, locale, uniqueGoogleSub(testInfo));
      await scrollToBottom(page);
      await legalLink(page, locale, "contact").click();
      await expect(page).toHaveURL((url) => url.pathname === "/contact" && url.searchParams.get("locale") === locale);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
    });
  }
});
