// T14 の試作。poc/staging だけ。main に入れない。
// 候補2: SortableJS 1.15.7（現行の Rails 版が使っているもの）。
// React の描画とぶつからないよう、onEnd で「DOM の並びを元に戻してから」React の状態を並べ替える定番のやり方にする。
// - リストの直下は li だけ（onEnd で DOM を元に戻すため）
// - タッチは 250ms の長押しで始まる（delayOnTouchOnly）。つまみのときは、取っ手に触れればすぐ始まる
// - キーボードでは並べ替えられない（この候補には標準では無い）
import Sortable from "sortablejs";
import { useEffect, useRef } from "react";

import { PocCard, PocHandle, type PocOrderState } from "./shared";

export function SortableList({ state, handle }: { state: PocOrderState; handle: boolean }) {
  const listRef = useRef<HTMLOListElement>(null);
  // イベントの中で最新の状態を読む（インスタンスは handle が変わったときだけ作り直す）
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const sortable = Sortable.create(list, {
      animation: 150,
      handle: handle ? ".poc-handle" : undefined,
      // 「詳細」「削除」を押しても、ドラッグが始まらないようにする（クリックは通す）
      filter: "button",
      preventOnFilter: false,
      delay: handle ? 0 : 250,
      delayOnTouchOnly: true,
      touchStartThreshold: 5,
      ghostClass: "poc-sortable-ghost",
      chosenClass: "poc-sortable-chosen",
      dragClass: "poc-sortable-drag",
      onEnd(event) {
        const { item, from, oldIndex, newIndex } = event;
        if (oldIndex === undefined || newIndex === undefined) return;
        // SortableJS が動かした DOM を、元の位置に戻す（React が DOM を持ち続けられるように）
        from.removeChild(item);
        from.insertBefore(item, from.children[oldIndex] ?? null);
        if (oldIndex === newIndex) return;
        const ids = stateRef.current.getOrder().map((entry) => entry.id);
        const [moved] = ids.splice(oldIndex, 1);
        ids.splice(newIndex, 0, moved);
        stateRef.current.commit(ids);
      },
    });
    return () => sortable.destroy();
  }, [handle]);

  return (
    <ol ref={listRef} className="flex flex-col gap-4">
      {state.order.map((item) => (
        <li key={item.id} className="relative">
          <PocCard
            item={item}
            grabWhole={!handle}
            handle={handle ? <PocHandle name={item.name} /> : undefined}
            onButton={state.pressButton}
          />
        </li>
      ))}
    </ol>
  );
}
