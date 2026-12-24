// 写真の部品（Places UI Kit）に入れる子の要素の組（specs/006-opening-hours の data-model.md の 1、research.md R-04）。
// DOM に触らない純粋なデータと関数。部品の作り（app/components/place-photo.tsx）と単体テスト（test/place-elements.test.ts）が読む。
//
// 入れてはならない子と、その根拠:
// - gmp-place-name（店名）: F4 の S-03。店名は自前の画面が出す。
// - gmp-place-rating・gmp-place-type・gmp-place-price（評価・種類・価格帯）: 差分台帳の C-003 の (5)（F6）。出さない。
// - 住所・電話・ウェブサイト・口コミ・概要などのほかの子: 出さない。
// - （詳細の gmp-place-open-now-status は F6 の S-02〈P2〉で入れなかったが、差分台帳 C-047〈2026-12-24 Nao〉で営業時間の上に入れた。
//   Places UI Kit は表示する子の数によらず要求1回で数える〈Places UI Kit Query の SKU〉ので、費用は変わらない）
// - gmp-place-media の lightbox-preferred: F4 の S-04。拡大しない（この属性は子の組ではなく部品の作りで付けない）。
// 部品は Compact（gmp-place-details-compact）と詳しい版（gmp-place-details）だけを使う。Advanced 版は使わない（Pro の SKU になる）。

/** 子の要素の名前（本物の Places UI Kit の要素の名前のまま） */
export type PlaceChildTag =
  | "gmp-place-media"
  | "gmp-place-open-now-status"
  | "gmp-place-opening-hours"
  | "gmp-place-attribution";

/** 部品の種類 */
export type PlaceElementTag = "gmp-place-details-compact" | "gmp-place-details";

export type PlaceElementSpec = {
  tag: PlaceElementTag;
  /** Compact のときだけ "vertical"（今のまま） */
  orientation?: "vertical";
  children: readonly PlaceChildTag[];
};

/** 組の名前（写真の部品の variant） */
export type PlaceVariant = "card" | "detail";

/**
 * 部品の種類ごとに置ける子（F6 で使う子だけ）。
 * 本物の Compact は置けない子を黙って無視し、偽の部品ではこの誤りに気づけないため、単体テストで、この許可の一覧と組を照らし合わせる。
 */
export const PLACE_CHILDREN_ALLOWED: Record<PlaceElementTag, readonly PlaceChildTag[]> = {
  "gmp-place-details-compact": ["gmp-place-media", "gmp-place-open-now-status", "gmp-place-attribution"],
  "gmp-place-details": ["gmp-place-media", "gmp-place-open-now-status", "gmp-place-opening-hours", "gmp-place-attribution"],
};

// 呼ぶ側が誤って書き換えても、ほかの部品に広がらないように凍らせる
const CARD: PlaceElementSpec = Object.freeze({
  tag: "gmp-place-details-compact",
  orientation: "vertical",
  children: Object.freeze(["gmp-place-media", "gmp-place-open-now-status", "gmp-place-attribution"] as const),
});

const DETAIL: PlaceElementSpec = Object.freeze({
  tag: "gmp-place-details",
  children: Object.freeze(["gmp-place-media", "gmp-place-open-now-status", "gmp-place-opening-hours", "gmp-place-attribution"] as const),
});

/** 組の名前から、部品の作りを返す（card: 写真・営業中かどうか・帰属／detail: 写真・営業中かどうか・曜日ごとの営業時間・帰属） */
export function placeElementSpec(variant: PlaceVariant): PlaceElementSpec {
  return variant === "detail" ? DETAIL : CARD;
}
