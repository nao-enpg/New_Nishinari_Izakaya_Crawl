// Worker の入口の処理（specs/001-foundation/contracts/http.md「Worker の入口の順序」、research.md R-02）。
// workers/app.ts から呼ぶ。テストで local・e2e・staging・production を試せるよう、APP_ENV と React Router を引数で受ける。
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
    // 2. /__/auth/* の Google ログインの中継は F3 で足す。中継の応答には、中継先のセキュリティヘッダーを上書きしない（憲法 III）。
    //    F1 にはこの分岐が無く、/__/auth/* も React Router で 404 になる。
    // CSRF の確認（GET・HEAD 以外で Origin を確かめ、違えば 403。research.md R-17）も F3 でここに足す。その 403 も 4 を通す。

    // 3. React Router に渡す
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

  // 4. セキュリティヘッダーを付け、要求のログを1行出す
  const secured = withSecurityHeaders(response, appEnv);
  log(formatRequestLog(buildRequestLog(request, secured.status, now() - startedAt)));
  return secured;
}
