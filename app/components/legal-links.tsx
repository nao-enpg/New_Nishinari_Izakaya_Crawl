// サイトの情報へのリンク（お問い合わせ・利用規約・プライバシーポリシー。specs/009-design-refresh の FR-021、C-031、
// contracts/screens.md の 1・6・8、docs/design.md の 5、tasks.md T051）。
// - F9 からフッターをやめた（2026-12-15 Nao が関門2で決めた。スマホで見える範囲を広く取るため）。3つのリンクは、
//   ログインの画面（login.tsx）の一番下と、マイページ（profile.tsx）の一番下（お気に入りの節の下。Issue #69 までは、ログアウトのボタンの下）にだけ置く。X の共有と © は出さない
// - 言語を保つリンク（LocaleLink。D-008）。文言は今のフッターの訳語（footer.contact・footer.terms_of_use・footer.privacy_policy）のまま
// - 並びは名前つきの <nav>（legal_links.label）。下のナビ（nav.label）とは名前で分かれる
// - 写真の背景の上に置くので、ほかの枠と同じ半透明の暗い地（--photo-scrim）に --photo-foreground の文字（比は test/node/contrast.test.ts の
//   「写真の上の文字」）。文字は 13px（docs/design.md の 3 の小さい文字。これより小さくしない）、押せる高さは 24px 以上。中央に寄せ、狭い幅では折り返す
// - variant="plain" は、写真の無い暗い地の上（マイページ。差分台帳 C-046、UI 改善案の2）。枠と半透明の地を付けず、弱い文字の色（--muted-foreground）。
//   ログインの画面は写真の上なので、今の枠の形（variant="framed"）のまま
import { LocaleLink } from "~/components/locale-link";
import { useT } from "~/i18n";
import { cn } from "~/lib/utils";

const linkClassName = "inline-flex min-h-6 items-center rounded-sm px-1 underline underline-offset-4";

export function LegalLinks({ className, variant = "framed" }: { className?: string; variant?: "framed" | "plain" }) {
  const t = useT();
  return (
    <nav
      aria-label={t.legal_links.label}
      className={cn(
        "w-full max-w-md",
        variant === "framed" ? "rounded-[20px] border bg-photo-scrim px-3 py-2 text-photo-foreground" : "py-1 text-muted-foreground",
        className,
      )}
    >
      <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[13px]">
        <li>
          <LocaleLink to="/contact" className={linkClassName}>
            {t.footer.contact}
          </LocaleLink>
        </li>
        <li>
          <LocaleLink to="/terms" className={linkClassName}>
            {t.footer.terms_of_use}
          </LocaleLink>
        </li>
        <li>
          <LocaleLink to="/privacy_policy" className={linkClassName}>
            {t.footer.privacy_policy}
          </LocaleLink>
        </li>
      </ul>
    </nav>
  );
}
