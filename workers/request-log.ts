// 要求のログと失敗のログ（specs/001-foundation/contracts/http.md「要求のログ」、data-model.md の RequestLog・ErrorLog、research.md S-07）。
// Cloudflare の自動の要求のログ（invocation logs）は切ってあり（wrangler.jsonc）、ここで許可した項目だけを1行の JSON で出す。
// 出しては **いけない** もの（憲法 III）: クエリ、要求と応答のヘッダー（Cookie・Authorization を含む）、本文、IP アドレス、
// 利用者の緯度経度、メールアドレス、Google アカウントの ID、セッション ID、ID トークン。項目を足すときは plan で確かめる。
import { isRouteErrorResponse } from "react-router";

import { getLocale, type Locale } from "../app/i18n";

export interface RequestLog {
  type: "request";
  method: string;
  /** クエリと # を除く */
  path: string;
  locale: Locale;
  status: number;
  /** 壁時計のミリ秒（入出力の待ちを含む。CPU 時間ではない） */
  ms: number;
  colo?: string;
  country?: string;
}

export interface ErrorLog {
  type: "error";
  /** クエリと # を除く */
  path: string;
  status: number;
  name?: string;
  /** `?` から後ろを `?…` に伏せる */
  message?: string;
  /** `?` から後ろを `?…` に伏せる */
  stack?: string;
}

export function buildRequestLog(request: Request, status: number, ms: number): RequestLog {
  const url = new URL(request.url);
  const log: RequestLog = {
    type: "request",
    method: request.method,
    path: url.pathname,
    locale: getLocale(url),
    status,
    ms: Math.round(ms),
  };
  const cf = request.cf as { colo?: unknown; country?: unknown } | undefined;
  if (typeof cf?.colo === "string") log.colo = cf.colo;
  if (typeof cf?.country === "string") log.country = cf.country;
  return log;
}

export function formatRequestLog(log: RequestLog): string {
  return JSON.stringify(log);
}

/** 文の中の `?` から後ろ（空白・引用符・改行の前まで）を `?…` に伏せる。URL のクエリをログに残さないため */
export function maskQuery(text: string): string {
  return text.replace(/\?[^\s"'`]*/g, "?…");
}

/**
 * 失敗のログ。React Router の内部のエラー（500 など。isRouteErrorResponse）はメッセージに URL のクエリが入るので、状態コードだけを出す。
 * それ以外は、エラーの名前・メッセージ・スタックも出し、クエリを伏せる。
 */
export function buildErrorLog(request: Request, error: unknown, status = 500): ErrorLog {
  const path = new URL(request.url).pathname;
  if (isRouteErrorResponse(error)) return { type: "error", path, status: error.status };
  if (error instanceof Error) {
    const log: ErrorLog = { type: "error", path, status, name: error.name, message: maskQuery(error.message) };
    if (error.stack) log.stack = maskQuery(error.stack);
    return log;
  }
  return { type: "error", path, status, name: typeof error };
}

/**
 * 詳細を持たない失敗のログ。D1 の失敗のように、エラーの文（message・stack）に値（Google アカウントの ID など）を含みうるときに使う。
 * 出すのは type・path（クエリを除く）・status・name だけ。message と stack は出さない（specs/003-auth-mypage の contracts/logs-and-jobs.md）。
 * status は 500 だが、これは「サーバーの失敗」の分類で、要求の応答そのものは続く（例: セッションの読み取りの失敗でも、画面は未ログインとして返る）。
 */
export function buildDetaillessErrorLog(request: Request, error: unknown, status = 500): ErrorLog {
  return {
    type: "error",
    path: new URL(request.url).pathname,
    status,
    name: error instanceof Error ? error.name : typeof error,
  };
}

export function formatErrorLog(log: ErrorLog): string {
  return JSON.stringify(log);
}

/**
 * React Router が、他のオリジンからの POST などを拒むときに投げる失敗の文言の一部（8.5.3 の lib/actions.ts の
 * throwIfPotentialCSRFAttack。応答は 400 の素の文字）。F3 からは、入口の CSRF の確かめ（workers/csrf.ts。403）が
 * React Router より前に止めるので、ふつうはここに届かない。画面の経路の二重の守りとして残してあるので、
 * 届いたときの判定（要求の側の誤りで、失敗のログを出さない）も残す（S-02）。
 * 版を上げて文言が変わると、サーバーの失敗として出るだけで、害は無い
 */
const REJECTED_ACTION_MESSAGE = "`origin` header";

/** サーバーの失敗か。React Router の 4xx（405 など）と、他のオリジンからの POST の拒否は、要求の側の誤りなので違う */
export function isServerFailure(error: unknown): boolean {
  if (isRouteErrorResponse(error)) return error.status >= 500;
  if (error instanceof Error && error.message.includes(REJECTED_ACTION_MESSAGE)) return false;
  return true;
}

/**
 * 失敗のログを1行出す（app/entry.server.tsx の handleError と、Worker の入口が使う）。
 * サーバーの失敗だけを出す（それ以外の状態コードは、要求のログの行に残る）
 */
export function logError(request: Request, error: unknown, write: (line: string) => void = console.error): void {
  if (!isServerFailure(error)) return;
  write(formatErrorLog(buildErrorLog(request, error)));
}
