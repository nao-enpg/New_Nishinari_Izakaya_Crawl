// 応答の Set-Cookie を、同じ名前で重ねないように足す（specs/003-auth-mypage の research.md R-04、contracts/session.md の「同じ名前の Set-Cookie を重ねない」）。
// root の middleware（セッションとフラッシュ）が、next() の後の応答に Cookie を足すときに使う。
// 同じ名前の Set-Cookie が2つあると、後ろの値が勝つ。action が付けた成功のフラッシュを、middleware の「消す」が打ち消さないために、先にある方を残す。
import type { RouterContextProvider } from "react-router";

/** root の middleware の形（React Router の MiddlewareFunction のうち、ここで使う部分。テストが直接呼べる） */
export type ResponseMiddleware = (
  args: { request: Request; context: Readonly<RouterContextProvider> },
  next: () => Promise<Response>,
) => Promise<Response>;

/** 応答が、その名前の Set-Cookie を既に持っているか（`name=` で始まるもの。名前が前方一致するだけのものは別） */
export function hasSetCookie(headers: Headers, name: string): boolean {
  return headers.getSetCookie().some((cookie) => cookie.startsWith(`${name}=`));
}

/** その名前の Set-Cookie が無ければ足す。既にあれば何もしない（先にある方を残す） */
export function appendSetCookieIfAbsent(headers: Headers, name: string, setCookie: string): void {
  if (!hasSetCookie(headers, name)) headers.append("Set-Cookie", setCookie);
}
