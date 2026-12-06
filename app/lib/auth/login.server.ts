// 紐付けとセッションの作成（specs/003-auth-mypage の contracts/session.md の「紐付けとセッションの作成」、
// research.md R-01・R-03・R-05、data-model.md の sessions と 6、FR-002・FR-003・FR-005、SC-001）。
//
// - 紐付けは Google アカウントの ID（users.google_sub）だけで行う。旧ユーザーは同じ番号でログインし、名前は変えない。
// - ユーザーの作成・セッションの作成・前のセッションの削除を、1つの env.DB.batch() で流す（D1 の batch は1つのまとまりで、途中で失敗すると巻き戻る）。
//   Prisma は使わない（$transaction とネストした書き込みは、D1 では原子的でないため。CLAUDE.md、憲法 II）。
// - 新しいユーザーの文は WHERE NOT EXISTS 付き。既にいる人のログインでは行を作らず、AUTOINCREMENT の番号の記録も進めない。
// - 名前が無い（空白だけを含む）ときは、ユーザーの文を除く。旧ユーザーはログインでき、新しい人は sessions の文が 0 行になって no_name。
// - セッション ID は D1 に入れない（入れるのは SHA-256 のハッシュだけ。R-03）。
// - D1 の失敗はそのまま投げる（呼ぶ側の /auth/session が 500 にする）。ログは出さない（値を含みうるため。contracts/logs-and-jobs.md）。

import { toDbDateTime } from "~/lib/db-datetime";

import { nameFromGoogle } from "./name-rules";
import { generateSessionId, hashSessionId, isSessionIdFormat, sessionExpiresAt } from "./session-rules";

export type LoginIdentity = {
  /** Google アカウントの ID（確かめた ID トークンか、テスト用ログインから） */
  googleSub: string;
  /** Google の名前。無ければ null（新しいユーザーの名前にだけ使う） */
  name: string | null;
};

export type LoginInput = {
  db: Pick<D1Database, "prepare" | "batch">;
  identity: LoginIdentity;
  /** ログインの前のセッションの Cookie の値（あれば）。正しい形のときだけ、その行を消す */
  previousSessionId?: string | null;
  now: Date;
};

export type LoginResult = { ok: true; sessionId: string; newUser: boolean } | { ok: false; reason: "no_name" };

/** 紐付けてセッションを作る。新しい人で名前が無いときは { ok: false, reason: "no_name" }（何も残らない） */
export async function createLoginSession(input: LoginInput): Promise<LoginResult> {
  const { db, identity, previousSessionId, now } = input;
  const sessionId = generateSessionId();
  const idHash = await hashSessionId(sessionId);
  const nowText = toDbDateTime(now);
  const name = nameFromGoogle(identity.name);

  const statements: D1PreparedStatement[] = [];
  let userStatementIndex = -1;
  if (name !== null) {
    userStatementIndex = statements.length;
    statements.push(
      db
        .prepare(
          `INSERT INTO "users" ("name", "google_sub", "created_at", "updated_at")
           SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM "users" WHERE "google_sub" = ?)
           ON CONFLICT ("google_sub") DO NOTHING`,
        )
        .bind(name, identity.googleSub, nowText, nowText, identity.googleSub),
    );
  }
  const sessionStatementIndex = statements.length;
  statements.push(
    db
      .prepare(
        `INSERT INTO "sessions" ("id_hash", "user_id", "created_at", "expires_at")
         SELECT ?, "id", ?, ? FROM "users" WHERE "google_sub" = ?`,
      )
      .bind(idHash, nowText, toDbDateTime(sessionExpiresAt(now)), identity.googleSub),
  );
  if (isSessionIdFormat(previousSessionId)) {
    statements.push(db.prepare(`DELETE FROM "sessions" WHERE "id_hash" = ?`).bind(await hashSessionId(previousSessionId)));
  }

  const results = await db.batch(statements);

  if (results[sessionStatementIndex]!.meta.changes !== 1) return { ok: false, reason: "no_name" };
  const newUser = userStatementIndex >= 0 && results[userStatementIndex]!.meta.changes === 1;
  return { ok: true, sessionId, newUser };
}
