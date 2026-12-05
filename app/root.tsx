// 共通の枠（specs/001-foundation/research.md R-06・R-08・R-09、contracts/head.md、FR-001〜FR-003・FR-012）。
// - Layout: <html lang>、<head>、ヘッダー、フラッシュの表示場所、本文（フッターはトップの画面だけが出す）
// - ErrorBoundary: エラーページ（404・500）
// - middleware: フラッシュの Cookie を読み、同じ応答で消す
// - loader: オリジン・測定 ID・フラッシュ（data-model.md の RootLoaderData。秘密の値は返さない）
// - meta: 題名・説明・OGP・canonical（app/lib/meta.ts）
// - 計測: 測定 ID があり、エラーページでないときだけ（app/components/analytics.tsx）
import {
  createContext,
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
  useRouteError,
  useRouteLoaderData,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";
import { Analytics, GaScripts } from "~/components/analytics";
import { ErrorPage } from "~/components/error-page";
import { FlashMessage } from "~/components/flash-message";
import { SiteHeader } from "~/components/site-header";
import { useLocale, useT } from "~/i18n";
import { getGaMeasurementId } from "~/lib/env.server";
import { consumeFlash, FLASH_MESSAGE_KEYS, type Flash } from "~/lib/flash.server";
import { buildMeta } from "~/lib/meta";

const flashContext = createContext<Flash | null>(null);

export const middleware: Route.MiddlewareFunction[] = [
  async ({ request, context }, next) => {
    const { flash, setCookie } = consumeFlash(request, FLASH_MESSAGE_KEYS);
    context.set(flashContext, flash);
    const response = await next();
    if (setCookie) response.headers.append("Set-Cookie", setCookie);
    return response;
  },
];

export function loader({ request, context }: Route.LoaderArgs) {
  return {
    origin: new URL(request.url).origin,
    gaMeasurementId: getGaMeasurementId(),
    flash: context.get(flashContext),
  };
}

// どの画面も同じ形（題名はサイト名だけ。現行どおり。contracts/head.md）。子の経路は meta を持たず、これを使う
export const meta: Route.MetaFunction = ({ loaderData, location }) =>
  buildMeta({ origin: loaderData?.origin, pathname: location.pathname, search: location.search });

/** BIZ UDPGothic（太さ 400 と 700）。S-01 */
const FONTS_CSS = "https://fonts.googleapis.com/css2?family=BIZ+UDPGothic:wght@400;700&display=swap";

/**
 * Google Fonts の CSS を、描画を止めずに読む（S-01、FR-028）。
 * ふつうの <link rel="stylesheet"> だと、CSS が届くまで最初の描画が待たされ、Google が遅い・返ってこないと画面全体が出ない。
 * 文字は先に端末のフォントで出て、届いたら BIZ UDPGothic に替わる。JavaScript が無いときは <noscript> の <link> で読む。
 */
const LOAD_FONTS_SCRIPT = `(function(){var l=document.createElement("link");l.rel="stylesheet";l.href=${JSON.stringify(FONTS_CSS)};document.head.appendChild(l)})();`;

export const links: Route.LinksFunction = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
  { rel: "icon", href: "/favicon.ico" },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const locale = useLocale();
  const t = useT();
  // エラーページでは loader のデータが無いことがある
  const data = useRouteLoaderData<typeof loader>("root");
  const flash = data?.flash ?? null;
  // エラーページ（404・500）では計測を読み込まない（現行の静的なエラーページと同じ。research.md R-10）
  const error = useRouteError();
  const gaMeasurementId = error ? null : (data?.gaMeasurementId ?? null);
  return (
    <html lang={locale}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
        <script dangerouslySetInnerHTML={{ __html: LOAD_FONTS_SCRIPT }} />
        <noscript>
          <link rel="stylesheet" href={FONTS_CSS} />
        </noscript>
        {gaMeasurementId && <GaScripts measurementId={gaMeasurementId} />}
      </head>
      <body className="min-h-svh">
        <SiteHeader />
        {flash && (
          <div className="mx-auto max-w-6xl px-4 pt-4">
            <FlashMessage type={flash.type} message={t.flash.messages[flash.key]} />
          </div>
        )}
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const { gaMeasurementId } = useLoaderData<typeof loader>();
  return (
    <>
      <Analytics measurementId={gaMeasurementId} />
      <Outlet />
    </>
  );
}

// エラーページ（FR-017、research.md R-11）。Layout（ヘッダーなど）の中に、表示中の言語で出す。
// 状態コードだけを使い、失敗の詳細は出さない（本番のビルドでは、React Router もブラウザに詳細を送らない）
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <ErrorPage status={isRouteErrorResponse(error) ? error.status : 500} />;
}
