// 位置の値の純粋な関数（app/lib/nearby.ts。specs/004-izakaya の research.md R-04・R-05、data-model.md の 2「近い10件」）。
// 座標は西成あたりの合成の値。
import { describe, expect, it } from "vitest";

import { distanceKm, selectNearest, toMapMarkers, type LatLng } from "../app/lib/nearby";

const ORIGIN_POINT: LatLng = { lat: 34.6425, lng: 135.5 };

describe("distanceKm", () => {
  it("同じ点は 0", () => {
    expect(distanceKm(ORIGIN_POINT, ORIGIN_POINT)).toBe(0);
  });

  it("赤道の経度 1 度は、半径 6378.137km の球の大円で 111.319km（小数第 3 位まで）", () => {
    expect(distanceKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111.319, 3);
  });

  it("緯度 1 度も同じ 111.319km", () => {
    expect(distanceKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111.319, 3);
  });

  it("赤道の反対側（経度 180 度）は半周の πR", () => {
    expect(distanceKm({ lat: 0, lng: 0 }, { lat: 0, lng: 180 })).toBeCloseTo(Math.PI * 6378.137, 3);
  });

  it("北極と南極は半周の πR", () => {
    expect(distanceKm({ lat: 90, lng: 0 }, { lat: -90, lng: 0 })).toBeCloseTo(Math.PI * 6378.137, 3);
  });

  it("既知の 2 点（別に計算した値。半径 6378.137km の haversine）", () => {
    expect(distanceKm({ lat: 35.6812, lng: 139.7671 }, { lat: 34.7025, lng: 135.4959 })).toBeCloseTo(403.51, 2);
    expect(distanceKm({ lat: 34.6425, lng: 135.5 }, { lat: 34.6525, lng: 135.51 })).toBeCloseTo(1.441, 3);
  });

  it("向きを入れ替えても同じ", () => {
    const a = { lat: 34.64, lng: 135.5 };
    const b = { lat: 34.65, lng: 135.51 };
    expect(distanceKm(a, b)).toBe(distanceKm(b, a));
  });

  it("日付変更線をまたいでも近い距離になる", () => {
    expect(distanceKm({ lat: 0, lng: 179.5 }, { lat: 0, lng: -179.5 })).toBeCloseTo(111.319, 3);
  });
});

type Shop = { id: number; location: LatLng | null };

function shop(id: number, dLat: number | null, dLng = 0): Shop {
  return { id, location: dLat === null ? null : { lat: ORIGIN_POINT.lat + dLat, lng: ORIGIN_POINT.lng + dLng } };
}

describe("selectNearest", () => {
  it("近い順に並べる", () => {
    const shops = [shop(1, 0.03), shop(2, 0.01), shop(3, 0.02)];
    expect(selectNearest(shops, ORIGIN_POINT, 10).map((s) => s.id)).toEqual([2, 3, 1]);
  });

  it("座標が null の店を除く", () => {
    const shops = [shop(1, null), shop(2, 0.01), shop(3, null)];
    expect(selectNearest(shops, ORIGIN_POINT, 10).map((s) => s.id)).toEqual([2]);
  });

  it("limit 件に切る", () => {
    const shops = Array.from({ length: 15 }, (_, i) => shop(i + 1, (15 - i) * 0.001));
    const result = selectNearest(shops, ORIGIN_POINT, 10);
    expect(result).toHaveLength(10);
    expect(result.map((s) => s.id)).toEqual([15, 14, 13, 12, 11, 10, 9, 8, 7, 6]);
  });

  it("limit に満たなければある分だけ", () => {
    expect(selectNearest([shop(1, 0.01), shop(2, 0.02)], ORIGIN_POINT, 10)).toHaveLength(2);
    expect(selectNearest([], ORIGIN_POINT, 10)).toEqual([]);
  });

  it("同じ距離（同じ座標）の店は、渡す順によらず番号の小さい順（F13 の R-06）", () => {
    const shops = [shop(4, 0.01), shop(2, 0.01), shop(8, 0.01), shop(6, 0.01)];
    expect(selectNearest(shops, ORIGIN_POINT, 10).map((s) => s.id)).toEqual([2, 4, 6, 8]);
    expect(selectNearest([...shops].reverse(), ORIGIN_POINT, 10).map((s) => s.id)).toEqual([2, 4, 6, 8]);
  });

  it("limit の境目で同じ距離の店は、番号の小さいほうを残す（渡す順によらない）", () => {
    const shops = [shop(3, 0.01), shop(1, 0.01), shop(2, 0.01)];
    expect(selectNearest(shops, ORIGIN_POINT, 2).map((s) => s.id)).toEqual([1, 2]);
  });

  it("元の配列は変えない", () => {
    const shops = [shop(1, 0.03), shop(2, 0.01)];
    selectNearest(shops, ORIGIN_POINT, 10);
    expect(shops.map((s) => s.id)).toEqual([1, 2]);
  });

  it("店のほかの値はそのまま返す", () => {
    const shops = [{ id: 1, name: "合成の店", location: { lat: 34.65, lng: 135.5 } }];
    expect(selectNearest(shops, ORIGIN_POINT, 10)[0]).toBe(shops[0]);
  });
});

describe("toMapMarkers", () => {
  it("座標のある店だけを { id, title, lat, lng } にする", () => {
    const markers = toMapMarkers([
      { id: 1, name: "店A", location: { lat: 34.64, lng: 135.5 } },
      { id: 2, name: "店B", location: null },
      { id: 3, name: "店C", location: { lat: 34.65, lng: 135.51 } },
    ]);
    expect(markers).toEqual([
      { id: 1, title: "店A", lat: 34.64, lng: 135.5 },
      { id: 3, title: "店C", lat: 34.65, lng: 135.51 },
    ]);
  });

  it("余分な値を持ち込まない", () => {
    const [marker] = toMapMarkers([{ id: 1, name: "店A", location: { lat: 1, lng: 2 }, placeId: "dummy" } as never]);
    expect(Object.keys(marker!).sort()).toEqual(["id", "lat", "lng", "title"]);
  });

  it("空なら空", () => {
    expect(toMapMarkers([])).toEqual([]);
  });

  it("店の番号の順に並べる（渡す順が種で変わっても、ピンを置く順は変わらない。F13 の FR-007・R-06）", () => {
    const markers = toMapMarkers([
      { id: 9, name: "店I", location: { lat: 1, lng: 1 } },
      { id: 2, name: "店B", location: { lat: 2, lng: 2 } },
      { id: 5, name: "店E", location: { lat: 3, lng: 3 } },
    ]);
    expect(markers.map((m) => m.id)).toEqual([2, 5, 9]);
  });
});
