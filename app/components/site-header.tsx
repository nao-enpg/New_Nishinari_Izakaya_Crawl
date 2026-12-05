// ヘッダー（FR-002、docs/legacy/screens.md S00、research.md R-06）。
// サイト名（トップへ。言語を保つ）、JP / EN の切り替え、Google のロゴつきのログインのボタン。
// ロゴは飾り（alt を空に）。ボタンの文字に「Google」があるので、読み上げが重ならないようにする（D-028）。
// 現行の透明の地をやめ、背景つきにする（D-019。ライトでも読める）。
// ログインのボタンは F1 では表示だけ（type="button" で、押しても何も起きない）。F3 で Google ログインにつなぐ。
import { LocaleLink, LocaleSwitcher } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { useT } from "~/i18n";

export function SiteHeader() {
  const t = useT();
  return (
    <header className="sticky top-0 z-40 border-b bg-header backdrop-blur-sm">
      <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:px-4">
        <LocaleLink to="/" className="min-w-0 text-base leading-tight font-bold tracking-wide sm:text-lg">
          {t.header.title}
        </LocaleLink>
        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          <LocaleSwitcher
            className="flex items-center gap-1 text-sm"
            linkClassName="rounded-md px-1.5 py-1 font-medium underline-offset-4 hover:underline sm:px-2"
          />
          <Button type="button" variant="outline" size="lg" className="gap-1.5 pl-1">
            <img src="/images/web_dark_rd_na.svg" alt="" width={24} height={24} className="size-6" />
            {t.header.login}
          </Button>
        </div>
      </div>
    </header>
  );
}
