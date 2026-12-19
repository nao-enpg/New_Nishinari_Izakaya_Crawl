// 各画面の <head> の題名・説明・OGP・X のカード・canonical（specs/001-foundation/contracts/head.md、FR-019〜FR-025、D-021・D-022）。
// - 題名はどの画面もサイト名だけ（現行どおり）。説明は表示言語の meta.description
// - canonical と og:url は、開いた URL（オリジン＋パス＋クエリ。?locale= を含む。現行の request.original_url と同じ）
//   ただし、一覧の出す件数 shown だけは除く（ほかのクエリは元の文字と順のまま。残りが無ければ ? なし。どの画面にも当てる。
//   specs/008-izakaya-list-more の contracts/head.md、research.md R-07、FR-012）。F13 から、並びの種 random も除く
//   （specs/013-izakaya-list-random の FR-008、research.md R-05）
// - og:image は絶対 URL。og:locale は ja_JP で固定（現行どおり）
// - オリジンは要求の URL から取る（root の loader の RootLoaderData.origin。staging と本番で違う）
import type { MetaDescriptor } from "react-router";

import { getLocaleFromSearch, messages } from "~/i18n";
import { withoutListParams } from "~/lib/izakaya-search";

export function buildMeta({
  origin,
  pathname,
  search,
}: {
  /** 分からないとき（root の loader のデータが無いとき）は、絶対 URL の項目を出さない */
  origin: string | undefined;
  pathname: string;
  search: string;
}): MetaDescriptor[] {
  const locale = getLocaleFromSearch(search);
  const title = messages[locale].layouts.application.title;
  const description = messages[locale].meta.description;
  const descriptors: MetaDescriptor[] = [
    { title },
    { name: "description", content: description },
    { property: "og:site_name", content: title },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:locale", content: "ja_JP" },
    { name: "twitter:card", content: "summary_large_image" },
  ];
  if (origin) {
    const url = `${origin}${pathname}${withoutListParams(search)}`;
    const image = `${origin}/images/ogp.png`;
    descriptors.push(
      { tagName: "link", rel: "canonical", href: url },
      { property: "og:url", content: url },
      { property: "og:image", content: image },
      { name: "twitter:image", content: image },
    );
  }
  return descriptors;
}
