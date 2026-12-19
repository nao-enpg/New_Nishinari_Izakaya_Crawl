// マイページと名前の更新（specs/003-auth-mypage の spec.md の US4・US3、quickstart.md の 4、contracts/screens.md の「マイページ」「名前の編集の画面」、
// contracts/http.md の「名前の更新」、FR-013〜FR-018・FR-010・FR-011、SC-005・SC-007、tasks.md T061・T062）。
// ログインは、テスト用ログイン（E2E のビルドだけ。setE2eLogin）で、テストごとに一意の googleSub（名前つき）を使う（並べて動き、名前を変えるため）。
// ボタンやリンクを押す前に、画面が動き出した印（<html data-hydrated>）を待つ。
// JavaScript を切った context は、JavaScript の動く context でログインした後、その Cookie を新しい context に入れて使う。
// F9 から、ログインはナビの「ログイン」→ /login のボタン、マイページへはナビの「マイページ」、ログアウトはマイページの最後のボタン
// （specs/009-design-refresh の contracts/screens.md の 2・8、FR-009、research.md R-10、tasks.md T013・T013a）。
import type { Browser, BrowserContext, Cookie, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, withLocaleParam, type Locale } from "./fixtures";
import { actionNotice } from "./helpers/action-notice";
import { LEGAL_LINK_TEXTS, legalLinkTargets } from "./helpers/legal-links";
import { LISTED_IDS_SEEDED } from "./helpers/list-seed";
import { LEGACY_GOOGLE_SUB, loginViaNav, NAV_TEXTS, navLoginLink, navMypageLink, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

interface Texts {
  /** /login の画面の Google のログインのボタン（header.login） */
  login: string;
  mypage: string;
  logout: string;
  loggedOut: string;
  profile: string;
  editName: string;
  nameLabel: string;
  submit: string;
  back: string;
  success: string;
  /** 欄の下の理由（空・51 文字。F7 の field_errors.name_blank・name_too_long） */
  nameBlank: string;
  nameTooLong: string;
  loginHeading: string;
  favoriteIzakaya: string;
  favorite: string;
  planList: string;
  untitled: string;
  show: string;
  edit: string;
  del: string;
  photoAlt: string;
}

const TEXTS: Record<Locale, Texts> = {
  ja: {
    login: "Googleログイン",
    mypage: "マイページ",
    logout: "ログアウト",
    loggedOut: "ログアウトしました",
    profile: "プロフィール",
    editName: "名前を編集",
    nameLabel: "名前",
    submit: "更新",
    back: "トップページに戻る",
    success: "プロフィールを更新しました",
    nameBlank: "名前を入力してください",
    nameTooLong: "名前は 50 文字までです",
    loginHeading: "ログイン",
    favoriteIzakaya: "お気に入り居酒屋",
    favorite: "お気に入り",
    planList: "作成した旅程表",
    untitled: "名前なし",
    show: "見る",
    edit: "編集",
    del: "削除",
    photoAlt: "居酒屋の写真",
  },
  en: {
    login: "Google Login",
    mypage: "My Page",
    logout: "Logout",
    loggedOut: "Logged out",
    profile: "Profile",
    editName: "Edit Name",
    nameLabel: "Name",
    submit: "Update",
    back: "Back to Top Page",
    success: "Profile updated successfully",
    nameBlank: "Please enter your name",
    nameTooLong: "Name can be up to 50 characters",
    loginHeading: "Log in",
    favoriteIzakaya: "Favorite Izakayas",
    favorite: "Favorite",
    planList: "Created Itineraries",
    untitled: "Untitled",
    show: "View",
    edit: "Edit",
    del: "Delete",
    photoAlt: "Izakaya photo",
  },
};

const LOCALES: Locale[] = ["ja", "en"];
const SESSION_COOKIE = "__Host-session";
const INITIAL_NAME = "合成のマイページ利用者";
const LONG_NAME = "あ".repeat(51);

/** ナビの「ログイン」と /login のボタンで、一意の googleSub でログインする。ログイン中のナビになるまで待つ */
async function loginAs(page: Page, locale: Locale, googleSub: string, name = INITIAL_NAME): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name });
  await open(page, "/", { locale });
  await loginViaNav(page, locale);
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

/**
 * 入力の誤りの知らせ（フォームの上・ヘッダーの下・画面の下の帯の、役割の付いた知らせ）。F7 から入力の誤りは欄の下の理由だけに出るので、いつも 0 件
 * （specs/007-error-notices の contracts/screens.md の 3、tasks.md T026）
 */
function failureFlash(page: Page) {
  return page.getByRole("alert");
}

type NameReason = "blank" | "too_long";

/** 名前の欄の下の理由の文 */
function nameReasonText(locale: Locale, reason: NameReason): string {
  return reason === "blank" ? TEXTS[locale].nameBlank : TEXTS[locale].nameTooLong;
}

/**
 * 名前の欄の下に理由が出ていることを確かめる（F7。欄の aria-invalid、aria-describedby の最初の id が理由の文、フォームの上・帯の知らせは無い）。
 * focused が真なら、欄にフォーカスがあることも確かめる
 */
async function expectNameReason(page: Page, locale: Locale, reason: NameReason, { focused = true } = {}): Promise<void> {
  const input = nameInput(page, locale);
  await expect(input).toHaveAttribute("aria-invalid", "true");
  const describedBy = (await input.getAttribute("aria-describedby")) ?? "";
  const reasonId = describedBy.split(" ")[0]!;
  await expect(page.locator(`[id="${reasonId}"]`)).toHaveText(nameReasonText(locale, reason));
  if (focused) await expect(input).toBeFocused();
  await expect(failureFlash(page)).toHaveCount(0);
  await expect(actionNotice(page)).toHaveCount(0);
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
    test(`${locale}: ナビの「${TEXTS[locale].mypage}」から開くと、見出し・名前・「${TEXTS[locale].editName}」・「${TEXTS[locale].back}」が出る`, async ({ page }, testInfo) => {
      const texts = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await waitForHydration(page);
      await navMypageLink(page, locale).click();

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

// ログアウト（F9。contracts/screens.md の 8、FR-009）。今のヘッダーのものと同じフォーム（/logout?locale=<言語> への POST、reloadDocument）を、
// マイページの最後に置く。CSRF の確かめ（他のオリジンの POST は 403）は e2e/headers.spec.ts、ログアウトの後の画面と Cookie は e2e/auth.spec.ts
test.describe("マイページのログアウト", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 「${TEXTS[locale].logout}」はマイページの最後の操作で、ヘッダーには無い。押すと /logout?locale=${locale} への POST でトップに移り、「${TEXTS[locale].loggedOut}」が出る`, async ({ page, context }, testInfo) => {
      const texts = TEXTS[locale];
      await openProfile(page, locale, uniqueGoogleSub(testInfo));

      const logout = main(page).getByRole("button", { name: texts.logout, exact: true });
      await expect(logout).toHaveCount(1);
      await expect(logout).toBeVisible();
      // ヘッダーには、ログアウトのボタンが無い。マイページのリンクは、パソコンの幅のナビ（ヘッダーの版）の中にだけある
      // （contracts/screens.md の 1。このテストはパソコンの幅で動く。ナビの外の、今までのヘッダーのマイページのリンクは無い）
      const header = page.getByRole("banner");
      await expect(header.getByRole("button", { name: texts.logout })).toHaveCount(0);
      const headerMypage = header.getByRole("link", { name: texts.mypage, exact: true });
      const navMypage = header.getByRole("navigation", { name: NAV_TEXTS[locale].label, exact: true }).getByRole("link", { name: texts.mypage, exact: true });
      await expect(navMypage).toHaveCount(1);
      await expect(headerMypage).toHaveCount(1);
      // 最後: マイページの中身（一番下のサイトの情報へのリンクの並びを除く）のリンクとボタンのうち、最後のもの。
      // その後には、お問い合わせ・利用規約・プライバシーポリシーの3つのリンクだけが続く（FR-021、C-031）
      const controls = main(page).locator("a[href], button");
      const legalNames = legalLinkTargets(locale).map((target) => target.name);
      const count = await controls.count();
      await expect(controls.nth(count - legalNames.length - 1)).toHaveAccessibleName(texts.logout);
      for (const [index, name] of legalNames.entries()) {
        await expect(controls.nth(count - legalNames.length + index)).toHaveAccessibleName(name);
      }
      // フォームは今のヘッダーのものと同じ（POST・言語つきの /logout）
      const form = logout.locator("xpath=ancestor::form[1]");
      await expect(form).toHaveAttribute("method", /^post$/i);
      await expect(form).toHaveAttribute("action", `/logout?locale=${locale}`);

      const request = page.waitForRequest((r) => new URL(r.url()).pathname === "/logout");
      await logout.click();
      const sent = await request;
      expect(sent.method()).toBe("POST");
      expect(new URL(sent.url()).searchParams.get("locale")).toBe(locale);

      await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("locale") === locale);
      await expect(page.getByRole("status").filter({ hasText: texts.loggedOut })).toBeVisible();
      await expect(navLoginLink(page, locale)).toBeVisible();
      await expect(navMypageLink(page, locale)).toHaveCount(0);
      expect((await context.cookies()).find((c) => c.name === SESSION_COOKIE)).toBeUndefined();
    });
  }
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
        await expect(failureFlash(page)).toHaveCount(0);
        expect(placeOf(page)).toBe(url);
        expect(await historyLength(page)).toBe(history);
      }
    });
  }

  // 送っている間の「更新」は、押せない形を aria-disabled で見せて読み上げる（disabled にしない。フォーカスは押したボタンに残る）。
  // 送っている間にもう一度押しても送らない（specs/007-error-notices の tasks.md T050。2026-12-13 Nao の決定で F3 の contracts/screens.md を直した）
  test("開いた入力欄には今の名前が入っている。「更新」を押している間は押せない形（aria-disabled）で、フォーカスが残り、もう一度押しても送らない", async ({ page }, testInfo) => {
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    // 送信を少し遅らせて、押している間の状態を見る。名前の更新の要求の数を数える
    const posts: string[] = [];
    await page.route(
      (url) => url.pathname === "/profile.data",
      async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        posts.push(route.request().url());
        await new Promise((resolve) => setTimeout(resolve, 600));
        return route.fallback();
      },
    );
    await editLink(page, "ja").click();
    await expect(nameInput(page, "ja")).toHaveValue(INITIAL_NAME);
    await nameInput(page, "ja").fill("送信中の名前");
    const submit = submitButton(page, "ja");
    await submit.click();
    await expect(submit).toHaveAttribute("aria-disabled", "true");
    await expect(submit).not.toHaveAttribute("disabled");
    await expect(submit).toBeFocused();
    // 送っている間にもう一度押す（フォーカスのあるボタンで Enter）。要求は増えない
    await page.keyboard.press("Enter");
    await expect(nameInput(page, "ja")).toHaveCount(0);
    expect(posts).toHaveLength(1);
    await expect(main(page).getByText("送信中の名前", { exact: true })).toBeVisible();
  });

  for (const [label, value, reason] of [
    ["空", "", "blank"],
    ["空白だけ", "   ", "blank"],
    ["51 書記素", LONG_NAME, "too_long"],
  ] as const) {
    test(`${label}は、欄の下に理由が出て（フォームの上・帯の知らせは無い）、入力欄が入力した値のまま残る。名前は変わらない`, async ({ page }, testInfo) => {
      await openProfile(page, "ja", uniqueGoogleSub(testInfo));
      const url = placeOf(page);
      const history = await historyLength(page);
      await editLink(page, "ja").click();
      await nameInput(page, "ja").fill(value);
      await submitButton(page, "ja").click();

      await expectNameReason(page, "ja", reason);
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

  test("失敗してから直して送ると、入力欄が閉じ、成功の知らせだけが出る（欄の下の理由は消える）", async ({ page }, testInfo) => {
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    await editLink(page, "ja").click();
    await nameInput(page, "ja").fill("");
    await submitButton(page, "ja").click();
    await expectNameReason(page, "ja", "blank");

    await nameInput(page, "ja").fill("直した後の名前");
    await submitButton(page, "ja").click();
    await expect(nameInput(page, "ja")).toHaveCount(0);
    await expect(main(page).getByText("直した後の名前", { exact: true })).toBeVisible();
    await expect(successFlash(page, "ja")).toBeVisible();
    await expect(failureFlash(page)).toHaveCount(0);

    // 続けて、もう一度失敗してから成功しても、同じ
    await editLink(page, "ja").click();
    await nameInput(page, "ja").fill(LONG_NAME);
    await submitButton(page, "ja").click();
    // 開き直した入力欄で失敗すると、前の理由（空）ではなく今の理由（長すぎる）が出る
    await expectNameReason(page, "ja", "too_long");
    await nameInput(page, "ja").fill("もう一度直した名前");
    await submitButton(page, "ja").click();
    await expect(nameInput(page, "ja")).toHaveCount(0);
    await expect(successFlash(page, "ja")).toBeVisible();
    await expect(failureFlash(page)).toHaveCount(0);
  });

  test("欄の下の理由は、サイトの中の別の画面へ移ると消える。戻って開き直しても出ていない", async ({ page }, testInfo) => {
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    await editLink(page, "ja").click();
    await nameInput(page, "ja").fill("");
    await submitButton(page, "ja").click();
    await expectNameReason(page, "ja", "blank");

    await main(page).getByRole("link", { name: TEXTS.ja.back }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(page.getByText(TEXTS.ja.nameBlank)).toHaveCount(0);

    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/profile");
    await editLink(page, "ja").click();
    await expect(nameInput(page, "ja")).toBeVisible();
    await expect(nameInput(page, "ja")).not.toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText(TEXTS.ja.nameBlank)).toHaveCount(0);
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

  test("JavaScript が動く /profile/edit で空の名前を送ると、422 で、入力した値のフォームと欄の下の理由が /profile の URL で出る（フォームの上の知らせは無い）", async ({ page }, testInfo) => {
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
    await expectNameReason(page, "ja", "blank");
    await expect(nameInput(page, "ja")).toHaveValue("   ");
    await expect(submitButton(page, "ja")).toBeVisible();

    // 直して送ると、成功する（303 で /profile に移る）
    await waitForHydration(page);
    await nameInput(page, "ja").fill("直した名前");
    await submitButton(page, "ja").click();
    await expect(main(page).getByText("直した名前", { exact: true })).toBeVisible();
    await expect(successFlash(page, "ja")).toBeVisible();
    await expect(failureFlash(page)).toHaveCount(0);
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

  test("51 文字の名前を送ると、422 で、入力した値のフォームと欄の下の理由が出て、欄に autofocus（フォームの上の知らせは無い）", async ({ page, context, browser, baseURL }, testInfo) => {
    await loginAs(page, "en", uniqueGoogleSub(testInfo));
    const noScript = await newContextWith(browser, baseURL!, await context.cookies(), false);
    try {
      const plain = await noScript.newPage();
      await plain.goto("/profile/edit?locale=en");
      await nameInput(plain, "en").fill(LONG_NAME);
      const posted = plain.waitForResponse((response) => response.request().method() === "POST");
      await submitButton(plain, "en").click();
      expect((await posted).status()).toBe(422);
      await expectNameReason(plain, "en", "too_long");
      await expect(nameInput(plain, "en")).toHaveAttribute("autofocus", "");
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
      await expect(navMypageLink(page, "en")).toBeVisible();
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

// ---- お気に入りの店（F4 US4。specs/004-izakaya の spec.md の US4、quickstart.md の 3「マイページ」、contracts/screens.md の「マイページ」、tasks.md T048） ----
// 合成のユーザー1（LEGACY_GOOGLE_SUB。読むだけ）のお気に入りは、載せている店が作成日時の新しい順に 15・4・1・12。
// 非表示の店（8）と place_id の無い店（7）の行もあるが、出さない。新しい人（uniqueGoogleSub）はお気に入りが無い。

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
const FAVORITE_IDS_NEWEST_FIRST = [15, 4, 1, 12];
const UNLISTED_FAVORITE_IDS = [8, 7];

function favoriteHeading(page: Page, locale: Locale) {
  return main(page).getByRole("heading", { level: 2, name: TEXTS[locale].favoriteIzakaya, exact: true });
}

/** お気に入りの節（旅程表の節のカードを数えないよう、見出しを指す section に絞る。F5 T054） */
function favoriteSection(page: Page, locale: Locale) {
  return main(page).getByRole("region", { name: TEXTS[locale].favoriteIzakaya, exact: true });
}

function favoriteCards(page: Page, locale: Locale) {
  return favoriteSection(page, locale).getByRole("article");
}

test.describe("お気に入りの店（US4）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 合成のユーザー1は、見出し「${TEXTS[locale].favoriteIzakaya}」の下に、載せている店のカードが新しい順に並ぶ。載せていない店は出ない`, async ({ page }) => {
      const texts = TEXTS[locale];
      await loginAs(page, locale, LEGACY_GOOGLE_SUB, "合成ユーザー1");
      await page.goto(withLocaleParam("/profile", locale));
      await waitForHydration(page);

      // 見出しは、名前の枠の後にある（h1 → 名前 → h2）
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(texts.profile);
      await expect(favoriteHeading(page, locale)).toBeVisible();
      await expect(favoriteCards(page, locale).getByRole("heading", { level: 2 })).toHaveText(FAVORITE_IDS_NEWEST_FIRST.map(nameOf));
      await expect(favoriteCards(page, locale)).toHaveCount(FAVORITE_IDS_NEWEST_FIRST.length);
      for (const id of UNLISTED_FAVORITE_IDS) await expect(main(page).getByText(nameOf(id), { exact: true })).toHaveCount(0);

      // 見出しは名前より後、最初のカードより前
      const order = await page.evaluate(
        ({ nameText, headingText }) => {
          const main = document.querySelector("main")!;
          const nameEl = [...main.querySelectorAll("p")].find((el) => el.textContent === nameText)!;
          const headingEl = [...main.querySelectorAll("h2")].find((el) => el.textContent === headingText && !el.closest("article"))!;
          const firstCard = main.querySelector("article")!;
          return {
            nameBeforeHeading: !!(nameEl.compareDocumentPosition(headingEl) & Node.DOCUMENT_POSITION_FOLLOWING),
            headingBeforeCard: !!(headingEl.compareDocumentPosition(firstCard) & Node.DOCUMENT_POSITION_FOLLOWING),
          };
        },
        { nameText: "合成ユーザー1", headingText: texts.favoriteIzakaya },
      );
      expect(order).toEqual({ nameBeforeHeading: true, headingBeforeCard: true });
    });

    test(`${locale}: カードの店名は詳細へのリンク（言語を保つ）。ハートが無い`, async ({ page }) => {
      await loginAs(page, locale, LEGACY_GOOGLE_SUB, "合成ユーザー1");
      await page.goto(withLocaleParam("/profile", locale));
      await waitForHydration(page);

      for (const id of FAVORITE_IDS_NEWEST_FIRST) {
        const card = main(page).getByRole("article", { name: nameOf(id), exact: true });
        await expect(card.getByRole("link", { name: nameOf(id), exact: true })).toHaveAttribute("href", `/izakayas/${id}?locale=${locale}`);
      }
      // ハート（お気に入りのボタン）も、送信のフォームも無い
      await expect(favoriteCards(page, locale).getByRole("button", { name: TEXTS[locale].favorite, exact: true })).toHaveCount(0);
      await expect(favoriteCards(page, locale).locator("form")).toHaveCount(0);

      // 店名を押すと、詳細へ移る
      await main(page).getByRole("link", { name: nameOf(15), exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/izakayas/15" && url.searchParams.get("locale") === locale);
    });

    test(`${locale}: 「${TEXTS[locale].back}」は、お気に入りのカードの後（「${TEXTS[locale].logout}」のフォームを除いた画面の最後）にあり、「${TEXTS[locale].logout}」が main の最後（その下はサイトの情報へのリンクの並びだけ）`, async ({ page }) => {
      await loginAs(page, locale, LEGACY_GOOGLE_SUB, "合成ユーザー1");
      await page.goto(withLocaleParam("/profile", locale));
      await waitForHydration(page);

      const back = main(page).getByRole("link", { name: TEXTS[locale].back, exact: true });
      await expect(back).toHaveAttribute("href", `/?locale=${locale}`);
      // F9 の契約（contracts/screens.md の 8、FR-009）で「ログアウト」をマイページの最後に置いた。その下（main の一番下）には、
      // サイトの情報へのリンクの並び（お問い合わせ・利用規約・プライバシーポリシー。FR-021、C-031）だけがある。
      // 「戻る」はログアウトのフォームとリンクの並びを除いた中で最後、ログアウトのボタンはリンクの並びを除いた中で最後のフォーカスできる要素、
      // リンクの並びは main の最後の3つのフォーカスできる要素
      const after = await page.evaluate(
        ({ text, label, legalNames }) => {
          const main = document.querySelector("main")!;
          const backEl = [...main.querySelectorAll("a")].find((el) => el.textContent === text)!;
          const cards = [...main.querySelectorAll("article")];
          const legalNav = [...main.querySelectorAll("nav")].find((el) => el.getAttribute("aria-label") === label) ?? null;
          const focusable = [...main.querySelectorAll("a, button, input")];
          const content = focusable.filter((el) => legalNav === null || !legalNav.contains(el));
          const logoutButton = main.querySelector('form[action^="/logout"] button');
          const exceptLogout = content.filter((el) => el.closest('form[action^="/logout"]') === null);
          return {
            afterEveryCard: cards.every((card) => !!(card.compareDocumentPosition(backEl) & Node.DOCUMENT_POSITION_FOLLOWING)),
            lastExceptLogout: exceptLogout.at(-1) === backEl,
            logoutIsLast: logoutButton !== null && content.at(-1) === logoutButton,
            legalLinksAreLast:
              legalNav !== null &&
              focusable.slice(-legalNames.length).every((el, index) => legalNav.contains(el) && el.textContent === legalNames[index]),
          };
        },
        { text: TEXTS[locale].back, label: LEGAL_LINK_TEXTS[locale].label, legalNames: legalLinkTargets(locale).map((target) => target.name) },
      );
      expect(after).toEqual({ afterEveryCard: true, lastExceptLogout: true, logoutIsLast: true, legalLinksAreLast: true });
    });

    test(`${locale}: お気に入りの無い新しい人は、見出しだけで、カードは出ない。「${TEXTS[locale].back}」は出る`, async ({ page }, testInfo) => {
      await openProfile(page, locale, uniqueGoogleSub(testInfo));
      await expect(favoriteHeading(page, locale)).toBeVisible();
      await expect(favoriteCards(page, locale)).toHaveCount(0);
      await expect(main(page).getByRole("link", { name: TEXTS[locale].back, exact: true })).toBeVisible();
    });
  }

  test("新しい人がお気に入りに入れると、マイページの先頭に出る（一覧のハートから）", async ({ page }, testInfo) => {
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    await expect(favoriteCards(page, "ja")).toHaveCount(0);

    await page.goto(withLocaleParam("/izakayas", "ja"));
    await waitForHydration(page);
    // 入れる2店は、一覧の最初の10件のカードに出る店（F13: 一覧は決まった種で混ぜた並びなので、その並びから選ぶ）
    const [older, newer] = [LISTED_IDS_SEEDED[1]!, LISTED_IDS_SEEDED[2]!];
    for (const id of [older, newer]) {
      const card = page.getByRole("article", { name: nameOf(id), exact: true });
      await card.getByRole("button", { name: TEXTS.ja.favorite, exact: true }).click();
      await expect(card.getByRole("button", { name: TEXTS.ja.favorite, exact: true })).toHaveAttribute("aria-pressed", "true");
    }

    await page.goto(withLocaleParam("/profile", "ja"));
    await waitForHydration(page);
    await expect(favoriteCards(page, "ja").getByRole("heading", { level: 2 })).toHaveText([nameOf(newer), nameOf(older)]);
  });

  test("マイページの画面のデータ（/profile.data）に、googleSub と載せていない店が入っていない", async ({ page, context }) => {
    await loginAs(page, "ja", LEGACY_GOOGLE_SUB, "合成ユーザー1");
    const data = await (await context.request.get("/profile.data?locale=ja")).text();
    expect(data).toContain(nameOf(15));
    expect(data).not.toContain(LEGACY_GOOGLE_SUB);
    for (const id of UNLISTED_FAVORITE_IDS) expect(data).not.toContain(nameOf(id));
  });
});

// ---- 作成した旅程表（F5 US6。specs/005-plans の spec.md の US6、contracts/screens.md の「マイページ」、FR-023、tasks.md T052） ----
// 合成のユーザー1（読むだけ）の旅程表は、作った日時の新しい順に 7（公開・店 7 件）・6（非公開・先頭が載せていない店）・3（非公開・名前なし・店なし）・1（公開）。
// 他人（ユーザー2）の公開中の旅程表 5 は出ない。新しい人は旅程表が無い。

const PLAN_IDS_NEWEST_FIRST = [7, 6, 3, 1];
const OTHER_USERS_PLAN_IDS = [4, 5];
const planOf = (id: number) => SYNTHETIC_SEED_DATASET.plans.find((p) => p.id === id)!;
const placeIdOf = (izakayaId: number): string => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === izakayaId)!.placeId!;
const firstListedIzakayaOf = (planId: number): number | null => {
  const items = SYNTHETIC_SEED_DATASET.planItems.filter((i) => i.planId === planId).sort((a, b) => a.position - b.position);
  for (const item of items) {
    const extra = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === item.izakayaId);
    if (extra !== undefined && !extra.hidden && extra.placeId) return item.izakayaId;
  }
  return null;
};

function planSection(page: Page, locale: Locale) {
  return main(page).getByRole("region", { name: TEXTS[locale].planList, exact: true });
}

function planCards(page: Page, locale: Locale) {
  return planSection(page, locale).getByRole("article");
}

/** 旅程表のカードの見出し（名前なしの旅程表は訳語） */
const planTitle = (locale: Locale, id: number): string => planOf(id).name ?? TEXTS[locale].untitled;

test.describe("作成した旅程表（US6）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 合成のユーザー1は、お気に入りの後に見出し「${TEXTS[locale].planList}」（h2）と、自分の旅程表のカードが新しい順に並ぶ（公開・非公開とも）。他人の公開中は出ない`, async ({ page }) => {
      const texts = TEXTS[locale];
      await loginAs(page, locale, LEGACY_GOOGLE_SUB, "合成ユーザー1");
      await page.goto(withLocaleParam("/profile", locale));
      await waitForHydration(page);

      await expect(main(page).getByRole("heading", { level: 2, name: texts.planList, exact: true })).toBeVisible();
      await expect(planCards(page, locale)).toHaveCount(PLAN_IDS_NEWEST_FIRST.length);
      await expect(planCards(page, locale).getByRole("heading", { level: 2 })).toHaveText(PLAN_IDS_NEWEST_FIRST.map((id) => planTitle(locale, id)));
      for (const id of OTHER_USERS_PLAN_IDS) await expect(main(page).getByText(planOf(id).name!, { exact: true })).toHaveCount(0);
      // お気に入りの節のカードは、旅程表のカードを数えない
      await expect(favoriteCards(page, locale)).toHaveCount(FAVORITE_IDS_NEWEST_FIRST.length);

      // 見出しの並び: 名前 → お気に入り → 作成した旅程表 → 「戻る」
      const order = await page.evaluate(
        ({ favoriteText, planText, backText, legalLabel }) => {
          const main = document.querySelector("main")!;
          const headings = [...main.querySelectorAll("h2")].filter((el) => !el.closest("article"));
          const favoriteEl = headings.find((el) => el.textContent === favoriteText)!;
          const planEl = headings.find((el) => el.textContent === planText)!;
          const backEl = [...main.querySelectorAll("a")].find((el) => el.textContent === backText)!;
          const follows = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
          // 「戻る」はログアウトのフォームを除いた中で最後、ログアウトのボタンは main の最後（F9 の contracts/screens.md の 8、FR-009）。
          // どちらも、main の一番下のサイトの情報へのリンクの並び（FR-021、C-031）を除いて数え、並びはログアウトのボタンの後
          const legalNav = [...main.querySelectorAll("nav")].find((el) => el.getAttribute("aria-label") === legalLabel) ?? null;
          const focusable = [...main.querySelectorAll("a, button, input")].filter((el) => legalNav === null || !legalNav.contains(el));
          const logoutButton = main.querySelector('form[action^="/logout"] button');
          const exceptLogout = focusable.filter((el) => el.closest('form[action^="/logout"]') === null);
          return {
            favoriteBeforePlans: follows(favoriteEl, planEl),
            plansBeforeBack: follows(planEl, backEl),
            lastExceptLogout: exceptLogout.at(-1) === backEl,
            logoutIsLast: logoutButton !== null && focusable.at(-1) === logoutButton,
            legalLinksAfterLogout: legalNav !== null && logoutButton !== null && follows(logoutButton, legalNav),
          };
        },
        { favoriteText: texts.favoriteIzakaya, planText: texts.planList, backText: texts.back, legalLabel: LEGAL_LINK_TEXTS[locale].label },
      );
      expect(order).toEqual({ favoriteBeforePlans: true, plansBeforeBack: true, lastExceptLogout: true, logoutIsLast: true, legalLinksAfterLogout: true });
    });

    test(`${locale}: カードは「${TEXTS[locale].show}」だけ（「${TEXTS[locale].edit}」「${TEXTS[locale].del}」・フォームが無い）。見出しはリンクにしない。写真の場所は並べた順の載せている店の1件目`, async ({ page }) => {
      const texts = TEXTS[locale];
      await loginAs(page, locale, LEGACY_GOOGLE_SUB, "合成ユーザー1");
      await page.goto(withLocaleParam("/profile", locale));
      await waitForHydration(page);

      for (const id of PLAN_IDS_NEWEST_FIRST) {
        const title = planTitle(locale, id);
        const card = planCards(page, locale).filter({ has: page.getByRole("heading", { level: 2, name: title, exact: true }) });
        await expect(card).toHaveCount(1);
        await expect(card.getByRole("heading", { level: 2 }).getByRole("link")).toHaveCount(0);
        await expect(card.getByRole("link", { name: `${texts.show} ${title}`, exact: true })).toHaveAttribute("href", `/plans/${id}?locale=${locale}`);
        await expect(card.getByRole("link")).toHaveCount(1);
        await expect(card.getByRole("button")).toHaveCount(0);
        await expect(card.getByRole("link", { name: texts.edit })).toHaveCount(0);
        await expect(card.getByRole("button", { name: texts.del })).toHaveCount(0);
        await expect(card.locator("form")).toHaveCount(0);

        const cover = firstListedIzakayaOf(id);
        if (cover === null) {
          // 載せている店が無い旅程表（名前なしの 3）は、代替の画像
          await expect(card.getByTestId("place-photo")).not.toHaveAttribute("data-place-id", /.+/);
          await expect(card.getByRole("img", { name: texts.photoAlt })).toBeVisible();
        } else {
          await expect(card.getByTestId("place-photo")).toHaveAttribute("data-place-id", placeIdOf(cover));
        }
      }
      // 名前の無い旅程表は「${texts.untitled}」（斜体）で出る
      await expect(planCards(page, locale).getByRole("heading", { level: 2, name: texts.untitled, exact: true })).toHaveCount(1);
    });

    test(`${locale}: 旅程表の無い新しい人は、見出し「${TEXTS[locale].planList}」だけで、カードは出ない。「${TEXTS[locale].back}」は出る`, async ({ page }, testInfo) => {
      await openProfile(page, locale, uniqueGoogleSub(testInfo));
      await expect(main(page).getByRole("heading", { level: 2, name: TEXTS[locale].planList, exact: true })).toBeVisible();
      await expect(planCards(page, locale)).toHaveCount(0);
      await expect(main(page).getByRole("link", { name: TEXTS[locale].back, exact: true })).toBeVisible();
    });
  }

  test("「見る」を押すと、旅程表の詳細へ移る", async ({ page }) => {
    await loginAs(page, "ja", LEGACY_GOOGLE_SUB, "合成ユーザー1");
    await page.goto(withLocaleParam("/profile", "ja"));
    await waitForHydration(page);
    await planCards(page, "ja").first().getByRole("link", { name: `${TEXTS.ja.show} ${planTitle("ja", 7)}`, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/plans/7" && url.searchParams.get("locale") === "ja");
  });

  test("画面のデータ（/profile.data）に、自分の旅程表の名前は入り、他人の旅程表の名前・googleSub・持ち主の番号は入らない", async ({ page, context }) => {
    await loginAs(page, "ja", LEGACY_GOOGLE_SUB, "合成ユーザー1");
    const data = await (await context.request.get("/profile.data?locale=ja")).text();
    for (const id of [7, 6, 1]) expect(data).toContain(planOf(id).name!);
    for (const id of OTHER_USERS_PLAN_IDS) expect(data).not.toContain(planOf(id).name!);
    expect(data).not.toContain(LEGACY_GOOGLE_SUB);
    expect(data).not.toContain("userId");
    expect(data).not.toContain("user_id");
  });
});
