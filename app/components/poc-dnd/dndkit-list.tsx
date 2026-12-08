// T14 の試作。poc/staging だけ。main に入れない。
// 候補1: dnd-kit（@dnd-kit/core 6.3.1 + @dnd-kit/sortable 10.0.0）。
// - マウスは 5px 動かしたら開始。タッチは 250ms の長押し（その間に 5px 以上動くと取り消し＝ページのスクロール）。つまみのときは、取っ手に触れて 5px 動かせばすぐ始まる
// - キーボード: KeyboardSensor + sortableKeyboardCoordinates。つかむ位置（カード全体モードはカード、つまみモードは取っ手）にフォーカスして Space、矢印、Space
// - 読み上げの知らせは日本語（announcements と screenReaderInstructions）
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { PocCard, PocHandle, type PocItem, type PocOrderState } from "./shared";

const noDragProps = {
  // 「詳細」「削除」を押しても、カード全体のドラッグが始まらないようにする（親の listeners に届かせない）
  onPointerDown: (event: React.PointerEvent) => event.stopPropagation(),
  onMouseDown: (event: React.MouseEvent) => event.stopPropagation(),
  onTouchStart: (event: React.TouchEvent) => event.stopPropagation(),
  onKeyDown: (event: React.KeyboardEvent) => event.stopPropagation(),
};

function SortableCard({
  item,
  handle,
  onButton,
}: {
  item: PocItem;
  handle: boolean;
  onButton: PocOrderState["pressButton"];
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  });
  const grabProps = { ...attributes, ...listeners };
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, zIndex: isDragging ? 20 : undefined }}
      className={isDragging ? "relative [&>article]:shadow-2xl" : "relative"}
    >
      <PocCard
        item={item}
        state={isDragging ? "dragging" : "idle"}
        grabWhole={!handle}
        // カード全体モード: カード自体がつかむ位置（フォーカスの対象）。つまみモード: 取っ手が対象
        articleProps={
          handle
            ? undefined
            : ({ ref: setActivatorNodeRef, ...grabProps, className: "touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" } as React.ComponentProps<"article">)
        }
        handle={
          handle ? <PocHandle tag="button" name={item.name} ref={setActivatorNodeRef} {...grabProps} /> : undefined
        }
        noDragProps={handle ? undefined : (noDragProps as React.ComponentProps<"button">)}
        onButton={onButton}
      />
    </li>
  );
}

export function DndKitList({ state, handle }: { state: PocOrderState; handle: boolean }) {
  const byId = (id: string | number) => state.order.find((item) => item.id === id)?.name ?? String(id);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: handle ? { distance: 5 } : { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const announcements: Announcements = {
    onDragStart: ({ active }) => `${byId(active.id)} をつかみました。`,
    onDragOver: ({ active, over }) =>
      over ? `${byId(active.id)} を ${byId(over.id)} の位置へ動かしています。` : `${byId(active.id)} は、置ける場所の外にあります。`,
    onDragEnd: ({ active, over }) =>
      over ? `${byId(active.id)} を ${byId(over.id)} の位置に置きました。` : `${byId(active.id)} を元の位置に置きました。`,
    onDragCancel: ({ active }) => `並べ替えを取り消しました。${byId(active.id)} は元の位置のままです。`,
  };

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const ids = state.getOrder().map((item) => item.id);
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    state.commit(arrayMove(ids, from, to));
  }

  return (
    <DndContext
      // SSR と画面が動き出した後で、読み上げ用の要素の id がずれないよう固定する
      id="poc-dndkit"
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "Space キーでつかみ、上下の矢印キーで動かし、もう一度 Space キーで置きます。Esc キーで取り消します。",
        },
      }}
    >
      <SortableContext items={state.order.map((item) => item.id)} strategy={verticalListSortingStrategy}>
        <ol className="flex flex-col gap-4">
          {state.order.map((item) => (
            <SortableCard key={item.id} item={item} handle={handle} onButton={state.pressButton} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}
