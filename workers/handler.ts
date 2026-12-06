// Worker の入口の処理（specs/001-foundation/contracts/http.md「Worker の入口の順序」、research.md R-02）。
// workers/app.ts から呼ぶ。テストで local・e2e・staging・production を試せるよう、APP_ENV と React Router を引数で受ける。
import { isSameOriginRequest } from "./csrf";
import { buildRequestLog, formatRequestLog, logError } from "./request-log";
import { httpsRedirect, withSecurityHeaders, type AppEnv } from "./security-headers";

export interface HandleRequestOptions {
  appEnv: AppEnv;
  /** React Router（root の middleware → loader → 描画） */
  app: (request: Request) => Promise<Response>;
  /** 要求のログの出し先（既定は console.log） */
  log?: (line: string) => void;
  /** 失敗のログの出し先（既定は console.error） */
  logError?: (line: string) => void;
  now?: () => number;
}

export async function handleRequest(request: Request, options: HandleRequestOptions): Promise<Response> {
  const { appEnv, app, log = console.log, logError: writeError = console.error, now = Date.now } = options;
  const startedAt = now();

  // 1. http なら https へ転送する（GET・HEAD は 301、それ以外は 308）
  let response = httpsRedirect(request);

  if (!response) {
    // 2. /__/auth/* の Google ログインの中継は US1 で足す（specs/003-auth-mypage/contracts/http.md）。中継の応答には、中継先のセキュリティヘッダーを上書きしない（憲法 III）。
    //    今は /__/auth/* も React Router で 404 になる。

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
    // 4. POST /auth/session・POST・DELETE /logout の入口の口（workers/session-routes.ts）は US1 で足す。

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
