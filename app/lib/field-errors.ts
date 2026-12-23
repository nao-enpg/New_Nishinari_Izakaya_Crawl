// 欄の誤りの理由のキーと、最初の誤りの欄（specs/007-error-notices の data-model.md の 3、research.md R-06〜R-08）。
// 純粋な関数だけ。画面は返したキーで辞書の field_errors を引く（`{max}` は fillMessage で埋める）。
// 店の追加（旅程表を選んでいない）の欄の下の文は flash.messages.izakaya_plans_plan_required の1つなので、ここには置かない（tasks.md T024）。
import type { Messages } from "~/i18n";

/** 辞書の field_errors の下のキー */
export type FieldErrorKey = keyof Messages["field_errors"] & string;

/** フォームごとの、理由 → 欄と辞書のキー。欄の並びは画面の上から（FIELD_ORDER） */
const FIELD_ERRORS = {
  // 名前（マイページのその場・/profile/edit）。理由は validateNameUpdate の値（本文に名前が無いときも blank）
  profile: {
    blank: { field: "name", key: "name_blank" },
    too_long: { field: "name", key: "name_too_long" },
  },
  // 旅程表（作成・編集）。理由は validatePlanForm の値
  plan: {
    blank: { field: "name", key: "plan_name_blank" },
    name_too_long: { field: "name", key: "plan_name_too_long" },
    description_too_long: { field: "description", key: "plan_description_too_long" },
  },
  // 問い合わせ（ブラウザの確かめだけ。空〈前後の空白だけを含む〉の欄）
  contact: {
    email_blank: { field: "email", key: "contact_email_blank" },
    message_blank: { field: "message", key: "contact_message_blank" },
  },
  // クチコミの本文（F23。specs/023-izakaya-reviews の research.md の「文言の案」）。理由は validateReviewForm の blank・too_long（display は知らせに出す）
  review: {
    blank: { field: "body", key: "review_body_blank" },
    too_long: { field: "body", key: "review_body_too_long" },
  },
} as const satisfies Record<string, Record<string, { field: string; key: FieldErrorKey }>>;

const FIELD_ORDER = {
  profile: ["name"],
  plan: ["name", "description"],
  contact: ["email", "message"],
  review: ["body"],
} as const satisfies { [F in keyof typeof FIELD_ERRORS]: readonly string[] };

export type FieldErrorForm = keyof typeof FIELD_ERRORS;
export type FieldErrorReason<F extends FieldErrorForm> = keyof (typeof FIELD_ERRORS)[F] & string;
export type FieldErrorField<F extends FieldErrorForm> = (typeof FIELD_ORDER)[F][number];

type Entry = { field: string; key: FieldErrorKey };
const entryOf = (form: FieldErrorForm, reason: string): Entry => (FIELD_ERRORS[form] as Record<string, Entry>)[reason]!;

/** 理由 → 辞書の field_errors のキー */
export function fieldErrorKey<F extends FieldErrorForm>(form: F, reason: FieldErrorReason<F>): FieldErrorKey {
  return entryOf(form, reason).key;
}

/** 理由 → 欄の名前（フォームの中で、理由をどの欄の下に出すか） */
export function fieldOfReason<F extends FieldErrorForm>(form: F, reason: FieldErrorReason<F>): FieldErrorField<F> {
  return entryOf(form, reason).field as FieldErrorField<F>;
}

/** 誤りのある欄のうち、画面の一番上のもの（フォーカスを移す先）。誤りが無ければ null */
export function firstInvalidField<F extends FieldErrorForm>(form: F, reasons: readonly FieldErrorReason<F>[]): FieldErrorField<F> | null {
  const invalid = new Set(reasons.map((reason) => entryOf(form, reason).field));
  return (FIELD_ORDER[form] as readonly FieldErrorField<F>[]).find((field) => invalid.has(field)) ?? null;
}
