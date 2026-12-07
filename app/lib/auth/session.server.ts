// セッションの読み取り・延長・削除（specs/003-auth-mypage の contracts/session.md の「セッションの読み取りと延長」、
// research.md R-03・R-04・R-05、data-model.md の 1・2・6、FR-009・FR-021・FR-022）。
//
// - D1 は引数で受け、`env.DB` の文で読み書きする（Prisma は使わない。すべての画面の要求で動くため、CPU の枠を残す。R-05）。日時は toDbDateTime。
// - Cookie が無いときと、形が違うときは、D1 に問い合わせない。形が違えば Cookie を消す。
// - 読み取りの文の失敗（D1 の一時の失敗）は、要求を失敗にせず、ログインしていない扱い（user は null）にする。Cookie は消さない（次の要求で読み直す）。
//   type: "error" の行を1行出すが、D1 のエラーの文（値を含みうる）は出さない（buildDetaillessErrorLog。contracts/logs-and-jobs.md）。
// - 延長の文は条件つき（`AND expires_at < 今 + 29 日`）なので、同時の要求でも書くのは1回。書き込みの失敗は、ログインしたまま扱う（Cookie は付け直さず、次の要求でもう一度延ばす）。
// - セッション ID・ハッシュ・Cookie の値は、ログにも戻り値の user にも入れない。
import { buildDetaillessErrorLog, formatErrorLog } from "../../../workers/request-log";
import { toDbDateTime } from "../db-datetime";
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  hashSessionId,
  isSessionIdFormat,
  needsExtension,
  serializeSessionCookie,
  sessionExpiresAt,
  sessionExtendCutoff,
} from "./session-rules";
import type { SessionUser } from "./user-context";

type Db = Pick<D1Database, "prepare">;

export type ReadSessionInput = {
  db: Db;
  request: Request;
  now: Date;
  /** type: "error" の行の出し先（既定は console.error。テストが差し替えて集める） */
  log?: (line: string) => void;
};

export type ReadSessionResult = {
  /** ログイン中なら { id, name }。そうでなければ null */
  user: SessionUser | null;
  /** 応答に付ける Set-Cookie の値（延長で付け直す／無効なので消す）。無ければ null */
  setCookie: string | null;
};

const READ_SESSION_SQL = `SELECT users.id AS id, users.name AS name, sessions.expires_at AS expires_at
  FROM sessions JOIN users ON users.id = sessions.user_id
  WHERE sessions.id_hash = ? AND sessions.expires_at > ?`;
const EXTEND_SESSION_SQL = `UPDATE sessions SET expires_at = ? WHERE id_hash = ? AND expires_at < ?`;
const DELETE_SESSION_SQL = `DELETE FROM sessions WHERE id_hash = ? RETURNING expires_at`;

/** 要求の Cookie から、セッションの Cookie の値を取り出す。無ければ undefined（空の値は空の文字列。形が違うものとして扱う） */
export function readSessionCookie(request: Request): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE_NAME) return rest.join("=");
  }
  return undefined;
}

/**
 * 要求の Cookie からセッションを読み、必要なら期限を延ばす（root の middleware が毎回呼ぶ）。
 * D1 の失敗では投げない（読み取りは未ログイン、延長はログインしたまま）。
 */
export async function readSession({ db, request, now, log = console.error }: ReadSessionInput): Promise<ReadSessionResult> {
  const sessionId = readSessionCookie(request);
  if (sessionId === undefined) return { user: null, setCookie: null };
  if (!isSessionIdFormat(sessionId)) return { user: null, setCookie: clearSessionCookie() };

  const idHash = await hashSessionId(sessionId);
  let row: { id: number; name: string; expires_at: string } | null;
  try {
    row = await db.prepare(READ_SESSION_SQL).bind(idHash, toDbDateTime(now)).first<{ id: number; name: string; expires_at: string }>();
  } catch (error) {
    log(formatErrorLog(buildDetaillessErrorLog(request, error)));
    return { user: null, setCookie: null };
  }
  if (!row) return { user: null, setCookie: clearSessionCookie() };

  const user: SessionUser = { id: row.id, name: row.name };
  if (!needsExtension(new Date(row.expires_at), now)) return { user, setCookie: null };

  try {
    await db
      .prepare(EXTEND_SESSION_SQL)
      .bind(toDbDateTime(sessionExpiresAt(now)), idHash, toDbDateTime(sessionExtendCutoff(now)))
      .run();
  } catch {
    // 延長の失敗は、ログインしたまま扱う（次の要求でもう一度延ばす）。エラーの文は値を含みうるので、何も出さない
    return { user, setCookie: null };
  }
  return { user, setCookie: serializeSessionCookie(sessionId) };
}

export type DeleteSessionInput = {
  db: Db;
  /** 要求の Cookie の値（セッション ID）。形が違えば D1 に問い合わせない */
  sessionId: string;
  now: Date;
};

/**
 * ログアウト: その Cookie のハッシュの行だけを消す（ほかの行に当たらない。FR-009）。
 * hadSession は、有効な（期限が今より後の）セッションを消したか。期限切れの行は消すが、偽にする。
 * D1 の失敗は、そのまま投げる（呼ぶ側のログアウトの口が決める）。
 */
export async function deleteSession({ db, sessionId, now }: DeleteSessionInput): Promise<{ hadSession: boolean }> {
  if (!isSessionIdFormat(sessionId)) return { hadSession: false };
  const result = await db.prepare(DELETE_SESSION_SQL).bind(await hashSessionId(sessionId)).all<{ expires_at: string }>();
  const row = result.results[0];
  return { hadSession: row !== undefined && row.expires_at > toDbDateTime(now) };
}
