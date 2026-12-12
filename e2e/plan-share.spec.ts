// 旅程表の公開と X での共有（specs/005-plans の spec.md の US5・FR-008〜FR-010・FR-021、quickstart.md の 3、
// contracts/screens.md の「詳細」の 2、research.md R-10・R-16、tasks.md T048）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。旅程表を作る・変えるテストは、
//   uniqueGoogleSub の新しい人でログインしてから行う（合成のユーザー1の旅程表は変えない）
// - X への通信は起きない（リンクの href を確かめるだけ。外部への通信は e2e/fixtures.ts が止める）
// - ボタンを押す前に、画面が動き出す（<html data-hydrated>）のを待つ。JavaScript を止めた context だけは待たない
// - Playwright の request で GET・HEAD 以外を送るときは、Origin（サイトのオリジン）を付ける（付けないと入口の CSRF の確かめで 403。F3）
import type { Browser, BrowserContext, Cookie, Page } from "@playwright/test";

import { expect, open, test, withLocaleParam, type Locale } from "./fixtures";
import { setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

type Texts = {
  login: string;
  mypage: string;
  name: string;
  isPublic: string;
  create: string;
  update: string;
  publicLabel: string;
  publicTrue: string;
  publicFalse: string;
  xShare: string;
  xMessage: string;
  addIzakaya: string;
  moveUp: string;
  moveDown: string;
  del: string;
  description: string;
  descriptionField: string;
  siteName: string;
};

const TEXTS: Record<Locale, Texts> = {
  ja: {
    login: "Googleログイン",
    mypage: "マイページ",
    name: "旅程タイトル",
    isPublic: "他の人に公開する",
    create: "作成",
    update: "更新",
    publicLabel: "他の人に公開する",
    publicTrue: "公開",
    publicFalse: "非公開",
    xShare: "Xに投稿",
    xMessage: "を企画しました！ #西成泥酔旅行",
    addIzakaya: "居酒屋を追加",
    moveUp: "上へ",
    moveDown: "下へ",
    del: "削除",
    description: "カードを長押しして、行きたい順に動かせます",
    descriptionField: "旅程の説明",
    siteName: "西成泥酔旅行",
  },
  en: {
    login: "Google Login",
    mypage: "My Page",
    name: "Plan Title",
    isPublic: "Public Status",
    create: "Create",
    update: "Update",
    publicLabel: "Public Status",
    publicTrue: "Public",
    publicFalse: "Private",
    xShare: "Post on X",
    xMessage: "Planned! #Nishinari_Izakaya_Crawl",
    addIzakaya: "Add Izakaya",
    moveUp: "Move up",
    moveDown: "Move down",
    del: "Delete",
    description: "Press and hold a card, then drag it into the order you want to visit.",
    descriptionField: "Plan Description",
    siteName: "Nishinari Izakaya Crawl",
  },
};

const LOCALES: Locale[] = ["ja", "en"];
/** 載せる店（合成データの店 2） */
const SHOP = 2;

const main = (page: Page) => page.getByRole("main");

async function loginAs(page: Page, locale: Locale, googleSub: string): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name: "合成の共有利用者" });
  await open(page, "/", { locale });
  await waitForHydration(page);
  await page.getByRole("banner").getByRole("link", { name: TEXTS[locale].login }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: TEXTS[locale].mypage })).toBeVisible();
}

/** 作成の画面で作り、詳細に移るまで待って、番号を返す（新しい人でログインした後に使う） */
async function createPlan(page: Page, locale: Locale, values: { name: string; isPublic: boolean }): Promise<number> {
  const t = TEXTS[locale];
  await open(page, "/plans/new", { locale });
  await waitForHydration(page);
  await page.getByLabel(t.name, { exact: true }).fill(values.name);
  if (values.isPublic) await page.getByLabel(t.isPublic, { exact: true }).check();
  await page.getByRole("button", { name: t.create, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
  return Number(new URL(page.url()).pathname.split("/").at(-1));
}

/** 旅程表に店を足す（Playwright の request。持ち主のログインの Cookie が要る） */
async function addShop(page: Page, baseURL: string, planId: number, izakayaId: number): Promise<void> {
  const response = await page.request.post("/izakaya_plans?locale=ja", {
    form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": String(izakayaId) },
    headers: { Origin: baseURL },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
}

/** 別の context を作り、Cookie を入れる（外部への通信は止める） */
async function newContextWith(browser: Browser, baseURL: string, cookies: Cookie[], javaScriptEnabled: boolean): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL, javaScriptEnabled });
  await context.route(
    (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
    (route) => route.abort("blockedbyclient"),
  );
  await context.addCookies(cookies);
  return context;
}

function suffixOf(testInfo: Parameters<typeof uniqueGoogleSub>[0]): string {
  return uniqueGoogleSub(testInfo).slice(-10);
}

/** 持ち主の欄の公開設定（「<ラベル>: <公開か非公開>」） */
const publicSetting = (page: Page) => page.getByTestId("plan-public");

test.describe("公開の旅程表の詳細（持ち主）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 公開設定と「${TEXTS[locale].xShare}」と「${TEXTS[locale].addIzakaya}」が出る。X の本文は「<旅程表名> <メッセージ> <詳細の URL>」`, async ({ page, baseURL }, testInfo) => {
      const t = TEXTS[locale];
      const name = `合成の共有の旅程表 ${suffixOf(testInfo)}`;
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const id = await createPlan(page, locale, { name, isPublic: true });
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(name);

      await expect(publicSetting(page)).toHaveText(`${t.publicLabel}: ${t.publicTrue}`);

      const share = main(page).getByRole("link", { name: t.xShare, exact: true });
      await expect(share).toHaveCount(1);
      await expect(share).toHaveAttribute("target", "_blank");
      await expect(share).toHaveAttribute("rel", "noopener noreferrer");
      const href = (await share.getAttribute("href"))!;
      expect(href.startsWith("https://x.com/intent/tweet?text=")).toBe(true);
      const url = new URL(href);
      expect(`${url.origin}${url.pathname}`).toBe("https://x.com/intent/tweet");
      const origin = new URL(baseURL!).origin;
      expect(url.searchParams.get("text")).toBe(`${name} ${t.xMessage} ${origin}/plans/${id}?locale=${locale}`);

      await expect(main(page).getByRole("link", { name: t.addIzakaya, exact: true })).toHaveAttribute("href", `/izakayas?locale=${locale}`);
    });

  }
});

test.describe("公開の旅程表の詳細（未ログイン）", () => {
  test("未ログインの別の文脈でも同じ詳細が開け、公開設定・X・追加・並べ替え・削除は出ない", async ({ page, browser, baseURL }, testInfo) => {
    const name = `合成の公開の旅程表 ${suffixOf(testInfo)}`;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "ja", { name, isPublic: true });
    await addShop(page, baseURL!, id, SHOP);

    // 持ち主の画面には、並べ替えの説明と「削除」「上へ」「下へ」がある（比べる相手）
    await page.reload();
    await waitForHydration(page);
    await expect(main(page).getByRole("paragraph").filter({ hasText: TEXTS.ja.description })).toBeVisible();
    await expect(main(page).getByRole("button", { name: new RegExp(`^${TEXTS.ja.del}`) })).toHaveCount(1);

    for (const locale of LOCALES) {
      const t = TEXTS[locale];
      const context = await newContextWith(browser, baseURL!, [], true);
      try {
        const anonymous = await context.newPage();
        await anonymous.goto(withLocaleParam(`/plans/${id}`, locale));
        await expect(anonymous).toHaveURL(new RegExp(`/plans/${id}\\?locale=${locale}$`));
        await expect(main(anonymous).getByRole("heading", { level: 1 })).toHaveText(name);
        await expect(main(anonymous).getByRole("article")).toHaveCount(1);
        await expect(publicSetting(anonymous)).toHaveCount(0);
        await expect(main(anonymous).getByText(t.publicLabel)).toHaveCount(0);
        await expect(main(anonymous).getByRole("link", { name: t.xShare })).toHaveCount(0);
        await expect(main(anonymous).getByRole("link", { name: t.addIzakaya })).toHaveCount(0);
        await expect(main(anonymous).getByText(t.description, { exact: true })).toHaveCount(0);
        await expect(main(anonymous).getByRole("button", { name: new RegExp(`^(${t.moveUp}|${t.moveDown}|${t.del})`) })).toHaveCount(0);
      } finally {
        await context.close();
      }
    }
  });
});

test.describe("公開を外す", () => {
  test("編集で公開を外すと、詳細は「非公開」になり X が消える。未ログインで開くと一覧に移る", async ({ page, browser, baseURL }, testInfo) => {
    const t = TEXTS.ja;
    const name = `合成の公開を外す旅程表 ${suffixOf(testInfo)}`;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "ja", { name, isPublic: true });
    await expect(main(page).getByRole("link", { name: t.xShare, exact: true })).toHaveCount(1);

    await open(page, `/plans/${id}/edit`, { locale: "ja" });
    await waitForHydration(page);
    await page.getByLabel(t.isPublic, { exact: true }).uncheck();
    await page.getByRole("button", { name: t.update, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/plans/${id}\\?locale=ja$`));

    // 持ち主には開ける。「非公開」と出て、「Xに投稿」は無い（居酒屋を追加は残る）
    await expect(publicSetting(page)).toHaveText(`${t.publicLabel}: ${t.publicFalse}`);
    await expect(main(page).getByRole("link", { name: t.xShare })).toHaveCount(0);
    await expect(main(page).getByRole("link", { name: t.addIzakaya, exact: true })).toBeVisible();

    // 未ログインは一覧に移り、知らせが出る
    const context = await newContextWith(browser, baseURL!, [], true);
    try {
      const anonymous = await context.newPage();
      await anonymous.goto(`/plans/${id}?locale=ja`);
      await expect(anonymous).toHaveURL(/\/plans\?locale=ja$/);
      await expect(anonymous.getByRole("alert").filter({ hasText: "この旅程表は非公開です" })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("公開に戻すと、「Xに投稿」がまた出る（英語の画面）", async ({ page }, testInfo) => {
    const t = TEXTS.en;
    await loginAs(page, "en", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "en", { name: `合成の英語の旅程表 ${suffixOf(testInfo)}`, isPublic: false });
    await expect(publicSetting(page)).toHaveText(`${t.publicLabel}: ${t.publicFalse}`);
    await expect(main(page).getByRole("link", { name: t.xShare })).toHaveCount(0);

    await open(page, `/plans/${id}/edit`, { locale: "en" });
    await waitForHydration(page);
    await page.getByLabel(t.isPublic, { exact: true }).check();
    await page.getByRole("button", { name: t.update, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/plans/${id}\\?locale=en$`));
    await expect(publicSetting(page)).toHaveText(`${t.publicLabel}: ${t.publicTrue}`);
    await expect(main(page).getByRole("link", { name: t.xShare, exact: true })).toHaveCount(1);
  });

  test("JavaScript を切った文脈でも、公開の切り替えができる（ふつうのフォームの POST）", async ({ page, browser, baseURL }, testInfo) => {
    const t = TEXTS.ja;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "ja", { name: `合成の JavaScript なしの旅程表 ${suffixOf(testInfo)}`, isPublic: false });
    const cookies = await page.context().cookies();

    const context = await newContextWith(browser, baseURL!, cookies, false);
    try {
      const plain = await context.newPage();
      await plain.goto(`/plans/${id}?locale=ja`);
      await expect(publicSetting(plain)).toHaveText(`${t.publicLabel}: ${t.publicFalse}`);

      await plain.goto(`/plans/${id}/edit?locale=ja`);
      await plain.getByLabel(t.isPublic, { exact: true }).check();
      await plain.getByRole("button", { name: t.update, exact: true }).click();
      await expect(plain).toHaveURL(new RegExp(`/plans/${id}\\?locale=ja$`));
      await expect(publicSetting(plain)).toHaveText(`${t.publicLabel}: ${t.publicTrue}`);
      await expect(plain.getByRole("link", { name: t.xShare, exact: true })).toHaveCount(1);

      await plain.goto(`/plans/${id}/edit?locale=ja`);
      await plain.getByLabel(t.isPublic, { exact: true }).uncheck();
      await plain.getByRole("button", { name: t.update, exact: true }).click();
      await expect(plain).toHaveURL(new RegExp(`/plans/${id}\\?locale=ja$`));
      await expect(publicSetting(plain)).toHaveText(`${t.publicLabel}: ${t.publicFalse}`);
      await expect(plain.getByRole("link", { name: t.xShare })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

test.describe("詳細の <head>（FR-010。R-16）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 題名と og:title は表示中の言語のサイト名、og:url と canonical は開いた URL。旅程表名と説明は入らない`, async ({ page, request, baseURL }, testInfo) => {
      const t = TEXTS[locale];
      const name = `合成のヘッド確認の旅程表 ${suffixOf(testInfo)}`;
      const description = `合成のヘッド確認の説明 ${suffixOf(testInfo)}`;
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await open(page, "/plans/new", { locale });
      await waitForHydration(page);
      await page.getByLabel(t.name, { exact: true }).fill(name);
      await page.getByLabel(t.isPublic, { exact: true }).check();
      await page.getByLabel(t.descriptionField, { exact: true }).fill(description);
      await page.getByRole("button", { name: t.create, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
      const id = Number(new URL(page.url()).pathname.split("/").at(-1));

      // 未ログインの要求の HTML（公開中なので開ける）
      const path = withLocaleParam(`/plans/${id}`, locale);
      const response = await request.get(path);
      expect(response.status()).toBe(200);
      const html = await response.text();
      const end = html.indexOf("</head>");
      expect(end).toBeGreaterThan(0);
      const head = html.slice(0, end);
      const url = new URL(path, baseURL).toString();

      const titles = [...head.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1]);
      expect(titles).toEqual([t.siteName]);
      const content = (property: string) =>
        [...head.matchAll(/<meta\b[^>]*>/g)]
          .map((m) => m[0])
          .filter((tag) => tag.includes(`property="${property}"`))
          .map((tag) => /content="([^"]*)"/.exec(tag)?.[1]);
      expect(content("og:title")).toEqual([t.siteName]);
      expect(content("og:url")).toEqual([url]);
      const canonical = [...head.matchAll(/<link\b[^>]*>/g)].map((m) => m[0]).filter((tag) => tag.includes('rel="canonical"'));
      expect(canonical).toHaveLength(1);
      expect(/href="([^"]*)"/.exec(canonical[0]!)?.[1]).toBe(url);

      // 旅程表名と説明は、<head> のどこにも入らない
      expect(head).not.toContain(name);
      expect(head).not.toContain(description);
      expect(head).not.toContain(encodeURIComponent(name));
    });
  }
});
