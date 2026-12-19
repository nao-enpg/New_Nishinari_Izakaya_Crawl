// 位置の値の純粋な関数（specs/004-izakaya の research.md R-04・R-05、data-model.md の 2「近い10件」）。
// 現在地の座標はブラウザの中だけで使う（サーバーに送らない。S-01）。外の部品を読み込まない。

export type LatLng = { lat: number; lng: number };
/** 地図に渡す値（R-05） */
export type MapMarker = { id: number; title: string; lat: number; lng: number };

/** 地球を半径 6378.137km の球としたときの半径 */
const EARTH_RADIUS_KM = 6378.137;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** 2 点の大円の距離（km。haversine） */
export function distanceKm(a: LatLng, b: LatLng): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * 座標のある店から、position に近い順に limit 件を選ぶ。座標が null の店は除く。
 * 同じ距離なら店の番号の順（F13 から。渡す順に頼らない）。10 件に満たなければある分だけ。元の配列は変えない。
 */
export function selectNearest<T extends { id: number; location: LatLng | null }>(shops: T[], position: LatLng, limit: number): T[] {
  const withDistance: { shop: T; distance: number }[] = [];
  shops.forEach((shop) => {
    if (shop.location !== null) withDistance.push({ shop, distance: distanceKm(position, shop.location) });
  });
  // 同じ距離は店の番号の順（一覧の並びは種で混ぜるので、渡す順に頼らない。F13 の research.md R-06）
  withDistance.sort((x, y) => x.distance - y.distance || x.shop.id - y.shop.id);
  return withDistance.slice(0, limit).map((entry) => entry.shop);
}

/** 座標のある店だけを、地図に渡す値にする */
export function toMapMarkers(shops: { id: number; name: string; location: LatLng | null }[]): MapMarker[] {
  const markers: MapMarker[] = [];
  for (const shop of shops) {
    if (shop.location !== null) markers.push({ id: shop.id, title: shop.name, lat: shop.location.lat, lng: shop.location.lng });
  }
  // 店の番号の順に並べる（ピンを置く順が、一覧の並びの種で変わらないように。F13 の FR-007・research.md R-06）
  return markers.sort((x, y) => x.id - y.id);
}
