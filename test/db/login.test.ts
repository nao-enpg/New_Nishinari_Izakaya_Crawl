// 紐付けとセッションの作成のテスト（specs/003-auth-mypage の contracts/session.md の「紐付けとセッションの作成」、
// research.md R-01・R-03・R-05、data-model.md の 6、spec の SC-001）。ローカルの D1（合成データ）で確かめる。
// 旧ユーザーは、合成データ（scripts/seed/synthetic.ts。synthetic-user-0001〜0003）を入れて使う。

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { createLoginSession } from "../../app/lib/auth/login.server";
import { generateSessionId, hashSessionId } from "../../app/lib/auth/session-rules";
import { toDbDateTime } from "../../app/lib/db-datetime";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";

const NOW = new Date("2026-12-06T03:00:00.000Z");
const THIRTY_DAYS_LATER = toDbDateTime(new Date("2027-01-05T03:00:00.000Z"));
const LEGACY = [1, 2, 3].map((n) => ({ id: n, googleSub: `synthetic-user-${String(n).padStart(4, "0")}`, name: `合成ユーザー${n}` }));
const NEW_SUB = "900000000000000001";

type UserRow = { id: number; name: string; google_sub: string };
type SessionRow = { id_hash: string; user_id: number; created_at: string; expires_at: string };

async function users(): Promise<UserRow[]> {
  return (await env.DB.prepare(`SELECT "id", "name", "google_sub" FROM "users" ORDER BY "id"`).all<UserRow>()).results;
}

async function sessions(): Promise<SessionRow[]> {
  return (await env.DB.prepare(`SELECT * FROM "sessions" ORDER BY "created_at", "id_hash"`).all<SessionRow>()).results;
}

async function usersSeq(): Promise<number | null> {
  const row = await env.DB.prepare(`SELECT "seq" FROM "sqlite_sequence" WHERE "name" = 'users'`).first<{ seq: number }>();
  return row?.seq ?? null;
}

/** ほかのユーザーなどの合成のセッションを直接入れる */
async function insertSession(sessionId: string, userId: number): Promise<string> {
  const hash = await hashSessionId(sessionId);
  await env.DB.prepare(`INSERT INTO "sessions" ("id_hash", "user_id", "created_at", "expires_at") VALUES (?, ?, ?, ?)`)
    .bind(hash, userId, toDbDateTime(NOW), THIRTY_DAYS_LATER)
    .run();
  return hash;
}

function login(googleSub: string, name: string | null, previousSessionId?: string | null) {
  return createLoginSession({ db: env.DB, identity: { googleSub, name }, previousSessionId, now: NOW });
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(NOW), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

describe("旧ユーザーのログイン（SC-001）", () => {
  it("3人の旧ユーザーが、それぞれ同じ番号でログインし、名前は変わらず、ユーザーの数も増えない", async () => {
    const before = await users();
    expect(before.map((u) => u.id)).toEqual([1, 2, 3]);
    for (const legacy of LEGACY) {
      // Google の名前が違っていても、D1 の名前は変えない
      const result = await login(legacy.googleSub, `別の名前${legacy.id}`);
      expect(result).toMatchObject({ ok: true, newUser: false });
    }
    expect(await users()).toEqual(before);
    const rows = await sessions();
    expect(rows.map((r) => r.user_id).sort()).toEqual([1, 2, 3]);
  });

  it("名前の無い旧ユーザーはログインできる（名前は D1 のまま）", async () => {
    for (const name of [null, "", "   "]) {
      const result = await login(LEGACY[0]!.googleSub, name);
      expect(result).toMatchObject({ ok: true, newUser: false });
    }
    expect((await users()).find((u) => u.id === 1)!.name).toBe(LEGACY[0]!.name);
    expect((await sessions()).filter((r) => r.user_id === 1)).toHaveLength(3);
  });

  it("既にいる人のログインの前と後で、sqlite_sequence の users の値が変わらない", async () => {
    const before = await usersSeq();
    expect(before).not.toBeNull();
    await login(LEGACY[1]!.googleSub, "誰か");
    await login(LEGACY[1]!.googleSub, null);
    expect(await usersSeq()).toBe(before);
    // 新しい人が来ると、記録の続きの番号になる
    const result = await login(NEW_SUB, "新しい人");
    expect(result).toMatchObject({ ok: true, newUser: true });
    expect((await users()).at(-1)!.id).toBe(before! + 1);
    expect(await usersSeq()).toBe(before! + 1);
  });
});

describe("新しい人のログイン", () => {
  it("新しい番号で作り、名前は Google の名前（前後の空白を除き、50 書記素まで）", async () => {
    const result = await login(NEW_SUB, "  新しい人  ");
    expect(result).toMatchObject({ ok: true, newUser: true });
    const all = await users();
    expect(all).toHaveLength(4);
    expect(all.at(-1)).toEqual({ id: 4, name: "新しい人", google_sub: NEW_SUB });

    const long = await login("900000000000000002", "あ".repeat(60));
    expect(long).toMatchObject({ ok: true, newUser: true });
    expect((await users()).at(-1)!.name).toBe("あ".repeat(50));
  });

  it("名前の無い新しい人は no_name で、ユーザーもセッションも残らない", async () => {
    for (const name of [null, "", "  　 "]) {
      expect(await login(NEW_SUB, name)).toEqual({ ok: false, reason: "no_name" });
    }
    expect(await users()).toHaveLength(3);
    expect(await sessions()).toEqual([]);
    expect(await usersSeq()).toBe(3);
  });

  it("同じ新しい googleSub で2つ同時にログインすると、ユーザーは1人、セッションは2つ、newUser が真なのは片方だけ", async () => {
    const results = await Promise.all([login(NEW_SUB, "新しい人"), login(NEW_SUB, "新しい人")]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && r.newUser)).toHaveLength(1);
    expect((await users()).filter((u) => u.google_sub === NEW_SUB)).toHaveLength(1);
    const rows = await sessions();
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.user_id)).size).toBe(1);
  });
});

describe("セッションの行", () => {
  it("D1 にセッション ID そのものは無く、ハッシュだけがある。期限は今 + 30 日（toDbDateTime の形）", async () => {
    const result = await login(LEGACY[0]!.googleSub, "誰か");
    if (!result.ok) throw new Error("ログインできるはず");
    expect(result.sessionId).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const rows = await sessions();
    expect(rows).toEqual([
      { id_hash: await hashSessionId(result.sessionId), user_id: 1, created_at: toDbDateTime(NOW), expires_at: THIRTY_DAYS_LATER },
    ]);
    // セッション ID は、どのテーブルの、どの列にも入っていない
    const dump = JSON.stringify((await env.DB.batch(["users", "sessions"].map((t) => env.DB.prepare(`SELECT * FROM "${t}"`)))).map((r) => r.results));
    expect(dump).not.toContain(result.sessionId);
  });

  it("ログインのたびに新しいセッション ID になる", async () => {
    const a = await login(LEGACY[0]!.googleSub, null);
    const b = await login(LEGACY[0]!.googleSub, null);
    if (!a.ok || !b.ok) throw new Error("ログインできるはず");
    expect(a.sessionId).not.toBe(b.sessionId);
  });
});

describe("前のセッションの Cookie", () => {
  it("正しい形なら、その行だけが消える（ほかのユーザーとほかの端末の行は残る）", async () => {
    const previous = generateSessionId();
    const otherDevice = generateSessionId();
    const otherUser = generateSessionId();
    const previousHash = await insertSession(previous, 1);
    const otherDeviceHash = await insertSession(otherDevice, 1);
    const otherUserHash = await insertSession(otherUser, 2);

    const result = await login(LEGACY[0]!.googleSub, null, previous);
    if (!result.ok) throw new Error("ログインできるはず");

    const hashes = (await sessions()).map((r) => r.id_hash);
    expect(hashes).not.toContain(previousHash);
    expect(hashes).toEqual(expect.arrayContaining([otherDeviceHash, otherUserHash, await hashSessionId(result.sessionId)]));
    expect(hashes).toHaveLength(3);
  });

  it("形の違う値なら、何も消さない", async () => {
    const keep = await insertSession(generateSessionId(), 1);
    for (const bad of ["", "short", "a".repeat(42), "a".repeat(44), "a".repeat(42) + "=", "あ".repeat(43), keep, null, undefined]) {
      await login(LEGACY[0]!.googleSub, null, bad);
    }
    const hashes = (await sessions()).map((r) => r.id_hash);
    expect(hashes).toContain(keep);
    expect(hashes).toHaveLength(1 + 9);
  });

  it("D1 に無いセッションの Cookie でも、ログインできて、何も消えない", async () => {
    const keep = await insertSession(generateSessionId(), 2);
    const result = await login(LEGACY[0]!.googleSub, null, generateSessionId());
    expect(result.ok).toBe(true);
    expect((await sessions()).map((r) => r.id_hash)).toContain(keep);
    expect(await sessions()).toHaveLength(2);
  });
});

describe("batch() の途中の失敗", () => {
  /** batch に渡す文の最後を、無いテーブルへの文に替えた D1（テストだけの差し替え） */
  function breakLastStatement(): D1Database {
    return {
      prepare: (query: string) => env.DB.prepare(query),
      batch: (statements: D1PreparedStatement[]) =>
        env.DB.batch([...statements.slice(0, -1), env.DB.prepare(`DELETE FROM "no_such_table"`)]),
    } as unknown as D1Database;
  }

  it("途中の文が失敗すると、新しいユーザーもセッションも残らない（番号の記録も進まない）", async () => {
    const seqBefore = await usersSeq();
    const previous = generateSessionId();
    const keep = await insertSession(previous, 1);
    await expect(
      createLoginSession({ db: breakLastStatement(), identity: { googleSub: NEW_SUB, name: "新しい人" }, previousSessionId: previous, now: NOW }),
    ).rejects.toThrow();
    expect(await users()).toHaveLength(3);
    expect((await sessions()).map((r) => r.id_hash)).toEqual([keep]);
    expect(await usersSeq()).toBe(seqBefore);
  });

  it("D1 の失敗は投げる（結果の形にしない）", async () => {
    const db = {
      prepare: (query: string) => env.DB.prepare(query),
      batch: () => Promise.reject(new Error("D1 の一時の失敗")),
    } as unknown as D1Database;
    await expect(createLoginSession({ db, identity: { googleSub: LEGACY[0]!.googleSub, name: null }, now: NOW })).rejects.toThrow();
  });
});
