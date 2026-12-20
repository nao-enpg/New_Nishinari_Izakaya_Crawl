// 旅程表に店を足す部品（居酒屋一覧。specs/005-plans の contracts/screens.md の「居酒屋一覧」、contracts/http.md の R17、
// research.md S-05・S-08・R-01、data-model.md の 3「居酒屋一覧のプルダウン」・5、差分台帳 C-024、tasks.md T030・T072）。
// ログイン中で自分の旅程表が1つ以上あり、カードが1件以上あるときだけ使う。プルダウンは一覧の上に1つ、「追加」は各カードに置く。
// - AddToPlanForm: 一覧の上の共有のフォーム。`<form id={formId} method="post" action="/izakaya_plans?locale=<言語>">` の中に、
//   見た目は隠した `<label>`「旅程表を選択」と `<select name="izakaya_plan[plan_id]">`（最初の項目は値が空の「旅程表を選択」。
//   続けて旅程表を、渡された順に。名前が無いものは `planDisplayName` の「名前なし」）だけを置く（店の番号の隠し欄・required は無い）。
//   ふつうのフォームの送信（React Router の Form にしない。JavaScript が無くても動く。送った後は、サーバーが詳細か居酒屋一覧へ 303 で移す）
// - AddToPlanButton: 各カードの「追加」。`type="submit"`・`form={formId}`（button の form 属性はブラウザの標準）・`name="izakaya_plan[izakaya_id]"`・
//   `value={店の番号}`。押したボタンの名前と値だけが送られるので、その店の番号と、一覧の上で選んだ旅程表の番号が送られる。
//   読み上げの名前は「追加 + 店名」（ボタンの文字とカードの見出しを aria-labelledby で指す。見出しの id は IzakayaCard が差し込み口に渡す）
// - 旅程表を選んでいないとき（specs/007-error-notices の research.md R-08・S-02 の A、contracts/screens.md の 3、tasks.md T024）:
//   理由（flash.messages.izakaya_plans_plan_required の1つ）は、旅程表を選ぶ欄の下だけに出す（FieldError）。欄は aria-invalid="true" と、理由を指す aria-describedby。
//   - JavaScript がある: 「追加」で送るとき（フォームの submit）に旅程表が空なら、送らずに理由を出し、欄にフォーカスを移す（欄は一覧の上にあるので、画面が上へ移る）。
//     欄で旅程表を選ぶと理由は消える（nextPlanRequired）
//   - JavaScript が無い: サーバーの 303 の後の一覧で、root の loader のフラッシュが izakaya_plans_plan_required のとき（planRequiredFlashId）、欄の下に理由と autofocus
//   欄に scroll-margin-top（上に貼り付くヘッダーに隠れない）
// - F9（specs/009-design-refresh の docs/design.md の 1・4・5、research.md R-07、FR-015、tasks.md T032）: 構成・文言・操作は今のまま、class だけ替える。
//   欄は入力欄（app/components/ui/input.tsx）と同じ見た目（--input-surface の地・--input の枠・角 12px・高さ 44px。誤りは枠を失敗の色）。
//   フォーカスの輪は base の層の2色の輪（今までの半透明の輪 ring-ring/50 と outline-none は使わない）。「追加」も 44px の高さ
// - F14（specs/014-in-page-actions の research.md R-01・R-03・R-05。差分台帳 C-036）: 動き出した後は、フォームの送信（onSubmit）を止めて、
//   押したボタンの名前と値（店の番号）と旅程表の欄に inline=1 を足し、fetcher で同じ送り先へ送る（画面を移らない。経路は値で返す）。
//   fetcher の key はフォームの id（各カードの「追加」も同じ key で、送っている間かを知る）。送っている間は、どの「追加」を押しても送らない
//   （ボタンは aria-disabled。フォーカスを失わない）。送り始めたら帯を消し、結果が届いたら1回だけ、成功（「旅程表に追加しました。」と「旅程表を見る」）か
//   失敗（通信・サーバー・ログイン切れ・追加に失敗）を帯に出す。フォーカスは動かさない。送り先の経路は先に読んでおく（ActionRoutePreload。F7）。
//   JavaScript が無い・動き出す前は、今までどおりふつうのフォームの送信（303 で詳細へ移る）。
//   おぢのシートの中（noticeIn="inline"）では、帯がシートに隠れるので、結果は帯でなく欄の下（InlineActionNotice）に出す（research.md R-08）
import { useEffect, useId, useRef, useState } from "react";
import { useFetcher } from "react-router";

import { InlineActionNotice } from "~/components/action-notice-bar";
import { ActionRoutePreload } from "~/components/action-route-preload";
import { FieldError } from "~/components/field-error";
import { Button } from "~/components/ui/button";
import { useLocale, useT, withLocale } from "~/i18n";
import { noticeForActionResult, noticeForActionSuccess, type NoticeSpec } from "~/lib/action-notice";
import { useActionNotice } from "~/lib/auth/client-flash";
import { planDisplayName } from "~/lib/plans/rules";

export type AddToPlanFormProps = {
  /** フォームの id（各カードの「追加」の form 属性が指す。useId で作る） */
  formId: string;
  /** 自分の旅程表（作った日時の新しい順。loader の plans） */
  plans: { id: number; name: string | null }[];
  /**
   * サーバーから「旅程表を選んでいない」の知らせ（Cookie のフラッシュ izakaya_plans_plan_required）が来たときの、その知らせの id（root の loader の flash.id）。
   * あれば欄の下に理由を出し、欄に autofocus。知らせごとに替わる
   */
  planRequiredFlashId?: string | null;
  /** 送った結果の出し方（F14）。bar: 画面の下の帯（既定）。inline: 欄の下（おぢのシートの中。帯がシートに隠れるため） */
  noticeIn?: "bar" | "inline";
};

/** 旅程表を選んでいない理由を出すかの決まり（「追加」で送るとき・欄で選んだとき） */
export type PlanRequiredEvent = { type: "submit"; planId: string } | { type: "change"; planId: string };

/**
 * 次に理由を出すか。送るとき: 旅程表が空なら出す（送らない）、選んでいれば出さない（送る）。
 * 欄で選んだとき: 旅程表を選べば消す。空に戻しただけなら今のまま（押すまで新しく出さない）
 */
export function nextPlanRequired(current: boolean, event: PlanRequiredEvent): boolean {
  if (event.type === "submit") return event.planId === "";
  return event.planId === "" ? current : false;
}

/** 一覧の上の共有のフォーム（旅程表を選ぶプルダウンだけ） */
export function AddToPlanForm({ formId, plans, planRequiredFlashId = null, noticeIn = "bar" }: AddToPlanFormProps) {
  const t = useT();
  const locale = useLocale();
  const selectId = useId();
  const errorId = useId();
  const selectRef = useRef<HTMLSelectElement>(null);
  const fromServer = planRequiredFlashId !== null;
  const [planRequired, setPlanRequired] = useState(fromServer);
  const fetcher = useFetcher({ key: formId });
  const busy = fetcher.state !== "idle";
  const { show, clear } = useActionNotice();
  const action = withLocale("/izakaya_plans", locale);
  /** 欄の下に出す知らせ（noticeIn="inline" のとき）と、出し直しの番号 */
  const [inlineNotice, setInlineNotice] = useState<{ notice: NoticeSpec | null; id: number }>({ notice: null, id: 0 });

  // 送り始めたら前の帯の知らせを消し、結果が届いたら（送信ごとに1回）成功か失敗を帯に出す
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (fetcher.state !== "submitting") return;
    if (noticeIn === "inline") setInlineNotice((current) => ({ notice: null, id: current.id }));
    else clear();
  }, [fetcher.state, clear, noticeIn]);
  useEffect(() => {
    if (fetcher.state !== "idle" || fetcher.data === undefined || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    const notice = noticeForActionSuccess("plan_item_add", fetcher.data) ?? noticeForActionResult("plan_item_add", fetcher.data);
    if (notice === null) return;
    if (noticeIn === "inline") setInlineNotice((current) => ({ notice, id: current.id + 1 }));
    else show(notice);
  }, [fetcher.state, fetcher.data, show, noticeIn]);
  // サーバーからの知らせが新しく来たら、理由を出す
  useEffect(() => {
    if (planRequiredFlashId !== null) setPlanRequired(true);
  }, [planRequiredFlashId]);

  return (
    <form
      id={formId}
      method="post"
      action={action}
      className="w-full space-y-1.5 sm:max-w-xs"
      onSubmit={(event) => {
        // この関数が動くのは、画面が動き出した後だけ（JavaScript が無いときは、ふつうのフォームの送信）
        event.preventDefault();
        // 送っている間は送らない（二重に送らない）
        if (busy) return;
        const planId = selectRef.current?.value ?? "";
        const required = nextPlanRequired(planRequired, { type: "submit", planId });
        setPlanRequired(required);
        if (required) {
          // 送らずに、欄の下に理由を出して欄へ移る（ブラウザが欄を画面に入れる）
          selectRef.current?.focus();
          return;
        }
        // 押したボタン（form 属性で結んだ「追加」）の名前と値も入れる
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const formData = new FormData(event.currentTarget, submitter ?? undefined);
        formData.set("inline", "1");
        void fetcher.submit(formData, { method: "post", action });
      }}
    >
      {/* 送り先の経路を先に読む（最初の送信で通信が切れても、帯で知らせるため。F7 の ActionRoutePreload） */}
      <ActionRoutePreload action={action} method="post" routeId="routes/izakaya-plans" />
      <label htmlFor={selectId} className="sr-only">
        {t.izakayas.index.select_plan}
      </label>
      <select
        ref={selectRef}
        id={selectId}
        name="izakaya_plan[plan_id]"
        defaultValue=""
        onChange={(event) => {
          // 値は、ここで読んでおく（更新の関数は後で呼ばれ、そのときには event.currentTarget が null になっている）
          const planId = event.currentTarget.value;
          setPlanRequired((current) => nextPlanRequired(current, { type: "change", planId }));
        }}
        autoFocus={fromServer}
        aria-invalid={planRequired ? "true" : undefined}
        aria-describedby={planRequired ? errorId : undefined}
        className="h-11 w-full min-w-0 scroll-mt-24 rounded-lg border border-input bg-input-surface px-3 text-base text-foreground aria-invalid:border-destructive md:text-sm"
      >
        <option value="">{t.izakayas.index.select_plan}</option>
        {plans.map((plan) => (
          <option key={plan.id} value={plan.id}>
            {planDisplayName(plan.name, t.plans.untitled).text}
          </option>
        ))}
      </select>
      {planRequired && <FieldError id={errorId} message={t.flash.messages.izakaya_plans_plan_required} />}
      {noticeIn === "inline" && <InlineActionNotice notice={inlineNotice.notice} id={inlineNotice.id} />}
    </form>
  );
}

export type AddToPlanButtonProps = {
  /** 共有のフォームの id（AddToPlanForm の formId と同じ） */
  formId: string;
  /** 足す店の番号 */
  izakayaId: number;
  /** カードの見出しの id（読み上げの名前に使う） */
  headingId: string;
};

/** 各カードの「追加」（共有のフォームに form 属性で結ぶ） */
export function AddToPlanButton({ formId, izakayaId, headingId }: AddToPlanButtonProps) {
  const t = useT();
  const addLabelId = useId();
  // 送っている間かは、共有のフォームの fetcher（key はフォームの id）で知る（F14）
  const busy = useFetcher({ key: formId }).state !== "idle";
  return (
    <Button
      type="submit"
      form={formId}
      name="izakaya_plan[izakaya_id]"
      value={String(izakayaId)}
      variant="outline"
      size="lg"
      className="h-11 px-4 aria-disabled:opacity-50"
      aria-disabled={busy ? "true" : undefined}
      aria-labelledby={`${addLabelId} ${headingId}`}
    >
      <span id={addLabelId}>{t.izakayas.index.add_izakaya}</span>
    </Button>
  );
}
