// 画面の下のナビ（スマホ）とヘッダーのナビ（パソコン）（specs/009-design-refresh の FR-006〜FR-009、SC-003、contracts/screens.md の 1・2、
// research.md R-03、data-model.md の 2・3、tasks.md T012）。
// - スマホの幅（390×844）: 下に貼り付く4項目（ホーム・さがす・旅程表・ログイン／マイページ）。トップ・一覧・旅程表の一覧・マイページから、ほかの3つへ1回の押下で行ける。
//   4項目ともアイコンと見える文字（C-046。2026-12-24 から。F9 では今いる項目だけ文字だった）。今いる項目に aria-current="page"。押せる大きさ 48×44px 以上。
//   いちばん狭い幅（320px）でも、4つの文字はどれも1行
// - ?locale=en で開くとナビのリンクが locale=en を保つ。JavaScript を止めても、ふつうのリンクで動く（FR-007、D-008）
// - 未ログインの4つ目は「ログイン」（nav.login）で `/login?locale=<言語>&return_to=<今の道とクエリ。言語の指定を含む>`（URL を分けて比べる）。
//   英語の一覧 /izakayas?locale=en&shown=20 から押してログインすると、同じ URL に戻る。ログイン中は「マイページ」
// - 一覧の最後のカード・ログインの画面とマイページの一番下のリンク（F9 からフッターは無い。FR-021）・帯の知らせ（F7）がナビに隠れない（要素の下の端がナビの上の端より上。帯はナビの上）。Tab で移した部品もナビの下に隠れない（FR-008）
// - 入力欄にフォーカスがあり、visualViewport の高さが 75% 未満で、scale がほぼ 1 のときだけ、ナビが見えなくなり inert になる（R-03）
// - パソコンの幅（1280×800）では下のナビが無く、ヘッダーに4項目が文字で並ぶ。名前 nav.label の navigation は、どの幅でも見えるのが1つだけ（ほかの名前の <nav> は数えない）
// - ヘッダーの右上は言語の切り替え（JP / EN）だけ。サイト名はトップへのリンク（FR-009）
// ナビの文言（nav.*）は辞書にまだ無いので、e2e/helpers/login.ts の NAV_TEXTS（data-model.md の 3 の案）を使う。合成データだけを使う。
import type { ElementHandle, Locator, Page } from "@playwright/test";

import { expect, open, test, type Locale } from "./fixtures";
import { actionNotice } from "./helpers/action-notice";
import { gotoAndHydrate, waitForAnimations } from "./helpers/f4-screens";
import { legalLinksNav, legalLinkTargets } from "./helpers/legal-links";
import { E2E_LIST_SEED, waitForSeedWritten } from "./helpers/list-seed";
import {
  loginPageButton,
  loginViaNav,
  mainNav,
  NAV_TEXTS,
  navLoginLink,
  navMypageLink,
  setE2eLogin,
  uniqueGoogleSub,
  waitForHydration,
} from "./helpers/login";

const MOBILE = { width: 390, height: 844 } as const;
const DESKTOP = { width: 1280, height: 800 } as const;

/** ヘッダーのサイト名（header.title）と、一覧の「近くの10件」（帯の知らせを出すのに使う。F20 の文言） */
const TEXTS: Record<Locale, { siteName: string; nearby: string; searchByName: string }> = {
  ja: { siteName: "西成泥酔旅行", nearby: "近くの10件", searchByName: "店名でさがす" },
  en: { siteName: "Nishinari Izakaya Crawl", nearby: "10 nearby", searchByName: "Search by name" },
};

/** ナビの項目（data-model.md の 2 の順）。4つ目はログインの有無で替わる */
type ItemKey = "home" | "search" | "plans" | "mypage";
const ITEM_PATHS: Record<ItemKey, string> = { home: "/", search: "/izakayas", plans: "/plans", mypage: "/profile" };
const ITEM_KEYS: readonly ItemKey[] = ["home", "search", "plans", "mypage"];

/** 合成の名前（ログインする新しい人） */
const SYNTHETIC_USER_NAME = "合成のナビの確かめ";

/** ナビの中の項目のリンク */
function navLink(page: Page, locale: Locale, key: ItemKey | "login"): Locator {
  return mainNav(page, locale).getByRole("link", { name: NAV_TEXTS[locale][key], exact: true });
}

/** 今の画面のパスとクエリ */
function placeOf(page: Page): string {
  const url = new URL(page.url());
  return url.pathname + url.search;
}

/** href を道とクエリに分ける */
function parseHref(href: string | null): URL {
  expect(href).not.toBeNull();
  return new URL(href!, "http://e2e.invalid");
}

/** 見えているナビの上の端（画面の上からの px） */
async function navTop(page: Page, locale: Locale = "ja"): Promise<number> {
  const nav = mainNav(page, locale);
  await expect(nav).toHaveCount(1);
  await expect(nav).toBeVisible();
  return (await nav.boundingBox())!.y;
}

/** 要素の下の端（画面の上からの px） */
async function bottomOf(locator: Locator): Promise<number> {
  await expect(locator).toBeVisible();
  const box = (await locator.boundingBox())!;
  return box.y + box.height;
}

/** 文書のいちばん下までスクロールする（滑らかなスクロールにしない） */
async function scrollToBottom(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await waitForAnimations(page);
}

/**
 * リンクの中に、この文字が見える形である（sr-only のように 1px に切り抜いた文字や、隠した文字でない）。
 * アイコンだけの項目は、文字が見えない（読み上げの名前は別に持つ）
 */
async function hasVisibleText(link: Locator, text: string): Promise<boolean> {
  return link.evaluate((element, text) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (!(node.textContent ?? "").includes(text)) continue;
      let hidden = false;
      for (let ancestor = node.parentElement; ancestor !== null && ancestor !== element.parentElement; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor);
        const rect = ancestor.getBoundingClientRect();
        if (
          style.display === "none" ||
          style.visibility === "hidden" ||
          Number(style.opacity) === 0 ||
          style.clipPath === "inset(50%)" ||
          style.clip === "rect(0px, 0px, 0px, 0px)" ||
          (style.overflow === "hidden" && rect.width <= 1 && rect.height <= 1)
        ) {
          hidden = true;
          break;
        }
      }
      if (!hidden) return true;
    }
    return false;
  }, text);
}

/** ナビ（の要素か、その祖先）が見た目から消えている（display・visibility・opacity・大きさ 0・画面の外） */
function isVisuallyGone(handle: ElementHandle<HTMLElement | SVGElement>): Promise<boolean> {
  return handle.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return true;
    if (rect.top >= window.innerHeight || rect.bottom <= 0) return true;
    for (let node: Element | null = element; node !== null; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return true;
    }
    return false;
  });
}

/** ナビ（の要素か、その祖先）に inert が付いている */
function isInert(handle: ElementHandle<HTMLElement | SVGElement>): Promise<boolean> {
  return handle.evaluate((element) => element.closest("[inert]") !== null);
}

/**
 * window.visualViewport の高さと拡大率を差し替え、resize を送る（スマホのキーボードが出たときの代わり。research.md R-03）。
 * height が null なら差し替えを外す（本物の値に戻す）。window にも resize を送る
 */
async function setVisualViewport(page: Page, viewport: { height: number; scale: number } | null): Promise<void> {
  await page.evaluate((viewport) => {
    const visual = window.visualViewport!;
    if (viewport === null) {
      delete (visual as unknown as Record<string, unknown>).height;
      delete (visual as unknown as Record<string, unknown>).scale;
    } else {
      Object.defineProperty(visual, "height", { configurable: true, get: () => viewport.height });
      Object.defineProperty(visual, "scale", { configurable: true, get: () => viewport.scale });
    }
    visual.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new Event("resize"));
  }, viewport);
}

/** 差し替えた後、画面が変わるなら変わり終わるまで待つ（変わらないことを確かめる前に呼ぶ） */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await page.waitForTimeout(300);
  await waitForAnimations(page);
}

/** ヘッダーの右上は言語の切り替えだけ。サイト名はトップへのリンク。ヘッダーの中のリンクは、サイト名・JP・EN と（パソコンの幅なら）ナビの4項目だけ。ボタンは無い */
async function expectHeader(page: Page, locale: Locale, navLinksInHeader: number): Promise<void> {
  const header = page.getByRole("banner");
  const siteName = header.getByRole("link", { name: TEXTS[locale].siteName, exact: true });
  await expect(siteName).toHaveAttribute("href", `/?locale=${locale}`);
  const jp = header.getByRole("link", { name: "JP", exact: true });
  const en = header.getByRole("link", { name: "EN", exact: true });
  await expect(jp).toBeVisible();
  await expect(en).toBeVisible();
  await expect(header.getByRole("link")).toHaveCount(3 + navLinksInHeader);
  await expect(header.getByRole("button")).toHaveCount(0);
  // 言語の切り替えは、サイト名より右（右上）
  const siteBox = (await siteName.boundingBox())!;
  for (const language of [jp, en]) {
    expect((await language.boundingBox())!.x).toBeGreaterThan(siteBox.x + siteBox.width);
  }
}

// ---- スマホの幅 --------------------------------------------------------------------------------

test.describe("スマホの幅（390×844）", () => {
  test.use({ viewport: MOBILE });

  test("ログイン中、トップ・一覧・旅程表の一覧・マイページから、ほかの3つへナビの1回の押下で行ける。今いる項目に aria-current=\"page\"", async ({ page }, testInfo) => {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: SYNTHETIC_USER_NAME });
    await open(page, "/", { locale: "ja" });
    await loginViaNav(page, "ja");

    for (const from of ITEM_KEYS) {
      await gotoAndHydrate(page, ITEM_PATHS[from], "ja");
      // 今いる項目だけが aria-current="page"
      for (const key of ITEM_KEYS) {
        const link = navLink(page, "ja", key);
        await expect(link).toBeVisible();
        if (key === from) await expect(link).toHaveAttribute("aria-current", "page");
        else await expect(link).not.toHaveAttribute("aria-current", "page");
      }
      for (const to of ITEM_KEYS.filter((key) => key !== from)) {
        await gotoAndHydrate(page, ITEM_PATHS[from], "ja");
        await navLink(page, "ja", to).click();
        await expect(page).toHaveURL((url) => url.pathname === ITEM_PATHS[to] && url.searchParams.get("locale") === "ja");
        await expect(navLink(page, "ja", to)).toHaveAttribute("aria-current", "page");
      }
    }
  });

  test("4項目ともアイコンと見える文字（C-046）。今いる項目だけ aria-current。押せる大きさは 48×44px 以上", async ({ page }) => {
    await open(page, "/izakayas", { locale: "ja" });
    await waitForHydration(page);
    const items = [
      { key: "home" as const, current: false },
      { key: "search" as const, current: true },
      { key: "plans" as const, current: false },
      { key: "login" as const, current: false },
    ];
    for (const item of items) {
      const link = navLink(page, "ja", item.key);
      await expect(link).toBeVisible();
      await expect(link).toHaveAccessibleName(NAV_TEXTS.ja[item.key]);
      expect(await hasVisibleText(link, NAV_TEXTS.ja[item.key]), `${item.key} の文字が見える`).toBe(true);
      if (item.current) await expect(link).toHaveAttribute("aria-current", "page");
      else await expect(link).not.toHaveAttribute("aria-current", /.*/);
      const box = (await link.boundingBox())!;
      expect(box.width, `${item.key} の幅`).toBeGreaterThanOrEqual(48);
      expect(box.height, `${item.key} の高さ`).toBeGreaterThanOrEqual(44);
    }
    await expect(mainNav(page, "ja").getByRole("link")).toHaveCount(4);
  });

  test("?locale=en で開くと、ナビのリンクが locale=en を保つ", async ({ page }) => {
    await open(page, "/izakayas", { locale: "en" });
    await waitForHydration(page);
    for (const key of ["home", "search", "plans"] as const) {
      const href = parseHref(await navLink(page, "en", key).getAttribute("href"));
      expect(href.pathname).toBe(ITEM_PATHS[key]);
      expect(href.searchParams.get("locale")).toBe("en");
    }
    const login = parseHref(await navLoginLink(page, "en").getAttribute("href"));
    expect(login.pathname).toBe("/login");
    expect(login.searchParams.get("locale")).toBe("en");
    // 押すと英語のまま移る
    await navLink(page, "en", "plans").click();
    await expect(page).toHaveURL((url) => url.pathname === "/plans" && url.searchParams.get("locale") === "en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });

  test("JavaScript を止めても、ナビはふつうのリンクで動き、言語を保つ", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL: baseURL!, javaScriptEnabled: false, viewport: MOBILE });
    try {
      const page = await context.newPage();
      await page.goto("/?locale=en");
      await expect(page.locator("html[data-hydrated]")).toHaveCount(0);
      await expect(mainNav(page, "en")).toBeVisible();
      await navLink(page, "en", "search").click();
      await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.searchParams.get("locale") === "en");
      await navLink(page, "en", "plans").click();
      await expect(page).toHaveURL((url) => url.pathname === "/plans" && url.searchParams.get("locale") === "en");
      await navLink(page, "en", "home").click();
      await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("locale") === "en");
      await navLoginLink(page, "en").click();
      await expect(page).toHaveURL(
        (url) => url.pathname === "/login" && url.searchParams.get("locale") === "en" && url.searchParams.get("return_to") === "/?locale=en",
      );
    } finally {
      await context.close();
    }
  });

  test("未ログインの4つ目は「ログイン」で、押すと /login（locale と、今の道とクエリの return_to）。英語の一覧 /izakayas?locale=en&shown=20 からログインすると同じ URL（種の書き込みの後）に戻り、4つ目が「マイページ」になる", async ({ page }, testInfo) => {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: SYNTHETIC_USER_NAME });
    // 一覧は、動き出した後に URL の末尾へ種が書き込まれる（F13）。戻り先はその URL（ログインの後も同じ並び）
    const place = `/izakayas?locale=en&shown=20&random=${E2E_LIST_SEED}`;
    await page.goto("/izakayas?locale=en&shown=20");
    await waitForHydration(page);
    await waitForSeedWritten(page);
    expect(placeOf(page)).toBe(place);

    await expect(navMypageLink(page, "en")).toHaveCount(0);
    const login = navLoginLink(page, "en");
    await expect(login).toBeVisible();
    // href は URL を分けて、道とクエリの値で比べる（contracts/screens.md の 2）
    const href = parseHref(await login.getAttribute("href"));
    expect(href.pathname).toBe("/login");
    expect(href.searchParams.get("locale")).toBe("en");
    expect(href.searchParams.get("return_to")).toBe(place);

    await login.click();
    await expect(page).toHaveURL(
      (url) => url.pathname === "/login" && url.searchParams.get("locale") === "en" && url.searchParams.get("return_to") === place,
    );
    await waitForHydration(page);
    await loginPageButton(page, "en").click();
    await expect(navMypageLink(page, "en")).toBeVisible();
    expect(placeOf(page)).toBe(place);
    await expect(navLoginLink(page, "en")).toHaveCount(0);
    const mypage = parseHref(await navMypageLink(page, "en").getAttribute("href"));
    expect(mypage.pathname).toBe("/profile");
    expect(mypage.searchParams.get("locale")).toBe("en");
  });

  test("一覧の最後のカードと、件数の文・段階表示のボタンが、いちばん下までスクロールしてもナビに隠れない", async ({ page }) => {
    await open(page, "/izakayas", { locale: "ja" });
    await waitForHydration(page);
    await scrollToBottom(page);
    const top = await navTop(page);
    const main = page.getByRole("main");
    expect(await bottomOf(main.getByRole("article").last())).toBeLessThanOrEqual(top + 0.5);
    expect(await bottomOf(main.getByRole("status"))).toBeLessThanOrEqual(top + 0.5);
    expect(await bottomOf(page.getByTestId("izakaya-list-more"))).toBeLessThanOrEqual(top + 0.5);
  });

  // F9 からフッターは無い（FR-021、C-031）。お問い合わせ・利用規約・プライバシーポリシーへのリンクは、ログインの画面とマイページの一番下にある
  test("ログインの画面の一番下のリンク（お問い合わせ・利用規約・プライバシーポリシー）が、いちばん下までスクロールしてもナビに隠れない", async ({ page }) => {
    await open(page, "/login", { locale: "ja" });
    await waitForHydration(page);
    await scrollToBottom(page);
    const top = await navTop(page);
    expect(await bottomOf(legalLinksNav(page, "ja"))).toBeLessThanOrEqual(top + 0.5);
    for (const target of legalLinkTargets("ja")) {
      expect(await bottomOf(legalLinksNav(page, "ja").getByRole("link", { name: target.name, exact: true }))).toBeLessThanOrEqual(top + 0.5);
    }
  });

  test("マイページの一番下のリンク（ログアウトのボタンの下）が、いちばん下までスクロールしてもナビに隠れない", async ({ page }, testInfo) => {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: SYNTHETIC_USER_NAME });
    await open(page, "/", { locale: "ja" });
    await loginViaNav(page, "ja");
    await navMypageLink(page, "ja").click();
    await expect(page).toHaveURL((url) => url.pathname === "/profile");
    await waitForHydration(page);
    await scrollToBottom(page);
    const top = await navTop(page);
    expect(await bottomOf(page.getByRole("main").getByRole("button", { name: NAV_TEXTS.ja.logout, exact: true }))).toBeLessThanOrEqual(top + 0.5);
    expect(await bottomOf(legalLinksNav(page, "ja"))).toBeLessThanOrEqual(top + 0.5);
    for (const target of legalLinkTargets("ja")) {
      expect(await bottomOf(legalLinksNav(page, "ja").getByRole("link", { name: target.name, exact: true }))).toBeLessThanOrEqual(top + 0.5);
    }
  });

  test("帯の知らせ（F7）はナビの上に出て、ナビに隠れない", async ({ page }) => {
    await open(page, "/izakayas", { locale: "ja" });
    await waitForHydration(page);
    // 位置情報の権限を与えないので、Chromium は拒否として失敗を返す → 帯に現在地の失敗（alert）。e2e/nearby.spec.ts と同じ
    await page.getByRole("main").getByRole("button", { name: TEXTS.ja.nearby, exact: true }).click();
    const notice = actionNotice(page);
    await expect(notice.getByRole("alert")).toBeVisible();
    await waitForAnimations(page);
    const top = await navTop(page);
    expect(await bottomOf(notice)).toBeLessThanOrEqual(top + 0.5);
    // いちばん下までスクロールしても、帯はナビの上
    await scrollToBottom(page);
    expect(await bottomOf(notice)).toBeLessThanOrEqual((await navTop(page)) + 0.5);
  });

  test("Tab で移した部品が、ナビの下に隠れない（一覧。ナビに入るまで）", async ({ page }) => {
    await open(page, "/izakayas", { locale: "ja" });
    await waitForHydration(page);
    const nav = (await mainNav(page, "ja").elementHandle())!;
    const top = await navTop(page);
    const hidden: string[] = [];
    let checked = 0;
    for (let i = 0; i < 150; i += 1) {
      await page.keyboard.press("Tab");
      const focused = await nav.evaluate((navElement) => {
        const element = document.activeElement as HTMLElement | null;
        if (element === null || element === document.body) return null;
        if (navElement.contains(element)) return { inNav: true, bottom: 0, label: "" };
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return { inNav: false, bottom: Number.NaN, label: "" };
        const text = (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 20);
        return { inNav: false, bottom: rect.bottom, label: `${element.tagName.toLowerCase()} ${text}` };
      });
      if (focused === null) continue;
      if (focused.inNav) break;
      if (Number.isNaN(focused.bottom)) continue;
      checked += 1;
      if (focused.bottom > top + 0.5) hidden.push(`${focused.label}: 下の端 ${focused.bottom.toFixed(1)} > ナビの上の端 ${top.toFixed(1)}`);
    }
    expect(checked, "Tab で移った部品が少ない").toBeGreaterThan(10);
    expect(hidden).toEqual([]);
  });

  test("入力欄にフォーカスがあり、visualViewport の高さが 75% 未満（scale 1）のときだけ、ナビが見えなくなり inert になる。拡大しただけ・フォーカスが入力欄に無いときは隠れない", async ({ page }) => {
    await open(page, "/izakayas", { locale: "ja" });
    await waitForHydration(page);
    const nav = (await mainNav(page, "ja").elementHandle()) as ElementHandle<HTMLElement>;
    const innerHeight = await page.evaluate(() => window.innerHeight);
    const keyboard = { height: Math.floor(innerHeight * 0.6), scale: 1 };

    // 店名の入力欄にフォーカスする（F20 から欄はいつも開いている）
    const nameSearch = page.getByTestId("name-search");
    const input = nameSearch.getByLabel(TEXTS.ja.searchByName, { exact: true });
    await input.focus();
    await expect(input).toBeFocused();
    expect(await isVisuallyGone(nav)).toBe(false);

    // キーボードが出た（高さが 75% 未満、scale 1）→ 隠れて inert
    await setVisualViewport(page, keyboard);
    await expect.poll(() => isVisuallyGone(nav)).toBe(true);
    await expect.poll(() => isInert(nav)).toBe(true);

    // キーボードが閉じた → 出る
    await setVisualViewport(page, null);
    await expect.poll(() => isVisuallyGone(nav)).toBe(false);
    await expect.poll(() => isInert(nav)).toBe(false);

    // ピンチで拡大しただけ（scale 2。高さは半分）→ 隠れない
    await expect(input).toBeFocused();
    await setVisualViewport(page, { height: Math.floor(innerHeight / 2), scale: 2 });
    await settle(page);
    expect(await isVisuallyGone(nav)).toBe(false);
    expect(await isInert(nav)).toBe(false);
    await setVisualViewport(page, null);
    await settle(page);

    // フォーカスが入力欄に無い（外した）→ 高さが 75% 未満でも隠れない
    await input.blur();
    await expect(input).not.toBeFocused();
    await setVisualViewport(page, keyboard);
    await settle(page);
    expect(await isVisuallyGone(nav)).toBe(false);
    expect(await isInert(nav)).toBe(false);
    await setVisualViewport(page, null);
  });

  test("名前 nav.label の navigation は見えるのが1つだけで、ヘッダーの外の画面の下に貼り付く。ヘッダーの右上は言語の切り替えだけ", async ({ page }) => {
    await open(page, "/", { locale: "ja" });
    await waitForHydration(page);
    await expect(mainNav(page, "ja")).toHaveCount(1);
    await expect(page.getByRole("banner").getByRole("navigation", { name: NAV_TEXTS.ja.label, exact: true })).toHaveCount(0);
    const viewportHeight = await page.evaluate(() => window.innerHeight);
    expect(await bottomOf(mainNav(page, "ja"))).toBeGreaterThanOrEqual(viewportHeight - 1);
    // スクロールしても下に貼り付いたまま
    await scrollToBottom(page);
    expect(await bottomOf(mainNav(page, "ja"))).toBeGreaterThanOrEqual(viewportHeight - 1);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expectHeader(page, "ja", 0);
  });

  test("ログイン中も、ヘッダーは言語の切り替えだけ（ログアウト・マイページはヘッダーに無い）", async ({ page }, testInfo) => {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: SYNTHETIC_USER_NAME });
    await open(page, "/contact", { locale: "en" });
    await loginViaNav(page, "en");
    await expectHeader(page, "en", 0);
  });
});

// ---- パソコンの幅 ------------------------------------------------------------------------------

test.describe("パソコンの幅（1280×800）", () => {
  test.use({ viewport: DESKTOP });

  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: 下のナビは無く、ヘッダーに4項目が文字で並ぶ。名前 nav.label の navigation は見えるのが1つだけ`, async ({ page }) => {
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      const nav = mainNav(page, locale);
      await expect(nav).toHaveCount(1);
      const inHeader = page.getByRole("banner").getByRole("navigation", { name: NAV_TEXTS[locale].label, exact: true });
      await expect(inHeader).toHaveCount(1);
      await expect(inHeader).toBeVisible();
      // 下に貼り付くナビは無い（見えているナビはヘッダーの中で、画面の上のほう）
      const headerBox = (await page.getByRole("banner").boundingBox())!;
      expect(await bottomOf(nav)).toBeLessThanOrEqual(headerBox.y + headerBox.height + 0.5);

      await expect(nav.getByRole("link")).toHaveCount(4);
      for (const key of ["home", "search", "plans", "login"] as const) {
        const link = navLink(page, locale, key);
        await expect(link).toBeVisible();
        expect(await hasVisibleText(link, NAV_TEXTS[locale][key]), `${key} の文字が見える`).toBe(true);
      }
      await expect(navLink(page, locale, "search")).toHaveAttribute("aria-current", "page");
      await expect(navLink(page, locale, "home")).not.toHaveAttribute("aria-current", "page");
      await expectHeader(page, locale, 4);
    });
  }

  test("ログイン中は4つ目が「マイページ」で、ヘッダーのナビから押せる", async ({ page }, testInfo) => {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: SYNTHETIC_USER_NAME });
    await open(page, "/", { locale: "ja" });
    await loginViaNav(page, "ja");
    await expect(mainNav(page, "ja")).toHaveCount(1);
    await expect(navLoginLink(page, "ja")).toHaveCount(0);
    const mypage = navMypageLink(page, "ja");
    expect(await hasVisibleText(mypage, NAV_TEXTS.ja.mypage)).toBe(true);
    await mypage.click();
    await expect(page).toHaveURL((url) => url.pathname === "/profile" && url.searchParams.get("locale") === "ja");
    await expect(navMypageLink(page, "ja")).toHaveAttribute("aria-current", "page");
    await expectHeader(page, "ja", 4);
  });
});

// ---- 幅の境目（1024px。2026-12-24 に 768px から上げた） -------------------------------------------
// 768〜1023px（iPad の縦など）は下のナビ、1024px 以上はヘッダーのナビ。英語のヘッダーで、768px の幅にサイト名とナビの文字が2行に折れたため。
// ヘッダーのサイト名と、ヘッダーに並ぶナビの文字が1行に収まることもあわせて確かめる（英語のほうが長い）

/** 要素の中の文字の行数（文字の矩形の上端の数） */
async function textLines(locator: Locator): Promise<number> {
  // アイコン（svg）は数えず、見えている文字のノードだけを測る（読み上げだけの sr-only は除く）
  return locator.evaluate((element) => {
    const tops = new Set<number>();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!(node.textContent ?? "").trim() || node.parentElement?.closest(".sr-only")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) if (rect.width > 1) tops.add(Math.round(rect.top / 4));
    }
    return tops.size;
  });
}

for (const viewport of [
  { width: 820, height: 1180 },
  { width: 1023, height: 800 },
] as const) {
  test.describe(`タブレットの幅（${viewport.width}×${viewport.height}）は下のナビ`, () => {
    test.use({ viewport });

    for (const locale of ["ja", "en"] as const) {
      test(`${locale}: ナビは画面の下に貼り付き、ヘッダーにはサイト名と言語の切り替えだけ（サイト名は1行）`, async ({ page }) => {
        await open(page, "/izakayas", { locale });
        await waitForHydration(page);
        const nav = mainNav(page, locale);
        await expect(nav).toHaveCount(1);
        await expect(nav).toBeVisible();
        expect(Math.abs((await bottomOf(nav)) - viewport.height)).toBeLessThanOrEqual(1);
        await expect(page.getByRole("banner").getByRole("navigation", { name: NAV_TEXTS[locale].label, exact: true })).toHaveCount(0);
        await expectHeader(page, locale, 0);
        expect(await textLines(page.getByRole("banner").getByRole("link", { name: TEXTS[locale].siteName, exact: true }))).toBe(1);
      });
    }
  });
}

test.describe("パソコンの幅の下限（1024×768）はヘッダーのナビ", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: ヘッダーに4項目が並び、サイト名とナビの文字はどれも1行`, async ({ page }) => {
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      const inHeader = page.getByRole("banner").getByRole("navigation", { name: NAV_TEXTS[locale].label, exact: true });
      await expect(inHeader).toBeVisible();
      await expect(mainNav(page, locale)).toHaveCount(1);
      await expectHeader(page, locale, 4);
      expect(await textLines(page.getByRole("banner").getByRole("link", { name: TEXTS[locale].siteName, exact: true }))).toBe(1);
      for (const key of ["home", "search", "plans", "login"] as const) {
        expect(await textLines(navLink(page, locale, key)), `${key} の文字が1行`).toBe(1);
      }
    });
  }
});

// 下のナビの文字は、いちばん狭いスマホの幅（iPhone SE の 320px）でも4つとも見えて、どれも1行（C-046。2026-12-24 Nao が改善点の16を採用）
test.describe("下のナビの文字（幅 320×568）", () => {
  test.use({ viewport: { width: 320, height: 568 } });

  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: 4項目とも文字が見えて、どれも1行`, async ({ page }) => {
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      for (const key of ["home", "search", "plans", "login"] as const) {
        const link = navLink(page, locale, key);
        expect(await hasVisibleText(link, NAV_TEXTS[locale][key]), `${key} の文字が見える`).toBe(true);
        expect(await textLines(link), `${key} の文字が1行`).toBe(1);
      }
    });
  }
});
