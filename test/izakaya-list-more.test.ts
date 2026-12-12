// 一覧の段階表示の件数の決まり（app/lib/izakaya-list-more.ts の listMoreState。specs/006-izakaya-list-more の data-model.md の 2、
// research.md S-03・R-10、spec の FR-002・FR-015 と Edge Cases）。
// 入力は、条件に合う店の数（total）と、parseShown の値（shown。10 以上の 10 の倍数）。
// - visible: 出すカードの数（min(shown, total)）
// - remaining: まだ出していない数。showButton: 残りがあるか
// - next: 押したときに頼む件数（visible + 10）
// - showCount: 件数の文を出すか（条件に合う店が 10 件を超えるとき。全部を出した後も残す）
// ボタンの文言は、remaining が 10 以上なら「次の10件を表示」、ほかは「残りの{remaining}件を表示」（FR-002）。
import { describe, expect, it } from "vitest";

import { listMoreState } from "../app/lib/izakaya-list-more";

describe("listMoreState", () => {
  it.each([
    // [total, shown, visible, remaining, showButton, next, showCount]
    [0, 10, 0, 0, false, 10, false],
    [9, 10, 9, 0, false, 19, false],
    [10, 10, 10, 0, false, 20, false],
    [11, 10, 10, 1, true, 20, true],
    [20, 10, 10, 10, true, 20, true],
    [25, 10, 10, 15, true, 20, true],
    [25, 20, 20, 5, true, 30, true],
    [25, 30, 25, 0, false, 35, true],
    [25, 40, 25, 0, false, 35, true],
    [20, 20, 20, 0, false, 30, true],
    [19, 10, 10, 9, true, 20, true],
    [11, 20, 11, 0, false, 21, true],
  ] as const)(
    "全件 %d・shown %d → visible %d、remaining %d、showButton %s、next %d、showCount %s",
    (total, shown, visible, remaining, showButton, next, showCount) => {
      expect(listMoreState(total, shown)).toEqual({ visible, next, remaining, showButton, showCount });
    },
  );

  it("全件 0 ではカードもボタンも件数の文も無い", () => {
    const state = listMoreState(0, 10);
    expect(state.visible).toBe(0);
    expect(state.showButton).toBe(false);
    expect(state.showCount).toBe(false);
  });

  it("全件ちょうど 10 ではボタンも件数の文も無い。11 では件数の文と、残り 1 件のボタン", () => {
    expect(listMoreState(10, 10)).toMatchObject({ visible: 10, showButton: false, showCount: false });
    expect(listMoreState(11, 10)).toMatchObject({ visible: 10, remaining: 1, showButton: true, showCount: true });
  });

  it("残りがちょうど 10 件なら remaining は 10（「次の10件を表示」）、9 件なら 9（「残りの9件を表示」）", () => {
    expect(listMoreState(20, 10).remaining).toBe(10);
    expect(listMoreState(20, 10).remaining >= 10).toBe(true);
    expect(listMoreState(19, 10).remaining).toBe(9);
    expect(listMoreState(19, 10).remaining >= 10).toBe(false);
  });

  it("合成データの 25 店: 最初は「次の10件」、1 回押すと「残りの5件」、2 回押すとボタンが消え、件数の文は残る", () => {
    const first = listMoreState(25, 10);
    expect(first).toMatchObject({ visible: 10, remaining: 15, showButton: true, showCount: true, next: 20 });
    const second = listMoreState(25, first.next);
    expect(second).toMatchObject({ visible: 20, remaining: 5, showButton: true, showCount: true, next: 30 });
    const third = listMoreState(25, second.next);
    expect(third).toMatchObject({ visible: 25, remaining: 0, showButton: false, showCount: true });
  });

  it("shown が全件より多い（shown=200 など）ときは全部を出し、ボタンを出さない", () => {
    expect(listMoreState(25, 200)).toMatchObject({ visible: 25, remaining: 0, showButton: false, showCount: true });
  });
});
