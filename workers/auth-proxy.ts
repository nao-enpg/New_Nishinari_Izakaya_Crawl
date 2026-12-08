// /__/auth/* を Firebase の authDomain へ中継する（specs/003-auth-mypage の contracts/http.md「中継」、research.md R-18、FR-025）。
// Firebase Hosting 以外でリダイレクト方式のログインを使うため。Safari などの第三者ストレージの制限で、authDomain（*.firebaseapp.com）が
// 別サイト扱いになるのを避ける。試作（poc/staging の auth-proxy.server.ts）を引き継いだ。
//
// 守ること
// - 中継先は設定の authDomain に固定する（要求のホストからは決めない）。パスは /__/auth/ で始まるものだけ。
//   URL の解釈で正規化された後（`..`・`%2e%2e` を解いた後）の pathname を使い、`%2e`・`%2f`・`%5c`・`\` を含むものは中継しない。
// - GET・HEAD だけ。リダイレクトはたどらず、ブラウザへそのまま返す（authDomain 自身への転送だけ、自サイトへ書き換える）。
// - キャッシュしない（Cache-Control: no-store）。Cookie と認証情報を中継先へ送らず、中継先の Set-Cookie も自サイトに付けない。
// - 中継先のセキュリティヘッダーを上書きしない（憲法 III）。無いものだけ足す。Referrer-Policy は no-referrer（憲法 v1.0.3）。
// - 中継の間は、要求のログも失敗のログも出さない（Cloudflare が行に URL をクエリごと付け、クエリに Google の認可の値が入るため）。
//   console を一切呼ばない。例外の中身も持ち回らない。
import { SECURITY_HEADERS, withSecurityHeaders, type AppEnv } from "./security-headers";

export const AUTH_PROXY_PREFIX = "/__/auth/";

/** 中継先への要求の時間切れ（ミリ秒） */
export const AUTH_PROXY_TIMEOUT_MS = 10_000;

/** 中継先へ渡す要求のヘッダー（これ以外は送らない） */
const FORWARD_REQUEST_HEADERS = ["accept", "accept-language", "user-agent", "if-none-match", "if-modified-since"];

/** 中継しない応答のヘッダー */
const DROP_RESPONSE_HEADERS = ["set-cookie", "connection", "keep-alive", "transfer-encoding", "alt-svc"];

/** 中継先に無いときだけ足すヘッダー。Referrer-Policy だけ自サイトのふだんの値でなく no-referrer（憲法 v1.0.3） */
const ADDED_RESPONSE_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["Strict-Transport-Security", SECURITY_HEADERS["Strict-Transport-Security"]],
  ["X-Frame-Options", SECURITY_HEADERS["X-Frame-Options"]],
  ["X-Content-Type-Options", SECURITY_HEADERS["X-Content-Type-Options"]],
  ["Referrer-Policy", "no-referrer"],
];

/** staging だけ、中継先に無いときに足す（F1 の S-04。security-headers.ts と同じ値） */
const STAGING_RESPONSE_HEADERS: ReadonlyArray<readonly [string, string]> = [["X-Robots-Tag", "noindex, nofollow"]];

/**
 * エンコードされた `.`・`/`・`\`（大文字小文字を問わない）と、`\` そのもの。URL の解釈で解かれずに残る形なので、中継しない
 * （URL の解釈は、`%2e` だけの区間や `%2e%2e` の区間と、`\`（`/` に直す）は先に解く。Firebase の口はどれも使わない）
 */
const ENCODED_SEPARATORS = /%2e|%2f|%5c|\\/i;

export type AuthProxyFetcher = (request: Request) => Promise<Response>;

export interface AuthProxyOptions {
  /** 中継先のホスト（FIREBASE_AUTH_DOMAIN） */
  authDomain: string;
  appEnv: AppEnv;
  /** `fetch` の差し替え（テスト）。既定はグローバルの fetch */
  fetcher?: AuthProxyFetcher;
  /** 時間切れ（ミリ秒）。既定は 10 秒 */
  timeoutMs?: number;
}

/** 中継の対象の URL か。解釈（正規化）の後の pathname が /__/auth/ で始まり、エンコードされた区切りを含まない */
export function isAuthProxyRequest(url: URL): boolean {
  return url.pathname.startsWith(AUTH_PROXY_PREFIX) && !ENCODED_SEPARATORS.test(url.pathname);
}

/** 自サイトが作る素の文字の応答（405・502。no-store と、自サイトのセキュリティヘッダー） */
function plainResponse(status: number, text: string, appEnv: AppEnv, extra: Record<string, string> = {}): Response {
  return withSecurityHeaders(
    new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra } }),
    appEnv,
  );
}

/** 時間切れまで待つ。時間が来たら要求を中止して null を返す。fetch が失敗（例外）したときも null（例外の中身は持ち回らない） */
async function fetchWithTimeout(
  fetcher: AuthProxyFetcher,
  buildRequest: (signal: AbortSignal) => Request,
  timeoutMs: number,
): Promise<Response | null> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, timeoutMs);
  });
  const attempt = (async () => {
    try {
      return await fetcher(buildRequest(controller.signal));
    } catch {
      return null;
    }
  })();
  try {
    return await Promise.race([attempt, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function proxyFirebaseAuth(request: Request, options: AuthProxyOptions): Promise<Response> {
  const { authDomain, appEnv, fetcher = (r: Request) => fetch(r), timeoutMs = AUTH_PROXY_TIMEOUT_MS } = options;
  const url = new URL(request.url);

  // 入口が isAuthProxyRequest で外しているが、直接呼ばれても中継先の URL を /__/auth/ の外にしない
  if (!isAuthProxyRequest(url)) return plainResponse(404, "Not Found", appEnv);
  if (request.method !== "GET" && request.method !== "HEAD") {
    return plainResponse(405, "Method Not Allowed", appEnv, { Allow: "GET, HEAD" });
  }

  let upstreamUrl: URL;
  try {
    upstreamUrl = new URL(url.pathname + url.search, `https://${authDomain}`);
  } catch {
    return plainResponse(502, "Bad Gateway", appEnv);
  }
  if (upstreamUrl.protocol !== "https:" || !upstreamUrl.pathname.startsWith(AUTH_PROXY_PREFIX)) {
    return plainResponse(502, "Bad Gateway", appEnv);
  }

  const headers = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }

  const upstream = await fetchWithTimeout(
    fetcher,
    (signal) => new Request(upstreamUrl, { method: request.method, headers, redirect: "manual", signal }),
    timeoutMs,
  );
  if (upstream === null) return plainResponse(502, "Bad Gateway", appEnv);

  const out = new Headers(upstream.headers);
  for (const name of DROP_RESPONSE_HEADERS) out.delete(name);
  out.set("Cache-Control", "no-store");

  // 中継先のセキュリティヘッダーは上書きしない。無いものだけ足す
  const added = appEnv === "staging" ? [...ADDED_RESPONSE_HEADERS, ...STAGING_RESPONSE_HEADERS] : ADDED_RESPONSE_HEADERS;
  for (const [name, value] of added) {
    if (!out.has(name)) out.set(name, value);
  }

  // authDomain 自身（https で host が同じ）への転送だけ、自サイトの同じパスへ向け直す（ブラウザが authDomain へ移らないように）
  const location = upstream.headers.get("location");
  if (location !== null) {
    try {
      const target = new URL(location, upstreamUrl);
      if (target.origin === upstreamUrl.origin) {
        out.set("Location", url.origin + target.pathname + target.search + target.hash);
      }
    } catch {
      // 解釈できない Location はそのまま返す
    }
  }

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: out,
  });
}
