// F3 の画面を「ある状態」にして開く部品（画面の撮影 e2e/screenshots.spec.ts とコントラストの検査 e2e/contrast.spec.ts が共有する。tasks.md T077）。
// - ログインはテスト用ログイン（setE2eLogin）。名前は合成の名前だけ。googleSub はテストごとに一意（並べて動き、同じ D1 を使うため）
// - どの関数も、画面が動き出す（<html data-hydrated>）のを待ってから返る。ボタンやリンクを押す前に、いつも待つ（contracts/screens.md）
import type { Page } from "@playwright/test";

import { expect, open, withLocaleParam, type ColorScheme, type Locale } from "../fixtures";
import { setE2eLogin, waitForHydration } from "./login";

export const F3_TEXTS: Record<
  Locale,
  { login: string; mypage: string; logout: string; editName: string; nameLabel: string; submit: string; loginSuccess: string; loggedOut: string; updated: string; nameBlank: string }
> = {
  ja: {
    login: "Googleログイン",
    mypage: "マイページ",
    logout: "ログアウト",
    editName: "名前を編集",
    nameLabel: "名前",
    submit: "更新",
    loginSuccess: "Googleアカウントでログインしました",
    loggedOut: "ログアウトしました",
    updated: "プロフィールを更新しました",
    // 欄の下の理由（F7。specs/007-error-notices の tasks.md T026。フォームの上の知らせは出ない）
    nameBlank: "名前を入力してください",
  },
  en: {
    login: "Google Login",
    mypage: "My Page",
    logout: "Logout",
    editName: "Edit Name",
    nameLabel: "Name",
    submit: "Update",
    loginSuccess: "Logged in with Google account",
    loggedOut: "Logged out",
    updated: "Profile updated successfully",
    nameBlank: "Please enter your name",
  },
};

/** 合成の名前（架空でありふれた名前。画面に写るのはこれだけ） */
export const SYNTHETIC_NAME: Record<Locale, string> = { ja: "西成 花子", en: "Hanako Nishinari" };
/** 名前を更新したあとの合成の名前 */
export const SYNTHETIC_NEW_NAME: Record<Locale, string> = { ja: "西成 太郎", en: "Taro Nishinari" };

/** 画面の状態の名前 */
export type F3State =
  | "login"
  | "header-logged-in"
  | "profile"
  | "profile-inline-editing"
  | "profile-invalid"
  | "profile-edit"
  | "in-app-browser"
  | "in-app-browser-header"
  | "flash-login-success"
  | "flash-logout"
  | "flash-profile-updated";

interface Options {
  locale: Locale;
  colorScheme: ColorScheme;
  /** このテスト専用の Google アカウントの ID（uniqueGoogleSub の値） */
  googleSub: string;
}

function main(page: Page) {
  return page.getByRole("main");
}

/** トップから「Googleログイン」を押してログインし、ログイン中のヘッダーになる（ログインの成功の知らせが出る）まで待つ */
async function loginAtTop(page: Page, { locale, colorScheme, googleSub }: Options): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name: SYNTHETIC_NAME[locale] });
  await open(page, "/", { locale, colorScheme });
  await waitForHydration(page);
  await page.getByRole("banner").getByRole("link", { name: F3_TEXTS[locale].login }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: F3_TEXTS[locale].mypage })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: F3_TEXTS[locale].loginSuccess })).toBeVisible();
}

/** ログインしたあとで、知らせを消すために、パスを開き直して動き出すのを待つ */
async function gotoAfterLogin(page: Page, path: string, locale: Locale): Promise<void> {
  await page.goto(withLocaleParam(path, locale));
  await waitForHydration(page);
}

/** マイページの「名前を編集」を押して、その場の編集にする */
async function startInlineEdit(page: Page, locale: Locale): Promise<void> {
  await main(page).getByRole("link", { name: F3_TEXTS[locale].editName, exact: true }).click();
  await expect(main(page).getByLabel(F3_TEXTS[locale].nameLabel, { exact: true })).toBeVisible();
}

/** CSS の移り変わり（transition。ボタンの色や透明度）が終わるのを待つ。途中の色を測ったり撮ったりしないため */
async function waitForAnimations(page: Page): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined))).then(() => undefined));
}

/** 状態になるまで操作する。呼び出し側は、続けて撮る・測る（どちらも、移り変わりが終わった後） */
export async function openF3State(page: Page, state: F3State, options: Options): Promise<void> {
  await openF3StateInner(page, state, options);
  await waitForAnimations(page);
}

async function openF3StateInner(page: Page, state: F3State, options: Options): Promise<void> {
  const { locale, colorScheme } = options;
  const texts = F3_TEXTS[locale];
  switch (state) {
    case "login": {
      await open(page, "/login", { locale, colorScheme });
      await waitForHydration(page);
      await expect(main(page).getByRole("button", { name: texts.login })).toBeEnabled();
      break;
    }
    case "header-logged-in": {
      await loginAtTop(page, options);
      await gotoAfterLogin(page, "/", locale);
      await expect(page.getByRole("banner").getByRole("button", { name: texts.logout })).toBeVisible();
      break;
    }
    case "profile": {
      await loginAtTop(page, options);
      await gotoAfterLogin(page, "/profile", locale);
      await expect(main(page).getByText(SYNTHETIC_NAME[locale], { exact: true })).toBeVisible();
      break;
    }
    case "profile-inline-editing": {
      await loginAtTop(page, options);
      await gotoAfterLogin(page, "/profile", locale);
      await startInlineEdit(page, locale);
      break;
    }
    case "profile-invalid": {
      await loginAtTop(page, options);
      await gotoAfterLogin(page, "/profile", locale);
      await startInlineEdit(page, locale);
      await main(page).getByLabel(texts.nameLabel, { exact: true }).fill("");
      await main(page).getByRole("button", { name: texts.submit, exact: true }).click();
      // F7 から、理由は欄の下に出る（フォームの上・帯の知らせは無い）
      await expect(main(page).getByLabel(texts.nameLabel, { exact: true })).toHaveAttribute("aria-invalid", "true");
      await expect(main(page).getByText(texts.nameBlank, { exact: true })).toBeVisible();
      await expect(main(page).getByLabel(texts.nameLabel, { exact: true })).toHaveValue("");
      break;
    }
    case "profile-edit": {
      await loginAtTop(page, options);
      await gotoAfterLogin(page, "/profile/edit", locale);
      await expect(main(page).getByLabel(texts.nameLabel, { exact: true })).toHaveValue(SYNTHETIC_NAME[locale]);
      break;
    }
    case "in-app-browser": {
      // /login のボタンを押して、ボタンの下に案内を出す（呼ぶ側で、合成の利用者エージェントを test.use で指定する）
      await open(page, "/login", { locale, colorScheme });
      await waitForHydration(page);
      await main(page).getByRole("button", { name: texts.login }).click();
      await expect(main(page).locator("[role=status]")).not.toBeEmpty();
      break;
    }
    case "in-app-browser-header": {
      await open(page, "/", { locale, colorScheme });
      await waitForHydration(page);
      await page.getByRole("banner").getByRole("link", { name: texts.login }).click();
      await expect(page.getByRole("banner").locator("[role=status]")).not.toBeEmpty();
      break;
    }
    case "flash-login-success": {
      await loginAtTop(page, options);
      break;
    }
    case "flash-logout": {
      await loginAtTop(page, options);
      await gotoAfterLogin(page, "/", locale);
      await page.getByRole("banner").getByRole("button", { name: texts.logout }).click();
      await expect(page.getByRole("status").filter({ hasText: texts.loggedOut })).toBeVisible();
      await expect(page.getByRole("banner").getByRole("link", { name: texts.login })).toBeVisible();
      break;
    }
    case "flash-profile-updated": {
      await loginAtTop(page, options);
      await gotoAfterLogin(page, "/profile", locale);
      await startInlineEdit(page, locale);
      await main(page).getByLabel(texts.nameLabel, { exact: true }).fill(SYNTHETIC_NEW_NAME[locale]);
      await main(page).getByRole("button", { name: texts.submit, exact: true }).click();
      await expect(page.getByRole("status").filter({ hasText: texts.updated })).toBeVisible();
      await expect(main(page).getByText(SYNTHETIC_NEW_NAME[locale], { exact: true })).toBeVisible();
      break;
    }
  }
}
