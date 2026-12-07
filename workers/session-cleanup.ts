// 期限切れのセッションの削除（specs/003-auth-mypage の contracts/logs-and-jobs.md の「定期の処理」、research.md R-20、FR-023）。
// workers/app.ts の scheduled が、座標の更新（workers/location-refresh.ts）の後に呼ぶ（同じ Cron。毎時 23 分 UTC）。
//
// - 文は1つ（D1 の問い合わせ1回）。期限が今以前の行を、期限の古い順に 1,000 行まで消す。残りは次の回に消す。
// - 例外を外に投げない。D1 の失敗は `ok: false`・`deleted: 0` で終える（D1 のエラーの文は出さない。F2 と同じ）。
// - ログは1回に1行の JSON（type・job・ok・deleted・ms）。セッションの番号・ID のハッシュ・ユーザーの番号は出さない。
import { toDbDateTime } from "../app/lib/db-datetime";

/** 1回に消す行の上限（SQL の LIMIT と同じ値） */
export const SESSION_CLEANUP_LIMIT = 1000;

const CLEANUP_SQL =
  `DELETE FROM "sessions" WHERE "id_hash" IN (SELECT "id_hash" FROM "sessions" WHERE "expires_at" <= ?1 ORDER BY "expires_at" LIMIT ${SESSION_CLEANUP_LIMIT})`;

/** 1回の処理のログ（contracts/logs-and-jobs.md の `job: "session-cleanup"`。項目の順もこのとおりに出す） */
export type SessionCleanupLog = {
  type: "scheduled";
  job: "session-cleanup";
  ok: boolean;
  deleted: number;
  /** 壁時計のミリ秒 */
  ms: number;
};

export type SessionCleanupInput = {
  db: D1Database;
  now: Date;
  /** 1行のログを出す（既定は console.log） */
  log?: (line: string) => void;
  /** 壁時計（テストで差し替える。既定は Date.now） */
  clock?: () => number;
};

export type SessionCleanupResult = { ok: boolean; deleted: number };

/** 期限切れのセッションを、1回に 1,000 行まで消す。例外を投げない */
export async function cleanupExpiredSessions({ db, now, log = console.log, clock = Date.now }: SessionCleanupInput): Promise<SessionCleanupResult> {
  const startedAt = clock();
  let result: SessionCleanupResult;
  try {
    const run = await db.prepare(CLEANUP_SQL).bind(toDbDateTime(now)).run();
    result = { ok: true, deleted: run.meta.changes ?? 0 };
  } catch {
    // D1 のエラーの文は出さない（ok: false だけ）
    result = { ok: false, deleted: 0 };
  }
  const line: SessionCleanupLog = { type: "scheduled", job: "session-cleanup", ok: result.ok, deleted: result.deleted, ms: clock() - startedAt };
  log(JSON.stringify(line));
  return result;
}
