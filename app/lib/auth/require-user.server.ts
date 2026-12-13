// 要ログインの判定（specs/003-auth-mypage の contracts/http.md の「要ログインの誘導」、research.md R-04・R-10、FR-010〜FR-012）。
// マイページの loader・action と、F4・F5 の要ログインの経路が使う。
// - ログイン中なら、ユーザー（番号と名前）を返す
// - そうでなければ、`/login?locale=<言語>&return_to=<戻り先>` への 302 を投げる（406 にしない。D-010）。言語は要求の ?locale=（無ければ日本語。D-023）
// - 戻り先: GET・HEAD は、要求のパスとクエリ。状態を変える要求は、呼ぶ側が渡した画面の URL（FR-011。渡さなければ return_to を付けない）
// - 画面のデータの URL（`/profile.data?locale=en&_routes=…`）は、React Router 8.5.3 が loader・action に渡す `request.url` にも `.data` と `_routes` が残る
//   （lib/server-runtime/urls.ts の getNormalizedPath は、経路の照合にだけ使われ、loader の request は作り直されない。lib/router/router.ts の
//   `new Request(request.url, …)`）。そのため、ここで外す。戻り先に `.data` が入ると、sanitizeReturnTo が拒むので、画面のデータの URL からの誘導が
//   トップに落ちてしまう（return-to.ts は `.data` で終わるパスを拒む）
// - 戻り先は sanitizeReturnTo を通し、受け付けなければ return_to を付けない
// - 状態を変える要求（POST・PATCH・PUT・DELETE）の誘導には、ログインの画面に「ログインが切れました」を出すフラッシュの Cookie
//   （`flash=alert:session_expired`）を付ける。GET・HEAD には付けない（specs/007-error-notices の contracts/http.md の 5、research.md R-04）。
//   この Cookie は、フラッシュの middleware の消す Cookie で上書きされない（appendSetCookieIfAbsent）
import { redirect, type RouterContextProvider } from "react-router";

import { getLocale } from "~/i18n";
import { serializeFlash } from "~/lib/flash.server";

import { sanitizeReturnTo } from "./return-to";
import { userContext, type SessionUser } from "./user-context";

/** React Router の画面のデータの URL（`/x.data`、トップは `/_.data`）と `_routes` を外した、パスとクエリ */
function screenPathAndSearch(url: URL): string {
  let pathname = url.pathname;
  if (pathname.endsWith("/_.data")) pathname = pathname.slice(0, -"_.data".length);
  else if (pathname.endsWith(".data")) pathname = pathname.slice(0, -".data".length);
  const params = new URLSearchParams(url.search);
  params.delete("_routes");
  const search = params.toString();
  return pathname + (search ? `?${search}` : "");
}

/** ログインの画面に理由（ログインが切れた）を出すか。状態を変える要求（GET・HEAD 以外）のときだけ */
export function shouldExplainLogin(method: string): boolean {
  const upper = method.toUpperCase();
  return upper !== "GET" && upper !== "HEAD";
}

/**
 * ログインの画面への 302（`/login?locale=<言語>&return_to=<戻り先>`）を作る。未ログインの誘導と、ユーザーの行が無いときの誘導（名前の更新が 0 行）が使う。
 * returnTo は、状態を変える要求（POST など）で、ログインの後に戻る画面の URL（例 `/profile?locale=en`）。GET・HEAD で渡せば、それを使う。
 */
export function loginRedirect(request: Request, returnTo?: string): Response {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const candidate = returnTo ?? (method === "GET" || method === "HEAD" ? screenPathAndSearch(url) : null);
  const accepted = sanitizeReturnTo(candidate, url.origin);

  let location = `/login?locale=${getLocale(url)}`;
  if (accepted !== null) location += `&return_to=${encodeURIComponent(accepted)}`;
  const response = redirect(location, 302);
  if (shouldExplainLogin(method)) response.headers.append("Set-Cookie", serializeFlash({ type: "alert", key: "session_expired" }));
  return response;
}

/**
 * ログイン中ならユーザーを返す。そうでなければ、ログインの画面への 302 を投げる（`throw` された Response を、React Router が応答にする）。
 * returnTo の意味は loginRedirect と同じ。
 */
export function requireUser(context: Readonly<RouterContextProvider>, request: Request, returnTo?: string): SessionUser {
  const user = context.get(userContext);
  if (user) return user;
  throw loginRedirect(request, returnTo);
}
