// トップ（`/`。FR-014、docs/legacy/screens.md S01、docs/legacy/source/static_pages/top.html.erb）。
// - 見出し「Welcome to DEEP OSAKA」は、どちらの言語でも英語（Q-007）。日本語の画面では、その部分の言語を英語と示す
// - フッター（トップだけ。Q-003）
// - F9（specs/009-design-refresh の contracts/screens.md の 3、research.md R-05、docs/design.md の 2・3・5・9、FR-010、tasks.md T023）:
//   - 上に今のネオンの写真（public/images/top-*。CSS の背景 .bg-photo-top）を、スマホで画面の高さの 65%、パソコンで 70% に出し、下側を地の色へぼかす。
//     写真は飾りなので読み上げない。CSS の背景なので、写真が届く前に文字とカードが出る（F1 の SC-006・R-18）。写真が届く前と届かないときは暗い地
//   - 写真の下側（ぼかした地の上）に、見出し（見出しの書体。弱い光の text-shadow）と説明。写真の上に absolute で乗せず、通常の流れで
//     負のマージンで重ねる（文字が伸びたら写真の下へ伸びる。文字の後ろは、ぼかしの濃い所か地の色。T039 のレビュー）
//   - その下に入口のカード2枚（アイコン・名前・説明。写真は使わない）。スマホは縦に2枚、パソコンは横に2枚。
//     リンクの名前（aria-label。カードの見出しと同じ文言。D-007）と説明の読み上げ（aria-describedby）は今のまま。
//     カードは暗い地の上にあるので、フォーカスの輪は base の層の2色の輪（シアンの 2px の輪と地の色の隙間。research.md R-07）。写真の上の輪（--photo-focus）は使わない
import { Beer, ChevronRight, Route, type LucideIcon } from "lucide-react";
import { useId } from "react";

import { LocaleLink } from "~/components/locale-link";
import { SiteFooter } from "~/components/site-footer";
import { useLocale, useT } from "~/i18n";

/** アイコンの線の太さ（docs/design.md の 5） */
const ICON_STROKE_WIDTH = 1.75;

export default function Home() {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="flex min-h-[calc(100svh-3.5rem-var(--nav-offset))] flex-col">
      <main className="flex flex-1 flex-col">
        <div aria-hidden="true" className="relative">
          {/* 今のネオンの写真（飾り）。高さはスマホで画面の 65%、パソコンで 70%。届く前と届かないときは暗い地 */}
          <div className="bg-photo-top h-[65svh] min-h-80 bg-background bg-cover bg-center md:h-[70svh]" />
          {/*
            写真の下側を地の色へぼかす（光で読みやすさを足さない）。高さは写真の 2/3 で、20rem（写真の最小の高さ）より低くしない。
            下の 45%（55% から下。20rem の 45% = 9rem 以上）は地の色の 85% 以上の濃さ。見出しと説明は、この濃い所（-mt-36 = 9rem）に重ねる
          */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 min-h-80 bg-linear-to-b from-transparent via-background/85 via-55% to-background" />
        </div>
        {/*
          見出しと説明（T039 のレビュー）: 写真の上に absolute で乗せず、通常の流れで写真の下側に負のマージンで重ねる。
          背の低い画面・横向き・200% の拡大で文字が伸びたときは、写真の下（地の色の上）へ伸びる（上の写真へは伸びない）。
          文字の後ろは、ぼかしの濃い所（地の色の 85% 以上）か地の色
        */}
        <div className="relative mx-auto -mt-36 flex w-full max-w-4xl flex-col items-center gap-3 px-4 text-center md:gap-4">
          <h1
            lang={locale === "ja" ? "en" : undefined}
            className="text-[2rem] leading-tight text-foreground [text-shadow:var(--glow-soft)] md:text-[2.75rem]"
          >
            {t.static_pages.top.welcome}
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-foreground md:text-lg">{t.static_pages.top.description}</p>
        </div>
        <div className="mx-auto grid w-full max-w-3xl gap-3 px-4 pt-6 pb-10 md:grid-cols-2 md:pt-8">
          <TopCard to="/izakayas" icon={Beer} title={t.static_pages.top.izakaya} description={t.static_pages.top.izakaya_description} />
          <TopCard to="/plans" icon={Route} title={t.static_pages.top.plan} description={t.static_pages.top.plan_description} />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

/**
 * 入口のカード（アイコン・名前・説明）。リンクの名前（aria-label）はカードの見出しと同じ文言（現行の aria-label の直書きを訳語に。D-007）、
 * 説明は aria-describedby で読み上げる。アイコンと右の矢印は飾りで読み上げない。
 * カードは --card の地・--border の線・角 20px（docs/design.md の 4・5）。名前は見出しの書体で、光る文字の色（--primary-strong）。枠の光と影は付けない
 */
function TopCard(props: { to: string; icon: LucideIcon; title: string; description: string }) {
  const descriptionId = useId();
  const Icon = props.icon;
  return (
    <LocaleLink
      to={props.to}
      aria-label={props.title}
      aria-describedby={descriptionId}
      className="flex min-h-24 items-center gap-4 rounded-[20px] border bg-card p-4 text-card-foreground hover:bg-accent md:p-5"
    >
      <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
        <Icon aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} className="size-6" />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg leading-snug text-primary-strong md:text-xl">{props.title}</h2>
        <p id={descriptionId} className="mt-1 text-sm text-muted-foreground md:text-base">
          {props.description}
        </p>
      </div>
      <ChevronRight aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} className="size-5 shrink-0 text-muted-foreground" />
    </LocaleLink>
  );
}
