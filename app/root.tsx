// 共通の枠（specs/001-foundation/research.md R-06・R-08・R-09、contracts/head.md、FR-001〜FR-003・FR-012）。
// - Layout: <html lang>、<head>、ヘッダー、フラッシュの表示場所、本文（フッターは無い。F9 の FR-021、C-031）、下のナビ（スマホの幅。specs/009-design-refresh の
//   contracts/screens.md の 1・research.md R-03。<header> の外）。<body> の下の余白は var(--nav-offset)（本文の最後〈ログインの画面とマイページの一番下のリンクを含む〉がナビに隠れない）。
//   おぢのボタンを出している間は、その分（--oji-button-space）も足す（specs/010-oji-consult の contracts/screens.md の 1）
// - ErrorBoundary: エラーページ（404・500。ブラウザの中で画面を移るときの通信の失敗は通信の文。F7 の R-11）
// - middleware: セッション（ログイン中のユーザーを context に入れ、期限を延ばす。F3）→ フラッシュ（Cookie を読み、同じ応答で消す）の順に並べるだけ。中身は app/lib/ の下
//   （specs/003-auth-mypage の research.md R-04、tasks.md T026）
// - loader: オリジン・測定 ID・フラッシュ・ログイン中か・Firebase の設定（ログインしていない環境だけ）（data-model.md の RootLoaderData。秘密の値と名前は返さない）
// - フラッシュ: Cookie の知らせ（loader）はヘッダーの下に出す（FlashArea。知らせごとに key を替えて出し直す。R-16。欄の下に出すキーは除く。F7 の S-02 の A）。ブラウザ側の知らせ（client-flash.tsx）は、
//   画面の下の帯（ActionNoticeBar）に出す（specs/007-error-notices の research.md R-01・S-01 の A、tasks.md T013）
// - LoginFlowBridge: Layout の中に置く。画面が動き出したら <html> に data-hydrated を付け、Google から戻ったときの処理と bfcache の pageshow をつなぐ（R-09）。
//   App ではなく Layout に置くのは、エラーページ（404・500）では App の代わりに ErrorBoundary が描かれ、App の副作用が動かないため。
//   結果を待つ間に利用者が別の画面へ移っていたら、時間差で移らず、その画面を読み直す（ナビがログイン中になり、成功の知らせが出る。2026-12-24 Nao の選択）。
//   login.pending があるときは、このモジュールを読み込んだ時点（画面が動き出す前。ブラウザだけ）で SDK の読み込みを先に始める（warmUp）
// - shouldRevalidate: お気に入りの送信（formAction が /favorites で始まる）と、旅程表の店の並べ替えの送信（PATCH /izakaya_plans/<番号>/reorder。F5 の US3）と、
//   店の追加（POST /izakaya_plans。F14）と、クチコミを書く・消す（POST /izakaya_reviews・DELETE /izakaya_reviews/<番号>。F23）の後は呼び直さない。戻る・進むで、来た先の画面の前の結果をタブのメモリから出すとき（F19。app/lib/back-cache.ts）も
//   呼び直さない（root の分の .data の要求も出さない）。ほかは既定のまま
// - BackCacheBridge（F19。specs/019-back-cache の research.md R-03・R-04）: 送信（GET でない画面の移動・fetcher）の始まりと終わりに、持っている前の結果を全部捨て、
//   移動が済んだら戻る・進むの印を忘れる。Layout の中に置く（エラーページでも動く）
// - App: 計測（page_view）と、子の経路の出力
// - meta: 題名・説明・OGP・canonical（app/lib/meta.ts）
// - 計測: 測定 ID があり、エラーページでないときだけ（app/components/analytics.tsx）
// - CSP の nonce: 自前のインラインのスクリプト（フォント・gtag）に付ける（app/lib/csp-nonce.tsx、差分台帳 A-003）
import { useEffect, useRef } from "react";
import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  type ShouldRevalidateFunctionArgs,
  useFetchers,
  useLoaderData,
  useLocation,
  useNavigation,
  useRouteError,
  useRevalidator,
  useRouteLoaderData,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";
import { Analytics, GaScripts } from "~/components/analytics";
import { RouteErrorPage } from "~/components/error-page";
import { ActionNoticeBar } from "~/components/action-notice-bar";
import { BottomNav } from "~/components/bottom-nav";
import { FlashArea } from "~/components/flash-area";
import { OjiButton } from "~/components/oji-button";
import { SiteHeader } from "~/components/site-header";
import { useLocale } from "~/i18n";
import { ActionNoticeProvider, useActionNotice } from "~/lib/auth/client-flash";
import { useNonce } from "~/lib/csp-nonce";
import { getLoginFlow, type LoginFlowOptions } from "~/lib/auth/login-flow.client";
import { sessionMiddleware } from "~/lib/auth/session-middleware.server";
import { userContext } from "~/lib/auth/user-context";
import { getBrowserFirebaseConfig, getGaMeasurementId } from "~/lib/env.server";
import { flashContext } from "~/lib/flash-context";
import { flashMiddleware } from "~/lib/flash-middleware.server";
import { buildMeta } from "~/lib/meta";
import { isFailedActionResult } from "~/lib/action-failure";
import { noticeKeyFor } from "~/lib/action-notice";
import { isAddFavoritesSubmission, isAddItemSubmission, isReorderSubmission } from "~/lib/plans/rules";
import { isCheckinSubmission } from "~/lib/checkins/rules";
import { isReviewSubmission } from "~/lib/reviews/rules";
import { backCache, isBackHit, isMutationMethod } from "~/lib/back-cache";
// ホーム画面に追加の確認のイベント（beforeinstallprompt）を、画面が動き出す前から持っておく（ブラウザだけ。specs/021-pwa-install の research.md R-04）
import "~/lib/pwa/install-prompt";

// Google から戻ったかもしれない（login.pending がある）ときだけ、画面が動き出す前に SDK の読み込みを始める（ブラウザだけ。
// サーバーでは `.client` のモジュールの中身が無いので呼ばない）
if (typeof window !== "undefined") getLoginFlow().warmUp();

// セッションをフラッシュの前に置く（どちらも next() の後に Set-Cookie を足す。同じ名前は重ねない）
export const middleware: Route.MiddlewareFunction[] = [sessionMiddleware, flashMiddleware];

export function loader({ request, context }: Route.LoaderArgs) {
  const flash = context.get(flashContext);
  // ヘッダーの表示用。名前・番号は返さない（ブラウザに渡るデータに、必要のない値を入れない）
  const isLoggedIn = context.get(userContext) !== null;
  return {
    origin: new URL(request.url).origin,
    gaMeasurementId: getGaMeasurementId(),
    // id は読んだ回ごとに変わる値。同じ文の知らせが続いても、出し直して読み上げ直すための key に使う（R-16）
    flash: flash ? { type: flash.type, key: flash.key, id: crypto.randomUUID() } : null,
    isLoggedIn,
    // ログインしていなくて、設定がそろう環境だけ（プロジェクトの ID と API キー。ブラウザ向けの値）
    firebase: isLoggedIn ? null : getBrowserFirebaseConfig(),
  };
}

/**
 * 旅程表の店の並べ替えの送信（PATCH /izakaya_plans/<番号>/reorder。F5 の R-06）の後も、呼び直さない（店を外す〈DELETE /izakaya_plans/<番号>〉は含めない）。
 * お気に入りの送信（formAction が /favorites で始まる。登録・解除）の後は、root の loader を呼び直さない（ハートの表示は応答で決まるので、要求1回分の CPU を省く。
 * specs/004-izakaya の research.md R-09）。ほかは React Router の既定のまま
 */
export function shouldRevalidate({ formMethod, formAction, actionResult, nextUrl, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs): boolean {
  // 戻る・進むで、来た先の画面の前の結果を出すとき（F19）は読み直さない（root の値は送信と画面の読み直しの後にしか変わらない。research.md R-03）
  if (formMethod === undefined && isBackHit(nextUrl)) return false;
  if (formAction?.startsWith("/favorites")) return false;
  if (isReorderSubmission(formMethod, formAction)) return false;
  // 店の追加（F14。画面を移らない送信）の後は読み直さない
  if (isAddItemSubmission(formMethod, formAction)) return false;
  // お気に入りから追加（改善点の洗い出しの 10）も、root の値は変わらない（旅程表の詳細は読み直す）
  if (isAddFavoritesSubmission(formMethod, formAction)) return false;
  // クチコミを書く・消す（F23。画面を移らない送信）の後は読み直さない（詳細だけを読み直す。specs/023-izakaya-reviews の research.md R-04）
  if (isReviewSubmission(formMethod, formAction)) return false;
  // チェックイン（F24。画面を移らない送信）の後も読み直さない（root の値は変わらない。specs/024-izakaya-checkins の contracts/http.md の 5）
  if (isCheckinSubmission(formMethod, formAction)) return false;
  // 送った結果が失敗の値（通信・サーバー・ログイン）なら読み直さない（電波が無いと読み直しも失敗するため。specs/007-error-notices の research.md R-03）
  if (isFailedActionResult(actionResult)) return false;
  return defaultShouldRevalidate;
}

// どの画面も同じ形（題名はサイト名だけ。現行どおり。contracts/head.md）。子の経路は meta を持たず、これを使う
export const meta: Route.MetaFunction = ({ loaderData, location }) =>
  buildMeta({ origin: loaderData?.origin, pathname: location.pathname, search: location.search });

/** BIZ UDPGothic（太さ 400 と 700。S-01）と、見出しの RocknRoll One（太さ 400 だけ。specs/009-design-refresh の S-02） */
const FONTS_CSS = "https://fonts.googleapis.com/css2?family=BIZ+UDPGothic:wght@400;700&family=RocknRoll+One&display=swap";

/**
 * Google Fonts の CSS を、描画を止めずに読む（S-01、FR-028）。
 * ふつうの <link rel="stylesheet"> だと、CSS が届くまで最初の描画が待たされ、Google が遅い・返ってこないと画面全体が出ない。
 * 文字は先に端末のフォントで出て、届いたら BIZ UDPGothic（見出しは RocknRoll One）に替わる。JavaScript が無いときは <noscript> の <link> で読む。
 */
const LOAD_FONTS_SCRIPT = `(function(){var l=document.createElement("link");l.rel="stylesheet";l.href=${JSON.stringify(FONTS_CSS)};document.head.appendChild(l)})();`;

export const links: Route.LinksFunction = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
  { rel: "icon", href: "/favicon.ico" },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
  // ホーム画面に追加（F21。specs/021-pwa-install の FR-001・FR-002、research.md R-01・R-02）。
  // manifest の取得は既定で Cookie を付けないので、Cloudflare Access の後ろの staging でも取れるよう use-credentials にする
  { rel: "manifest", href: "/manifest.webmanifest", crossOrigin: "use-credentials" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const locale = useLocale();
  // エラーページでは loader のデータが無いことがある
  const data = useRouteLoaderData<typeof loader>("root");
  const flash = data?.flash ?? null;
  // エラーページ（404・500）では計測を読み込まない（現行の静的なエラーページと同じ。research.md R-10）
  const error = useRouteError();
  const gaMeasurementId = error ? null : (data?.gaMeasurementId ?? null);
  // CSP の nonce（サーバーの描画だけ。React Router の部品には ServerRouter が付けるので、自前のインラインのスクリプトにだけ渡す。A-003）
  const nonce = useNonce();
  return (
    <html lang={locale}>
      <head>
        <meta charSet="utf-8" />
        {/* viewport-fit=cover: 下のナビに iPhone の下の端の余白（env(safe-area-inset-bottom)）を足すため（specs/009-design-refresh の research.md R-03） */}
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        {/* 暗い配色だけ（R-01、contracts/screens.md の 1）。ブラウザの部品と、iPhone の上の帯も暗くする */}
        <meta name="color-scheme" content="dark" />
        <meta name="theme-color" content="#07091a" />
        {/* iPhone・iPad でホーム画面に追加するときの名前の初期値（画面の題名にならないように。specs/021-pwa-install の research.md R-02） */}
        <meta name="apple-mobile-web-app-title" content="西成泥酔旅行" />
        <Meta />
        <Links />
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: LOAD_FONTS_SCRIPT }} />
        <noscript>
          <link rel="stylesheet" href={FONTS_CSS} />
        </noscript>
        {gaMeasurementId && <GaScripts measurementId={gaMeasurementId} nonce={nonce} />}
      </head>
      {/*
        下の余白（--nav-offset）: 本文の最後（ログインの画面とマイページの一番下のリンク、トップの入口のカードを含む）が、スマホの下のナビに隠れないように（contracts/screens.md の 1、research.md R-03）。F9 からフッターは無い（FR-021）。
        右下のおぢのボタンを出している間は、ボタンの分（--oji-button-space。app/components/oji-button.tsx が書く）も足す（ページの終わりの内容がボタンに隠れない。F10）
      */}
      <body className="min-h-svh pb-[calc(var(--nav-offset)+var(--oji-button-space,0px))]">
        <ActionNoticeProvider>
          <LoginFlowBridge />
          <BackCacheBridge />
          <SiteHeader />
          <FlashArea serverFlash={flash} />
          {children}
          {/* 下のナビ（スマホの幅だけ）。ヘッダーの backdrop-blur の中では下に貼り付かないので <header> の外に置く。Tab の順は本文の後 */}
          <BottomNav variant="bottom" />
          <ActionNoticeBar />
        </ActionNoticeProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

/**
 * 画面が動き出したら: <html> に印を付け（E2E が、動き出す前のリンクを押さないように待つ。contracts/screens.md）、
 * Google から戻ったときの処理（login.pending があるときだけ）と、bfcache で戻ったときの pageshow をつなぐ。
 * 何も描かない。Layout の中（ActionNoticeProvider の内側）に置くので、エラーページ（404・500）でも動く。
 * loader のデータが無いとき（root の loader が失敗したエラーページ）は、Firebase の設定が無い（null）ものとして扱う。
 * そのとき Google から戻っていれば、知らせを出さずに login.pending と SDK の状態を消して終える（login-flow.client.ts の resume）。
 */
function LoginFlowBridge(): null {
  const data = useRouteLoaderData<typeof loader>("root");
  const firebase = data?.firebase ?? null;
  const locale = useLocale();
  const { show } = useActionNotice();
  const location = useLocation();
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  // 今の画面。移っている途中（ナビの読み込み中・送信中）なら、それとわかる別の値にする（待ちの間に移ったかを比べる）
  const place =
    navigation.state === "idle" ? `${location.pathname}${location.search}` : `moving:${navigation.location.pathname}${navigation.location.search}`;
  // 動き出した後の呼び出し（pageshow・resume の終わり）が、最新の値を読めるようにする
  const latest = useRef({ firebase, locale, show, place, revalidate: revalidator.revalidate, idle: navigation.state === "idle" });
  useEffect(() => {
    latest.current = { firebase, locale, show, place, revalidate: revalidator.revalidate, idle: navigation.state === "idle" };
  });
  // 移らずにログインを終えたとき、移っている途中なら、移り終わってから読み直す（途中の読み込みは、ログインの前の Cookie で送られているため）
  const revalidateWhenIdle = useRef(false);
  useEffect(() => {
    if (navigation.state !== "idle" || !revalidateWhenIdle.current) return;
    revalidateWhenIdle.current = false;
    void revalidator.revalidate();
  }, [navigation.state, revalidator]);

  useEffect(() => {
    document.documentElement.setAttribute("data-hydrated", "");
    const flow = getLoginFlow();
    const options = (): LoginFlowOptions => ({
      config: latest.current.firebase,
      locale: latest.current.locale,
      // 通信・サーバーの失敗を分けて帯に出す（specs/007-error-notices の research.md R-10、tasks.md T044）
      onFailure: (failure) => {
        const notice = noticeKeyFor("login", failure);
        if (notice !== null) latest.current.show(notice);
      },
      currentPlace: () => latest.current.place,
      // 待ちの間に別の画面へ移っていた: その画面を読み直す（root の loader がログイン中の値と成功の知らせの Cookie を読む）。
      // 戻る・進むで出す前の結果（F19）は、ログインの前の値なので捨てる
      onSignedInHere: () => {
        backCache.forgetAll();
        if (latest.current.idle) void latest.current.revalidate();
        else revalidateWhenIdle.current = true;
      },
    });
    if (flow.hasPending()) void flow.resume(options());
    const onPageShow = (event: PageTransitionEvent) => {
      void flow.onPageShow(event.persisted);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  return null;
}

/**
 * 戻ったときに呼び直さない（F19）の後始末。何も描かない。
 * 送信（GET でない画面の移動と fetcher）が始まったとき・終わったときに、持っている前の結果を全部捨てる（どの画面の値が変わるかを分けない。R-04）。
 * 移動が済んだ（location.key が変わった）ら、戻る・進むの印を忘れる（同じ位置での読み直しでは前の結果を使わない。R-03）
 */
function BackCacheBridge(): null {
  const navigation = useNavigation();
  const fetchers = useFetchers();
  const location = useLocation();
  const mutations = [
    isMutationMethod(navigation.formMethod) ? `navigation:${navigation.state}` : "",
    ...fetchers.filter((fetcher) => isMutationMethod(fetcher.formMethod)).map((fetcher) => `${fetcher.key}:${fetcher.state}`),
  ]
    .filter((part) => part !== "")
    .join("|");
  const previous = useRef(mutations);
  useEffect(() => {
    if (previous.current === mutations) return;
    previous.current = mutations;
    backCache.forgetAll();
  }, [mutations]);
  useEffect(() => {
    backCache.settle();
  }, [location.key]);
  return null;
}

export default function App() {
  const { gaMeasurementId } = useLoaderData<typeof loader>();
  return (
    <>
      <Analytics measurementId={gaMeasurementId} />
      <Outlet />
      {/* おぢのボタン（specs/010-oji-consult の contracts/screens.md の 1。エラーページでは App を使わないので出ない） */}
      <OjiButton />
    </>
  );
}

// エラーページ（FR-017、research.md R-11）。Layout（ヘッダーなど）の中に、表示中の言語で出す。
// 状態コードだけを使い、失敗の詳細は出さない（本番のビルドでは、React Router もブラウザに詳細を送らない）。
// ブラウザの中で画面を移るときに通信が切れたときは、状態コードの数字を出さず通信の文（specs/007-error-notices の research.md R-11、tasks.md T047）。
// サーバーの描画は今のまま状態コードで決める（RouteErrorPage）
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <RouteErrorPage error={error} />;
}
