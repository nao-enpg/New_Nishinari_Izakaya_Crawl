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
import { env } from "cloudflare:workers";

import type { Route } from "./+types/izakaya";
import { PlacePhoto } from "~/components/place-photo";
import { Button } from "~/components/ui/button";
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
    <main className="mx-auto w-full max-w-2xl space-y-4 px-4 py-6">
      <h1 lang={lang} className="text-2xl leading-snug font-bold break-words">
        {shop.name}
      </h1>
      {/* href を渡さない（同じ画面なので、部品が表示できないときの代替の画像もリンクにしない） */}
      <PlacePhoto key={shop.placeId} placeId={shop.placeId} maps={maps} variant="detail" />
      {shop.tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {shop.tags.map((tag) => (
            <li key={tag.id} lang={lang} className="rounded-full bg-secondary px-2.5 py-0.5 text-sm text-secondary-foreground">
              {tag.name}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <ExternalButton href={links.googleMap}>{t.izakayas.show.google_map}</ExternalButton>
        <ExternalButton href={links.directions}>{t.izakayas.show.direction_search}</ExternalButton>
        <ExternalButton href={links.youtube}>{t.izakayas.show.youtube_search}</ExternalButton>
      </div>
      {shop.description !== null && (
        <p data-testid="shop-description" lang={lang} className="break-words whitespace-pre-line">
          {shop.description}
        </p>
      )}
    </main>
  );
}

/** 新しいタブで開くボタン（リンク）。opener を渡さない */
function ExternalButton({ href, children }: { href: string; children: string }) {
  return (
    <Button asChild size="lg">
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    </Button>
  );
}
