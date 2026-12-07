// 言語を保つリンク（specs/001-foundation/research.md R-05、contracts/locale.md、D-008）。
// サイト内のリンクは、いつも ?locale=<表示中の言語> を付ける（日本語でも付ける。現行の default_url_options と同じ）。
import { useEffect, useState } from "react";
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

/** ブラウザで動き出したか（最初の描画はサーバーと同じにし、その後で true にする） */
export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return hydrated;
}

/**
 * JP / EN の切り替え。今の URL の ?locale= だけを置き換え、ほかのクエリと # を残す。
 * # はサーバーに届かないので、サーバーで描いたリンクには付かない。ブラウザで動き出した後に付ける
 * （最初の描画から付けると、サーバーの描画と食い違い、React は属性を直さない）。JavaScript が無いときは # が消える
 */
export function LocaleSwitcher({ className, linkClassName }: { className?: string; linkClassName?: string }) {
  const { pathname, search, hash } = useLocation();
  const t = useT();
  const hydrated = useHydrated();
  const current = pathname + search + (hydrated ? hash : "");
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
