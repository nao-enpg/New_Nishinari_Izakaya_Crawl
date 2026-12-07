// セッションを作る口（POST /auth/session）と、ログアウトの口（POST・DELETE /logout）。入口（workers/handler.ts）の 4 で、CSRF の確かめの後・React Router の前に呼ぶ
// （specs/003-auth-mypage の contracts/http.md「セッションを作る口」「ログアウト」、research.md R-08・R-14・R-19、FR-008・FR-009・FR-020・FR-021）。
//
// - React Router の経路にしない（GET が 400 の JSON になる、PUT も受ける、root の middleware の Set-Cookie が重なる、のを避けるため）。
//   当たるのは、POST /auth/session（Firebase の設定が3つそろうときだけ）と、POST・DELETE /logout（設定が無くても）。
//   ほかは null を返し、入口が React Router に渡す（404 のエラーページ）。
// - 順番: Content-Type（415）→ 大きさ（413）→ JSON と形（400）→ トークンの確かめ（401・503）→ 紐付けとセッションの作成（401 no_name・500）→ 200。
// - どの応答にも Cache-Control: no-store。応答には理由のコードだけを出し、トークンの中身は出さない。
// - ログは type: "auth" の行（成功・401・503、ログアウト）と、500 のときの type: "error" の行（D1 のエラーの文を出さない詳細の無い行）だけ。
//   400・413・415 では auth の行を出さない。500 では auth の行を出さない。トークン・本文・Google アカウントの ID・セッション ID は出さない。
// - ログアウト: その要求の Cookie のセッションの行だけを消し、Cookie を消して、成功のフラッシュを付け、/?locale=<言語> へ 303 で移す。
//   未ログインでも同じ。D1 の失敗でも応答は同じ（端末の Cookie は消える）で、type: "error" の行を1行出す（auth の行は出さない）。
import { buildAuthLog, formatAuthLog, type AuthLogInput } from "../app/lib/auth/auth-log.server";
import { getSharedKeyStore } from "../app/lib/auth/firebase-keys.server";
import type { FirebaseServerConfig } from "../app/lib/auth/firebase-config.server";
import { createLoginSession } from "../app/lib/auth/login.server";
import { resolveReturnTo, topPath } from "../app/lib/auth/return-to";
import { deleteSession, readSessionCookie } from "../app/lib/auth/session.server";
import { clearSessionCookie, serializeSessionCookie } from "../app/lib/auth/session-rules";
import { IdTokenError, verifyIdToken, type GoogleIdentity } from "../app/lib/auth/verify-id-token.server";
import { serializeFlash } from "../app/lib/flash.server";
import { getLocale } from "../app/i18n";
import { buildDetaillessErrorLog, formatErrorLog } from "./request-log";

export const SESSION_ROUTE_PATH = "/auth/session";
export const LOGOUT_ROUTE_PATH = "/logout";
/** 本文の大きさの上限（バイト） */
export const MAX_BODY_BYTES = 8192;
/** ログインから、セッションを作るまでに許す時間（秒。FR-020） */
export const MAX_AUTH_AGE_SECONDS = 300;

/** ID トークンを確かめる関数。既定は verifyIdToken（Google の公開鍵の置き場を使う） */
export type VerifyToken = (idToken: string, params: { projectId: string; now: Date }) => Promise<GoogleIdentity>;

export interface SessionRouteOptions {
  db: Pick<D1Database, "prepare" | "batch">;
  /** Firebase の設定。3つがそろわなければ null（口は当たらない） */
  firebase: FirebaseServerConfig | null;
  /** トークンの確かめの差し替え（テスト） */
  verify?: VerifyToken;
  now?: () => Date;
  /** type: "auth" の行の出し先（既定は console.log） */
  log?: (line: string) => void;
  /** type: "error" の行の出し先（既定は console.error） */
  logError?: (line: string) => void;
}

const defaultVerify: VerifyToken = (idToken, { projectId, now }) =>
  verifyIdToken(idToken, { projectId, keys: getSharedKeyStore(), now, maxAuthAgeSeconds: MAX_AUTH_AGE_SECONDS });

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function errorResponse(status: number, error: string): Response {
  return jsonResponse(status, { error });
}

/** `application/json`（パラメータは `charset=utf-8` だけ。大文字小文字と、前後の空白は問わない） */
function isJsonContentType(value: string | null): boolean {
  if (value === null) return false;
  const [type, ...params] = value.split(";").map((part) => part.trim());
  if (type!.toLowerCase() !== "application/json") return false;
  return params.every((param) => /^charset=utf-8$/i.test(param));
}

/** 本文を最大 limit バイトまで読む。超えたら読むのを止めて null（Content-Length が無い・偽りのときも守る） */
async function readLimitedBody(request: Request, limit: number): Promise<Uint8Array | null> {
  if (request.body === null) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

type Body = { idToken: string; returnTo?: string };

/** JSON のオブジェクトで、idToken が空でない文字列、returnTo が無いか文字列。ほかのキーは無視する。違えば null */
function parseBody(bytes: Uint8Array): Body | null {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { idToken, returnTo } = value as Record<string, unknown>;
  if (typeof idToken !== "string" || idToken === "") return null;
  if (returnTo !== undefined && typeof returnTo !== "string") return null;
  return returnTo === undefined ? { idToken } : { idToken, returnTo };
}

/**
 * POST・DELETE /logout。その要求の Cookie のセッションの行だけを消す（Cookie が無い・形が違うときは D1 に触らない）。
 * D1 の失敗でも、応答は成功と同じ（端末の Cookie は消える）。
 */
async function handleLogout(request: Request, url: URL, options: SessionRouteOptions): Promise<Response> {
  const { db, now = () => new Date(), log = console.log, logError = console.error } = options;
  let hadSession: boolean | null = false;
  const sessionId = readSessionCookie(request);
  if (sessionId !== undefined) {
    try {
      ({ hadSession } = await deleteSession({ db, sessionId, now: now() }));
    } catch (error) {
      // D1 のエラーの文は Google アカウントの ID・セッション ID などを含みうるので、出さない（名前だけ）
      logError(formatErrorLog(buildDetaillessErrorLog(request, error)));
      hadSession = null;
    }
  }
  if (hadSession !== null) log(formatAuthLog(buildAuthLog({ event: "logout", hadSession })));

  const response = new Response(null, {
    status: 303,
    headers: { Location: topPath(getLocale(url)), "Cache-Control": "no-store" },
  });
  response.headers.append("Set-Cookie", clearSessionCookie());
  response.headers.append("Set-Cookie", serializeFlash({ type: "success", key: "user_sessions_logout_success" }));
  return response;
}

/** POST /auth/session と POST・DELETE /logout。当たらないときは null（入口が React Router に渡す） */
export async function handleSessionRoute(request: Request, options: SessionRouteOptions): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname === LOGOUT_ROUTE_PATH && (request.method === "POST" || request.method === "DELETE")) {
    return handleLogout(request, url, options);
  }
  if (request.method !== "POST" || url.pathname !== SESSION_ROUTE_PATH) return null;
  const { firebase } = options;
  if (firebase === null) return null;

  const { db, verify = defaultVerify, now = () => new Date(), log = console.log, logError = console.error } = options;
  const writeAuth = (input: AuthLogInput) => log(formatAuthLog(buildAuthLog(input)));

  try {
    // 415 → 413 → 400
    if (!isJsonContentType(request.headers.get("content-type"))) return errorResponse(415, "unsupported_media_type");

    const contentLength = request.headers.get("content-length");
    if (contentLength !== null && Number(contentLength) > MAX_BODY_BYTES) return errorResponse(413, "too_large");
    let bytes: Uint8Array | null;
    try {
      bytes = await readLimitedBody(request, MAX_BODY_BYTES);
    } catch {
      return errorResponse(400, "bad_request");
    }
    if (bytes === null) return errorResponse(413, "too_large");
    const body = parseBody(bytes);
    if (body === null) return errorResponse(400, "bad_request");

    // 401・503: トークンの確かめ
    const at = now();
    let identity: GoogleIdentity;
    try {
      identity = await verify(body.idToken, { projectId: firebase.projectId, now: at });
    } catch (error) {
      if (error instanceof IdTokenError) {
        writeAuth({ event: "login_failed", reason: error.code, via: "firebase" });
        return errorResponse(error.code === "keys_unavailable" ? 503 : 401, error.code);
      }
      throw error;
    }

    // 401 no_name・200: 紐付けとセッションの作成
    const result = await createLoginSession({
      db,
      identity: { googleSub: identity.googleSub, name: identity.name },
      previousSessionId: readSessionCookie(request),
      now: at,
    });
    if (!result.ok) {
      writeAuth({ event: "login_failed", reason: result.reason, via: "firebase" });
      return errorResponse(401, result.reason);
    }

    const redirectTo = resolveReturnTo(body.returnTo, url.origin, getLocale(url));
    const response = jsonResponse(200, { redirectTo });
    response.headers.append("Set-Cookie", serializeSessionCookie(result.sessionId));
    response.headers.append("Set-Cookie", serializeFlash({ type: "success", key: "oauth_login_success" }));
    writeAuth({ event: "login", newUser: result.newUser, via: "firebase" });
    return response;
  } catch (error) {
    // D1 の失敗など。D1 のエラーの文は Google アカウントの ID などを含みうるので、出さない（名前だけ）
    logError(formatErrorLog(buildDetaillessErrorLog(request, error)));
    return errorResponse(500, "server_error");
  }
}
