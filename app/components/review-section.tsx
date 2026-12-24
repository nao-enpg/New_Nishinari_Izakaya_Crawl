// 居酒屋の詳細のクチコミの節（specs/023-izakaya-reviews の contracts/screens.md の 4・5・7・8、research.md R-03・R-05・R-08・R-09・S-01 の B・S-02 の A、
// tasks.md T017・T026・T038）。
// - 見出し（h2）は id="reviews"・tabIndex=-1（「クチコミ X」から移ったときにフォーカスを受ける）・scroll-margin-top（貼り付くヘッダーに隠れない）。
//   読み上げは「クチコミ 3件」（件数は --muted-foreground の span）。見出しの行の右に、ログイン中だけ「書く」
// - 一覧（<ol> の中の <li> に ReviewItem）。新しい順（loader の並びのまま）。React の key は、本人の行は m-<番号>、ほかは p-<並びの位置>（他人の番号は値に無い。U3）
//   - サーバーの描画と、動き出した最初の描画は 50 件まで全部を描き、6 件目より後の <li> と「新しい50件を表示しています」に、JavaScript があるときだけ隠す class
//     （SCRIPTING_HIDDEN_CLASS。display は app/app.css）を付ける（JavaScript が無いときは 50 件まで全部が見える。U4）
//   - 動き出した後（useHydrated）は、状態の件数（最初 5、「もっと見る」で 10 件ずつ。visibleReviewCount）だけを描き、残りがあれば「もっと見る」（要求を出さない）。
//     足した後は、足した最初のクチコミ（<article tabIndex=-1>）へフォーカスを移す（最後に押してボタンが消えても body に落ちない）。
//     capped（51 件目より古いものを出していない）なら、全部を出し終えたときだけ「新しい50件を表示しています」
//   - 無いときは「まだクチコミはありません」
// - ログインしていない人: 「ログインするとクチコミを書けます」と、ログインへのリンク（副のボタンの見た目。戻り先は同じ店の詳細 /izakayas/<番号>?locale=<言語>）
// - ログイン中の「書く」: サーバーの描画と動き出す前は disabled の button（JavaScript が無いと押せない。S-01 の B）。動き出したら SheetTrigger asChild で包んだ button
//   （閉じたら Radix がこのボタンへフォーカスを戻す。U1）。押すと下から出る書くシート（h-auto max-h-[75svh]。高さ 700px 未満の画面は 85svh にし、本文の欄を 112px〈高さ 600px 以下は 80px〉に縮めて「投稿する」を開いた画面に入れる〈2026-12-24〉。題の下から「投稿する」までを1つの縦に送れる領域にし、
//   「投稿する」は領域の最後に置く。キーボードが出ても送れば届く。M1）。開いたときのフォーカスは本文の欄
// - 書きかけと送信の状態（useReviewWriter）は、この部品が持つ（シートは閉じると中身を外すため。U2）。店が替われば、詳細の画面が key で作り直す
// - JavaScript が無いときだけの書くフォームの枠は作らない（S-01 の B）
import { useEffect, useId, useRef, useState, type RefObject } from "react";

import { ActionRoutePreload } from "~/components/action-route-preload";
import { REVIEWS_HEADING_ID } from "~/components/detail-actions";
import { useHydrated } from "~/components/locale-link";
import { ReviewForm, useReviewWriter, type ReviewWriter } from "~/components/review-form";
import { ReviewItem } from "~/components/review-item";
import { Button } from "~/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "~/components/ui/sheet";
import { useLocale, useT, withLocale } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { REVIEW_LIST_INITIAL, REVIEW_LIST_MAX, visibleReviewCount, type ReviewItem as ReviewItemData, type ReviewListData } from "~/lib/reviews/rules";
import { cn } from "~/lib/utils";

/** JavaScript があるときだけ隠す class（app/app.css の @media (scripting: enabled)） */
export const SCRIPTING_HIDDEN_CLASS = "scripting-hidden";

export type ReviewSectionProps = {
  /** 詳細の店の番号（書く店・ログインの戻り先） */
  izakayaId: number;
  /** 詳細の loader の reviews */
  reviews: ReviewListData;
  /** ログイン中だけ: 本人の今の名前（詳細の loader の viewer）。ログインしていなければ null */
  viewer: { name: string } | null;
};

export type ReviewListProps = {
  /** 新しい順のクチコミ（多くて 50 件） */
  items: ReviewItemData[];
  /** 51 件目より古いものを出していないか */
  capped: boolean;
  /** 出す件数。null は動き出す前（50 件まで全部を描き、6 件目より後を JavaScript があるときだけ隠す） */
  shown: number | null;
  /** 「もっと見る」 */
  onMore: () => void;
  /** 一覧（足した最初のクチコミへフォーカスを移すため） */
  listRef?: RefObject<HTMLOListElement | null>;
};

/** 一覧と「もっと見る」と capped の文（状態は持たない。件数は shown で受ける） */
export function ReviewList({ items, capped, shown, onMore, listRef }: ReviewListProps) {
  const t = useT();
  const locale = useLocale();
  // 自分のクチコミを消す経路（clientAction がある）を、画面が動き出した後に先に読む（最初の「削除」で通信が切れても帯で知らせるため。F7 の T039 と同じ。
  // 旅程表の店を外すと同じ形）。番号の入った経路なので、ほかの自分のクチコミの送り先も経路の情報を先に取る
  const mineActions = items.flatMap((item) => (item.mine !== undefined ? [withLocale(`/izakaya_reviews/${item.mine.id}`, locale)] : []));
  const visible = items.slice(0, shown ?? REVIEW_LIST_MAX);
  const allShown = shown === null || shown >= items.length;
  return (
    <>
      {mineActions[0] !== undefined && (
        <ActionRoutePreload action={mineActions[0]} method="delete" routeId="routes/izakaya-review" discoverActions={mineActions} />
      )}
      <ol ref={listRef} className="space-y-3">
        {visible.map((item, index) => (
          <li
            key={item.mine !== undefined ? `m-${item.mine.id}` : `p-${index}`}
            className={shown === null && index >= REVIEW_LIST_INITIAL ? SCRIPTING_HIDDEN_CLASS : undefined}
          >
            <ReviewItem item={item} />
          </li>
        ))}
      </ol>
      {shown !== null && shown < items.length && (
        <Button type="button" variant="outline" size="lg" className="h-11 w-full px-4" onClick={onMore}>
          {t.izakaya_reviews.more}
        </Button>
      )}
      {capped && allShown && (
        <p className={cn("text-[13px] text-muted-foreground", shown === null && SCRIPTING_HIDDEN_CLASS)}>
          {fillMessage(t.izakaya_reviews.capped, { n: REVIEW_LIST_MAX })}
        </p>
      )}
    </>
  );
}

/** 一覧の件数の状態（最初 5、「もっと見る」で 10 件ずつ）と、足した最初のクチコミへのフォーカス */
function ReviewListWithMore({ items, capped }: { items: ReviewItemData[]; capped: boolean }) {
  const hydrated = useHydrated();
  const [requested, setRequested] = useState(REVIEW_LIST_INITIAL);
  const [focusIndex, setFocusIndex] = useState<number | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const shown = hydrated ? Math.min(requested, items.length, REVIEW_LIST_MAX) : null;

  useEffect(() => {
    if (focusIndex === null) return;
    listRef.current?.querySelectorAll<HTMLElement>(":scope > li > article")[focusIndex]?.focus();
    setFocusIndex(null);
  }, [focusIndex]);

  function onMore() {
    const current = shown ?? 0;
    setRequested(visibleReviewCount(current, items.length));
    setFocusIndex(current);
  }

  return <ReviewList items={items} capped={capped} shown={shown} onMore={onMore} listRef={listRef} />;
}

/** ログイン中の「書く」とシート。動き出す前は押せない（S-01 の B） */
function WriteAction({ izakayaId, viewerName, writer }: { izakayaId: number; viewerName: string; writer: ReviewWriter }) {
  const t = useT();
  const hydrated = useHydrated();
  const formId = useId();
  if (!hydrated) {
    return (
      <Button type="button" disabled variant="outline" size="lg" className="h-11 px-4">
        {t.izakaya_reviews.write}
      </Button>
    );
  }
  return (
    <Sheet open={writer.open} onOpenChange={writer.onOpenChange}>
      {/* 送り先の経路を先に読む（シートを開く前から。最初の送信で通信が切れても、シートの中で知らせるため。F7） */}
      <ActionRoutePreload action={writer.action} method="post" routeId="routes/izakaya-reviews" />
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="lg" className="h-11 px-4">
          {t.izakaya_reviews.write}
        </Button>
      </SheetTrigger>
      <SheetContent
        // シートそのものにフォーカスを置くので、シート全体にフォーカスの輪を描かない（押せる部品ではない。中の欄やボタンには輪が出る）
        className="h-auto max-h-[75svh] focus-visible:shadow-none focus-visible:outline-none [@media(max-height:699px)]:max-h-[85svh]"
        closeLabel={t.izakayas.show.sheet_close}
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          // 開いたときはシートそのもの（題を読み上げる）へ。本文の欄にはフォーカスしない: iPhone ではキーボードが開いて表示が崩れるので、
          // 入力は本人が欄を押してから（2026-12-23 Nao。staging の iPhone で確かめた件）。Radix の既定（最初の押せる要素＝閉じるボタン）も使わない
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
        onCloseAutoFocus={() => {
          // 既定のまま（「書く」へ戻す）。閉じ終えたので、成功の知らせがあれば帯に出す（A1）
          writer.onSheetClosed();
        }}
      >
        <SheetHeader className="pr-16">
          <SheetTitle>{t.izakaya_reviews.form.title}</SheetTitle>
        </SheetHeader>
        {/* 題の下から「投稿する」までを1つの縦に送れる領域にする（M1） */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          <ReviewForm
            formId={formId}
            izakayaId={izakayaId}
            viewerName={viewerName}
            action={writer.action}
            draft={writer.draft}
            fieldReason={writer.fieldReason}
            inlineNotice={writer.inlineNotice}
            busy={writer.busy}
            bodyRef={writer.bodyRef}
            onSubmit={writer.onSubmit}
            onBodyChange={writer.onBodyChange}
            onDisplayChange={writer.onDisplayChange}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** クチコミの節 */
export function ReviewSection({ izakayaId, reviews, viewer }: ReviewSectionProps) {
  const t = useT();
  const locale = useLocale();
  // 書きかけと送信の状態は、シートの外のここで持つ（U2）
  const writer = useReviewWriter();
  const loginHref = `/login?locale=${locale}&return_to=${encodeURIComponent(`/izakayas/${izakayaId}?locale=${locale}`)}`;
  return (
    <section aria-labelledby={REVIEWS_HEADING_ID} className="mt-8 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id={REVIEWS_HEADING_ID} tabIndex={-1} className="scroll-mt-24 text-lg leading-tight">
          {t.izakaya_reviews.heading} <span className="text-base text-muted-foreground">{fillMessage(t.izakaya_reviews.count, { n: reviews.total })}</span>
        </h2>
        {viewer !== null && <WriteAction izakayaId={izakayaId} viewerName={viewer.name} writer={writer} />}
      </div>
      {viewer === null && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted-foreground">{t.izakaya_reviews.login_prompt}</p>
          <Button asChild variant="outline" size="lg" className="h-11 px-4">
            <a href={loginHref}>{t.nav.login}</a>
          </Button>
        </div>
      )}
      {reviews.items.length === 0 ? (
        <p className="text-muted-foreground">{t.izakaya_reviews.empty}</p>
      ) : (
        <ReviewListWithMore items={reviews.items} capped={reviews.capped} />
      )}
    </section>
  );
}
