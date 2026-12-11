// 旅程表のカード（旅程表一覧とマイページ。specs/005-plans の contracts/screens.md の「共通」「旅程表一覧」、research.md S-02・S-09・C-003、tasks.md T019）。
// - `<article aria-labelledby>`。見出し（h2）は旅程表名（リンクにしない。名前が無ければ「名前なし」の斜体）
// - 写真の場所（PlacePhoto）。カードの写真の店（並べた順で載せている店の1件目）の place_id。無ければ代替の画像。部品はリンクにせず、上に何も重ねない（C-003）
// - 操作の列: 「見る」（詳細へのリンク。読み上げの名前は「ボタンの文字 + 見出し」。同じ名前のボタンが並ぶため）。
//   持ち主の「編集」「削除」の差し込み口（ownerActions）は US4 で使う。マイページのカードは渡さない（「見る」だけ。FR-023）
import { useId } from "react";

import { LocaleLink } from "~/components/locale-link";
import { PlacePhoto } from "~/components/place-photo";
import { PlanName } from "~/components/plan-name";
import { Button } from "~/components/ui/button";
import { useT } from "~/i18n";

export type PlanCardProps = {
  id: number;
  /** NULL・空のものは「名前なし」で出す */
  name: string | null;
  /** カードの写真の店の place_id。無ければ代替の画像 */
  coverPlaceId: string | null;
  /** Maps の設定。null なら代替の画像 */
  maps: { browserKey: string } | null;
  /** 持ち主の操作（「編集」「削除」）を出すか（US4。旅程表一覧の持ち主のカードだけ。マイページは渡さない） */
  ownerActions?: boolean;
};

export function PlanCard({ id, name, coverPlaceId, maps }: PlanCardProps) {
  const t = useT();
  const headingId = useId();
  const showId = useId();
  return (
    <article aria-labelledby={headingId} className="flex flex-col gap-3 rounded-xl border bg-card p-3 text-card-foreground shadow-sm">
      <h2 id={headingId} className="text-lg leading-snug font-bold break-words">
        <PlanName name={name} />
      </h2>
      {/* href を渡さない（部品が表示できないときの代替の画像も、リンクにしない。操作は「見る」だけ） */}
      <PlacePhoto placeId={coverPlaceId} maps={maps} />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="lg">
          <LocaleLink to={`/plans/${id}`} aria-labelledby={`${showId} ${headingId}`}>
            <span id={showId}>{t.plans.index.show}</span>
          </LocaleLink>
        </Button>
      </div>
    </article>
  );
}
