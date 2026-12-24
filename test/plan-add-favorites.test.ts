// 旅程表の詳細の「お気に入りから追加」の決まり（app/components/plan-add-favorites.tsx。改善点の洗い出しの 10。差分台帳 A-011）。純粋な関数だけ
import { describe, expect, it } from "vitest";

import { selectedInListOrder, toggleSelected } from "../app/components/plan-add-favorites";

const FAVORITES = [
  { id: 4, name: "合成の店4" },
  { id: 1, name: "合成の店1" },
  { id: 9, name: "合成の店9" },
];

describe("selectedInListOrder", () => {
  it("選んだ店を、選んだ順でなくシートの並び（お気に入りの順）で返す", () => {
    expect(selectedInListOrder(FAVORITES, new Set([9, 4]))).toEqual([4, 9]);
    expect(selectedInListOrder(FAVORITES, new Set([1]))).toEqual([1]);
  });

  it("並びに無い番号は入れない。何も選んでいなければ空", () => {
    expect(selectedInListOrder(FAVORITES, new Set([2, 1]))).toEqual([1]);
    expect(selectedInListOrder(FAVORITES, new Set())).toEqual([]);
  });
});

describe("toggleSelected", () => {
  it("無ければ足し、あれば外す。元の組は変えない", () => {
    const start = new Set([4]);
    expect([...toggleSelected(start, 1)].sort()).toEqual([1, 4]);
    expect([...toggleSelected(start, 4)]).toEqual([]);
    expect([...start]).toEqual([4]);
  });
});
