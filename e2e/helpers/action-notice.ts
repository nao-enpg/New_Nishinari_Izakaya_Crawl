// 画面の下の帯（ブラウザ側の知らせ。app/components/action-notice-bar.tsx）を探す部品（specs/007-error-notices の contracts/screens.md の 2、tasks.md T016）。
// 画面を移らずに出す知らせ（その場の編集・ハート・並べ替え・現在地・ログインの失敗など）は、ヘッダーの下ではなく、この帯に出る（S-01 の A）。
// 帯の中の文の要素には役割（danger・alert は alert、success・notice は status）が付くので、`actionNotice(page).getByRole("alert")` のように使う。
import type { Locator, Page } from "@playwright/test";

/** 画面の下の帯（出ていなければ数は 0） */
export function actionNotice(page: Page): Locator {
  return page.getByTestId("action-notice");
}
