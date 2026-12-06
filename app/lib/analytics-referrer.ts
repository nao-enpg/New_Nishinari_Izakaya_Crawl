// 計測に送る referrer の決め方（specs/003-auth-mypage の tasks.md T039、research.md R-18）。
// Google ログインから戻った画面の document.referrer は、自サイトの中継の URL（/__/auth/handler?…）になる。
// そのクエリにはログインの途中の値が入りうるので、計測には「自サイトのオリジン」だけを送る。
// それ以外（自サイトのほかの URL、外のサイト、空、読めない値）は、そのまま返す。外の部品を読み込まない。

const AUTH_RELAY_PREFIX = "/__/auth/";

export function analyticsReferrer(referrer: string, origin: string): string {
  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return referrer;
  }
  if (url.origin === origin && url.pathname.startsWith(AUTH_RELAY_PREFIX)) return `${origin}/`;
  return referrer;
}
