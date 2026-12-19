// F11（西成おぢの変化）の画面を「ある状態」にして開く部品（画面の撮影 e2e/screenshots.spec.ts の `@f11`。specs/011-oji-variety の
// contracts/screens.md の「確かめ（E2E・撮影）」、spec の SC-007、tasks.md T043）。
// - F10 の部品（e2e/helpers/f10-screens.ts の openF10State）で1問目かおすすめまで開き、そこから F11 の操作をする。
//   合成データ（pnpm db:reset の後）と、偽の Google と、E2E のビルドの差し替え（外に通信しない）だけを使う:
//   相談の始めに選ぶものは app/lib/oji/variety.e2e.server.ts の決まった組、おぢの文は app/lib/oji/gemini-client.e2e.server.ts の決まった文
//   （e2e/helpers/oji.ts の OJI_STUB）、店名は scripts/seed/synthetic.ts の合成の店名
// - 配色は暗い配色だけ（F9 から。F10 の部品が OS の設定も dark にして開く）
// - 状態は4つ（contracts/screens.md の撮影の4つ）。どれも居酒屋一覧（/izakayas）の上で、テストごとの新しい人（uniqueGoogleSub）で開く
//   - reaction: 1問目に答えた後の2問目（質問の上に、1問目の答えへの反応の吹き出し）
//   - pick-button: 1問目（選択肢の欄の下の「おぢのきまぐれ」のボタン）
//   - pick: 1問目の「おぢのきまぐれ」で出た1店のおすすめ（反応の吹き出しは無い。下に「ほかの店も」）
//   - others: ふつうの相談のおすすめの後に「ほかの店も」を1回押した状態（「ほかのおすすめ その1」の見出しへフォーカスが移り、シートの中がそこまで動く）
import type { Page, TestInfo } from "@playwright/test";

import { expect, type Locale } from "../fixtures";
import { openF10State } from "./f10-screens";
import { waitForAnimations } from "./f4-screens";
import { chooseOjiAnswer, expectOjiQuestion, OJI_STUB, OJI_TEXTS, ojiQuestionBox, ojiReaction, ojiSheet } from "./oji";

/** 画面の状態の名前 */
export type F11State = "reaction" | "pick-button" | "pick" | "others";

export const F11_STATES: readonly F11State[] = ["reaction", "pick-button", "pick", "others"];

/** シートの中のおぢの絵（あいさつと反応の吹き出しの絵）がすべて読み込まれるのを待つ（撮影で絵が空にならないため） */
async function waitForOjiImages(page: Page): Promise<void> {
  const images = page.locator('img[src="/images/oji.png"]');
  await expect
    .poll(() => images.evaluateAll((elements) => elements.every((element) => element instanceof HTMLImageElement && element.complete && element.naturalWidth > 0)))
    .toBe(true);
}

/** 状態になるまで操作する。呼び出し側は、続けて撮る（移り変わりが終わった後） */
export async function openF11State(page: Page, state: F11State, locale: Locale, testInfo: TestInfo): Promise<void> {
  await openF11StateInner(page, state, locale, testInfo);
  await waitForOjiImages(page);
  await waitForAnimations(page);
}

async function openF11StateInner(page: Page, state: F11State, locale: Locale, testInfo: TestInfo): Promise<void> {
  const texts = OJI_TEXTS[locale];
  const sheet = ojiSheet(page, locale);
  const pickButton = sheet.getByRole("button", { name: texts.pick, exact: true });
  const recommendedHeading = sheet.getByRole("heading", { name: texts.recommended, exact: true });
  switch (state) {
    case "reaction": {
      await openF10State(page, "question", locale, testInfo);
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[0][0]!);
      await expectOjiQuestion(sheet, 2);
      await expect(ojiQuestionBox(sheet).locator("[data-oji-reaction]")).toHaveText(OJI_STUB[locale].reaction);
      await expect(ojiQuestionBox(sheet)).toBeFocused();
      break;
    }
    case "pick-button": {
      await openF10State(page, "question", locale, testInfo);
      await expect(pickButton).toBeVisible();
      break;
    }
    case "pick": {
      await openF10State(page, "question", locale, testInfo);
      await pickButton.click();
      await expect(recommendedHeading).toBeVisible();
      await expect(recommendedHeading).toBeFocused();
      await expect(sheet.getByText(OJI_STUB[locale].pickIntro, { exact: true })).toBeVisible();
      await expect(ojiReaction(sheet)).toHaveCount(0);
      await expect(sheet.getByRole("article")).toHaveCount(1);
      await expect(sheet.getByRole("button", { name: texts.others, exact: true })).toBeVisible();
      break;
    }
    case "others": {
      await openF10State(page, "recommended", locale, testInfo);
      await sheet.getByRole("button", { name: texts.others, exact: true }).click();
      const heading = sheet.getByRole("heading", { name: texts.othersHeading(1), exact: true });
      await expect(heading).toBeVisible();
      await expect(heading).toBeFocused();
      await expect(sheet.getByText(OJI_STUB[locale].othersIntro, { exact: true })).toBeVisible();
      // 最初のおすすめは残る
      await expect(recommendedHeading).toBeVisible();
      break;
    }
  }
}
