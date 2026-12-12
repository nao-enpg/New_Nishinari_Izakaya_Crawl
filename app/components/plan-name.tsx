// 旅程表名の表示（specs/005-plans の research.md R-09、contracts/screens.md の「共通」、tasks.md T019）。
// 名前が NULL・空・空白だけの旅程表は、訳語「名前なし」を斜体で出す（色だけに頼らず、ふつうの名前と区別する）。ふつうの名前は、入れたまま文字として出す
// （訳さない。HTML として解釈しない。React が文字としてエスケープする）。判定は planDisplayName（app/lib/plans/rules.ts）。
import { useT } from "~/i18n";
import { planDisplayName } from "~/lib/plans/rules";

export function PlanName({ name }: { name: string | null }) {
  const t = useT();
  const display = planDisplayName(name, t.plans.untitled);
  return display.untitled ? <em className="italic">{display.text}</em> : <>{display.text}</>;
}
