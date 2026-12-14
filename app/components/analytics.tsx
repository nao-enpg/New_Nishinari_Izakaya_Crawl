// 計測（GA4。specs/001-foundation/research.md R-10・S-03、contracts/head.md「計測」）。
// - 測定 ID があるのは本番（と E2E の偽物）だけ。staging と手元では何もしない
// - <head> に gtag.js（async）と、自動の page_view を切った設定を出す（GaScripts。root の Layout が、エラーページでないときだけ出す）
// - 計測に送る URL（下の page_location）が前に送ったものから変わるたびに、page_view を1回送る（Analytics。root の App に置くので、エラーページでは送らない）
//   許可していないクエリ（F8 の shown、/login の return_to など）だけが変わる移動では送らない（specs/008-izakaya-list-more の R-06、FR-011）
// - Google ログインから戻った直後の referrer（自サイトの /__/auth/ の URL）は、オリジンだけにして送る（app/lib/analytics-referrer.ts。F3 R-18）
// - page_location は、許可したクエリだけに絞った URL（app/lib/analytics-location.ts。F4 R-12）。page_view の前に gtag("set", { page_location }) でも置く
//   （gtag.js が自動で送るイベントが document.location の URL を送らないように。T061 のレビュー）
// - gtag.js が読み込めなくても（広告ブロックなど）、gtag は dataLayer に積むだけなので、画面は止まらない（FR-028）
import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

import { analyticsPageLocation, shouldSendPageView } from "~/lib/analytics-location";
import { analyticsReferrer } from "~/lib/analytics-referrer";

type Gtag = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

function gtagSrc(measurementId: string): string {
  return `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
}

/** gtag を用意して、自動の page_view を切った設定を積む（<head> の小さなスクリプト。下の ensureGtag も同じことをする） */
function initScript(measurementId: string): string {
  return `window.dataLayer=window.dataLayer||[];window.gtag=function(){dataLayer.push(arguments)};gtag("js",new Date());gtag("config",${JSON.stringify(measurementId)},{send_page_view:false});`;
}

/**
 * nonce は CSP のため（サーバーの描画だけ。ブラウザでは undefined。差分台帳 A-003）。
 * 2つとも付ける（CSP は 'strict-dynamic' なので、gtag.js の <script src> も nonce が無いと読まれない）
 */
export function GaScripts({ measurementId, nonce }: { measurementId: string; nonce?: string }) {
  return (
    <>
      <script async src={gtagSrc(measurementId)} nonce={nonce} suppressHydrationWarning />
      <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: initScript(measurementId) }} />
    </>
  );
}

/**
 * 最初に開いたのがエラーページだと、<head> のスクリプトが無い（GaScripts を出さない）。
 * そこからサイト内のリンクで移ったときは、ここで用意する。
 * そのとき React も、描き直した Layout の GaScripts の gtag.js を <head> に足す（設定のインラインのスクリプトは実行しない）。
 * gtag.js を2回読まないよう、同じ src の <script> が既にあれば足さない
 */
function ensureGtag(measurementId: string): Gtag {
  if (window.gtag) return window.gtag;
  const dataLayer = (window.dataLayer ??= []);
  // gtag.js は、配列ではなく arguments をそのまま積む形を読む（Google の手順のとおり）
  const gtag: Gtag = function () {
    // eslint-disable-next-line prefer-rest-params
    dataLayer.push(arguments);
  };
  window.gtag = gtag;
  gtag("js", new Date());
  gtag("config", measurementId, { send_page_view: false });
  const src = gtagSrc(measurementId);
  const loaded = [...document.scripts].some((script) => script.getAttribute("src") === src);
  if (!loaded) {
    const script = document.createElement("script");
    script.async = true;
    script.src = src;
    document.head.appendChild(script);
  }
  return gtag;
}

export function Analytics({ measurementId }: { measurementId: string | null }) {
  const { pathname, search } = useLocation();
  const lastSent = useRef<string | null>(null);
  useEffect(() => {
    if (!measurementId) return;
    const url = window.location.origin + pathname + search;
    // 前に送った絞った URL と比べる（パスとクエリの文字ではなく。specs/008-izakaya-list-more の R-06）
    if (!shouldSendPageView(lastSent.current, url)) return;
    // 許可したクエリ（locale・q[name_cont]・q[tags_id_all][]）だけにする（specs/004-izakaya R-12、FR-028）
    const pageLocation = analyticsPageLocation(url);
    lastSent.current = pageLocation;
    const gtag = ensureGtag(measurementId);
    // 自サイトの中継の URL だったときだけ、referrer を置き換える（そうでなければ、今までどおり gtag.js に任せる）
    const referrer = analyticsReferrer(document.referrer, window.location.origin);
    const replaced = referrer !== document.referrer;
    if (replaced) gtag("set", { page_referrer: referrer });
    // gtag.js が自動で送るイベント（user_engagement など）は document.location を使うので、page_view の前に、絞った URL を共通の値として置く
    gtag("set", { page_location: pageLocation });
    gtag("event", "page_view", {
      page_location: pageLocation,
      page_title: document.title,
      ...(replaced ? { page_referrer: referrer } : {}),
    });
  }, [measurementId, pathname, search]);
  return null;
}
