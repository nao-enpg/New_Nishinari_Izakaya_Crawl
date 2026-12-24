// クチコミを書くフォーム（書くシートの中身）と、書きかけ・送信の状態（specs/023-izakaya-reviews の contracts/screens.md の 4・5・7、contracts/http.md の 1・5、
// research.md R-05・R-07・R-08・R-09・S-01 の B・S-04 の A、data-model.md の 5、tasks.md T038）。
// - ReviewForm（中身。状態を持たない。U2）: <form method="post" action="/izakaya_reviews?locale=<言語>"> に、<label>「クチコミ」と <textarea name="izakaya_review[body]" rows=5>
//   （maxLength を付けない）、残りの文字数（CharCounter。整えた後の値で数える。動き出す前の説明は「必須・200文字まで」）、欄の下の理由（FieldError）、
//   名前の出し方（<fieldset>・<legend> と2つのラジオ。押せる所はラベル全体で 44px 以上。丸は accent-color: var(--primary)）、匿名の説明と
//   「名前は投稿したときのまま残ります。」（どちらも fieldset の aria-describedby。D2）、隠し欄（店の番号・request_id）、失敗の知らせ（InlineActionNotice。
//   「投稿する」の上）、「投稿する」（送っている間は aria-disabled）。今の名前・本文には lang を付けない
// - useReviewWriter（ReviewSection が持つ。シートは閉じると中身を外すので、書きかけと fetcher はシートの外に置く。U2）:
//   - 書きかけ（本文・名前の出し方・request_id）。書きかけが無いときは匿名。request_id は newReviewRequestId で作り、成功したときと、送った後に本文か
//     名前の出し方を変えたとき（U6）に作り直す。同じまま送り直すときは同じ値（届いていたら二重に作らない。R-05）。本文が空のまま閉じたら匿名に戻す（R-08）
//   - 送る前に validateReviewForm を流し、本文が空・長すぎなら送らずに欄の下に理由と欄へフォーカス（入力を直すと理由は消える）。通れば inline=1 を足して
//     fetcher で送る。送っている間は2回目を送らない
//   - 結果（data-model.md の 5）: 成功はシートを閉じ、閉じ終えてから（onCloseAutoFocus の後。A1）帯に「クチコミを投稿しました。」。書きかけを空にする。
//     422 の本文の理由は欄の下。ほかの失敗は、シートが開いていればシートの中（S-04 の A）、閉じていれば帯（送っている途中で閉じたとき）。書きかけは残す
//   - 詳細の loader は、成功の後に既定で読み直される（app/routes/izakaya.tsx の shouldRevalidate。root は読み直さない）
// - 本文・request_id はログに出さない（ここは何も記録しない）
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { useFetcher } from "react-router";

import { InlineActionNotice } from "~/components/action-notice-bar";
import { CharCounter } from "~/components/char-counter";
import { FieldError } from "~/components/field-error";
import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import { useLocale, useT, withLocale } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { noticeForActionResult, noticeForActionSuccess, type NoticeSpec } from "~/lib/action-notice";
import { useActionNotice } from "~/lib/auth/client-flash";
import { fieldErrorKey } from "~/lib/field-errors";
import { newReviewRequestId, normalizeReviewBody, REVIEW_BODY_MAX_GRAPHEMES, validateReviewForm, type ReviewDisplay } from "~/lib/reviews/rules";

/** 書きかけ（本文・名前の出し方・request_id） */
export type ReviewDraft = { body: string; display: ReviewDisplay; requestId: string };

/** 欄の下に出す本文の理由 */
export type ReviewFieldReason = "blank" | "too_long";

/** シートの中の知らせと、出し直しの番号（InlineActionNotice の id） */
export type ReviewInlineNotice = { notice: NoticeSpec | null; id: number };

/** 書きかけが無いとき（空の欄・匿名。request_id は開いたときに作る） */
const EMPTY_DRAFT: ReviewDraft = { body: "", display: "anonymous", requestId: "" };

export type ReviewFormProps = {
  /** フォームの id */
  formId: string;
  /** 店の番号（隠し欄） */
  izakayaId: number;
  /** 見ている本人の今の名前（「ユーザー名で出す（{name}）」） */
  viewerName: string;
  /** 送り先（/izakaya_reviews?locale=<言語>） */
  action: string;
  /** 書きかけ（渡さなければ空の欄・匿名） */
  draft?: ReviewDraft;
  /** 欄の下の理由 */
  fieldReason: ReviewFieldReason | null;
  /** シートの中の知らせ（失敗） */
  inlineNotice: ReviewInlineNotice;
  /** 送っている間か */
  busy: boolean;
  /** 本文の欄（開いたときと誤りのときのフォーカスの先） */
  bodyRef: RefObject<HTMLTextAreaElement | null>;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onBodyChange: (value: string) => void;
  onDisplayChange: (value: ReviewDisplay) => void;
};

/** 書くフォーム（シートの中身。状態は引数で受ける） */
export function ReviewForm({
  formId,
  izakayaId,
  viewerName,
  action,
  draft = EMPTY_DRAFT,
  fieldReason,
  inlineNotice,
  busy,
  bodyRef,
  onSubmit,
  onBodyChange,
  onDisplayChange,
}: ReviewFormProps) {
  const t = useT();
  const bodyId = useId();
  const counterId = useId();
  const errorId = useId();
  const anonymousNoteId = useId();
  const nameKeptNoteId = useId();
  const radios: { value: ReviewDisplay; label: string }[] = [
    { value: "named", label: fillMessage(t.izakaya_reviews.form.display_named, { name: viewerName }) },
    { value: "anonymous", label: t.izakaya_reviews.form.display_anonymous },
  ];

  return (
    <form id={formId} method="post" action={action} noValidate className="space-y-4" onSubmit={onSubmit}>
      <input type="hidden" name="izakaya_review[izakaya_id]" value={String(izakayaId)} />
      <input type="hidden" name="izakaya_review[request_id]" value={draft.requestId} />
      <div className="space-y-1.5">
        <label htmlFor={bodyId} className="block text-sm text-foreground">
          {t.izakaya_reviews.form.body}
        </label>
        <Textarea
          ref={bodyRef}
          id={bodyId}
          name="izakaya_review[body]"
          rows={5}
          value={draft.body}
          onChange={(event) => onBodyChange(event.currentTarget.value)}
          aria-invalid={fieldReason !== null ? "true" : undefined}
          aria-describedby={fieldReason !== null ? `${errorId} ${counterId}` : counterId}
          className="field-sizing-fixed scroll-mt-24 [@media(max-height:699px)]:h-28 [@media(max-height:600px)]:h-20!"
        />
        {fieldReason !== null && (
          <FieldError id={errorId} message={fillMessage(t.field_errors[fieldErrorKey("review", fieldReason)], { max: REVIEW_BODY_MAX_GRAPHEMES })} />
        )}
        <CharCounter id={counterId} value={normalizeReviewBody(draft.body)} max={REVIEW_BODY_MAX_GRAPHEMES} hint={t.izakaya_reviews.form.body_hint} />
      </div>
      <fieldset aria-describedby={`${anonymousNoteId} ${nameKeptNoteId}`} className="space-y-1">
        <legend className="mb-1 text-sm text-foreground">{t.izakaya_reviews.form.display}</legend>
        {radios.map((radio) => (
          <label key={radio.value} className="flex min-h-11 cursor-pointer items-center gap-3 text-foreground [overflow-wrap:anywhere]">
            <input
              type="radio"
              name="izakaya_review[display]"
              value={radio.value}
              checked={draft.display === radio.value}
              onChange={() => onDisplayChange(radio.value)}
              className="size-5 shrink-0 accent-primary"
            />
            <span>{radio.label}</span>
          </label>
        ))}
        <p id={anonymousNoteId} className="text-[13px] text-muted-foreground">
          {t.izakaya_reviews.form.anonymous_note}
        </p>
        <p id={nameKeptNoteId} className="text-[13px] text-muted-foreground">
          {t.izakaya_reviews.form.name_kept_note}
        </p>
      </fieldset>
      <InlineActionNotice notice={inlineNotice.notice} id={inlineNotice.id} />
      <Button type="submit" size="lg" className="h-11 w-full px-4 aria-disabled:opacity-50" aria-disabled={busy ? "true" : undefined}>
        {t.izakaya_reviews.form.submit}
      </Button>
    </form>
  );
}

/** 送った結果が、本文の理由（blank・too_long）のある 422 なら、その理由（欄の下に出す） */
function fieldReasonOf(result: unknown): ReviewFieldReason | null {
  if (result === null || typeof result !== "object") return null;
  const { error, reasons } = result as { error?: unknown; reasons?: unknown };
  if (error !== "validation" || !Array.isArray(reasons)) return null;
  if (reasons.includes("blank")) return "blank";
  if (reasons.includes("too_long")) return "too_long";
  return null;
}

/** 送る前の確かめの結果から、欄の下の理由 */
function reasonBeforeSubmit(draft: ReviewDraft): ReviewFieldReason | null {
  const result = validateReviewForm({ body: draft.body, display: draft.display });
  if (result.ok) return null;
  if (result.reasons.includes("blank")) return "blank";
  if (result.reasons.includes("too_long")) return "too_long";
  return null;
}

export type ReviewWriter = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** シートを閉じ終えたとき（Radix の onCloseAutoFocus）に呼ぶ */
  onSheetClosed: () => void;
  action: string;
  draft: ReviewDraft;
  fieldReason: ReviewFieldReason | null;
  inlineNotice: ReviewInlineNotice;
  busy: boolean;
  bodyRef: RefObject<HTMLTextAreaElement | null>;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onBodyChange: (value: string) => void;
  onDisplayChange: (value: ReviewDisplay) => void;
};

/** 書きかけ・送信の状態・シートの開け閉め（ReviewSection が持つ。U2） */
export function useReviewWriter(): ReviewWriter {
  const locale = useLocale();
  const action = withLocale("/izakaya_reviews", locale);
  const fetcher = useFetcher();
  const busy = fetcher.state !== "idle";
  const { show, clear } = useActionNotice();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ReviewDraft>(EMPTY_DRAFT);
  const [fieldReason, setFieldReason] = useState<ReviewFieldReason | null>(null);
  const [inlineNotice, setInlineNotice] = useState<ReviewInlineNotice>({ notice: null, id: 0 });
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  /** 今の request_id で送ったか（送った後に本文か名前の出し方を変えたら、request_id を作り直す。U6） */
  const sent = useRef(false);
  /** 送り始めてから、fetcher の状態が描き直されるまでの間の二重押しを止める */
  const submitting = useRef(false);
  /** シートの今の開け閉め（結果が届いたときに読む） */
  const openRef = useRef(open);
  openRef.current = open;
  /** シートを閉じ終えてから帯に出す成功の知らせ（A1） */
  const pendingBar = useRef<NoticeSpec | null>(null);
  const handled = useRef<unknown>(null);

  // 送り始めたら、前の知らせ（シートの中と帯）を消す
  useEffect(() => {
    if (fetcher.state !== "submitting") return;
    setInlineNotice((current) => (current.notice === null ? current : { notice: null, id: current.id }));
    clear();
  }, [fetcher.state, clear]);

  // 結果が届いたら（読み直しが済んで idle になったら）、送信ごとに1回だけ出す
  useEffect(() => {
    if (fetcher.state !== "idle") return;
    submitting.current = false;
    if (fetcher.data === undefined || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    const result: unknown = fetcher.data;
    const success = noticeForActionSuccess("review_create", result);
    if (success !== null) {
      // 書きかけを捨てる（次に開いたときは空の欄・匿名・新しい request_id）
      setDraft({ ...EMPTY_DRAFT, requestId: newReviewRequestId() });
      sent.current = false;
      setFieldReason(null);
      if (openRef.current) {
        pendingBar.current = success;
        setOpen(false);
      } else show(success);
      return;
    }
    const reason = fieldReasonOf(result);
    if (reason !== null) {
      setFieldReason(reason);
      if (openRef.current) bodyRef.current?.focus();
      return;
    }
    const notice = noticeForActionResult("review_create", result);
    if (notice === null) return;
    if (openRef.current) setInlineNotice((current) => ({ notice, id: current.id + 1 }));
    else show(notice);
  }, [fetcher.state, fetcher.data, show]);

  /** 書きかけを変える。送った後に本文か名前の出し方を変えたら、request_id を作り直す（U6）。値は今の描画の書きかけから作る（更新の関数の中で ref を変えない） */
  function updateDraft(patch: Partial<Pick<ReviewDraft, "body" | "display">>) {
    const next = { ...draft, ...patch };
    if (next.body === draft.body && next.display === draft.display) return;
    if (sent.current) {
      sent.current = false;
      next.requestId = newReviewRequestId();
    }
    setDraft(next);
  }

  function onOpenChange(next: boolean) {
    if (next) {
      // 書きかけの request_id が無ければ作る（サーバーの描画では作らない）
      setDraft((current) => (current.requestId === "" ? { ...current, requestId: newReviewRequestId() } : current));
    } else if (normalizeReviewBody(draft.body) === "") {
      // 本文が空のまま閉じたら、名前の出し方を匿名に戻す（「開いたときは匿名」。R-08）
      updateDraft({ display: "anonymous" });
    }
    setOpen(next);
  }

  /** シートを閉じ終えたとき: シートの中の知らせを消し、成功の知らせがあれば帯に出す（Radix がフォーカスを戻し、シートの外の aria-hidden を外した後。A1） */
  function onSheetClosed() {
    setInlineNotice((current) => (current.notice === null ? current : { notice: null, id: current.id }));
    const notice = pendingBar.current;
    pendingBar.current = null;
    if (notice !== null) window.setTimeout(() => show(notice), 0);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    // 動き出した後だけ動く（シートは動き出した後にしか開かない）
    event.preventDefault();
    if (busy || submitting.current) return;
    const reason = reasonBeforeSubmit(draft);
    if (reason !== null) {
      setFieldReason(reason);
      bodyRef.current?.focus();
      return;
    }
    const requestId = draft.requestId !== "" ? draft.requestId : newReviewRequestId();
    if (requestId !== draft.requestId) setDraft((current) => ({ ...current, requestId }));
    const formData = new FormData(event.currentTarget);
    formData.set("izakaya_review[request_id]", requestId);
    formData.set("inline", "1");
    sent.current = true;
    submitting.current = true;
    void fetcher.submit(formData, { method: "post", action });
  }

  function onBodyChange(value: string) {
    updateDraft({ body: value });
    setFieldReason(null);
  }

  function onDisplayChange(value: ReviewDisplay) {
    updateDraft({ display: value });
  }

  return { open, onOpenChange, onSheetClosed, action, draft, fieldReason, inlineNotice, busy, bodyRef, onSubmit, onBodyChange, onDisplayChange };
}
