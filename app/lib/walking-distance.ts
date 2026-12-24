// 店までの歩く距離の表示（改善1・2・8 の(1)。差分台帳 A-009）。純粋な関数。サーバーとブラウザの両方で使える。
// - 距離は nearby.ts の distanceKm（大円の距離）。歩く時間は分速 80m（不動産の表示と同じ目安）で、切り上げ、少なくとも 1 分
// - 表示は 1km 未満なら 10m 単位に丸めた「約250m・徒歩4分」、1km 以上なら小数第1位の「約1.2km・徒歩15分」
// - 現在地の座標は呼ぶ側（ブラウザ）が渡す。ここでは保存もログもしない。後のチェックイン機能（半径 100m の判定）もこの関数を使う
import { fillMessage } from "~/i18n/fill";
import { distanceKm, type LatLng } from "~/lib/nearby";

/** 歩く速さ（m/分） */
export const WALKING_METERS_PER_MINUTE = 80;

export type WalkingDistance = { meters: number; minutes: number };

/** 2 点の歩く距離（m。丸めない）と、歩く時間（分。切り上げ、少なくとも 1） */
export function walkingDistance(from: LatLng, to: LatLng): WalkingDistance {
  const meters = distanceKm(from, to) * 1000;
  return { meters, minutes: Math.max(1, Math.ceil(meters / WALKING_METERS_PER_MINUTE)) };
}

/** 表示の文言（辞書の distance.walk_m・distance.walk_km）。`{m}`・`{km}`・`{min}` を埋める */
export type WalkingDistanceTexts = { walk_m: string; walk_km: string };

/** 辞書（t）から表示の文言を取り出す */
export function distanceTextsOf(t: { distance: WalkingDistanceTexts }): WalkingDistanceTexts {
  return { walk_m: t.distance.walk_m, walk_km: t.distance.walk_km };
}

/** 「約250m・徒歩4分」「約1.2km・徒歩15分」の文字にする */
export function formatWalkingDistance(distance: WalkingDistance, texts: WalkingDistanceTexts): string {
  const min = String(distance.minutes);
  if (distance.meters < 995) {
    // 10m 単位に丸める（0〜4m は 10m とする。「約0m」とは出さない）
    const m = Math.max(10, Math.round(distance.meters / 10) * 10);
    return fillMessage(texts.walk_m, { m, min });
  }
  const km = (Math.round(distance.meters / 100) / 10).toFixed(1);
  return fillMessage(texts.walk_km, { km, min });
}

/** 現在地と店の座標から表示の文字を作る。どちらかが無ければ null（位置情報を断られた・座標の無い店では出さない） */
export function walkingDistanceLabel(from: LatLng | null, to: LatLng | null, texts: WalkingDistanceTexts): string | null {
  if (from === null || to === null) return null;
  return formatWalkingDistance(walkingDistance(from, to), texts);
}
