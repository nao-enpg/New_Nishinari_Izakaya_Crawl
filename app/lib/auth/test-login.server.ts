// テスト用ログインの口の処理（E2E のビルドだけで使う。経路の app/routes/e2e-login.ts が呼ぶ。
// specs/003-auth-mypage の contracts/test-login.md、research.md R-21、FR-028、tasks.md T045）。
// 経路のファイルに置かないのは、React Router が、経路のファイルの loader・action 以外の export が `.server` のモジュールに依ると、ビルドを止めるため。
// このファイルは、E2E のビルドの経路からだけ読み込まれる（app/routes.ts が足さない環境では、出力に入らない）。目印の値は、経路のファイルが持ち、引数で渡す。
// - 順番: APP_ENV が e2e でない・POST でない → 404。本文が JSON でない・形が違う・marker が渡された目印の値と違う → 400。紐付けとセッションの作成 → 200 か 401 か 500。
// - 応答は workers/session-routes.ts の /auth/session と同じ（200 { redirectTo } とセッション・フラッシュの Cookie、名前の無い新しい人は 401 no_name、D1 の失敗は 500）。
//   成功の応答だけに、ヘッダー x-e2e-marker（目印の値）を付ける。ID トークンの確かめだけを飛ばす。ログの via は e2e。
// - Google アカウントの ID・セッション ID・Cookie は、ログにも応答の本文にも出さない。
import { getLocale } from "~/i18n";
import { buildDetaillessErrorLog, formatErrorLog } from "../../../workers/request-log";
import { buildAuthLog, formatAuthLog, type AuthLogInput } from "./auth-log.server";
import { createLoginSession } from "./login.server";
import { resolveReturnTo } from "./return-to";
import { readSessionCookie } from "./session.server";
import { serializeSessionCookie } from "./session-rules";
import { serializeFlash } from "~/lib/flash.server";

const GOOGLE_SUB_PATTERN = /^[0-9a-z-]{1,64}$/;

export interface E2eLoginOptions {
  appEnv: string;
  /** 目印の値（本文の marker と同じでなければ 400。成功の応答のヘッダー x-e2e-marker に入れる） */
  marker: string;
  db: Pick<D1Database, "prepare" | "batch">;
  now?: () => Date;
  /** type: "auth" の行の出し先（既定は console.log） */
  log?: (line: string) => void;
  /** type: "error" の行の出し先（既定は console.error） */
  logError?: (line: string) => void;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

type Body = { googleSub: string; name: string | null; returnTo?: string };

/** JSON のオブジェクトで、googleSub が決まった形の文字列、name が無いか文字列、marker が目印の値、returnTo が無いか文字列。違えば null */
async function readBody(request: Request, expectedMarker: string): Promise<Body | null> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { googleSub, name, marker, returnTo } = value as Record<string, unknown>;
  if (typeof googleSub !== "string" || !GOOGLE_SUB_PATTERN.test(googleSub)) return null;
  if (name !== undefined && typeof name !== "string") return null;
  if (typeof marker !== "string" || marker !== expectedMarker) return null;
  if (returnTo !== undefined && typeof returnTo !== "string") return null;
  // 名前は前後の空白を除き、空なら無い（null）として渡す（verifyIdToken と同じ扱い）
  const trimmed = name?.trim() ?? "";
  const body: Body = { googleSub, name: trimmed === "" ? null : trimmed };
  if (returnTo !== undefined) body.returnTo = returnTo;
  return body;
}

/** テスト用ログインの POST の処理。404 のときは素の 404 の Response を返す（経路の action が投げる） */
export async function handleE2eLogin(request: Request, options: E2eLoginOptions): Promise<Response> {
  if (options.appEnv !== "e2e" || request.method !== "POST") return new Response(null, { status: 404 });

  const { db, now = () => new Date(), log = console.log, logError = console.error } = options;
  const writeAuth = (input: AuthLogInput) => log(formatAuthLog(buildAuthLog(input)));

  const body = await readBody(request, options.marker);
  if (body === null) return jsonResponse(400, { error: "bad_request" });

  try {
    const result = await createLoginSession({
      db,
      identity: { googleSub: body.googleSub, name: body.name },
      previousSessionId: readSessionCookie(request),
      now: now(),
    });
    if (!result.ok) {
      writeAuth({ event: "login_failed", reason: result.reason, via: "e2e" });
      return jsonResponse(401, { error: result.reason });
    }

    const url = new URL(request.url);
    const response = jsonResponse(200, { redirectTo: resolveReturnTo(body.returnTo, url.origin, getLocale(url)) });
    response.headers.append("Set-Cookie", serializeSessionCookie(result.sessionId));
    response.headers.append("Set-Cookie", serializeFlash({ type: "success", key: "oauth_login_success" }));
    response.headers.set("x-e2e-marker", options.marker);
    writeAuth({ event: "login", newUser: result.newUser, via: "e2e" });
    return response;
  } catch (error) {
    // D1 の失敗など。D1 のエラーの文は Google アカウントの ID などを含みうるので、出さない（名前だけ）
    logError(formatErrorLog(buildDetaillessErrorLog(request, error)));
    return jsonResponse(500, { error: "server_error" });
  }
}
