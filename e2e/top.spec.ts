// トップ（specs/001-foundation/spec.md の US1 シナリオ1・2・6、FR-002・FR-004・FR-014、contracts/locale.md）。
// 文言は台帳（docs/legacy/source/locales/views.*.yml、docs/legacy/screens.md S00・S01）から起こした。
// 新しい文言（X のロゴの alt。2026-12-05 に Nao が承認）は、辞書と同じ値を期待する。
// Google のロゴは飾り（alt が空）で、ボタンの名前は「Googleログイン」だけ（D-028）。
import type { Page } from "@playwright/test";

import { expect, open, test, type Locale } from "./fixtures";

interface TopTexts {
  siteName: string;
  login: string;
  description: string;
  izakaya: string;
  izakayaDescription: string;
  plan: string;
  planDescription: string;
  contact: string;
  terms: string;
  privacy: string;
  tag: string;
  copyright: string;
}

const TEXTS: Record<Locale, TopTexts> = {
  ja: {
    siteName: "西成泥酔旅行",
    login: "Googleログイン",
    description: "大阪西成で飲み歩きするあなたに最高の居酒屋情報を提供します",
    izakaya: "呑みに行く",
    izakayaDescription: "行きたい居酒屋を検索できます",
    plan: "呑み計画を立てる",
    planDescription: "最高の飲み歩き計画を作れます",
    contact: "お問い合わせ",
    terms: "利用規約",
    privacy: "プライバシーポリシー",
    tag: "#西成泥酔旅行",
    copyright: "©西成泥酔旅行",
  },
  en: {
    siteName: "Nishinari Izakaya Crawl",
    login: "Google Login",
    description: "Providing the best izakaya information for you to izakaya crawl in Osaka Nishinari",
    izakaya: "Go Drinking",
    izakayaDescription: "You can search for the izakaya you want to go to",
    plan: "Make a Drinking Plan",
    planDescription: "You can create the best izakaya crawl plan",
    contact: "Contact Us",
    terms: "Terms of Use",
    privacy: "Privacy Policy",
    tag: "#Nishinari_Izakaya_Crawl",
    copyright: "©Nishinari Izakaya Crawl",
  },
};

/** 現行の X の共有の URL（`CGI.escape("#{t('footer.tag')} https://nishinari-izakaya.net")`。空白は +） */
const X_SHARE_URL: Record<Locale, string> = {
  ja: "https://x.com/intent/tweet?text=%23%E8%A5%BF%E6%88%90%E6%B3%A5%E9%85%94%E6%97%85%E8%A1%8C+https%3A%2F%2Fnishinari-izakaya.net",
  en: "https://x.com/intent/tweet?text=%23Nishinari_Izakaya_Crawl+https%3A%2F%2Fnishinari-izakaya.net",
};

async function expectTop(page: Page, locale: Locale) {
  const t = TEXTS[locale];
  await expect(page.locator("html")).toHaveAttribute("lang", locale);

  // ヘッダー（FR-002）
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: t.siteName, exact: true })).toHaveAttribute("href", `/?locale=${locale}`);
  await expect(header.getByRole("link", { name: "JP", exact: true })).toBeVisible();
  await expect(header.getByRole("link", { name: "EN", exact: true })).toBeVisible();
  // ログインは /login へのリンク（JavaScript が動けば、その場で始める。F3 の contracts/screens.md の「ヘッダー」）
  const login = header.getByRole("link", { name: t.login, exact: true });
  await expect(login).toBeVisible();
  await expect(login).toHaveAttribute("href", new RegExp(`^/login\\?locale=${locale}&return_to=`));
  await expect(login.locator("img")).toHaveAttribute("alt", "");

  // 見出し（Q-007: どちらの言語でも英語。日本語の画面では、その部分の言語を英語と示す）
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Welcome to DEEP OSAKA");
  if (locale === "ja") await expect(heading).toHaveAttribute("lang", "en");

  // 説明とカード2枚（FR-014）。カードのリンクの名前は aria-label（izakaya・plan の訳語）
  const main = page.getByRole("main");
  await expect(main.getByText(t.description, { exact: true })).toBeVisible();
  const cards = [
    { name: t.izakaya, description: t.izakayaDescription, href: `/izakayas?locale=${locale}` },
    { name: t.plan, description: t.planDescription, href: `/plans?locale=${locale}` },
  ];
  for (const card of cards) {
    const link = main.getByRole("link", { name: card.name, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", card.href);
    await expect(link.getByRole("heading", { level: 2 })).toHaveText(card.name);
    await expect(link).toContainText(card.description);
  }

  // フッター（FR-004。トップだけに出す。Q-003）
  const footer = page.getByRole("contentinfo");
  for (const [name, path] of [
    [t.contact, "/contact"],
    [t.terms, "/terms"],
    [t.privacy, "/privacy_policy"],
  ] as const) {
    await expect(footer.getByRole("link", { name, exact: true })).toHaveAttribute("href", `${path}?locale=${locale}`);
  }
  const share = footer.locator('a[href^="https://x.com/"]');
  await expect(share).toHaveCount(1);
  await expect(share).toHaveAttribute("href", X_SHARE_URL[locale]);
  await expect(share).toHaveAttribute("target", "_blank");
  await expect(share).toHaveAttribute("rel", "noopener noreferrer");
  await expect(share.locator("img")).toHaveAttribute("src", "/images/x-logo.svg");
  await expect(share.locator("img")).toHaveAttribute("alt", /\S/);
  await expect(footer.getByText(t.copyright, { exact: true })).toBeVisible();
}

test.describe("トップ（/）", () => {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`言語の指定が無いと日本語（${colorScheme}）`, async ({ page }) => {
      const response = await open(page, "/", { colorScheme });
      expect(response?.status()).toBe(200);
      await expectTop(page, "ja");
    });

    test(`?locale=en で英語（${colorScheme}）`, async ({ page }) => {
      const response = await open(page, "/", { locale: "en", colorScheme });
      expect(response?.status()).toBe(200);
      await expectTop(page, "en");
    });
  }

  for (const colorScheme of ["light", "dark"] as const) {
    test(`キーボードでカードに移ると、写真の上でも見える二色の輪が出る（${colorScheme}）`, async ({ page }) => {
      await open(page, "/", { colorScheme });
      const card = page.getByRole("main").getByRole("link", { name: TEXTS.ja.izakaya, exact: true });
      // Tab でカードまで進む（ヘッダーのリンクとボタンの後）
      for (let i = 0; i < 10 && !(await card.evaluate((el) => el === document.activeElement)); i++) {
        await page.keyboard.press("Tab");
      }
      await expect(card).toBeFocused();
      const ring = await card.evaluate((el) => {
        const style = getComputedStyle(el);
        // 比べる色を、同じ変数を使った要素から読む（ブラウザの色の表し方に合わせるため）
        const probe = document.createElement("span");
        document.body.append(probe);
        probe.style.color = "var(--photo-focus)";
        const light = getComputedStyle(probe).color;
        probe.style.color = "var(--photo-focus-shadow)";
        const dark = getComputedStyle(probe).color;
        probe.remove();
        return { style: style.outlineStyle, width: style.outlineWidth, color: style.outlineColor, shadow: style.boxShadow, light, dark };
      });
      expect(ring.style).toBe("solid");
      expect(ring.width).toBe("2px");
      expect(ring.color).toBe(ring.light);
      expect(ring.shadow).toContain(ring.dark);
      expect(ring.shadow).toContain("6px");
    });
  }

  test("?locale=ja で日本語", async ({ page }) => {
    await open(page, "/", { locale: "ja" });
    await expectTop(page, "ja");
  });

  test("背景は写真（AVIF と JPEG、幅 1280 と 2560 から選ぶ）", async ({ page }) => {
    await open(page, "/");
    const backgrounds = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("body *")]
        .map((element) => getComputedStyle(element).backgroundImage)
        .filter((value) => value !== "none")
        .join("\n"),
    );
    expect(backgrounds).toMatch(/\/images\/top-(1280|2560)\.(avif|jpg)/);
    expect(backgrounds).toMatch(/\/images\/beer\.(avif|jpg)/);
    expect(backgrounds).toMatch(/\/images\/cheers\.(avif|jpg)/);
  });
});
