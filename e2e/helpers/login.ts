// E2E のログインの部品（specs/003-auth-mypage の contracts/test-login.md、quickstart.md の 4、tasks.md T043）。
// - setE2eLogin: ブラウザ側の差し替え（app/lib/auth/firebase-client.e2e.ts）に、localStorage の e2e.login で指示を渡す（page.addInitScript。移動のたびに入る）
// - uniqueGoogleSub: テストごとに一意の Google アカウントの ID（合成の値）。E2E は並べて動き（fullyParallel）、同じ D1 を使うため。
//   合成データの旧ユーザー（synthetic-user-0001 など）は読むだけにし、名前を変えるテストと新しい人のテストは、これを使う
// - waitForHydration: 画面が動き出した印（<html data-hydrated>）を待つ。ボタンやリンクを押す前に、いつも待つ（contracts/screens.md）
// - mainNav・loginViaNav・logoutViaProfile: F9 のナビ（名前 nav.label の navigation）から、ログイン・ログアウトする共通の手順
//   （specs/009-design-refresh の research.md R-10、tasks.md T013a、contracts/screens.md の 1・2・8）。ヘッダーにはログイン・ログアウト・マイページが無くなる
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

/** 合成データの旧ユーザー（読むだけ。名前を変えない） */
export const LEGACY_GOOGLE_SUB = "synthetic-user-0001";

/** 差し替えの部品への指示（contracts/test-login.md の指示のテーブル） */
export type LoginInstruction =
  | { result: "success"; googleSub: string; name?: string; delayMs?: number }
  | { result: "cancel" }
  | { result: "sdk_error" }
  | { result: "network_error" }
  | { result: "bad_token" };

/** 以降の移動で、localStorage の e2e.login に指示が入るようにする */
export async function setE2eLogin(page: Page, instruction: LoginInstruction): Promise<void> {
  await page.addInitScript((value) => {
    window.localStorage.setItem("e2e.login", value);
  }, JSON.stringify(instruction));
}

/** テストの名前と時刻から作る、一意の Google アカウントの ID。^[0-9a-z-]{1,64}$ に合う */
export function uniqueGoogleSub(testInfo: TestInfo): string {
  const title = testInfo.title
    .toLowerCase()
    .replace(/[^0-9a-z]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const random = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36);
  return `e2e-${title === "" ? "test" : title}-${time}-${random}-${testInfo.workerIndex}-${testInfo.retry}`.slice(0, 64).replace(/-+$/, "");
}

/** 画面が動き出す（<html data-hydrated>）のを待つ */
export async function waitForHydration(page: Page): Promise<void> {
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}

/**
 * action（ボタンを押すなど）で画面が読み直されるのを待ち、読み直された画面が動き出すのを待つ。
 * 差し替えの部品の「始める」は、Google へ移る代わりに画面を読み直す
 */
export async function reloadedBy(page: Page, action: () => Promise<void>): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __e2eBeforeReload?: boolean }).__e2eBeforeReload = true;
  });
  await action();
  await page.waitForFunction(() => !(window as unknown as { __e2eBeforeReload?: boolean }).__e2eBeforeReload);
  await waitForHydration(page);
}

/** 動き出すのを待ってから、押す */
export async function clickAfterHydration(page: Page, locator: Locator): Promise<void> {
  await waitForHydration(page);
  await locator.click();
}

/** 応答の控え */
export interface CapturedResponse {
  status: number;
  /** ヘッダー（同じ名前が複数あるものも、1つずつ） */
  headers: { name: string; value: string }[];
  /** 本文の JSON。JSON でなければ null */
  json: unknown;
}

/**
 * パスが合う最初の POST の応答を、状態コード・ヘッダー・本文の JSON まで控える。呼んでから、その応答を起こす操作をする。
 * ブラウザの中の fetch の応答は、画面が移ると本文を読めなくなる（page.waitForResponse の応答の本文）ので、
 * 要求をいったんここで受け、自分で取りに行って控え、そのままブラウザに返す
 */
export async function captureResponse(page: Page, pathname: string): Promise<() => Promise<CapturedResponse>> {
  let resolveCaptured!: (value: CapturedResponse) => void;
  const captured = new Promise<CapturedResponse>((resolve) => {
    resolveCaptured = resolve;
  });
  await page.route(
    (url) => url.pathname === pathname,
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const response = await route.fetch();
      let json: unknown = null;
      try {
        json = await response.json();
      } catch {
        json = null;
      }
      resolveCaptured({ status: response.status(), headers: response.headersArray(), json });
      await route.fulfill({ response });
    },
  );
  return () => captured;
}

/** 控えたヘッダーから、同じ名前の値を全部取り出す（名前は大文字小文字を問わない） */
export function headerValues(captured: CapturedResponse, name: string): string[] {
  return captured.headers.filter((h) => h.name.toLowerCase() === name.toLowerCase()).map((h) => h.value);
}

/**
 * F9 のナビとログイン・ログアウトの文言（specs/009-design-refresh の data-model.md の 3 の `nav.*` のテーブルと、今の `header.*`・`login.*`・フラッシュ）。
 * `nav.*` は辞書（app/i18n）にまだ無いので、ここに文字で書く（文言は関門2で Nao が承認する案。変わったら、ここを合わせる）
 */
export const NAV_TEXTS: Record<"ja" | "en", {
  /** ナビの名前（nav.label） */
  label: string;
  /** ナビの「ホーム」（nav.home） */
  home: string;
  /** ナビの「さがす」（nav.search） */
  search: string;
  /** ナビの「旅程表」（nav.plans） */
  plans: string;
  /** 未ログインのナビの4つ目（nav.login） */
  login: string;
  /** ログイン中のナビの4つ目（header.mypage） */
  mypage: string;
  /** /login の画面の Google のログインのボタン（header.login） */
  loginButton: string;
  /** マイページのログアウトのボタン（header.logout。プロフィールの枠のすぐ後） */
  logout: string;
  /** ログアウトの後のフラッシュ */
  loggedOut: string;
}> = {
  ja: {
    label: "メイン",
    home: "ホーム",
    search: "さがす",
    plans: "旅程表",
    login: "ログイン",
    mypage: "マイページ",
    loginButton: "Googleログイン",
    logout: "ログアウト",
    loggedOut: "ログアウトしました",
  },
  en: {
    label: "Main",
    home: "Home",
    search: "Search",
    plans: "Plans",
    login: "Log in",
    mypage: "My Page",
    loginButton: "Google Login",
    logout: "Logout",
    loggedOut: "Logged out",
  },
};

/**
 * 名前 nav.label のナビ（見えている方）。ナビはヘッダーの中（パソコンの幅）と下（スマホの幅）の2つの描き方があり、
 * 幅ごとに片方だけが見える（もう片方は display: none で読み上げにも出ないので、getByRole は見えている方だけを引く。research.md R-03）
 */
export function mainNav(page: Page, locale: "ja" | "en" = "ja"): Locator {
  return page.getByRole("navigation", { name: NAV_TEXTS[locale].label, exact: true });
}

/** ナビの4つ目の「ログイン」（未ログイン） */
export function navLoginLink(page: Page, locale: "ja" | "en" = "ja"): Locator {
  return mainNav(page, locale).getByRole("link", { name: NAV_TEXTS[locale].login, exact: true });
}

/** ナビの4つ目の「マイページ」（ログイン中） */
export function navMypageLink(page: Page, locale: "ja" | "en" = "ja"): Locator {
  return mainNav(page, locale).getByRole("link", { name: NAV_TEXTS[locale].mypage, exact: true });
}

/** /login の画面の中の Google のログインのボタン */
export function loginPageButton(page: Page, locale: "ja" | "en" = "ja"): Locator {
  return page.getByRole("main").getByRole("button", { name: NAV_TEXTS[locale].loginButton, exact: true });
}

/**
 * 今の画面から、ナビの「ログイン」→ `/login`（戻り先は今の画面）→ ログインのボタン で、ログインする。
 * ナビの「マイページ」が見えるまで待つ（ログインの後は元の画面に戻る）。
 * 呼ぶ前に setE2eLogin で指示（{ result: "success", googleSub, name? }）を入れておく（今のヘッダーのログインと同じ前提）
 */
export async function loginViaNav(page: Page, locale: "ja" | "en" = "ja"): Promise<void> {
  await waitForHydration(page);
  await navLoginLink(page, locale).click();
  await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("locale") === locale);
  await waitForHydration(page);
  // ボタンは画面が動き出すまで押せない（disabled）。押すと差し替えの部品が画面を読み直し、結果を送って元の画面へ移る
  await loginPageButton(page, locale).click();
  await expect(navMypageLink(page, locale)).toBeVisible();
}

/**
 * ナビの「マイページ」→ マイページの「ログアウト」で、ログアウトする。
 * ログアウトの後の画面（その言語のトップで、ナビが「ログイン」に戻った画面）まで待つ。言語は今の画面の <html lang> で決める
 */
export async function logoutViaProfile(page: Page): Promise<void> {
  const locale = (await page.locator("html").getAttribute("lang")) === "en" ? "en" : "ja";
  await waitForHydration(page);
  await navMypageLink(page, locale).click();
  await expect(page).toHaveURL((url) => url.pathname === "/profile");
  await waitForHydration(page);
  // ログアウトのボタンはマイページのプロフィールの枠のすぐ後（Issue #69。F9 の contracts/screens.md の 8 では中身の最後だった）
  await page.getByRole("button", { name: NAV_TEXTS[locale].logout, exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("locale") === locale);
  await expect(navLoginLink(page, locale)).toBeVisible();
}
