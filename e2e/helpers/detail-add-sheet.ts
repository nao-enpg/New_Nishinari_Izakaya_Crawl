// 居酒屋の詳細の「旅程表追加」（丸いボタン）と、旅程表追加のシート（specs/023-izakaya-reviews の contracts/screens.md の 2・3、research.md R-14 の
// 「今の E2E の直し」、tasks.md T047）を、今の E2E から使うための部品。F15 の詳細の「旅程表に追加」の枠（紹介文の後の欄と「追加」）は、F23 でこのシートに移った。
// - 「旅程表追加」は <main> の中の丸いボタンの列（role="group"「この店の操作」）にある。動き出すまでは disabled（S-01 の B）なので、画面が動き出すのを待ってから押す
// - Radix のシートは <main> の外に描かれる（portal）。シートの中（題「旅程表に追加」・欄「旅程表を選択」・「追加」・知らせ）は page.getByRole("dialog", …) から探す
// - 送った結果: 成功はシートを閉じて画面の下の帯（今の「旅程表に追加しました。」と「旅程表を見る」）。失敗はシートを開いたまま「追加」の上の知らせ
//   （data-testid="inline-action-notice"）。旅程表を選ばずに押すと、欄の下の理由（今の FieldError）
import { expect, type Locator, type Page } from "@playwright/test";

import type { Locale } from "../fixtures";
import { waitForHydration } from "./login";

export const DETAIL_ADD_TEXTS: Record<Locale, { group: string; addToPlan: string; sheetTitle: string; selectPlan: string; add: string; close: string }> = {
  ja: { group: "この店の操作", addToPlan: "旅程表追加", sheetTitle: "旅程表に追加", selectPlan: "旅程表を選択", add: "追加", close: "閉じる" },
  en: { group: "Actions for this izakaya", addToPlan: "Add to plan", sheetTitle: "Add to a plan", selectPlan: "Select Itinerary", add: "Add", close: "Close" },
};

/** 詳細の丸いボタンの「旅程表追加」（<main> の中） */
export const detailAddButton = (page: Page, locale: Locale): Locator =>
  page
    .getByRole("main")
    .getByRole("group", { name: DETAIL_ADD_TEXTS[locale].group, exact: true })
    .getByRole("button", { name: DETAIL_ADD_TEXTS[locale].addToPlan, exact: true });

/** 旅程表追加のシート（<main> の外の dialog） */
export const detailAddSheet = (page: Page, locale: Locale): Locator => page.getByRole("dialog", { name: DETAIL_ADD_TEXTS[locale].sheetTitle, exact: true });

/** シートの中の旅程表を選ぶ欄（読み上げの名前は「旅程表を選択」） */
export const detailAddSelect = (page: Page, locale: Locale): Locator =>
  detailAddSheet(page, locale).getByRole("combobox", { name: DETAIL_ADD_TEXTS[locale].selectPlan, exact: true });

/** シートの中の「追加」 */
export const detailAddSubmit = (page: Page, locale: Locale): Locator =>
  detailAddSheet(page, locale).getByRole("button", { name: DETAIL_ADD_TEXTS[locale].add, exact: true });

/** シートの中の失敗の知らせ（「追加」の上。帯と同じ見た目） */
export const detailAddInlineNotice = (page: Page, locale: Locale): Locator => detailAddSheet(page, locale).getByTestId("inline-action-notice");

/** 画面が動き出すのを待って「旅程表追加」を押し、シートが開いたことを確かめる（もう開いていれば何もしない）。開いたシートを返す */
export async function openDetailAddSheet(page: Page, locale: Locale): Promise<Locator> {
  const sheet = detailAddSheet(page, locale);
  if (await sheet.isVisible()) return sheet;
  await waitForHydration(page);
  await detailAddButton(page, locale).click();
  await expect(sheet).toBeVisible();
  return sheet;
}
