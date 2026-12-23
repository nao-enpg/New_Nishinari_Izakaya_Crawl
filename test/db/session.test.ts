// セッションの読み取り・延長・削除のテスト（specs/003-auth-mypage の contracts/session.md の「セッションの読み取りと延長」、
// research.md R-03・R-04・R-05、data-model.md の 1・2・6、FR-009・FR-021・FR-022、SC-004）。ローカルの D1（合成データ）で確かめる。
// 旧ユーザーは、合成データ（scripts/seed/synthetic.ts。synthetic-user-0001〜0003）を入れて使う。

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { deleteSession, readSession, readSessionCookie } from "../../app/lib/auth/session.server";
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  generateSessionId,
  hashSessionId,
  serializeSessionCookie,
} from "../../app/lib/auth/session-rules";
import { toDbDateTime } from "../../app/lib/db-datetime";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";

const NOW = new Date("2026-12-06T03:00:00.000Z");
const DAY = 86_400_000;
const THIRTY_DAYS_LATER = toDbDateTime(new Date(NOW.getTime() + 30 * DAY));
const LEGACY_NAME = (id: number) => `合成ユーザー${id}`;

type SessionRow = { id_hash: string; user_id: number; created_at: string; expires_at: string };
type Db = Pick<D1Database, "prepare">;

async function sessionRows(): Promise<SessionRow[]> {
  return (await env.DB.prepare(`SELECT * FROM "sessions" ORDER BY "id_hash"`).all<SessionRow>()).results;
}

/** 合成のセッションを直接入れる。期限は「今からの差（ミリ秒）」で決める */
async function insertSession(userId: number, expiresInMs: number): Promise<{ sessionId: string; idHash: string }> {
  const sessionId = generateSessionId();
  const idHash = await hashSessionId(sessionId);
  await env.DB.prepare(`INSERT INTO "sessions" ("id_hash", "user_id", "created_at", "expires_at") VALUES (?, ?, ?, ?)`)
    .bind(idHash, userId, toDbDateTime(NOW), toDbDateTime(new Date(NOW.getTime() + expiresInMs)))
    .run();
  return { sessionId, idHash };
}

function requestWithCookie(value: string | null): Request {
  const headers = new Headers();
  if (value !== null) headers.set("cookie", `_ga=GA1.1.1; ${SESSION_COOKIE_NAME}=${value}; flash=success:x`);
  return new Request("https://example.com/profile?locale=en", { headers });
}

/** DB を包んで、prepare に渡った文を集める（問い合わせの数を数える） */
function countingDb(real: Db = env.DB): { db: Db; statements: string[] } {
  const statements: string[] = [];
  return {
    statements,
    db: {
      prepare: (query: string) => {
        statements.push(query);
        return real.prepare(query);
      },
    },
  };
}

const D1_ERROR_TEXT = "D1_ERROR: SECRET_D1_MESSAGE near synthetic-user-0001 at SECRET_STACK_LINE";

/** 条件に合う文の実行を失敗させる D1（テストだけの差し替え）。ほかの文は本物に渡す */
function failingDb(shouldFail: (query: string) => boolean): Db {
  return {
    prepare: (query: string) => {
      if (!shouldFail(query)) return env.DB.prepare(query);
      const fail = () => Promise.reject(new Error(D1_ERROR_TEXT));
      const statement = { bind: () => statement, first: fail, run: fail, all: fail, raw: fail };
      return statement as unknown as D1PreparedStatement;
    },
  };
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(NOW), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

describe("Cookie が無い・形が違う（D1 に問い合わせない）", () => {
  it("Cookie が無いときは、D1 に問い合わせず、ログインしていない扱いで、Set-Cookie も付けない", async () => {
    const { db, statements } = countingDb();
    const result = await readSession({ db, request: new Request("https://example.com/"), now: NOW });
    expect(result).toEqual({ user: null, setCookie: null });
    expect(statements).toEqual([]);
  });

  it("別の名前の Cookie だけがあるときも「無い」と同じ", async () => {
    const { db, statements } = countingDb();
    const request = new Request("https://example.com/", { headers: { cookie: "session=abc; flash=success:x" } });
    expect(await readSession({ db, request, now: NOW })).toEqual({ user: null, setCookie: null });
    expect(statements).toEqual([]);
  });

  it.each([
    [""],
    ["short"],
    ["a".repeat(42)],
    ["a".repeat(44)],
    ["a".repeat(42) + "="],
    ["a".repeat(42) + "+"],
    ["%41".repeat(15)],
  ])("形が違うとき（%s）は、D1 に問い合わせず、ログインしていない扱いで、Cookie を消す", async (value) => {
    const { db, statements } = countingDb();
    const result = await readSession({ db, request: requestWithCookie(value), now: NOW });
    expect(result).toEqual({ user: null, setCookie: clearSessionCookie() });
    expect(statements).toEqual([]);
  });
});

describe("行が無い・期限切れ・ユーザーが無い（ログインしていない扱いで、Cookie を消す）", () => {
  it("正しい形で行が無いとき: 読む（1文）だけで、null と Cookie を消す", async () => {
    const { db, statements } = countingDb();
    const result = await readSession({ db, request: requestWithCookie(generateSessionId()), now: NOW });
    expect(result).toEqual({ user: null, setCookie: clearSessionCookie() });
    expect(statements).toHaveLength(1);
  });

  it("期限切れ（期限が今以前）のとき: null と Cookie を消す。行は読み取りでは消さない", async () => {
    const past = await insertSession(1, -1000);
    const exactlyNow = await insertSession(1, 0);
    for (const { sessionId } of [past, exactlyNow]) {
      const result = await readSession({ db: env.DB, request: requestWithCookie(sessionId), now: NOW });
      expect(result).toEqual({ user: null, setCookie: clearSessionCookie() });
    }
    expect(await sessionRows()).toHaveLength(2);
  });

  it("ユーザーの行が無いとき: 内部結合（users と JOIN）で行が返らず、null と Cookie を消す", async () => {
    // D1 は外部キーを強制する（止められない。CLAUDE.md）ので、ユーザーの行が無いセッションの行は、テストでも作れない。
    // そこで、読み取りの文が users との内部結合であることと、結合の相手が無くて行が返らないときの扱いを確かめる
    const statements: string[] = [];
    const db: Db = {
      prepare: (query: string) => {
        statements.push(query);
        const statement = { bind: () => statement, first: async () => null };
        return statement as unknown as D1PreparedStatement;
      },
    };
    const result = await readSession({ db, request: requestWithCookie(generateSessionId()), now: NOW });
    expect(result).toEqual({ user: null, setCookie: clearSessionCookie() });
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(/FROM sessions JOIN users ON users\.id = sessions\.user_id/);
    expect(statements[0]).toMatch(/sessions\.expires_at > \?/);
  });
});

describe("有効なセッション", () => {
  it("期限が「今 + 29 日」と同じか後なら、読む（1文）だけで、Set-Cookie は付けず、D1 も変えない", async () => {
    for (const offset of [29 * DAY, 29 * DAY + 1, 30 * DAY]) {
      await env.DB.prepare(`DELETE FROM "sessions"`).run();
      const { sessionId } = await insertSession(2, offset);
      const before = await sessionRows();
      const { db, statements } = countingDb();
      const result = await readSession({ db, request: requestWithCookie(sessionId), now: NOW });
      expect(result, `offset ${offset}`).toEqual({ user: { id: 2, name: LEGACY_NAME(2) }, setCookie: null });
      expect(statements, `offset ${offset}`).toHaveLength(1);
      expect(await sessionRows()).toEqual(before);
    }
  });

  it("期限が「今 + 29 日」より前なら、読む（1文）と延長（1文）をして、同じ ID で Max-Age=2592000 の Cookie を付け直す", async () => {
    const { sessionId, idHash } = await insertSession(3, 29 * DAY - 1);
    const { db, statements } = countingDb();
    const result = await readSession({ db, request: requestWithCookie(sessionId), now: NOW });
    expect(result).toEqual({ user: { id: 3, name: LEGACY_NAME(3) }, setCookie: serializeSessionCookie(sessionId) });
    expect(result.setCookie).toContain("Max-Age=2592000");
    expect(statements).toHaveLength(2);
    const rows = await sessionRows();
    expect(rows).toEqual([{ id_hash: idHash, user_id: 3, created_at: toDbDateTime(NOW), expires_at: THIRTY_DAYS_LATER }]);
  });

  it("延長の後、すぐの次の要求では書かない（書き込みは1日に1回まで）", async () => {
    const { sessionId } = await insertSession(1, 10 * DAY);
    await readSession({ db: env.DB, request: requestWithCookie(sessionId), now: NOW });
    const { db, statements } = countingDb();
    const again = await readSession({ db, request: requestWithCookie(sessionId), now: new Date(NOW.getTime() + 1000) });
    expect(again).toEqual({ user: { id: 1, name: LEGACY_NAME(1) }, setCookie: null });
    expect(statements).toHaveLength(1);
  });

  it("同時の2つの要求でも、延長で行を書き換えるのは1回", async () => {
    const { sessionId, idHash } = await insertSession(1, 5 * DAY);
    // UPDATE の実行結果（変えた行の数）を集める
    const changes: number[] = [];
    const db: Db = {
      prepare: (query: string) => {
        const statement = env.DB.prepare(query);
        if (!/^\s*UPDATE/i.test(query)) return statement;
        return {
          bind: (...values: unknown[]) => {
            const bound = statement.bind(...values);
            return {
              run: async () => {
                const result = await bound.run();
                changes.push(result.meta.changes);
                return result;
              },
            };
          },
        } as unknown as D1PreparedStatement;
      },
    };
    const results = await Promise.all([
      readSession({ db, request: requestWithCookie(sessionId), now: NOW }),
      readSession({ db, request: requestWithCookie(sessionId), now: NOW }),
    ]);
    for (const result of results) expect(result.user).toEqual({ id: 1, name: LEGACY_NAME(1) });
    expect(changes.reduce((sum, n) => sum + n, 0)).toBe(1);
    expect((await sessionRows())[0]).toMatchObject({ id_hash: idHash, expires_at: THIRTY_DAYS_LATER });
  });

  it("延長の書き込みが失敗しても、要求は失敗にならず、ログインしたまま扱い、Cookie は付け直さない", async () => {
    const { sessionId, idHash } = await insertSession(2, 5 * DAY);
    const before = await sessionRows();
    const db = failingDb((query) => /^\s*UPDATE/i.test(query));
    const result = await readSession({ db, request: requestWithCookie(sessionId), now: NOW });
    expect(result).toEqual({ user: { id: 2, name: LEGACY_NAME(2) }, setCookie: null });
    expect(await sessionRows()).toEqual(before);
    expect(before[0]!.id_hash).toBe(idHash);
  });
});

describe("読み取りの文の失敗（D1 の一時の失敗）", () => {
  it("要求を失敗にせず、ログインしていない扱いにし、Cookie は消さない。D1 のエラーの文は、ログに出さない", async () => {
    const { sessionId, idHash } = await insertSession(1, 30 * DAY);
    const lines: string[] = [];
    const db = failingDb((query) => /^\s*SELECT/i.test(query));
    const result = await readSession({
      db,
      request: requestWithCookie(sessionId),
      now: NOW,
      log: (line) => lines.push(line),
    });
    expect(result).toEqual({ user: null, setCookie: null });

    // type: "error" の行が1行。項目は type・path（クエリを除く）・status・name だけ
    expect(lines).toHaveLength(1);
    const log = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(log).toEqual({ type: "error", path: "/profile", status: 500, name: "Error" });

    // D1 のエラーの文・スタック・セッション ID・ハッシュ・Cookie・クエリ・合成の Google アカウントの ID が、1つも出ていない
    for (const secret of [D1_ERROR_TEXT, "SECRET_D1_MESSAGE", "SECRET_STACK_LINE", "synthetic-user-0001", sessionId, idHash, SESSION_COOKIE_NAME, "locale=en"]) {
      expect(lines[0], secret).not.toContain(secret);
    }
    // 行は残っている（次の要求で読み直す）
    expect(await sessionRows()).toHaveLength(1);
  });

  it("文を作る段階（prepare）で投げられても、同じ扱い", async () => {
    const lines: string[] = [];
    const db: Db = {
      prepare: () => {
        throw new Error(D1_ERROR_TEXT);
      },
    };
    const result = await readSession({ db, request: requestWithCookie(generateSessionId()), now: NOW, log: (line) => lines.push(line) });
    expect(result).toEqual({ user: null, setCookie: null });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("SECRET_D1_MESSAGE");
  });
});

describe("ログアウトの削除（FR-009）", () => {
  it("その Cookie のハッシュの行だけを消し、有効なセッションを消したので hadSession は真。ほかのユーザーとほかの端末の行は残る", async () => {
    const target = await insertSession(1, 30 * DAY);
    const otherDevice = await insertSession(1, 30 * DAY);
    const otherUser = await insertSession(2, 30 * DAY);
    const result = await deleteSession({ db: env.DB, sessionId: target.sessionId, now: NOW });
    expect(result).toEqual({ hadSession: true });
    const hashes = (await sessionRows()).map((r) => r.id_hash).sort();
    expect(hashes).toEqual([otherDevice.idHash, otherUser.idHash].sort());
  });

  it("もう無い行・知らない ID は、何も消さず hadSession は偽", async () => {
    const keep = await insertSession(2, 30 * DAY);
    expect(await deleteSession({ db: env.DB, sessionId: generateSessionId(), now: NOW })).toEqual({ hadSession: false });
    expect((await sessionRows()).map((r) => r.id_hash)).toEqual([keep.idHash]);
  });

  it("期限切れの行は消すが、有効なセッションではないので hadSession は偽", async () => {
    const expired = await insertSession(1, -1000);
    const keep = await insertSession(1, 30 * DAY);
    expect(await deleteSession({ db: env.DB, sessionId: expired.sessionId, now: NOW })).toEqual({ hadSession: false });
    expect((await sessionRows()).map((r) => r.id_hash)).toEqual([keep.idHash]);
  });

  it("形が違う ID は、D1 に問い合わせず、hadSession は偽", async () => {
    const { db, statements } = countingDb();
    for (const bad of ["", "short", "a".repeat(44), "a".repeat(42) + "="]) {
      expect(await deleteSession({ db, sessionId: bad, now: NOW })).toEqual({ hadSession: false });
    }
    expect(statements).toEqual([]);
  });
});

describe("Cookie の取り出し（readSessionCookie）", () => {
  it("名前が __Host-session の値を返す（無ければ undefined。ほかの Cookie と並んでいてもよい）", () => {
    const id = generateSessionId();
    expect(readSessionCookie(new Request("https://example.com/", { headers: { cookie: `a=1; ${SESSION_COOKIE_NAME}=${id}; b=2` } }))).toBe(id);
    expect(readSessionCookie(new Request("https://example.com/", { headers: { cookie: "a=1; session=x" } }))).toBeUndefined();
    expect(readSessionCookie(new Request("https://example.com/"))).toBeUndefined();
    // 空の値は「ある」（形が違うものとして扱う）
    expect(readSessionCookie(new Request("https://example.com/", { headers: { cookie: `${SESSION_COOKIE_NAME}=` } }))).toBe("");
  });
});
