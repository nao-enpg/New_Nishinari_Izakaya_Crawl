// チェックインの文（specs/024-izakaya-checkins の data-model.md の 3.1・3.2、research.md R-04・R-05・R-09）。
// - 要求の中では Prisma の client を使わず、env.DB の文を使う。値はすべて prepare().bind() で渡す（?1 から飛ばさずに番号を振る）
// - 書く文は1つ（batch() の2〜4つ目は読むだけ）。条件（載せている店・有効な座標・1日の上限・1店1日1回）はすべて書く文の中に持つ
//   （読んでから書く形にしない。D1 は文を1つずつ流すので、1つの文の中の数え上げと書き込みの間にほかの書き込みは入らない）
// - 座標の有効（取得から 30 日より新しい）は、izakaya-rules.ts の locationExpiryCutoff と同じ境で、文字の大小で比べる
//   （location_fetched_at はどこから書いても toDbDateTime の形。db-datetime.ts）
// - 回数の文は本人の行だけを数え、番号・作った日時・ほかの人の値を選ばない（FR-018、R-09）
// - D1 の失敗（例外）は捕まえずに投げる。ここではログを書かない（店の番号・ユーザーの番号・日付をログに出さない。FR-022）
import { CHECKIN_DAILY_LIMIT, visitDayJst } from "./checkins/rules";
import { toDbDateTime } from "./db-datetime";
import { locationExpiryCutoff } from "./izakaya-rules";

/** 書く文（?1 ユーザー、?2 店、?3 朝5時区切りの日付、?4 作った日時、?5 座標の有効の境、?6 1日の上限） */
const INSERT_SQL =
  `INSERT INTO izakaya_checkins (izakaya_id, user_id, visit_day, created_at) ` +
  `SELECT i.id, ?1, ?3, ?4 FROM izakayas i ` +
  `WHERE i.id = ?2 AND i.hidden = 0 AND i.place_id IS NOT NULL ` +
  `AND i.lat IS NOT NULL AND i.lng IS NOT NULL AND i.location_fetched_at IS NOT NULL AND i.location_fetched_at > ?5 ` +
  `AND (SELECT COUNT(*) FROM izakaya_checkins WHERE user_id = ?1 AND visit_day = ?3) < ?6 ` +
  `ON CONFLICT (user_id, izakaya_id, visit_day) DO NOTHING RETURNING id`;

/** その日もう済みか（?1 ユーザー、?2 店、?3 日付） */
const DONE_SQL = `SELECT 1 AS done FROM izakaya_checkins WHERE user_id = ?1 AND izakaya_id = ?2 AND visit_day = ?3`;

/** 載せている店か・座標が有効か（?1 店、?2 座標の有効の境）。載せていなければ行が無い */
const SHOP_SQL =
  `SELECT (lat IS NOT NULL AND lng IS NOT NULL AND location_fetched_at IS NOT NULL AND location_fetched_at > ?2) AS located ` +
  `FROM izakayas WHERE id = ?1 AND hidden = 0 AND place_id IS NOT NULL`;

/** 本人のこの店の回数と最後の日（?1 ユーザー、?2 店） */
const TOTALS_SQL = `SELECT COUNT(*) AS n, MAX(visit_day) AS last_day FROM izakaya_checkins WHERE user_id = ?1 AND izakaya_id = ?2`;

/** 本人の店ごとの回数（一覧・マイページ。?1 ユーザー） */
const COUNTS_SQL = `SELECT izakaya_id, COUNT(*) AS n FROM izakaya_checkins WHERE user_id = ?1 GROUP BY izakaya_id`;

/** 本人のこの店の回数・最後の日・今日の有無（詳細。?1 ユーザー、?2 店、?3 今日〈朝5時区切り〉） */
const VISIT_SQL =
  `SELECT COUNT(*) AS n, MAX(visit_day) AS last_day, COALESCE(SUM(visit_day = ?3), 0) AS today ` +
  `FROM izakaya_checkins WHERE user_id = ?1 AND izakaya_id = ?2`;

/** チェックインの結果（data-model.md の 3.2）。作った・済みのときだけ、本人のこの店の回数と最後の日を付ける */
export type CreateCheckinResult =
  | { outcome: "created" | "already"; visits: { count: number; lastDay: string } }
  | { outcome: "not_found" | "no_location" | "limited" };

export type CreateCheckinInput = { userId: number; izakayaId: number; now: Date };

/**
 * チェックインする（data-model.md の 3.2）。batch() の1回（書く文1つと読む文3つ）。
 * 結果の分け方: 書けた → created。書けず、その日もう済み → already（上限より先。座標が切れていても済みは済み）。
 * 載せていない・無い店 → not_found。座標が無い・切れた → no_location。残りは1日の上限 → limited
 */
export async function createCheckin(db: Pick<D1Database, "prepare" | "batch">, input: CreateCheckinInput): Promise<CreateCheckinResult> {
  const day = visitDayJst(input.now);
  const cutoff = toDbDateTime(locationExpiryCutoff(input.now));
  const [insertResult, doneResult, shopResult, totalsResult] = await db.batch([
    db.prepare(INSERT_SQL).bind(input.userId, input.izakayaId, day, toDbDateTime(input.now), cutoff, CHECKIN_DAILY_LIMIT),
    db.prepare(DONE_SQL).bind(input.userId, input.izakayaId, day),
    db.prepare(SHOP_SQL).bind(input.izakayaId, cutoff),
    db.prepare(TOTALS_SQL).bind(input.userId, input.izakayaId),
  ]);
  const totals = (totalsResult!.results as { n: number; last_day: string | null }[])[0];
  const visits = { count: totals?.n ?? 0, lastDay: totals?.last_day ?? day };
  if (insertResult!.results.length > 0) return { outcome: "created", visits };
  if (doneResult!.results.length > 0) return { outcome: "already", visits };
  const shop = (shopResult!.results as { located: number }[])[0];
  if (shop === undefined) return { outcome: "not_found" };
  if (!shop.located) return { outcome: "no_location" };
  return { outcome: "limited" };
}

/** 本人の店ごとの回数の文（一覧・マイページ。data-model.md の 3.1）。ログイン中だけ、それぞれの読み取りの batch() に足す */
export function checkinCountsStatement(db: Pick<D1Database, "prepare">, userId: number): D1PreparedStatement {
  return db.prepare(COUNTS_SQL).bind(userId);
}

/** 店ごとの回数の結果を、店の番号 → 回数にする（1回以上の店だけ。only を渡したら、その店だけに絞る〈画面に出す店だけを返す〉） */
export function toVisitCounts(result: D1Result, only?: ReadonlySet<number>): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const row of result.results as { izakaya_id: number; n: number }[]) {
    if (row.n > 0 && (only === undefined || only.has(row.izakaya_id))) counts[row.izakaya_id] = row.n;
  }
  return counts;
}

/** 本人のこの店の回数の文（詳細。data-model.md の 3.1）。today は loader が取った今の時刻の visitDayJst */
export function checkinVisitStatement(db: Pick<D1Database, "prepare">, userId: number, izakayaId: number, today: string): D1PreparedStatement {
  return db.prepare(VISIT_SQL).bind(userId, izakayaId, today);
}

/** 詳細の回数の値（0回なら最後の日は null） */
export type VisitSummary = { count: number; lastDay: string | null; today: boolean };

/** 詳細の回数の結果を値にする */
export function toVisitSummary(result: D1Result): VisitSummary {
  const row = (result.results as { n: number; last_day: string | null; today: number }[])[0];
  if (row === undefined || row.n === 0) return { count: 0, lastDay: null, today: false };
  return { count: row.n, lastDay: row.last_day, today: row.today > 0 };
}
