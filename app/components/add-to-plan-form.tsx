// 旅程表に店を足すフォーム（居酒屋一覧のカードの差し込み口。specs/005-plans の contracts/screens.md の「居酒屋一覧」、contracts/http.md の R17、
// research.md S-05・R-01、data-model.md の 3「居酒屋一覧のプルダウン」・5、tasks.md T030）。ログイン中で自分の旅程表が1つ以上あるときだけ、ハートの後に置く。
// - `<form method="post" action="/izakaya_plans?locale=<言語>">`。ふつうのフォームの送信（JavaScript が無くても動く。送った後は、サーバーが詳細か居酒屋一覧へ 303 で移す）
// - 隠し欄 `izakaya_plan[izakaya_id]`（その店の番号）、`<select name="izakaya_plan[plan_id]">`（最初の項目は値が空の「旅程表を選択」。続けて旅程表を、渡された順に。
//   名前が無いものは `planDisplayName` の「名前なし」）、「追加」（type="submit"）
// - 読み上げの名前: プルダウンは「旅程表を選択 + 店名」。見た目は隠した「旅程表を選択」の要素とカードの見出しを aria-labelledby で指す（option は指さない）。
//   「追加」も、自分の文字とカードの見出しを指す（「追加 + 店名」）。見出しの id は IzakayaCard が渡す
import { useId } from "react";

import { Button } from "~/components/ui/button";
import { useLocale, useT, withLocale } from "~/i18n";
import { planDisplayName } from "~/lib/plans/rules";

export type AddToPlanFormProps = {
  /** 足す店の番号 */
  izakayaId: number;
  /** カードの見出しの id（読み上げの名前に使う） */
  headingId: string;
  /** 自分の旅程表（作った日時の新しい順。loader の plans） */
  plans: { id: number; name: string | null }[];
};

export function AddToPlanForm({ izakayaId, headingId, plans }: AddToPlanFormProps) {
  const t = useT();
  const locale = useLocale();
  const selectLabelId = useId();
  const addLabelId = useId();
  return (
    <form method="post" action={withLocale("/izakaya_plans", locale)} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="izakaya_plan[izakaya_id]" value={izakayaId} />
      <span id={selectLabelId} className="sr-only">
        {t.izakayas.index.select_plan}
      </span>
      <select
        name="izakaya_plan[plan_id]"
        defaultValue=""
        aria-labelledby={`${selectLabelId} ${headingId}`}
        className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
      >
        <option value="">{t.izakayas.index.select_plan}</option>
        {plans.map((plan) => (
          <option key={plan.id} value={plan.id}>
            {planDisplayName(plan.name, t.plans.untitled).text}
          </option>
        ))}
      </select>
      <Button type="submit" variant="outline" size="lg" className="h-10 px-4" aria-labelledby={`${addLabelId} ${headingId}`}>
        <span id={addLabelId}>{t.izakayas.index.add_izakaya}</span>
      </Button>
    </form>
  );
}
