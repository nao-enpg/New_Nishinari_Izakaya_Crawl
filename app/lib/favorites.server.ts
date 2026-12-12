// お気に入りの登録と解除（specs/004-izakaya の research.md R-09、data-model.md の 3「お気に入り」・2「関数の名前と型」、tasks.md T042）。
// 経路のファイル（app/routes/favorites.tsx・favorite.tsx）に置かないのは、React Router が、経路のファイルの loader・action 以外の export が `.server` のモジュールに依ると、
// ビルドを止めるため。
// - 要求の中で Prisma の client を使わない。D1 は `env.DB` の文（prepare().bind()）で読み書きする。`$transaction`・ネストした書き込みは使わない。値は文に埋め込まない
// - 持ち主は、呼ぶ側が渡す userId（ログイン中のユーザー。requireUser の結果）だけ。要求の本文・クエリの値で持ち主を指させない（憲法 III）
// - 登録（addFavorite）: 書き込みは1文だけ（INSERT … SELECT）。`NOT EXISTS` は、既にあるときに番号の記録（sqlite_sequence）を進めないため。
//   同時の要求で `NOT EXISTS` をすり抜けた分は、一意制約（user_id, izakaya_id）の `ON CONFLICT DO NOTHING` が受ける。
//   載せている店（hidden = 0 かつ place_id あり）だけを対象にする。後ろの読み取りが空なら、存在しない店か載せていない店（行は作っていない）
// - 解除（removeFavorite）: 1文（DELETE … RETURNING）。本人の行だけを消す。載せていない店のお気に入りも消せる
// - マイページ（listProfileFavorites。research.md R-10、tasks.md T049）: 1文（読み取り。F5 から、文と値の直し方を分けて書き出し、plans.server.ts の listProfileLists が旅程表の文と1つの batch() にまとめる）。本人の行だけを、載せている店に絞って、作成日時の新しい順に返す。
//   載せていない店の行は出さないが、消さない（店が表示に戻れば出る）
import { toDbDateTime } from "./db-datetime";

type FavoriteIdRow = { id: number };
type FavoriteShopRow = { izakaya_id: number };

/**
 * お気に入りに入れる。入れた（または、既にあった）お気に入りの番号を返す。存在しない店・載せていない店は、行を作らず null。
 * 既にあるときは、行も番号の記録も変えない（何度押しても同じ）。
 */
export async function addFavorite(db: Pick<D1Database, "prepare" | "batch">, userId: number, izakayaId: number, now: Date): Promise<number | null> {
  const [, selected] = await db.batch<FavoriteIdRow>([
    db
      .prepare(
        `INSERT INTO favorites (user_id, izakaya_id, created_at) ` +
          `SELECT ?1, id, ?2 FROM izakayas WHERE id = ?3 AND hidden = 0 AND place_id IS NOT NULL ` +
          `AND NOT EXISTS (SELECT 1 FROM favorites WHERE user_id = ?1 AND izakaya_id = ?3) ` +
          `ON CONFLICT (user_id, izakaya_id) DO NOTHING`,
      )
      .bind(userId, toDbDateTime(now), izakayaId),
    db
      .prepare(
        `SELECT f.id FROM favorites f JOIN izakayas i ON i.id = f.izakaya_id ` +
          `WHERE f.user_id = ?1 AND f.izakaya_id = ?3 AND i.hidden = 0 AND i.place_id IS NOT NULL`,
      )
      // ?2 は読み取りの文では使わない。番号を飛ばすと D1 が引数の数を確かめて失敗するので、挿入の文と同じ並びで渡す
      .bind(userId, toDbDateTime(now), izakayaId),
  ]);
  return selected?.results[0]?.id ?? null;
}

/**
 * お気に入りを外す。消した行の店の番号を返す。行が無い・他人の行（何も消さない）は null。
 * 行を指すユーザーは、渡した userId だけ（他人の番号では何も消えない）。
 */
export async function removeFavorite(db: Pick<D1Database, "prepare">, userId: number, favoriteId: number): Promise<number | null> {
  const result = await db
    .prepare(`DELETE FROM favorites WHERE id = ?1 AND user_id = ?2 RETURNING izakaya_id`)
    .bind(favoriteId, userId)
    .all<FavoriteShopRow>();
  return result.results[0]?.izakaya_id ?? null;
}

/** マイページに出すお気に入りの1行（data-model.md の 4 `ProfileData` の favorites） */
export type ProfileFavorite = { favoriteId: number; id: number; name: string; placeId: string };

export type ProfileFavoriteRow = { favorite_id: number; id: number; name: string; place_id: string };

/**
 * マイページのお気に入りの読み取りの文（まだ流さない）。マイページの旅程表の文と1つの batch() にまとめるため（F5 の listProfileLists。specs/005-plans の data-model.md の 3）、
 * 文と値の直し方（toProfileFavorites）に分けてある。行を指すユーザーは、渡した userId だけ。
 */
export function listProfileFavoritesStatement(db: Pick<D1Database, "prepare">, userId: number): D1PreparedStatement {
  return db
    .prepare(
      `SELECT f.id AS favorite_id, i.id, i.name, i.place_id FROM favorites f JOIN izakayas i ON i.id = f.izakaya_id ` +
        `WHERE f.user_id = ?1 AND i.hidden = 0 AND i.place_id IS NOT NULL ORDER BY f.created_at DESC, f.id DESC`,
    )
    .bind(userId);
}

/** お気に入りの文の行を、マイページの値に直す */
export function toProfileFavorites(rows: readonly ProfileFavoriteRow[]): ProfileFavorite[] {
  return rows.map((row) => ({ favoriteId: row.favorite_id, id: row.id, name: row.name, placeId: row.place_id }));
}

/**
 * ログイン中のユーザーのお気に入りを、入れた日時の新しい順（同じなら番号の大きい順）に返す。
 * 載せている店（hidden = 0 かつ place_id あり）だけ。行を指すユーザーは、渡した userId だけ。
 *
 * アプリの画面からは使わない（マイページは listProfileFavoritesStatement を plans.server.ts の listProfileLists で1つの batch() にまとめる）。
 * テスト（test/db/profile-favorites.test.ts・profile-plans.test.ts）が、まとめた読み取りの結果とこの単独の読み取りを比べるために残している。消さない。
 */
export async function listProfileFavorites(db: Pick<D1Database, "prepare">, userId: number): Promise<ProfileFavorite[]> {
  const result = await listProfileFavoritesStatement(db, userId).all<ProfileFavoriteRow>();
  return toProfileFavorites(result.results);
}
