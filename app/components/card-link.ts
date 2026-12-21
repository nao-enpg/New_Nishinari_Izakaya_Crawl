// カード全体を押して詳細へ（specs/018-card-link の research.md R-01・R-03、FR-001〜FR-004・FR-006。差分台帳 C-039）。
// カード（<article>）の押しを受け、押した所が操作の部品でなければ、カードの中の詳細へのリンク（店名・「見る」）の click() を呼ぶ。
// - リンクを重ねない（旅程表の詳細でカード全体をつかむドラッグを止めない、文字を選べる）。写真の部品の上には、Issue #92 から
//   押しを受けるだけの透明の覆い（card-photo.tsx。リンクではない）を重ねる
// - カードに役割・Tab の止まる所・読み上げの名前を足さない。キーボードと読み上げは今のリンクのまま（FR-006）。JavaScript が無いときは何もしない
// - 移るかの判断は app/lib/card-link.ts の shouldFollowCardClick。ここは DOM から値を作るだけ
//   （押した所からカードの手前までの要素は composedPath() で集める。閉じた shadow DOM の中は入らず、部品の外枠〈gmp-…〉までが入る）
// - ドラッグ（旅程表の詳細の持ち主のカード）: dragging が true になったら印を立て、次に押し始めるまでの押しでは移らない（R-03。
//   dnd-kit のドラッグを離したときにブラウザが出すクリックで、店の詳細へ移らないように）
import { useCallback, useEffect, useRef, type MouseEvent, type PointerEvent } from "react";

import { CARD_CONTROL_SELECTOR, shouldFollowCardClick, type CardClickPathEntry } from "~/lib/card-link";

export type UseCardLinkOptions = {
  /** 押せるカードか（載せていない店の旅程表の店のカードは false。リンクが無いので何もしない） */
  enabled?: boolean;
  /** ドラッグ中か（旅程表の詳細の持ち主のカード。PlanItemCard の dragging） */
  dragging?: boolean;
};

export type CardLinkProps = {
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
};

/** カードの中で文字を選んでいるか（選んだ範囲の端がカードの中にあり、空でない） */
function isSelectingIn(card: HTMLElement): boolean {
  const selection = window.getSelection();
  if (selection === null || selection.isCollapsed || selection.toString().trim() === "") return false;
  return card.contains(selection.anchorNode) || card.contains(selection.focusNode);
}

/** 押した所からカードの手前までの要素の並び（composedPath() の先頭から、カードに当たるまで） */
function pathToCard(event: MouseEvent<HTMLElement>, card: HTMLElement): CardClickPathEntry[] {
  const path: CardClickPathEntry[] = [];
  for (const target of event.nativeEvent.composedPath()) {
    if (target === card) break;
    if (!(target instanceof Element)) continue;
    path.push({
      tagName: target.tagName,
      role: target.getAttribute("role"),
      contentEditable: target instanceof HTMLElement && target.isContentEditable,
    });
  }
  return path;
}

/**
 * 押した点が、カードの中の操作の部品の枠の内にあるか（Google の部品は見ない。写真の上の覆いを押した点は部品の枠の内になるため。Issue #92）。押しを受けない部品（送っている間のハートは pointer-events: none）を押すと、
 * 押しが下のカードに抜けて並びに部品が入らないので、点の位置で見る（F18 の CI で、送っている間のハートをもう一度押すと詳細へ移っていた）
 */
function isOnControl(event: MouseEvent<HTMLElement>, card: HTMLElement): boolean {
  const { clientX: x, clientY: y } = event;
  for (const control of card.querySelectorAll(CARD_CONTROL_SELECTOR)) {
    const rect = control.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return true;
  }
  return false;
}

/**
 * カード全体を押して詳細へ。返す linkRef をカードの中の詳細へのリンクに、cardProps をカードの <article> に付ける。
 * enabled が false なら cardProps は空（押しても何もしない）。
 */
export function useCardLink({ enabled = true, dragging = false }: UseCardLinkOptions = {}) {
  const linkRef = useRef<HTMLAnchorElement>(null);
  const dragged = useRef(false);

  useEffect(() => {
    if (dragging) dragged.current = true;
  }, [dragging]);

  const onPointerDown = useCallback(() => {
    dragged.current = false;
  }, []);

  const onClick = useCallback((event: MouseEvent<HTMLElement>) => {
    const link = linkRef.current;
    if (link === null) return;
    const card = event.currentTarget;
    const follow = shouldFollowCardClick({
      button: event.button,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      defaultPrevented: event.defaultPrevented,
      selecting: isSelectingIn(card),
      dragged: dragged.current,
      onControl: isOnControl(event, card),
      path: pathToCard(event, card),
    });
    if (follow) link.click();
  }, []);

  const cardProps: CardLinkProps = enabled ? { onClick, onPointerDown } : {};
  return { linkRef, cardProps };
}
