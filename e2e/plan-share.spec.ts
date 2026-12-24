// 旅程表の公開と共有（specs/005-plans の spec.md の US5・FR-008〜FR-010・FR-021、quickstart.md の 3、
// contracts/screens.md の「詳細」の 2、research.md R-10・R-16、tasks.md T048）。
// 改善点の洗い出しの 7 の (1)（差分台帳 C-049）で「Xに投稿」を共有のボタン（共有のシート、無ければリンクのコピー）に替え、公開中なら見ている人にも出す。
// UI 改善案の5（C-051）で、公開の状態は「公開中」「非公開」と、それで何が起きるかの1行にした。改善点の 5 の (1)（C-050）の「ここへ行く」もここで見る
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。旅程表を作る・変えるテストは、
//   uniqueGoogleSub の新しい人でログインしてから行う（合成のユーザー1の旅程表は変えない）
// - 共有のシートとクリップボードは、addInitScript で navigator.share・navigator.clipboard.writeText を置き換えて、渡した値を確かめる（外部への通信は e2e/fixtures.ts が止める）
// - ボタンを押す前に、画面が動き出す（<html data-hydrated>）のを待つ。JavaScript を止めた context だけは待たない
// - Playwright の request で GET・HEAD 以外を送るときは、Origin（サイトのオリジン）を付ける（付けないと入口の CSRF の確かめで 403。F3）
import type { Browser, BrowserContext, Cookie, Page } from "@playwright/test";

import { expect, open, test, withLocaleParam, type Locale } from "./fixtures";
import { loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

type Texts = {
  login: string;
  mypage: string;
  name: string;
  isPublic: string;
  create: string;
  update: string;
  publicTrue: string;
  publicTrueNote: string;
  publicFalse: string;
  publicFalseNote: string;
  share: string;
  shareMessage: string;
  copied: string;
  copyFailed: string;
  shareLink: string;
  goHere: string;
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
    publicTrue: "公開中",
    publicTrueNote: "旅程表の一覧で、ほかの人も見られます",
    publicFalse: "非公開",
    publicFalseNote: "自分だけが見られます",
    share: "共有",
    shareMessage: "を企画しました！ #西成泥酔旅行",
    copied: "リンクをコピーしました。",
    copyFailed: "リンクをコピーできませんでした。出したリンクを選んでコピーしてください。",
    shareLink: "旅程表のリンク",
    goHere: "ここへ行く",
    addIzakaya: "居酒屋を追加",
    moveUp: "上へ",
    moveDown: "下へ",
    del: "削除",
    description: "カードをつかんで、行きたい順に動かせます（スマホは長押し）",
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
    publicTrue: "Public",
    publicTrueNote: "Others can see it in the itinerary list",
    publicFalse: "Private",
    publicFalseNote: "Only you can see it",
    share: "Share",
    shareMessage: "Planned! #Nishinari_Izakaya_Crawl",
    copied: "Link copied.",
    copyFailed: "Couldn't copy the link. Select the link shown and copy it.",
    shareLink: "Itinerary link",
    goHere: "Go here",
    addIzakaya: "Add Izakaya",
    moveUp: "Move up",
    moveDown: "Move down",
    del: "Delete",
    description: "Grab a card and drag it into the order you want to visit (on a phone, press and hold first).",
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
  await loginViaNav(page, locale);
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

/** 持ち主の欄の公開の状態（「公開中」か「非公開」の語と、それで何が起きるかの1行。C-051） */
const publicSetting = (page: Page) => page.getByTestId("plan-public");
const publicState = (page: Page) => page.getByTestId("plan-public-state");

async function expectPublic(page: Page, locale: Locale, isPublic: boolean): Promise<void> {
  const t = TEXTS[locale];
  await expect(publicState(page)).toHaveText(isPublic ? t.publicTrue : t.publicFalse);
  await expect(publicSetting(page)).toContainText(isPublic ? t.publicTrueNote : t.publicFalseNote);
}

/** 共有のボタン（C-049） */
const shareButton = (page: Page, locale: Locale) => main(page).getByRole("button", { name: TEXTS[locale].share, exact: true });

/**
 * navigator.share・navigator.clipboard.writeText を置き換え、渡した値を window.__shared・window.__copied に残す。
 * sheet: "ok" はシートが開けた、"abort" は利用者が閉じた（AbortError）、"fail" は開けなかった（NotAllowedError）、"none" はシートが無い端末。
 * clipboard: "ok" はコピーできた、"fail" はコピーも失敗
 */
async function stubShare(page: Page, sheet: "ok" | "abort" | "fail" | "none", clipboard: "ok" | "fail" = "ok"): Promise<void> {
  await page.addInitScript(
    ({ sheet, clipboard }) => {
      const w = window as unknown as { __shared: unknown[]; __copied: string[] };
      w.__shared = [];
      w.__copied = [];
      if (sheet === "none") {
        Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
        Object.defineProperty(navigator, "canShare", { configurable: true, value: undefined });
      } else {
        Object.defineProperty(navigator, "share", {
          configurable: true,
          value: async (data: unknown) => {
            w.__shared.push(data);
            if (sheet === "abort") throw new DOMException("closed", "AbortError");
            if (sheet === "fail") throw new DOMException("not allowed", "NotAllowedError");
          },
        });
        Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
      }
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            if (clipboard === "fail") throw new DOMException("denied", "NotAllowedError");
            w.__copied.push(text);
          },
        },
      });
    },
    { sheet, clipboard },
  );
}

const sharedOf = (page: Page) => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared);
const copiedOf = (page: Page) => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied);

test.describe("公開の旅程表の詳細（持ち主）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 「${TEXTS[locale].publicTrue}」の状態と「${TEXTS[locale].share}」と、主なボタンの「${TEXTS[locale].addIzakaya}」が出る。共有のシートに「<旅程表名> <メッセージ>」と詳細の URL を渡す`, async ({ page, baseURL }, testInfo) => {
      const t = TEXTS[locale];
      const name = `合成の共有の旅程表 ${suffixOf(testInfo)}`;
      await stubShare(page, "ok");
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const id = await createPlan(page, locale, { name, isPublic: true });
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(name);
      await waitForHydration(page);

      await expectPublic(page, locale, true);
      // 「他の人に公開する: 」の形はもう無い
      await expect(main(page).getByText(/: (公開|Public)$/)).toHaveCount(0);

      await expect(shareButton(page, locale)).toHaveCount(1);
      await expect(main(page).getByRole("link", { name: /Xに投稿|Post on X/ })).toHaveCount(0);
      await shareButton(page, locale).click();
      const origin = new URL(baseURL!).origin;
      await expect.poll(() => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared)).toEqual([
        { title: name, text: `${name} ${t.shareMessage}`, url: `${origin}/plans/${id}?locale=${locale}` },
      ]);
      // シートを開けたら、コピーも知らせもしない
      expect(await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied)).toEqual([]);
      await expect(page.getByText(t.copied)).toHaveCount(0);

      const add = main(page).getByRole("link", { name: t.addIzakaya, exact: true });
      await expect(add).toHaveAttribute("href", `/izakayas?locale=${locale}`);
      // 主なボタン（シアンの地）。shadcn/ui の default の見た目
      await expect(add).toHaveAttribute("data-variant", "default");
    });

    test(`${locale}: 共有のシートが無い端末では、詳細の URL をコピーして「${TEXTS[locale].copied}」と知らせる`, async ({ page, baseURL }, testInfo) => {
      const t = TEXTS[locale];
      await stubShare(page, "none");
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const id = await createPlan(page, locale, { name: `合成のコピーの旅程表 ${suffixOf(testInfo)}`, isPublic: true });
      await waitForHydration(page);
      await shareButton(page, locale).click();
      await expect(page.getByText(t.copied)).toBeVisible();
      const origin = new URL(baseURL!).origin;
      expect(await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied)).toEqual([`${origin}/plans/${id}?locale=${locale}`]);
    });
  }

  test("共有のシートを利用者が閉じたときは、コピーも知らせもしない", async ({ page }, testInfo) => {
    await stubShare(page, "abort");
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await createPlan(page, "ja", { name: `合成の閉じる旅程表 ${suffixOf(testInfo)}`, isPublic: true });
    await waitForHydration(page);
    await shareButton(page, "ja").click();
    await expect.poll(() => sharedOf(page)).toHaveLength(1);
    await page.waitForTimeout(300);
    expect(await copiedOf(page)).toEqual([]);
    await expect(page.getByText(TEXTS.ja.copied)).toHaveCount(0);
    await expect(page.getByText(TEXTS.ja.copyFailed)).toHaveCount(0);
    await expect(page.getByTestId("plan-share-url")).toHaveCount(0);
    // もう一度押せる（押せない形が残らない）
    await expect(shareButton(page, "ja")).not.toHaveAttribute("aria-disabled", /.*/);
  });

  test("共有のシートが開けなかったときは、詳細の URL のコピーに切り替えて知らせる", async ({ page, baseURL }, testInfo) => {
    await stubShare(page, "fail");
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "ja", { name: `合成の開けない旅程表 ${suffixOf(testInfo)}`, isPublic: true });
    await waitForHydration(page);
    await shareButton(page, "ja").click();
    await expect(page.getByText(TEXTS.ja.copied)).toBeVisible();
    expect(await sharedOf(page)).toHaveLength(1);
    expect(await copiedOf(page)).toEqual([`${new URL(baseURL!).origin}/plans/${id}?locale=ja`]);
  });

  for (const locale of LOCALES) {
    test(`${locale}: コピーもできなかったときは、赤の知らせと、URL を選んだ状態の読むだけの欄を出す`, async ({ page, baseURL }, testInfo) => {
      const t = TEXTS[locale];
      await stubShare(page, "none", "fail");
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const id = await createPlan(page, locale, { name: `合成のコピーできない旅程表 ${suffixOf(testInfo)}`, isPublic: true });
      await waitForHydration(page);
      await shareButton(page, locale).click();
      await expect(page.getByRole("alert").filter({ hasText: t.copyFailed })).toBeVisible();
      const field = page.getByLabel(t.shareLink, { exact: true });
      await expect(field).toHaveValue(`${new URL(baseURL!).origin}/plans/${id}?locale=${locale}`);
      await expect(field).toHaveAttribute("readonly", "");
      await expect(field).toBeFocused();
      // 中身がすべて選ばれている（利用者がそのままコピーできる）
      expect(await field.evaluate((el) => {
        const input = el as HTMLInputElement;
        return input.selectionStart === 0 && input.selectionEnd === input.value.length;
      })).toBe(true);
      // 欄が出ても横にはみ出さない（スマホの幅）
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
});

test.describe("公開の旅程表の詳細（未ログイン）", () => {
  test("未ログインの別の文脈でも同じ詳細が開け、共有と「ここへ行く」は出て、公開の状態・追加・並べ替え・削除は出ない", async ({ page, browser, baseURL }, testInfo) => {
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
        await expect(main(anonymous).getByText(t.publicTrueNote)).toHaveCount(0);
        // 公開中の旅程表なので、見ている人にも共有のボタンが出る（C-049）
        await expect(shareButton(anonymous, locale)).toHaveCount(1);
        // 店のカードの「ここへ行く」（C-050）: 徒歩の経路を新しいタブで開く
        const goHere = main(anonymous).getByRole("article").getByRole("link", { name: new RegExp(`^${t.goHere}`) });
        await expect(goHere).toHaveCount(1);
        await expect(goHere).toHaveAttribute("target", "_blank");
        const walking = new URL((await goHere.getAttribute("href"))!);
        expect(`${walking.origin}${walking.pathname}`).toBe("https://www.google.com/maps/dir/");
        expect(walking.searchParams.get("travelmode")).toBe("walking");
        expect(walking.searchParams.get("destination_place_id")).toBeTruthy();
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
  test("編集で公開を外すと、詳細は「非公開」になり共有のボタンが消える。未ログインで開くと一覧に移る", async ({ page, browser, baseURL }, testInfo) => {
    const t = TEXTS.ja;
    const name = `合成の公開を外す旅程表 ${suffixOf(testInfo)}`;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "ja", { name, isPublic: true });
    await expect(shareButton(page, "ja")).toHaveCount(1);

    await open(page, `/plans/${id}/edit`, { locale: "ja" });
    await waitForHydration(page);
    await page.getByLabel(t.isPublic, { exact: true }).uncheck();
    await page.getByRole("button", { name: t.update, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/plans/${id}\\?locale=ja$`));

    // 持ち主には開ける。「非公開」と出て、共有のボタンは無い（居酒屋を追加は残る）
    await expectPublic(page, "ja", false);
    await expect(shareButton(page, "ja")).toHaveCount(0);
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

  test("公開に戻すと、共有のボタンがまた出る（英語の画面）", async ({ page }, testInfo) => {
    const t = TEXTS.en;
    await loginAs(page, "en", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "en", { name: `合成の英語の旅程表 ${suffixOf(testInfo)}`, isPublic: false });
    await expectPublic(page, "en", false);
    await expect(shareButton(page, "en")).toHaveCount(0);

    await open(page, `/plans/${id}/edit`, { locale: "en" });
    await waitForHydration(page);
    await page.getByLabel(t.isPublic, { exact: true }).check();
    await page.getByRole("button", { name: t.update, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/plans/${id}\\?locale=en$`));
    await expectPublic(page, "en", true);
    await expect(shareButton(page, "en")).toHaveCount(1);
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
      await expectPublic(plain, "ja", false);

      await plain.goto(`/plans/${id}/edit?locale=ja`);
      await plain.getByLabel(t.isPublic, { exact: true }).check();
      await plain.getByRole("button", { name: t.update, exact: true }).click();
      await expect(plain).toHaveURL(new RegExp(`/plans/${id}\\?locale=ja$`));
      await expectPublic(plain, "ja", true);
      // JavaScript が無いと共有はできないので、ボタンは押せない形で出る
      await expect(shareButton(plain, "ja")).toBeDisabled();

      await plain.goto(`/plans/${id}/edit?locale=ja`);
      await plain.getByLabel(t.isPublic, { exact: true }).uncheck();
      await plain.getByRole("button", { name: t.update, exact: true }).click();
      await expect(plain).toHaveURL(new RegExp(`/plans/${id}\\?locale=ja$`));
      await expectPublic(plain, "ja", false);
      await expect(shareButton(plain, "ja")).toHaveCount(0);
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
