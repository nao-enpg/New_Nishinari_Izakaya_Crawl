// セキュリティヘッダーと HTTPS への転送（specs/001-foundation/contracts/http.md、research.md R-02・R-03・S-04、FR-026）。
// 静的ファイル（public/ とビルドの /assets/）は Worker を通らないので、同じ4つを public/_headers にも書く。

export type AppEnv = Env["APP_ENV"];

/** 現行の Rails と同じ値。React Router などが同じ名前のヘッダーを付けていても、この値で上書きする */
export const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "X-Frame-Options": "SAMEORIGIN",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
} as const;

/** staging だけ、検索エンジンに載せない（S-04） */
const STAGING_HEADERS = { "X-Robots-Tag": "noindex, nofollow" } as const;

/** 応答にセキュリティヘッダーを付ける（元の応答のヘッダーが変えられなくても付けられるよう、複製してから付ける） */
export function withSecurityHeaders(response: Response, appEnv: AppEnv): Response {
  const result = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) result.headers.set(name, value);
  if (appEnv === "staging") {
    for (const [name, value] of Object.entries(STAGING_HEADERS)) result.headers.set(name, value);
  }
  return result;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/**
 * http の要求なら、https の同じパスとクエリへの転送を返す（それ以外は null）。
 * GET・HEAD は 301、それ以外は方法と本文を保つ 308（現行の Rails 7.1 の force_ssl と同じ）。手元の localhost・127.0.0.1 は除く。
 */
export function httpsRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  if (url.protocol !== "http:" || LOCAL_HOSTS.has(url.hostname)) return null;
  url.protocol = "https:";
  const status = request.method === "GET" || request.method === "HEAD" ? 301 : 308;
  return new Response(null, { status, headers: { Location: url.toString() } });
}
