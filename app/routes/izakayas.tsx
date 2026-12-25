// 居酒屋の一覧（`/izakayas`。specs/004-izakaya の spec.md の US1、contracts/http.md の R05・「一覧の画面の中の移動」、contracts/screens.md の「一覧」、
// research.md R-01〜R-03・R-06・S-08、tasks.md T029〜T031）。
// - loader: 検索のパラメータ（q[name_cont]・q[tags_id_all][]・locale だけ。ほかは読まない）→ 一覧の問い合わせ → Maps の設定。ログイン中かは root の middleware の userContext
//   （要求の値から読まない）。ブラウザに渡る値は小さくする（タグの名前は1回だけ。秘密・ユーザーの番号・Google アカウントの ID・セッション ID は渡さない）
// - shouldRevalidate: URL（パスとクエリ）が同じで送信が無いときは呼び直さない（近い10件〈US6〉の「戻る」「進む」で一覧の loader を呼ばない）。
//   お気に入りの送信（formAction が /favorites で始まる）の後も呼び直さない（US3）
// - 一覧の上の操作（店名の検索・「タグ」「近くの10件」「地図」・件数と今の条件）は F20 で IzakayaListToolbar に移した
//   （specs/020-izakaya-list-toolbar の research.md R-01〜R-04。差分台帳 C-040）。地図と近い10件の状態と押したときの関数は、この部品が持つ
// - 旅程表の追加（F5 US2。差分台帳 C-024）は、F15（specs/015-detail-add-to-plan の FR-008、research.md R-03。差分台帳 C-037）で居酒屋の詳細へ移し、
//   一覧の上の欄とカードの「追加」を外した（loader も旅程表を返さない）。おぢのシートの「追加」は、この画面の上で今のまま送られる（shouldRevalidate の決まりは残す）
// - ハート（ログイン中だけ。FavoriteButton）はカードの差し込み口に入れる（US3）。ハートの状態は「最後の action の応答」（data-model.md の 7）。
//   近い10件から「戻る」でカードが作り直されるとき、loader の古い値に戻らないよう、店の番号ごとの最後の応答を一覧の部品が持ち、カードの初期値にする
//   （loaderData の shops が替わったら捨てる）
// - 地図（US5）: 「地図」のボタン（F20 から IzakayaListToolbar の中）と地図の欄（IzakayaMap）。開閉は一覧の部品の状態で持ち、一覧の中の移動（条件の変更）で保つ。
//   ボタンは画面が動き出すまで disabled（useHydrated）。ピンにする店は、条件に合う全店（下の近い10件のときは、その10件）の座標から作る
//   （結果が変わったときだけ作り直す。F8 の段階表示で出していないカードの店もピンにする）
// - 近い10件（US6。research.md R-04・S-01・S-02）: 地図のボタンと同じ行のボタン。押すと getCurrentPosition で現在地を取り、座標は useRef にだけ置く
//   （サーバーに送らない。URL・history.state・ブラウザの保存・ログに入れない）。navigate で同じ URL に履歴を1つ足し、history.state には { nearby: true } の印だけを入れる
//   （defaultShouldRevalidate: false で、loader も .data の要求も出ない）。location.state の印と useRef の座標の両方があるときだけ、loader の shops から
//   selectNearest で近い順に10件を選んで出す（読み直し・条件の変更・「戻る」では、印か座標が無いのでふつうの一覧）。取っている間はボタンを aria-busy にして、二重に取らない。
//   出している間にもう一度押すと解除する（「戻る」と同じく押す前の一覧へ。ボタンは aria-pressed。2026-12-25 Nao）。今の履歴にもう印があるとき
//   （詳細から「戻る」・読み直しの後）は、取れた後に履歴を足さずに置き換える（解除の「1つ前」が印の残った履歴にならないよう）。解除の途中の連打は無視する。
//   失敗は useActionNotice の警告（画面の下の帯）（geolocation_unsupported・geolocation_failed）。ページは移らない
//   改善1・2・8 の(1)（差分台帳 A-009・C-047。2026-12-24 Nao）: 取り方は requestCurrentPosition（app/lib/current-position.ts）にした。取れた現在地は
//   タブのメモリの置き場にも入る（おぢのシートの距離に使う。保存・送信はしない）。近い10件のカードに近い順の番号と歩く距離を出し、地図には
//   現在地（近い10件のときだけ）・番号（ranks）・札の経路に使う place_id を渡す。位置情報を断られたときは今までどおり帯の警告だけで、距離は出さない
// - 段階表示（F8。specs/008-izakaya-list-more の research.md S-01・R-02・R-03・R-05、contracts/screens.md、data-model.md の 3）:
//   近い10件でないとき、カードは条件に合う店（loader の shops。全店）の表示順の先頭から、URL の shown（parseShown。loader では読まない）までに切る。
//   カードの並びの直後に件数の文とボタン（IzakayaListMore。listMoreState に従う）。近い10件のときは出さない。
//   地図のピンは、近い10件でないとき、出す件数によらず全店から作る（useMemo の依存は shops だけ。押しても同じ配列を渡し、ピンを立て直さない）。
//   ボタンはふつうの <a>（href は今の URL の shown だけを置き換え、足す最初の店のカードの # を付けたもの。JavaScript が無いときはそのまま移る）。
//   JavaScript が動いていれば、修飾キー・中ボタンでない押下の既定の動きを止め、navigate（# なし、replace、preventScrollReset、defaultShouldRevalidate: false）で
//   shown だけを置き換えた URL に移る（root と一覧の loader を呼ばない。.data の要求が出ない。shouldRevalidate は変えない）。
//   素早く2回押したとき（描画の前の2回目）は、頼んだ件数（useRef）から10件を足す。足した最初の店の番号を useRef に置き、そのカードが出た後に見出しのリンクへ focus()
//   押したときの扱いは、マイページのお気に入り（C-045）と共有するため useListMoreClick（app/components/izakaya-list-more.tsx）に移した（中身は同じ）
// - 並びの種（F13。specs/013-izakaya-list-random の research.md R-02〜R-04）: loader が種を決め（URL の random → E2E の決まった種 → 新しい種）、
//   店を混ぜて seed を返す。画面は、動き出した後に URL の種を loader の種にそろえる（replace、loader を呼ばない）。
//   「次の10件を表示」・検索・タグ・解除のリンクと店名検索のフォームには、loader の種を付ける（JavaScript が無いときも）
// - F9（specs/009-design-refresh の contracts/screens.md の 4、docs/design.md の 1・2・5、FR-011・FR-014、tasks.md T024）: 並び・振る舞い・F8 の段階表示は今のまま。
//   店名検索の欄は Input の見た目（--input-surface の地、角 12px）で、ボタンと同じ高さ。タグは丸い札。選んだタグは今のチェックの印を残し、
//   シアンの枠と弱い光（--glow-soft）を足す（色だけで見分けさせない。WCAG 1.4.1）。カードはスマホの幅（768px 未満）で1列、パソコンの幅で2〜3列。
//   フォーカスの輪は base の層の2色の輪（半透明の ring-ring/50 は使わない。research.md R-07）
import { env } from "cloudflare:workers";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, type ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/izakayas";
import { ActionRoutePreload } from "~/components/action-route-preload";
import { FavoriteButton } from "~/components/favorite-button";
import { IzakayaCard } from "~/components/izakaya-card";
import { IzakayaListMore, useListMoreClick } from "~/components/izakaya-list-more";
import { IzakayaListToolbar } from "~/components/izakaya-list-toolbar";
import { IzakayaMap } from "~/components/izakaya-map";
import { useHydrated } from "~/components/locale-link";
import { useLocale, useT } from "~/i18n";
import { recallOrLoad, useRememberForBack } from "~/lib/back-cache";
import { useActionNotice } from "~/lib/auth/client-flash";
import { userContext } from "~/lib/auth/user-context";
import { getAppEnv, getMapsConfig } from "~/lib/env.server";
import { listIzakayas } from "~/lib/izakaya-list.server";
import { listMoreState } from "~/lib/izakaya-list-more";
import {
  izakayasMoreHref,
  parseIzakayaSearch,
  parseRandom,
  parseShown,
  searchToWriteSeed,
  withoutShown,
} from "~/lib/izakaya-search";
import { requestCurrentPosition } from "~/lib/current-position";
import { resolveListSeed } from "~/lib/list-seed.server";
import { selectNearest, toMapMarkers, type LatLng } from "~/lib/nearby";
import { isAddItemSubmission } from "~/lib/plans/rules";
import { distanceTextsOf, walkingDistanceLabel } from "~/lib/walking-distance";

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

/**
 * 戻る・進むで来たときは、前に読んだ値をタブのメモリから出し、サーバーへ読みに行かない（F19。specs/019-back-cache の research.md R-03）。
 * ほか（新しく開いた・送信の後の読み直し・30分を過ぎた）は、今までの loader を呼ぶ。最初の表示はサーバーの値のまま（hydrate は付けない）
 */
export async function clientLoader({ request, serverLoader }: Route.ClientLoaderArgs) {
  return recallOrLoad("izakayas", request, serverLoader);
}

export default function Izakayas({ loaderData }: Route.ComponentProps) {
  // 描いた後に、この履歴の位置の値として持つ（F19。R-02）
  useRememberForBack("izakayas", loaderData);
  const locale = useLocale();
  const t = useT();
  const { shops, tags, query, maps, isLoggedIn, seed, visitCounts } = loaderData;
  const tagsById = new Map(tags.map((tag) => [tag.id, tag]));
  const hydrated = useHydrated();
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
  // 近い10件（出していないときは null）。出すたびに location.key が変わるので、現在地が替わったときも選び直す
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
  const latest = useRef({ mounted: false, path: conditionKey, search: seededSearch, marked: nearbyMarked });
  // 解除の navigate を頼んだときの location.key（連打の2回目を無視する）
  const leavingKey = useRef<string | null>(null);
  // 移った後は忘れる（「進む」で同じ履歴に戻って押したときは、また解除できるように）
  useEffect(() => {
    leavingKey.current = null;
  }, [location.key]);
  useEffect(() => {
    latest.current.mounted = true;
    return () => {
      latest.current.mounted = false;
    };
  }, []);
  useEffect(() => {
    latest.current.path = conditionKey;
    latest.current.search = seededSearch;
    latest.current.marked = nearbyMarked;
  }, [conditionKey, seededSearch, nearbyMarked]);

  function showNearby() {
    if (locating) return;
    // 帯を出す操作の始めに、前の知らせを消す（specs/007-error-notices の research.md R-01）
    clear();
    // 出している間にもう一度押すと解除する（2026-12-25 Nao「近くの10件をオンにしたあと、再度タップで解除できない」）。
    // 近い10件は押したときに同じ URL へ履歴を1つ足して出すので、「戻る」と同じく1つ前（押す前の一覧）に戻る
    // （loader も .data の要求も出ない。ハートは最後の応答のまま。現在地は取り直さない）。
    // 1つ前の履歴が無いとき（React Router の idx が 0）は、印を外した同じ URL で今の履歴を置き換える
    if (nearbyShops !== null) {
      // 解除が画面に出る前の2回目（連打）は無視する（2つ戻って一覧の前の画面へ移らないよう）
      if (leavingKey.current === location.key) return;
      leavingKey.current = location.key;
      const index = (window.history.state as { idx?: unknown } | null)?.idx;
      if (typeof index === "number" && index > 0) {
        void navigate(-1);
      } else {
        void navigate(
          { pathname: location.pathname, search: location.search, hash: location.hash },
          { replace: true, preventScrollReset: true, state: null, defaultShouldRevalidate: false },
        );
      }
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      show({ type: "alert", key: "geolocation_unsupported" });
      return;
    }
    const startPath = conditionKey;
    const pathname = location.pathname;
    setLocating(true);
    // 取り方は使い回せる requestCurrentPosition（app/lib/current-position.ts。取れた現在地はタブのメモリの置き場にも入る）
    void requestCurrentPosition(GEOLOCATION_OPTIONS).then((result) => {
      setLocating(false);
      if (!result.ok) {
        // 断られた・時間切れ・取れないは、今までどおり同じ知らせ（理由を分けるのは後のチェックイン機能のため）
        if (latest.current.mounted) show({ type: "alert", key: result.reason === "unsupported" ? "geolocation_unsupported" : "geolocation_failed" });
        return;
      }
      if (!latest.current.mounted || latest.current.path !== startPath) return;
      positionRef.current = result.position;
      // 取っている間に shown だけが変わっていれば、今の URL（変わった後の shown）に移る（「戻る」でその件数に戻る）。
      // 今の履歴にもう印があるとき（近い10件から詳細へ移って「戻る」・読み直しの後。座標はメモリから消えている）は、履歴を足さずに置き換える。
      // 足すと、もう一度押したときの「1つ前」が印の残った古い履歴になり、1回では解除されないため
      void navigate(
        { pathname, search: latest.current.search },
        { state: { nearby: true }, replace: latest.current.marked, defaultShouldRevalidate: false },
      );
    });
  }

  // 地図のピン。配列が替わるとピンを立て直すので、結果が変わったときだけ作り直す。
  // 近い10件でないときは、出す件数によらず全店（shops だけに頼る。押しても同じ配列）。近い10件のときは、その10件
  const allMarkers = useMemo(() => toMapMarkers(shops), [shops]);
  const nearbyMarkers = useMemo(() => (nearbyShops === null ? null : toMapMarkers(nearbyShops)), [nearbyShops]);
  const markers = nearbyMarkers ?? allMarkers;

  // 近い10件のときの番号と距離（改善1・2。差分台帳 A-009）。番号は近い順（地図のピンの番号と同じ）、距離は選んだときの現在地から。
  // 現在地は positionRef（近い10件を選んだ座標）だけを使い、ほかに残さない
  const nearbyPosition = nearbyShops === null ? null : positionRef.current;
  const nearbyRanks = useMemo(() => (nearbyShops === null ? null : new Map(nearbyShops.map((shop, index) => [shop.id, index + 1]))), [nearbyShops]);
  const distanceTexts = distanceTextsOf(t);
  const nearbyDistances = useMemo(
    () =>
      nearbyShops === null || nearbyPosition === null
        ? null
        : new Map(nearbyShops.map((shop) => [shop.id, walkingDistanceLabel(nearbyPosition, shop.location, distanceTexts)])),
    // distanceTexts は言語で決まる（辞書の文字）。言語が替わると作り直す
    [nearbyShops, nearbyPosition, distanceTexts.walk_m, distanceTexts.walk_km],
  );
  // ピンの札の経路の URL に使う place_id（店の番号 → place_id）
  const placeIds = useMemo(() => new Map(shops.map((shop) => [shop.id, shop.placeId])), [shops]);

  // 「次の10件を表示」（F8。research.md R-03）。押したときの扱いは、マイページと共有する useListMoreClick（中身は前にここにあったもの）。
  // 種の書き込みの前に押しても種が落ちないよう、種を付けたクエリから作る（R-03）
  const showMore = useListMoreClick({
    items: shops,
    visibleItems: visibleShops,
    state: listMore,
    conditionKey,
    search: seededSearch,
    shown,
    anchorId: cardAnchorId,
  });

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
      <IzakayaListToolbar
        query={query}
        tags={tags}
        seed={seed}
        total={shops.length}
        nearby={nearbyShops !== null}
        locating={locating}
        mapOpen={mapOpen}
        hydrated={hydrated}
        onNearby={showNearby}
        onToggleMap={() => {
          // 地図を開くときは、前の帯の知らせを消す（読み込みの失敗は地図の部品が帯に出す。R-01）
          if (!mapOpen) clear();
          setMapOpen(!mapOpen);
        }}
      />

      <IzakayaMap open={mapOpen} maps={maps} markers={markers} userPosition={nearbyPosition} ranks={nearbyRanks} placeIds={placeIds} />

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
              rank={nearbyRanks?.get(shop.id)}
              distance={nearbyDistances?.get(shop.id) ?? null}
              // 本人の来店回数（F24。ログイン中で1回以上の店だけ。近い10件のときも同じ）
              visitCount={visitCounts[shop.id]}
              action={
                isLoggedIn ? (
                  // カードの「詳細」と同じ行に並ぶ（F18。izakaya-card.tsx が行の入れ物を持つ）
                  <FavoriteButton
                    izakayaId={shop.id}
                    favoriteId={resultsByShop?.has(shop.id) ? resultsByShop.get(shop.id)! : shop.favoriteId}
                    onResult={(favoriteId) => recordFavoriteResult(shop.id, favoriteId)}
                  />
                ) : undefined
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
