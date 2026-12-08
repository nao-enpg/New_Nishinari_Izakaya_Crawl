// CSRF の確かめ（specs/003-auth-mypage の contracts/http.md の「CSRF の確かめ」、research.md R-17）。入口（workers/app.ts）が React Router より前に使う。
// GET・HEAD 以外のすべての要求が対象。サイトのオリジンは要求の URL から取る（設定にしない）。
// 通らない要求の 403（素の文字 Forbidden）は呼ぶ側が返す。

/**
 * 同じオリジンからの要求か。
 * - GET・HEAD: 確かめない（通す）。
 * - Origin がある: 要求の URL のオリジンと同じなら通す。違うもの（`null`・URL でないものを含む）は拒む。
 * - Origin が無い: Sec-Fetch-Site が same-origin なら通す。ほか（same-site・cross-site・none・無い）は拒む。
 */
export function isSameOriginRequest(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD") return true;

  const origin = request.headers.get("Origin");
  if (origin !== null) return origin === new URL(request.url).origin;

  return request.headers.get("Sec-Fetch-Site") === "same-origin";
}
