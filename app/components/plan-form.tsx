// 作成と編集のフォーム（specs/005-plans の contracts/screens.md の「作成と編集」、research.md R-01・R-07・R-08、tasks.md T020）。
// - 欄: 旅程タイトル（`plan[name]`。下に決まりの説明）、公開（`plan[public]`。ふつうの `<input type="checkbox" value="1">`。隠し欄は付けない。JavaScript が無くても切り替わる）、
//   説明（`plan[description]`。作成は1行の `<input>`、編集は4行の `<textarea>`。下に決まりの説明）。入力欄に maxlength は付けない（ブラウザの数え方が書記素と合わない。F3 と同じ）
// - フォームは `method="post"`、action は呼ぶ側が渡す（作成は /plans、編集は /plans/<番号>。JavaScript があってもなくても POST）
// - 失敗（422）のとき: 入れた値（defaultValues）を残し、フォームの上に F1 の FlashMessage（danger。shadcn/ui の Alert には danger の形が無いので使わない）を
//   tabIndex={-1} の枠で包んで出し、JavaScript があるときはその枠にフォーカスを移す。通らなかった欄に aria-invalid="true"（理由は知らせに出さない。FR-031）
// - 欄の下の決まりの説明は、欄の説明（aria-describedby）にもする。文言は呼ぶ側が渡す（作成と編集で、ボタンの文字が違うため）
import { useEffect, useId, useRef } from "react";
import { Form, useNavigation } from "react-router";

import { FlashMessage } from "~/components/flash-message";
import { LocaleLink } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { useT } from "~/i18n";
import type { PlanFormReason } from "~/lib/plans/rules";

/** フォームに入れる値（失敗のとき入れた値。作成の初めは空・非公開） */
export type PlanFormValues = { name: string; isPublic: boolean; description: string };

export type PlanFormProps = {
  /** 送り先（言語つきのパス。例 `/plans?locale=ja`） */
  action: string;
  /** 欄の初めの値。失敗のときは、入れた値 */
  defaultValues: PlanFormValues;
  /** 説明の欄を4行の textarea にするか（編集。US4）。作成は1行の input */
  multiline?: boolean;
  /** 通らなかった理由。あれば、通らなかった欄に aria-invalid を付ける */
  reasons?: readonly PlanFormReason[];
  /** 失敗の知らせの文言（あれば、フォームの上に出してフォーカスを移す） */
  failureMessage?: string | null;
  /** 送信ボタンの文字（作成・更新） */
  submitLabel: string;
  /** 「戻る」の文字 */
  backLabel: string;
};

export function PlanForm({ action, defaultValues, multiline = false, reasons = [], failureMessage = null, submitLabel, backLabel }: PlanFormProps) {
  const t = useT();
  const nameId = useId();
  const nameHintId = useId();
  const publicId = useId();
  const descriptionId = useId();
  const descriptionHintId = useId();
  const navigation = useNavigation();
  const submitting = navigation.state !== "idle";

  // 失敗の知らせの枠にフォーカスを移す（JavaScript があるとき）。送信のたびに新しい失敗の値になるので、値が替わるたびに移す
  const failureRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (failureMessage !== null) failureRef.current?.focus();
  }, [failureMessage, defaultValues]);

  const nameInvalid = reasons.includes("blank") || reasons.includes("name_too_long");
  const descriptionInvalid = reasons.includes("description_too_long");

  return (
    <Form method="post" action={action} className="space-y-6">
      {failureMessage !== null && (
        <div ref={failureRef} tabIndex={-1} className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <FlashMessage type="danger" message={failureMessage} />
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor={nameId}>{t.activerecord.attributes.plan.name}</Label>
        <Input
          id={nameId}
          name="plan[name]"
          type="text"
          defaultValue={defaultValues.name}
          aria-invalid={nameInvalid ? "true" : undefined}
          aria-describedby={nameHintId}
          className="h-10"
        />
        <p id={nameHintId} className="text-sm text-muted-foreground">
          {t.plans.form.name_hint}
        </p>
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
          <Textarea
            id={descriptionId}
            name="plan[description]"
            rows={4}
            defaultValue={defaultValues.description}
            aria-invalid={descriptionInvalid ? "true" : undefined}
            aria-describedby={descriptionHintId}
          />
        ) : (
          <Input
            id={descriptionId}
            name="plan[description]"
            type="text"
            defaultValue={defaultValues.description}
            aria-invalid={descriptionInvalid ? "true" : undefined}
            aria-describedby={descriptionHintId}
            className="h-10"
          />
        )}
        <p id={descriptionHintId} className="text-sm text-muted-foreground">
          {t.plans.form.description_hint}
        </p>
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
