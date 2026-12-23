// クチコミの1件（specs/023-izakaya-reviews の contracts/screens.md の 4・6・8、research.md R-06・R-07・R-10、tasks.md T026）。
// - <article>（--card の地・--border の線・角 20px・中の余白 16px）。1行目に名前（名前で出したものは投稿したときの表示名、匿名は「匿名」。太字にしない）と
//   日付（<time dateTime="YYYY-MM-DD">。--muted-foreground・13px。ja「2026年12月22日」・en "Dec 22, 2026"）。2行目から本文
// - 本文と名前は文字のまま（dangerouslySetInnerHTML を使わない。URL もリンクにしない）。本文は改行を保つ（white-space: pre-line）。長い英数字の続きは折り返す
//   （overflow-wrap: anywhere）。本文と名前には lang を付けない（書いた人の言葉のまま。英語の画面でも）
// - 本人のクチコミ（値に mine があるもの）だけ、名前の後ろに「自分」の印（--secondary の地・--secondary-foreground の文字・13px・丸い札。文字で示し、色だけに頼らない）
// - US5（contracts/screens.md の 6、research.md R-09・R-15、tasks.md T046）: 本人のクチコミだけ、行の右端に「…」（F22 の旅程表のカード〈plan-card.tsx〉と同じ
//   <details> の <summary>。44×44px の丸・透明の地・開くとシアンの枠・iOS の三角の印を消す。見えない文字「{日付}の自分のクチコミの操作」）。
//   <summary> だけを <article> の右上に absolute で置き、<details> は本文の後ろにふつうに並べる（閉じていると高さ 0、開くと本文の下に「削除」の行が入る。浮かせない）。
//   React の open は付けない。JavaScript があるときは、開いている間に Esc で閉じて「…」にフォーカスを戻す。
//   「削除」は DeleteButton（操作 review_destroy。画面の中の確認。動き出すまで押せない。C-022）。送り先は /izakaya_reviews/<番号>?locale=<言語>（本文は inline=1）。
//   消えた後のフォーカスは節の見出し（R-09。消えたクチコミの近くに「…」が無いため）
// - 他人のクチコミ（mine が無い。値に番号も無い。R-06）には、印も「…」も描かない
// - <article> は tabIndex=-1（「もっと見る」で足した最初の1件へフォーカスを移すため。research.md R-09）
import { Ellipsis } from "lucide-react";
import { useId, type KeyboardEvent, type Ref } from "react";

import { DeleteButton } from "~/components/delete-button";
import { REVIEWS_HEADING_ID } from "~/components/detail-actions";
import { useLocale, useT, withLocale } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { formatReviewDate, reviewAuthorLabel, type ReviewItem as ReviewItemData } from "~/lib/reviews/rules";
import { cn } from "~/lib/utils";

/** 開いている「…」を Esc で閉じ、「…」にフォーカスを戻す（JavaScript があるときだけ。無くても開閉はできる。plan-card.tsx と同じ） */
function closeOnEscape(event: KeyboardEvent<HTMLDetailsElement>) {
  const details = event.currentTarget;
  if (event.key !== "Escape" || !details.open) return;
  // 削除の確認の小窓（ポータルの中）の Esc は、小窓が受ける（ここまで届かない）
  details.open = false;
  details.querySelector("summary")?.focus();
}

/** 消えた後のフォーカスの先（節の見出し） */
function reviewsHeading(): HTMLElement | null {
  return document.getElementById(REVIEWS_HEADING_ID);
}

export function ReviewItem({ item, ref }: { item: ReviewItemData; ref?: Ref<HTMLElement> }) {
  const t = useT();
  const locale = useLocale();
  const mine = item.mine;
  const date = formatReviewDate(item.date, locale);
  const actionsLabelId = useId();
  return (
    <article
      ref={ref}
      tabIndex={-1}
      /* 飾りの文字（結合文字）を重ねても隣のクチコミに重ならないよう、カードの外を切る（セキュリティレビューの低1。overflow: clip はスクロールの箱を作らない） */
      className={cn("space-y-2 overflow-clip rounded-[20px] border border-border bg-card p-4 text-card-foreground", mine !== undefined && "relative")}
    >
      <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", mine !== undefined && "pr-12")}>
        <span className="text-foreground [overflow-wrap:anywhere]">{reviewAuthorLabel(item.author, t.izakaya_reviews.anonymous)}</span>
        {item.mine !== undefined && (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-[13px] leading-tight text-secondary-foreground">{t.izakaya_reviews.mine}</span>
        )}
        <time dateTime={item.date} className="text-[13px] text-muted-foreground">
          {date}
        </time>
      </div>
      <p className="whitespace-pre-line text-foreground [overflow-wrap:anywhere]">{item.body}</p>
      {mine !== undefined && (
        <details className="group -mt-2 open:mt-0" onKeyDown={closeOnEscape}>
          <summary className="absolute top-2 right-2 inline-flex size-11 cursor-pointer list-none items-center justify-center rounded-full border border-transparent text-muted-foreground select-none group-open:border-primary group-open:text-primary-strong hover:text-foreground [&::-webkit-details-marker]:hidden">
            <Ellipsis aria-hidden="true" className="size-5" />
            <span id={actionsLabelId} className="sr-only">
              {fillMessage(t.izakaya_reviews.actions, { date })}
            </span>
          </summary>
          <div className="flex flex-wrap gap-2">
            <DeleteButton
              action={withLocale(`/izakaya_reviews/${mine.id}`, locale)}
              operation="review_destroy"
              confirmMessage={t.izakaya_reviews.confirm_delete}
              label={t.plans.index.delete}
              labelledBy={[actionsLabelId]}
              focusAfterRemoval={reviewsHeading}
            />
          </div>
        </details>
      )}
    </article>
  );
}
