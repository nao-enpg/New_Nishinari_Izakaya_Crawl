// 店の表示と座標の有効の決まり（specs/002-data-migration の research.md R-10、data-model.md の「決まり」、FR-004・FR-030）。
// F4（一覧・地図・近い10件）・F5（旅程表に入った店の見せ方）・定期の処理（workers/location-refresh.ts）が使う。
// 日数と件数の定数は、ここの1か所にだけ置く。
//
// 1行の判定の関数と、Prisma の where の形を、同じ決まりで2つずつ置く（同じ結果になることは test/izakaya-rules.test.ts）。
// 外の部品を読み込まない（Worker と Node の道具〈合成データ〉の両方で使う）。where の形は、Prisma の型に構造で合う素の値にする。
// 対象の列: data-model.md の izakayas.hidden・izakayas.place_id・izakayas.location_fetched_at・izakayas.location_checked_at

/** 座標が有効な日数。取得からこの日数を過ぎた座標は、消える前でも無いものとして扱う（FR-030、C-007） */
export const LOCATION_VALID_DAYS = 30;
/** 座標を取り直す日数（FR-028） */
export const LOCATION_REFRESH_DAYS = 20;
/** 同じ店に Google へ問い合わせる間隔の日数（成功・失敗とも。research.md S-06） */
export const LOCATION_RECHECK_DAYS = 1;
/** 定期の処理が1回に問い合わせる店の数の上限（FR-032、research.md R-11） */
export const LOCATION_REFRESH_LIMIT = 10;

const DAY_MS = 86_400_000;

function daysBefore(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

/** この日時より前（同じ時刻を含む）に取得した座標は有効でない。定期の処理はこれより前の座標を消す */
export function locationExpiryCutoff(now: Date): Date {
  return daysBefore(now, LOCATION_VALID_DAYS);
}

/** この日時より前（同じ時刻を含む）に取得した座標は、取り直す */
export function locationRefreshCutoff(now: Date): Date {
  return daysBefore(now, LOCATION_REFRESH_DAYS);
}

/** この日時より前（同じ時刻を含む）に問い合わせた店には、もう一度問い合わせてよい */
export function locationRecheckCutoff(now: Date): Date {
  return daysBefore(now, LOCATION_RECHECK_DAYS);
}

// ---- 一覧などに出す店: 非表示でなく、place_id がある（FR-004、C-019） ----

export function isListed(row: { hidden: boolean; placeId: string | null }): boolean {
  return !row.hidden && row.placeId !== null;
}

export function listedWhere() {
  return { hidden: false, placeId: { not: null } };
}

// ---- 座標が有効: 取得日時があり、今から 30 日前より新しい（FR-030） ----

export function isLocationValid(row: { locationFetchedAt: Date | null }, now: Date): boolean {
  return row.locationFetchedAt !== null && row.locationFetchedAt.getTime() > locationExpiryCutoff(now).getTime();
}

export function locationValidWhere(now: Date) {
  return { locationFetchedAt: { gt: locationExpiryCutoff(now) } };
}

// ---- 座標を取り直す店: place_id があり、座標が無いか取得から 20 日を過ぎ、前の問い合わせから 1 日たった（FR-028・FR-032） ----

export function needsLocationRefresh(
  row: { placeId: string | null; locationFetchedAt: Date | null; locationCheckedAt: Date | null },
  now: Date,
): boolean {
  const refreshCutoff = locationRefreshCutoff(now).getTime();
  const recheckCutoff = locationRecheckCutoff(now).getTime();
  return (
    row.placeId !== null &&
    (row.locationFetchedAt === null || row.locationFetchedAt.getTime() <= refreshCutoff) &&
    (row.locationCheckedAt === null || row.locationCheckedAt.getTime() <= recheckCutoff)
  );
}

export function locationRefreshWhere(now: Date) {
  return {
    placeId: { not: null },
    AND: [
      { OR: [{ locationFetchedAt: null }, { locationFetchedAt: { lte: locationRefreshCutoff(now) } }] },
      { OR: [{ locationCheckedAt: null }, { locationCheckedAt: { lte: locationRecheckCutoff(now) } }] },
    ],
  };
}
