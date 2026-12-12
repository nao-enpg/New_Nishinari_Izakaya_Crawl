// 居酒屋の一覧（`/izakayas`。specs/004-izakaya の spec.md の US1、contracts/http.md の R05・「一覧の画面の中の移動」、contracts/screens.md の「一覧」、
// research.md R-01〜R-03・R-06・S-08、tasks.md T029〜T031）。
// - loader: 検索のパラメータ（q[name_cont]・q[tags_id_all][]・locale だけ。ほかは読まない）→ 一覧の問い合わせ → Maps の設定。ログイン中かは root の middleware の userContext
//   （要求の値から読まない）。ブラウザに渡る値は小さくする（タグの名前は1回だけ。秘密・ユーザーの番号・Google アカウントの ID・セッション ID は渡さない）
// - shouldRevalidate: URL（パスとクエリ）が同じで送信が無いときは呼び直さない（近い10件〈US6〉の「戻る」「進む」で一覧の loader を呼ばない）。
//   お気に入りの送信（formAction が /favorites で始まる）の後も呼び直さない（US3）
// - 店名検索とタグの欄は <details>（React で open を指定しない。ブラウザに任せるので、JavaScript が無くても開閉でき、一覧の中の移動で開いたまま）。
//   summary の中に開閉の2つの文言を置き、CSS（group-open:）で片方だけを見せる。店名検索のフォームは key を今の語にして、入力欄を作り直す（「検索解除」で空になる）
// - 旅程表の追加（F5 US2。差分台帳 C-024）: ログイン中で loader の plans が1つ以上あり、カードが1件以上あるときだけ、共有のフォーム（AddToPlanForm。プルダウン1つ）を
//   地図の後・カードの並びの直前に1つ置き、各カードのハートの後に「追加」（AddToPlanButton。form 属性で共有のフォームに結ぶ。見出しの id を IzakayaCard から受ける）を置く
// - ハート（ログイン中だけ。FavoriteButton）はカードの差し込み口に入れる（US3）。ハートの状態は「最後の action の応答」（data-model.md の 7）。
//   近い10件から「戻る」でカードが作り直されるとき、loader の古い値に戻らないよう、店の番号ごとの最後の応答を一覧の部品が持ち、カードの初期値にする
//   （loaderData の shops が替わったら捨てる）
// - 地図（US5）: 「Googleマップを表示」のボタンと地図の欄（IzakayaMap）。開閉は一覧の部品の状態で持ち、一覧の中の移動（条件の変更）で保つ。
//   ボタンは画面が動き出すまで disabled（useHydrated）。ピンにする店は、今出している店（下の近い10件のときは、その10件）の座標から作る（結果が変わったときだけ作り直す）
// - 近い10件（US6。research.md R-04・S-01・S-02）: 地図のボタンと同じ行のボタン。押すと getCurrentPosition で現在地を取り、座標は useRef にだけ置く
//   （サーバーに送らない。URL・history.state・ブラウザの保存・ログに入れない）。navigate で同じ URL に履歴を1つ足し、history.state には { nearby: true } の印だけを入れる
//   （defaultShouldRevalidate: false で、loader も .data の要求も出ない）。location.state の印と useRef の座標の両方があるときだけ、loader の shops から
//   selectNearest で近い順に10件を選んで出す（読み直し・条件の変更・「戻る」では、印か座標が無いのでふつうの一覧）。取っている間はボタンを aria-busy にして、二重に取らない。
//   失敗は useClientFlash の警告（geolocation_unsupported・geolocation_failed）。ページは移らない
import { env } from "cloudflare:workers";
import { Check, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Form, Link, useLocation, useNavigate, type ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/izakayas";
import { AddToPlanButton, AddToPlanForm } from "~/components/add-to-plan-form";
import { FavoriteButton } from "~/components/favorite-button";
import { IzakayaCard } from "~/components/izakaya-card";
import { IzakayaMap } from "~/components/izakaya-map";
import { useHydrated } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useLocale, useT } from "~/i18n";
import { useClientFlash } from "~/lib/auth/client-flash";
import { userContext } from "~/lib/auth/user-context";
import { getMapsConfig } from "~/lib/env.server";
import { listIzakayas } from "~/lib/izakaya-list.server";
import { izakayasHref, parseIzakayaSearch, toggleTag } from "~/lib/izakaya-search";
import { selectNearest, toMapMarkers, type LatLng } from "~/lib/nearby";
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

/** 近い順に出す件数 */
const NEARBY_COUNT = 10;
/** 現在地の取り方（contracts/google.md の「位置情報」。research.md R-04） */
const GEOLOCATION_OPTIONS = { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 } as const;

export default function Izakayas({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const locale = useLocale();
  const { shops, tags, query, maps, isLoggedIn, plans } = loaderData;
  const tagsById = new Map(tags.map((tag) => [tag.id, tag]));
  const orderedTagIds = tags.map((tag) => tag.id);
  const hydrated = useHydrated();
  const addToPlanFormId = useId();
  const [mapOpen, setMapOpen] = useState(false);
  // 店の番号ごとの、ハートの最後の応答（favoriteId）。shops が替わった（loader の呼び直し）ら空に戻す（新しい loader の値が正）
  const [favoriteResults, setFavoriteResults] = useState<{ source: typeof shops; byShop: Map<number, number | null> }>({ source: shops, byShop: new Map() });
  const resultsByShop = favoriteResults.source === shops ? favoriteResults.byShop : null;
  const recordFavoriteResult = useCallback(
    (izakayaId: number, favoriteId: number | null) => {
      setFavoriteResults((previous) => {
        const base = previous.source === shops ? previous.byShop : new Map<number, number | null>();
        return { source: shops, byShop: new Map(base).set(izakayaId, favoriteId) };
      });
    },
    [shops],
  );

  // 近い10件。現在地は useRef にだけ置く（state・URL・history.state・保存に入れない）。印（location.state）と座標の両方があるときだけ出す
  const location = useLocation();
  const navigate = useNavigate();
  const { show } = useClientFlash();
  const positionRef = useRef<LatLng | null>(null);
  const [locating, setLocating] = useState(false);
  const nearbyMarked = (location.state as { nearby?: unknown } | null)?.nearby === true;
  // 押すたびに location.key が変わるので、現在地が替わったときも選び直す
  const visibleShops = useMemo(() => {
    const position = positionRef.current;
    return nearbyMarked && position !== null ? selectNearest(shops, position, NEARBY_COUNT) : shops;
  }, [shops, nearbyMarked, location.key]);
  // 取れた後の移動の前に、画面を離れた・条件を変えたときは、移動しない
  const latest = useRef({ mounted: false, path: location.pathname + location.search });
  useEffect(() => {
    latest.current.mounted = true;
    return () => {
      latest.current.mounted = false;
    };
  }, []);
  useEffect(() => {
    latest.current.path = location.pathname + location.search;
  }, [location.pathname, location.search]);

  function showNearby() {
    if (locating) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      show({ type: "alert", key: "geolocation_unsupported" });
      return;
    }
    const startPath = location.pathname + location.search;
    const pathname = location.pathname;
    const search = location.search;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        if (!latest.current.mounted || latest.current.path !== startPath) return;
        positionRef.current = { lat: position.coords.latitude, lng: position.coords.longitude };
        void navigate({ pathname, search }, { state: { nearby: true }, defaultShouldRevalidate: false });
      },
      () => {
        setLocating(false);
        if (latest.current.mounted) show({ type: "alert", key: "geolocation_failed" });
      },
      GEOLOCATION_OPTIONS,
    );
  }

  // 旅程表に足せるのは、ログイン中で自分の旅程表があり、出しているカードが1件以上あるとき
  const showAddToPlan = isLoggedIn && plans.length > 0 && visibleShops.length > 0;

  // 結果（今出している店）が変わったときだけ作り直す。地図のピンの立て直しの合図になる
  const markers = useMemo(() => toMapMarkers(visibleShops), [visibleShops]);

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
        <Button type="button" variant="outline" size="lg" disabled={!hydrated} aria-busy={locating ? "true" : undefined} onClick={showNearby}>
          {t.izakayas.index.search_nearby}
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

      {/* 旅程表を選ぶ共有のフォーム（F5 US2）。各カードの「追加」が form 属性でこのフォームに結ぶ */}
      {showAddToPlan && <AddToPlanForm formId={addToPlanFormId} plans={plans} />}

      {visibleShops.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* key は店の番号（一覧の中の移動で、残った店の写真の要素を作り直さない） */}
          {visibleShops.map((shop) => (
            <IzakayaCard
              key={shop.id}
              id={shop.id}
              name={shop.name}
              placeId={shop.placeId}
              tags={shop.tagIds.flatMap((id) => tagsById.get(id) ?? [])}
              maps={maps}
              action={
                isLoggedIn
                  ? (headingId) => (
                      <>
                        <FavoriteButton
                          izakayaId={shop.id}
                          favoriteId={resultsByShop?.has(shop.id) ? resultsByShop.get(shop.id)! : shop.favoriteId}
                          onResult={(favoriteId) => recordFavoriteResult(shop.id, favoriteId)}
                        />
                        {/* 旅程表の「追加」（F5 US2）。共有のフォームがあるときだけ、ハートの後に置く */}
                        {showAddToPlan && <AddToPlanButton formId={addToPlanFormId} izakayaId={shop.id} headingId={headingId} />}
                      </>
                    )
                  : undefined
              }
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
