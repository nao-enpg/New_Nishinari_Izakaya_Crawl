// 一覧の段階表示の件数の決まり（specs/008-izakaya-list-more の data-model.md の 2、research.md S-03・R-03、spec の FR-002）。
// 純粋な関数だけ。サーバーの描画とブラウザの両方で使う。

/** 押すたびに足す件数（一覧の部品・件数の文とボタンの部品もこれを使う） */
export const LIST_MORE_STEP = 10;
const STEP = LIST_MORE_STEP;

export type ListMoreState = {
  /** 出すカードの数（min(shown, total)） */
  visible: number;
  /** 押したときに頼む件数（visible + 10） */
  next: number;
  /** まだ出していない数。ボタンの文言は 10 以上なら「次の10件を表示」、ほかは「残りの{remaining}件を表示」 */
  remaining: number;
  /** ボタンを出すか（残りがあるとき） */
  showButton: boolean;
  /** 件数の文「{total}件中{visible}件を表示」を出すか（条件に合う店が 10 件を超えるとき。全部を出した後も残す。S-03） */
  showCount: boolean;
};

/** 条件に合う店の数（total）と parseShown の値（shown）から、出す件数・ボタン・件数の文を決める */
export function listMoreState(total: number, shown: number): ListMoreState {
  const visible = Math.min(shown, total);
  const remaining = total - visible;
  return {
    visible,
    next: visible + STEP,
    remaining,
    showButton: remaining > 0,
    showCount: total > STEP,
  };
}
