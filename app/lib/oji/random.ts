// 乱数の関数と選び方（specs/011-oji-variety の research.md R-02・R-07、FR-022）。
// 選ぶ関数は乱数の関数（0 以上 1 未満を返す `() => number`）を受け取る。テストは種を固定した mulberry32 を渡し、
// 本番は cryptoRandom を渡す。乱数を関数の中で作らないので、同じ種なら同じ結果になる。

/** 0 以上 1 未満の数を返す乱数の関数 */
export type Random = () => number;

/** 種から決まる乱数の列（mulberry32）。テストと E2E で結果を固定するのに使う */
export function mulberry32(seed: number): Random {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** 本番の乱数（Web Crypto の値から作る。0 以上 1 未満） */
export function cryptoRandom(): Random {
  const buffer = new Uint32Array(1);
  return () => {
    crypto.getRandomValues(buffer);
    return buffer[0]! / 4_294_967_296;
  };
}

/** 重みの値を、選ぶのに使える数にする（負・数でない値は 0） */
function usableWeight(weight: number): number {
  return Number.isFinite(weight) && weight > 0 ? weight : 0;
}

/**
 * 重み付きで1つ選ぶ。重み 0 の項目と、除く条件に合う項目は選ばない。選べる項目が無ければ undefined。
 * 負の重み・数でない重みは 0 として扱う。
 */
export function weightedPick<T>(
  items: readonly T[],
  weightOf: (item: T) => number,
  random: Random,
  exclude?: (item: T) => boolean,
): T | undefined {
  const candidates: { item: T; weight: number }[] = [];
  let total = 0;
  for (const item of items) {
    if (exclude?.(item)) continue;
    const weight = usableWeight(weightOf(item));
    if (weight === 0) continue;
    candidates.push({ item, weight });
    total += weight;
  }
  if (candidates.length === 0) return undefined;
  let point = random() * total;
  for (const candidate of candidates) {
    point -= candidate.weight;
    if (point < 0) return candidate.item;
  }
  // 小数の誤差で最後まで残ったときは、最後の選べる項目
  return candidates[candidates.length - 1]!.item;
}

/** 等しい割合で1つ選ぶ。空なら undefined */
export function pickUniform<T>(items: readonly T[], random: Random): T | undefined {
  if (items.length === 0) return undefined;
  const index = Math.min(Math.floor(random() * items.length), items.length - 1);
  return items[index];
}

/** Fisher–Yates で混ぜた新しい配列を返す（渡した配列は変えない） */
export function shuffle<T>(items: readonly T[], random: Random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.min(Math.floor(random() * (i + 1)), i);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}
