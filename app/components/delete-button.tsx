// 確認つきの削除のボタン（旅程表の店を外す。F5 の US4 で旅程表の削除にも使う。specs/005-plans の research.md S-03・R-07、contracts/screens.md の「共通」、tasks.md T039）。
// - React Router の `<fetcher.Form method="delete" action=…>` の中の `<button type="submit">`（HTML では method="post" になる。`<Form>` と同じ）。
//   送った後は、サーバーの 303 で移る。通信・サーバーの失敗（clientAction の { ok: false, error }）は画面を移らずに帯に出す
//   （specs/007-error-notices の S-04、research.md R-03、tasks.md T038）。送り始めたら帯を消す
// - 画面が動き出すまで `disabled`（useHydrated）。JavaScript が無いまま送られると、確認なしに消えてしまうため（JavaScript が無いと消せない。差分台帳 C-022）。
//   店を外す経路は DELETE だけを受けるので、disabled を外されて POST が送られても消えない（contracts/http.md の R18）
// - 押すと `window.confirm(確認の文言)`。取り消したら送らない（ブラウザ標準の確認。現行と同じ）
// - 読み上げの名前は「ボタンの文字 + labelledBy の各要素」（同じ名前のボタンが並ぶため。呼ぶ側が見出し・位置の id を渡す。S-02）
import { useEffect, useId, useRef } from "react";
import { useFetcher } from "react-router";

import { useHydrated } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { noticeForActionResult } from "~/lib/action-notice";
import { useActionNotice } from "~/lib/auth/client-flash";

export type DeleteButtonProps = {
  /** 送り先（`/izakaya_plans/<行の番号>?locale=<言語>` など） */
  action: string;
  /** 操作（帯の知らせの選び方。旅程表の削除は plan_destroy、店を外すは plan_item_destroy） */
  operation: "plan_destroy" | "plan_item_destroy";
  /** 確認の文言（表示中の言語の `confirm_delete`） */
  confirmMessage: string;
  /** ボタンの文字（`delete`） */
  label: string;
  /** 読み上げの名前に足す要素の id（ボタンの文字の後ろに、この順で続ける。見出し・位置の文字など） */
  labelledBy: readonly string[];
};

export function DeleteButton({ action, operation, confirmMessage, label, labelledBy }: DeleteButtonProps) {
  const hydrated = useHydrated();
  const labelId = useId();
  const fetcher = useFetcher();
  const { show, clear } = useActionNotice();

  // 送り始めたら前の帯の知らせを消し、結果が届いたら（送信ごとに1回）、通信・サーバーの失敗を帯に出す
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (fetcher.state === "submitting") clear();
  }, [fetcher.state, clear]);
  useEffect(() => {
    if (fetcher.state !== "idle" || fetcher.data === undefined || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    const notice = noticeForActionResult(operation, fetcher.data);
    if (notice !== null) show(notice);
  }, [fetcher.state, fetcher.data, operation, show]);

  return (
    <fetcher.Form method="delete" action={action} className="contents">
      <Button
        type="submit"
        variant="destructive"
        size="lg"
        disabled={!hydrated}
        aria-labelledby={[labelId, ...labelledBy].join(" ")}
        className="h-11 min-w-11 px-4"
        onClick={(event) => {
          // 取り消したら、フォームを送らない
          if (!window.confirm(confirmMessage)) event.preventDefault();
        }}
      >
        <span id={labelId}>{label}</span>
      </Button>
    </fetcher.Form>
  );
}
