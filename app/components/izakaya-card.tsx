// 店のカード（specs/004-izakaya の contracts/screens.md の「共通」、tasks.md T030）。一覧とマイページ（US4）で同じカードを使う。
// - `<article aria-labelledby>`。見出し（h2）の中に、自前の店名の詳細へのリンク（言語を保つ）
// - 写真の場所（PlacePhoto）。部品は詳細へのリンクにせず、上に何も重ねない（S-04・FR-027）。部品が表示できないときの代替の画像だけが、詳細へのリンクになる
// - タグは表示順の ul。英語の画面では、店名とタグ名の要素に lang="ja"（日本語の画面では付けない）
// - 差し込み口（action。ハート〈F4 US3〉と旅程表の「追加」〈F5 US2〉）。ReactNode のほか、見出しの id を受けて作る関数も渡せる（「追加」の読み上げの名前が、見出しを指すため）。
//   一覧に固有の値（loader の形・条件）には依存しない
// 一覧の中の移動で写真の要素を作り直さないよう、呼ぶ側でカードの key を店の番号にする。
// - 任意の anchorId（F8。specs/008-izakaya-list-more の data-model.md の 4）: 一覧のカードだけが渡す。`<article id>` にし、「次の10件を表示」の # と
//   押した後のフォーカスの先に使う。貼り付くヘッダー（site-header.tsx の sticky）に隠れないよう scroll-margin-top を付ける。マイページのカードは渡さない
import { useId, type ReactNode } from "react";

import { LocaleLink } from "~/components/locale-link";
import { PlacePhoto } from "~/components/place-photo";
import { useLocale } from "~/i18n";
import { cn } from "~/lib/utils";

export type IzakayaCardProps = {
  id: number;
  /** 自前の店名 */
  name: string;
  /** 写真の部品に渡す place_id */
  placeId: string;
  /** 表示順のタグ（名前を引いた後） */
  tags: { id: number; name: string }[];
  /** Maps の設定。null なら代替の画像 */
  maps: { browserKey: string } | null;
  /** 差し込み口（ハート・旅程表のプルダウン）。無ければ何も出さない。関数なら、カードの見出しの id を渡して呼ぶ */
  action?: ReactNode | ((headingId: string) => ReactNode);
  /** `<article>` の id（一覧のカードだけ。`izakaya-<番号>`）。付けたときは scroll-margin-top も付ける */
  anchorId?: string;
};

export function IzakayaCard({ id, name, placeId, tags, maps, action, anchorId }: IzakayaCardProps) {
  const headingId = useId();
  const locale = useLocale();
  // 店名とタグ名は、英語の画面でも日本語のまま。その要素に lang="ja"
  const lang = locale === "en" ? "ja" : undefined;
  const detailPath = `/izakayas/${id}`;
  return (
    <article
      id={anchorId}
      aria-labelledby={headingId}
      // ヘッダーの高さ（最小 3.5rem と余白）より大きい余白を、# とフォーカスで動いたときの上に取る
      className={cn("flex flex-col gap-3 rounded-xl border bg-card p-3 text-card-foreground shadow-sm", anchorId !== undefined && "scroll-mt-24")}
    >
      <h2 id={headingId} className="text-lg leading-snug font-bold break-words">
        <LocaleLink
          to={detailPath}
          lang={lang}
          className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {name}
        </LocaleLink>
      </h2>
      <PlacePhoto placeId={placeId} href={detailPath} maps={maps} />
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <li key={tag.id} lang={lang} className="rounded-full bg-secondary px-2.5 py-0.5 text-sm text-secondary-foreground">
              {tag.name}
            </li>
          ))}
        </ul>
      )}
      {typeof action === "function" ? action(headingId) : action}
    </article>
  );
}
