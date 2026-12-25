// 居酒屋の詳細（`/izakayas/:id`。specs/004-izakaya の spec.md の US2、contracts/http.md の R06・R07、contracts/screens.md の「共通」「詳細」、
// research.md R-08・R-11・S-04・S-09、data-model.md の 4 `IzakayaDetailData`、tasks.md T038）。
// - loader: `:id` を `parseId` で読み（`^[1-9][0-9]{0,8}$` だけ。`favorites`・`01`・`1-x` などは null）→ null なら 404 を投げる → `getIzakayaDetail` → 無ければ 404 を投げる。
//   載せていない店（非表示・place_id なし）も無い番号も、同じ 404（FR-009。root の ErrorBoundary が、表示中の言語のエラーページを出す）。
//   紹介文が空白だけなら null として返す。ボタンの URL は izakayaLinks。maps は { browserKey } だけ（Map ID は詳細に要らないので返さない）。
//   秘密・ユーザーの番号・座標は返さない（ログイン中かと自分の旅程表は F15 で足した）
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
// - F15（specs/015-detail-add-to-plan の FR-001〜FR-007・FR-011、research.md R-01・R-02・R-04、S-01 の A・S-02 の B。差分台帳 C-037）:
//   loader はログイン中か（userContext。要求の値から読まない）を見て、ログイン中だけ自分の旅程表（番号と名前。ownPlanOptionsStatement）を店と並べて読み、
//   isLoggedIn・plans を返す。ログイン中は、紹介文の後・「行き方を調べる」の前に「旅程表に追加」の枠（DetailAddToPlan）を置く。ログインしていないときは何も出さない。
//   足した後（POST /izakaya_plans）は loader を呼び直さない（shouldRevalidate）。JavaScript が無いときに旅程表を選ばずに送って戻ったら、
//   root の loader のフラッシュ（izakaya_plans_plan_required）の id を枠に渡し、欄の下に理由を出す
// - F23 の Phase 2（specs/023-izakaya-reviews の data-model.md の 3.1・4、research.md R-03・R-06、contracts/http.md の 3、tasks.md T010）:
//   loader は見ている人の番号（userContext。要求の値から取らない。ログインしていなければ 0）を getIzakayaDetail に渡し、reviews（件数・新しい 50 件・
//   capped）と viewer（ログイン中だけ { name }。本人の今の名前。request_id は持たない〈S-01 の B〉）を足す
// - F23 の US1・US2（contracts/screens.md の 1・2・3・7、research.md R-01・R-02・R-09、tasks.md T017・T023）: 並びは、店名（h1）とタグ → 丸いボタンの列（DetailActions。
//   ログイン中は「旅程表追加」「経路検索」「動画検索」「クチコミ X」、ログインしていないときは後ろの3つ） → 写真の部品 → 紹介文（あれば） → クチコミの節（ReviewSection）。
//   「行き方を調べる」「YouTubeで検索」の行（ExternalRow）と、F15 の「旅程表に追加」の枠（DetailAddToPlan）はやめた。旅程表への追加は「旅程表追加」のシートから
//   （JavaScript が無いときは押せない。S-01 の B。差分台帳 C-043）。詳細が root の loader のフラッシュ（izakaya_plans_plan_required）を読んで欄の下に出す道もやめた
//   （旅程表に足す口〈/izakaya_plans〉は変えない）
// - F23 の US3・US4（contracts/screens.md の 4・5、contracts/http.md の 3、tasks.md T026・T037・T038）: クチコミの節に一覧・「もっと見る」・ログインの案内・「書く」のシート。
//   クチコミを書いた後は loader を読み直す（shouldRevalidate。root は読み直さない）
// - 詳細の改善（2026-12-24 Nao 承認、spec なし。差分台帳 A-010・C-053）: loader は見ている人のお気に入りの番号（shop.favoriteId）も返し、ログイン中だけ
//   店名（h1）の右に一覧と同じハート（FavoriteButton。44px の丸い副のボタン）を置く（丸いボタンの列は4つのまま。5つにすると狭い幅で名前が折れるため。2026-12-24 Nao）。
//   動き出す前は押せない（disabledUntilHydrated。JavaScript が無いときの送信は一覧へ戻るため。「旅程表追加」と同じ扱い）。
//   お気に入りの送信（formAction が /favorites で始まる）の後は loader を呼び直さない（状態は応答で決まる。一覧と同じ）。
//   写真の部品を囲んでいた --card の地の枠（線と 12px の余白）を外し、部品の枠（角 16px の暗い面）をそのまま置く（枠の中の枠をやめる。UI 改善案の1）
// - F24（specs/024-izakaya-checkins の contracts/screens.md の 1・2、contracts/http.md の 2・5、research.md R-06・R-07、S-03 の A）: タグの下・丸いボタンの列の上（パソコンの幅では店名とタグの右の帯。C-056）に
//   チェックインのボタン（CheckinButton）。loader はログイン中だけ checkin（店の有効な座標と本人の回数）を返す。チェックインの送信の後は呼び直さない
//   （回数は応答で替える。root も読み直さない）。ログイン中は口の経路を先に読む（ActionRoutePreload。通信が切れた後の最初の押しでもエラーページにしない）
import { env } from "cloudflare:workers";

import type { Route } from "./+types/izakaya";
import type { ShouldRevalidateFunctionArgs } from "react-router";

import { ActionRoutePreload } from "~/components/action-route-preload";
import { CheckinButton } from "~/components/checkin-button";
import { DetailActions } from "~/components/detail-actions";
import { FavoriteButton } from "~/components/favorite-button";
import { PlacePhoto } from "~/components/place-photo";
import { ReviewSection } from "~/components/review-section";
import { useLocale } from "~/i18n";
import { isFailedActionResult, isGoneActionResult } from "~/lib/action-failure";
import { userContext } from "~/lib/auth/user-context";
import { getMapsConfig } from "~/lib/env.server";
import { izakayaLinks } from "~/lib/izakaya-links";
import { getIzakayaDetail } from "~/lib/izakaya-list.server";
import { parseId } from "~/lib/izakaya-search";
import { ownPlanOptionsStatement } from "~/lib/plans.server";
import { isCheckinSubmission } from "~/lib/checkins/rules";
import { isAddItemSubmission } from "~/lib/plans/rules";
import { isReviewSubmission } from "~/lib/reviews/rules";

type PlanOption = { id: number; name: string | null };

/** 自分の旅程表（番号と名前だけ。作った日時の新しい順） */
async function ownPlans(userId: number): Promise<PlanOption[]> {
  const rows = await ownPlanOptionsStatement(env.DB, userId).all<PlanOption>();
  return rows.results.map((row) => ({ id: row.id, name: row.name }));
}

export async function loader({ params, context }: Route.LoaderArgs) {
  const id = parseId(params.id);
  if (id === null) throw new Response(null, { status: 404 });
  const user = context.get(userContext);
  // ログイン中だけ、自分の旅程表を店と並べて読む（待ちを足さない。F15 の R-02）
  // 時刻は1回だけ取る（座標の有効と、来店の「今日」〈朝5時区切り〉を同じ時刻で決める。F24）
  const now = new Date();
  const [detail, plans] = await Promise.all([
    getIzakayaDetail(env.DB, id, user?.id ?? 0, now),
    user === null ? Promise.resolve([]) : ownPlans(user.id),
  ]);
  if (detail === null) throw new Response(null, { status: 404 });
  const { reviews, checkin, ...shop } = detail;

  const maps = getMapsConfig();
  return {
    // 前後の空白を除いて空なら、紹介文は無いものとして返す（FR-011）。文字のあるときは、そのまま（改行も保つ）
    shop: { ...shop, description: shop.description !== null && shop.description.trim() !== "" ? shop.description : null },
    links: izakayaLinks({ name: shop.name, placeId: shop.placeId }),
    maps: maps === null ? null : { browserKey: maps.browserKey },
    isLoggedIn: user !== null,
    plans,
    // クチコミ（F23）。書いた人の番号・Google の ID・作った時刻・他人のクチコミの番号は持たない（FR-009）
    reviews,
    // 書くシートに出す本人の今の名前（ログイン中だけ。FR-009 の例外の範囲）
    viewer: user === null ? null : { name: user.name },
    // チェックイン（F24。ログイン中だけ。店の有効な座標と本人の回数。チェックインの番号・作った日時・ユーザーの番号は持たない。FR-018）
    checkin,
  };
}

/**
 * 店の追加（POST /izakaya_plans）とお気に入りの送信（A-010）の後は呼び直さない（詳細の中身は変わらない。F15 の FR-003）。
 * クチコミを書く・消す（F23。specs/023-izakaya-reviews の contracts/http.md の 3、research.md R-04）の後は既定のまま（成功の後は読み直して、
 * 節の一番上・件数・自分の印をサーバーの値でそろえる）。ただし送った結果が失敗の値（通信・サーバー・ログイン）なら呼び直さない（root と同じ）。
 * 消す口（DELETE）の 404（すでに無い）の値は、既定が偽（4xx）でも呼び直す（ほかのタブなどで消したクチコミを画面から外す。C2）。
 * 書く口（POST）の 404・409・422・429 は既定のまま（読み直すと、店を非表示にしたときに詳細そのものが 404 になり、シートの中の知らせが消えるため）。ほかは既定のまま
 */
export function shouldRevalidate({ formMethod, formAction, actionResult, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs): boolean {
  // お気に入りの登録・解除（A-010）の後も呼び直さない（「お気に入り」の状態は応答で決まる。一覧と同じ）
  if (formAction?.startsWith("/favorites")) return false;
  // チェックイン（F24）の後も呼び直さない（回数と済みの形は応答で替える）
  if (isCheckinSubmission(formMethod, formAction)) return false;
  if (isAddItemSubmission(formMethod, formAction)) return false;
  if (isReviewSubmission(formMethod, formAction)) {
    if (isFailedActionResult(actionResult)) return false;
    if (formMethod?.toUpperCase() === "DELETE" && isGoneActionResult(actionResult)) return true;
  }
  return defaultShouldRevalidate;
}

export default function IzakayaDetail({ loaderData }: Route.ComponentProps) {
  const locale = useLocale();
  const { shop, links, maps, isLoggedIn, plans, reviews, viewer, checkin } = loaderData;
  // 店名・タグ名・紹介文は、英語の画面でも日本語のまま。その要素に lang="ja"
  const lang = locale === "en" ? "ja" : undefined;

  return (
    // パソコンの幅（1024px 以上。lg）だけ、上の帯（店名・タグ ｜ チェックイン）→ 文字つきの横長のボタンの行 → 下の2列（写真の部品 ｜ 紹介文とクチコミ）にする
    // （差分台帳 C-056。2026-12-25 Nao が案C を選んだ）。並び（DOM の順）はスマホと同じで、スマホとタブレットの見た目は変えない（入れ物の div を足しただけ。間は space-y-6 のまま）
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-6 lg:max-w-6xl lg:py-8">
      <div data-testid="detail-head" className="space-y-6 lg:grid lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start lg:gap-x-3 lg:space-y-0">
        <div className="space-y-3">
          {/* 店名の右に、ログイン中だけハート（A-010。一覧のカードのハートと同じ部品・送り先・動き） */}
          <div className="flex items-start gap-3">
            <h1 lang={lang} className="min-w-0 flex-1 text-[1.75rem] leading-tight break-words">
              {shop.name}
            </h1>
            {isLoggedIn && (
              <div className="shrink-0">
                <FavoriteButton izakayaId={shop.id} favoriteId={shop.favoriteId} disabledUntilHydrated />
                {/* 登録・解除の送り先の経路を先に読む（通信が切れた後の最初の押しでもエラーページにしない。一覧と同じ。F7 の R-03） */}
                <ActionRoutePreload action={`/favorites?izakaya_id=${shop.id}&locale=${locale}`} method="post" routeId="routes/favorites" />
                <ActionRoutePreload action={`/favorites/1?locale=${locale}`} method="delete" routeId="routes/favorite" />
              </div>
            )}
          </div>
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
        {/* チェックインのボタン（F24。タグの下・丸いボタンの列の上。S-03 の A。パソコンの幅では店名とタグの右の帯。C-056）。ログインしていないときはログインの画面へのリンク */}
        <div data-testid="checkin">
          {/* key: 別の店の詳細へ移ったら作り直す（確かめている間・送っている間の状態と応答を、移った先に持ち込まない。レビューの指摘） */}
          <CheckinButton key={shop.id} izakayaId={shop.id} checkin={checkin} />
          {checkin !== null && <ActionRoutePreload action={`/izakaya_checkins?locale=${locale}`} method="post" routeId="routes/izakaya-checkins" />}
        </div>
      </div>
      {/* 丸いボタンの列（F23 の US1。店名とタグの下、写真の部品の上） */}
      <DetailActions izakayaId={shop.id} isLoggedIn={isLoggedIn} plans={plans} links={links} reviewCount={reviews.total} />
      {/* パソコンの幅では、写真の部品（幅 400px）を左、紹介文とクチコミを右に並べる（C-056） */}
      <div data-testid="detail-body" className="space-y-6 lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-x-12 lg:space-y-0">
        {/* 部品の枠（PlacePhoto の中の div。角 16px の暗い面）をそのまま置く（外側の --card の地の枠はやめた。C-053）。
            幅は、入れ物で 250〜400px にする（詳しい版の推奨の幅）。上に何も重ねない */}
        <div className="mx-auto w-full max-w-[400px] min-w-[250px] lg:mx-0">
          {/* href を渡さない（同じ画面なので、部品が表示できないときの代替の画像もリンクにしない） */}
          <PlacePhoto key={shop.placeId} placeId={shop.placeId} maps={maps} variant="detail" />
        </div>
        {/* 右の列の先頭の要素は上に余白を取らない（クチコミの節の mt-8。紹介文が無い店で写真の部品と上をそろえる） */}
        <div className="space-y-6 lg:min-w-0 lg:[&>:first-child]:mt-0">
          {shop.description !== null && (
            <p data-testid="shop-description" lang={lang} className="break-words whitespace-pre-line">
              {shop.description}
            </p>
          )}
          {/* #64: 写真の部品が「マップで開く」の導線を出すので、自前の「Googleマップで見る」は出さない（loader の links.googleMap と辞書の google_map は残す）。
              F23 で「行き方を調べる」「YouTubeで検索」の行（ExternalRow）は丸いボタンの列にした。戻すときは、丸いボタンの列（DetailActions）に、
              MapPin のアイコンで次の行を足す（t は useT()）
            <ExternalAction href={links.googleMap} icon={MapPin} label={t.izakayas.show.google_map} />
            */}
          {/* 店が替われば、書きかけ・送信の状態・「もっと見る」の件数を作り直す（key） */}
          <ReviewSection key={shop.id} izakayaId={shop.id} reviews={reviews} viewer={viewer} />
        </div>
      </div>
    </main>
  );
}
