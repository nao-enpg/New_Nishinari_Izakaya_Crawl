// 居酒屋の一覧（`/izakayas`。specs/004-izakaya の spec.md の US1、contracts/http.md の R05・「一覧の画面の中の移動」、contracts/screens.md の「一覧」、
// research.md R-01〜R-03・R-06・S-08、tasks.md T029〜T031）。
// - loader: 検索のパラメータ（q[name_cont]・q[tags_id_all][]・locale だけ。ほかは読まない）→ 一覧の問い合わせ → Maps の設定。ログイン中かは root の middleware の userContext
//   （要求の値から読まない）。ブラウザに渡る値は小さくする（タグの名前は1回だけ。秘密・ユーザーの番号・Google アカウントの ID・セッション ID は渡さない）
// - shouldRevalidate: URL（パスとクエリ）が同じで送信が無いときは呼び直さない（近い10件〈US6〉の「戻る」「進む」で一覧の loader を呼ばない）。
//   お気に入りの送信（formAction が /favorites で始まる）の後も呼び直さない（US3）
// - 店名検索とタグの欄は <details>（React で open を指定しない。ブラウザに任せるので、JavaScript が無くても開閉でき、一覧の中の移動で開いたまま）。
//   summary の中に開閉の2つの文言を置き、CSS（group-open:）で片方だけを見せる。店名検索のフォームは key を今の語にして、入力欄を作り直す（「検索解除」で空になる）
// - ハート（ログイン中だけ。FavoriteButton）はカードの差し込み口に入れる（US3）
// - 地図（US5）: 「Googleマップを表示」のボタンと地図の欄（IzakayaMap）。開閉は一覧の部品の状態で持ち、一覧の中の移動（条件の変更）で保つ。
//   ボタンは画面が動き出すまで disabled（useHydrated）。ピンにする店は loader の shops の座標から作る（結果が変わったときだけ作り直す）。近い10件のボタンは US6 で足す
import { env } from "cloudflare:workers";
import { Check, ChevronDown } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Form, Link, type ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/izakayas";
import { FavoriteButton } from "~/components/favorite-button";
import { IzakayaCard } from "~/components/izakaya-card";
import { IzakayaMap } from "~/components/izakaya-map";
import { useHydrated } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useLocale, useT } from "~/i18n";
import { userContext } from "~/lib/auth/user-context";
import { getMapsConfig } from "~/lib/env.server";
import { listIzakayas } from "~/lib/izakaya-list.server";
import { izakayasHref, parseIzakayaSearch, toggleTag } from "~/lib/izakaya-search";
import { toMapMarkers } from "~/lib/nearby";
import { cn } from "~/lib/utils";

export async function loader({ request, context }: Route.LoaderArgs) {
  const search = parseIzakayaSearch(new URL(request.url).searchParams);
  const user = context.get(userContext);
  const list = await listIzakayas(env.DB, search, user?.id ?? null, new Date());
  return { ...list, isLoggedIn: user !== null, maps: getMapsConfig() };
}

/**
 * お気に入りの送信（formAction が /favorites で始まる。登録・解除）の後は、loader を呼び直さない（ハートの表示は応答で決まる。research.md R-09）。
 * URL（パスとクエリ）が同じで、送信（formMethod）が無いときも、呼び直さない。ほかは React Router の既定のまま
 */
export function shouldRevalidate({ currentUrl, nextUrl, formMethod, formAction, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs): boolean {
  if (formAction?.startsWith("/favorites")) return false;
  if (formMethod === undefined && currentUrl.pathname === nextUrl.pathname && currentUrl.search === nextUrl.search) return false;
  return defaultShouldRevalidate;
}

export default function Izakayas({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const locale = useLocale();
  const { shops, tags, query, maps, isLoggedIn } = loaderData;
  const tagsById = new Map(tags.map((tag) => [tag.id, tag]));
  const orderedTagIds = tags.map((tag) => tag.id);
  const hydrated = useHydrated();
  const [mapOpen, setMapOpen] = useState(false);
  // 結果（loader の値）が変わったときだけ作り直す。地図のピンの立て直しの合図になる
  const markers = useMemo(() => toMapMarkers(shops), [shops]);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6">
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Disclosure testId="name-search" label={t.izakayas.index.search_by_name} hideLabel={t.izakayas.index.hide_search_by_name}>
          {/* key を今の語にして、語が変わったら作り直す（「検索解除」で入力欄が空になる） */}
          <Form method="get" action="/izakayas" key={query.name} className="flex flex-wrap items-center gap-2">
            <Input
              name="q[name_cont]"
              defaultValue={query.name}
              aria-label={t.izakayas.index.search_by_name}
              autoComplete="off"
              className="h-9 max-w-xs min-w-40 flex-1"
            />
            {query.tagIds.map((id) => (
              <input key={id} type="hidden" name="q[tags_id_all][]" value={id} />
            ))}
            <input type="hidden" name="locale" value={locale} />
            <Button type="submit" size="lg">
              {t.izakayas.index.search}
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link to={izakayasHref({ name: "", tagIds: query.tagIds }, locale)}>{t.izakayas.index.clear_search}</Link>
            </Button>
          </Form>
        </Disclosure>
        <Disclosure testId="tag-search" label={t.izakayas.index.search_by_tags} hideLabel={t.izakayas.index.hide_search_by_tags}>
          <ul className="flex flex-wrap gap-2">
            {tags.map((tag) => {
              const selected = query.tagIds.includes(tag.id);
              const next = toggleTag(query.tagIds, tag.id, orderedTagIds);
              return (
                <li key={tag.id}>
                  <Link
                    to={izakayasHref({ name: query.name, tagIds: next }, locale)}
                    aria-current={selected ? "true" : undefined}
                    lang={locale === "en" ? "ja" : undefined}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50",
                      selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground hover:bg-muted",
                    )}
                  >
                    {/* 色だけでなく、塗りと印のアイコンで選んでいることを示す */}
                    {selected && <Check aria-hidden="true" className="size-4" />}
                    {tag.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </Disclosure>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="lg" disabled={!hydrated} onClick={() => setMapOpen((open) => !open)}>
          {mapOpen ? t.izakayas.index.hide_map : t.izakayas.index.show_map}
        </Button>
      </div>

      {query.tagIds.length > 0 && (
        <div>
          <Button asChild variant="outline" size="lg">
            <Link to={izakayasHref({ name: query.name, tagIds: [] }, locale)}>{t.izakayas.index.clear_narrow_down}</Link>
          </Button>
        </div>
      )}

      <IzakayaMap open={mapOpen} maps={maps} markers={markers} />

      {shops.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* key は店の番号（一覧の中の移動で、残った店の写真の要素を作り直さない） */}
          {shops.map((shop) => (
            <IzakayaCard
              key={shop.id}
              id={shop.id}
              name={shop.name}
              placeId={shop.placeId}
              tags={shop.tagIds.flatMap((id) => tagsById.get(id) ?? [])}
              maps={maps}
              action={isLoggedIn ? <FavoriteButton izakayaId={shop.id} favoriteId={shop.favoriteId} /> : undefined}
            />
          ))}
        </div>
      )}
    </main>
  );
}

/**
 * 開閉の欄（<details>）。open は指定しない（ブラウザに任せる）。summary の中に開いたときと閉じたときの2つの文言を置き、CSS で片方だけを見せる
 * （見えているほうだけが読み上げられる）。
 */
function Disclosure({ testId, label, hideLabel, children }: { testId: string; label: string; hideLabel: string; children: ReactNode }) {
  return (
    <details data-testid={testId} className="group rounded-lg border bg-card text-card-foreground">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium outline-none select-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
        <span className="group-open:hidden">{label}</span>
        <span className="hidden group-open:inline">{hideLabel}</span>
      </summary>
      <div className="border-t p-3">{children}</div>
    </details>
  );
}
