// トップ（`/`。FR-014、docs/legacy/screens.md S01、docs/legacy/source/static_pages/top.html.erb）。
// - 画面いっぱいの写真の背景（ヘッダーの下にも続く）、見出し、説明の帯、カード2枚、フッター（トップだけ。Q-003）
// - 見出し「Welcome to DEEP OSAKA」は、どちらの言語でも英語（Q-007）。日本語の画面では、その部分の言語を英語と示す
// - 写真の上の文字には半透明の地（photo-scrim）を敷く（research.md R-06。写真が白でも黒でも読める）
// - 写真は CSS の背景なので、写真が届く前に文字とカードが出る（SC-006、research.md R-18）
import { useId } from "react";

import { LocaleLink } from "~/components/locale-link";
import { PhotoBackground } from "~/components/photo-background";
import { SiteFooter } from "~/components/site-footer";
import { cn } from "~/lib/utils";
import { useLocale, useT } from "~/i18n";

export default function Home() {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="flex min-h-[calc(100svh-3.5rem-var(--nav-offset))] flex-col text-photo-foreground">
      <PhotoBackground />
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-8 md:gap-12">
        <h1
          lang={locale === "ja" ? "en" : undefined}
          className="rounded-lg bg-photo-scrim px-4 py-2 text-center text-5xl font-bold md:text-8xl"
        >
          {t.static_pages.top.welcome}
        </h1>
        <p className="max-w-4xl rounded bg-photo-scrim p-2 text-center text-lg font-bold md:p-4 md:text-2xl">
          {t.static_pages.top.description}
        </p>
        <div className="grid w-full max-w-3xl grid-cols-2 gap-4">
          <TopCard
            to="/izakayas"
            photoClassName="bg-photo-beer"
            title={t.static_pages.top.izakaya}
            description={t.static_pages.top.izakaya_description}
          />
          <TopCard
            to="/plans"
            photoClassName="bg-photo-cheers"
            title={t.static_pages.top.plan}
            description={t.static_pages.top.plan_description}
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

/**
 * 写真の背景つきのカード。リンクの名前（aria-label）はカードの見出しと同じ文言（現行の aria-label の直書きを訳語に。D-007）、
 * 説明は aria-describedby で読み上げる。
 * フォーカスの輪は、明るい輪（outline）を暗い輪（box-shadow）で挟む二色にする（写真の上でも見える。app/app.css の --photo-focus）。
 */
function TopCard(props: { to: string; photoClassName: string; title: string; description: string }) {
  const descriptionId = useId();
  return (
    <LocaleLink
      to={props.to}
      aria-label={props.title}
      aria-describedby={descriptionId}
      className={cn(
        props.photoClassName,
        "flex min-h-36 flex-col justify-end overflow-hidden rounded-xl bg-cover bg-center p-3 shadow-xl ring-1 ring-white/20 transition-transform hover:-translate-y-0.5 focus-visible:shadow-[0_0_0_6px_var(--photo-focus-shadow)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-photo-focus md:min-h-52 md:p-6",
      )}
    >
      <div className="rounded-md bg-photo-scrim p-2 md:p-3">
        <h2 className="text-base font-bold md:text-xl">{props.title}</h2>
        <p id={descriptionId} className="mt-1 text-sm md:text-base">
          {props.description}
        </p>
      </div>
    </LocaleLink>
  );
}
