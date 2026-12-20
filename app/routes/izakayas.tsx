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
//   旅程表を選んでいないときの理由は、旅程表を選ぶ欄の下に出す（root の loader のフラッシュが izakaya_plans_plan_required なら、その id を AddToPlanForm に渡す。F7 の S-02 の A）
// - ハート（ログイン中だけ。FavoriteButton）はカードの差し込み口に入れる（US3）。ハートの状態は「最後の action の応答」（data-model.md の 7）。
//   近い10件から「戻る」でカードが作り直されるとき、loader の古い値に戻らないよう、店の番号ごとの最後の応答を一覧の部品が持ち、カードの初期値にする
//   （loaderData の shops が替わったら捨てる）
// - 地図（US5）: 「Googleマップを表示」のボタンと地図の欄（IzakayaMap）。開閉は一覧の部品の状態で持ち、一覧の中の移動（条件の変更）で保つ。
//   ボタンは画面が動き出すまで disabled（useHydrated）。ピンにする店は、条件に合う全店（下の近い10件のときは、その10件）の座標から作る
//   （結果が変わったときだけ作り直す。F8 の段階表示で出していないカードの店もピンにする）
// - 近い10件（US6。research.md R-04・S-01・S-02）: 地図のボタンと同じ行のボタン。押すと getCurrentPosition で現在地を取り、座標は useRef にだけ置く
//   （サーバーに送らない。URL・history.state・ブラウザの保存・ログに入れない）。navigate で同じ URL に履歴を1つ足し、history.state には { nearby: true } の印だけを入れる
//   （defaultShouldRevalidate: false で、loader も .data の要求も出ない）。location.state の印と useRef の座標の両方があるときだけ、loader の shops から
//   selectNearest で近い順に10件を選んで出す（読み直し・条件の変更・「戻る」では、印か座標が無いのでふつうの一覧）。取っている間はボタンを aria-busy にして、二重に取らない。
//   失敗は useActionNotice の警告（画面の下の帯）（geolocation_unsupported・geolocation_failed）。ページは移らない
// - 段階表示（F8。specs/008-izakaya-list-more の research.md S-01・R-02・R-03・R-05、contracts/screens.md、data-model.md の 3）:
//   近い10件でないとき、カードは条件に合う店（loader の shops。全店）の表示順の先頭から、URL の shown（parseShown。loader では読まない）までに切る。
//   カードの並びの直後に件数の文とボタン（IzakayaListMore。listMoreState に従う）。近い10件のときは出さない。
//   地図のピンは、近い10件でないとき、出す件数によらず全店から作る（useMemo の依存は shops だけ。押しても同じ配列を渡し、ピンを立て直さない）。
//   ボタンはふつうの <a>（href は今の URL の shown だけを置き換え、足す最初の店のカードの # を付けたもの。JavaScript が無いときはそのまま移る）。
//   JavaScript が動いていれば、修飾キー・中ボタンでない押下の既定の動きを止め、navigate（# なし、replace、preventScrollReset、defaultShouldRevalidate: false）で
//   shown だけを置き換えた URL に移る（root と一覧の loader を呼ばない。.data の要求が出ない。shouldRevalidate は変えない）。
//   素早く2回押したとき（描画の前の2回目）は、頼んだ件数（useRef）から10件を足す。足した最初の店の番号を useRef に置き、そのカードが出た後に見出しのリンクへ focus()
// - 並びの種（F13。specs/013-izakaya-list-random の research.md R-02〜R-04）: loader が種を決め（URL の random → E2E の決まった種 → 新しい種）、
//   店を混ぜて seed を返す。画面は、動き出した後に URL の種を loader の種にそろえる（replace、loader を呼ばない）。
//   「次の10件を表示」・検索・タグ・解除のリンクと店名検索のフォームには、loader の種を付ける（JavaScript が無いときも）
// - F9（specs/009-design-refresh の contracts/screens.md の 4、docs/design.md の 1・2・5、FR-011・FR-014、tasks.md T024）: 並び・振る舞い・F8 の段階表示は今のまま。
//   店名検索の欄は Input の見た目（--input-surface の地、角 12px）で、ボタンと同じ高さ。タグは丸い札。選んだタグは今のチェックの印を残し、
//   シアンの枠と弱い光（--glow-soft）を足す（色だけで見分けさせない。WCAG 1.4.1）。カードはスマホの幅（768px 未満）で1列、パソコンの幅で2〜3列。
//   フォーカスの輪は base の層の2色の輪（半透明の ring-ring/50 は使わない。research.md R-07）
import { env } from "cloudflare:workers";
import { Check, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Form, Link, useLocation, useNavigate, useRouteLoaderData, type ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/izakayas";
import type { loader as rootLoader } from "~/root";
import { AddToPlanButton, AddToPlanForm } from "~/components/add-to-plan-form";
import { ActionRoutePreload } from "~/components/action-route-preload";
import { FavoriteButton } from "~/components/favorite-button";
import { IzakayaCard } from "~/components/izakaya-card";
import { IzakayaListMore } from "~/components/izakaya-list-more";
import { IzakayaMap } from "~/components/izakaya-map";
import { useHydrated } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useLocale, useT } from "~/i18n";
import { useActionNotice } from "~/lib/auth/client-flash";
import { userContext } from "~/lib/auth/user-context";
import { getAppEnv, getMapsConfig } from "~/lib/env.server";
import { listIzakayas } from "~/lib/izakaya-list.server";
import { LIST_MORE_STEP as SHOW_MORE_STEP, listMoreState } from "~/lib/izakaya-list-more";
import {
  izakayasHref,
  izakayasMoreHref,
  parseIzakayaSearch,
  parseRandom,
  parseShown,
  searchToWriteSeed,
  toggleTag,
  withoutShown,
  withShown,
} from "~/lib/izakaya-search";
import { resolveListSeed } from "~/lib/list-seed.server";
import { selectNearest, toMapMarkers, type LatLng } from "~/lib/nearby";
import { isAddItemSubmission } from "~/lib/plans/rules";
import { cn } from "~/lib/utils";

export async function loader({ request, context }: Route.LoaderArgs) {
  const params = new URL(request.url).searchParams;
  const search = parseIzakayaSearch(params);
  const user = context.get(userContext);
  // 並びの種（F13）。URL の種 → E2E のビルドだけの決まった種 → 新しい種（research.md R-02・S-01）
  const seed = resolveListSeed(parseRandom(params), getAppEnv(), env.LIST_SEED_FOR_TEST);
  const list = await listIzakayas(env.DB, search, user?.id ?? null, new Date(), seed);
  return { ...list, seed, isLoggedIn: user !== null, maps: getMapsConfig() };
}

/**
 * お気に入りの送信（formAction が /favorites で始まる。登録・解除）の後は、loader を呼び直さない（ハートの表示は応答で決まる。research.md R-09）。
 * URL（パスとクエリ）が同じで、送信（formMethod）が無いときも、呼び直さない。ほかは React Router の既定のまま
 */
export function shouldRevalidate({ currentUrl, nextUrl, formMethod, formAction, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs): boolean {
  if (formAction?.startsWith("/favorites")) return false;
  // 店の追加（F14。specs/014-in-page-actions の research.md R-04）の後も呼び直さない
  if (isAddItemSubmission(formMethod, formAction)) return false;
  if (formMethod === undefined && currentUrl.pathname === nextUrl.pathname && currentUrl.search === nextUrl.search) return false;
  return defaultShouldRevalidate;
}

/** 近い順に出す件数 */
const NEARBY_COUNT = 10;
/** 一覧のカードの id（`<article id>`。「次の10件を表示」の # と、押した後のフォーカスの先） */
const cardAnchorId = (id: number): string => `izakaya-${id}`;
/** 現在地の取り方（contracts/google.md の「位置情報」。research.md R-04） */
const GEOLOCATION_OPTIONS = { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 } as const;

export default function Izakayas({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const locale = useLocale();
  const { shops, tags, query, maps, isLoggedIn, plans, seed } = loaderData;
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
  // 種を付けた今のクエリ（F13。research.md R-03・R-04）。リンクの種は、いつも loader の種（URL の値ではない。サーバーの描画とそろう）
  const seededSearch = searchToWriteSeed(location.search, seed) ?? location.search;
  // 条件の比べ方（近い10件・「次の10件」）: shown を除き、種は loader の種にそろえる。種の無い URL への書き込みは同じとみなし、
  // 下のナビで開き直して種が変わったときは、条件の変更とみなす（R-04）
  const conditionKey = location.pathname + withoutShown(seededSearch);
  // 動き出した後に、URL の種を loader の種にそろえる（R-03）。履歴を足さず、loader を呼ばず、スクロール・# ・location.state を保つ。
  // 依存に location.search を入れ、一覧にいるまま種の無い URL に移ったとき（部品は作り直されない）も書き込む
  useEffect(() => {
    const next = searchToWriteSeed(location.search, seed);
    if (next === null) return;
    void navigate(
      { pathname: location.pathname, search: next, hash: location.hash },
      { replace: true, preventScrollReset: true, state: location.state, defaultShouldRevalidate: false },
    );
    // location.pathname・hash・state は依存に入れない（書き込むときの値を使えばよい）
  }, [seed, location.search]);
  const { show, clear } = useActionNotice();
  const positionRef = useRef<LatLng | null>(null);
  const [locating, setLocating] = useState(false);
  const nearbyMarked = (location.state as { nearby?: unknown } | null)?.nearby === true;
  // 近い10件（出していないときは null）。押すたびに location.key が変わるので、現在地が替わったときも選び直す
  const nearbyShops = useMemo(() => {
    const position = positionRef.current;
    return nearbyMarked && position !== null ? selectNearest(shops, position, NEARBY_COUNT) : null;
  }, [shops, nearbyMarked, location.key]);
  // 段階表示（F8）。出す件数は URL の shown（loader では読まない）。近い10件のときは使わない
  const shown = parseShown(new URLSearchParams(location.search));
  const listMore = nearbyShops === null ? listMoreState(shops.length, shown) : null;
  const visibleCount = listMore?.visible ?? 0;
  // カードにする店。近い10件のときはその10件、ほかは表示順の先頭から出す件数まで（key は店の番号なので、足しても前のカードは作り直さない）
  const visibleShops = useMemo(() => nearbyShops ?? shops.slice(0, visibleCount), [nearbyShops, shops, visibleCount]);
  // 取れた後の移動の前に、画面を離れた・条件を変えたときは、移動しない。出す件数 shown だけの違い（取っている間の「次の10件を表示」）は、条件の変更とみなさない（F8。FR-010）
  const latest = useRef({ mounted: false, path: conditionKey, search: seededSearch });
  useEffect(() => {
    latest.current.mounted = true;
    return () => {
      latest.current.mounted = false;
    };
  }, []);
  useEffect(() => {
    latest.current.path = conditionKey;
    latest.current.search = seededSearch;
  }, [conditionKey, seededSearch]);

  function showNearby() {
    if (locating) return;
    // 帯を出す操作の始めに、前の知らせを消す（specs/007-error-notices の research.md R-01）
    clear();
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      show({ type: "alert", key: "geolocation_unsupported" });
      return;
    }
    const startPath = conditionKey;
    const pathname = location.pathname;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        if (!latest.current.mounted || latest.current.path !== startPath) return;
        positionRef.current = { lat: position.coords.latitude, lng: position.coords.longitude };
        // 取っている間に shown だけが変わっていれば、今の URL（変わった後の shown）に移る（「戻る」でその件数に戻る）
        void navigate({ pathname, search: latest.current.search }, { state: { nearby: true }, defaultShouldRevalidate: false });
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
  // 店の追加で旅程表を選んでいなかった（JavaScript が無いときのサーバーの 303 の後）: 理由は旅程表を選ぶ欄の下に出す（F7 の S-02 の A。ヘッダーの下には出さない）
  const rootFlash = useRouteLoaderData<typeof rootLoader>("root")?.flash ?? null;
  const planRequiredFlashId = rootFlash?.key === "izakaya_plans_plan_required" ? rootFlash.id : null;

  // 地図のピン。配列が替わるとピンを立て直すので、結果が変わったときだけ作り直す。
  // 近い10件でないときは、出す件数によらず全店（shops だけに頼る。押しても同じ配列）。近い10件のときは、その10件
  const allMarkers = useMemo(() => toMapMarkers(shops), [shops]);
  const nearbyMarkers = useMemo(() => (nearbyShops === null ? null : toMapMarkers(nearbyShops)), [nearbyShops]);
  const markers = nearbyMarkers ?? allMarkers;

  // 「次の10件を表示」（F8。research.md R-03）。頼んだ件数は、押したときの「shown 以外のクエリ」と組で持つ（ほかの移動の後に古い値を使わない）
  const requestedShownRef = useRef<{ rest: string; shown: number } | null>(null);
  // 最後の押下で足した最初の店の番号。そのカードが出た後に、見出しのリンクへフォーカスを移す
  const focusShopRef = useRef<number | null>(null);
  // URL の shown が頼んだ件数に追いついた・条件が変わったら、頼んだ件数を空にする。条件が変わったときは、フォーカスの先も空にする
  // （後の検索の結果にその店が入っても、フォーカスを急に動かさない）
  useEffect(() => {
    const requested = requestedShownRef.current;
    if (requested === null) return;
    if (requested.rest !== conditionKey) {
      requestedShownRef.current = null;
      focusShopRef.current = null;
    } else if (shown >= requested.shown) {
      requestedShownRef.current = null;
    }
  }, [conditionKey, shown]);
  useEffect(() => {
    const id = focusShopRef.current;
    if (id === null || !visibleShops.some((shop) => shop.id === id)) return;
    focusShopRef.current = null;
    document.getElementById(cardAnchorId(id))?.querySelector<HTMLElement>("h2 a")?.focus();
  }, [visibleShops]);

  function showMore(event: MouseEvent<HTMLAnchorElement>) {
    // 別のタブで開く操作（修飾キー・中ボタン）は、ブラウザに任せる（# 付きの URL のまま）
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (listMore === null) return;
    const rest = conditionKey;
    const requested = requestedShownRef.current;
    // 描画の前の2回目の押下は、1回目で頼んだ件数から足す（同じ10件を2回足さない）
    const base = requested !== null && requested.rest === rest && requested.shown > listMore.visible ? requested.shown : listMore.visible;
    if (base >= shops.length) return;
    const next = base + SHOW_MORE_STEP;
    requestedShownRef.current = { rest, shown: next };
    focusShopRef.current = shops[base]!.id;
    void navigate(
      // 種の書き込みの前に押しても種が落ちないよう、種を付けたクエリから作る（R-03）
      { pathname: location.pathname, search: withShown(seededSearch, next) },
      { replace: true, preventScrollReset: true, defaultShouldRevalidate: false },
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6">
      {/* ハートの送り先の経路（clientAction がある）を、動き出した後に先に読む（ログイン中だけ。最初の送信で通信が切れても帯で知らせるため。
          specs/007-error-notices の research.md R-03、tasks.md T039）。解除の番号は経路の形のためだけ（送らない） */}
      {isLoggedIn && (
        <>
          <ActionRoutePreload action={`/favorites?izakaya_id=1&locale=${locale}`} method="post" routeId="routes/favorites" />
          <ActionRoutePreload action={`/favorites/1?locale=${locale}`} method="delete" routeId="routes/favorite" />
        </>
      )}
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Disclosure testId="name-search" label={t.izakayas.index.search_by_name} hideLabel={t.izakayas.index.hide_search_by_name}>
          {/* key を今の語にして、語が変わったら作り直す（「検索解除」で入力欄が空になる） */}
          <Form method="get" action="/izakayas" key={query.name} className="flex flex-wrap items-center gap-2">
            <Input
              name="q[name_cont]"
              defaultValue={query.name}
              aria-label={t.izakayas.index.search_by_name}
              autoComplete="off"
              className="max-w-xs min-w-40 flex-1"
            />
            {query.tagIds.map((id) => (
              <input key={id} type="hidden" name="q[tags_id_all][]" value={id} />
            ))}
            {/* 種を引き継ぐ（F13。Clarifications の Q2） */}
            <input type="hidden" name="random" value={seed} />
            <input type="hidden" name="locale" value={locale} />
            <Button type="submit" size="lg">
              {t.izakayas.index.search}
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link to={izakayasHref({ name: "", tagIds: query.tagIds }, locale, seed)}>{t.izakayas.index.clear_search}</Link>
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
                    to={izakayasHref({ name: query.name, tagIds: next }, locale, seed)}
                    aria-current={selected ? "true" : undefined}
                    lang={locale === "en" ? "ja" : undefined}
                    className={cn(
                      "inline-flex min-h-9 items-center gap-1 rounded-full border bg-secondary px-3 py-1 text-sm underline-offset-4 hover:underline",
                      selected ? "border-primary text-primary-strong shadow-(--glow-soft)" : "border-border text-secondary-foreground",
                    )}
                  >
                    {/* 色だけでなく、印のアイコンで選んでいることを示す（枠の色と弱い光は添えるだけ） */}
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
        <Button type="button" variant="outline" size="lg" disabled={!hydrated} onClick={() => {
            // 地図を開くときは、前の帯の知らせを消す（読み込みの失敗は地図の部品が帯に出す。R-01）
            if (!mapOpen) clear();
            setMapOpen(!mapOpen);
          }}
        >
          {mapOpen ? t.izakayas.index.hide_map : t.izakayas.index.show_map}
        </Button>
        <Button type="button" variant="outline" size="lg" disabled={!hydrated} aria-busy={locating ? "true" : undefined} onClick={showNearby}>
          {t.izakayas.index.search_nearby}
        </Button>
      </div>

      {query.tagIds.length > 0 && (
        <div>
          <Button asChild variant="outline" size="lg">
            <Link to={izakayasHref({ name: query.name, tagIds: [] }, locale, seed)}>{t.izakayas.index.clear_narrow_down}</Link>
          </Button>
        </div>
      )}

      <IzakayaMap open={mapOpen} maps={maps} markers={markers} />

      {/* 旅程表を選ぶ共有のフォーム（F5 US2）。各カードの「追加」が form 属性でこのフォームに結ぶ */}
      {showAddToPlan && <AddToPlanForm formId={addToPlanFormId} plans={plans} planRequiredFlashId={planRequiredFlashId} />}

      {visibleShops.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {/* key は店の番号（一覧の中の移動で、残った店の写真の要素を作り直さない） */}
          {visibleShops.map((shop) => (
            <IzakayaCard
              key={shop.id}
              id={shop.id}
              anchorId={cardAnchorId(shop.id)}
              name={shop.name}
              placeId={shop.placeId}
              tags={shop.tagIds.flatMap((id) => tagsById.get(id) ?? [])}
              maps={maps}
              action={
                isLoggedIn
                  ? (headingId) => (
                      <div className="flex flex-wrap items-center gap-2">
                        <FavoriteButton
                          izakayaId={shop.id}
                          favoriteId={resultsByShop?.has(shop.id) ? resultsByShop.get(shop.id)! : shop.favoriteId}
                          onResult={(favoriteId) => recordFavoriteResult(shop.id, favoriteId)}
                        />
                        {/* 旅程表の「追加」（F5 US2）。共有のフォームがあるときだけ、ハートの後に置く */}
                        {showAddToPlan && <AddToPlanButton formId={addToPlanFormId} izakayaId={shop.id} headingId={headingId} />}
                      </div>
                    )
                  : undefined
              }
            />
          ))}
        </div>
      )}

      {/* 件数の文と「次の10件を表示」（F8）。近い10件のときは出さない。0 件・10 件以下のときは部品が何も描かない */}
      {listMore !== null && (
        <IzakayaListMore
          total={shops.length}
          state={listMore}
          href={listMore.showButton ? izakayasMoreHref(location.pathname, seededSearch, listMore.next, cardAnchorId(shops[listMore.visible]!.id)) : ""}
          onClick={showMore}
        />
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
    <details data-testid={testId} className="group rounded-[20px] border bg-card text-card-foreground">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-[20px] px-4 py-2 text-sm font-medium select-none hover:bg-muted [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
        <span className="group-open:hidden">{label}</span>
        <span className="hidden group-open:inline">{hideLabel}</span>
      </summary>
      <div className="border-t p-4">{children}</div>
    </details>
  );
}
