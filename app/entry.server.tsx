// サーバーでの描画の入口（`react-router reveal entry.server` で作り、次を足した。research.md R-11・S-07、contracts/http.md）。
// - 失敗のログ: React Router の既定（console.error(error)。メッセージに URL のクエリが入る）の代わりに、
//   許可した項目だけの1行（workers/request-log.ts の logError）を出す。handleError と、描画の onError の両方
// - 405 を 404 に: GET・HEAD 以外の要求で、その画面に action が無いと React Router は 405 を返す。
//   現行の Rails はルートが無く 404 なので、それに合わせる（エラーページも 404 の文言。app/components/error-page.tsx）
import type { EntryContext, HandleErrorFunction, RouterContextProvider } from "react-router";
import { ServerRouter } from "react-router";
import { isbot } from "isbot";
import { renderToReadableStream } from "react-dom/server";

import { logError } from "../workers/request-log";

export const streamTimeout = 5_000;

export const handleError: HandleErrorFunction = (error, { request }) => {
  // 利用者が読み込みを止めたときは、失敗ではないので出さない
  if (request.signal.aborted) return;
  logError(request, error);
};

export default async function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
  _loadContext: RouterContextProvider,
) {
  if (responseStatusCode === 405) responseStatusCode = 404;

  // https://httpwg.org/specs/rfc9110.html#HEAD
  if (request.method.toUpperCase() === "HEAD") {
    return new Response(null, {
      status: responseStatusCode,
      headers: responseHeaders,
    });
  }

  let shellRendered = false;
  const userAgent = request.headers.get("user-agent");

  const body = await renderToReadableStream(<ServerRouter context={routerContext} url={request.url} />, {
    signal: AbortSignal.timeout(streamTimeout + 1000),
    onError(error: unknown) {
      responseStatusCode = 500;
      // 最初の描画（shell）の失敗は、React Router が handleError に渡す。ここで出すのは、その後の流し込みの失敗だけ
      if (shellRendered) logError(request, error);
    },
  });
  shellRendered = true;

  // 検索エンジンなどのロボットには、すべてを描き終えてから返す
  // https://react.dev/reference/react-dom/server/renderToPipeableStream#waiting-for-all-content-to-load-for-crawlers-and-static-generation
  if ((userAgent && isbot(userAgent)) || routerContext.isSpaMode) {
    await body.allReady;
  }

  responseHeaders.set("Content-Type", "text/html");
  return new Response(body, {
    headers: responseHeaders,
    status: responseStatusCode,
  });
}
