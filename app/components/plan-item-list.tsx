// 旅程表の店の並び（詳細。持ち主は並べ替え・外す、持ち主でなければ読むだけ。specs/005-plans の research.md S-01・S-02・R-05・R-06・R-13、data-model.md の 6、
// contracts/screens.md の「共通」「詳細」の並べ替え、contracts/http.md の「並べ替え」、tasks.md T041・T042）。
// - 持ち主でないとき: dnd-kit を使わず、PlanItemCard を並べるだけ（ボタンも出さない）
// - 持ち主のとき: dnd-kit の DndContext・SortableContext。センサーは MouseSensor（5px 動かしたら開始）と TouchSensor（250ms の長押し。その間に 5px 動けばスクロール）だけ
//   （KeyboardSensor は付けない。キーボードと読み上げソフトは「上へ」「下へ」で並べ替える）。カードには listeners だけを付け、attributes（role・tabIndex・aria-*）は付けない。
//   押し始めがリンク・ボタン・入力の部品なら、ドラッグを始めない（composedPath() で、shadow DOM の中も見る。F17 で店のカードの写真の部品は外したが、見方はそのまま）
// - dnd-kit の既定の読み上げ（英語の直書き）は出さない: announcements はどれも undefined を返し、screenReaderInstructions.draggable は並べ替えの説明（plans.show.description）。
//   知らせは自前の読み上げの領域（aria-live="polite"）だけで出す
// - 状態（data-model.md の 6）: order（画面の順）・confirmed（サーバーが受け付けた最後の順。useRef）・pending（保存中に動かしたときの次に送る順。最後の1つだけ。useRef）・
//   source（order・confirmed を作ったときの loader の items）。描画の中で今の items と違えば、order・confirmed を作り直し、pending を捨てる（店を外した後・409 の読み直しの後）
// - 動かしたらすぐ order を変え、useFetcher で PATCH /izakaya_plans/<動かした行>/reorder?locale=<言語>（JSON `{ order }`）。要求は1つずつ。
//   成功なら confirmed を送った順に。失敗（どれも）なら order を confirmed に戻し、帯の知らせ（noticeKeyFor("reorder", 失敗の種類)。通信・サーバーは
//   action_*_failure、ログインが切れたはログインのリンク付き、409 は notice の plans_reorder_conflict、ほかは plans_reorder_danger。
//   specs/007-error-notices の research.md R-02）を出し、pending を捨てる。409 は画面の値を読み直す。送り始めたら帯を消す
// - 「上へ」「下へ」: <button type="button">。端は aria-disabled="true"（押しても何もしない。disabled にしない＝フォーカスを失わない）。動き出すまで disabled。
//   押した後、DOM の並べ替えで外れたフォーカスを、動かした店の同じボタンに戻す。保存に失敗して元の順に戻したときも、最後に「上へ」「下へ」で動かしたボタンに戻す
//   （最後に動かしたボタンのキーは、応答を扱い終えるまで持つ。ドラッグで動かしたときは持たない）。
//   ただし失敗のときは、フォーカスが外れている（body）か一覧の中にあるときだけ戻す（応答を待つ間に利用者が一覧の外へ移ったら、奪わない）
// - 並べ替えの格子は、画面の幅で 1〜3 列になる。列をまたぐので、並べ替えの計算は rectSortingStrategy（格子向け。1 列でも同じ動き）
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
} from "@dnd-kit/core";
import { rectSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent, type SyntheticEvent, type TouchEvent } from "react";
import { useFetcher, useRevalidator } from "react-router";

import { ActionRoutePreload } from "~/components/action-route-preload";
import { noticeKeyFor } from "~/lib/action-notice";
import { DeleteButton } from "~/components/delete-button";
import { useHydrated } from "~/components/locale-link";
import { PlanItemCard } from "~/components/plan-item-card";
import { Button } from "~/components/ui/button";
import { useLocale, useT, withLocale } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { useActionNotice } from "~/lib/auth/client-flash";
import { moveItem, moveItemTo } from "~/lib/plans/rules";
import type { ReorderActionResult } from "~/routes/izakaya-plan-reorder";

/** 旅程表の店（loader の items の1件。data-model.md の 4） */
export type PlanItemListItem = { id: number; izakayaId: number; name: string; listed: boolean; placeId: string | null };

export type PlanItemListProps = {
  items: PlanItemListItem[];
  /** 旅程表の持ち主か（持ち主だけが、並べ替え・外すを使える） */
  mine: boolean;
};

/** 並べ替えの経路の番号（app/routes.ts のファイル名から React Router が付ける） */
const REORDER_ROUTE_ID = "routes/izakaya-plan-reorder";
/** 店を外す経路の ID（app/routes.ts の routes/izakaya-plan.tsx） */
const ITEM_DESTROY_ROUTE_ID = "routes/izakaya-plan";

const LIST_CLASS = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3";

export function PlanItemList({ items, mine }: PlanItemListProps) {
  if (!mine) {
    return (
      <ol className={LIST_CLASS}>
        {items.map((item, index) => (
          <li key={item.id}>
            <PlanItemCard position={index + 1} item={item} />
          </li>
        ))}
      </ol>
    );
  }
  return <SortablePlanItems items={items} />;
}

/** 押し始めた場所が、リンク・ボタン・入力の部品か（shadow DOM の中も、composedPath() で見る） */
const INTERACTIVE_TAGS = new Set(["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA"]);
function startsOnInteractive(event: SyntheticEvent): boolean {
  const path = event.nativeEvent.composedPath();
  return path.some((target) => target instanceof Element && INTERACTIVE_TAGS.has(target.tagName));
}

/** 何も読み上げない（dnd-kit の既定の英語の読み上げを出さない。S-01） */
const SILENT_ANNOUNCEMENTS: Announcements = {
  onDragStart: () => undefined,
  onDragMove: () => undefined,
  onDragOver: () => undefined,
  onDragEnd: () => undefined,
  onDragCancel: () => undefined,
};

type Move = { order: number[]; movedId: number };

function SortablePlanItems({ items }: Omit<PlanItemListProps, "mine">) {
  const t = useT();
  const locale = useLocale();
  const hydrated = useHydrated();
  const dndId = useId();
  const fetcher = useFetcher<ReorderActionResult>();
  const revalidator = useRevalidator();
  const { show, clear } = useActionNotice();

  // ---- 状態（data-model.md の 6） ----
  const idsOf = (list: PlanItemListItem[]) => list.map((item) => item.id);
  const [source, setSource] = useState(items);
  const [order, setOrder] = useState(() => idsOf(items));
  const confirmed = useRef<number[]>(order);
  const pending = useRef<Move | null>(null);
  /** 保存中の要求（無ければ null）。fetcher.state の反映を待たず、続けて動かしたときに1つずつにするため */
  const sending = useRef<Move | null>(null);
  /** 並べ替えの後に、フォーカスを戻すボタンのキー（`<行の番号>:<up|down>`）と、失敗で元の順に戻したときか（そのときはフォーカスを奪わない）。戻したら null */
  const focusAfterMove = useRef<{ key: string; afterRevert: boolean } | null>(null);
  /** 並べ替えの格子（失敗で戻すときに、フォーカスが一覧の中にあるかを見る） */
  const listRef = useRef<HTMLOListElement>(null);
  /** 最後に「上へ」「下へ」で動かしたボタンのキー。ドラッグで動かしたら null。応答を扱い終えるまで持つ（失敗で元の順に戻すときに、フォーカスを戻す先） */
  const lastMovedButton = useRef<string | null>(null);
  // loader の items が替わったら（店を外した後・409 の読み直しの後）、画面の順を作り直す（保存中の次の順は捨てる）
  if (source !== items) {
    const ids = idsOf(items);
    setSource(items);
    setOrder(ids);
    confirmed.current = ids;
    pending.current = null;
  }

  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const ordered = order.map((id) => byId.get(id)).filter((item): item is PlanItemListItem => item !== undefined);

  // ---- 読み上げの領域（いったん空にしてから入れる。同じ文が続いても読まれる） ----
  const [announcement, setAnnouncement] = useState("");
  const announceTimer = useRef<number | null>(null);
  const announce = useCallback((message: string) => {
    if (announceTimer.current !== null) window.clearTimeout(announceTimer.current);
    setAnnouncement("");
    announceTimer.current = window.setTimeout(() => {
      announceTimer.current = null;
      setAnnouncement(message);
    }, 50);
  }, []);
  useEffect(
    () => () => {
      if (announceTimer.current !== null) window.clearTimeout(announceTimer.current);
    },
    [],
  );

  // ---- 保存 ----
  const send = useCallback(
    (move: Move) => {
      sending.current = move;
      clear();
      void fetcher.submit(
        { order: move.order },
        { method: "patch", action: withLocale(`/izakaya_plans/${move.movedId}/reorder`, locale), encType: "application/json" },
      );
    },
    [fetcher, locale, clear],
  );

  // 応答は、送信ごとに1回だけ扱う（idle に戻ったときに見る。結果のオブジェクトは送信ごとに替わる）
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    const result = fetcher.data;
    const done = sending.current;
    sending.current = null;
    if (result.ok) {
      if (done !== null) confirmed.current = done.order;
      // 保存中に動かしていたら、その最後の順を送る（最後に動かしたボタンのキーは、その応答まで持つ）
      const next = pending.current;
      pending.current = null;
      if (next !== null) send(next);
      else lastMovedButton.current = null;
      return;
    }
    // 失敗: 並べ替える前の順（サーバーが受け付けた最後の順）に戻し、知らせを出す。次に送る順は捨てる。組が合わなかった（409）ときは、画面の値を読み直す
    // 最後に「上へ」「下へ」で動かしていたら、そのボタンにフォーカスを戻す（順を戻した後の effect で戻す）
    pending.current = null;
    focusAfterMove.current = lastMovedButton.current === null ? null : { key: lastMovedButton.current, afterRevert: true };
    lastMovedButton.current = null;
    setOrder(confirmed.current);
    show(noticeKeyFor("reorder", result.error) ?? { type: "danger", key: "plans_reorder_danger" });
    if (result.error === "conflict") void revalidator.revalidate();
  }, [fetcher.state, fetcher.data, send, show, revalidator]);

  /** 新しい順にする（画面の順をすぐ変え、保存の要求を出す。保存中なら、次に送る順として覚える） */
  const commit = useCallback(
    (next: number[], movedId: number) => {
      setOrder(next);
      const name = byId.get(movedId)?.name ?? "";
      announce(fillMessage(t.plans.show.moved, { name, n: next.indexOf(movedId) + 1 }));
      const move: Move = { order: next, movedId };
      if (sending.current !== null) pending.current = move;
      else send(move);
    },
    [announce, byId, send, t.plans.show.moved],
  );

  // ---- ドラッグ ----
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );
  const accessibility = useMemo(
    () => ({ announcements: SILENT_ANNOUNCEMENTS, screenReaderInstructions: { draggable: t.plans.show.description } }),
    [t.plans.show.description],
  );
  function onDragEnd({ active, over }: DragEndEvent) {
    if (over === null || active.id === over.id) return;
    const movedId = Number(active.id);
    lastMovedButton.current = null; // ドラッグで動かしたときは、フォーカスを戻さない
    commit(moveItemTo(order, movedId, Number(over.id)), movedId);
  }

  // ---- 「上へ」「下へ」 ----
  const buttonRefs = useRef(new Map<string, HTMLButtonElement>());
  function move(itemId: number, direction: "up" | "down") {
    const next = moveItem(order, itemId, direction);
    if (next === null) return; // 先頭の「上へ」・最後の「下へ」は、何もしない
    const key = `${itemId}:${direction}`;
    focusAfterMove.current = { key, afterRevert: false };
    lastMovedButton.current = key;
    commit(next, itemId);
  }
  // DOM の並べ替えで外れたフォーカスを、動かした店の同じボタンに戻す
  useEffect(() => {
    const target = focusAfterMove.current;
    if (target === null) return;
    focusAfterMove.current = null;
    if (target.afterRevert) {
      // 失敗で戻したとき: 利用者が一覧の外の部品にいるなら、そのままにする
      const active = document.activeElement;
      const lost = active === null || active === document.body;
      if (!lost && !(listRef.current?.contains(active) ?? false)) return;
    }
    buttonRefs.current.get(target.key)?.focus();
  }, [order]);

  // 並べ替えの経路（clientAction がある）を、画面が動き出した後に先に読んでおく（T075・FR-016。F7 で共通の部品 ActionRoutePreload にした。
  // specs/007-error-notices の research.md R-03、tasks.md T015）。最初の並べ替えの送信で通信が切れても、2回目からと同じく「元の順に戻して知らせを出す」になる。
  // 並べ替えの経路は、番号が何でも同じ経路なので、最初の行の番号を使う（この部品は店が1件以上のときだけ描かれる）
  const prefetchAction = items[0] !== undefined ? withLocale(`/izakaya_plans/${items[0].id}/reorder`, locale) : null;

  return (
    <>
      {prefetchAction !== null && (
        <ActionRoutePreload
          action={prefetchAction}
          method="patch"
          routeId={REORDER_ROUTE_ID}
          // ほかの行の並べ替えの送り先も、経路の情報を先に取る（番号の入った経路は URL ごとに取りに行くため。F7 の tasks.md T039）
          discoverActions={items.map((item) => withLocale(`/izakaya_plans/${item.id}/reorder`, locale))}
        />
      )}
      {/* 店を外す経路（clientAction がある）も先に読む（最初の送信で通信が切れても帯で知らせるため。F7 の tasks.md T039） */}
      {items[0] !== undefined && (
        <ActionRoutePreload action={withLocale(`/izakaya_plans/${items[0].id}`, locale)} method="delete" routeId={ITEM_DESTROY_ROUTE_ID} />
      )}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} accessibility={accessibility} onDragEnd={onDragEnd}>
        <SortableContext items={order} strategy={rectSortingStrategy}>
          <ol ref={listRef} className={LIST_CLASS}>
            {ordered.map((item, index) => (
              <SortableItem key={item.id} id={item.id}>
                {(dragging) => (
                  <PlanItemCard
                    position={index + 1}
                    item={item}
                    draggable
                    dragging={dragging}
                    actions={({ headingId, positionId }) => (
                      <>
                        <DeleteButton
                          action={withLocale(`/izakaya_plans/${item.id}`, locale)}
                          operation="plan_item_destroy"
                          confirmMessage={t.plans.show.confirm_delete}
                          label={t.plans.show.delete}
                          labelledBy={[headingId, positionId]}
                        />
                        {/* 「上へ」「下へ」は1組で折り返す（狭い幅の英語で「Move down」だけが次の行に落ちないように。2026-12-24）。組が1行に入らない幅（320px の英語）では組の中でも折り返し、横にはみ出さない */}
                        <div className="flex flex-wrap gap-2">
                        {(["up", "down"] as const).map((direction) => (
                          <MoveButton
                            key={direction}
                            direction={direction}
                            label={direction === "up" ? t.plans.show.move_up : t.plans.show.move_down}
                            disabled={!hydrated}
                            atEnd={direction === "up" ? index === 0 : index === ordered.length - 1}
                            labelledBy={[headingId, positionId]}
                            onMove={() => move(item.id, direction)}
                            buttonRef={(element) => {
                              const key = `${item.id}:${direction}`;
                              if (element === null) buttonRefs.current.delete(key);
                              else buttonRefs.current.set(key, element);
                            }}
                          />
                        ))}
                        </div>
                      </>
                    )}
                  />
                )}
              </SortableItem>
            ))}
          </ol>
        </SortableContext>
      </DndContext>
    </>
  );
}

/** 並べ替えできる1件分の `<li>`。つかむ受け口（listeners）だけを付け、attributes（role・tabIndex・aria-*）は付けない */
function SortableItem({ id, children }: { id: number; children: (dragging: boolean) => React.ReactNode }) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id });
  const guarded: Record<string, (event: never) => void> = {};
  for (const [name, handler] of Object.entries(listeners ?? {})) {
    guarded[name] = (event: SyntheticEvent) => {
      // リンク・ボタン・入力の部品で押し始めたときは、ドラッグを始めない
      if (startsOnInteractive(event)) return;
      (handler as (event: MouseEvent | TouchEvent) => void)(event as MouseEvent | TouchEvent);
    };
  }
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, position: "relative", zIndex: isDragging ? 10 : undefined }}
      {...guarded}
    >
      {children(isDragging)}
    </li>
  );
}

type MoveButtonProps = {
  direction: "up" | "down";
  label: string;
  /** 画面が動き出すまで true（JavaScript が無いと並べ替えられない） */
  disabled: boolean;
  /** 先頭の「上へ」・最後の「下へ」。押しても何もしない（disabled にしない＝フォーカスを失わない） */
  atEnd: boolean;
  /** 読み上げの名前に足す要素の id（ボタンの文字の後ろに続ける） */
  labelledBy: readonly string[];
  onMove: () => void;
  buttonRef: (element: HTMLButtonElement | null) => void;
};

function MoveButton({ direction, label, disabled, atEnd, labelledBy, onMove, buttonRef }: MoveButtonProps) {
  const labelId = useId();
  const Icon = direction === "up" ? ArrowUp : ArrowDown;
  return (
    <Button
      ref={buttonRef}
      type="button"
      variant="outline"
      size="lg"
      disabled={disabled}
      aria-disabled={atEnd ? "true" : undefined}
      aria-labelledby={[labelId, ...labelledBy].join(" ")}
      className="h-11 min-w-11 px-4 aria-disabled:opacity-50"
      onClick={() => {
        if (atEnd) return;
        onMove();
      }}
    >
      <Icon aria-hidden="true" />
      <span id={labelId}>{label}</span>
    </Button>
  );
}

