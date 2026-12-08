// フラッシュの middleware（specs/001-foundation/research.md R-08。F1 の root.tsx にあったものを、F3 で移した。specs/003-auth-mypage の research.md R-04）。
// フラッシュの Cookie を読み、同じ応答で消す。next() の応答が flash の Set-Cookie を既に持っていれば（action が成功の知らせを付けたとき）、消す Cookie は足さない。
import { flashContext } from "./flash-context";
import { consumeFlash, FLASH_MESSAGE_KEYS, type Flash } from "./flash.server";
import { appendSetCookieIfAbsent, type ResponseMiddleware } from "./set-cookie.server";

const FLASH_COOKIE_NAME = "flash";

/** allowedKeys は許す文言のキー（本番は辞書の flash.messages。テストは任意のキーを渡す） */
export function createFlashMiddleware({ allowedKeys = FLASH_MESSAGE_KEYS }: { allowedKeys?: readonly string[] } = {}): ResponseMiddleware {
  return async ({ request, context }, next) => {
    const { flash, setCookie } = consumeFlash(request, allowedKeys);
    // 許すキーは、本番では辞書のキー（FlashKey）。テストが渡す任意のキーも、同じ型として context に入れる
    context.set(flashContext, flash as Flash | null);
    const response = await next();
    if (setCookie) appendSetCookieIfAbsent(response.headers, FLASH_COOKIE_NAME, setCookie);
    return response;
  };
}

export const flashMiddleware = createFlashMiddleware();
