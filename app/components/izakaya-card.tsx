// 店のカード（specs/004-izakaya の contracts/screens.md の「共通」、tasks.md T030）。一覧とマイページ（US4）で同じカードを使う。
// - `<article aria-labelledby>`。見出し（h2）の中に、自前の店名の詳細へのリンク（言語を保つ）
// - 写真の場所（PlacePhoto）。部品は詳細へのリンクにせず、上に何も重ねない（S-04・FR-027）。部品が表示できないときの代替の画像だけが、詳細へのリンクになる
// - タグは表示順の ul。英語の画面では、店名とタグ名の要素に lang="ja"（日本語の画面では付けない）
// - 差し込み口（action。ハート〈F4 US3〉と旅程表の「追加」〈F5 US2〉）。ReactNode のほか、見出しの id を受けて作る関数も渡せる（「追加」の読み上げの名前が、見出しを指すため）。
//   一覧に固有の値（loader の形・条件）には依存しない
// 一覧の中の移動で写真の要素を作り直さないよう、呼ぶ側でカードの key を店の番号にする。
// - 任意の anchorId（F8。specs/008-izakaya-list-more の data-model.md の 4）: 一覧のカードだけが渡す。`<article id>` にし、「次の10件を表示」の # と
//   押した後のフォーカスの先に使う。貼り付くヘッダー（site-header.tsx の sticky）に隠れないよう scroll-margin-top を付ける。マイページのお気に入りのカードも、段階表示（C-045）のために同じ形で渡す
// - F9（specs/009-design-refresh の contracts/screens.md の 4、docs/design.md の 3〜5・7、FR-011・FR-013、tasks.md T024）: 上から店名（見出しの書体。h2 は base の層）、
//   写真の部品、タグ、差し込み口（ハートと追加）。カードは --card の地・--border の線・角 20px・中の余白 16px で、枠の光と影は付けない。
//   写真の部品の枠は幅 180〜300px（Compact の推奨の幅）で、カードがそれより広いときは真ん中に置く（入れ物の div で決める。部品の上には何も重ねない）
// - F18（specs/018-card-link の FR-001・FR-001a・FR-005、research.md R-04・R-05・R-07。差分台帳 C-039）: カードのボタンでない所を押すと、見出しの店名のリンクを押したのと同じ移動
//   （useCardLink。写真の部品の中・ハートでは移らない）。指したときは指の形のカーソルと枠の線のシアン。タグの下の行に、どの人にも「詳細」（読み上げの名前は「詳細 + 店名」）を置き、
//   差し込み口（ハート）はその後ろに並べる（F15 の前に「追加」があった所。2026-12-20 Nao）
// - Issue #92（差分台帳 C-039。2026-12-21 Nao）: 写真の場所は CardPhoto。部品の上の透明の覆いを押しても店の詳細へ移る（上の F4〜F18 の「部品の上に何も重ねない」を改めた。
//   覆いは色を付けず帰属は見えたまま。部品の中の撮影者と「Google マップ」はカードの上では押せない）
// - F22（specs/022-header-buttons の FR-006、research.md R-04。差分台帳 C-042）: 「詳細」のボタンを外した（カードを押せば詳細へ移る。移動の元は見出しの店名のリンクのまま）。
//   タグと差し込み口（ハート。塗りの丸いボタン）を同じ行に並べ、ハートは右端（狭いときは折り返す）
// - 改善1・2（差分台帳 A-009。2026-12-24 Nao）: 近い10件のときだけ、任意の rank（近い順の番号。地図のピンの番号と同じ。読み上げない）を店名の前に丸い札で、
//   任意の distance（「約250m・徒歩4分」）を店名の下に出す。どちらも渡さなければ今のまま
// - F24（specs/024-izakaya-checkins の contracts/screens.md の 4、research.md R-11）: 任意の visitCount（本人の来店回数）が 1 以上のときだけ、タグの行の終わりに
//   アイコン（読み上げない）と「来店 n回」（シアンの小さな文字。タグの札の形にしない）。タグが無い店でも出す。渡すのは一覧とマイページのお気に入りだけ
import { MapPinCheck } from "lucide-react";
import { useId, type ReactNode } from "react";

import { useCardLink } from "~/components/card-link";
import { CardPhoto } from "~/components/card-photo";
import { LocaleLink } from "~/components/locale-link";
import { PlacePhoto } from "~/components/place-photo";
import { useLocale, useT } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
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
  /** `<article>` の id（一覧とマイページのお気に入りのカード。`izakaya-<番号>`）。付けたときは scroll-margin-top も付ける */
  anchorId?: string;
  /** 近い順の番号（近い10件のときだけ。1〜10。地図のピンの番号と同じ） */
  rank?: number;
  /** 店までの歩く距離の文字（近い10件のときだけ） */
  distance?: string | null;
  /** 本人の来店回数（F24）。1 以上のときだけ「来店 n回」を描く。渡さない・0 なら描かない（旅程表・おぢのシートは渡さない） */
  visitCount?: number;
};

export function IzakayaCard({ id, name, placeId, tags, maps, action, anchorId, rank, distance = null, visitCount = 0 }: IzakayaCardProps) {
  const headingId = useId();
  const locale = useLocale();
  const t = useT();
  const visited = visitCount > 0;
  const { linkRef, cardProps } = useCardLink();
  // 店名とタグ名は、英語の画面でも日本語のまま。その要素に lang="ja"
  const lang = locale === "en" ? "ja" : undefined;
  const detailPath = `/izakayas/${id}`;
  return (
    <article
      id={anchorId}
      aria-labelledby={headingId}
      {...cardProps}
      // ヘッダーの高さ（最小 3.5rem と余白）より大きい余白を、# とフォーカスで動いたときの上に取る
      className={cn(
        "flex cursor-pointer flex-col gap-3 rounded-[20px] border bg-card p-4 text-card-foreground hover:border-primary",
        anchorId !== undefined && "scroll-mt-24",
      )}
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-start gap-2">
          {rank !== undefined && (
            // 番号は目で地図のピンと合わせるためのもの。並びはカードの順で伝わるので読み上げない。見出しの文字に混ぜない
            <span
              aria-hidden="true"
              data-testid="izakaya-rank"
              className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
            >
              {rank}
            </span>
          )}
          <h2 id={headingId} className="min-w-0 text-lg leading-snug break-words">
            <LocaleLink ref={linkRef} to={detailPath} lang={lang} className="rounded-sm underline-offset-4 hover:underline">
              {name}
            </LocaleLink>
          </h2>
        </div>
        {distance !== null && (
          <p data-testid="izakaya-distance" className="text-sm text-primary">
            {distance}
          </p>
        )}
      </div>
      <CardPhoto>
        <PlacePhoto placeId={placeId} href={detailPath} maps={maps} />
      </CardPhoto>
      {(tags.length > 0 || action !== undefined || visited) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {(tags.length > 0 || visited) && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              {tags.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <li key={tag.id} lang={lang} className="rounded-full bg-secondary px-2.5 py-0.5 text-sm text-secondary-foreground">
                      {tag.name}
                    </li>
                  ))}
                </ul>
              )}
              {visited && (
                <p data-testid="izakaya-visits" className="flex items-center gap-1 text-sm text-primary">
                  <MapPinCheck aria-hidden="true" className="size-3.5" />
                  {fillMessage(t.izakaya_checkins.visits_card, { n: visitCount })}
                </p>
              )}
            </div>
          )}
          {action !== undefined && <div className="ml-auto flex items-center gap-2">{typeof action === "function" ? action(headingId) : action}</div>}
        </div>
      )}
    </article>
  );
}
