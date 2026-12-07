// 名前の更新の D1 の文（specs/003-auth-mypage の research.md R-05・R-15、data-model.md の 1、contracts/http.md の「名前の更新」、FR-015・FR-018）。
// 経路のファイル（app/routes/profile.tsx）に置かないのは、React Router が、経路のファイルの loader・action 以外の export が `.server` のモジュールに依ると、ビルドを止めるため。
// 要求の中で Prisma の client を使わない。ログイン中のユーザーの行だけを、1文で更新する。
import { toDbDateTime } from "../db-datetime";

/**
 * ログイン中のユーザー（userId）の name と updated_at を更新する。番号はログイン中のユーザーのもので、フォームの値から読まない（FR-018）。
 * 更新した行があれば true。0 行（ユーザーの行が無い）なら false（呼ぶ側が、未ログインとして誘導する）。
 */
export async function updateProfileName({
  db,
  userId,
  name,
  now,
}: {
  db: Pick<D1Database, "prepare">;
  userId: number;
  name: string;
  now: Date;
}): Promise<boolean> {
  const result = await db
    .prepare(`UPDATE "users" SET "name" = ?1, "updated_at" = ?2 WHERE "id" = ?3`)
    .bind(name, toDbDateTime(now), userId)
    .run();
  return result.meta.changes > 0;
}
