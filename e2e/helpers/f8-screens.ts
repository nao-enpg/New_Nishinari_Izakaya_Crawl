// F8（居酒屋一覧の段階表示）の画面を「ある状態」にして開く部品（画面の撮影 e2e/screenshots.spec.ts とコントラストの検査 e2e/contrast.spec.ts が共有する。
// specs/008-izakaya-list-more の contracts/screens.md の「撮影」、research.md R-10、tasks.md T022・T023）。
// - 合成データ（pnpm db:reset の後。載せている店は 25 店）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。店の番号は scripts/seed/synthetic.ts から読む
// - 状態は3つ。どれも未ログインで、近い10件の印は無い
//   - more: /izakayas を開いた状態（最初の10件、件数の文「25件中10件を表示」、ボタン「次の10件を表示」）
//   - remaining: more から「次の10件を表示」を1回押した状態（URL は shown=20。20件、件数の文「25件中20件を表示」、ボタン「残りの5件を表示」）
//   - all: /izakayas?shown=30 を開いた状態（25件、件数の文「25件中25件を表示」、ボタンなし）
// - どの関数も、画面が動き出す（<html data-hydrated>）のを待ってから返る。ボタンを押す前に、いつも待つ（contracts/screens.md）
// - 写真の場所は F4 の settlePhotos（全部をいちど画面に入れて作らせてから先頭に戻す）で整える
// - F13（specs/013-izakaya-list-random の tasks.md T022）: 一覧の並びは E2E のビルドの決まった種で混ぜた並び（e2e/helpers/list-seed.ts）。
//   開いた後は、URL に種が書き込まれるのを待ってから押す
import type { Page } from "@playwright/test";

import { expect, open, type ColorScheme, type Locale } from "../fixtures";
import { settlePhotos, waitForAnimations } from "./f4-screens";
import { LISTED_IDS_SEEDED, waitForSeedWritten } from "./list-seed";
import { waitForHydration } from "./login";

const TEXTS: Record<Locale, { showMore: string; showRemaining: (n: number) => string; shownCount: (shown: number, total: number) => string }> = {
  ja: {
    showMore: "次の10件を表示",
    showRemaining: (n) => `残りの${n}件を表示`,
    shownCount: (shown, total) => `${total}件中${shown}件を表示`,
  },
  en: {
    showMore: "Show next 10",
    showRemaining: (n) => `Show remaining ${n}`,
    shownCount: (shown, total) => `Showing ${shown} of ${total}`,
  },
};

/** 画面の状態の名前 */
export type F8State = "more" | "remaining" | "all";

interface Options {
  locale: Locale;
  colorScheme: ColorScheme;
}

// ---- 合成データから決める値 ------------------------------------------------------------------

/** 載せている店（一覧の並び。F13: 決まった種で混ぜた並び。e2e/izakaya-list-more.spec.ts と同じ） */
const LISTED_IDS = LISTED_IDS_SEEDED;
const TOTAL = LISTED_IDS.length;
/** 1回押して足される最初の店（押した後のフォーカスの先） */
const FIRST_ADDED_ID = LISTED_IDS[10]!;

// ---- 部品 -------------------------------------------------------------------------------------

const main = (page: Page) => page.getByRole("main");
/** 件数の文（role="status"。ヘッダーの案内の場所は main の外なので数えない） */
const shownCount = (page: Page) => main(page).getByRole("status");
/** 文言によらない、ボタンの要素（中身は <a>） */
const moreButton = (page: Page) => page.getByTestId("izakaya-list-more");

/** 出ているカードの数・件数の文・ボタンの文言（無いときは null）が、期待どおりになるのを待つ */
async function expectListMore(page: Page, locale: Locale, visible: number, button: string | null): Promise<void> {
  await expect(main(page).getByRole("article")).toHaveCount(visible);
  await expect(shownCount(page)).toHaveText(TEXTS[locale].shownCount(visible, TOTAL));
  if (button === null) {
    await expect(moreButton(page)).toHaveCount(0);
  } else {
    await expect(moreButton(page)).toHaveText(button);
    await expect(main(page).getByRole("link", { name: button, exact: true })).toBeVisible();
  }
}

/** 件数の文とボタンを、画面のまんなかに入れる（パソコンの幅の撮影は画面の上の部分だけなので、撮る前に呼ぶ） */
export async function scrollToListMore(page: Page): Promise<void> {
  await shownCount(page).evaluate((element) => element.scrollIntoView({ block: "center" }));
  await waitForAnimations(page);
}

/** 状態になるまで操作する。呼び出し側は、続けて撮る・測る（どちらも、移り変わりが終わった後） */
export async function openF8State(page: Page, state: F8State, options: Options): Promise<void> {
  await openF8StateInner(page, state, options);
  await waitForAnimations(page);
}

async function openF8StateInner(page: Page, state: F8State, options: Options): Promise<void> {
  const { locale, colorScheme } = options;
  const texts = TEXTS[locale];
  // 合成データの前提（data-model.md の 6）: 載せている店が 21〜29 店（2回目の押下が「残りの◯件」になる）
  expect(TOTAL).toBeGreaterThan(20);
  expect(TOTAL).toBeLessThan(30);

  switch (state) {
    case "more": {
      await open(page, "/izakayas", { locale, colorScheme });
      await waitForHydration(page);
      await waitForSeedWritten(page);
      await expectListMore(page, locale, 10, texts.showMore);
      await settlePhotos(page, false);
      break;
    }
    case "remaining": {
      await open(page, "/izakayas", { locale, colorScheme });
      await waitForHydration(page);
      await waitForSeedWritten(page);
      await expectListMore(page, locale, 10, texts.showMore);
      await main(page).getByRole("link", { name: texts.showMore, exact: true }).click();
      await expect(page).toHaveURL((url) => url.searchParams.get("shown") === "20" && url.hash === "");
      await expectListMore(page, locale, 20, texts.showRemaining(TOTAL - 20));
      // 押した後は、足した最初の店の見出しのリンクにフォーカスがある（contracts/screens.md の「押したとき」）
      await expect(page.locator(`#izakaya-${FIRST_ADDED_ID} h2 a`)).toBeFocused();
      // 押したときの指の位置（ボタンのあった所）にカードが入るので、ポインターを画面の端へ外す（撮影に hover の色を残さない）
      await page.mouse.move(0, 0);
      await settlePhotos(page, false);
      break;
    }
    case "all": {
      await open(page, "/izakayas?shown=30", { locale, colorScheme });
      await waitForHydration(page);
      await waitForSeedWritten(page);
      await expectListMore(page, locale, TOTAL, null);
      await settlePhotos(page, false);
      break;
    }
  }
}
