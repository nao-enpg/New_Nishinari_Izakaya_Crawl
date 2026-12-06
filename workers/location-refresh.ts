// 座標の定期の更新（specs/002-data-migration の contracts/location-refresh.md の「1回の処理」と「ログ」、research.md S-06・R-09・R-11、
// spec の US3・FR-028〜FR-035）。workers/app.ts の scheduled が、毎時（staging と本番の Cron）呼ぶ。
//
// 1. 取得から 30 日を過ぎた座標を、取得日時と一緒に消す（キーが無くても行う。FR-029）。
// 2. キーが無ければ、ここで1行のログを出して終わる（失敗にしない。FR-034）。
// 3. place_id があり、座標が無いか取得から 20 日を過ぎ、前の問い合わせから 1 日たった店を、座標の無い店 → 取得の古い順 →
//    番号の順に 10 店まで選ぶ（決まりと日数は app/lib/izakaya-rules.ts）。
// 4. 店ごとに順に Google に問い合わせ（id と location だけ）、店ごとに1つの UPDATE で書く。1つの店の文が失敗しても、
//    ほかの店の文は書く（batch() にまとめない。まとめると、1つの失敗で 10 店の問い合わせ日時も消え、毎時同じ店に問い合わせ続ける）。
//    上限（quota）とキーの拒否（denied）では、その店とその後の店を書かずに終える（次の回にやり直す）。
//
// - D1 は env.DB を直接使う（Prisma を読み込まない。CPU を抑えるため）。D1 に当てる文は 1 回で 12 まで（R-11）。
// - 書くのは自前の管理の値（座標・取得日時・問い合わせ日時・確認の結果と、place_id の置き換え）だけで、更新日時は変えない（R-01）。
//   sheet_place_id（テーブルで Nao が選んだ ID）は変えない（S-05）。
// - 座標と取得日時は、いつも同じ文で一緒に書くか一緒に消す（FR-005）。
// - 書く文は「選んだときの place_id のままの店」だけに当たる（その間に店の確認のテーブルの取り込みが place_id を選び直していたら、
//   前の店の座標を書かない）。
// - ログは1回に1行の JSON。件数・合否・店の番号だけで、座標・店名・place_id・キー・Google の応答の本文・D1 のエラーの文は出さない
//   （FR-035・FR-048）。

import { toDbDateTime } from "../app/lib/db-datetime";
import { getPlace } from "../app/lib/google-places";
import {
  LOCATION_REFRESH_LIMIT,
  locationExpiryCutoff,
  locationRecheckCutoff,
  locationRefreshCutoff,
} from "../app/lib/izakaya-rules";

/** 1回の処理のログ（contracts/location-refresh.md の「ログ」。項目の順もこのとおりに出す） */
export type RefreshLog = {
  type: "scheduled";
  job: "location-refresh";
  /** キーが無かった（30 日を過ぎた座標を消すだけで終えた） */
  keyMissing: boolean;
  /** 30 日を過ぎて消した座標の数 */
  cleared: number;
  /** 問い合わせる店に選んだ数（10 まで） */
  due: number;
  /** 座標を書いた店の数（place_id を置き換えられなかった店を含む） */
  fetched: number;
  placeIdReplaced: number;
  notFound: number;
  conflict: number;
  /** Google が時間切れ・そのほかの失敗だった店の数（問い合わせ日時だけを書いた） */
  failed: number;
  /** D1 に書けなかった店の数（次の回にもう一度選ばれる） */
  writeFailed: number;
  /** 上限（quota）かキーの拒否（denied）で、この回を途中で終えた */
  stopped: null | "quota" | "denied";
  notFoundIds: number[];
  conflictIds: number[];
  failedIds: number[];
  writeFailedIds: number[];
  /** 壁時計のミリ秒（Google と D1 の待ちを含む） */
  ms: number;
};

export type RefreshInput = {
  db: D1Database;
  /** サーバー用の Places API キー。無ければ座標を消すだけで終える */
  apiKey: string | undefined;
  now: Date;
  /** Google への問い合わせ（テストで差し替える） */
  fetch?: typeof fetch;
  /** 1行のログを出す（既定は console.log） */
  log?: (line: string) => void;
};

/** Workers の secret（PLACES_SERVER_KEY）から、キーを読む。空でない文字列のときだけ返す（workers/env.d.ts の PlacesServerKeyEnv） */
export function placesServerKey(env: unknown): string | undefined {
  const value: unknown = (env as PlacesServerKeyEnv | null | undefined)?.PLACES_SERVER_KEY;
  return typeof value === "string" && value !== "" ? value : undefined;
}

const CLEAR_SQL = `UPDATE "izakayas" SET "lat" = NULL, "lng" = NULL, "location_fetched_at" = NULL WHERE "location_fetched_at" <= ?1`;

const SELECT_SQL =
  `SELECT "id", "place_id" FROM "izakayas"` +
  ` WHERE "place_id" IS NOT NULL` +
  ` AND ("location_fetched_at" IS NULL OR "location_fetched_at" <= ?1)` +
  ` AND ("location_checked_at" IS NULL OR "location_checked_at" <= ?2)` +
  ` ORDER BY "location_fetched_at" IS NOT NULL, "location_fetched_at", "id" LIMIT ?3`;

/** 書く文はどれも、選んだときの place_id のままの店（?id・?placeId）だけに当たる */
const SAME_SHOP = `WHERE "id" = ?4 AND "place_id" = ?5`;

/** 成功・同じ ID: 座標・取得日時・問い合わせ日時を書き、確認の結果を消す */
const WRITE_LOCATION_SQL = `UPDATE "izakayas" SET "lat" = ?1, "lng" = ?2, "location_fetched_at" = ?3, "location_checked_at" = ?3, "place_id_status" = NULL ${SAME_SHOP}`;

/** ほかの店の place_id か sheet_place_id が、新しい ID（?6）と同じか */
const TAKEN = `EXISTS (SELECT 1 FROM "izakayas" AS "o" WHERE "o"."id" <> ?4 AND ("o"."place_id" = ?6 OR "o"."sheet_place_id" = ?6))`;

/** 成功・別の ID: 上に加えて、ぶつからなければ place_id を置き換え、ぶつかれば変えずに conflict を残す（同じ文の CASE で判定。FR-031） */
const WRITE_REPLACED_SQL =
  `UPDATE "izakayas" SET "lat" = ?1, "lng" = ?2, "location_fetched_at" = ?3, "location_checked_at" = ?3,` +
  ` "place_id" = CASE WHEN ${TAKEN} THEN "place_id" ELSE ?6 END,` +
  ` "place_id_status" = CASE WHEN ${TAKEN} THEN 'conflict' ELSE NULL END ${SAME_SHOP} RETURNING "place_id_status"`;

/** 見つからない: 問い合わせ日時と確認の結果だけ（座標は変えない。30 日で消える） */
const WRITE_NOT_FOUND_SQL = `UPDATE "izakayas" SET "location_checked_at" = ?3, "place_id_status" = 'not_found' ${SAME_SHOP}`;

/** 時間切れ・そのほかの失敗: 問い合わせ日時だけ（1 日後にやり直す） */
const WRITE_CHECKED_SQL = `UPDATE "izakayas" SET "location_checked_at" = ?3 ${SAME_SHOP}`;

type Outcome = "fetched" | "replaced" | "conflict" | "not_found" | "failed";

export async function refreshLocations(input: RefreshInput): Promise<RefreshLog> {
  const started = Date.now();
  const { db, now } = input;
  const at = toDbDateTime(now);
  const log: RefreshLog = {
    type: "scheduled",
    job: "location-refresh",
    keyMissing: false,
    cleared: 0,
    due: 0,
    fetched: 0,
    placeIdReplaced: 0,
    notFound: 0,
    conflict: 0,
    failed: 0,
    writeFailed: 0,
    stopped: null,
    notFoundIds: [],
    conflictIds: [],
    failedIds: [],
    writeFailedIds: [],
    ms: 0,
  };

  // 1. 30 日を過ぎた座標を消す
  const cleared = await db.prepare(CLEAR_SQL).bind(toDbDateTime(locationExpiryCutoff(now))).run();
  log.cleared = cleared.meta.changes ?? 0;

  // 2. キーが無ければ終える
  const apiKey = input.apiKey;
  if (apiKey === undefined || apiKey === "") {
    log.keyMissing = true;
    return finish(log, started, input.log);
  }

  // 3. 選ぶ
  const due = (
    await db
      .prepare(SELECT_SQL)
      .bind(toDbDateTime(locationRefreshCutoff(now)), toDbDateTime(locationRecheckCutoff(now)), LOCATION_REFRESH_LIMIT)
      .all<{ id: number; place_id: string }>()
  ).results;
  log.due = due.length;

  // 4. 店ごとに問い合わせて書く
  for (const shop of due) {
    const r = await getPlace({ apiKey, placeId: shop.place_id, fetch: input.fetch });
    if (!r.ok && (r.kind === "quota" || r.kind === "denied")) {
      log.stopped = r.kind;
      break;
    }
    let outcome: Outcome | null;
    try {
      outcome = await write(db, shop, r, at);
    } catch {
      // D1 のエラーの文は出さない（番号だけ）
      log.writeFailedIds.push(shop.id);
      continue;
    }
    if (outcome === null) continue; // 選んだ後に place_id が変わった店（取り込みが選び直した）。何も書かない
    if (outcome === "fetched" || outcome === "replaced" || outcome === "conflict") log.fetched++;
    if (outcome === "replaced") log.placeIdReplaced++;
    if (outcome === "conflict") log.conflictIds.push(shop.id);
    if (outcome === "not_found") log.notFoundIds.push(shop.id);
    if (outcome === "failed") log.failedIds.push(shop.id);
  }
  return finish(log, started, input.log);
}

/** 1つの店の結果を1つの文で書く。当たる店が無ければ（place_id が変わっていれば）null */
async function write(
  db: D1Database,
  shop: { id: number; place_id: string },
  r: Awaited<ReturnType<typeof getPlace>>,
  at: string,
): Promise<Outcome | null> {
  const bind = (sql: string, lat: number | null = null, lng: number | null = null, newId: string | null = null) => {
    const values: unknown[] = [lat, lng, at, shop.id, shop.place_id];
    if (newId !== null) values.push(newId);
    return db.prepare(sql).bind(...values);
  };
  if (r.ok && r.value.location !== null) {
    const { latitude, longitude } = r.value.location;
    if (r.value.id === shop.place_id) {
      const result = await bind(WRITE_LOCATION_SQL, latitude, longitude).run();
      return (result.meta.changes ?? 0) > 0 ? "fetched" : null;
    }
    const rows = (await bind(WRITE_REPLACED_SQL, latitude, longitude, r.value.id).all<{ place_id_status: string | null }>()).results;
    if (rows.length === 0) return null;
    return rows[0]!.place_id_status === "conflict" ? "conflict" : "replaced";
  }
  const notFound = !r.ok && r.kind === "not_found";
  // 座標の無い答えは、形の違う答えと同じく失敗として扱う（座標と取得日時を片方だけ書かない。FR-005）
  const result = await bind(notFound ? WRITE_NOT_FOUND_SQL : WRITE_CHECKED_SQL).run();
  if ((result.meta.changes ?? 0) === 0) return null;
  return notFound ? "not_found" : "failed";
}

function finish(log: RefreshLog, started: number, print: ((line: string) => void) | undefined): RefreshLog {
  for (const ids of [log.notFoundIds, log.conflictIds, log.failedIds, log.writeFailedIds]) ids.sort((a, b) => a - b);
  log.notFound = log.notFoundIds.length;
  log.conflict = log.conflictIds.length;
  log.failed = log.failedIds.length;
  log.writeFailed = log.writeFailedIds.length;
  log.ms = Date.now() - started;
  (print ?? ((line: string) => console.log(line)))(JSON.stringify(log));
  return log;
}
