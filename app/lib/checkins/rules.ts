// チェックインの決まり（specs/024-izakaya-checkins の data-model.md の 6、research.md R-02・R-05・R-10、S-02 の A）。
// 純粋な関数と定数だけ。サーバー（口・loader）とブラウザ（チェックインのボタン）の両方で読み込むので、.server のモジュールを値として読み込まない。
// - 半径・1日の上限・1日の区切り（日本時間の朝5時）の値は、ここの1か所にだけ置く
// - 現在地の座標はここで持たない・書かない（距離〈m〉だけを受け取る）
import { fillMessage } from "~/i18n/fill";
import type { Locale } from "~/i18n";
import { noticeForActionResult, noticeForActionSuccess, type NoticeSpec } from "~/lib/action-notice";
import type { PositionFailure, PositionResult } from "~/lib/current-position";
import { dayJst } from "~/lib/oji/day-jst";
import { walkingDistance } from "~/lib/walking-distance";

/** チェックインできる店までの距離（m。ちょうどこの値を含む。FR-005） */
export const CHECKIN_RADIUS_METERS = 100;
/** 1人が1日（朝5時区切り）にチェックインできる店の数（FR-008） */
export const CHECKIN_DAILY_LIMIT = 30;
/** 1日の区切り（日本時間のこの時）。深夜の飲み歩きを前の日に数える（FR-006、R-05） */
export const CHECKIN_DAY_START_HOUR_JST = 5;
/** チェックインのときの現在地の取り方（R-02）。精度を上げ、前の値を使わない。近い10件の取り方（低い精度・1分前まで使う）とは分ける */
export const CHECKIN_POSITION_OPTIONS = { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 } as const satisfies PositionOptions;

const DAY_START_OFFSET_MS = CHECKIN_DAY_START_HOUR_JST * 60 * 60 * 1000;

/** 朝5時区切りの日付 YYYY-MM-DD（日本時間の 5:00 からその日。4:59 までは前の日。R-05）。時計は呼ぶ側が1回だけ取って渡す */
export function visitDayJst(now: Date): string {
  return dayJst(new Date(now.getTime() - DAY_START_OFFSET_MS));
}

/** 100m 以内か（ちょうど 100 を含む）。数でない値は偽（押せる側に倒さない） */
export function isWithinCheckinRadius(meters: number): boolean {
  return Number.isFinite(meters) && meters <= CHECKIN_RADIUS_METERS;
}

/** 遠いときの距離の文言（辞書の izakaya_checkins.distance_m・distance_km）。`{m}`・`{km}` を埋める */
export type CheckinDistanceTexts = { distance_m: string; distance_km: string };

/**
 * 遠いときの帯の距離（R-10）。10m 単位で切り上げて「約110m」「約240m」、切り上げた値が 1,000m 以上なら 0.1km 単位で切り上げた km「約1.3km」（1,234m。レビューの指摘で四捨五入から変えた）。
 * 切り上げにするのは、四捨五入だと 100.1〜104.9m が「約100m離れています（100m 以内で…）」になり、文が食い違うため。徒歩の分は出さない
 */
export function formatCheckinDistance(meters: number, texts: CheckinDistanceTexts): string {
  const ceiled = Math.ceil(meters / 10) * 10;
  if (ceiled < 1000) return fillMessage(texts.distance_m, { m: ceiled });
  // 1km 以上も切り上げ（0.1km 単位）。四捨五入だと 1,049m が「約1.0km」になり、実際より近く見えるため
  const km = (Math.ceil(ceiled / 100) / 10).toFixed(1);
  return fillMessage(texts.distance_km, { km });
}

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const EN_DAY_FORMAT = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

/** 最後に来た日の形（年を出さない）。日本語は「12月24日」、英語は "Dec 24"。形の違う値はそのまま返す */
export function formatVisitDay(day: string, locale: Locale): string {
  const match = DAY_PATTERN.exec(day);
  if (match === null) return day;
  const [, year, month, date] = match as unknown as [string, string, string, string];
  if (locale === "en") return EN_DAY_FORMAT.format(new Date(Date.UTC(Number(year), Number(month) - 1, Number(date))));
  return `${Number(month)}月${Number(date)}日`;
}

/** 位置情報の失敗の理由 → 帯（赤）の文のキー（S-02 の A。断られた・取れない〈時間切れを含む〉・使えないブラウザの3つ） */
export function checkinFailureNotice(reason: PositionFailure): NoticeSpec {
  if (reason === "denied") return { type: "danger", key: "izakaya_checkins_denied" };
  if (reason === "unsupported") return { type: "danger", key: "izakaya_checkins_unsupported" };
  return { type: "danger", key: "izakaya_checkins_unavailable" };
}

/** 遠いときの帯（赤。R-10）。{distance} に切り上げた距離の文を入れる */
export function checkinFarNotice(meters: number, texts: CheckinDistanceTexts): NoticeSpec {
  return { type: "danger", key: "izakaya_checkins_far", values: { distance: formatCheckinDistance(meters, texts) } };
}

const CREATE_ACTION_PATTERN = /^\/izakaya_checkins(?:\?|$)/;

/** チェックインの送信（POST /izakaya_checkins）か。真なら詳細と root は読み直さない（回数は応答の値で替える。contracts/http.md の 5） */
export function isCheckinSubmission(formMethod: string | undefined, formAction: string | undefined): boolean {
  if (formMethod === undefined || formAction === undefined) return false;
  return formMethod.toUpperCase() === "POST" && CREATE_ACTION_PATTERN.test(formAction);
}

/** 押したときの判定の結果（R-01）。送る（submit）か、送らずに帯を出す（notice） */
export type CheckinDecision = { kind: "submit" } | { kind: "notice"; notice: NoticeSpec };

/**
 * 現在地の結果と店の座標から、送るか・帯を出すかを決める（R-01・R-10、S-02 の A）。
 * 位置情報の失敗は理由ごとの帯、100m より遠いときは切り上げた距離の帯、100m 以内（ちょうど 100 を含む）なら送る。現在地は結果に入れない
 */
export function decideCheckin(result: PositionResult, location: { lat: number; lng: number }, texts: CheckinDistanceTexts): CheckinDecision {
  if (!result.ok) return { kind: "notice", notice: checkinFailureNotice(result.reason) };
  const meters = walkingDistance(result.position, location).meters;
  if (!isWithinCheckinRadius(meters)) return { kind: "notice", notice: checkinFarNotice(meters, texts) };
  return { kind: "submit" };
}

/** 口の応答で替える回数（今日済みにする）と出す帯。形の違う値は何もしない */
export type CheckinResponseEffect = { visits: { count: number; lastDay: string; today: true } | null; notice: NoticeSpec | null };

/** 口の応答（fetcher.data。clientAction の通信・サーバーの失敗の値を含む）から、回数と帯を決める（contracts/screens.md の 3） */
export function checkinResponseEffect(result: unknown): CheckinResponseEffect {
  if (result !== null && typeof result === "object") {
    const value = result as { ok?: unknown; status?: unknown; visits?: { count?: unknown; lastDay?: unknown } | null };
    if (value.ok === true) {
      const visits = value.visits;
      if ((value.status === "created" || value.status === "already") && typeof visits?.count === "number" && typeof visits.lastDay === "string") {
        return { visits: { count: visits.count, lastDay: visits.lastDay, today: true }, notice: noticeForActionSuccess("checkin_create", result) };
      }
      return { visits: null, notice: null };
    }
  }
  return { visits: null, notice: noticeForActionResult("checkin_create", result) };
}
