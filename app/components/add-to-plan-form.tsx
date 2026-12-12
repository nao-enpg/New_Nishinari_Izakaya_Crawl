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
import { useId } from "react";

import { Button } from "~/components/ui/button";
import { useLocale, useT, withLocale } from "~/i18n";
import { planDisplayName } from "~/lib/plans/rules";

export type AddToPlanFormProps = {
  /** フォームの id（各カードの「追加」の form 属性が指す。useId で作る） */
  formId: string;
  /** 自分の旅程表（作った日時の新しい順。loader の plans） */
  plans: { id: number; name: string | null }[];
};

/** 一覧の上の共有のフォーム（旅程表を選ぶプルダウンだけ） */
export function AddToPlanForm({ formId, plans }: AddToPlanFormProps) {
  const t = useT();
  const locale = useLocale();
  const selectId = useId();
  return (
    <form id={formId} method="post" action={withLocale("/izakaya_plans", locale)} className="w-full sm:max-w-xs">
      <label htmlFor={selectId} className="sr-only">
        {t.izakayas.index.select_plan}
      </label>
      <select
        id={selectId}
        name="izakaya_plan[plan_id]"
        defaultValue=""
        className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
      >
        <option value="">{t.izakayas.index.select_plan}</option>
        {plans.map((plan) => (
          <option key={plan.id} value={plan.id}>
            {planDisplayName(plan.name, t.plans.untitled).text}
          </option>
        ))}
      </select>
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
  return (
    <Button
      type="submit"
      form={formId}
      name="izakaya_plan[izakaya_id]"
      value={String(izakayaId)}
      variant="outline"
      size="lg"
      className="h-10 px-4"
      aria-labelledby={`${addLabelId} ${headingId}`}
    >
      <span id={addLabelId}>{t.izakayas.index.add_izakaya}</span>
    </Button>
  );
}
