// 種で混ぜる（app/lib/seeded-shuffle.ts。specs/013-izakaya-list-random の spec.md の FR-001・SC-001、research.md R-01・R-02、tasks.md T002）。
// 合成の値だけを使う。種が決まっているので、結果はぶれない。
import { describe, expect, it } from "vitest";

import { newListSeed, seededShuffle } from "../app/lib/seeded-shuffle";

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);

describe("seededShuffle", () => {
  it("同じ種なら同じ並び", () => {
    expect(seededShuffle(range(25), 12345)).toEqual(seededShuffle(range(25), 12345));
  });

  it("元の配列を変えない", () => {
    const items = range(10);
    seededShuffle(items, 7);
    expect(items).toEqual(range(10));
  });

  it("組と件数は変わらない（0件・1件も）", () => {
    expect(seededShuffle([], 1)).toEqual([]);
    expect(seededShuffle([42], 1)).toEqual([42]);
    for (const seed of [1, 2, 999_999_999]) {
      const result = seededShuffle(range(25), seed);
      expect(result).toHaveLength(25);
      expect([...result].sort((a, b) => a - b)).toEqual(range(25));
    }
  });

  it("違う種なら最初の10件の組が変わる（SC-001）", () => {
    const first = (seed: number) => new Set(seededShuffle(range(25), seed).slice(0, 10));
    const a = first(12345);
    const b = first(777);
    expect([...a].every((id) => b.has(id))).toBe(false);
  });

  it("25件を4000回（種 1〜4000）混ぜると、どの店もどの位置に出る回数も期待値 160 回の 0.6〜1.4 倍の内（先頭だけでなく全部の位置）", () => {
    const n = 25;
    const runs = 4000;
    const counts = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    for (let seed = 1; seed <= runs; seed++) {
      seededShuffle(range(n), seed).forEach((item, position) => {
        counts[item - 1]![position]!++;
      });
    }
    const expected = runs / n;
    for (const row of counts) {
      for (const count of row) {
        expect(count).toBeGreaterThanOrEqual(expected * 0.6);
        expect(count).toBeLessThanOrEqual(expected * 1.4);
      }
    }
  });
});

describe("絞った組は、全店の並びの中の順のまま（F13 の Clarifications の Q2）", () => {
  it("部分の組を混ぜた並びは、全体を混ぜた並びの部分列", () => {
    const all = seededShuffle(range(25), 20261219);
    const subset = [3, 7, 11, 19, 24];
    expect(seededShuffle(subset, 20261219)).toEqual(all.filter((id) => subset.includes(id)));
  });

  it("渡す順によらない", () => {
    expect(seededShuffle([...range(25)].reverse(), 42)).toEqual(seededShuffle(range(25), 42));
  });

  it("idOf で、物の配列も番号で並べる", () => {
    const rows = range(10).map((id) => ({ id }));
    expect(seededShuffle(rows, 5, (row) => row.id).map((row) => row.id)).toEqual(seededShuffle(range(10), 5));
  });
});

describe("newListSeed", () => {
  it("1〜999,999,999 の整数を返す（乱数の境の値）", () => {
    expect(newListSeed(() => 0)).toBe(1);
    expect(newListSeed(() => 0.999_999_999_999)).toBe(999_999_999);
    expect(newListSeed(() => 0.5)).toBe(500_000_000);
  });

  it("乱数が違えば違う種", () => {
    expect(newListSeed(() => 0.1)).not.toBe(newListSeed(() => 0.2));
  });
});
