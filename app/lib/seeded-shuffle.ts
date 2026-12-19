// 種で混ぜる（specs/013-izakaya-list-random の research.md R-01・R-02、spec.md の FR-001・FR-002）。
// 居酒屋一覧の並びを、URL の種（random）から決める。同じ種と同じ店の組なら、いつも同じ並びになる。
// 混ぜ方は Fisher–Yates（どの店もどの位置にもほぼ同じ確からしさ）。乱数は F11 の mulberry32（種から決まる列）を使う。
// 純粋な関数だけ（サーバーとテストで使う）。
import { mulberry32, type Random } from "~/lib/oji/random";

/** 種の最大（1〜9桁。URL の種は番号と同じ形 `^[1-9][0-9]{0,8}$` で読む） */
const SEED_MAX = 999_999_999;

/** 種で混ぜた新しい配列を返す（元の配列は変えない） */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const random = mulberry32(seed);
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/** 新しい種（1〜999,999,999 の整数）。乱数の関数（0 以上 1 未満）を受け取る。本番は cryptoRandom() を渡す */
export function newListSeed(random: Random): number {
  return Math.min(SEED_MAX, Math.floor(random() * SEED_MAX) + 1);
}
