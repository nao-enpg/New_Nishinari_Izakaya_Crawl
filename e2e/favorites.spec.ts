// お気に入りに入れる・外す（specs/004-izakaya の spec.md の US3、quickstart.md の 3「お気に入り」、contracts/http.md の R08・R09・「登録」「解除」、
// contracts/screens.md の「一覧」のハート、research.md S-06・R-09・R-16、tasks.md T041）。
// - ログインは、テスト用ログイン（E2E のビルドだけ。setE2eLogin）で、テストごとに uniqueGoogleSub の新しい人でする（お気に入りを変えるため。
//   合成のユーザー1〈LEGACY_GOOGLE_SUB〉のお気に入りは変えない）。店名・番号は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET から読む
// - ボタンを押す前に、画面が動き出す（<html data-hydrated>）のを待つ。JavaScript を止めた context だけは待たない
// - Playwright の request で GET・HEAD 以外を送るときは、Origin（サイトのオリジン）を付ける（付けないと入口の CSRF の確かめで 403。F3）
import type { Browser, BrowserContext, Cookie, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { actionNotice } from "./helpers/action-notice";
import { E2E_LIST_SEED, LISTED_IDS_SEEDED, waitForSeedWritten } from "./helpers/list-seed";
import { loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

const TEXTS: Record<Locale, { login: string; mypage: string; favorite: string; notFound: string; errorTitle: string }> = {
  ja: {
    login: "Googleログイン",
    mypage: "マイページ",
    favorite: "お気に入り",
    notFound: "お気に入りが見つかりませんでした",
    errorTitle: "ページが見つかりません",
  },
  en: {
    login: "Google Login",
    mypage: "My Page",
    favorite: "Favorite",
    notFound: "Favorite not found",
    errorTitle: "Page not found",
  },
};

const LOCALES: Locale[] = ["ja", "en"];
const SESSION_COOKIE = "__Host-session";
const EVIL_ORIGIN = "https://evil.example";

// ---- 合成データから決める期待の値 ------------------------------------------------------------

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
/** 合成のユーザー1のお気に入りの店 */
const LEGACY_FAVORITE_IDS = SYNTHETIC_SEED_DATASET.favorites.filter((f) => f.userId === 1).map((f) => f.izakayaId);
/**
 * 載せている店（お気に入りを変える店に使う。合成のユーザー1のお気に入りに入っていない店）。
 * 一覧の最初の10件のカードに出る店から選ぶ（F13: 一覧は決まった種で混ぜた並び）
 */
const [SHOP, OTHER_SHOP] = LISTED_IDS_SEEDED.slice(0, 10).filter((id) => !LEGACY_FAVORITE_IDS.includes(id)) as [number, number];
/** 載せていない店（非表示・place_id なし） */
const UNLISTED_SHOP = SYNTHETIC_SEED_EXTRAS.find((e) => e.hidden)!.izakayaId;

// ---- 画面の部品 --------------------------------------------------------------------------------

/** カード（<article>。名前は店名）の中のハート */
function heart(page: Page, id: number, locale: Locale = "ja") {
  return page.getByRole("article", { name: nameOf(id), exact: true }).getByRole("button", { name: TEXTS[locale].favorite, exact: true });
}

function heartForm(page: Page, id: number) {
  return page.getByRole("article", { name: nameOf(id), exact: true }).locator("form");
}

function listPath(locale: Locale = "ja"): string {
  return `/izakayas?locale=${locale}`;
}

/** 種の書き込みの後の一覧の URL（パスとクエリ。F13） */
function seededListPath(locale: Locale = "ja"): string {
  return `${listPath(locale)}&random=${E2E_LIST_SEED}`;
}

/** 一覧を開き、画面が動き出して URL に種が書き込まれる（F13）のを待つ */
async function openList(page: Page, locale: Locale = "ja"): Promise<void> {
  await open(page, listPath(locale));
  await waitForHydration(page);
  await waitForSeedWritten(page);
}

/** ナビの「ログイン」→ /login のボタンから、一意の googleSub でログインする。ログイン中のナビになるまで待つ（F9。specs/009-design-refresh の tasks.md T013a） */
async function loginAs(page: Page, locale: Locale, googleSub: string): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name: "合成のお気に入り利用者" });
  await open(page, "/", { locale });
  await loginViaNav(page, locale);
}

/** ログインして、一覧を開く */
async function openListAsNewUser(page: Page, locale: Locale, testInfo: Parameters<typeof uniqueGoogleSub>[0]): Promise<void> {
  await loginAs(page, locale, uniqueGoogleSub(testInfo));
  await openList(page, locale);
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

function placeOf(page: Page): string {
  const url = new URL(page.url());
  return url.pathname + url.search;
}

// ---- ハートで登録・解除する ----------------------------------------------------------------------

test.describe("ハートで登録・解除する", () => {
  for (const locale of LOCALES) {
    test(`${locale}: ハートで登録すると、URL が変わらず（読み直さず）、aria-pressed が true になり、読み直しても残る。もう一度押すと外れる`, async ({ page }, testInfo) => {
      await openListAsNewUser(page, locale, testInfo);
      const button = heart(page, SHOP, locale);
      await expect(button).toHaveAttribute("aria-pressed", "false");
      await expect(heartForm(page, SHOP)).toHaveAttribute("method", "post");
      await expect(heartForm(page, SHOP)).toHaveAttribute("action", `/favorites?izakaya_id=${SHOP}&locale=${locale}`);

      // 読み直しの目印（読み直されたら消える）
      const url = page.url();
      await page.evaluate(() => {
        (window as unknown as { __keep?: boolean }).__keep = true;
      });

      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      expect(page.url()).toBe(url);
      expect(await page.evaluate(() => (window as unknown as { __keep?: boolean }).__keep)).toBe(true);
      // 入っているときは、お気に入りの番号の解除の URL に替わる
      await expect(heartForm(page, SHOP)).toHaveAttribute("action", new RegExp(`^/favorites/[1-9][0-9]*\\?locale=${locale}$`));

      // 読み直しても残る。ほかの店は変わらない
      await page.reload();
      await waitForHydration(page);
      await expect(heart(page, SHOP, locale)).toHaveAttribute("aria-pressed", "true");
      await expect(heart(page, OTHER_SHOP, locale)).toHaveAttribute("aria-pressed", "false");

      // もう一度押すと外れる（読み直さない）
      await page.evaluate(() => {
        (window as unknown as { __keep?: boolean }).__keep = true;
      });
      await heart(page, SHOP, locale).click();
      await expect(heart(page, SHOP, locale)).toHaveAttribute("aria-pressed", "false");
      expect(placeOf(page)).toBe(seededListPath(locale));
      expect(await page.evaluate(() => (window as unknown as { __keep?: boolean }).__keep)).toBe(true);
      await expect(heartForm(page, SHOP)).toHaveAttribute("action", `/favorites?izakaya_id=${SHOP}&locale=${locale}`);

      await page.reload();
      await waitForHydration(page);
      await expect(heart(page, SHOP, locale)).toHaveAttribute("aria-pressed", "false");
    });
  }

  test("お気に入りの送信では、一覧と root の loader を呼び直さない（.data の要求は /favorites の1つだけ）", async ({ page }, testInfo) => {
    await openListAsNewUser(page, "ja", testInfo);
    const dataRequests: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.endsWith(".data")) dataRequests.push(`${request.method()} ${url.pathname}`);
    });

    await heart(page, SHOP).click();
    await expect(heart(page, SHOP)).toHaveAttribute("aria-pressed", "true");
    await heart(page, SHOP).click();
    await expect(heart(page, SHOP)).toHaveAttribute("aria-pressed", "false");

    // .data の要求は、登録の POST /favorites.data と、解除の DELETE /favorites/:id.data の2つだけ（/izakayas.data や root の読み直しは無い）
    expect(dataRequests).toHaveLength(2);
    expect(dataRequests[0]).toBe("POST /favorites.data");
    expect(dataRequests[1]).toMatch(/^DELETE \/favorites\/[1-9][0-9]*\.data$/);
  });

  test("すばやく2回押しても1件。送っている間はボタンが aria-disabled（disabled にしない。フォーカスを失わないため）で、押しは送らない", async ({ page }, testInfo) => {
    await openListAsNewUser(page, "ja", testInfo);
    const requests: string[] = [];
    // 応答を遅らせて、送っている間を作る
    await page.route(
      (url) => url.pathname.startsWith("/favorites"),
      async (route) => {
        requests.push(`${route.request().method()} ${new URL(route.request().url()).pathname.replace(/\d+/, ":id")}`);
        await new Promise((resolve) => setTimeout(resolve, 600));
        await route.continue();
      },
    );

    const button = heart(page, SHOP);
    await button.click();
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await expect(button).not.toHaveAttribute("disabled");
    // 送っている間の押しは、要求を増やさない
    await button.click({ force: true, noWaitAfter: true, timeout: 500 }).catch(() => {});
    await expect(button).not.toHaveAttribute("aria-disabled", "true");
    await expect(button).toBeEnabled();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    expect(requests).toEqual(["POST /favorites.data"]);

    await page.reload();
    await waitForHydration(page);
    await expect(heart(page, SHOP)).toHaveAttribute("aria-pressed", "true");
  });

  for (const key of ["Enter", "Space"]) {
    test(`キーボード（${key}）で押した後も、応答の後に、フォーカスはそのハートのボタンに残る（T061 のレビュー）`, async ({ page }, testInfo) => {
      await openListAsNewUser(page, "ja", testInfo);
      // 応答を遅らせて、送っている間を作る
      await page.route(
        (url) => url.pathname.startsWith("/favorites"),
        async (route) => {
          await new Promise((resolve) => setTimeout(resolve, 400));
          await route.continue();
        },
      );
      const button = heart(page, SHOP);
      await button.focus();
      await expect(button).toBeFocused();

      await page.keyboard.press(key);
      await expect(button).toHaveAttribute("aria-pressed", "true");
      // 応答の後も、フォーカスはそのボタンにある（document.activeElement）
      expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-pressed") ?? null)).toBe("true");
      await expect(button).toBeFocused();

      // 続けて、同じキーでもう一度押せる（外れる）
      await page.keyboard.press(key);
      await expect(button).toHaveAttribute("aria-pressed", "false");
      await expect(button).toBeFocused();
    });
  }

  test("続けて同時に登録を送っても1件（登録は何度でも同じ。外すと、もう入っていない）", async ({ page }, testInfo) => {
    await openListAsNewUser(page, "ja", testInfo);
    const origin = new URL(page.url()).origin;
    const send = () =>
      page.context().request.post(`/favorites?izakaya_id=${SHOP}&locale=ja`, { headers: { Origin: origin }, maxRedirects: 0 });
    const responses = await Promise.all([send(), send(), send()]);
    for (const response of responses) {
      expect(response.status()).toBe(303);
      expect(response.headers()["location"]).toBe("/izakayas?locale=ja");
    }

    await page.reload();
    await waitForHydration(page);
    await expect(heart(page, SHOP)).toHaveAttribute("aria-pressed", "true");
    // 1件だけなので、1回外すと、入っていない状態になる
    await heart(page, SHOP).click();
    await expect(heart(page, SHOP)).toHaveAttribute("aria-pressed", "false");
    await page.reload();
    await waitForHydration(page);
    await expect(heart(page, SHOP)).toHaveAttribute("aria-pressed", "false");
  });
});

// ---- ボタンの名前・未ログイン ----------------------------------------------------------------------

test.describe("ボタンの名前と、未ログインの一覧", () => {
  for (const locale of LOCALES) {
    test(`${locale}: ハートの名前は「${TEXTS[locale].favorite}」（入っていてもいなくても同じ）で、全部のカードにある`, async ({ page }, testInfo) => {
      await openListAsNewUser(page, locale, testInfo);
      const cardCount = await page.getByRole("article").count();
      expect(cardCount).toBeGreaterThan(0);
      await expect(page.getByRole("article").getByRole("button", { name: TEXTS[locale].favorite, exact: true })).toHaveCount(cardCount);

      await heart(page, SHOP, locale).click();
      await expect(heart(page, SHOP, locale)).toHaveAttribute("aria-pressed", "true");
      // 名前は入っていても変わらない（押されているかは aria-pressed で伝える）
      await expect(heart(page, SHOP, locale)).toHaveAccessibleName(TEXTS[locale].favorite);
    });

    test(`${locale}: 未ログインでは、ハートが無い`, async ({ page }) => {
      await openList(page, locale);
      await expect(page.getByRole("article").first()).toBeVisible();
      await expect(page.getByRole("button", { name: TEXTS[locale].favorite })).toHaveCount(0);
      await expect(page.getByRole("article").locator("form")).toHaveCount(0);
    });
  }
});

// ---- JavaScript が無いとき ------------------------------------------------------------------------

test.describe("JavaScript が無いとき", () => {
  test("フォームの送信で一覧に戻り、状態が合う（登録は POST /favorites、解除は POST /favorites/:id）", async ({ page, context, browser, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const cookies = await context.cookies();
    expect(cookies.some((c) => c.name === SESSION_COOKIE)).toBe(true);

    const noScript = await newContextWith(browser, baseURL!, cookies, false);
    try {
      const plain = await noScript.newPage();
      await plain.goto(listPath("ja"));
      await expect(heart(plain, SHOP)).toHaveAttribute("aria-pressed", "false");

      await heart(plain, SHOP).click();
      await expect(plain).toHaveURL((url) => url.pathname === "/izakayas" && url.searchParams.get("locale") === "ja");
      await expect(heart(plain, SHOP)).toHaveAttribute("aria-pressed", "true");
      await expect(heart(plain, OTHER_SHOP)).toHaveAttribute("aria-pressed", "false");

      await heart(plain, SHOP).click();
      await expect(plain).toHaveURL((url) => url.pathname === "/izakayas" && url.searchParams.get("locale") === "ja");
      await expect(heart(plain, SHOP)).toHaveAttribute("aria-pressed", "false");
    } finally {
      await noScript.close();
    }
  });

  test("英語の画面でも、戻り先の言語が残る（locale=en）", async ({ page, context, browser, baseURL }, testInfo) => {
    await loginAs(page, "en", uniqueGoogleSub(testInfo));
    const noScript = await newContextWith(browser, baseURL!, await context.cookies(), false);
    try {
      const plain = await noScript.newPage();
      await plain.goto(listPath("en"));
      await heart(plain, SHOP, "en").click();
      await expect(plain).toHaveURL((url) => url.pathname === "/izakayas" && url.searchParams.get("locale") === "en");
      await expect(heart(plain, SHOP, "en")).toHaveAttribute("aria-pressed", "true");
    } finally {
      await noScript.close();
    }
  });
});

// ---- 別のタブで外した後に外す ----------------------------------------------------------------------

test.describe("別のタブで外した後に外す", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 帯に失敗の知らせ（「${TEXTS[locale].notFound}」。F7 の S-03 で赤）が出て、ハートが白抜きになる`, async ({ page, context }, testInfo) => {
      await openListAsNewUser(page, locale, testInfo);
      await heart(page, SHOP, locale).click();
      await expect(heart(page, SHOP, locale)).toHaveAttribute("aria-pressed", "true");

      // 別のタブで、同じお気に入りを外す
      const other = await context.newPage();
      await open(other, listPath(locale));
      await waitForHydration(other);
      await expect(heart(other, SHOP, locale)).toHaveAttribute("aria-pressed", "true");
      await heart(other, SHOP, locale).click();
      await expect(heart(other, SHOP, locale)).toHaveAttribute("aria-pressed", "false");

      // 元のタブは、まだ入っているように見える。外そうとすると、見つからない
      await expect(heart(page, SHOP, locale)).toHaveAttribute("aria-pressed", "true");
      await heart(page, SHOP, locale).click();
      await expect(actionNotice(page).getByRole("alert").filter({ hasText: TEXTS[locale].notFound })).toBeVisible();
      await expect(heart(page, SHOP, locale)).toHaveAttribute("aria-pressed", "false");
      expect(placeOf(page)).toBe(seededListPath(locale));
    });
  }

  test("別のタブで入れた後に入れても、エラーにならず、入った状態になる", async ({ page, context }, testInfo) => {
    await openListAsNewUser(page, "ja", testInfo);
    const other = await context.newPage();
    await open(other, listPath("ja"));
    await waitForHydration(other);
    await heart(other, SHOP).click();
    await expect(heart(other, SHOP)).toHaveAttribute("aria-pressed", "true");

    await expect(heart(page, SHOP)).toHaveAttribute("aria-pressed", "false");
    await heart(page, SHOP).click();
    await expect(heart(page, SHOP)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("alert").filter({ hasText: TEXTS.ja.notFound })).toHaveCount(0);
  });
});

// ---- 経路 ------------------------------------------------------------------------------------------

test.describe("お気に入りの経路", () => {
  for (const locale of LOCALES) {
    for (const path of ["/favorites", "/favorites/1"]) {
      test(`${locale}: GET ${path} は 404 のエラーページ`, async ({ page }) => {
        const response = await open(page, path, { locale });
        expect(response?.status()).toBe(404);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(TEXTS[locale].errorTitle);
      });
    }
  }

  test("GET /favorites.data・/favorites/1.data は 404", async ({ request }) => {
    expect((await request.get("/favorites.data")).status()).toBe(404);
    expect((await request.get("/favorites/1.data")).status()).toBe(404);
  });

  test("未ログインで POST /favorites・POST・DELETE /favorites/:id を送ると、302 で /login へ。お気に入りは変わらない", async ({ request, baseURL }) => {
    const headers = { Origin: new URL(baseURL!).origin };
    const location = "/login?locale=en&return_to=%2Fizakayas%3Flocale%3Den";
    for (const response of [
      await request.post(`/favorites?izakaya_id=${SHOP}&locale=en`, { headers, maxRedirects: 0 }),
      await request.post("/favorites/1?locale=en", { headers, maxRedirects: 0 }),
      await request.delete("/favorites/1?locale=en", { headers, maxRedirects: 0 }),
    ]) {
      expect(response.status()).toBe(302);
      expect(response.headers()["location"]).toBe(location);
    }
  });

  test("受けない方法（/favorites の DELETE・PUT・PATCH、/favorites/:id の PUT・PATCH）は 404", async ({ request, baseURL }) => {
    const headers = { Origin: new URL(baseURL!).origin };
    expect((await request.delete(`/favorites?izakaya_id=${SHOP}`, { headers })).status()).toBe(404);
    expect((await request.put(`/favorites?izakaya_id=${SHOP}`, { headers })).status()).toBe(404);
    expect((await request.patch(`/favorites?izakaya_id=${SHOP}`, { headers })).status()).toBe(404);
    expect((await request.put("/favorites/1", { headers })).status()).toBe(404);
    expect((await request.patch("/favorites/1", { headers })).status()).toBe(404);
  });

  test("ログイン中: 誤った番号・無い店・載せていない店の登録は 404（エラーページ）。見つからない解除は、フラッシュ付きの 303", async ({ page }, testInfo) => {
    await openListAsNewUser(page, "ja", testInfo);
    const origin = new URL(page.url()).origin;
    const api = page.context().request;
    const headers = { Origin: origin };

    for (const query of ["", "izaka_id=1", "izakaya_id=01", "izakaya_id=1-x", "izakaya_id=0", "izakaya_id=9999", `izakaya_id=${UNLISTED_SHOP}`]) {
      const response = await api.post(`/favorites?${query}&locale=ja`, { headers, maxRedirects: 0 });
      expect(response.status(), `登録 ${query}`).toBe(404);
    }
    for (const id of ["0", "01", "1-x"]) {
      expect((await api.post(`/favorites/${id}?locale=ja`, { headers, maxRedirects: 0 })).status(), `解除 ${id}`).toBe(404);
    }

    const notFound = await api.post("/favorites/987654?locale=ja", { headers, maxRedirects: 0 });
    expect(notFound.status()).toBe(303);
    expect(notFound.headers()["location"]).toBe("/izakayas?locale=ja");
    expect(notFound.headersArray().some((h) => h.name.toLowerCase() === "set-cookie" && h.value.startsWith("flash=danger:favorites_not_found;"))).toBe(true);
  });
});

// ---- 他のオリジンからの要求（入口の CSRF の確かめ。F3） ----------------------------------------------

test.describe("他のオリジンからの要求", () => {
  test("Origin が他のサイトの POST /favorites?izakaya_id=… と DELETE /favorites/:id は 403 で、お気に入りは変わらない", async ({ page }, testInfo) => {
    await openListAsNewUser(page, "ja", testInfo);
    const api = page.context().request;
    const evil = { Origin: EVIL_ORIGIN };

    // 登録: 他のオリジンからは 403 で、登録されない
    const add = await api.post(`/favorites?izakaya_id=${SHOP}&locale=ja`, { headers: evil, maxRedirects: 0 });
    expect(add.status()).toBe(403);
    await page.reload();
    await waitForHydration(page);
    await expect(heart(page, SHOP)).toHaveAttribute("aria-pressed", "false");

    // 解除: 入れてから、他のオリジンから消そうとしても、403 で残る
    await heart(page, SHOP).click();
    await expect(heart(page, SHOP)).toHaveAttribute("aria-pressed", "true");
    const action = await heartForm(page, SHOP).getAttribute("action");
    const id = /^\/favorites\/([1-9][0-9]*)\?/.exec(action ?? "")?.[1];
    expect(id).toBeDefined();
    const remove = await api.delete(`/favorites/${id}?locale=ja`, { headers: evil, maxRedirects: 0 });
    expect(remove.status()).toBe(403);
    const removeByPost = await api.post(`/favorites/${id}?locale=ja`, { headers: evil, maxRedirects: 0 });
    expect(removeByPost.status()).toBe(403);

    await page.reload();
    await waitForHydration(page);
    await expect(heart(page, SHOP)).toHaveAttribute("aria-pressed", "true");
  });

  test("Origin が他のサイトの要求は、未ログインでも 403（ログインへの誘導より先）", async ({ request }) => {
    expect((await request.post(`/favorites?izakaya_id=${SHOP}`, { headers: { Origin: EVIL_ORIGIN }, maxRedirects: 0 })).status()).toBe(403);
    expect((await request.delete("/favorites/1", { headers: { Origin: EVIL_ORIGIN }, maxRedirects: 0 })).status()).toBe(403);
  });
});
