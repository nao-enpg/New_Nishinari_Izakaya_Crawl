// 確認つきの削除のボタン（旅程表の店を外す。F5 の US4 で旅程表の削除にも使う。specs/005-plans の research.md S-03・R-07、contracts/screens.md の「共通」、tasks.md T039）。
// - 画面が動き出すまで `disabled`（useHydrated）。JavaScript が無いと消せない（確認を経ずに消さない。差分台帳 C-022）。
//   店を外す経路は DELETE だけを受けるので、disabled を外されて POST が送られても消えない（contracts/http.md の R18）
// - 押すと画面の中の確認（app/components/ui/alert-dialog.tsx。題は確認の文言、ボタンは「キャンセル」と、このボタンと同じ文字の「削除」）を出す。
//   ブラウザ標準の確認（window.confirm）は使わない（Issue #85。C-022）: iPhone の Safari は、画面を移って（history.pushState）戻った後に、
//   確認を出さずに false を返すため、押しても何も起きなくなっていた。キャンセル・Esc では送らない。開いたときのフォーカスは「キャンセル」（Radix の決まり。誤って消さない）
// - ボタンは今までどおり `<fetcher.Form method="delete" action=…>`（HTML では method="post"）の中に置く（隠した inline=1 の欄も）。ボタンは type="button" で、
//   押してもフォームは送らない。確認の「削除」で、そのフォームを `fetcher.submit(form, { method: "delete", action })` で送る（本文は inline=1）。
//   通信・サーバーの失敗（clientAction の { ok: false, error }）は画面を移らずに帯に出す（specs/007-error-notices の S-04、research.md R-03、tasks.md T038）。送り始めたら帯を消す
// - 読み上げの名前は「ボタンの文字 + labelledBy の各要素」（同じ名前のボタンが並ぶため。呼ぶ側が見出し・位置の id を渡す。S-02）
// - F14（specs/014-in-page-actions の research.md R-01・R-03・R-05・S-03 の A。差分台帳 C-036）: 送る本文に inline=1 を付け、画面を移らずに送る
//   （経路は 200 の { ok: true } か失敗の値を返す）。成功の値が届いたら（読み直しの前。カードはまだある）、フォーカスがボタンにあれば
//   （確認を閉じた後は、Radix がフォーカスをボタンに戻す。戻る前なら body）次のカードの見出しへ移し（focusTargetAfterRemoval）、帯に成功の知らせを出す（noticeForActionSuccess）。
//   読み直しで、カードは画面から消える（成功の値が届くのは fetcher.state が "loading" のときで、読み直しが終わるとこの部品ごと外れるので、idle を待たない）。
//   失敗の値（通信・サーバー・ログイン切れ・すでに無い）は帯（noticeForActionResult）。送っている間は押しても開かない（aria-disabled。フォーカスを失わない）
// - F23（specs/023-izakaya-reviews の research.md R-09・R-15、contracts/screens.md の 6、tasks.md T045）: 操作 review_destroy（自分のクチコミを消す）を足した。
//   消えた後のフォーカスの先は、呼ぶ側が focusAfterRemoval で渡せる（クチコミは節の見出しへ）。渡さなければ今の focusTargetAfterRemoval（次のカードの見出し）
// - 確認はカードの外（body の直下）に描かれるが、React のイベントは部品の木をたどってカードまで届く。確認の中の押し・長押しで、
//   カード全体のリンク（F18 の useCardLink）や並べ替えのドラッグ（plan-item-list.tsx の SortableItem）が動かないように、確認から来たイベントはここで止める
import { useEffect, useId, useRef, useState, type SyntheticEvent } from "react";
import { useFetcher } from "react-router";

import { useHydrated } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { useT } from "~/i18n";
import { noticeForActionResult, noticeForActionSuccess } from "~/lib/action-notice";
import { useActionNotice } from "~/lib/auth/client-flash";
import { focusTargetAfterRemoval } from "~/lib/focus-after-removal";

export type DeleteButtonProps = {
  /** 送り先（`/izakaya_plans/<行の番号>?locale=<言語>` など） */
  action: string;
  /** 操作（帯の知らせの選び方。旅程表の削除は plan_destroy、店を外すは plan_item_destroy、自分のクチコミを消すは review_destroy） */
  operation: "plan_destroy" | "plan_item_destroy" | "review_destroy";
  /** 確認の文言（表示中の言語の `confirm_delete`。画面の中の確認の題） */
  confirmMessage: string;
  /** ボタンの文字（`delete`。確認の「削除」のボタンも同じ文字） */
  label: string;
  /** 読み上げの名前に足す要素の id（ボタンの文字の後ろに、この順で続ける。見出し・位置の文字など） */
  labelledBy: readonly string[];
  /** 消えた後のフォーカスの先（無ければ、または null を返せば、今の focusTargetAfterRemoval。クチコミは節の見出し。research.md R-09） */
  focusAfterRemoval?: () => HTMLElement | null;
};

/** 消えた後のフォーカスの先: 呼ぶ側が渡した先があればそれ、無ければ今の決まり（次のカードの見出し） */
export function removalFocusTarget(button: Element, focusAfterRemoval: (() => HTMLElement | null) | undefined): HTMLElement | null {
  return focusAfterRemoval?.() ?? focusTargetAfterRemoval(button);
}

/** 確認（body の直下に描かれる）から来たイベントを、カードの受け口へ伝えない */
function stopFromPortal(event: SyntheticEvent) {
  if (!event.currentTarget.contains(event.target as Node)) event.stopPropagation();
}

export function DeleteButton({ action, operation, confirmMessage, label, labelledBy, focusAfterRemoval }: DeleteButtonProps) {
  const t = useT();
  const hydrated = useHydrated();
  const labelId = useId();
  const fetcher = useFetcher();
  const { show, clear } = useActionNotice();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [confirming, setConfirming] = useState(false);
  const busy = fetcher.state !== "idle";

  // 送り始めたら前の帯の知らせを消し、結果が届いたら（送信ごとに1回）、成功・失敗を帯に出す
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (fetcher.state === "submitting") clear();
  }, [fetcher.state, clear]);
  useEffect(() => {
    if (fetcher.state === "submitting" || fetcher.data === undefined || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    const success = noticeForActionSuccess(operation, fetcher.data);
    if (success !== null) {
      // 帯を出す前にフォーカスを移す（帯の閉じるボタンで閉じた後の戻り先も、移った先になる）。
      // 確認を閉じた後でまだボタンに戻っていない（body）ときも移す
      const button = buttonRef.current;
      const active = document.activeElement;
      if (button !== null && (active === button || active === null || active === document.body)) removalFocusTarget(button, focusAfterRemoval)?.focus();
      show(success);
      return;
    }
    const notice = noticeForActionResult(operation, fetcher.data);
    if (notice !== null) show(notice);
  }, [fetcher.state, fetcher.data, operation, show, focusAfterRemoval]);

  return (
    <fetcher.Form
      ref={formRef}
      method="delete"
      action={action}
      className="contents"
      onClick={stopFromPortal}
      onPointerDown={stopFromPortal}
      onMouseDown={stopFromPortal}
      onTouchStart={stopFromPortal}
    >
      {/* 画面を移らない送信の印（F14。経路は値で返す） */}
      <input type="hidden" name="inline" value="1" />
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        {/* 確認を開くボタン（Radix の Trigger。閉じた後にフォーカスをこのボタンへ戻すのに要る。Trigger を使わないと、閉じた後のフォーカスが body に落ちる） */}
        <AlertDialogTrigger asChild>
          <Button
            ref={buttonRef}
            type="button"
            variant="destructive"
            size="lg"
            disabled={!hydrated}
            aria-disabled={busy ? "true" : undefined}
            aria-labelledby={[labelId, ...labelledBy].join(" ")}
            className="h-11 min-w-11 px-4 aria-disabled:opacity-50"
            onClick={(event) => {
              // 送っている間は開かない（二重に送らない。F14。既定の動きを止めると、Radix は開かない）
              if (busy) event.preventDefault();
            }}
          >
            <span id={labelId}>{label}</span>
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent aria-describedby={undefined}>
          <AlertDialogTitle>{confirmMessage}</AlertDialogTitle>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <Button type="button" variant="outline" size="lg" className="h-11 px-4">
                {t.plans.confirm_cancel}
              </Button>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button
                type="button"
                variant="destructive"
                size="lg"
                className="h-11 px-4"
                onClick={() => {
                  const form = formRef.current;
                  // 方法と送り先は明示する（HTML の form の method は "post" なので、フォームだけを渡すと POST で送られ、DELETE だけを受ける経路が 404 を返す）
                  if (form !== null) void fetcher.submit(form, { method: "delete", action });
                }}
              >
                {label}
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </fetcher.Form>
  );
}
