// 居酒屋の詳細の丸いボタンの列（specs/023-izakaya-reviews の contracts/screens.md の 2・7、research.md R-01・R-09、spec の FR-002〜FR-004、tasks.md T016）。
// - role="group"・名前「この店の操作」の中に、等しい幅の格子（ログイン中は4列、ログインしていないときは3列。間 8px）
// - 1つのボタンは、丸いアイコン（直径 52px。列の幅がそれより狭い拡大 200% では列の幅に縮む・--button-surface の地・lucide 24px・線 1.75・--primary の色〈地の上で 3:1。test/node/contrast.test.ts〉・読み上げない）と、
//   下の名前（13px・中央）。押せる所はアイコンと名前を含む縦長の全体（列いっぱい × 高さ 76px 以上）。フォーカスの輪は base の層の輪で、角 16px で囲む（パソコンの幅では角 999px）。
//   指したときはアイコンの地に文字の色を 6% 足す（副のボタンと同じ）。光は付けない。名前は 390px の幅で折り返さない長さ。拡大 200% でははみ出さずに折り返す
// - パソコンの幅（1024px 以上。lg）では、格子をやめて左から1行に並べ、1つのボタンを文字つきの横長（高さ 44px・--button-surface の地・角 999px。
//   左にアイコン 20px、右に名前 14px で折り返さない）にし、列の下に線を引く（差分台帳 C-056。2026-12-25 Nao が案C を選んだ）。スマホとタブレットは今のまま
// - 順: 旅程表追加（ログイン中だけ）・経路検索・動画検索・クチコミ X
//   - 旅程表追加: サーバーの描画と動き出す前は disabled の button（JavaScript が無いと押せない。S-01 の B）。動き出したら SheetTrigger asChild で包んだ button
//     （Radix が aria-haspopup・aria-expanded を付け、閉じたらこのボタンへフォーカスを戻す。U1）。押すと下から出るシート（T022。contracts/screens.md の 3、R-02）
//   - 経路検索・動画検索: 新しいタブのリンク（opener を渡さない）。名前の後ろに見えない文字「（新しいタブで開きます）」（FR-003）
//   - クチコミ X: href="#reviews"。動き出した後は既定の動き（URL の # と履歴）を止め、節の見出しを画面に入れて（動きを減らす設定ではすぐに）フォーカスを移す（R-09）
// - 旅程表追加のシート（T022）: 開け閉め（open）と送信の状態（useDetailAddToPlanSubmit の fetcher・選んだ旅程表）は、この部品が持つ（シートを閉じると中身が外れるため。U2）。
//   高さは中身に合わせる（h-auto max-h-[75svh]。ui/sheet.tsx の既定の高さは変えない）。閉じるボタン（44×44、読み上げ「閉じる」）・背景・Esc で閉じる。
//   開いたときのフォーカスは旅程表を選ぶ欄（旅程表が無い人は「旅程表を作成」）。成功はシートを閉じ、閉じ終えてから（onCloseAutoFocus の後）帯に出す（A1）。
//   失敗はシートの中（「追加」の上）。送っている途中で閉じたら、結果は帯に出す（S-04 の A）
import { ListPlus, MessageSquareText, Navigation, SquarePlay, type LucideIcon } from "lucide-react";
import { useId, useState, type MouseEvent, type ReactNode } from "react";

import { ActionRoutePreload } from "~/components/action-route-preload";
import { DetailAddToPlanForm, useDetailAddToPlanSubmit } from "~/components/add-to-plan-form";
import { useHydrated } from "~/components/locale-link";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "~/components/ui/sheet";
import { useT } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { cn } from "~/lib/utils";

type PlanOption = { id: number; name: string | null };

export type DetailActionsProps = {
  /** 詳細の店の番号（旅程表に足す店） */
  izakayaId: number;
  /** ログイン中か（旅程表追加を出すか） */
  isLoggedIn: boolean;
  /** 自分の旅程表（作った日時の新しい順。詳細の loader の plans） */
  plans: PlanOption[];
  /** 新しいタブで開く外の URL（izakayaLinks の directions・youtube） */
  links: { directions: string; youtube: string };
  /** その店のクチコミの数（50 件を超えても実際の数） */
  reviewCount: number;
};

/** アイコンの線の太さ（docs/design.md の 5） */
const ICON_STROKE_WIDTH = 1.75;

/**
 * 押せる所（縦長の全体）。フォーカスの輪は base の層の :focus-visible の輪で、押せる所の角（16px。パソコンの幅では 999px）で囲む。
 * パソコンの幅（1024px 以上。lg）では、文字つきの横長のボタン（高さ 44px・--button-surface の地・角 999px。左にアイコン 20px、右に名前 14px）にする
 * （差分台帳 C-056。2026-12-25 Nao が案C を選んだ）。指したときは、ボタンの地に文字の色を 6% 足す
 */
const ITEM_CLASS = [
  "group flex min-h-[76px] w-full min-w-0 flex-col items-center justify-start gap-1.5 rounded-2xl pt-1 pb-1.5 text-center text-foreground disabled:opacity-50",
  "lg:min-h-11 lg:w-auto lg:flex-row lg:justify-center lg:gap-2 lg:rounded-full lg:bg-button-surface lg:py-0 lg:pr-4 lg:pl-3 lg:transition-colors",
  "lg:hover:bg-[color-mix(in_oklch,var(--button-surface),var(--foreground)_6%)] lg:disabled:hover:bg-button-surface",
].join(" ");

/** 節の見出しの id（app/components/review-section.tsx の h2） */
export const REVIEWS_HEADING_ID = "reviews";

function ActionFace({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <>
      {/* パソコンの幅では丸をやめ、アイコンだけ（地はボタンの側。C-056） */}
      <span className="flex aspect-square w-[52px] max-w-full shrink-0 items-center justify-center rounded-full bg-button-surface text-primary transition-colors group-hover:bg-[color-mix(in_oklch,var(--button-surface),var(--foreground)_6%)] group-disabled:group-hover:bg-button-surface lg:aspect-auto lg:w-auto lg:bg-transparent lg:group-hover:bg-transparent lg:group-disabled:group-hover:bg-transparent">
        <Icon aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} className="size-6 lg:size-5" />
      </span>
      <span className="max-w-full text-[13px] leading-tight [overflow-wrap:anywhere] lg:text-sm lg:whitespace-nowrap">{children}</span>
    </>
  );
}

/** 新しいタブで開く外へのリンク（opener を渡さない） */
function ExternalAction({ href, icon, label }: { href: string; icon: LucideIcon; label: string }) {
  const t = useT();
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={ITEM_CLASS}>
      <ActionFace icon={icon}>
        {label}
        {/* 名前と続けて読まれるよう、前に空白を置く（英語の "Directions (opens in a new tab)"） */}
        <span className="sr-only"> {t.izakayas.show.opens_new_tab}</span>
      </ActionFace>
    </a>
  );
}

/** 「クチコミ X」を押したとき（動き出した後だけ動く）: # を URL に足さずに、節の見出しへ移る（R-09） */
function moveToReviews(event: MouseEvent<HTMLAnchorElement>) {
  const heading = document.getElementById(REVIEWS_HEADING_ID);
  if (heading === null) return;
  event.preventDefault();
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  heading.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  heading.focus({ preventScroll: true });
}

/** 旅程表追加のボタンとシート（ログイン中だけ）。動き出す前は押せない（S-01 の B） */
function AddToPlanAction({ izakayaId, plans }: { izakayaId: number; plans: PlanOption[] }) {
  const t = useT();
  const hydrated = useHydrated();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const submit = useDetailAddToPlanSubmit(formId, plans, { open, close: () => setOpen(false) });
  const face = <ActionFace icon={ListPlus}>{t.izakayas.show.action_add_to_plan}</ActionFace>;

  if (!hydrated) {
    return (
      <button type="button" disabled className={ITEM_CLASS}>
        {face}
      </button>
    );
  }
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {/* 送り先の経路を先に読む（シートを開く前から。最初の送信で通信が切れても、シートの中で知らせるため。F7） */}
      <ActionRoutePreload action={submit.action} method="post" routeId="routes/izakaya-plans" />
      <SheetTrigger asChild>
        <button type="button" className={ITEM_CLASS}>
          {face}
        </button>
      </SheetTrigger>
      <SheetContent
        // シートそのものにフォーカスを置くので、シート全体にフォーカスの輪を描かない（押せる部品ではない。中の欄やボタンには輪が出る）
        className="h-auto max-h-[75svh] focus-visible:shadow-none focus-visible:outline-none"
        closeLabel={t.izakayas.show.sheet_close}
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          // 開いたときはシートそのもの（題を読み上げる）へ。旅程表を選ぶ欄にはフォーカスしない: iPhone では選ぶ部品が勝手に開くので、
          // 選ぶのは本人が欄を押してから（2026-12-23 Nao。クチコミを書くシートと同じ）。Radix の既定（最初の押せる要素）も使わない
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
        onCloseAutoFocus={() => {
          // 既定のまま（開いたボタンへ戻す）。閉じ終えたので、成功の知らせがあれば帯に出す（A1）
          submit.onSheetClosed();
        }}
      >
        <SheetHeader className="pr-16">
          <SheetTitle>{t.izakayas.show.add_to_plan}</SheetTitle>
        </SheetHeader>
        <div className="overflow-y-auto px-4 pb-4">
          <DetailAddToPlanForm formId={formId} izakayaId={izakayaId} plans={plans} state={submit} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** 詳細の丸いボタンの列 */
export function DetailActions({ izakayaId, isLoggedIn, plans, links, reviewCount }: DetailActionsProps) {
  const t = useT();
  return (
    // パソコンの幅では、横長のボタンを左から1行に並べ、下に線を引いて、下の2列（写真の部品 ｜ 紹介文とクチコミ）と分ける（C-056）
    <div
      role="group"
      aria-label={t.izakayas.show.actions}
      className={cn("grid gap-2", isLoggedIn ? "grid-cols-4" : "grid-cols-3", "lg:flex lg:flex-wrap lg:border-b lg:border-border lg:pb-6")}
    >
      {isLoggedIn && <AddToPlanAction izakayaId={izakayaId} plans={plans} />}
      <ExternalAction href={links.directions} icon={Navigation} label={t.izakayas.show.action_directions} />
      <ExternalAction href={links.youtube} icon={SquarePlay} label={t.izakayas.show.action_youtube} />
      <a href={`#${REVIEWS_HEADING_ID}`} onClick={moveToReviews} className={ITEM_CLASS}>
        <ActionFace icon={MessageSquareText}>{fillMessage(t.izakayas.show.action_reviews, { n: reviewCount })}</ActionFace>
      </a>
    </div>
  );
}
