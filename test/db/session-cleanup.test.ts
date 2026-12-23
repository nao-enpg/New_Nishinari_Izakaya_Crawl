// 期限切れのセッションの削除のテスト（workers/session-cleanup.ts。specs/003-auth-mypage の contracts/logs-and-jobs.md の「定期の処理」、
// research.md R-20、FR-023、tasks.md T050）。ローカルの D1（合成データ）で確かめる。
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { generateSessionId, hashSessionId } from "../../app/lib/auth/session-rules";
import { toDbDateTime } from "../../app/lib/db-datetime";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";
import { cleanupExpiredSessions, SESSION_CLEANUP_LIMIT } from "../../workers/session-cleanup";

const NOW = new Date("2026-12-06T03:23:00.000Z");
const HOUR = 3_600_000;
const DAY = 86_400_000;

/** 合成のセッションを入れる文。期限は「今からの差（ミリ秒）」。id_hash は合成の値（一意） */
function insertStatement(idHash: string, userId: number, expiresInMs: number): D1PreparedStatement {
  return env.DB.prepare(`INSERT INTO "sessions" ("id_hash", "user_id", "created_at", "expires_at") VALUES (?, ?, ?, ?)`).bind(
    idHash,
    userId,
    toDbDateTime(new Date(NOW.getTime() - 40 * DAY)),
    toDbDateTime(new Date(NOW.getTime() + expiresInMs)),
  );
}

async function remaining(): Promise<string[]> {
  return (await env.DB.prepare(`SELECT "id_hash" FROM "sessions" ORDER BY "id_hash"`).all<{ id_hash: string }>()).results.map((r) => r.id_hash);
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(NOW), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

describe("cleanupExpiredSessions", () => {
  it("期限切れ（期限が今以前）の行だけが消え、期限内の行が残る", async () => {
    const expired = await hashSessionId(generateSessionId());
    const justNow = await hashSessionId(generateSessionId());
    const future = await hashSessionId(generateSessionId());
    const farFuture = await hashSessionId(generateSessionId());
    await env.DB.batch([
      insertStatement(expired, 1, -HOUR),
      insertStatement(justNow, 2, 0), // 期限が今ちょうど（expires_at <= now）
      insertStatement(future, 1, 1000),
      insertStatement(farFuture, 3, 30 * DAY),
    ]);
    const lines: string[] = [];
    const result = await cleanupExpiredSessions({ db: env.DB, now: NOW, log: (line) => lines.push(line) });
    expect(result).toEqual({ ok: true, deleted: 2 });
    expect(await remaining()).toEqual([future, farFuture].sort());
  });

  it("期限切れが無ければ何も消さない（deleted: 0、ok: true）", async () => {
    const future = await hashSessionId(generateSessionId());
    await env.DB.batch([insertStatement(future, 1, DAY)]);
    const lines: string[] = [];
    const result = await cleanupExpiredSessions({ db: env.DB, now: NOW, log: (line) => lines.push(line) });
    expect(result).toEqual({ ok: true, deleted: 0 });
    expect(await remaining()).toEqual([future]);
  });

  it("1回に 1,000 行まで。1,001 行の期限切れで、1,000 行消え、1 行残る。次の回で残りが消える", async () => {
    expect(SESSION_CLEANUP_LIMIT).toBe(1000);
    const statements: D1PreparedStatement[] = [];
    for (let i = 0; i < 1001; i++) {
      // 期限が古い順に消える。最後（一番新しい期限切れ）の1行が残る
      statements.push(insertStatement(`synthetic-hash-${String(i).padStart(4, "0")}`, 1, -2 * HOUR + i * 1000));
    }
    // 100 件ずつ batch に入れる（1回の文の数の上限を避ける）
    for (let i = 0; i < statements.length; i += 100) await env.DB.batch(statements.slice(i, i + 100));

    const first = await cleanupExpiredSessions({ db: env.DB, now: NOW, log: () => {} });
    expect(first).toEqual({ ok: true, deleted: 1000 });
    expect(await remaining()).toEqual(["synthetic-hash-1000"]);

    const second = await cleanupExpiredSessions({ db: env.DB, now: NOW, log: () => {} });
    expect(second).toEqual({ ok: true, deleted: 1 });
    expect(await remaining()).toEqual([]);
  });

  it("D1 に流す文は1つだけ（問い合わせは1回）", async () => {
    const statements: string[] = [];
    const db = {
      prepare: (query: string) => {
        statements.push(query);
        return env.DB.prepare(query);
      },
    } as unknown as D1Database;
    await cleanupExpiredSessions({ db, now: NOW, log: () => {} });
    expect(statements).toEqual([
      `DELETE FROM "sessions" WHERE "id_hash" IN (SELECT "id_hash" FROM "sessions" WHERE "expires_at" <= ?1 ORDER BY "expires_at" LIMIT 1000)`,
    ]);
  });
});

describe("ログの行（job: session-cleanup）", () => {
  it("成功: type・job・ok・deleted・ms の順の1行。ms は clock の差", async () => {
    const expired = await hashSessionId(generateSessionId());
    await env.DB.batch([insertStatement(expired, 1, -HOUR)]);
    const lines: string[] = [];
    const times = [1000, 1042];
    await cleanupExpiredSessions({ db: env.DB, now: NOW, log: (line) => lines.push(line), clock: () => times.shift()! });
    expect(lines).toEqual(['{"type":"scheduled","job":"session-cleanup","ok":true,"deleted":1,"ms":42}']);
  });

  it("D1 の失敗: 例外を投げず、ok: false・deleted: 0。D1 のエラーの文は出ない", async () => {
    const message = "D1_ERROR: SECRET_D1_MESSAGE near synthetic-hash-0001";
    const db = {
      prepare: () => {
        const fail = () => Promise.reject(new Error(message));
        const statement = { bind: () => statement, run: fail, all: fail, first: fail, raw: fail };
        return statement;
      },
    } as unknown as D1Database;
    const lines: string[] = [];
    const times = [10, 25];
    const result = await cleanupExpiredSessions({ db, now: NOW, log: (line) => lines.push(line), clock: () => times.shift()! });
    expect(result).toEqual({ ok: false, deleted: 0 });
    expect(lines).toEqual(['{"type":"scheduled","job":"session-cleanup","ok":false,"deleted":0,"ms":15}']);
    expect(lines.join("\n")).not.toContain("SECRET_D1_MESSAGE");
  });

  it("prepare が同期で投げても、例外を外に出さない", async () => {
    const db = {
      prepare: () => {
        throw new Error("D1_ERROR: SECRET_D1_MESSAGE");
      },
    } as unknown as D1Database;
    const lines: string[] = [];
    const result = await cleanupExpiredSessions({ db, now: NOW, log: (line) => lines.push(line) });
    expect(result).toEqual({ ok: false, deleted: 0 });
    expect(JSON.parse(lines[0]!)).toMatchObject({ type: "scheduled", job: "session-cleanup", ok: false, deleted: 0 });
  });
});
