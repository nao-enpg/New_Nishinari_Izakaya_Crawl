// 種で混ぜる（specs/013-izakaya-list-random の research.md R-01・R-02、spec.md の FR-001・FR-002、Clarifications の Q2）。
// 居酒屋一覧の並びを、URL の種（random）から決める。同じ種なら、いつも同じ並びになる。
// 混ぜ方: 店ごとに「種と店の番号」から決まる乱数のかぎを作り、かぎの小さい順に並べる（同じなら番号の順）。
// - かぎは店ごとに決まるので、検索やタグで絞った店は、全店の並びの中の順のまま残る（同じ並びの中で絞る。Q2）
// - かぎはほぼ一様でたがいに独立なので、どの店もどの位置にもほぼ同じ確からしさで出る（先頭に出やすい店を作らない）
// 乱数は F11 の mulberry32（種から決まる列）を使う。純粋な関数だけ（サーバー・テスト・E2E で使う）。
import { mulberry32, type Random } from "./oji/random";

/** 種の最大（1〜9桁。URL の種は番号と同じ形 `^[1-9][0-9]{0,8}$` で読む） */
const SEED_MAX = 999_999_999;

/** 32 ビットの値をよく混ぜる（MurmurHash3 の最後の混ぜ方。近い値どうしも、かけ離れた値にする） */
function mix32(value: number): number {
  let x = value >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

/** 種と店の番号から決まるかぎ（0 以上 1 未満） */
export function seededKey(seed: number, id: number): number {
  return mulberry32(mix32(mix32(seed) ^ mix32(id + 0x9e3779b9)))();
}

/**
 * 種で混ぜた新しい配列を返す（元の配列は変えない）。idOf は項目の番号（店の番号）。数の配列なら省いてよい（数そのものを番号にする）。
 * 同じ種なら、渡した順や組によらず、項目どうしの前後はいつも同じ
 */
export function seededShuffle<T>(items: readonly T[], seed: number, idOf: (item: T) => number = (item) => item as unknown as number): T[] {
  return items
    .map((item) => ({ item, id: idOf(item), key: seededKey(seed, idOf(item)) }))
    .sort((x, y) => x.key - y.key || x.id - y.id)
    .map((entry) => entry.item);
}

/** 新しい種（1〜999,999,999 の整数）。乱数の関数（0 以上 1 未満）を受け取る。本番は cryptoRandom() を渡す */
export function newListSeed(random: Random): number {
  return Math.min(SEED_MAX, Math.floor(random() * SEED_MAX) + 1);
}
