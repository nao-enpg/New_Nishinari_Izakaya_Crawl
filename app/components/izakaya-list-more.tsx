// 一覧の件数の文と「次の10件を表示」のボタン（specs/008-izakaya-list-more の contracts/screens.md の「件数の文とボタン」、data-model.md の 2・5、
// research.md S-03・R-03、spec の FR-002・FR-004・FR-006、tasks.md T009）。
// - カードの並びの直後に置く。上から、件数の文（`<p role="status">`。条件に合う店が10件を超えるときだけ。全部を出した後も残す）、ボタン（残りがあるときだけ）
// - 件数の文は状態の知らせ（role="status"）。押した後に文字が変わると読み上げられる。最初の描画では読み上げない
// - ボタンは見た目が outline のボタン、中身はふつうの <a>（React Router の <Link> にしない。<Link> は自分で # 付きの URL に移って履歴を足すため）。
//   href は呼ぶ側が作る（izakayasMoreHref。JavaScript が無いとき・動き出す前は、ふつうのリンクとして # 付きの URL に移る）。
//   押したときの扱い（既定の動きを止めて navigate する）は呼ぶ側の onClick（この部品はリンクを描くだけ）
// - 文言は辞書（izakayas.index.show_more・show_remaining・shown_count）。数は fillMessage で差し込む（半角の数字のまま）
// - マイページのお気に入り（差分台帳 C-045。2026-12-24 Nao）も、この部品と useListMoreClick をそのまま使う（文言も同じ辞書）
// - useListMoreClick（押したときの扱い）: 一覧（app/routes/izakayas.tsx）にあったものを、マイページと共有するためにここへ移した（中身は変えない）
import { useEffect, useRef, type MouseEvent } from "react";
import { useLocation, useNavigate } from "react-router";

import { Button } from "~/components/ui/button";
import { useT } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { LIST_MORE_STEP as STEP, type ListMoreState } from "~/lib/izakaya-list-more";
import { withShown } from "~/lib/izakaya-search";


export type IzakayaListMoreProps = {
  /** 条件に合う店の数 */
  total: number;
  /** listMoreState(total, shown) の値 */
  state: ListMoreState;
  /** ボタンのリンク先（izakayasMoreHref。今の URL の shown だけを置き換え、足す最初の店のカードの # を付けたもの）。ボタンを出さないときは使わない */
  href: string;
  /** 押したとき（JavaScript が動いているとき）。修飾キー・中ボタンの判定と navigate は呼ぶ側 */
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
};

export function IzakayaListMore({ total, state, href, onClick }: IzakayaListMoreProps) {
  const t = useT();
  if (!state.showCount && !state.showButton) return null;
  const label = state.remaining >= STEP ? t.izakayas.index.show_more : fillMessage(t.izakayas.index.show_remaining, { n: state.remaining });
  return (
    <div className="flex flex-col items-center gap-2 pt-2">
      {state.showCount && (
        <p role="status" className="text-sm text-muted-foreground">
          {fillMessage(t.izakayas.index.shown_count, { total, shown: state.visible })}
        </p>
      )}
      {state.showButton && (
        <Button asChild variant="outline" size="lg">
          <a href={href} onClick={onClick} data-testid="izakaya-list-more">
            {label}
          </a>
        </Button>
      )}
    </div>
  );
}

export type UseListMoreClickOptions<T extends { id: number }> = {
  /** 条件に合うものの全部（表示順） */
  items: readonly T[];
  /** 今カードにしているもの（items の先頭から state.visible 件。近い10件などで差し替えたときはその値） */
  visibleItems: readonly T[];
  /** listMoreState(items.length, shown) の値。段階表示をしないとき（近い10件）は null */
  state: ListMoreState | null;
  /** 条件の比べ方の鍵（パスと、shown を除いたクエリ）。変わったら、頼んだ件数とフォーカスの先を捨てる */
  conditionKey: string;
  /** 移る先を作るもとのクエリ（location.search の形。一覧は種を付けたもの） */
  search: string;
  /** 今の URL の shown（parseShown の値） */
  shown: number;
  /** カードの `<article id>`（押した後のフォーカスの先） */
  anchorId: (id: number) => string;
};

/**
 * 「次の10件を表示」を押したときの扱い（specs/008-izakaya-list-more の research.md R-03）。
 * JavaScript が動いていれば、修飾キー・中ボタンでない押下の既定の動きを止め、navigate（# なし、replace、preventScrollReset、defaultShouldRevalidate: false）で
 * shown だけを置き換えた URL に移る（loader を呼ばない）。素早く2回押したとき（描画の前の2回目）は、頼んだ件数から10件を足す。
 * 足した最初のものの番号を覚え、そのカードが出た後に見出しのリンクへ focus()
 */
export function useListMoreClick<T extends { id: number }>({
  items,
  visibleItems,
  state,
  conditionKey,
  search,
  shown,
  anchorId,
}: UseListMoreClickOptions<T>): (event: MouseEvent<HTMLAnchorElement>) => void {
  const navigate = useNavigate();
  const location = useLocation();
  // 頼んだ件数は、押したときの「shown 以外のクエリ」と組で持つ（ほかの移動の後に古い値を使わない）
  const requestedShownRef = useRef<{ rest: string; shown: number } | null>(null);
  // 最後の押下で足した最初のものの番号。そのカードが出た後に、見出しのリンクへフォーカスを移す
  const focusIdRef = useRef<number | null>(null);
  // URL の shown が頼んだ件数に追いついた・条件が変わったら、頼んだ件数を空にする。条件が変わったときは、フォーカスの先も空にする
  // （後の検索の結果にそのものが入っても、フォーカスを急に動かさない）
  useEffect(() => {
    const requested = requestedShownRef.current;
    if (requested === null) return;
    if (requested.rest !== conditionKey) {
      requestedShownRef.current = null;
      focusIdRef.current = null;
    } else if (shown >= requested.shown) {
      requestedShownRef.current = null;
    }
  }, [conditionKey, shown]);
  useEffect(() => {
    const id = focusIdRef.current;
    if (id === null || !visibleItems.some((item) => item.id === id)) return;
    focusIdRef.current = null;
    document.getElementById(anchorId(id))?.querySelector<HTMLElement>("h2 a")?.focus();
  }, [visibleItems]);

  return (event) => {
    // 別のタブで開く操作（修飾キー・中ボタン）は、ブラウザに任せる（# 付きの URL のまま）
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (state === null) return;
    const rest = conditionKey;
    const requested = requestedShownRef.current;
    // 描画の前の2回目の押下は、1回目で頼んだ件数から足す（同じ10件を2回足さない）
    const base = requested !== null && requested.rest === rest && requested.shown > state.visible ? requested.shown : state.visible;
    if (base >= items.length) return;
    const next = base + STEP;
    requestedShownRef.current = { rest, shown: next };
    focusIdRef.current = items[base]!.id;
    void navigate(
      { pathname: location.pathname, search: withShown(search, next) },
      { replace: true, preventScrollReset: true, defaultShouldRevalidate: false },
    );
  };
}
