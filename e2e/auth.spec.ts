// ログイン（specs/003-auth-mypage の spec.md の US1、quickstart.md の 4、contracts/test-login.md、FR-001〜FR-005・FR-028・FR-032、SC-001・SC-005、tasks.md T043）。
// テスト用ログイン（E2E のビルドだけ）で、本物と同じ共有の流れを通ってログインする。Google にも Firebase にも届かない。
// F9 から、ログインの入口はナビの「ログイン」（/login?locale&return_to=今の画面 へのふつうのリンク）で、Google のログインを始めるのは /login のボタンだけ
// （specs/009-design-refresh の FR-009・FR-020、contracts/screens.md の 1・2・7・8、research.md R-04・R-10、tasks.md T013・T013a・T027）。
// ログアウトはマイページのボタン（プロフィールの枠のすぐ後。Issue #69。ヘッダーには、ログイン・ログアウト・マイページが無い）。
// 旧ユーザーは合成データの synthetic-user-0001（読むだけ。名前を変えない）。新しい人は、テストごとに一意の googleSub を使う（並べて動くため）。
// ボタンを押す前に、画面が動き出した印（<html data-hydrated>）を待つ。
// ログアウト（US2、FR-008・FR-009、T051）は「ログアウト」、ログインの画面と旧 URL（US3、T056）は末尾の「/login の画面」ほか。マイページの E2E（T061）は、この後の Phase で足す。
import type { Browser, Locator, Page } from "@playwright/test";

import { expect, open, test, withLocaleParam, type Locale } from "./fixtures";
import { ACTION_NOTICE_TEXTS, actionNotice } from "./helpers/action-notice";
import {
  captureResponse,
  headerValues,
  LEGACY_GOOGLE_SUB,
  loginPageButton,
  mainNav,
  logoutViaProfile,
  NAV_TEXTS,
  navLoginLink,
  navMypageLink,
  reloadedBy,
  setE2eLogin,
  uniqueGoogleSub,
  waitForHydration,
  type LoginInstruction,
} from "./helpers/login";

interface Texts {
  /** /login の画面の Google のログインのボタン（header.login） */
  login: string;
  /** ナビの4つ目（未ログイン。nav.login） */
  navLogin: string;
  mypage: string;
  logout: string;
  siteName: string;
  success: string;
  loggedOut: string;
}

const TEXTS: Record<Locale, Texts> = {
  ja: {
    login: "Googleログイン",
    navLogin: NAV_TEXTS.ja.login,
    mypage: "マイページ",
    logout: "ログアウト",
    siteName: "西成泥酔旅行",
    success: "Googleアカウントでログインしました",
    loggedOut: "ログアウトしました",
  },
  en: {
    login: "Google Login",
    navLogin: NAV_TEXTS.en.login,
    mypage: "My Page",
    logout: "Logout",
    siteName: "Nishinari Izakaya Crawl",
    success: "Logged in with Google account",
    loggedOut: "Logged out",
  },
};

const LOCALES: Locale[] = ["ja", "en"];
const SESSION_COOKIE = "__Host-session";
const SESSION_COOKIE_LINE = /^__Host-session=([A-Za-z0-9_-]{43}); Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000$/;

/** 今の画面のパスとクエリ */
function placeOf(page: Page): string {
  const url = new URL(page.url());
  return url.pathname + url.search;
}

/** 今の画面が /login で、言語と戻り先（return_to。null は付いていないこと）が合うこと。クエリは分けて値で比べる（contracts/screens.md の 2） */
async function expectLoginPageFor(page: Page, locale: Locale, returnTo: string | null): Promise<void> {
  await expect(page).toHaveURL(
    (url) => url.pathname === "/login" && url.searchParams.get("locale") === locale && url.searchParams.get("return_to") === returnTo,
  );
}

/**
 * 指示を入れて画面を開き、動き出すのを待つ。ナビの「ログイン」を押して /login（戻り先は開いた画面）へ移り、動き出すのを待つ。
 * /login の画面の「Googleログイン」のボタン（login）と、ナビを押す前の画面のパスとクエリ（before）を返す
 */
async function openForLogin(page: Page, path: string, locale: Locale, instruction: LoginInstruction): Promise<{ login: Locator; before: string }> {
  await setE2eLogin(page, instruction);
  await open(page, path, { locale });
  await waitForHydration(page);
  const before = placeOf(page);
  await navLoginLink(page, locale).click();
  await expectLoginPageFor(page, locale, before);
  await waitForHydration(page);
  return { login: loginPageButton(page, locale), before };
}

/** ログイン中のナビと、ログインの知らせが出ていること。ヘッダーには、ログイン・ログアウト・マイページが無い */
async function expectLoggedIn(page: Page, locale: Locale): Promise<void> {
  const texts = TEXTS[locale];
  await expect(navMypageLink(page, locale)).toBeVisible();
  await expect(navLoginLink(page, locale)).toHaveCount(0);
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: texts.login })).toHaveCount(0);
  await expect(header.getByRole("button", { name: texts.logout })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: texts.success })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
}

test.describe("ナビの「ログイン」からのログイン（旧ユーザー）", () => {
  for (const locale of LOCALES) {
    for (const path of ["/", "/contact"]) {
      test(`${locale}: ${path} から /login を経て。押した画面に戻り、知らせが出て、ナビが「${TEXTS[locale].mypage}」になる`, async ({ page }) => {
        const { login, before } = await openForLogin(page, path, locale, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
        await login.click();
        await expectLoggedIn(page, locale);
        expect(placeOf(page)).toBe(before);
        expect(before).toBe(withLocaleParam(path, locale));
      });
    }
  }
});

test.describe("エラーページ（404）からのログイン（レビュー MEDIUM-1、tasks.md T087）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 404 の画面からナビの「ログイン」と /login でログインすると、その 404 の画面に戻り、ログイン中のナビと成功の知らせが出る`, async ({ page }) => {
      // エラーページでも、ナビが出て、Google から戻ったときの処理が動く
      const { login, before } = await openForLogin(page, "/no-such-page", locale, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
      expect(before).toBe(withLocaleParam("/no-such-page", locale));
      await login.click();
      await expectLoggedIn(page, locale);
      expect(placeOf(page)).toBe(before);
      // 戻った画面も 404 のエラーページ
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(locale === "ja" ? NOT_FOUND_TITLE : NOT_FOUND_TITLE_EN);
    });
  }
});

test.describe("新しい人", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 一意の googleSub と名前でログインできる`, async ({ page }, testInfo) => {
      const googleSub = uniqueGoogleSub(testInfo);
      const { login } = await openForLogin(page, "/contact", locale, { result: "success", googleSub, name: "合成の新しい人" });
      const captured = await captureResponse(page, "/__e2e/login");
      await login.click();
      const response = await captured();
      expect(response.status).toBe(200);
      expect(response.json).toEqual({ redirectTo: withLocaleParam("/contact", locale) });
      await expectLoggedIn(page, locale);
    });
  }

  // 401 はサーバーの失敗の文（specs/007-error-notices の research.md R-10）
  test("名前が無い新しい人は、401 でサーバーの失敗の知らせが出て、ログインしない", async ({ page }, testInfo) => {
    const { login } = await openForLogin(page, "/", "ja", { result: "success", googleSub: uniqueGoogleSub(testInfo) });
    const captured = await captureResponse(page, "/__e2e/login");
    await login.click();
    const response = await captured();
    expect(response.status).toBe(401);
    expect(response.json).toEqual({ error: "no_name" });
    expect(headerValues(response, "set-cookie")).toEqual([]);
    await expect(actionNotice(page).getByRole("alert").filter({ hasText: ACTION_NOTICE_TEXTS.ja.server })).toBeVisible();
    // ログインしない: /login の画面のまま、ボタンが見え、ナビは「ログイン」のまま
    await expectLoginPageFor(page, "ja", "/?locale=ja");
    await expect(login).toBeVisible();
    await expect(navLoginLink(page, "ja")).toBeVisible();
    await expect(navMypageLink(page, "ja")).toHaveCount(0);
  });
});

test.describe("取り消し・失敗", () => {
  test("取り消し（cancel）は何も出さず、もう一度押せる", async ({ page }) => {
    const { login } = await openForLogin(page, "/contact", "ja", { result: "cancel" });
    await reloadedBy(page, () => login.click());

    // 戻った画面: 知らせは出ず、ボタンは押せる状態。エラーページにもならない
    // 案内の場所（アプリ内ブラウザの案内。空の role=status）は、いつも置いてあるので数えない
    await expect(page.locator("[role=status]:not(:empty), [role=alert]")).toHaveCount(0);
    await expect(login).toBeVisible();
    await expect(login).not.toHaveAttribute("aria-disabled", "true");
    await expect(login).not.toHaveAttribute("aria-busy", "true");
    await expectLoginPageFor(page, "ja", "/contact?locale=ja");

    // もう一度押せる（また画面が読み直され、また何も出ない）
    await reloadedBy(page, () => login.click());
    await expect(page.locator("[role=status]:not(:empty), [role=alert]")).toHaveCount(0);
    await expect(login).not.toHaveAttribute("aria-disabled", "true");
  });

  for (const locale of LOCALES) {
    test(`${locale}: SDK の失敗（sdk_error）はサーバーの失敗の知らせ。エラーページにならない`, async ({ page }) => {
      const { login } = await openForLogin(page, "/contact", locale, { result: "sdk_error" });
      await login.click();
      await expect(actionNotice(page).getByRole("alert").filter({ hasText: ACTION_NOTICE_TEXTS[locale].server })).toBeVisible();
      await expect(login).toBeVisible();
      await expect(login).not.toHaveAttribute("aria-disabled", "true");
      await expectLoginPageFor(page, locale, withLocaleParam("/contact", locale));
    });
  }

  test("不正なトークン（bad_token。確かめの失敗）は 401 とサーバーの失敗の知らせ。エラーページにならない", async ({ page }) => {
    const { login } = await openForLogin(page, "/", "ja", { result: "bad_token" });
    const captured = await captureResponse(page, "/auth/session");
    await login.click();
    const response = await captured();
    expect(response.status).toBe(401);
    expect(response.json).toEqual({ error: "malformed" });
    expect(headerValues(response, "set-cookie")).toEqual([]);
    await expect(actionNotice(page).getByRole("alert").filter({ hasText: ACTION_NOTICE_TEXTS.ja.server })).toBeVisible();
    await expect(login).toBeVisible();
    await expectLoginPageFor(page, "ja", "/?locale=ja");
  });

  // ログインの失敗の知らせはブラウザ側の知らせで、F7 から画面の下の帯に出る（specs/007-error-notices の tasks.md T016）
  test("失敗の知らせは、サイトの中の別の画面へ移ると消える（R-16）", async ({ page }) => {
    const { login } = await openForLogin(page, "/contact", "ja", { result: "sdk_error" });
    await login.click();
    const failure = actionNotice(page).getByRole("alert").filter({ hasText: ACTION_NOTICE_TEXTS.ja.server });
    await expect(failure).toBeVisible();

    await page.getByRole("banner").getByRole("link", { name: TEXTS.ja.siteName }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(failure).toHaveCount(0);
  });
});

// ログインの失敗の種類（specs/007-error-notices の spec.md の US3、research.md R-10、tasks.md T045）。
// 通信の失敗とサーバーの失敗を分けて帯に出す。取り消しは何も出さない（上の「取り消し・失敗」）。どれもログインのボタンをまた押せる。
// /auth/session（テスト用ログインでは /__e2e/login）への POST の失敗は、要求を止める（届かない）・500 を返す、で起こす。
// Google への移動の代わりに画面を読み直すので、setOffline は使わない（読み直しも止まるため）。
test.describe("ログインの失敗の種類（F7 US3）", () => {
  /** /__e2e/login への POST を、届かない（abort）か 500 にする。戻り値は、元に戻す関数 */
  async function breakTestLogin(page: Page, how: "abort" | "500"): Promise<() => Promise<void>> {
    const matcher = (url: URL) => url.pathname === "/__e2e/login";
    const handler = (route: Parameters<Parameters<Page["route"]>[1]>[0]) => {
      if (route.request().method() !== "POST") return route.fallback();
      if (how === "abort") return route.abort("internetdisconnected");
      return route.fulfill({ status: 500, contentType: "text/plain", body: "" });
    };
    await page.route(matcher, handler);
    return () => page.unroute(matcher, handler);
  }

  /** 帯に、その文の知らせ（role=alert）が1つだけ出て、ログインのリンクは無く、ナビはログインしていない状態で、ボタンをまた押せること */
  async function expectFailureNotice(page: Page, locale: Locale, text: string, login: Locator): Promise<void> {
    const notice = actionNotice(page);
    // 役割の要素には、読み上げだけの種類の名前（D-020）も入るので、文を含むことを見る
    await expect(notice.getByRole("alert")).toContainText(text);
    await expect(notice).toHaveCount(1);
    await expect(notice.getByRole("link")).toHaveCount(0);
    await expect(navMypageLink(page, locale)).toHaveCount(0);
    await expect(navLoginLink(page, locale)).toBeVisible();
    await expect(login).toBeVisible();
    await expect(login).not.toHaveAttribute("aria-disabled", "true");
    await expect(login).not.toHaveAttribute("aria-busy", "true");
  }

  for (const locale of LOCALES) {
    test(`${locale}: Google から戻った結果が通信の失敗（network_error）なら、通信の失敗の知らせ。もう一度押すと、また試せる`, async ({ page }) => {
      const { login } = await openForLogin(page, "/contact", locale, { result: "network_error" });
      await reloadedBy(page, () => login.click());
      await expectFailureNotice(page, locale, ACTION_NOTICE_TEXTS[locale].network, login);
      await expectLoginPageFor(page, locale, withLocaleParam("/contact", locale));

      // もう一度押せる（また読み直され、また同じ知らせが出る。前の知らせは移動で消え、1つだけ）
      await reloadedBy(page, () => login.click());
      await expectFailureNotice(page, locale, ACTION_NOTICE_TEXTS[locale].network, login);
    });

    test(`${locale}: 結果の POST が届かないときは、通信の失敗の知らせ。ログインしない`, async ({ page }, testInfo) => {
      const { login } = await openForLogin(page, "/contact", locale, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成の新しい人" });
      await breakTestLogin(page, "abort");
      await reloadedBy(page, () => login.click());
      await expectFailureNotice(page, locale, ACTION_NOTICE_TEXTS[locale].network, login);
      await expectLoginPageFor(page, locale, withLocaleParam("/contact", locale));
    });

    test(`${locale}: 結果の POST が 500 のときは、サーバーの失敗の知らせ。ログインしない`, async ({ page }, testInfo) => {
      const { login } = await openForLogin(page, "/contact", locale, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成の新しい人" });
      await breakTestLogin(page, "500");
      await reloadedBy(page, () => login.click());
      await expectFailureNotice(page, locale, ACTION_NOTICE_TEXTS[locale].server, login);
      await expectLoginPageFor(page, locale, withLocaleParam("/contact", locale));
    });

    test(`${locale}: 確かめの失敗（bad_token の 401）は、サーバーの失敗の知らせ`, async ({ page }) => {
      const { login } = await openForLogin(page, "/contact", locale, { result: "bad_token" });
      await reloadedBy(page, () => login.click());
      await expectFailureNotice(page, locale, ACTION_NOTICE_TEXTS[locale].server, login);
    });
  }

  test("通信の失敗の後に、通信が戻ってから押し直すと、ログインできる", async ({ page }) => {
    const { login } = await openForLogin(page, "/contact", "ja", { result: "success", googleSub: LEGACY_GOOGLE_SUB });
    const restore = await breakTestLogin(page, "abort");
    await reloadedBy(page, () => login.click());
    await expectFailureNotice(page, "ja", ACTION_NOTICE_TEXTS.ja.network, login);

    await restore();
    await login.click();
    await expectLoggedIn(page, "ja");
    // ログインの後は、ナビを押す前の画面（戻り先）に戻る
    expect(placeOf(page)).toBe("/contact?locale=ja");
    await expect(actionNotice(page)).toHaveCount(0);
  });
});

test.describe("セッションの Cookie", () => {
  test("__Host-session の属性（Path=/・HttpOnly・Secure・SameSite=Lax・Max-Age=2592000）", async ({ page, context }) => {
    const { login } = await openForLogin(page, "/", "ja", { result: "success", googleSub: LEGACY_GOOGLE_SUB });
    const captured = await captureResponse(page, "/__e2e/login");
    await login.click();
    const response = await captured();

    const setCookies = headerValues(response, "set-cookie");
    const sessionLines = setCookies.filter((v) => v.startsWith(`${SESSION_COOKIE}=`));
    expect(sessionLines).toHaveLength(1);
    expect(sessionLines[0]).toMatch(SESSION_COOKIE_LINE);

    // ブラウザに保存された Cookie も同じ属性
    await expectLoggedIn(page, "ja");
    const stored = (await context.cookies()).find((c) => c.name === SESSION_COOKIE);
    expect(stored).toBeDefined();
    expect(stored).toMatchObject({ path: "/", httpOnly: true, secure: true, sameSite: "Lax" });
    const lifetime = stored!.expires - Date.now() / 1000;
    expect(lifetime).toBeGreaterThan(2_592_000 - 120);
    expect(lifetime).toBeLessThanOrEqual(2_592_000 + 5);
  });
});

test.describe("画面に出ない（SC-005）", () => {
  for (const [label, pickSub] of [
    ["旧ユーザー", () => LEGACY_GOOGLE_SUB],
    ["新しい人", (sub: string) => sub],
  ] as const) {
    test(`${label}: ログイン中の画面の HTML と画面のデータに、googleSub と __Host-session の値が入っていない`, async ({ page, context }, testInfo) => {
      const googleSub = pickSub(uniqueGoogleSub(testInfo));
      const { login } = await openForLogin(page, "/", "ja", { result: "success", googleSub, name: "合成の新しい人" });
      await login.click();
      await expectLoggedIn(page, "ja");

      const session = (await context.cookies()).find((c) => c.name === SESSION_COOKIE)!.value;
      expect(session).toMatch(/^[A-Za-z0-9_-]{43}$/);

      // 画面の HTML（今の DOM と、サーバーが返す HTML）と、トップの画面のデータ（React Router の単一取得の URL）
      const dom = await page.content();
      const html = await (await context.request.get("/?locale=ja")).text();
      const dataResponse = await context.request.get("/_.data?locale=ja");
      expect(dataResponse.status()).toBe(200);
      const data = await dataResponse.text();
      // データには、ログイン中であることが入っている（取れていることの確かめ）
      expect(data).toContain("isLoggedIn");
      expect(html).toContain(TEXTS.ja.mypage);

      for (const [what, text] of [["DOM", dom], ["HTML", html], ["データ", data]] as const) {
        expect(text, `${what} に googleSub`).not.toContain(googleSub);
        expect(text, `${what} に __Host-session の値`).not.toContain(session);
      }
      expect(await page.evaluate(() => document.cookie)).not.toContain(SESSION_COOKIE);
    });
  }
});

test.describe("ログインの前のセッションの置き換え", () => {
  test("もう一度ログインすると、Set-Cookie の __Host-session は1つだけで、前のセッションでは画面がログインの状態にならない", async ({ page, context, browser, baseURL }, testInfo) => {
    const origin = new URL(baseURL!).origin;
    const subA = uniqueGoogleSub(testInfo);
    const subB = uniqueGoogleSub(testInfo);
    expect(subB).not.toBe(subA);

    // 1回目: ブラウザから。目印の値は、成功の応答のヘッダーから得る
    const { login } = await openForLogin(page, "/", "ja", { result: "success", googleSub: subA, name: "合成の人A" });
    const firstPromise = await captureResponse(page, "/__e2e/login");
    await login.click();
    const first = await firstPromise();
    const marker = headerValues(first, "x-e2e-marker")[0];
    expect(marker).toMatch(/^e2e-test-login-marker-[0-9a-f]{16}$/);
    await expectLoggedIn(page, "ja");
    const cookieA = (await context.cookies()).find((c) => c.name === SESSION_COOKIE)!.value;

    // 2回目: 同じ context（前の Cookie を送る）から、別の googleSub で
    const second = await context.request.post("/__e2e/login?locale=ja", {
      headers: { Origin: origin },
      data: { googleSub: subB, name: "合成の人B", marker: marker! },
    });
    expect(second.status()).toBe(200);
    const sessionLines = (await second.headersArray())
      .filter((h) => h.name.toLowerCase() === "set-cookie" && h.value.startsWith(`${SESSION_COOKIE}=`))
      .map((h) => h.value);
    expect(sessionLines).toHaveLength(1);
    const cookieB = SESSION_COOKIE_LINE.exec(sessionLines[0]!)![1]!;
    expect(cookieB).not.toBe(cookieA);

    // 新しいセッションの Cookie では、ログインの状態。前のセッションの Cookie では、ログインの状態にならない
    const asB = await openIn(browser, origin, cookieB);
    await asB.page.goto("/?locale=ja");
    await expect(navMypageLink(asB.page, "ja")).toBeVisible();
    await asB.context.close();

    const asA = await openIn(browser, origin, cookieA);
    await asA.page.goto("/?locale=ja");
    await expect(navLoginLink(asA.page, "ja")).toBeVisible();
    await expect(navMypageLink(asA.page, "ja")).toHaveCount(0);
    await asA.context.close();
  });
});

/** 別の context を作り、セッションの Cookie を入れて、ページを開く（外部への通信は止める） */
async function openIn(browser: Browser, origin: string, session: string) {
  const context = await browser.newContext({ baseURL: origin });
  await context.route(
    (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
    (route) => route.abort("blockedbyclient"),
  );
  await context.addCookies([{ name: SESSION_COOKIE, value: session, domain: new URL(origin).hostname, path: "/", httpOnly: true, secure: true, sameSite: "Lax" }]);
  return { context, page: await context.newPage() };
}

test.describe("テスト用ログインの口そのもの（E2E のビルド）", () => {
  test("GET は 404 のエラーページ", async ({ request }) => {
    const response = await request.get("/__e2e/login");
    expect(response.status()).toBe(404);
  });

  test("POST 以外（PUT）は 404", async ({ request, baseURL }) => {
    const response = await request.put("/__e2e/login", {
      headers: { Origin: new URL(baseURL!).origin },
      data: { googleSub: LEGACY_GOOGLE_SUB, marker: "x" },
    });
    expect(response.status()).toBe(404);
  });

  test("目印の値が違えば 400 で、Cookie を出さない", async ({ request, baseURL }) => {
    const response = await request.post("/__e2e/login", {
      headers: { Origin: new URL(baseURL!).origin },
      data: { googleSub: LEGACY_GOOGLE_SUB, marker: "e2e-test-login-marker-0000000000000000" },
    });
    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: "bad_request" });
    expect(response.headers()["set-cookie"]).toBeUndefined();
  });

  test("Origin が無い POST は、入口の CSRF の確かめで 403", async ({ request }) => {
    const response = await request.post("/__e2e/login", { data: { googleSub: LEGACY_GOOGLE_SUB, marker: "x" } });
    expect(response.status()).toBe(403);
  });
});

// ---- ログアウト（T051。contracts/http.md「ログアウト」、research.md R-14） ----

/** ナビの「ログイン」と /login でログインして、ログイン中のナビになるまで待つ。そのときのセッションの Cookie の値を返す */
async function loginAs(page: Page, context: { cookies(): Promise<{ name: string; value: string }[]> }, path: string, locale: Locale, googleSub: string): Promise<string> {
  const { login } = await openForLogin(page, path, locale, { result: "success", googleSub, name: "合成の名前" });
  await login.click();
  await expectLoggedIn(page, locale);
  const session = (await context.cookies()).find((c) => c.name === SESSION_COOKIE);
  expect(session).toBeDefined();
  return session!.value;
}

// F9 から、ログアウトはマイページの最後のボタン（contracts/screens.md の 8。/logout への POST・CSRF の確かめ・ログアウトの後の画面は今のまま）
test.describe("ログアウト", () => {
  for (const locale of LOCALES) {
    test(`${locale}: マイページの「${TEXTS[locale].logout}」でトップに移り、「${TEXTS[locale].loggedOut}」が出て、ナビが「${TEXTS[locale].navLogin}」に戻る。Cookie が消える`, async ({ page, context }) => {
      await loginAs(page, context, "/contact", locale, LEGACY_GOOGLE_SUB);
      await logoutViaProfile(page);

      await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("locale") === locale);
      await expect(page.getByRole("status").filter({ hasText: TEXTS[locale].loggedOut })).toBeVisible();
      await expect(navLoginLink(page, locale)).toBeVisible();
      await expect(navMypageLink(page, locale)).toHaveCount(0);
      await expect(page.getByRole("button", { name: TEXTS[locale].logout })).toHaveCount(0);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      expect((await context.cookies()).find((c) => c.name === SESSION_COOKIE)).toBeUndefined();
    });
  }

  test("ログアウトした後の Cookie（前のセッション）を新しい context に入れて開いても、ナビが「ログイン」のまま", async ({ page, context, browser, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    const previous = await loginAs(page, context, "/", "ja", LEGACY_GOOGLE_SUB);
    await logoutViaProfile(page);
    await expect(page.getByRole("status").filter({ hasText: TEXTS.ja.loggedOut })).toBeVisible();

    const replay = await openIn(browser, origin, previous);
    await replay.page.goto("/?locale=ja");
    await expect(navLoginLink(replay.page, "ja")).toBeVisible();
    await expect(navMypageLink(replay.page, "ja")).toHaveCount(0);
    await replay.context.close();
  });

  test("ほかの端末のセッションは、ログアウトしても続く", async ({ page, context, browser, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    await loginAs(page, context, "/", "ja", LEGACY_GOOGLE_SUB);

    // 同じユーザーの2つ目の端末（別の context）でもログインする
    const other = await browser.newContext({ baseURL: origin });
    await other.route(
      (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
      (route) => route.abort("blockedbyclient"),
    );
    const otherPage = await other.newPage();
    await loginAs(otherPage, other, "/", "ja", LEGACY_GOOGLE_SUB);

    await logoutViaProfile(page);
    await expect(page.getByRole("status").filter({ hasText: TEXTS.ja.loggedOut })).toBeVisible();

    await otherPage.goto("/?locale=ja");
    await expect(navMypageLink(otherPage, "ja")).toBeVisible();
    await other.close();
  });

  // F9 から、ログアウトはマイページで押すので、「戻る」で戻る先はマイページ。要ログインの画面なので、ログイン中の中身を出さずに /login へ誘導される
  test("ログアウトの後に「戻る」で戻っても、ログイン中の画面は出ない（ナビが「ログイン」のまま）", async ({ page, context }) => {
    await loginAs(page, context, "/contact", "ja", LEGACY_GOOGLE_SUB);
    await logoutViaProfile(page);
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(navLoginLink(page, "ja")).toBeVisible();

    await page.goBack();
    await expectLoginPageFor(page, "ja", "/profile?locale=ja");
    await expect(navLoginLink(page, "ja")).toBeVisible();
    await expect(navMypageLink(page, "ja")).toHaveCount(0);
    await expect(page.getByRole("button", { name: TEXTS.ja.logout })).toHaveCount(0);
  });

  test("未ログインで POST /logout を送っても、303 でトップへ移り、Cookie の消去とフラッシュが付く", async ({ request, baseURL }) => {
    const response = await request.post("/logout?locale=en", { headers: { Origin: new URL(baseURL!).origin }, maxRedirects: 0 });
    expect(response.status()).toBe(303);
    expect(response.headers()["location"]).toBe("/?locale=en");
    const setCookies = (await response.headersArray()).filter((h) => h.name.toLowerCase() === "set-cookie").map((h) => h.value);
    expect(setCookies).toHaveLength(2);
    expect(setCookies[0]).toMatch(/^__Host-session=; .*Max-Age=0$/);
    expect(setCookies[1]).toMatch(/^flash=success:user_sessions_logout_success;/);
  });

  test("GET /logout は 404 のエラーページ", async ({ request }) => {
    const response = await request.get("/logout");
    expect(response.status()).toBe(404);
  });
});

// ---- ログインの画面と旧 URL（US3。T056。contracts/http.md「経路の一覧」、contracts/screens.md「ログインの画面」、research.md R-11・R-12） ----

const LOGIN_PAGE: Record<Locale, { heading: string; description: string; consent: string; noscript: string }> = {
  ja: {
    heading: "ログイン",
    description: "Googleアカウントでログインします。旧サイトでGoogleログインを使っていた方は、そのまま引き継げます。",
    consent: "ログインすると、下の利用規約とプライバシーポリシーに同意したものとします。",
    noscript: "ログインにはJavaScriptが必要です。JavaScriptを有効にして、ページを読み込み直してください。",
  },
  en: {
    heading: "Log in",
    description: "Log in with your Google account. If you logged in with Google on the previous site, your account carries over.",
    consent: "By logging in, you agree to the Terms of Use and Privacy Policy below.",
    noscript: "JavaScript is required to log in. Please enable JavaScript and reload the page.",
  },
};

const NOT_FOUND_TITLE = "ページが見つかりません";
const NOT_FOUND_TITLE_EN = "Page not found";

/** /login の画面の中の「Googleログイン」のボタン */
function pageButton(page: Page, locale: Locale) {
  return loginPageButton(page, locale);
}

function loginUrl(locale: Locale, returnTo: string): string {
  return `/login?locale=${locale}&return_to=${encodeURIComponent(returnTo)}`;
}

test.describe("旧 URL /oauth/google", () => {
  test("/oauth/google?locale=en は 302 で /login?locale=en（ほかのクエリは捨てる）", async ({ request }) => {
    const response = await request.get("/oauth/google?locale=en&foo=1", { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    expect(response.headers()["location"]).toBe("/login?locale=en");
  });

  test("言語が無ければ ja", async ({ request }) => {
    const response = await request.get("/oauth/google", { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    expect(response.headers()["location"]).toBe("/login?locale=ja");
  });

  test("ブラウザで開くと、英語のログインの画面になる", async ({ page }) => {
    await page.goto("/oauth/google?locale=en");
    await expect(page).toHaveURL((url) => url.pathname === "/login" && url.search === "?locale=en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(LOGIN_PAGE.en.heading);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });
});

test.describe("/login の画面", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 見出し・説明・同意の一文・ボタンが出る`, async ({ page }) => {
      await open(page, "/login", { locale });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(LOGIN_PAGE[locale].heading);
      await expect(page.getByRole("main").getByText(LOGIN_PAGE[locale].description)).toBeVisible();
      // 説明の下の同意の一文（Issue #23。A-007）
      await expect(page.getByRole("main").getByText(LOGIN_PAGE[locale].consent)).toBeVisible();
      await waitForHydration(page);
      await expect(pageButton(page, locale)).toBeEnabled();
      // Google のロゴは飾り（alt が空）で、ボタンの名前は「Googleログイン」だけ（D-028。F9 からロゴが出るのは /login のボタンだけ）
      await expect(pageButton(page, locale).locator("img")).toHaveAttribute("alt", "");
    });

    test(`${locale}: ボタンを押すと、return_to の画面に戻り、ナビが「${TEXTS[locale].mypage}」になる（旧ユーザー）`, async ({ page }) => {
      await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
      const returnTo = withLocaleParam("/contact", locale);
      await page.goto(loginUrl(locale, returnTo));
      await waitForHydration(page);
      await pageButton(page, locale).click();
      await expectLoggedIn(page, locale);
      expect(placeOf(page)).toBe(returnTo);
    });
  }

  // /login にいるときのナビの「ログイン」は、今の return_to をそのまま引き継ぐ（data-model.md の 2。LOW-3 の確かめをナビで残す）
  for (const locale of LOCALES) {
    test(`${locale}: /login でナビの「${TEXTS[locale].navLogin}」を押しても return_to が残り、ボタンでログインすると return_to の画面に戻る（LOW-3）`, async ({ page }) => {
      await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
      const returnTo = withLocaleParam("/profile", locale);
      await page.goto(loginUrl(locale, returnTo));
      await waitForHydration(page);
      await navLoginLink(page, locale).click();
      await expectLoginPageFor(page, locale, returnTo);
      await waitForHydration(page);
      await pageButton(page, locale).click();
      await expectLoggedIn(page, locale);
      expect(placeOf(page)).toBe(returnTo);
    });
  }

  // Google から戻って結果を待つ間に、ナビで別の画面へ移ったとき（2026-12-24 Nao の選択）。時間差で return_to へ飛ばず、移った画面のままログインする
  for (const locale of LOCALES) {
    test(`${locale}: 結果を待つ間にナビの「${NAV_TEXTS[locale].home}」へ移ると、return_to へ飛ばず、その画面でナビが「${TEXTS[locale].mypage}」になり知らせが出る`, async ({ page }) => {
      await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB, delayMs: 3000 });
      const returnTo = withLocaleParam("/contact", locale);
      await page.goto(loginUrl(locale, returnTo));
      await waitForHydration(page);
      // 差し替えの部品の「始める」は画面を読み直す。読み直した /login で、結果を 3 秒待つ
      await reloadedBy(page, () => pageButton(page, locale).click());
      await mainNav(page, locale).getByRole("link", { name: NAV_TEXTS[locale].home, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("locale") === locale);
      await expectLoggedIn(page, locale);
      expect(placeOf(page)).toBe(withLocaleParam("/", locale));
      // 少し待っても、時間差で return_to へ移らない
      await page.waitForTimeout(1000);
      expect(placeOf(page)).toBe(withLocaleParam("/", locale));
    });
  }

  test("return_to が無い /login では、ナビの「ログイン」にも return_to が付かず、ボタンでログインすると、その言語のトップに戻る", async ({ page }) => {
    await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
    await page.goto("/login?locale=en");
    await waitForHydration(page);
    await navLoginLink(page, "en").click();
    await expectLoginPageFor(page, "en", null);
    await waitForHydration(page);
    await pageButton(page, "en").click();
    await expectLoggedIn(page, "en");
    expect(placeOf(page)).toBe("/?locale=en");
  });

  test("ナビの「ログイン」のリンク先は、JavaScript が無くても /login で return_to を残す", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL: baseURL!, javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      const returnTo = withLocaleParam("/profile", "ja");
      await page.goto(loginUrl("ja", returnTo));
      const href = await navLoginLink(page, "ja").getAttribute("href");
      const url = new URL(href!, "http://e2e.invalid");
      expect(url.pathname).toBe("/login");
      expect(url.searchParams.get("locale")).toBe("ja");
      expect(url.searchParams.get("return_to")).toBe(returnTo);
    } finally {
      await context.close();
    }
  });

  test("return_to が外のサイトなら、トップに戻る", async ({ page }) => {
    await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
    await page.goto(loginUrl("ja", "https://evil.example/"));
    await waitForHydration(page);
    await pageButton(page, "ja").click();
    await expectLoggedIn(page, "ja");
    expect(placeOf(page)).toBe("/?locale=ja");
  });

  test("失敗（sdk_error）は失敗の知らせが出て、画面は /login のまま。もう一度押せる", async ({ page }) => {
    await setE2eLogin(page, { result: "sdk_error" });
    await page.goto(loginUrl("ja", "/contact?locale=ja"));
    await waitForHydration(page);
    const button = pageButton(page, "ja");
    await button.click();
    await expect(actionNotice(page).getByRole("alert").filter({ hasText: ACTION_NOTICE_TEXTS.ja.server })).toBeVisible();
    await expect(button).not.toHaveAttribute("aria-disabled", "true");
    await expect(button).toBeEnabled();
    expect(new URL(page.url()).pathname).toBe("/login");
  });

  for (const locale of LOCALES) {
    test(`${locale}: ログイン済みで開くと、画面を出さずに return_to へ移る`, async ({ page, context }) => {
      await loginAs(page, context, "/", locale, LEGACY_GOOGLE_SUB);
      const returnTo = withLocaleParam("/contact", locale);
      await page.goto(loginUrl(locale, returnTo));
      await expect(page).toHaveURL((url) => url.pathname + url.search === returnTo);
      await expect(navMypageLink(page, locale)).toBeVisible();
    });
  }

  test("ログイン済みで return_to が無ければ、その言語のトップへ移る", async ({ page, context }) => {
    await loginAs(page, context, "/contact", "en", LEGACY_GOOGLE_SUB);
    await page.goto("/login?locale=en");
    await expect(page).toHaveURL((url) => url.pathname + url.search === "/?locale=en");
  });

  test("JavaScript が無いと、ボタンは disabled で、<noscript> の案内が見える", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL: baseURL!, javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto("/login?locale=ja");
      await expect(page.getByRole("main").getByRole("button", { name: TEXTS.ja.login })).toBeDisabled();
      // getByText は <noscript> の中を読まないので、要素で指す
      await expect(page.locator("noscript p")).toBeVisible();
      await expect(page.locator("noscript p")).toHaveText(LOGIN_PAGE.ja.noscript);
      await expect(page.locator("html[data-hydrated]")).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

// アプリ内ブラウザ（US5、FR-006、R-13、tasks.md T067）。利用者エージェントは X の合成の文字列。
// 案内の文言は 2026-12-07 に Nao が承認した（tasks.md T070。URL をコピーするボタンは付けない）。文言を変えたら、ここの IN_APP_BROWSER を合わせる
const X_USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/10.0";

const IN_APP_BROWSER: Record<Locale, string> = {
  ja: "このアプリの中のブラウザでは、Googleでログインできません。SafariやChromeなどの外部のブラウザで開き直してください。",
  en: "You can't log in with Google in this app's built-in browser. Please open this page in an external browser such as Safari or Chrome.",
};

test.describe("アプリ内ブラウザ", () => {
  test.use({ userAgent: X_USER_AGENT });

  async function expectNoPending(page: Page): Promise<void> {
    expect(await page.evaluate(() => window.sessionStorage.getItem("login.pending"))).toBeNull();
  }

  for (const locale of LOCALES) {
    test(`${locale}: /login の「${TEXTS[locale].login}」を押すと、ボタンの下の role=status の中に案内が出て、ログインは始まらない`, async ({ page }) => {
      await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
      await page.goto(loginUrl(locale, withLocaleParam("/contact", locale)));
      await waitForHydration(page);
      const main = page.getByRole("main");
      const region = main.locator("[role=status]");
      await expect(region).toHaveCount(1);
      await expect(region).toBeEmpty();
      const before = page.url();

      await pageButton(page, locale).click();
      await expect(region).toHaveText(IN_APP_BROWSER[locale]);
      expect(page.url()).toBe(before);
      await expectNoPending(page);
      await expect(pageButton(page, locale)).toBeEnabled();
      await expect(pageButton(page, locale)).not.toHaveAttribute("aria-busy", "true");
    });
  }

  // ナビの「ログイン」はふつうのリンクで、その場でログインを始めない（ヘッダーの案内〈placement: header〉は入口ごと無くなった。C-030、tasks.md T013a）
  test("ナビの「ログイン」を押すと、案内を出さずに /login へ移る", async ({ page }) => {
    await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
    await open(page, "/contact", { locale: "ja" });
    await waitForHydration(page);
    await navLoginLink(page, "ja").click();
    await expectLoginPageFor(page, "ja", "/contact?locale=ja");
    await expect(page.getByText(IN_APP_BROWSER.ja)).toHaveCount(0);
    await expectNoPending(page);
  });

  test("/login で案内を出した後、別の画面へ移ると、案内が消える", async ({ page }) => {
    await page.goto(loginUrl("ja", "/contact?locale=ja"));
    await waitForHydration(page);
    await pageButton(page, "ja").click();
    await expect(page.getByRole("main").locator("[role=status]")).toHaveText(IN_APP_BROWSER.ja);

    await page.getByRole("banner").getByRole("link", { name: TEXTS.ja.siteName }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(page.getByText(IN_APP_BROWSER.ja)).toHaveCount(0);
  });
});

test.describe("作らない旧 URL と、GET だけの経路（FR-027・FR-034）", () => {
  for (const path of ["/oauth/callback", "/oauth/twitter", "/users/new", "/users", "/sessions"]) {
    test(`GET ${path} は 404 のエラーページ`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(NOT_FOUND_TITLE);
    });
  }

  for (const path of ["/login", "/login?locale=en", "/oauth/google", "/users", "/sessions", "/oauth/callback"]) {
    test(`POST ${path} は 404 のエラーページ`, async ({ request, baseURL }) => {
      const response = await request.post(path, { form: { a: "1" }, headers: { Origin: new URL(baseURL!).origin }, maxRedirects: 0 });
      expect(response.status()).toBe(404);
      expect(await response.text()).toContain(path.includes("locale=en") ? NOT_FOUND_TITLE_EN : NOT_FOUND_TITLE);
    });
  }
});

// ヘッダーの下の知らせを消す（2026-12-25 Nao「時間でも消したい」「5秒で進めて」。差分台帳 C-055。app/components/flash-area.tsx）。
// × で消す・5 秒で消す（指を置いている間は止める）・ほかの画面へ移ると消え、戻っても出ない。ログインの成功の知らせで確かめる
test.describe("ヘッダーの下の知らせを消す", () => {
  /** ログインして /contact に戻り、成功の知らせが出たところまで進める。知らせの枠と閉じるボタンを返す */
  async function loginAndFlash(page: Page): Promise<{ flash: Locator; close: Locator }> {
    const { login } = await openForLogin(page, "/contact", "ja", { result: "success", googleSub: LEGACY_GOOGLE_SUB });
    await login.click();
    await expectLoggedIn(page, "ja");
    await waitForHydration(page);
    const flash = page.getByTestId("header-flash");
    await expect(flash.getByRole("status")).toHaveText(new RegExp(TEXTS.ja.success));
    return { flash, close: flash.getByRole("button", { name: "閉じる", exact: true }) };
  }

  test("× で消え、キーボードで押したときはフォーカスが本文の見出しへ移る", async ({ page }) => {
    const { flash, close } = await loginAndFlash(page);
    await close.focus();
    await page.keyboard.press("Enter");
    await expect(flash).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeFocused();
  });

  test("何もしなければ 5 秒ほどで消える", async ({ page }) => {
    const { flash } = await loginAndFlash(page);
    await expect(flash).toHaveCount(0, { timeout: 10_000 });
  });

  test("指を置いている間は消えず、離すと残りの時間で消える", async ({ page }) => {
    const { flash } = await loginAndFlash(page);
    await flash.getByRole("status").hover();
    await page.waitForTimeout(6500);
    await expect(flash).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(flash).toHaveCount(0, { timeout: 8000 });
  });

  test("ほかの画面へ移ると消え、戻っても出ない", async ({ page }) => {
    const { flash } = await loginAndFlash(page);
    // 指を置いて数えるのを止めておき、時間切れでなく移動で消えることを確かめる
    await flash.getByRole("status").hover();
    await page.getByRole("banner").getByRole("link", { name: TEXTS.ja.siteName }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(flash).toHaveCount(0, { timeout: 2000 });
    // 5 秒が切れる前に戻る（数えている残りの間に出直さないことを確かめる。待つと時間切れで消えて、確かめにならない）
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/contact");
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForTimeout(300);
    expect(await flash.count()).toBe(0);
  });
});
