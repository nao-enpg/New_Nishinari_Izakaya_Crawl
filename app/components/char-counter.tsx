// 残りの文字数（specs/007-error-notices の research.md R-09、contracts/screens.md の 4、tasks.md T014）。
// - 画面が動き出す前（サーバーの描画・JavaScript が無いとき）: 決まりの説明（hint。呼ぶ側が今の訳語を渡す）
// - 動き出した後: 上限以下は「残り◯文字」（ふつうの色）、超えたら「◯文字多い」を印（△）と誤りの色で（CharCounterText）。
//   どちらも同じ id で出すので、欄の aria-describedby から説明として聞ける。入力のたびには読み上げない
// - 上限を超えた瞬間だけ、見えない role="status" の領域に「◯文字までです」を1回出す（戻ってまた超えたら、もう一度）
// - 送ることは止めない（maxLength を付けない）。数え方はサーバーの検証と同じ（charCount → countGraphemes）
import { TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { FieldTextTone } from "~/components/field-error";
import { useHydrated } from "~/components/locale-link";
import { useT } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { charCount } from "~/lib/char-count";

export type CharCounterProps = {
  /** 欄の aria-describedby が指す id（決まりの説明と残りの文字数で同じ） */
  id: string;
  /** 欄の今の値 */
  value: string;
  /** 上限（書記素の数。NAME_MAX_GRAPHEMES などの今の定数） */
  max: number;
  /** 動き出す前に出す決まりの説明（例「必須・50 文字まで」） */
  hint: string;
  /** 写真の上の暗い面（bg-photo-scrim）では "photo"（面の文字の色。FieldError と同じ） */
  tone?: FieldTextTone;
};

/** 超えていない（over が 0）から超えた（over が 1 以上）に変わったときだけ真（読み上げる時） */
export function limitCrossed(previousOver: number, over: number): boolean {
  return previousOver === 0 && over > 0;
}

/** 動き出した後の文（残り◯文字／◯文字多い） */
export function CharCounterText({ id, value, max, tone = "default" }: { id: string; value: string; max: number; tone?: FieldTextTone }) {
  const t = useT();
  const { remaining, over } = charCount(value, max);
  const photo = tone === "photo";
  if (over > 0) {
    return (
      <p id={id} className={`flex items-start gap-1.5 text-sm ${photo ? "text-photo-foreground" : "text-destructive"}`}>
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>{fillMessage(t.char_count.over, { n: over })}</span>
      </p>
    );
  }
  return (
    <p id={id} className={`text-sm ${photo ? "text-photo-foreground" : "text-muted-foreground"}`}>
      {fillMessage(t.char_count.remaining, { n: remaining })}
    </p>
  );
}

export function CharCounter({ id, value, max, hint, tone = "default" }: CharCounterProps) {
  const t = useT();
  const hydrated = useHydrated();
  const { over } = charCount(value, max);

  // 超えた瞬間だけ読み上げる（いったん空にしてから入れる。同じ文でも、もう一度読まれる）
  const [announcement, setAnnouncement] = useState("");
  const previousOver = useRef(over);
  const timer = useRef<number | null>(null);
  useEffect(() => {
    const crossed = limitCrossed(previousOver.current, over);
    previousOver.current = over;
    if (over === 0) setAnnouncement("");
    if (!crossed) return;
    if (timer.current !== null) window.clearTimeout(timer.current);
    setAnnouncement("");
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setAnnouncement(fillMessage(t.char_count.limit_reached, { max }));
    }, 50);
  }, [over, max, t.char_count.limit_reached]);
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  if (!hydrated) {
    return (
      <p id={id} className={`text-sm ${tone === "photo" ? "text-photo-foreground" : "text-muted-foreground"}`}>
        {hint}
      </p>
    );
  }
  return (
    <>
      <CharCounterText id={id} value={value} max={max} tone={tone} />
      <span role="status" className="sr-only">
        {announcement}
      </span>
    </>
  );
}
