// マイページと名前の更新（specs/003-auth-mypage の spec.md の US4・US3、quickstart.md の 4、contracts/screens.md の「マイページ」「名前の編集の画面」、
// contracts/http.md の「名前の更新」、FR-013〜FR-018・FR-010・FR-011、SC-005・SC-007、tasks.md T061・T062）。
// ログインは、テスト用ログイン（E2E のビルドだけ。setE2eLogin）で、テストごとに一意の googleSub（名前つき）を使う（並べて動き、名前を変えるため）。
// ボタンやリンクを押す前に、画面が動き出した印（<html data-hydrated>）を待つ。
// JavaScript を切った context は、JavaScript の動く context でログインした後、その Cookie を新しい context に入れて使う。
import type { Browser, BrowserContext, Cookie, Page } from "@playwright/test";

import { expect, open, test, withLocaleParam, type Locale } from "./fixtures";
import { setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

interface Texts {
  login: string;
  mypage: string;
  profile: string;
  editName: string;
  nameLabel: string;
  submit: string;
  back: string;
  success: string;
  failure: string;
  loginHeading: string;
}

const TEXTS: Record<Locale, Texts> = {
  ja: {
    login: "Googleログイン",
    mypage: "マイページ",
    profile: "プロフィール",
    editName: "名前を編集",
    nameLabel: "名前",
    submit: "更新",
    back: "トップページに戻る",
    success: "プロフィールを更新しました",
    failure: "プロフィールの更新に失敗しました",
    loginHeading: "ログイン",
  },
  en: {
    login: "Google Login",
    mypage: "My Page",
    profile: "Profile",
    editName: "Edit Name",
    nameLabel: "Name",
    submit: "Update",
    back: "Back to Top Page",
    success: "Profile updated successfully",
    failure: "Failed to update profile",
    loginHeading: "Log in",
  },
};

const LOCALES: Locale[] = ["ja", "en"];
const SESSION_COOKIE = "__Host-session";
const INITIAL_NAME = "合成のマイページ利用者";
const LONG_NAME = "あ".repeat(51);

/** ヘッダーの「Googleログイン」から、一意の googleSub でログインする。ログイン中のヘッダーになるまで待つ */
async function loginAs(page: Page, locale: Locale, googleSub: string, name = INITIAL_NAME): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name });
  await open(page, "/", { locale });
  await waitForHydration(page);
  await page.getByRole("banner").getByRole("link", { name: TEXTS[locale].login }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: TEXTS[locale].mypage })).toBeVisible();
}

/** ログインして、マイページを開き、動き出すのを待つ */
async function openProfile(page: Page, locale: Locale, googleSub: string, name = INITIAL_NAME): Promise<void> {
  await loginAs(page, locale, googleSub, name);
  await page.goto(withLocaleParam("/profile", locale));
  await waitForHydration(page);
}

function main(page: Page) {
  return page.getByRole("main");
}

function nameInput(page: Page, locale: Locale) {
  return main(page).getByLabel(TEXTS[locale].nameLabel, { exact: true });
}

function submitButton(page: Page, locale: Locale) {
  return main(page).getByRole("button", { name: TEXTS[locale].submit, exact: true });
}

function editLink(page: Page, locale: Locale) {
  return main(page).getByRole("link", { name: TEXTS[locale].editName, exact: true });
}

function successFlash(page: Page, locale: Locale) {
  return page.getByRole("status").filter({ hasText: TEXTS[locale].success });
}

function failureFlash(page: Page, locale: Locale) {
  return page.getByRole("alert").filter({ hasText: TEXTS[locale].failure });
}

function placeOf(page: Page): string {
  const url = new URL(page.url());
  return url.pathname + url.search;
}

function historyLength(page: Page): Promise<number> {
  return page.evaluate(() => window.history.length);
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

test.describe("マイページの表示", () => {
  for (const locale of LOCALES) {
    test(`${locale}: ヘッダーの「${TEXTS[locale].mypage}」から開くと、見出し・名前・「${TEXTS[locale].editName}」・「${TEXTS[locale].back}」が出る`, async ({ page }, testInfo) => {
      const texts = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await waitForHydration(page);
      await page.getByRole("banner").getByRole("link", { name: texts.mypage }).click();

      await expect(page).toHaveURL((url) => url.pathname === "/profile" && url.searchParams.get("locale") === locale);
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(texts.profile);
      await expect(main(page).getByText(INITIAL_NAME, { exact: true })).toBeVisible();
      await expect(editLink(page, locale)).toHaveAttribute("href", `/profile/edit?locale=${locale}`);
      await expect(main(page).getByRole("link", { name: texts.back })).toHaveAttribute("href", `/?locale=${locale}`);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      // 入力欄は、「名前を編集」を押すまで出ない
      await expect(nameInput(page, locale)).toHaveCount(0);
    });
  }

  test("「トップページに戻る」でトップへ移る", async ({ page }, testInfo) => {
    await openProfile(page, "en", uniqueGoogleSub(testInfo));
    await main(page).getByRole("link", { name: TEXTS.en.back }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("locale") === "en");
  });
});

test.describe("その場の編集（JavaScript が動くとき）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 続けて3回変えると、3回とも名前が変わり、知らせが出て、履歴が増えない（SC-007）`, async ({ page }, testInfo) => {
      await openProfile(page, locale, uniqueGoogleSub(testInfo));
      const url = placeOf(page);
      const history = await historyLength(page);

      for (const name of ["一回目の名前", "二回目の名前", "三回目の名前"]) {
        await editLink(page, locale).click();
        // ページは移らず、入力欄が今の名前で開く
        const input = nameInput(page, locale);
        await expect(input).toBeVisible();
        expect(placeOf(page)).toBe(url);
        await input.fill(name);
        await submitButton(page, locale).click();

        await expect(nameInput(page, locale)).toHaveCount(0);
        await expect(main(page).getByText(name, { exact: true })).toBeVisible();
        await expect(editLink(page, locale)).toBeVisible();
        await expect(successFlash(page, locale)).toHaveCount(1);
        await expect(successFlash(page, locale)).toBeVisible();
        await expect(failureFlash(page, locale)).toHaveCount(0);
        expect(placeOf(page)).toBe(url);
        expect(await historyLength(page)).toBe(history);
      }
    });
  }

  test("開いた入力欄には今の名前が入っている。「更新」を押している間は押せない", async ({ page }, testInfo) => {
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    // 送信を少し遅らせて、押している間の状態を見る
    await page.route(
      (url) => url.pathname === "/profile.data",
      async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        await new Promise((resolve) => setTimeout(resolve, 600));
        return route.fallback();
      },
    );
    await editLink(page, "ja").click();
    await expect(nameInput(page, "ja")).toHaveValue(INITIAL_NAME);
    await nameInput(page, "ja").fill("送信中の名前");
    await submitButton(page, "ja").click();
    await expect(submitButton(page, "ja")).toBeDisabled();
    await expect(nameInput(page, "ja")).toHaveCount(0);
    await expect(main(page).getByText("送信中の名前", { exact: true })).toBeVisible();
  });

  for (const [label, value] of [
    ["空", ""],
    ["空白だけ", "   "],
    ["51 書記素", LONG_NAME],
  ] as const) {
    test(`${label}は、失敗の知らせが出て、入力欄が入力した値のまま残る。名前は変わらない`, async ({ page }, testInfo) => {
      await openProfile(page, "ja", uniqueGoogleSub(testInfo));
      const url = placeOf(page);
      const history = await historyLength(page);
      await editLink(page, "ja").click();
      await nameInput(page, "ja").fill(value);
      await submitButton(page, "ja").click();

      await expect(failureFlash(page, "ja")).toBeVisible();
      await expect(nameInput(page, "ja")).toBeVisible();
      await expect(nameInput(page, "ja")).toHaveValue(value);
      await expect(successFlash(page, "ja")).toHaveCount(0);
      await expect(main(page).getByText(INITIAL_NAME, { exact: true })).toBeVisible();
      expect(placeOf(page)).toBe(url);
      expect(await historyLength(page)).toBe(history);

      // 画面を読み直しても、名前は変わっていない
      await page.reload();
      await expect(main(page).getByText(INITIAL_NAME, { exact: true })).toBeVisible();
    });
  }

  test("失敗してから直して送ると、入力欄が閉じ、成功の知らせだけが出る（失敗の知らせは消える）", async ({ page }, testInfo) => {
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    await editLink(page, "ja").click();
    await nameInput(page, "ja").fill("");
    await submitButton(page, "ja").click();
    await expect(failureFlash(page, "ja")).toBeVisible();

    await nameInput(page, "ja").fill("直した後の名前");
    await submitButton(page, "ja").click();
    await expect(nameInput(page, "ja")).toHaveCount(0);
    await expect(main(page).getByText("直した後の名前", { exact: true })).toBeVisible();
    await expect(successFlash(page, "ja")).toBeVisible();
    await expect(failureFlash(page, "ja")).toHaveCount(0);

    // 続けて、もう一度失敗してから成功しても、同じ
    await editLink(page, "ja").click();
    await nameInput(page, "ja").fill(LONG_NAME);
    await submitButton(page, "ja").click();
    await expect(failureFlash(page, "ja")).toBeVisible();
    await nameInput(page, "ja").fill("もう一度直した名前");
    await submitButton(page, "ja").click();
    await expect(nameInput(page, "ja")).toHaveCount(0);
    await expect(successFlash(page, "ja")).toBeVisible();
    await expect(failureFlash(page, "ja")).toHaveCount(0);
  });

  test("失敗の知らせは、サイトの中の別の画面へ移ると消える", async ({ page }, testInfo) => {
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    await editLink(page, "ja").click();
    await nameInput(page, "ja").fill("");
    await submitButton(page, "ja").click();
    await expect(failureFlash(page, "ja")).toBeVisible();

    await main(page).getByRole("link", { name: TEXTS.ja.back }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(failureFlash(page, "ja")).toHaveCount(0);
  });

  test("修飾キーつきのクリックは、その場の編集を開かない（ふつうのリンクのまま）", async ({ page }, testInfo) => {
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    await editLink(page, "ja").click({ modifiers: ["Shift"] });
    // 新しいウィンドウで開く動き。この画面には入力欄が出ない
    await expect(nameInput(page, "ja")).toHaveCount(0);
  });
});

test.describe("名前の編集の画面（/profile/edit）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: JavaScript が動いていても、ふつうのフォームの POST で送り、/profile に移って、名前が変わり、知らせが出る`, async ({ page }, testInfo) => {
      const texts = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await page.goto(withLocaleParam("/profile/edit", locale));
      await waitForHydration(page);
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(texts.profile);
      await expect(nameInput(page, locale)).toHaveValue(INITIAL_NAME);

      await nameInput(page, locale).fill("編集の画面からの名前");
      const posted = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/profile");
      await submitButton(page, locale).click();
      expect((await posted).status()).toBe(303);

      await expect(page).toHaveURL((url) => url.pathname === "/profile" && url.searchParams.get("locale") === locale);
      await expect(main(page).getByText("編集の画面からの名前", { exact: true })).toBeVisible();
      await expect(successFlash(page, locale)).toBeVisible();
    });
  }

  test("JavaScript が動く /profile/edit で空の名前を送ると、422 で、入力した値のフォームと失敗の知らせが /profile の URL で出る", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await page.goto(withLocaleParam("/profile/edit", "ja"));
    await waitForHydration(page);
    await nameInput(page, "ja").fill("   ");
    const posted = page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes("/profile"));
    await submitButton(page, "ja").click();
    const response = await posted;
    // ふつうのフォームの POST（画面全体の要求）。.data の要求ではない
    expect(new URL(response.url()).pathname).toBe("/profile");
    expect(response.status()).toBe(422);

    await expect(page).toHaveURL((url) => url.pathname === "/profile");
    await expect(failureFlash(page, "ja")).toBeVisible();
    await expect(nameInput(page, "ja")).toHaveValue("   ");
    await expect(submitButton(page, "ja")).toBeVisible();

    // 直して送ると、成功する（303 で /profile に移る）
    await waitForHydration(page);
    await nameInput(page, "ja").fill("直した名前");
    await submitButton(page, "ja").click();
    await expect(main(page).getByText("直した名前", { exact: true })).toBeVisible();
    await expect(successFlash(page, "ja")).toBeVisible();
    await expect(failureFlash(page, "ja")).toHaveCount(0);
  });
});

test.describe("JavaScript が無いとき", () => {
  test("「名前を編集」が /profile/edit へのリンクとして動き、そこから名前を変えると、/profile に移り、名前が変わり、知らせが出る", async ({ page, context, browser, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const cookies = await context.cookies();
    expect(cookies.some((c) => c.name === SESSION_COOKIE)).toBe(true);

    const noScript = await newContextWith(browser, baseURL!, cookies, false);
    try {
      const plain = await noScript.newPage();
      await plain.goto("/profile?locale=ja");
      await expect(main(plain).getByText(INITIAL_NAME, { exact: true })).toBeVisible();
      await editLink(plain, "ja").click();
      await expect(plain).toHaveURL((url) => url.pathname === "/profile/edit" && url.searchParams.get("locale") === "ja");

      await nameInput(plain, "ja").fill("スクリプト無しの名前");
      await submitButton(plain, "ja").click();
      await expect(plain).toHaveURL((url) => url.pathname === "/profile" && url.searchParams.get("locale") === "ja");
      await expect(main(plain).getByText("スクリプト無しの名前", { exact: true })).toBeVisible();
      await expect(successFlash(plain, "ja")).toBeVisible();
    } finally {
      await noScript.close();
    }
  });

  test("空の名前を送ると、422 で、入力した値のフォームと失敗の知らせが出る", async ({ page, context, browser, baseURL }, testInfo) => {
    await loginAs(page, "en", uniqueGoogleSub(testInfo));
    const noScript = await newContextWith(browser, baseURL!, await context.cookies(), false);
    try {
      const plain = await noScript.newPage();
      await plain.goto("/profile/edit?locale=en");
      await nameInput(plain, "en").fill(LONG_NAME);
      const posted = plain.waitForResponse((response) => response.request().method() === "POST");
      await submitButton(plain, "en").click();
      expect((await posted).status()).toBe(422);
      await expect(failureFlash(plain, "en")).toBeVisible();
      await expect(nameInput(plain, "en")).toHaveValue(LONG_NAME);
    } finally {
      await noScript.close();
    }
  });
});

test.describe("画面に出ない（SC-005）", () => {
  test("マイページの HTML・DOM・画面のデータ（/profile.data）に、googleSub と __Host-session の値が入っていない", async ({ page, context }, testInfo) => {
    const googleSub = uniqueGoogleSub(testInfo);
    await openProfile(page, "ja", googleSub);
    const session = (await context.cookies()).find((c) => c.name === SESSION_COOKIE)!.value;
    expect(session).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const dom = await page.content();
    const html = await (await context.request.get("/profile?locale=ja")).text();
    const dataResponse = await context.request.get("/profile.data?locale=ja");
    expect(dataResponse.status()).toBe(200);
    const data = await dataResponse.text();
    // 取れていることの確かめ（名前が入っている）
    expect(html).toContain(INITIAL_NAME);
    expect(data).toContain(INITIAL_NAME);

    for (const [what, text] of [["DOM", dom], ["HTML", html], ["データ", data]] as const) {
      expect(text, `${what} に googleSub`).not.toContain(googleSub);
      expect(text, `${what} に __Host-session の値`).not.toContain(session);
    }
    expect(await page.evaluate(() => document.cookie)).not.toContain(SESSION_COOKIE);
  });

  test("/profile/edit の HTML と画面のデータにも入っていない", async ({ page, context }, testInfo) => {
    const googleSub = uniqueGoogleSub(testInfo);
    await openProfile(page, "ja", googleSub);
    const session = (await context.cookies()).find((c) => c.name === SESSION_COOKIE)!.value;
    const html = await (await context.request.get("/profile/edit?locale=ja")).text();
    const data = await (await context.request.get("/profile/edit.data?locale=ja")).text();
    for (const text of [html, data]) {
      expect(text).not.toContain(googleSub);
      expect(text).not.toContain(session);
    }
  });
});

// ---- 未ログインの誘導（T062。US3 の受け入れシナリオ。contracts/http.md「要ログインの誘導」） ----

test.describe("未ログインの誘導", () => {
  for (const path of ["/profile", "/profile/edit"]) {
    test(`英語: ${path}?locale=en を開くと、英語の /login に移り、ログインすると開こうとした画面に戻る`, async ({ page }, testInfo) => {
      await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: INITIAL_NAME });
      await page.goto(`${path}?locale=en`);
      await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("locale") === "en" && url.searchParams.get("return_to") === `${path}?locale=en`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(TEXTS.en.loginHeading);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");

      await waitForHydration(page);
      await page.getByRole("main").getByRole("button", { name: TEXTS.en.login }).click();
      await expect(page).toHaveURL((url) => url.pathname + url.search === `${path}?locale=en`);
      await expect(page.getByRole("banner").getByRole("link", { name: TEXTS.en.mypage })).toBeVisible();
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(TEXTS.en.profile);
    });
  }

  test("未ログインで POST /profile を送ると、302 で /login へ。名前は変わらない", async ({ request, baseURL }) => {
    const response = await request.post("/profile?locale=en", {
      headers: { Origin: new URL(baseURL!).origin },
      form: { "user[name]": "未ログインの名前", "user[id]": "1" },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(302);
    expect(response.headers()["location"]).toBe("/login?locale=en&return_to=%2Fprofile%3Flocale%3Den");
  });

  test("DELETE /profile は 404 のエラーページ", async ({ request, baseURL }) => {
    const response = await request.delete("/profile?locale=ja", { headers: { Origin: new URL(baseURL!).origin } });
    expect(response.status()).toBe(404);
  });
});
