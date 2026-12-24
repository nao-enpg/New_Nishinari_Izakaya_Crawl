// 旅程表のカード（旅程表一覧とマイページ。specs/005-plans の contracts/screens.md の「共通」「旅程表一覧」、research.md S-02・S-09・C-003、tasks.md T019）。
// - `<article aria-labelledby>`。見出し（h2。C-048 から h3）は旅程表名（リンクにしない。名前が無ければ「名前なし」の斜体）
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
// - F22（specs/022-header-buttons の FR-007・FR-009・FR-010、research.md R-04・R-05・S-03 の A。差分台帳 C-042）: 「見る」を外し、見出しの旅程表名を詳細へのリンクにする
//   （カードを押したときの移動の元はこのリンク）。持ち主の「編集」「削除」は、名前の右上の「…」（<details> の <summary>）の中に入れる。
//   <summary> だけをカードの右上に absolute で置き、<details> は見出しのすぐ後にふつうに並べる（閉じていると高さ 0、開くと見出しと写真の部品の間に行が入り、写真は下へずれる。
//   中身を浮かせないので写真の部品に重ならない。憲法 IV）。React の open は付けない（JavaScript が無くても開閉でき、状態を持ち越さない）。
//   カードを押したときの移動は、card-link.ts が <details>・<summary> の中の押しを除くので移らない。JavaScript があるときは Esc で閉じて「…」にフォーカスを戻す
// - 改善点の洗い出しの 9（2026-12-24 Nao「対応する」。差分台帳 C-048）: 旅程表一覧を「自分の旅程表」「みんなの旅程表」の節（h2）に分けたので、カードの見出しは h3。
//   見出しの下に店の数（「n店」。itemCount）を出す（「…」の <details> の後。開くと「編集」「削除」の行の下に来る）
import { Ellipsis } from "lucide-react";
import { useId, type KeyboardEvent } from "react";

import { useCardLink } from "~/components/card-link";
import { CardPhoto } from "~/components/card-photo";
import { DeleteButton } from "~/components/delete-button";
import { LocaleLink } from "~/components/locale-link";
import { PlacePhoto } from "~/components/place-photo";
import { PlanName } from "~/components/plan-name";
import { Button } from "~/components/ui/button";
import { useLocale, useT, withLocale } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { planDisplayName } from "~/lib/plans/rules";

export type PlanCardProps = {
  id: number;
  /** 旅程表名（NULL なら「名前なし」） */
  name: string | null;
  /** カードの写真の店の place_id。null なら代替の画像 */
  coverPlaceId: string | null;
  /** 旅程表の店の数（見出しの下に「n店」で出す） */
  itemCount: number;
  /** Maps の設定。null なら代替の画像 */
  maps: { browserKey: string } | null;
  /** 持ち主の操作（「編集」「削除」）を出すか（旅程表一覧の持ち主のカードだけ。マイページは渡さない） */
  ownerActions?: boolean;
};

/** 開いている「…」を Esc で閉じ、「…」にフォーカスを戻す（JavaScript があるときだけ。無くても開閉はできる） */
function closeOnEscape(event: KeyboardEvent<HTMLDetailsElement>) {
  const details = event.currentTarget;
  if (event.key !== "Escape" || !details.open) return;
  // 削除の確認の小窓（ポータルの中）の Esc は、小窓が受ける（ここまで届かない）
  details.open = false;
  details.querySelector("summary")?.focus();
}

export function PlanCard({ id, name, coverPlaceId, itemCount, maps, ownerActions = false }: PlanCardProps) {
  const t = useT();
  const locale = useLocale();
  const headingId = useId();
  const editId = useId();
  const { linkRef, cardProps } = useCardLink();
  const displayName = planDisplayName(name, t.plans.untitled).text;
  return (
    <article
      aria-labelledby={headingId}
      {...cardProps}
      className="relative flex cursor-pointer flex-col gap-3 rounded-[20px] border bg-card p-4 text-card-foreground hover:border-primary"
    >
      <h3 id={headingId} className={ownerActions ? "pr-12 text-lg leading-snug text-balance break-words" : "text-lg leading-snug text-balance break-words"}>
        <LocaleLink ref={linkRef} to={`/plans/${id}`} className="rounded-sm underline-offset-4 hover:underline">
          <PlanName name={name} />
        </LocaleLink>
      </h3>
      {ownerActions && (
        <details className="group -mt-3 open:mt-0" onKeyDown={closeOnEscape}>
          <summary className="absolute top-2 right-2 inline-flex size-11 cursor-pointer list-none items-center justify-center rounded-full border border-transparent text-muted-foreground select-none group-open:border-primary group-open:text-primary-strong hover:text-foreground [&::-webkit-details-marker]:hidden">
            <Ellipsis aria-hidden="true" className="size-5" />
            <span className="sr-only">{fillMessage(t.plans.index.actions, { name: displayName })}</span>
          </summary>
          <div className="flex flex-wrap gap-2">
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
          </div>
        </details>
      )}
      <p data-testid="plan-item-count" className="-mt-1 text-sm text-muted-foreground">
        {fillMessage(t.plans.index.item_count, { n: itemCount })}
      </p>
      {/* href を渡さない（部品が表示できないときの代替の画像も、リンクにしない。移る先は名前のリンクとカードを押したとき） */}
      <CardPhoto>
        <PlacePhoto placeId={coverPlaceId} maps={maps} />
      </CardPhoto>
    </article>
  );
}
