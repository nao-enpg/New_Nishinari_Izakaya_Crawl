// 居酒屋の詳細のクチコミの節（specs/023-izakaya-reviews の contracts/screens.md の 4、research.md R-03・R-09、tasks.md T017）。
// - US1（T017）では、見出しと件数だけ（丸いボタンの「クチコミ X」の移り先）。一覧・もっと見る・ログインの案内・書くは US3〜US5（T026 ほか）で足す
// - 見出し（h2）は id="reviews"・tabIndex=-1（「クチコミ X」から移ったときにフォーカスを受ける）・scroll-margin-top（貼り付くヘッダーに隠れない）。
//   読み上げは「クチコミ 3件」（件数は --muted-foreground の span）
import { REVIEWS_HEADING_ID } from "~/components/detail-actions";
import { useT } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import type { ReviewListData } from "~/lib/reviews/rules";

export type ReviewSectionProps = {
  /** 詳細の loader の reviews */
  reviews: ReviewListData;
};

/** クチコミの節（US1 の間は見出しと件数だけ） */
export function ReviewSection({ reviews }: ReviewSectionProps) {
  const t = useT();
  return (
    <section aria-labelledby={REVIEWS_HEADING_ID} className="mt-8 space-y-3">
      <h2 id={REVIEWS_HEADING_ID} tabIndex={-1} className="scroll-mt-24 text-lg leading-tight">
        {t.izakaya_reviews.heading} <span className="text-base text-muted-foreground">{fillMessage(t.izakaya_reviews.count, { n: reviews.total })}</span>
      </h2>
    </section>
  );
}
