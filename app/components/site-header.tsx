// ヘッダー（FR-002、docs/legacy/screens.md S00、specs/009-design-refresh の FR-009・contracts/screens.md の 1・research.md R-03・docs/design.md の 6）。
// - 左にサイト名（トップへ。言語を保つ。見出しの書体）、右に言語の切り替え（JP / EN）だけ
// - パソコンの幅（768px 以上）では、サイト名と言語の間にナビ（ヘッダーの版。bottom-nav.tsx）を入れる。スマホの幅では、ナビは root が <header> の外に置く下の版
// - 「Googleログイン」・「マイページ」・「ログアウト」はヘッダーに置かない（C-030）。ログインはナビの「ログイン」、ログアウトはマイページ（プロフィールの枠のすぐ後。Issue #69）
// - 現行の透明の地をやめ、背景つきにする（D-019）
import { BottomNav } from "~/components/bottom-nav";
import { LocaleLink, LocaleSwitcher } from "~/components/locale-link";
import { useT } from "~/i18n";

export function SiteHeader() {
  const t = useT();
  return (
    <header className="sticky top-0 z-40 border-b bg-header backdrop-blur-sm">
      <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:px-4">
        <LocaleLink to="/" className="min-w-0 font-heading text-base leading-tight font-normal tracking-wide [font-synthesis:none] sm:text-lg">
          {t.header.title}
        </LocaleLink>
        <BottomNav variant="header" />
        <LocaleSwitcher
          className="flex shrink-0 items-center gap-1 text-sm"
          linkClassName="rounded-md px-1.5 py-1 font-medium underline-offset-4 hover:underline sm:px-2"
        />
      </div>
    </header>
  );
}
