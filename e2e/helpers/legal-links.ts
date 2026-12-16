// ログインの画面とマイページの一番下の、サイトの情報へのリンク（specs/009-design-refresh の FR-021、C-031、contracts/screens.md の 6・8、tasks.md T050）。
// F9 からフッターをやめ、お問い合わせ・利用規約・プライバシーポリシーへのリンクは、ログインの画面（/login）とマイページ（/profile）の一番下にだけ置く。
// 文言は今のフッターの訳語（footer.contact・footer.terms_of_use・footer.privacy_policy）のまま。並びの名前は legal_links.label（data-model.md の 3 の案）
import type { Locator, Page } from "@playwright/test";

import { expect, type Locale } from "../fixtures";

export const LEGAL_LINK_TEXTS: Record<Locale, { label: string; contact: string; terms: string; privacy: string }> = {
  ja: { label: "サイトの情報", contact: "お問い合わせ", terms: "利用規約", privacy: "プライバシーポリシー" },
  en: { label: "Site information", contact: "Contact Us", terms: "Terms of Use", privacy: "Privacy Policy" },
};

/** 3つのリンクの名前と行き先（この順に並ぶ） */
export function legalLinkTargets(locale: Locale): readonly { name: string; path: string }[] {
  const t = LEGAL_LINK_TEXTS[locale];
  return [
    { name: t.contact, path: "/contact" },
    { name: t.terms, path: "/terms" },
    { name: t.privacy, path: "/privacy_policy" },
  ];
}

/** 名前 legal_links.label の navigation（本文〈main〉の中） */
export function legalLinksNav(page: Page, locale: Locale): Locator {
  return page.getByRole("main").getByRole("navigation", { name: LEGAL_LINK_TEXTS[locale].label, exact: true });
}

/** 3つのリンクの中の1つ */
export function legalLink(page: Page, locale: Locale, key: "contact" | "terms" | "privacy"): Locator {
  return legalLinksNav(page, locale).getByRole("link", { name: LEGAL_LINK_TEXTS[locale][key], exact: true });
}

/**
 * 3つのリンクが、言語の指定を保った行き先で、この順に1つずつある。並びの中のリンクはこの3つだけで、
 * 並びは本文（main）の一番下（本文の中のリンクとボタンのうち、最後の3つがこの並びのリンク）
 */
export async function expectLegalLinksAtBottomOfMain(page: Page, locale: Locale): Promise<void> {
  const nav = legalLinksNav(page, locale);
  await expect(nav).toHaveCount(1);
  await expect(nav).toBeVisible();
  const targets = legalLinkTargets(locale);
  await expect(nav.getByRole("link")).toHaveText(targets.map((target) => target.name));
  for (const target of targets) {
    const link = nav.getByRole("link", { name: target.name, exact: true });
    await expect(link).toHaveCount(1);
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", `${target.path}?locale=${locale}`);
  }
  const lastControls = await page.getByRole("main").evaluate((main, label) => {
    const nav = [...main.querySelectorAll("nav")].find((el) => el.getAttribute("aria-label") === label) ?? null;
    const focusable = [...main.querySelectorAll("a[href], button, input, select, textarea")];
    return focusable.slice(-3).map((el) => ({ inNav: nav !== null && nav.contains(el), text: el.textContent }));
  }, LEGAL_LINK_TEXTS[locale].label);
  expect(lastControls).toEqual(targets.map((target) => ({ inNav: true, text: target.name })));
}

/** 画面のどこにも、X の共有のリンクと ©（コピーライト）が無い（FR-021。旅程表の公開の X での共有〈F5〉は別の画面） */
export async function expectNoShareOrCopyright(page: Page): Promise<void> {
  await expect(page.locator('a[href*="x.com/"], a[href*="twitter.com/"]')).toHaveCount(0);
  await expect(page.locator('img[src="/images/x-logo.svg"]')).toHaveCount(0);
  await expect(page.getByText("©")).toHaveCount(0);
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
}
