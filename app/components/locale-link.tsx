// 言語を保つリンク（specs/001-foundation/research.md R-05、contracts/locale.md、D-008）。
// サイト内のリンクは、いつも ?locale=<表示中の言語> を付ける（日本語でも付ける。現行の default_url_options と同じ）。
import { useEffect, useState, type MouseEvent } from "react";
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
 * Maps を読み込んだページでは、JP / EN をサイト内の移動でなく、文書の読み込み直しにする（specs/004-izakaya の research.md R-07）。
 * Maps JavaScript API は、読み込んだ後に言語を変えられない。写真の部品と地図の文言を新しい言語にそろえるため。
 * 押したとき（onClick）に `window.google?.maps` を見る。描画の時点では見ない（Google の読み込みは描画の後に終わり、
 * ヘッダーは一覧の中の移動で描き直されないため）。Maps を読み込んでいなければ、今までどおりサイト内の移動。
 * 別のタブで開く操作（修飾キー・中ボタン）は、ブラウザに任せる。
 */
function reloadDocumentIfMapsLoaded(event: MouseEvent<HTMLAnchorElement>, href: string): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!window.google?.maps) return;
  event.preventDefault();
  window.location.assign(href);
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
  const jaHref = withLocale(current, "ja");
  const enHref = withLocale(current, "en");
  return (
    <span className={className}>
      <Link to={jaHref} hrefLang="ja" className={linkClassName} onClick={(event) => reloadDocumentIfMapsLoaded(event, jaHref)}>
        {t.header.locale_ja}
      </Link>
      <Link to={enHref} hrefLang="en" className={linkClassName} onClick={(event) => reloadDocumentIfMapsLoaded(event, enHref)}>
        {t.header.locale_en}
      </Link>
    </span>
  );
}
