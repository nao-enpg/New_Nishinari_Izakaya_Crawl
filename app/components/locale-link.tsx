// 言語を保つリンク（specs/001-foundation/research.md R-05、contracts/locale.md、D-008）。
// サイト内のリンクは、いつも ?locale=<表示中の言語> を付ける（日本語でも付ける。現行の default_url_options と同じ）。
import { Link, useLocation, type LinkProps } from "react-router";

import { useLocale, useT, withLocale } from "~/i18n";

type LocaleLinkProps = Omit<LinkProps, "to"> & {
  /** サイト内のパス（クエリと # を含めてよい）。?locale= はこの部品が付ける */
  to: string;
};

export function LocaleLink({ to, ...props }: LocaleLinkProps) {
  const locale = useLocale();
  return <Link to={withLocale(to, locale)} {...props} />;
}

/** JP / EN の切り替え。今の URL の ?locale= だけを置き換え、ほかのクエリを残す */
export function LocaleSwitcher({ className, linkClassName }: { className?: string; linkClassName?: string }) {
  const { pathname, search, hash } = useLocation();
  const t = useT();
  const current = pathname + search + hash;
  return (
    <span className={className}>
      <Link to={withLocale(current, "ja")} hrefLang="ja" className={linkClassName}>
        {t.header.locale_ja}
      </Link>
      <Link to={withLocale(current, "en")} hrefLang="en" className={linkClassName}>
        {t.header.locale_en}
      </Link>
    </span>
  );
}
