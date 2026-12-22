// 旅程表一覧の持ち主のカードの「…」（specs/022-header-buttons の FR-009、research.md R-05）。
// 「編集」「削除」は閉じた <details> の中にあり、開くまで読み上げにも出ない（getByRole で見つからない）ので、押す前に開く
import { expect, type Locator } from "@playwright/test";

/** カードの「…」（<summary>）。持ち主のカードにだけある */
export const planCardMenu = (card: Locator): Locator => card.locator("summary");

/** カードの「…」を開いて、開いたことを確かめる（もう開いていれば何もしない） */
export async function openPlanCardMenu(card: Locator): Promise<void> {
  const details = card.locator("details");
  if ((await details.getAttribute("open")) !== null) return;
  await planCardMenu(card).click();
  await expect(details).toHaveAttribute("open", "");
}
