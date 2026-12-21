// 削除の確認（画面の中の確認。app/components/delete-button.tsx、Issue #85。差分台帳 C-022）を答える部品。
// ブラウザ標準の確認（window.confirm）は使わなくなったので、`page.on("dialog", …)` では受けられない。
// - acceptDeleteConfirmations: 以降に出る削除の確認を、いつも「削除」（右のボタン）で答える（Playwright の addLocatorHandler。操作と待つ確かめの前に見る）
// - answerDeleteConfirm: 今出ている確認を、「削除」か「キャンセル」で答え、確認の題（確認の文言）を返す
import { expect, type Page } from "@playwright/test";

/** 削除の確認（role="alertdialog"） */
export const deleteConfirm = (page: Page) => page.getByRole("alertdialog");

/** 以降に出る削除の確認を、いつも「削除」で答える */
export async function acceptDeleteConfirmations(page: Page): Promise<void> {
  await page.addLocatorHandler(deleteConfirm(page), async (dialog) => {
    await dialog.getByRole("button").last().click();
  });
}

/** 今出ている削除の確認を答え、確認の題を返す。「キャンセル」は左、「削除」は右 */
export async function answerDeleteConfirm(page: Page, answer: "confirm" | "cancel"): Promise<string> {
  const dialog = deleteConfirm(page);
  await expect(dialog).toBeVisible();
  const title = ((await dialog.getByRole("heading").textContent()) ?? "").trim();
  const buttons = dialog.getByRole("button");
  await (answer === "confirm" ? buttons.last() : buttons.first()).click();
  await expect(dialog).toBeHidden();
  return title;
}
