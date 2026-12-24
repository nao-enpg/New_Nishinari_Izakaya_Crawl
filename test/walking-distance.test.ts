// 店までの歩く距離の表示（app/lib/walking-distance.ts。改善1・2・8 の(1)、差分台帳 A-009）。座標は合成の値。
import { describe, expect, it } from "vitest";

import { messages } from "../app/i18n";
import { distanceKm, type LatLng } from "../app/lib/nearby";
import {
  distanceTextsOf,
  formatWalkingDistance,
  walkingDistance,
  walkingDistanceLabel,
  WALKING_METERS_PER_MINUTE,
} from "../app/lib/walking-distance";

const JA = distanceTextsOf(messages.ja);
const EN = distanceTextsOf(messages.en);
const ORIGIN_POINT: LatLng = { lat: 34.6425, lng: 135.5 };

describe("walkingDistance", () => {
  it("距離は distanceKm の m、時間は分速 80m で切り上げ", () => {
    const to: LatLng = { lat: 34.645, lng: 135.502 };
    const meters = distanceKm(ORIGIN_POINT, to) * 1000;
    expect(walkingDistance(ORIGIN_POINT, to)).toEqual({ meters, minutes: Math.ceil(meters / WALKING_METERS_PER_MINUTE) });
  });

  it("同じ点でも少なくとも 1 分", () => {
    expect(walkingDistance(ORIGIN_POINT, ORIGIN_POINT)).toEqual({ meters: 0, minutes: 1 });
  });
});

describe("formatWalkingDistance", () => {
  it.each([
    [250, 4, "約250m・徒歩4分"],
    [254, 4, "約250m・徒歩4分"],
    [255, 4, "約260m・徒歩4分"],
    [0, 1, "約10m・徒歩1分"],
    [994, 13, "約990m・徒歩13分"],
    [995, 13, "約1.0km・徒歩13分"],
    [1234, 16, "約1.2km・徒歩16分"],
    [12_345, 155, "約12.3km・徒歩155分"],
  ])("%d m・%d 分 → %s", (meters, minutes, expected) => {
    expect(formatWalkingDistance({ meters, minutes }, JA)).toBe(expected);
  });

  it("英語", () => {
    expect(formatWalkingDistance({ meters: 250, minutes: 4 }, EN)).toBe("About 250 m · 4 min walk");
    expect(formatWalkingDistance({ meters: 1234, minutes: 16 }, EN)).toBe("About 1.2 km · 16 min walk");
  });
});

describe("walkingDistanceLabel", () => {
  it("現在地か店の座標が無ければ null（位置情報を断られた・座標の無い店では出さない）", () => {
    expect(walkingDistanceLabel(null, ORIGIN_POINT, JA)).toBeNull();
    expect(walkingDistanceLabel(ORIGIN_POINT, null, JA)).toBeNull();
    expect(walkingDistanceLabel(null, null, JA)).toBeNull();
  });

  it("両方あれば文字（約○m・徒歩○分）", () => {
    // 緯度 0.002 度 ≒ 222m（半径 6378.137km）→ 約220m・徒歩3分
    expect(walkingDistanceLabel(ORIGIN_POINT, { lat: ORIGIN_POINT.lat + 0.002, lng: ORIGIN_POINT.lng }, JA)).toBe("約220m・徒歩3分");
  });
});
