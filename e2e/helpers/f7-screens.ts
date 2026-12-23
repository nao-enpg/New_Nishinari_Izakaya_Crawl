// F7（エラーの知らせ）の画面を「ある状態」にして開く部品（画面の撮影 e2e/screenshots.spec.ts の @f7。specs/007-error-notices の
// contracts/screens.md の 7、tasks.md T053）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。店名は合成データのもの
// - ログインはテスト用ログイン（setE2eLogin）で、新しい人（googleSub はテストごとに一意。名前は合成の名前）。合成のユーザー1のデータは変えない
// - 失敗の起こし方は e2e/error-notices.spec.ts と同じ（通信の失敗は、送り先の経路の先読みが済んだ後に setOffline(true)。ログインが切れたは
//   Cookie を消してから押す。research.md R-03・R-14）。確かめは最小にし（撮る状態になったか）、中身の確かめは各 spec が担う
// - 配色は open() の emulateMedia で決まり、以降の移動でも続く。ログインの後の移動は page.goto（gotoAndHydrate）で行い、open() を呼び直さない
//   （e2e/helpers/error-notices.ts の loginAs・createPlan は配色を渡さず open() を呼ぶので使わない）
// - どの関数も、画面が動き出す（<html data-hydrated>）のを待ってから操作する
import type { Page } from "@playwright/test";

import { expect, open, type ColorScheme, type Locale } from "../fixtures";
import { ACTION_NOTICE_TEXTS, actionNotice } from "./action-notice";
import { openDetailAddSheet } from "./detail-add-sheet";
import { ERROR_NOTICE_TEXTS, planFields, US2_TEXTS, waitForActionRoute } from "./error-notices";
import { SYNTHETIC_NAME } from "./f3-screens";
import { gotoAndHydrate, loginAtTop, settlePhotos, waitForAnimations } from "./f4-screens";
import { waitForHydration } from "./login";

/** 画面の状態の名前（contracts/screens.md の 7 の順） */
export type F7State =
  | "profile-inline-invalid" // 1. 名前のその場の編集の誤り（51 文字。欄の下の理由と残りの文字数の超過）
  | "plan-new-invalid" // 2. 旅程表の作成の誤り（旅程タイトルが空、説明が 501 文字）
  | "izakayas-plan-required" // 3. 店の追加で旅程表を選んでいない（欄の下）
  | "notice-network" // 4. 帯: 一覧の下のほうのハートで通信の失敗（スクロールした位置で帯が見える）
  | "notice-session-expired" // 5. 帯: ログインが切れた（ログインの画面へのリンク）
  | "login-session-expired" // 6. ログインの画面の「ログインが切れた」
  | "server-error"; // 7. 500 のエラーページ

interface Options {
  locale: Locale;
  colorScheme: ColorScheme;
  /** このテスト専用の Google アカウントの ID（uniqueGoogleSub の値） */
  googleSub: string;
}

const NAME_51 = "あ".repeat(51);
const DESCRIPTION_501 = "い".repeat(501);
/** 店の追加の撮影で作る旅程表の合成の名前 */
const PLAN_NAME: Record<Locale, string> = { ja: "合成の撮影の旅程表", en: "Synthetic screenshot plan" };

const main = (page: Page) => page.getByRole("main");
const hearts = (page: Page, locale: Locale) => main(page).getByRole("article").getByRole("button", { name: US2_TEXTS[locale].favorite, exact: true });

async function loginAsNewcomer(page: Page, options: Options): Promise<void> {
  await loginAtTop(page, options.locale, options.colorScheme, options.googleSub, SYNTHETIC_NAME[options.locale]);
}

/** 帯の文の要素（役割 alert）が、この文で出ている */
async function expectNotice(page: Page, text: string): Promise<void> {
  await expect(actionNotice(page).getByRole("alert").filter({ hasText: text })).toBeVisible();
}

/** 状態になるまで操作する。呼び出し側は、続けて撮る（移り変わりが終わった後） */
export async function openF7State(page: Page, state: F7State, options: Options): Promise<void> {
  await openF7StateInner(page, state, options);
  await waitForAnimations(page);
}

async function openF7StateInner(page: Page, state: F7State, options: Options): Promise<void> {
  const { locale, colorScheme } = options;
  const t = ERROR_NOTICE_TEXTS[locale];
  const n = ACTION_NOTICE_TEXTS[locale];

  switch (state) {
    case "profile-inline-invalid": {
      // マイページのその場の編集に 51 文字を入れて送る → 422。欄の下に理由、残りの文字数は超過の文（印つき）。入れた値が残る
      await loginAsNewcomer(page, options);
      await gotoAndHydrate(page, "/profile", locale);
      await main(page).getByRole("link", { name: t.editName, exact: true }).click();
      const input = main(page).getByLabel(t.nameLabel, { exact: true });
      await input.fill(NAME_51);
      await main(page).getByRole("button", { name: t.update, exact: true }).click();
      await expect(input).toHaveAttribute("aria-invalid", "true");
      await expect(main(page).getByText(t.nameTooLong, { exact: true })).toBeVisible();
      await expect(main(page).getByText(t.over(1), { exact: true })).toBeVisible();
      break;
    }
    case "plan-new-invalid": {
      // 作成の画面で、旅程タイトルを空、説明を 501 文字にして送る → 422。両方の欄の下に理由（作成の画面のまま）
      await loginAsNewcomer(page, options);
      await gotoAndHydrate(page, "/plans/new", locale);
      const f = planFields(page, locale);
      await f.description.fill(DESCRIPTION_501);
      await main(page).getByRole("button", { name: t.create, exact: true }).click();
      await expect(f.name).toHaveAttribute("aria-invalid", "true");
      await expect(f.description).toHaveAttribute("aria-invalid", "true");
      await expect(main(page).getByText(t.planNameBlank, { exact: true })).toBeVisible();
      await expect(main(page).getByText(t.planDescriptionTooLong, { exact: true })).toBeVisible();
      break;
    }
    case "izakayas-plan-required": {
      // 旅程表を2つ作ってから店の詳細を開き、「追加」を、旅程表を選ばずに押す → 送らずに、旅程表を選ぶ欄の下に理由（欄へ移る）
      // （F15〈specs/015-detail-add-to-plan〉で一覧から詳細へ移した。旅程表が1つだと選んである〈S-03 の A〉ので2つ作る。状態の名前は撮影の名前のため今のまま）
      await loginAsNewcomer(page, options);
      for (const name of [PLAN_NAME[locale], `${PLAN_NAME[locale]}2`]) {
        await gotoAndHydrate(page, "/plans/new", locale);
        await planFields(page, locale).name.fill(name);
        await main(page).getByRole("button", { name: t.create, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
      }
      await gotoAndHydrate(page, "/izakayas/2", locale);
      await settlePhotos(page, false);
      // F23（specs/023-izakaya-reviews の tasks.md T047）: 詳細の欄と「追加」は、丸いボタンの「旅程表追加」から開くシート（<main> の外の dialog）の中
      const sheet = await openDetailAddSheet(page, locale);
      const last = sheet.getByRole("button", { name: t.add, exact: true });
      await last.scrollIntoViewIfNeeded();
      await last.click();
      const select = sheet.getByRole("combobox", { name: t.selectPlan, exact: true });
      await expect(select).toHaveAttribute("aria-invalid", "true");
      await expect(select).toBeFocused();
      await expect(sheet.getByText(t.planRequired, { exact: true })).toBeVisible();
      // 押したときの指の位置に別のカードが来るので、ポインターを画面の端へ外す（撮影に hover の色を残さない）
      await page.mouse.move(0, 0);
      break;
    }
    case "notice-network": {
      // 一覧の下のほうのカードのハートを、通信を切ってから押す → 帯に通信の失敗。ハートは押す前の形。スクロールした位置のまま撮る
      await loginAsNewcomer(page, options);
      await gotoAndHydrate(page, "/izakayas", locale);
      await settlePhotos(page, false);
      await waitForActionRoute(page, "routes/favorites", "routes/favorite");
      const last = hearts(page, locale).last();
      await last.scrollIntoViewIfNeeded();
      await page.context().setOffline(true);
      await last.click();
      await expectNotice(page, n.network);
      await expect(last).toHaveAttribute("aria-pressed", "false");
      break;
    }
    case "notice-session-expired": {
      // ログイン中に開いた一覧で Cookie を消してからハートを押す → 画面を移らず、帯に理由とログインのリンク
      await loginAsNewcomer(page, options);
      await gotoAndHydrate(page, "/izakayas", locale);
      await settlePhotos(page, false);
      await page.context().clearCookies();
      await hearts(page, locale).first().click();
      await expectNotice(page, n.sessionExpired);
      await expect(actionNotice(page).getByRole("link", { name: n.login, exact: true })).toBeVisible();
      break;
    }
    case "login-session-expired": {
      // 作成の画面で Cookie を消してから送る → ログインの画面に移り、ヘッダーの下に「ログインが切れました」（帯ではない）
      await loginAsNewcomer(page, options);
      await gotoAndHydrate(page, "/plans/new", locale);
      await planFields(page, locale).name.fill(PLAN_NAME[locale]);
      await page.context().clearCookies();
      await main(page).getByRole("button", { name: t.create, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/login");
      await expect(page.getByRole("alert").filter({ hasText: n.sessionExpired })).toBeVisible();
      await expect(actionNotice(page)).toHaveCount(0);
      await waitForHydration(page);
      break;
    }
    case "server-error": {
      // 500 のエラーページ（E2E の環境だけの /__e2e/server-error）。本文は帯のサーバーの失敗の文と同じ
      const response = await open(page, "/__e2e/server-error", { locale, colorScheme });
      expect(response?.status()).toBe(500);
      await expect(page.getByText(n.server, { exact: true })).toBeVisible();
      break;
    }
  }
}
