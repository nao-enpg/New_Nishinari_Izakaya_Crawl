// 居酒屋の詳細（`/izakayas/:id`。specs/004-izakaya の spec.md の US2、contracts/http.md の R06・R07、contracts/screens.md の「共通」「詳細」、
// research.md R-08・R-11・S-04・S-09、data-model.md の 4 `IzakayaDetailData`、tasks.md T038）。
// - loader: `:id` を `parseId` で読み（`^[1-9][0-9]{0,8}$` だけ。`favorites`・`01`・`1-x` などは null）→ null なら 404 を投げる → `getIzakayaDetail` → 無ければ 404 を投げる。
//   載せていない店（非表示・place_id なし）も無い番号も、同じ 404（FR-009。root の ErrorBoundary が、表示中の言語のエラーページを出す）。
//   紹介文が空白だけなら null として返す。ボタンの URL は izakayaLinks。maps は { browserKey } だけ（Map ID は詳細に要らないので返さない）。
//   秘密・ユーザーの番号・座標は返さない。ログイン中かどうかも見ない（詳細にお気に入りと旅程表への追加は無い）
// - 画面: 見出し（h1）は自前の店名。写真の場所は PlacePhoto（href を渡さない。同じ画面なので、代替の画像をリンクにしない）。
//   写真の場所の部品は詳しい版（variant="detail"。F6 の S-02）で、写真・曜日ごとの営業時間・帰属を部品が出す。タグ。3つのボタン（リンク。新しいタブ）。
//   紹介文（あれば。文字のまま。white-space: pre-line で改行を保つ。dangerouslySetInnerHTML を使わない）
// - 英語の画面では、店名・タグ・紹介文の要素に lang="ja"（日本語の画面では付けない）
// - F9（specs/009-design-refresh の contracts/screens.md の 5、docs/design.md の 3〜5・7、FR-012・FR-013、tasks.md T024）: 順は、店名（h1。見出しの書体）とタグ →
//   写真の部品（詳しい版。--card の地の枠の中で、部品の枠の幅は 250〜400px） → 3つのリンク（1行ずつ。アイコンと外へ出る印。リンクの中身と読み上げの名前は今の文言のまま。
//   飾りのアイコンはリンクの外に重ねて置き、読み上げない） → 紹介文。中身・文言・URL は今のまま。タグの ul は本文の中の唯一の一覧（3つのリンクは一覧にしない）
// - #64（#53 の1件目。2026-12-20 Nao 承認、spec なし）: 自前の「Googleマップで見る」を外す（写真の部品が「マップで開く」の導線を出すため。行はコメントで残す。
//   loader の links.googleMap と辞書の google_map は残す）。紹介文を、写真の部品と「行き方を調べる」の間へ移す。
//   順は、店名（h1）とタグ → 写真の部品 → 紹介文（あれば） → 行き方を調べる → YouTube。docs/deviations.md の C-033
import { env } from "cloudflare:workers";

import type { Route } from "./+types/izakaya";
// MapPin は「Googleマップで見る」の行（#64 でコメントにした）で使っていた。戻すときに import も戻す
import { ExternalLink, Navigation, SquarePlay, type LucideIcon } from "lucide-react";

import { PlacePhoto } from "~/components/place-photo";
import { useLocale, useT } from "~/i18n";
import { getMapsConfig } from "~/lib/env.server";
import { izakayaLinks } from "~/lib/izakaya-links";
import { getIzakayaDetail } from "~/lib/izakaya-list.server";
import { parseId } from "~/lib/izakaya-search";

export async function loader({ params }: Route.LoaderArgs) {
  const id = parseId(params.id);
  if (id === null) throw new Response(null, { status: 404 });
  const shop = await getIzakayaDetail(env.DB, id);
  if (shop === null) throw new Response(null, { status: 404 });

  const maps = getMapsConfig();
  return {
    // 前後の空白を除いて空なら、紹介文は無いものとして返す（FR-011）。文字のあるときは、そのまま（改行も保つ）
    shop: { ...shop, description: shop.description !== null && shop.description.trim() !== "" ? shop.description : null },
    links: izakayaLinks({ name: shop.name, placeId: shop.placeId }),
    maps: maps === null ? null : { browserKey: maps.browserKey },
  };
}

export default function IzakayaDetail({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const locale = useLocale();
  const { shop, links, maps } = loaderData;
  // 店名・タグ名・紹介文は、英語の画面でも日本語のまま。その要素に lang="ja"
  const lang = locale === "en" ? "ja" : undefined;

  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-6">
      <div className="space-y-3">
        <h1 lang={lang} className="text-[1.75rem] leading-tight break-words">
          {shop.name}
        </h1>
        {shop.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {shop.tags.map((tag) => (
              <li key={tag.id} lang={lang} className="rounded-full bg-secondary px-3 py-1 text-sm text-secondary-foreground">
                {tag.name}
              </li>
            ))}
          </ul>
        )}
      </div>
      {/* --card の地の枠。部品の枠（PlacePhoto の中の div）の幅は、入れ物で 250〜400px にする（詳しい版の推奨の幅）。上に何も重ねない */}
      <div className="rounded-[20px] border bg-card p-3">
        <div className="mx-auto w-full max-w-[400px] min-w-[250px]">
          {/* href を渡さない（同じ画面なので、部品が表示できないときの代替の画像もリンクにしない） */}
          <PlacePhoto key={shop.placeId} placeId={shop.placeId} maps={maps} variant="detail" />
        </div>
      </div>
      {shop.description !== null && (
        <p data-testid="shop-description" lang={lang} className="break-words whitespace-pre-line">
          {shop.description}
        </p>
      )}
      <div className="flex flex-col gap-2">
        {/* #64: 写真の部品が「マップで開く」の導線を出すので、自前の「Googleマップで見る」は出さない（戻すときは MapPin の import も戻す）
        <ExternalRow href={links.googleMap} icon={MapPin}>
          {t.izakayas.show.google_map}
        </ExternalRow>
        */}
        <ExternalRow href={links.directions} icon={Navigation}>
          {t.izakayas.show.direction_search}
        </ExternalRow>
        <ExternalRow href={links.youtube} icon={SquarePlay}>
          {t.izakayas.show.youtube_search}
        </ExternalRow>
      </div>
    </main>
  );
}

/** アイコンの線の太さ（docs/design.md の 5） */
const ICON_STROKE_WIDTH = 1.75;

/**
 * 新しいタブで開くリンクの行（opener を渡さない）。左にアイコン、右に外へ出る印。どちらも飾りで読み上げない（名前は文字だけ）。
 * リンクの中身は文字だけにし（読み上げの名前と、サーバーの描画の形は今のまま）、アイコンはリンクの上に重ねて置く（押してもリンクに届く）。
 * 行は --card の地と --border の線、角 12px、押せる高さ 48px（44px 以上）。フォーカスの輪は base の層の2色の輪で、行の全体を囲む
 */
function ExternalRow({ href, icon: Icon, children }: { href: string; icon: LucideIcon; children: string }) {
  return (
    <div className="relative">
      <Icon
        aria-hidden="true"
        strokeWidth={ICON_STROKE_WIDTH}
        className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-primary"
      />
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-12 items-center rounded-lg border bg-card py-2 pr-11 pl-12 break-words text-card-foreground hover:bg-accent"
      >
        {children}
      </a>
      <ExternalLink
        aria-hidden="true"
        strokeWidth={ICON_STROKE_WIDTH}
        className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  );
}
