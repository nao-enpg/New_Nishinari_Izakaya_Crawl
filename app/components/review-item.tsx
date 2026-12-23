// クチコミの1件（specs/023-izakaya-reviews の contracts/screens.md の 4・6・8、research.md R-06・R-07・R-10、tasks.md T026）。
// - <article>（--card の地・--border の線・角 20px・中の余白 16px）。1行目に名前（名前で出したものは投稿したときの表示名、匿名は「匿名」。太字にしない）と
//   日付（<time dateTime="YYYY-MM-DD">。--muted-foreground・13px。ja「2026年12月22日」・en "Dec 22, 2026"）。2行目から本文
// - 本文と名前は文字のまま（dangerouslySetInnerHTML を使わない。URL もリンクにしない）。本文は改行を保つ（white-space: pre-line）。長い英数字の続きは折り返す
//   （overflow-wrap: anywhere）。本文と名前には lang を付けない（書いた人の言葉のまま。英語の画面でも）
// - 本人のクチコミ（値に mine があるもの）だけ、名前の後ろに「自分」の印（--secondary の地・--secondary-foreground の文字・13px・丸い札。文字で示し、色だけに頼らない）。
//   「…」と削除は US5（Phase 7）で足す
// - <article> は tabIndex=-1（「もっと見る」で足した最初の1件へフォーカスを移すため。research.md R-09）
import type { Ref } from "react";

import { useLocale, useT } from "~/i18n";
import { formatReviewDate, reviewAuthorLabel, type ReviewItem as ReviewItemData } from "~/lib/reviews/rules";

export function ReviewItem({ item, ref }: { item: ReviewItemData; ref?: Ref<HTMLElement> }) {
  const t = useT();
  const locale = useLocale();
  return (
    <article ref={ref} tabIndex={-1} className="space-y-2 rounded-[20px] border border-border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-foreground [overflow-wrap:anywhere]">{reviewAuthorLabel(item.author, t.izakaya_reviews.anonymous)}</span>
        {item.mine !== undefined && (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-[13px] leading-tight text-secondary-foreground">{t.izakaya_reviews.mine}</span>
        )}
        <time dateTime={item.date} className="text-[13px] text-muted-foreground">
          {formatReviewDate(item.date, locale)}
        </time>
      </div>
      <p className="whitespace-pre-line text-foreground [overflow-wrap:anywhere]">{item.body}</p>
    </article>
  );
}
