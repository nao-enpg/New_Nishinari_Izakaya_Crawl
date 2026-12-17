// 乱数の関数と選び方の単体テスト（app/lib/oji/random.ts。specs/011-oji-variety の research.md R-02・R-07、FR-022、tasks.md T002）。
// 種を固定した mulberry32 で結果を固定する。値は合成のもの。
import { describe, expect, it } from "vitest";

import { cryptoRandom, mulberry32, pickUniform, shuffle, weightedPick } from "../app/lib/oji/random";

describe("mulberry32（種から決まる乱数の列）", () => {
  it("同じ種なら同じ列（決まった値）", () => {
    const a = mulberry32(1);
    expect([a(), a(), a()]).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
    const b = mulberry32(42);
    expect([b(), b(), b()]).toEqual([0.6011037519201636, 0.44829055899754167, 0.8524657934904099]);
  });

  it("違う種なら違う列", () => {
    const a = mulberry32(7);
    const b = mulberry32(8);
    expect([a(), a(), a()]).not.toEqual([b(), b(), b()]);
  });

  it("値は 0 以上 1 未満", () => {
    const random = mulberry32(123);
    for (let i = 0; i < 10_000; i += 1) {
      const value = random();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe("cryptoRandom（本番の乱数）", () => {
  it("値は 0 以上 1 未満で、続けて同じ値ばかりにならない", () => {
    const random = cryptoRandom();
    const values = Array.from({ length: 100 }, () => random());
    for (const value of values) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(new Set(values).size).toBeGreaterThan(90);
  });
});

describe("weightedPick（重み付きの選び方）", () => {
  const items = ["あ", "い", "う"] as const;

  it("重み 0 の項目は選ばない", () => {
    const random = mulberry32(5);
    const weights: Record<string, number> = { あ: 1, い: 0, う: 2 };
    for (let i = 0; i < 2_000; i += 1) expect(weightedPick(items, (item) => weights[item]!, random)).not.toBe("い");
  });

  it("除いた項目は選ばない", () => {
    const random = mulberry32(6);
    for (let i = 0; i < 2_000; i += 1) {
      expect(weightedPick(items, () => 1, random, (item) => item === "う")).not.toBe("う");
    }
  });

  it("重みに比べた割合で選ぶ（1:3 なら、おおよそ 25%:75%）", () => {
    const random = mulberry32(9);
    let a = 0;
    const n = 10_000;
    for (let i = 0; i < n; i += 1) if (weightedPick(["a", "b"], (item) => (item === "a" ? 1 : 3), random) === "a") a += 1;
    expect(a / n).toBeGreaterThan(0.22);
    expect(a / n).toBeLessThan(0.28);
  });

  it("選べる項目が無い（空・全部 0・全部除いた）なら undefined", () => {
    const random = mulberry32(1);
    expect(weightedPick([], () => 1, random)).toBeUndefined();
    expect(weightedPick(items, () => 0, random)).toBeUndefined();
    expect(weightedPick(items, () => 1, random, () => true)).toBeUndefined();
  });

  it("負の重み・数でない重みは 0 として扱う", () => {
    const random = mulberry32(2);
    for (let i = 0; i < 500; i += 1) {
      expect(weightedPick(items, (item) => (item === "あ" ? -1 : item === "い" ? Number.NaN : 1), random)).toBe("う");
    }
  });

  it("乱数が 1 に近くても、最後の選べる項目を返す（範囲の外にならない）", () => {
    expect(weightedPick(items, () => 1, () => 0.9999999999)).toBe("う");
    expect(weightedPick(items, () => 1, () => 0)).toBe("あ");
  });
});

describe("pickUniform（等しい割合で1つ選ぶ）", () => {
  it("どの項目も選ばれ、空なら undefined", () => {
    const random = mulberry32(11);
    const seen = new Set<string>();
    for (let i = 0; i < 500; i += 1) seen.add(pickUniform(["a", "b", "c", "d"], random)!);
    expect([...seen].sort()).toEqual(["a", "b", "c", "d"]);
    expect(pickUniform([], random)).toBeUndefined();
  });
});

describe("shuffle（Fisher–Yates の混ぜ方）", () => {
  const original = Array.from({ length: 155 }, (_, i) => i + 1);

  it("渡した配列の並びを変えず、全要素を1回ずつ含む新しい配列を返す", () => {
    const input = [...original];
    const shuffled = shuffle(input, mulberry32(3));
    expect(input).toEqual(original);
    expect(shuffled).not.toBe(input);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(original);
  });

  it("種で並びが決まり、種を変えると並びが変わる", () => {
    expect(shuffle(original, mulberry32(4))).toEqual(shuffle(original, mulberry32(4)));
    expect(shuffle(original, mulberry32(4))).not.toEqual(shuffle(original, mulberry32(5)));
    expect(shuffle(original, mulberry32(4))).not.toEqual(original);
  });

  it("先頭に来る要素が偏らない（4,000 回で、どの要素もおおよそ同じ割合）", () => {
    const random = mulberry32(77);
    const firsts = new Map<number, number>();
    for (let i = 0; i < 4_000; i += 1) {
      const first = shuffle([1, 2, 3, 4], random)[0]!;
      firsts.set(first, (firsts.get(first) ?? 0) + 1);
    }
    for (const value of [1, 2, 3, 4]) {
      expect(firsts.get(value)! / 4_000).toBeGreaterThan(0.2);
      expect(firsts.get(value)! / 4_000).toBeLessThan(0.3);
    }
  });

  it("空と1つの配列もそのまま返す", () => {
    expect(shuffle([], mulberry32(1))).toEqual([]);
    expect(shuffle(["a"], mulberry32(1))).toEqual(["a"]);
  });
});
