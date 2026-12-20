// F9（見た目の作り直し）の画面を「ある状態」にして開く部品（画面の撮影 e2e/screenshots.spec.ts の `@f9`。specs/009-design-refresh の tasks.md T038、
// research.md S-05、spec.md の Edge Cases）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。店名・旅程表は scripts/seed/synthetic.ts から読む
// - 配色は暗い配色だけ（F9 からライトの配色が無い。憲法 1.1.0 の関門2）。OS の設定も dark にして開く
// - 状態は6つ。同じ画面を開く部品が F3〜F5 にあるものは、それを使い回す
//   - top: トップ（/。未ログイン）
//   - izakayas: 居酒屋一覧（/izakayas。未ログイン。F8 の段階表示で最初の10件）→ F4 の list
//   - izakaya: 居酒屋の詳細（紹介文とタグ 2 つ以上のある、載せている店。F4 の WITH_DESCRIPTION_ID）→ F4 の detail
//   - login: ログインの画面（/login。未ログイン。紹介のスライドの1枚目と Google のログインのボタン）→ F3 の login に、1枚目であることの確かめを足す
//   - plans: 旅程表の一覧（/plans。合成のユーザー1でログイン。読むだけ。自分の旅程表〈編集・削除あり〉と他人の公開の旅程表）
//   - profile: マイページ（合成のユーザー1。読むだけ。お気に入り 4 件と旅程表 4 件）→ F4 の profile-favorites
// - ログインは e2e/helpers/login.ts の手順（ナビの「ログイン」→ /login のボタン。F4 の loginAtTop）。新しい人は作らない（どの状態も、未ログインか合成のユーザー1で読むだけ）
// - どの関数も、画面が動き出す（<html data-hydrated>）のを待ってから返る。写真の場所は F4 の settlePhotos で整える
// - 長い店名の確かめ（spec の Edge Cases。tasks.md T038 の最後の文）: 合成データに見出しで折り返すほど長い店名が無く、種データは変えないので、
//   詳細の画面を開いた後に、見出し（h1）の文字だけを合成の長い店名に替える（replaceShopNameWithLong）。偽の Google の応答と DB は替えない
import type { Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../../scripts/seed/synthetic.ts";
import { expect, open, type Locale } from "../fixtures";
import { openF3State } from "./f3-screens";
import { gotoAndHydrate, loginAtTop, openF4State, settlePhotos, waitForAnimations } from "./f4-screens";
import { LEGACY_GOOGLE_SUB, waitForHydration } from "./login";

/** 画面の状態の名前 */
export type F9State = "top" | "izakayas" | "izakaya" | "login" | "plans" | "profile";

/** F9 の配色（暗い配色だけ） */
const COLOR_SCHEME = "dark" as const;

/**
 * F3・F4 の部品に渡す Google アカウントの ID。F9 で使い回す状態（F3 の login、F4 の list・detail・profile-favorites）は、
 * どれも新しい人でログインしないので使われない（形 ^[0-9a-z-]{1,64}$ に合う合成の値）
 */
const UNUSED_GOOGLE_SUB = "e2e-f9-no-new-user";

/** 合成のユーザー1の名前（scripts/seed/synthetic.ts の user(1)。ログインで名前を変えないよう、同じ値を渡す。F4・F5 の LEGACY_NAME と同じ） */
const LEGACY_NAME = "合成ユーザー1";

/** 紹介のスライド（e2e/login-intro.spec.ts の INTRO_TEXTS の一部。data-model.md の 3 の `login_intro.*` の案。変わったら両方を合わせる） */
const INTRO_TEXTS: Record<Locale, { label: string; prev: string }> = {
  ja: { label: "ログインするとできること", prev: "前へ" },
  en: { label: "What you can do after logging in", prev: "Previous" },
};

/**
 * 長い店名（合成。実在の店名ではない）。日本語の語と、空白の無い長い英字の語を混ぜる（spec の Edge Cases「店名やタグが長いとき（日本語と英語）」）。
 * スマホの幅（390px）の詳細の見出し（28px）で、4 行ほどに折り返す
 */
export const LONG_SHOP_NAME = "架空酒場 合成の長い店名の確かめ用 ちどりあしで呑み歩く横丁の奥の立ち飲み処 SyntheticVeryLongIzakayaNameAnnex";

// ---- 合成データから決める値 ------------------------------------------------------------------

const DATASET = SYNTHETIC_SEED_DATASET;
/** 合成のユーザー1で旅程表の一覧を開いたときに、少なくとも出る旅程表の数（自分の旅程表と、他人の公開の旅程表。ほかの E2E が作る公開の旅程表も混ざりうるので「以上」で確かめる） */
const LEGACY_VISIBLE_PLAN_COUNT = DATASET.plans.filter((plan) => plan.userId === 1 || plan.isPublic).length;

// ---- 部品 -------------------------------------------------------------------------------------

const main = (page: Page) => page.getByRole("main");

/** ログインの画面の紹介の、横の並び（スクロールする欄。tabindex="0"） */
function introScroller(page: Page, locale: Locale) {
  return page.getByRole("region", { name: INTRO_TEXTS[locale].label, exact: true }).locator('[tabindex="0"]');
}

// ---- 状態 -------------------------------------------------------------------------------------

/** 状態になるまで操作する。呼び出し側は、続けて撮る（移り変わりが終わった後） */
export async function openF9State(page: Page, state: F9State, locale: Locale): Promise<void> {
  await openF9StateInner(page, state, locale);
  await waitForAnimations(page);
}

async function openF9StateInner(page: Page, state: F9State, locale: Locale): Promise<void> {
  const reused = { locale, colorScheme: COLOR_SCHEME, googleSub: UNUSED_GOOGLE_SUB };

  switch (state) {
    case "top": {
      await open(page, "/", { locale, colorScheme: COLOR_SCHEME });
      await waitForHydration(page);
      await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
      break;
    }
    case "izakayas": {
      await openF4State(page, "list", reused);
      break;
    }
    case "izakaya": {
      await openF4State(page, "detail", reused);
      break;
    }
    case "login": {
      await openF3State(page, "login", reused);
      // 紹介は1枚目（勝手には送らない。前へのボタンは押せない印で、横の並びは先頭）
      await expect(page.getByRole("region", { name: INTRO_TEXTS[locale].label, exact: true }).getByRole("button", { name: INTRO_TEXTS[locale].prev, exact: true })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      await expect.poll(() => introScroller(page, locale).evaluate((element) => element.scrollLeft)).toBe(0);
      break;
    }
    case "plans": {
      // 合成のユーザー1（読むだけ）。自分の旅程表（旅程表 1・3・6・7。カードに「編集」「削除」）と、他人の公開の旅程表（旅程表 5）
      await loginAtTop(page, locale, COLOR_SCHEME, LEGACY_GOOGLE_SUB, LEGACY_NAME);
      await gotoAndHydrate(page, "/plans", locale);
      await expect.poll(() => main(page).getByRole("article").count()).toBeGreaterThanOrEqual(LEGACY_VISIBLE_PLAN_COUNT);
      await settlePhotos(page, false);
      break;
    }
    case "profile": {
      // 合成のユーザー1（読むだけ）。お気に入り 4 件（F4 の profile-favorites が数を確かめる。旅程表は Issue #69 でマイページから外した）
      await openF4State(page, "profile-favorites", reused);
      break;
    }
  }
}

/**
 * 詳細の画面（openF9State の izakaya の後）の見出し（h1）の文字を、合成の長い店名（LONG_SHOP_NAME）に替え、
 * 見出しの書体で 2 行以上に折り返したことを確かめる。画面の中の文字だけを替える（DB・偽の Google の応答・<title> は替えない）。
 * フォントが届いた後（document.fonts.ready の後）に呼ぶ
 */
export async function replaceShopNameWithLong(page: Page): Promise<void> {
  const heading = main(page).getByRole("heading", { level: 1 });
  await heading.evaluate((element, name) => {
    element.textContent = name;
  }, LONG_SHOP_NAME);
  await expect(heading).toHaveText(LONG_SHOP_NAME);
  const lines = await heading.evaluate((element) => {
    const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
    return Math.round(element.getBoundingClientRect().height / lineHeight);
  });
  expect(lines, "長い店名が見出しで折り返す").toBeGreaterThanOrEqual(2);
  // 見出しが本文の幅からはみ出さない（横のスクロールが出ない）
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await waitForAnimations(page);
}
