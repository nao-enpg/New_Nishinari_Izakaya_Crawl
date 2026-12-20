// 言語を保つリンク（specs/001-foundation/research.md R-05、contracts/locale.md、D-008）。
// サイト内のリンクは、いつも ?locale=<表示中の言語> を付ける（日本語でも付ける。現行の default_url_options と同じ）。
import { useContext, useEffect, useState, type MouseEvent, type Ref } from "react";
import { Link, UNSAFE_DataRouterDataContext, useLocation, type LinkProps } from "react-router";

import { useLocale, useT, withLocale } from "~/i18n";
import { searchToWriteSeed } from "~/lib/izakaya-search";

type LocaleLinkProps = Omit<LinkProps, "to"> & {
  /** サイト内のパス（クエリと # を含めてよい）。?locale= はこの部品が付ける */
  to: string;
  /** <a> への ref（F18 のカード全体の押しが、このリンクの click() を呼ぶため。specs/018-card-link の research.md R-05） */
  ref?: Ref<HTMLAnchorElement>;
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
 * 居酒屋一覧の経路（routes/izakayas）の loader の種（F13）。一覧でない画面と、データの経路の外（テストの MemoryRouter）では null。
 * useRouteLoaderData はデータの経路の外で例外を投げるので、経路のデータの文脈を直に読む（無ければ null。例外を投げない）
 */
function useListSeed(): number | null {
  const data = useContext(UNSAFE_DataRouterDataContext);
  const seed = (data?.loaderData["routes/izakayas"] as { seed?: unknown } | undefined)?.seed;
  return typeof seed === "number" ? seed : null;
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
  // 居酒屋一覧では、URL に種がまだ無くても（JavaScript が無いとき・書き込みの前）、loader の種を付ける（F13 の research.md R-04）
  const listSeed = useListSeed();
  const seededSearch = listSeed === null ? search : (searchToWriteSeed(search, listSeed) ?? search);
  const current = pathname + seededSearch + (hydrated ? hash : "");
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
