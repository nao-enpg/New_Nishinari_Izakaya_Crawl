// Worker の入口の処理（specs/001-foundation/contracts/http.md「Worker の入口の順序」、research.md R-02）。
// workers/app.ts から呼ぶ。テストで local・e2e・staging・production を試せるよう、APP_ENV と React Router を引数で受ける。
import { readFirebaseConfig, type FirebaseEnv } from "../app/lib/auth/firebase-config.server";
import { isAuthProxyRequest, proxyFirebaseAuth } from "./auth-proxy";
import { isSameOriginRequest } from "./csrf";
import { stripLocationParams } from "./legacy-location";
import { buildDetaillessErrorLog, buildRequestLog, formatErrorLog, formatRequestLog, logError } from "./request-log";
import { httpsRedirect, withSecurityHeaders, type AppEnv } from "./security-headers";
import { handleSessionRoute, type SessionRouteOptions } from "./session-routes";

export interface HandleRequestOptions {
  appEnv: AppEnv;
  /** 入口の口（セッションを作る口）が使う D1 と、中継・入口の口が使う Firebase の設定（3つがそろわなければ、どちらも無効） */
  env: { DB: D1Database } & FirebaseEnv;
  /** React Router（root の middleware → loader → 描画） */
  app: (request: Request) => Promise<Response>;
  /** 要求のログの出し先（既定は console.log） */
  log?: (line: string) => void;
  /** 失敗のログの出し先（既定は console.error） */
  logError?: (line: string) => void;
  now?: () => number;
  /** セッションを作る口の差し替え（テスト）。確かめの関数と時刻 */
  sessionRoute?: Pick<SessionRouteOptions, "verify" | "now">;
}

export async function handleRequest(request: Request, options: HandleRequestOptions): Promise<Response> {
  const { appEnv, app, env, log = console.log, logError: writeError = console.error, now = Date.now, sessionRoute } = options;
  const startedAt = now();

  const firebase = readFirebaseConfig(env);
  // 2 で中継する要求か（Firebase の設定が3つそろい、中継の形のパス）。0 と 2 で同じ判定を使う
  const relayed = firebase !== null && isAuthProxyRequest(new URL(request.url));

  // 0. URL の lat・lng を外す（どのパスでも。実際に中継する /__/auth/ の要求だけを除く。workers/legacy-location.ts、specs/004-izakaya の research.md R-13、
  //    spec の FR-023、C-015、T071）。当たれば、セキュリティヘッダーを付けた 302 をそのまま返す。要求のログの行も失敗のログも出さない（座標の付いた URL を Workers Logs に残さない）。
  //    HTTPS への転送（1）より前に置く（http の要求も、ログの行を出さずに同じスキームのまま移す。移った先が 1 で転送される）
  const stripped = relayed ? null : stripLocationParams(request);
  if (stripped) return withSecurityHeaders(stripped, appEnv);

  // 1. http なら https へ転送する（GET・HEAD は 301、それ以外は 308）
  let response = httpsRedirect(request);

  if (!response) {
    // 2. /__/auth/* の Google ログインの中継（Firebase の設定が3つそろうときだけ。workers/auth-proxy.ts、research.md R-18）。
    //    中継の応答はここで返し、6 を通さない（中継先のセキュリティヘッダーを自サイトの値で上書きしない。憲法 III）。
    //    要求のログも失敗のログも出さない（URL のクエリに Google の認可の値が入るため）。設定が無い環境や、エンコードされた区切りを含むパスは、React Router に渡る（404）。
    if (relayed) {
      return proxyFirebaseAuth(request, { authDomain: firebase.authDomain, appEnv });
    }

    // 3. CSRF の確かめ。GET・HEAD 以外は Origin（無ければ Sec-Fetch-Site）が同じオリジンでなければ 403。
    //    ルートの有無や .data の URL に関わらず、React Router にも D1 にも届かない（research.md R-17、S-02）。403 も 6 を通す。
    if (!isSameOriginRequest(request)) {
      response = new Response("Forbidden", {
        status: 403,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }
  }

  if (!response) {
    // 4. 入口の口（workers/session-routes.ts）。POST /auth/session（Firebase の設定があるとき）と、POST・DELETE /logout（設定が無くても）。
    //    当たらなければ null で、5 に渡す（GET /logout などは経路が無く、404 のエラーページ）。
    //    応答は 6 を通す。root の middleware は通らない（Cookie を重ねない）。
    //    口の中で失敗を捕まえているが、想定外の例外が出ても、D1 のエラーの文を出さない行（buildDetaillessErrorLog）で 500 にする。
    try {
      response = await handleSessionRoute(request, {
        db: env.DB,
        firebase,
        verify: sessionRoute?.verify,
        now: sessionRoute?.now,
        log,
        logError: writeError,
      });
    } catch (error) {
      writeError(formatErrorLog(buildDetaillessErrorLog(request, error)));
      response = new Response("Internal Server Error", {
        status: 500,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }
  }

  if (!response) {
    // 5. React Router に渡す
    try {
      response = await app(request);
    } catch (error) {
      logError(request, error, writeError);
      response = new Response("Internal Server Error", {
        status: 500,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }
  }

  // 6. セキュリティヘッダーを付け、要求のログを1行出す
  const secured = withSecurityHeaders(response, appEnv);
  log(formatRequestLog(buildRequestLog(request, secured.status, now() - startedAt)));
  return secured;
}
