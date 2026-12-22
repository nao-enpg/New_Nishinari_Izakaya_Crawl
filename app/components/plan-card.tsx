// 旅程表のカード（旅程表一覧とマイページ。specs/005-plans の contracts/screens.md の「共通」「旅程表一覧」、research.md S-02・S-09・C-003、tasks.md T019）。
// - `<article aria-labelledby>`。見出し（h2）は旅程表名（リンクにしない。名前が無ければ「名前なし」の斜体）
// - 写真の場所（PlacePhoto）。カードの写真の店（並べた順で載せている店の1件目）の place_id。無ければ代替の画像。部品はリンクにせず、上に何も重ねない（C-003）
// - 操作の列: 「見る」（詳細へのリンク。読み上げの名前は「ボタンの文字 + 見出し」。同じ名前のボタンが並ぶため）。
//   持ち主（ownerActions。旅程表一覧の持ち主のカードだけ）には、「編集」（編集の画面へのリンク）と「削除」（US3 の DeleteButton。確認つき。画面が動き出すまで disabled。
//   JavaScript が無いと消せない。C-022）も出す。読み上げの名前は、どれも「ボタンの文字 + 見出し」。マイページのカードは渡さない（「見る」だけ。FR-023）
// - F9（specs/009-design-refresh の contracts/screens.md の 9、docs/design.md の 4・5・7、FR-013・FR-015、tasks.md T032）: 構成・文言・操作は今のまま、class だけ替える。
//   カードは --card の地・--border の線・角 20px・中の余白 16px で、影は付けない。見出しは base の層の書体（font-bold は付けない）。
//   写真の部品の枠は、一覧のカード（izakaya-card.tsx）と同じく入れ物の div で幅 180〜300px にし、カードがそれより広いときは真ん中に置く（部品の上には何も重ねない）
// - F18（specs/018-card-link の FR-001・FR-005、research.md R-04・R-05。差分台帳 C-039）: カードのボタンでない所を押すと、「見る」を押したのと同じ移動
//   （useCardLink。「編集」「削除」では移らない）。指したときは指の形のカーソルと枠の線のシアン
// - Issue #92（差分台帳 C-039。2026-12-21 Nao「旅程表一覧も同じに」）: 写真の場所は CardPhoto。部品の上の透明の覆いを押しても旅程表の詳細へ移る
//   （上の C-003・F9 の「部品の上に何も重ねない」を改めた。覆いは色を付けず帰属は見えたまま）
import { useId } from "react";

import { useCardLink } from "~/components/card-link";
import { CardPhoto } from "~/components/card-photo";
import { DeleteButton } from "~/components/delete-button";
import { LocaleLink } from "~/components/locale-link";
import { PlacePhoto } from "~/components/place-photo";
import { PlanName } from "~/components/plan-name";
import { Button } from "~/components/ui/button";
import { useLocale, useT, withLocale } from "~/i18n";

export type PlanCardProps = {
  id: number;
  /** NULL・空のものは「名前なし」で出す */
  name: string | null;
  /** カードの写真の店の place_id。無ければ代替の画像 */
  coverPlaceId: string | null;
  /** Maps の設定。null なら代替の画像 */
  maps: { browserKey: string } | null;
  /** 持ち主の操作（「編集」「削除」）を出すか（旅程表一覧の持ち主のカードだけ。マイページは渡さない） */
  ownerActions?: boolean;
};

export function PlanCard({ id, name, coverPlaceId, maps, ownerActions = false }: PlanCardProps) {
  const t = useT();
  const locale = useLocale();
  const headingId = useId();
  const showId = useId();
  const editId = useId();
  const { linkRef, cardProps } = useCardLink();
  return (
    <article
      aria-labelledby={headingId}
      {...cardProps}
      className="flex cursor-pointer flex-col gap-3 rounded-[20px] border bg-card p-4 text-card-foreground hover:border-primary"
    >
      <h2 id={headingId} className="text-lg leading-snug break-words">
        <PlanName name={name} />
      </h2>
      {/* href を渡さない（部品が表示できないときの代替の画像も、リンクにしない。操作は「見る」だけ） */}
      <CardPhoto>
        <PlacePhoto placeId={coverPlaceId} maps={maps} />
      </CardPhoto>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="lg" className="h-11 px-4">
          <LocaleLink ref={linkRef} to={`/plans/${id}`} aria-labelledby={`${showId} ${headingId}`}>
            <span id={showId}>{t.plans.index.show}</span>
          </LocaleLink>
        </Button>
        {ownerActions && (
          <>
            <Button asChild variant="outline" size="lg" className="h-11 px-4">
              <LocaleLink to={`/plans/${id}/edit`} aria-labelledby={`${editId} ${headingId}`}>
                <span id={editId}>{t.plans.index.edit}</span>
              </LocaleLink>
            </Button>
            <DeleteButton
              action={withLocale(`/plans/${id}`, locale)}
              operation="plan_destroy"
              confirmMessage={t.plans.index.confirm_delete}
              label={t.plans.index.delete}
              labelledBy={[headingId]}
            />
          </>
        )}
      </div>
    </article>
  );
}
