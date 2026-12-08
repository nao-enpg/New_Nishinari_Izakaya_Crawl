// root の middleware（セッション。specs/003-auth-mypage の research.md R-04、contracts/session.md の「セッションの読み取りと延長」、contracts/http.md の「ログイン中の応答のキャッシュ」）。
// - 要求ごとに Cookie からセッションを読み（readSession）、ログイン中のユーザーを userContext に入れる
// - 延長で付け直す Cookie と、無効なセッションを消す Cookie を、next() の後の応答に足す。応答が同じ名前の Set-Cookie を既に持っていれば足さない
// - ログイン中の応答（画面・.data・転送）に `Cache-Control: private, no-store` を付ける（既に付いていれば変えない）。ログインしていない訪問者の応答は F1 のまま
// ログインとログアウトは入口の口（workers/）で扱い、この middleware を通らない。
// D1・時刻・ログの出し先は差し替えられる（テスト）。既定は `cloudflare:workers` の env.DB・今の時刻・console.error。
import { env } from "cloudflare:workers";

import { appendSetCookieIfAbsent, type ResponseMiddleware } from "../set-cookie.server";
import { readSession } from "./session.server";
import { SESSION_COOKIE_NAME } from "./session-rules";
import { userContext } from "./user-context";

export type SessionMiddlewareDeps = {
  getDb?: () => Pick<D1Database, "prepare">;
  now?: () => Date;
  log?: (line: string) => void;
};

export function createSessionMiddleware({
  getDb = () => env.DB,
  now = () => new Date(),
  log,
}: SessionMiddlewareDeps = {}): ResponseMiddleware {
  return async ({ request, context }, next) => {
    const { user, setCookie } = await readSession({ db: getDb(), request, now: now(), log });
    context.set(userContext, user);
    const response = await next();
    if (setCookie) appendSetCookieIfAbsent(response.headers, SESSION_COOKIE_NAME, setCookie);
    if (user && !response.headers.has("Cache-Control")) response.headers.set("Cache-Control", "private, no-store");
    return response;
  };
}

export const sessionMiddleware = createSessionMiddleware();
