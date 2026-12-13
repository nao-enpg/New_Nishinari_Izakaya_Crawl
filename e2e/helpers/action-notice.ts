// 画面の下の帯（ブラウザ側の知らせ。app/components/action-notice-bar.tsx）を探す部品（specs/007-error-notices の contracts/screens.md の 2、tasks.md T016）。
// 画面を移らずに出す知らせ（その場の編集・ハート・並べ替え・現在地・ログインの失敗など）は、ヘッダーの下ではなく、この帯に出る（S-01 の A）。
// 帯の中の文の要素には役割（danger・alert は alert、success・notice は status）が付くので、`actionNotice(page).getByRole("alert")` のように使う。
import type { Locator, Page } from "@playwright/test";

/** 画面の下の帯（出ていなければ数は 0） */
export function actionNotice(page: Page): Locator {
  return page.getByTestId("action-notice");
}

/** 帯の文と部品の名前（app/i18n の flash.messages・action_notice。辞書の案。変わったら、ここを直す。specs/007-error-notices の tasks.md T033） */
export type ActionNoticeTexts = {
  /** 通信の失敗（action_network_failure） */
  network: string;
  /** サーバーの失敗（action_server_failure） */
  server: string;
  /** ログインが切れた（session_expired） */
  sessionExpired: string;
  /** 並べ替えの組が合わない（plans_reorder_conflict。notice） */
  reorderConflict: string;
  /** 並べ替えの失敗（plans_reorder_danger。404・400） */
  reorderFailed: string;
  /** 地図の読み込みの失敗（map_load_failure） */
  mapLoadFailure: string;
  /** 帯のログインのリンク（action_notice.login） */
  login: string;
  /** 帯の閉じるボタン（action_notice.close） */
  close: string;
};

export const ACTION_NOTICE_TEXTS: Record<"ja" | "en", ActionNoticeTexts> = {
  ja: {
    network: "通信がつながりませんでした。電波の良い所で、もう一度お試しください。",
    server: "サーバーで問題が起きました。時間を置いて、もう一度お試しください。",
    sessionExpired: "ログインが切れました。もう一度ログインしてください。",
    reorderConflict: "ほかの画面で並び順が変わっていたため、今の並び順を表示しました。",
    reorderFailed: "並び順を保存できませんでした。元の順に戻しました。",
    mapLoadFailure: "地図を読み込めませんでした。",
    login: "ログイン",
    close: "閉じる",
  },
  en: {
    network: "Could not connect. Please try again where the signal is better.",
    server: "A problem occurred on the server. Please wait a moment and try again.",
    sessionExpired: "Your login has expired. Please log in again.",
    reorderConflict: "The order was changed on another screen, so the current order is shown.",
    reorderFailed: "Could not save the order. The previous order has been restored.",
    mapLoadFailure: "Could not load the map.",
    login: "Log in",
    close: "Close",
  },
};
