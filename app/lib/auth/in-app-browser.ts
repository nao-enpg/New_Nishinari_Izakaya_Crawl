// アプリ内ブラウザの判定（specs/003-auth-mypage の contracts/session.md の「アプリ内ブラウザの判定」、research.md R-13、tasks.md T068）。
// アプリ内ブラウザでは、Google がログインの画面を出さない。ログインを始めずに、外部のブラウザで開く案内を出すために、押したときに判定する。
// - ブラウザ側で navigator.userAgent を渡して使う（サーバーでは判定しない。描画の食い違いを作らない）
// - iOS の WebView 一般（Safari/ を含まないだけのもの）は対象にしない。誤って止めると、ログインできなくなるため
// 外の部品を読み込まない純粋な関数。一覧は1か所（IN_APP_BROWSER_MARKERS）に置く。

/** 利用者エージェントに含む文字列（どれかを含めば、アプリ内ブラウザ。大文字小文字はそのまま比べる） */
export const IN_APP_BROWSER_MARKERS: readonly string[] = [
  // X
  "Twitter",
  // LINE
  " Line/",
  // Instagram
  "Instagram",
  // Facebook
  "FBAN",
  "FBAV",
  "FB_IAB",
  // TikTok
  "BytedanceWebview",
  "musical_ly",
  // Android の WebView 一般
  "; wv)",
];

export function isInAppBrowser(userAgent: string): boolean {
  return IN_APP_BROWSER_MARKERS.some((marker) => userAgent.includes(marker));
}
