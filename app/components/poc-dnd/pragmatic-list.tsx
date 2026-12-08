// T14 の試作。poc/staging だけ。main に入れない。
// 候補3: Pragmatic drag and drop 4.0.0（ブラウザ標準の HTML ドラッグ）+ hitbox 3.0.0 + auto-scroll 3.2.1。
// - 端に近づけると、ページが自動でスクロールする（autoScrollWindowForElements）
// - 落とす位置は、カードの上か下の線で示す（closest edge）
// - タッチは、ブラウザ標準の長押しのドラッグ（時間は OS とブラウザ次第）。つまみのときは、取っ手だけがドラッグの起点
// - キーボードでは並べ替えられない（この候補には標準では無い。別に手段を作る必要がある）
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { draggable, dropTargetForElements, monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { autoScrollWindowForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element";
import { attachClosestEdge, extractClosestEdge, type Edge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge";
import { reorderWithEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/util/reorder-with-edge";
import { useEffect, useRef, useState } from "react";

import { PocCard, PocDropLine, PocHandle, type PocItem, type PocOrderState } from "./shared";

const CARD_TYPE = "poc-card";

function PragmaticCard({ item, handle, onButton }: { item: PocItem; handle: boolean; onButton: PocOrderState["pressButton"] }) {
  const itemRef = useRef<HTMLLIElement>(null);
  const handleRef = useRef<HTMLSpanElement>(null);
  const pressedOnButton = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [closestEdge, setClosestEdge] = useState<Edge | null>(null);

  useEffect(() => {
    const element = itemRef.current;
    if (!element) return;
    const onPointerDown = (event: PointerEvent) => {
      pressedOnButton.current = event.target instanceof Element && event.target.closest("button") !== null;
    };
    element.addEventListener("pointerdown", onPointerDown, true);
    const cleanup = combine(
      draggable({
        element,
        dragHandle: handle ? (handleRef.current ?? undefined) : undefined,
        // 「詳細」「削除」から始めたドラッグは、始めない
        canDrag: () => !pressedOnButton.current,
        getInitialData: () => ({ type: CARD_TYPE, id: item.id }),
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) => source.data.type === CARD_TYPE && source.data.id !== item.id,
        getData: ({ input, element: target }) =>
          attachClosestEdge({ type: CARD_TYPE, id: item.id }, { input, element: target, allowedEdges: ["top", "bottom"] }),
        onDrag: ({ self }) => setClosestEdge(extractClosestEdge(self.data)),
        onDragLeave: () => setClosestEdge(null),
        onDrop: () => setClosestEdge(null),
      }),
    );
    return () => {
      element.removeEventListener("pointerdown", onPointerDown, true);
      cleanup();
    };
  }, [item.id, handle]);

  return (
    <li ref={itemRef} className="relative">
      <PocCard
        item={item}
        state={dragging ? "dragging" : "idle"}
        grabWhole={!handle}
        handle={handle ? <PocHandle name={item.name} ref={handleRef as React.Ref<HTMLButtonElement>} /> : undefined}
        onButton={onButton}
        indicator={closestEdge === "top" || closestEdge === "bottom" ? <PocDropLine edge={closestEdge} /> : undefined}
      />
    </li>
  );
}

export function PragmaticList({ state, handle }: { state: PocOrderState; handle: boolean }) {
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  useEffect(() => {
    return combine(
      autoScrollWindowForElements(),
      monitorForElements({
        canMonitor: ({ source }) => source.data.type === CARD_TYPE,
        onDrop({ source, location }) {
          const target = location.current.dropTargets[0];
          if (!target) return;
          const ids = stateRef.current.getOrder().map((entry) => entry.id);
          const startIndex = ids.indexOf(String(source.data.id));
          const indexOfTarget = ids.indexOf(String(target.data.id));
          if (startIndex < 0 || indexOfTarget < 0) return;
          const next = reorderWithEdge({
            list: ids,
            startIndex,
            indexOfTarget,
            closestEdgeOfTarget: extractClosestEdge(target.data),
            axis: "vertical",
          });
          stateRef.current.commit(next);
        },
      }),
    );
  }, []);

  return (
    <ol className="flex flex-col gap-4">
      {state.order.map((item) => (
        <PragmaticCard key={item.id} item={item} handle={handle} onButton={state.pressButton} />
      ))}
    </ol>
  );
}
