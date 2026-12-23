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
// - F15（specs/015-detail-add-to-plan の research.md R-01・R-05、S-01・S-03 の A。差分台帳 C-037）: 居酒屋一覧から外し（おぢのシートは今のまま使う）、
//   居酒屋の詳細の「旅程表に追加」の枠（DetailAddToPlan）を足した。枠は見出しで名前を付けた section。中は1つのフォームに、旅程表を選ぶ欄・店の番号の隠し欄・「追加」。
//   旅程表が1つだけのときは、それを選んだ状態で出す（initialPlanId）。旅程表が無いときは、案内と「旅程表を作成」（/plans/new）。
//   送り方・帯・二重送信の止め方・欄の下の理由は、共有のフォームと同じ決まりを useAddToPlanSubmit にまとめて両方が使う
// - F23（specs/023-izakaya-reviews の contracts/screens.md の 3・7、research.md R-02・S-01 の B・S-04 の A、tasks.md T021）: 詳細の「旅程表に追加」の枠（DetailAddToPlan の section）を
//   やめ、フォームを詳細の丸いボタン「旅程表追加」のシートの中身（DetailAddToPlanForm。見出しはシートの題に任せる）にした。JavaScript が無いときのふつうのフォームの枠と、
//   Cookie の知らせ（izakaya_plans_plan_required）で詳細の欄の下に理由を出す道もやめた（シートは動き出した後にしか開かない）。
//   送信の状態（fetcher・選んだ旅程表・欄の下の理由・シートの中の知らせ）は、シートを閉じると中身が外れるので、中身の外（DetailActions）が
//   useDetailAddToPlanSubmit で持ち、引数で渡す（U2）。結果の出し方は noticeIn="sheet"（sheetNoticePlacement）: シートが開いていれば、成功はシートを閉じ、
//   閉じ終えてから帯（A1。閉じる動きの間はシートの外に aria-hidden が付いている）・失敗はシートの中（InlineActionNotice。「追加」の上）。閉じていれば、どちらも帯
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { useFetcher } from "react-router";

import { InlineActionNotice } from "~/components/action-notice-bar";
import { ActionRoutePreload } from "~/components/action-route-preload";
import { FieldError } from "~/components/field-error";
import { LocaleLink } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { useLocale, useT, withLocale } from "~/i18n";
import { noticeForActionResult, noticeForActionSuccess, type NoticeSpec } from "~/lib/action-notice";
import { useActionNotice } from "~/lib/auth/client-flash";
import { planDisplayName } from "~/lib/plans/rules";

type PlanOption = { id: number; name: string | null };

export type AddToPlanFormProps = {
  /** フォームの id（各カードの「追加」の form 属性が指す。useId で作る） */
  formId: string;
  /** 自分の旅程表（作った日時の新しい順。loader の plans） */
  plans: PlanOption[];
  /**
   * サーバーから「旅程表を選んでいない」の知らせ（Cookie のフラッシュ izakaya_plans_plan_required）が来たときの、その知らせの id（root の loader の flash.id）。
   * あれば欄の下に理由を出し、欄に autofocus。知らせごとに替わる
   */
  planRequiredFlashId?: string | null;
  /** 送った結果の出し方（F14）。bar: 画面の下の帯（既定）。inline: 欄の下（おぢのシートの中。帯がシートに隠れるため） */
  noticeIn?: "bar" | "inline";
};

/** 送った結果の出し方。sheet は詳細の旅程表追加のシート（F23。sheetNoticePlacement） */
type NoticeIn = "bar" | "inline" | "sheet";

/** シートの中から送った結果の出し方（F23 の S-04 の A）。close_then_bar: シートを閉じ、閉じ終えてから帯。inline: シートの中。bar: 帯 */
export type SheetNoticePlacement = "close_then_bar" | "inline" | "bar";

/** シートが開いているか・成功か から、結果の出し方を決める（純粋） */
export function sheetNoticePlacement({ sheetOpen, success }: { sheetOpen: boolean; success: boolean }): SheetNoticePlacement {
  if (!sheetOpen) return "bar";
  return success ? "close_then_bar" : "inline";
}

/** シート（noticeIn="sheet"）の今の開け閉めと、閉じる関数 */
type SheetBinding = { open: boolean; close: () => void };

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

/** 詳細の欄の最初の値（F15 の S-03 の A）。旅程表が1つだけならその番号、ほかは空（「旅程表を選択」） */
export function initialPlanId(plans: readonly PlanOption[]): string {
  return plans.length === 1 ? String(plans[0]!.id) : "";
}

/**
 * 「追加」の送り方（F14。共有のフォームと詳細のシートで同じ）。fetcher の key はフォームの id。
 * 送り始めたら前の知らせを消し、結果が届いたら（送信ごとに1回）成功か失敗を帯（か欄の下・シートの中）に出す。旅程表を選んでいなければ送らずに理由を出す
 */
function useAddToPlanSubmit(formId: string, planRequiredFlashId: string | null, noticeIn: NoticeIn, sheet?: SheetBinding) {
  const locale = useLocale();
  const selectRef = useRef<HTMLSelectElement>(null);
  const [planRequired, setPlanRequired] = useState(planRequiredFlashId !== null);
  const fetcher = useFetcher({ key: formId });
  const busy = fetcher.state !== "idle";
  const { show, clear } = useActionNotice();
  const action = withLocale("/izakaya_plans", locale);
  /** 欄の下に出す知らせ（noticeIn="inline"・"sheet" のとき）と、出し直しの番号 */
  const [inlineNotice, setInlineNotice] = useState<InlineNoticeState>({ notice: null, id: 0 });
  /** シートの今の開け閉め（結果が届いたときに読む） */
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;
  /** シートを閉じ終えてから帯に出す知らせ（noticeIn="sheet" の成功。A1） */
  const pendingBar = useRef<NoticeSpec | null>(null);

  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (fetcher.state !== "submitting") return;
    if (noticeIn !== "bar") setInlineNotice((current) => ({ notice: null, id: current.id }));
    if (noticeIn !== "inline") clear();
  }, [fetcher.state, clear, noticeIn]);
  useEffect(() => {
    if (fetcher.state !== "idle" || fetcher.data === undefined || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    const success = noticeForActionSuccess("plan_item_add", fetcher.data);
    const notice = success ?? noticeForActionResult("plan_item_add", fetcher.data);
    if (notice === null) return;
    if (noticeIn === "inline") setInlineNotice((current) => ({ notice, id: current.id + 1 }));
    else if (noticeIn === "bar") show(notice);
    else {
      const placement = sheetNoticePlacement({ sheetOpen: sheetRef.current?.open ?? false, success: success !== null });
      if (placement === "inline") setInlineNotice((current) => ({ notice, id: current.id + 1 }));
      else if (placement === "bar") show(notice);
      else {
        pendingBar.current = notice;
        sheetRef.current?.close();
      }
    }
  }, [fetcher.state, fetcher.data, show, noticeIn]);
  // サーバーからの知らせが新しく来たら、理由を出す
  useEffect(() => {
    if (planRequiredFlashId !== null) setPlanRequired(true);
  }, [planRequiredFlashId]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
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
    // 押したボタンの名前と値も入れる（共有のフォームでは form 属性で結んだ「追加」の店の番号。詳細では隠し欄）
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const formData = new FormData(event.currentTarget, submitter ?? undefined);
    formData.set("inline", "1");
    void fetcher.submit(formData, { method: "post", action });
  }

  function onSelectChange(planId: string) {
    setPlanRequired((current) => nextPlanRequired(current, { type: "change", planId }));
  }

  /**
   * シートを閉じ終えたとき（Radix の onCloseAutoFocus。noticeIn="sheet"）: シートの中の知らせを消し、成功の知らせがあれば帯に出す。
   * Radix が開いたボタンへフォーカスを戻し、シートの外の aria-hidden を外した後に出すため、次の番に回す（A1）
   */
  function onSheetClosed() {
    setInlineNotice((current) => (current.notice === null ? current : { notice: null, id: current.id }));
    const notice = pendingBar.current;
    pendingBar.current = null;
    if (notice !== null) window.setTimeout(() => show(notice), 0);
  }

  return { selectRef, planRequired, busy, action, inlineNotice, onSubmit, onSelectChange, onSheetClosed };
}

/** 欄の下（シートの中）の知らせと、出し直しの番号 */
type InlineNoticeState = { notice: NoticeSpec | null; id: number };

type PlanSelectProps = {
  selectRef: RefObject<HTMLSelectElement | null>;
  plans: PlanOption[];
  /** 最初の値（共有のフォーム。欄が値を持つ） */
  defaultValue?: string;
  /** 今の値（詳細のシート。値は外が持つ。閉じて開き直しても戻る。F23 の U2） */
  value?: string;
  planRequired: boolean;
  autoFocus: boolean;
  onSelectChange: (planId: string) => void;
};

/** 旅程表を選ぶ欄（見た目は隠した label「旅程表を選択」）と、選んでいないときの欄の下の理由 */
function PlanSelect({ selectRef, plans, defaultValue, value, planRequired, autoFocus, onSelectChange }: PlanSelectProps) {
  const t = useT();
  const selectId = useId();
  const errorId = useId();
  return (
    <>
      <label htmlFor={selectId} className="sr-only">
        {t.izakayas.index.select_plan}
      </label>
      <select
        ref={selectRef}
        id={selectId}
        name="izakaya_plan[plan_id]"
        defaultValue={value === undefined ? defaultValue : undefined}
        value={value}
        onChange={(event) => {
          // 値は、ここで読んでおく（更新の関数は後で呼ばれ、そのときには event.currentTarget が null になっている）
          onSelectChange(event.currentTarget.value);
        }}
        autoFocus={autoFocus}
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
    </>
  );
}

/** 一覧の上の共有のフォーム（旅程表を選ぶプルダウンだけ。おぢのシートが使う） */
export function AddToPlanForm({ formId, plans, planRequiredFlashId = null, noticeIn = "bar" }: AddToPlanFormProps) {
  const { selectRef, planRequired, action, inlineNotice, onSubmit, onSelectChange } = useAddToPlanSubmit(formId, planRequiredFlashId, noticeIn);
  return (
    <form id={formId} method="post" action={action} className="w-full space-y-1.5 sm:max-w-xs" onSubmit={onSubmit}>
      {/* 送り先の経路を先に読む（最初の送信で通信が切れても、帯で知らせるため。F7 の ActionRoutePreload） */}
      <ActionRoutePreload action={action} method="post" routeId="routes/izakaya-plans" />
      <PlanSelect
        selectRef={selectRef}
        plans={plans}
        defaultValue=""
        planRequired={planRequired}
        autoFocus={planRequiredFlashId !== null}
        onSelectChange={onSelectChange}
      />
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

/** 詳細の旅程表追加のシートの中身に渡す、送信の状態（中身の部品は状態を持たない。F23 の U2） */
export type DetailAddToPlanSubmitState = {
  selectRef: RefObject<HTMLSelectElement | null>;
  /** 選んだ旅程表（欄の値） */
  planId: string;
  /** 旅程表を選んでいない理由を出すか */
  planRequired: boolean;
  /** 送っている間か */
  busy: boolean;
  /** 送り先（/izakaya_plans?locale=<言語>） */
  action: string;
  /** シートの中の知らせ（失敗） */
  inlineNotice: InlineNoticeState;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onSelectChange: (planId: string) => void;
};

/**
 * 詳細の旅程表追加の送信の状態（F23。DetailActions が持つ。シートを閉じると中身が外れるので、中身の外に置く。U2）。
 * 選んだ旅程表の最初の値は initialPlanId（1つならそれ）。onSheetClosed は、シートを閉じ終えたとき（Radix の onCloseAutoFocus）に呼ぶ
 */
export function useDetailAddToPlanSubmit(formId: string, plans: readonly PlanOption[], sheet: SheetBinding): DetailAddToPlanSubmitState & { onSheetClosed: () => void } {
  const [planId, setPlanId] = useState(() => initialPlanId(plans));
  const submit = useAddToPlanSubmit(formId, null, "sheet", sheet);
  return {
    selectRef: submit.selectRef,
    planId,
    planRequired: submit.planRequired,
    busy: submit.busy,
    action: submit.action,
    inlineNotice: submit.inlineNotice,
    onSubmit: submit.onSubmit,
    onSelectChange: (next) => {
      setPlanId(next);
      submit.onSelectChange(next);
    },
    onSheetClosed: submit.onSheetClosed,
  };
}

export type DetailAddToPlanFormProps = {
  /** フォームの id（fetcher の key。useDetailAddToPlanSubmit と同じ値） */
  formId: string;
  /** 足す店の番号（詳細の店） */
  izakayaId: number;
  /** 自分の旅程表（作った日時の新しい順。詳細の loader の plans）。空なら案内を出す */
  plans: PlanOption[];
  /** 送信の状態（useDetailAddToPlanSubmit） */
  state: DetailAddToPlanSubmitState;
};

/** 詳細の旅程表追加のシートの中身（F23。見出しはシートの題「旅程表に追加」に任せる）。欄・シートの中の知らせ・「追加」、旅程表が無い人には案内と「旅程表を作成」 */
export function DetailAddToPlanForm({ formId, izakayaId, plans, state }: DetailAddToPlanFormProps) {
  const t = useT();
  if (plans.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted-foreground">{t.izakayas.show.no_plans}</p>
        <Button asChild variant="outline" size="lg" className="h-11 px-4">
          <LocaleLink to="/plans/new">{t.plans.index.create_plan}</LocaleLink>
        </Button>
      </div>
    );
  }
  return (
    <form id={formId} method="post" action={state.action} className="space-y-3" onSubmit={state.onSubmit}>
      {/* 送り先の経路の先読み（ActionRoutePreload）は、シートを開く前から効くよう、DetailActions が置く */}
      <input type="hidden" name="izakaya_plan[izakaya_id]" value={String(izakayaId)} />
      <div className="space-y-1.5">
        <PlanSelect
          selectRef={state.selectRef}
          plans={plans}
          value={state.planId}
          planRequired={state.planRequired}
          autoFocus={false}
          onSelectChange={state.onSelectChange}
        />
      </div>
      <InlineActionNotice notice={state.inlineNotice.notice} id={state.inlineNotice.id} />
      <Button type="submit" size="lg" className="h-11 w-full px-4 aria-disabled:opacity-50" aria-disabled={state.busy ? "true" : undefined}>
        {t.izakayas.index.add_izakaya}
      </Button>
    </form>
  );
}
