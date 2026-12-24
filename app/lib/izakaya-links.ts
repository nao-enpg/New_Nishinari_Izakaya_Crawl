// 店の詳細の3つのボタンの URL（specs/004-izakaya の research.md R-08、data-model.md の 2）。純粋な関数。サーバーとブラウザの両方で使える。
// - Google マップ: place_id があれば、その店を開く（C-004）。行き方: 行き先だけを渡し、出発は利用者の現在地（座標を使わない。C-005）。
//   移動の手段は徒歩（travelmode=walking。西成の飲み歩きはほぼ徒歩で、端末の既定〈車・電車〉で開くと毎回切り替える手間が要るため。差分台帳 C-052）。
//   行き方の URL は walkingDirectionsUrl だけが作る。旅程表の店の「ここへ行く」（app/lib/plans/rules.ts の planItemWalkingUrl）もこれを使う（作り方を1つにまとめた）
// - YouTube: 現行と同じく、語は「西成 」+ 自前の店名
// - 値はすべて encodeURIComponent でエンコードする（空白は %20。&・#・= などは値の中に閉じ込める）
const MAPS_SEARCH = "https://www.google.com/maps/search/?api=1";
const MAPS_DIRECTIONS = "https://www.google.com/maps/dir/?api=1";
const YOUTUBE_RESULTS = "https://www.youtube.com/results";

/** YouTube の検索語に足す、地域の語（現行と同じ） */
const YOUTUBE_PREFIX = "西成 ";

/** Google マップで、その店までの徒歩の経路を開く URL（出発は利用者の現在地。C-005・C-052） */
export function walkingDirectionsUrl(shop: { name: string; placeId: string }): string {
  return `${MAPS_DIRECTIONS}&destination=${encodeURIComponent(shop.name)}&destination_place_id=${encodeURIComponent(shop.placeId)}&travelmode=walking`;
}

export function izakayaLinks(shop: { name: string; placeId: string }): { googleMap: string; directions: string; youtube: string } {
  const name = encodeURIComponent(shop.name);
  const placeId = encodeURIComponent(shop.placeId);
  return {
    googleMap: `${MAPS_SEARCH}&query=${name}&query_place_id=${placeId}`,
    directions: walkingDirectionsUrl(shop),
    youtube: `${YOUTUBE_RESULTS}?search_query=${encodeURIComponent(`${YOUTUBE_PREFIX}${shop.name}`)}`,
  };
}
