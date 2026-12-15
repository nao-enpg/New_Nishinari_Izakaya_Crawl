// フッター（FR-004、docs/legacy/screens.md S01、docs/legacy/source/shared/_footer.html.erb）。
// トップの画面だけが出す（Q-003。現行どおり）。
// - F9（specs/009-design-refresh の contracts/screens.md の 1・9、docs/design.md の 1・3・4、FR-015、tasks.md T033）: 構成・文言・操作は今のまま、class だけ替える。
//   トップの写真の下（入口のカードの下）に置かれ、写真には重ならないので、写真の上の半透明の地（photo-scrim）をやめ、暗い地（--background）と上の飾りの線にする。
//   文字は 13px（docs/design.md の 3 の小さい文字。これより小さくしない）
// - お問い合わせ・利用規約・プライバシーポリシー（言語を保つリンク）
// - X での共有: 本文は「footer.tag ＋半角の空白＋サイトの URL」（現行の CGI.escape と同じく、空白は + になる）
// - ©サイト名
import { LocaleLink } from "~/components/locale-link";
import { useT } from "~/i18n";

/** 共有の本文に入れるサイトの URL（現行と同じ。staging でも本番の URL を共有する） */
const SITE_URL = "https://nishinari-izakaya.net";

export function xShareUrl(tag: string): string {
  return `https://x.com/intent/tweet?${new URLSearchParams({ text: `${tag} ${SITE_URL}` })}`;
}

const linkClassName = "inline-flex min-h-6 items-center rounded-sm px-1 underline-offset-4 hover:underline";

export function SiteFooter() {
  const t = useT();
  return (
    <footer className="border-t bg-background text-foreground">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 text-[13px] font-bold sm:px-4">
        <nav className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <LocaleLink to="/contact" className={linkClassName}>
            {t.footer.contact}
          </LocaleLink>
          <LocaleLink to="/terms" className={linkClassName}>
            {t.footer.terms_of_use}
          </LocaleLink>
          <LocaleLink to="/privacy_policy" className={linkClassName}>
            {t.footer.privacy_policy}
          </LocaleLink>
        </nav>
        <div className="flex items-center gap-2">
          <a
            href={xShareUrl(t.footer.tag)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex size-6 items-center justify-center rounded-sm"
          >
            <img src="/images/x-logo.svg" alt={t.footer.x_logo_alt} width={15} height={15} />
          </a>
          <span>{t.footer.title}</span>
        </div>
      </div>
    </footer>
  );
}
