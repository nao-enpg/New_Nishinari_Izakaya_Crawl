// セキュリティヘッダーと HTTPS への転送（specs/001-foundation/contracts/http.md、research.md R-02・R-03・S-04、FR-026）。
// 静的ファイル（public/ とビルドの /assets/）は Worker を通らないので、同じ5つを public/_headers にも書く。
// CSP（Content-Security-Policy）は HTML の画面にだけ、要求ごとの nonce を入れて付ける。付けるのは app/entry.server.tsx で、値はここで作る
// （差分台帳 A-003、docs/architecture.md 7 節、Issue #38）。

export type AppEnv = Env["APP_ENV"];

/**
 * 上の4つは現行の Rails と同じ値。Permissions-Policy は A-003 で足した（使う機能は位置情報だけ。自サイトだけに許し、ほかは使わない）。
 * React Router などが同じ名前のヘッダーを付けていても、この値で上書きする
 */
export const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "X-Frame-Options": "SAMEORIGIN",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "geolocation=(self), camera=(), microphone=(), payment=(), usb=()",
} as const;

export const CSP_HEADER = "Content-Security-Policy";

/** 要求ごとの nonce（16 バイトの乱数の base64。CSP の nonce に使える文字だけ） */
export function generateCspNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

/**
 * HTML の画面に付ける CSP（強制。違反の報告の口は作らない。A-003）。手元（local。pnpm dev）は付けない（Vite の HMR のインラインのスクリプトと WebSocket があるため）。
 * - script-src: nonce と 'strict-dynamic'。nonce の付いたスクリプトが足すスクリプト（Maps JS・gtag.js・Firebase の SDK・import()）も通る。
 *   https: は 'strict-dynamic' を知らない古いブラウザ向けの予備（新しいブラウザは無視する）。'unsafe-eval' と blob: は Maps JS の CSP のガイドどおり
 * - style-src: style 属性（React の style、Maps・UI Kit が足すもの）があるので 'unsafe-inline'。Google Fonts の CSS
 * - img-src・connect-src・frame-src・worker-src: Maps JS（UI Kit を含む）と GA4（Tag Manager の CSP のガイド）の通信先。
 *   Firebase の認証の API（identitytoolkit・securetoken など）は *.googleapis.com に入る。ログインの iframe（/__/auth/iframe）は自サイト
 * - GA4 の広告の機能（Google シグナルなど）の通信先（*.g.doubleclick.net、google.co.jp などの国別のドメイン）は入れていない（Nao が決める）
 * - form-action: 自サイトと、問い合わせフォームの送り先（Google フォーム）
 * - frame-ancestors 'self' は X-Frame-Options: SAMEORIGIN と同じ意味
 */
export function buildContentSecurityPolicy(nonce: string, appEnv: AppEnv): string | null {
  if (appEnv === "local") return null;
  const directives: ReadonlyArray<readonly [string, readonly string[]]> = [
    ["default-src", ["'self'"]],
    ["script-src", [`'nonce-${nonce}'`, "'strict-dynamic'", "https:", "'unsafe-eval'", "blob:"]],
    ["style-src", ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"]],
    ["font-src", ["'self'", "https://fonts.gstatic.com"]],
    [
      "img-src",
      [
        "'self'",
        "data:",
        "https://*.googleapis.com",
        "https://*.gstatic.com",
        "https://*.google.com",
        "https://*.googleusercontent.com",
        "https://www.googletagmanager.com",
        "https://*.google-analytics.com",
      ],
    ],
    [
      "connect-src",
      [
        "'self'",
        "data:",
        "blob:",
        "https://*.googleapis.com",
        "https://*.google.com",
        "https://*.gstatic.com",
        "https://www.googletagmanager.com",
        "https://*.google-analytics.com",
        "https://*.analytics.google.com",
      ],
    ],
    ["frame-src", ["'self'", "https://*.google.com", "https://www.googletagmanager.com"]],
    ["worker-src", ["blob:"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'none'"]],
    ["form-action", ["'self'", "https://docs.google.com"]],
    ["frame-ancestors", ["'self'"]],
  ];
  return directives.map(([name, sources]) => `${name} ${sources.join(" ")}`).join("; ");
}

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
