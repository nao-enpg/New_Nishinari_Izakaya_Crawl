// ヘッダー（FR-002、docs/legacy/screens.md S00、specs/009-design-refresh の FR-009・contracts/screens.md の 1・research.md R-03・docs/design.md の 6）。
// - 左にサイト名（トップへ。言語を保つ。見出しの書体）、右に言語の切り替え（JP / EN）だけ
// - パソコンの幅（1024px 以上）では、サイト名と言語の間にナビ（ヘッダーの版。bottom-nav.tsx）を入れる。スマホとタブレットの幅では、ナビは root が <header> の外に置く下の版
// - 「Googleログイン」・「マイページ」・「ログアウト」はヘッダーに置かない（C-030）。ログインはナビの「ログイン」、ログアウトはマイページ（プロフィールの枠のすぐ後。Issue #69）
// - 現行の透明の地をやめ、背景つきにする（D-019）
// - F22（specs/022-header-buttons の FR-001〜FR-003、research.md R-01・R-02・S-01 の A）: 左はジョッキの絵と光るサイト名の看板（1つのリンク。絵は読み上げない）。
//   サイト名は明るい側のシアンに弱い光（芯の光は付けない。Nao の文字の太さの比べの1）。下の線はやめ、半透明の地とぼかしは残す。言語の切り替えは丸い枠1つ
import { BottomNav } from "~/components/bottom-nav";
import { LocaleLink, LocaleSwitcher } from "~/components/locale-link";
import { NeonJug } from "~/components/neon-jug";
import { useT } from "~/i18n";

export function SiteHeader() {
  const t = useT();
  return (
    <header className="sticky top-0 z-40 bg-header backdrop-blur-sm">
      <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:px-4">
        <LocaleLink to="/" className="flex min-w-0 items-center gap-2 rounded-full py-1 pr-2">
          <NeonJug className="size-6 shrink-0" />
          <span className="min-w-0 font-heading text-base leading-tight font-normal tracking-wide text-primary-strong [font-synthesis:none] [text-shadow:var(--glow-soft)] sm:text-lg">
            {t.header.title}
          </span>
        </LocaleLink>
        <BottomNav variant="header" />
        <LocaleSwitcher />
      </div>
    </header>
  );
}
