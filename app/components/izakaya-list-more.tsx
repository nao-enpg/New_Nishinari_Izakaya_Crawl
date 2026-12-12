// 一覧の件数の文と「次の10件を表示」のボタン（specs/008-izakaya-list-more の contracts/screens.md の「件数の文とボタン」、data-model.md の 2・5、
// research.md S-03・R-03、spec の FR-002・FR-004・FR-006、tasks.md T009）。
// - カードの並びの直後に置く。上から、件数の文（`<p role="status">`。条件に合う店が10件を超えるときだけ。全部を出した後も残す）、ボタン（残りがあるときだけ）
// - 件数の文は状態の知らせ（role="status"）。押した後に文字が変わると読み上げられる。最初の描画では読み上げない
// - ボタンは見た目が outline のボタン、中身はふつうの <a>（React Router の <Link> にしない。<Link> は自分で # 付きの URL に移って履歴を足すため）。
//   href は呼ぶ側が作る（izakayasMoreHref。JavaScript が無いとき・動き出す前は、ふつうのリンクとして # 付きの URL に移る）。
//   押したときの扱い（既定の動きを止めて navigate する）は呼ぶ側の onClick（この部品はリンクを描くだけ）
// - 文言は辞書（izakayas.index.show_more・show_remaining・shown_count）。数は fillMessage で差し込む（半角の数字のまま）
import type { MouseEvent } from "react";

import { Button } from "~/components/ui/button";
import { useT } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import type { ListMoreState } from "~/lib/izakaya-list-more";

/** 押すたびに足す件数（これ以上残っていれば「次の10件を表示」） */
const STEP = 10;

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
