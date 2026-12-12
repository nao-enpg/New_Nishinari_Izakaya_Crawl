// 作成と編集のフォーム（specs/005-plans の contracts/screens.md の「作成と編集」、research.md R-01・R-07・R-08、tasks.md T020）。
// - 欄: 旅程タイトル（`plan[name]`。下に決まりの説明）、公開（`plan[public]`。ふつうの `<input type="checkbox" value="1">`。隠し欄は付けない。JavaScript が無くても切り替わる）、
//   説明（`plan[description]`。作成は1行の `<input>`、編集は4行の `<textarea>`。下に決まりの説明）。入力欄に maxlength は付けない（ブラウザの数え方が書記素と合わない。F3 と同じ）
// - フォームは `method="post"`、action は呼ぶ側が渡す（作成は /plans、編集は /plans/<番号>。JavaScript があってもなくても POST）
// - 失敗（422）のとき: 入れた値（defaultValues。公開の印も）を残し、通らなかった欄ごとに、欄のすぐ下に理由（FieldError）を出す。フォームの上の知らせは出さない
//   （specs/007-error-notices の research.md R-06、contracts/screens.md の 3、data-model.md の 3、tasks.md T023）。
//   通らなかった欄は aria-invalid="true" と、aria-describedby に「理由の id」「決まりの説明・残りの文字数の id」をこの順で並べる。
//   フォーカスは最初の誤りの欄（firstInvalidField。旅程タイトル → 説明の順）へ: 動き出す前（JavaScript が無い）は autofocus、
//   動き出した後は結果（reasons）が届くたびに focus()。欄に scroll-margin-top（上に貼り付くヘッダーに隠れない）
// - 欄の下に残りの文字数（CharCounter。旅程タイトル 50・説明 500。動き出す前は今の決まりの説明 plans.form.*_hint。R-09）。
//   決まりの説明と残りの文字数は、欄の説明（aria-describedby）にもする。送ることは止めない（maxLength を付けない）
import { useEffect, useId, useRef, useState } from "react";
import { Form, useNavigation } from "react-router";

import { CharCounter } from "~/components/char-counter";
import { FieldError } from "~/components/field-error";
import { LocaleLink } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { useT } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { fieldErrorKey, fieldOfReason, firstInvalidField } from "~/lib/field-errors";
import { PLAN_DESCRIPTION_MAX_GRAPHEMES, PLAN_NAME_MAX_GRAPHEMES, type PlanFormReason } from "~/lib/plans/rules";

/** フォームに入れる値（失敗のとき入れた値。作成の初めは空・非公開） */
export type PlanFormValues = { name: string; isPublic: boolean; description: string };

export type PlanFormProps = {
  /** 送り先（言語つきのパス。例 `/plans?locale=ja`） */
  action: string;
  /** 欄の初めの値。失敗のときは、入れた値 */
  defaultValues: PlanFormValues;
  /** 説明の欄を4行の textarea にするか（編集。US4）。作成は1行の input */
  multiline?: boolean;
  /** 通らなかった理由。あれば、通らなかった欄の下に理由を出し、欄に aria-invalid を付ける */
  reasons?: readonly PlanFormReason[];
  /** 送信ボタンの文字（作成・更新） */
  submitLabel: string;
  /** 「戻る」の文字 */
  backLabel: string;
};

const NO_REASONS: readonly PlanFormReason[] = [];

export function PlanForm({ action, defaultValues, multiline = false, reasons = NO_REASONS, submitLabel, backLabel }: PlanFormProps) {
  const t = useT();
  const nameId = useId();
  const nameErrorId = useId();
  const nameHintId = useId();
  const publicId = useId();
  const descriptionId = useId();
  const descriptionErrorId = useId();
  const descriptionHintId = useId();
  const navigation = useNavigation();
  const submitting = navigation.state !== "idle";
  // 残りの文字数のための今の値（欄は defaultValue のまま。入れた値は欄に残る）
  const [name, setName] = useState(defaultValues.name);
  const [description, setDescription] = useState(defaultValues.description);

  // 欄ごとの理由（旅程タイトルは blank か name_too_long、説明は description_too_long）
  const nameReason = reasons.find((reason) => fieldOfReason("plan", reason) === "name") ?? null;
  const descriptionReason = reasons.find((reason) => fieldOfReason("plan", reason) === "description") ?? null;
  const firstInvalid = firstInvalidField("plan", reasons);

  // 送った結果が届くたびに、最初の誤りの欄へ移る（動き出した後。送信のたびに reasons の値が替わる）
  const nameRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => {
    if (firstInvalid === "name") nameRef.current?.focus();
    else if (firstInvalid === "description") descriptionRef.current?.focus();
  }, [firstInvalid, reasons]);

  const descriptionProps = {
    ref: descriptionRef,
    id: descriptionId,
    name: "plan[description]",
    defaultValue: defaultValues.description,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDescription(event.currentTarget.value),
    autoFocus: firstInvalid === "description",
    "aria-invalid": descriptionReason !== null ? ("true" as const) : undefined,
    "aria-describedby": descriptionReason !== null ? `${descriptionErrorId} ${descriptionHintId}` : descriptionHintId,
  };

  return (
    <Form method="post" action={action} className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor={nameId}>{t.activerecord.attributes.plan.name}</Label>
        <Input
          ref={nameRef}
          id={nameId}
          name="plan[name]"
          type="text"
          defaultValue={defaultValues.name}
          onChange={(event) => setName(event.currentTarget.value)}
          autoFocus={firstInvalid === "name"}
          aria-invalid={nameReason !== null ? "true" : undefined}
          aria-describedby={nameReason !== null ? `${nameErrorId} ${nameHintId}` : nameHintId}
          className="h-10 scroll-mt-24"
        />
        {nameReason !== null && (
          <FieldError id={nameErrorId} message={fillMessage(t.field_errors[fieldErrorKey("plan", nameReason)], { max: PLAN_NAME_MAX_GRAPHEMES })} />
        )}
        <CharCounter id={nameHintId} value={name} max={PLAN_NAME_MAX_GRAPHEMES} hint={t.plans.form.name_hint} />
      </div>
      <div className="flex items-center gap-2">
        {/* ふつうのチェックボックス（JavaScript が無くても切り替わる。隠し欄は付けない。値 1 のときだけ公開） */}
        <input id={publicId} name="plan[public]" type="checkbox" value="1" defaultChecked={defaultValues.isPublic} className="size-5 accent-primary" />
        <Label htmlFor={publicId} className="text-base">
          {t.activerecord.attributes.plan.public}
        </Label>
      </div>
      <div className="space-y-2">
        <Label htmlFor={descriptionId}>{t.activerecord.attributes.plan.description}</Label>
        {multiline ? (
          <Textarea {...descriptionProps} rows={4} className="scroll-mt-24" />
        ) : (
          <Input {...descriptionProps} type="text" className="h-10 scroll-mt-24" />
        )}
        {descriptionReason !== null && (
          <FieldError
            id={descriptionErrorId}
            message={fillMessage(t.field_errors[fieldErrorKey("plan", descriptionReason)], { max: PLAN_DESCRIPTION_MAX_GRAPHEMES })}
          />
        )}
        <CharCounter id={descriptionHintId} value={description} max={PLAN_DESCRIPTION_MAX_GRAPHEMES} hint={t.plans.form.description_hint} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={submitting}>
          {submitLabel}
        </Button>
        <Button asChild variant="outline" size="lg">
          <LocaleLink to="/plans">{backLabel}</LocaleLink>
        </Button>
      </div>
    </Form>
  );
}
