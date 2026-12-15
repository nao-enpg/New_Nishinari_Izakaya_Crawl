// エラーページ（FR-017、docs/legacy/screens.md S11、research.md R-11、C-013・Q-006）。
// サイトの枠（ヘッダー）の中に、表示中の言語で出し、言語を保ってトップへ戻れるようにする。
// 404 と 405（GET・HEAD 以外の要求。入口で 404 に直す）は「見つかりません」、それ以外は「エラーが発生しました」。
// 失敗の詳細（メッセージ・スタック）は出さない。失敗はログに出す（app/entry.server.tsx）。
// F7（specs/007-error-notices の research.md R-11、contracts/screens.md の 6、tasks.md T047）:
// - ブラウザの中で画面を移るときに通信が切れて loader のデータを取れなかったときは、通信の形（状態コードの数字を出さず、errors.network_error.*）
// - 通信の失敗かは isNetworkError で決める。ブラウザで動き出した後だけ見る（useInBrowser）。サーバーの描画と、動き出す前の描画（hydration）は、
//   これまでどおり状態コードで決める（サーバーの描画と食い違わないように）
// F9（specs/009-design-refresh の contracts/screens.md の 9、docs/design.md の 3・5、FR-015、tasks.md T033）: 構成・文言・操作は今のまま。
// 見出し（h1）の書体と太さは base の層（font-bold は付けない）。「トップへ戻る」は 44px の高さ（h-10 で縮めない）
import { useSyncExternalStore } from "react";
import { isRouteErrorResponse } from "react-router";

import { LocaleLink } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { useT } from "~/i18n";

export function isNotFoundStatus(status: number): boolean {
  return status === 404 || status === 405;
}

/** fetch が届かなかったときの決まった文（Chrome・Safari・Firefox） */
const FETCH_FAILURE_MESSAGES: ReadonlySet<string> = new Set([
  "Failed to fetch", // Chrome
  "Load failed", // Safari
  "NetworkError when attempting to fetch resource.", // Firefox
]);

/**
 * 通信の失敗か（R-11。純粋）: エラーの応答でない TypeError で、オフライン（online が false）か、文が fetch の失敗の決まった文のときだけ。
 * 応答の途中で切れた（cause が TypeError の Error。research.md R-03）も通信の失敗。ほかの TypeError（画面のバグ）と、TypeError でない Error
 * （本番で中身を消したサーバーの失敗など）は通信と言わない（500 の形のまま）。
 * online には、ブラウザの navigator.onLine を渡す
 */
export function isNetworkError(error: unknown, online: boolean): boolean {
  if (isRouteErrorResponse(error)) return false;
  // 応答の途中で切れた（turbo-stream の読み取りの失敗。cause が TypeError）は、帯の分け方（app/lib/action-failure.ts の classifyThrown）と同じく通信の失敗
  if (error instanceof Error && !(error instanceof TypeError) && error.cause instanceof TypeError) return true;
  if (!(error instanceof TypeError)) return false;
  return !online || FETCH_FAILURE_MESSAGES.has(error.message);
}

const subscribeNothing = () => () => {};

/**
 * ブラウザで動き出した後か。サーバーの描画と、動き出す前の描画（hydration）では false、その後と、動き出した後に初めて描くときは true。
 * 動き出した後の画面の移動で出るエラーページは、最初の描画から true なので、500 の形が一瞬出ることは無い
 */
function useInBrowser(): boolean {
  return useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
}

/** root の ErrorBoundary が出すエラーページ。ブラウザの中の通信の失敗は通信の形、ほかは状態コード（エラーの応答でなければ 500）で決める */
export function RouteErrorPage({ error }: { error: unknown }) {
  const inBrowser = useInBrowser();
  if (inBrowser && isNetworkError(error, navigator.onLine)) return <ErrorPage network />;
  return <ErrorPage status={isRouteErrorResponse(error) ? error.status : 500} />;
}

export type ErrorPageProps = { status: number; network?: false } | { network: true; status?: undefined };

export function ErrorPage(props: ErrorPageProps) {
  const t = useT();
  if (props.network === true) {
    // 通信の失敗には状態コードが無いので、数字を出さない
    return <ErrorFrame title={t.errors.network_error.title} body={t.errors.network_error.body} backToTop={t.errors.back_to_top} />;
  }
  const notFound = isNotFoundStatus(props.status);
  return (
    <ErrorFrame
      status={notFound ? 404 : props.status}
      title={notFound ? t.errors.not_found.title : t.errors.server_error.title}
      body={notFound ? t.errors.not_found.body : t.errors.server_error.body}
      backToTop={t.errors.back_to_top}
    />
  );
}

function ErrorFrame({ status, title, body, backToTop }: { status?: number; title: string; body: string; backToTop: string }) {
  return (
    <main className="mx-auto flex min-h-[calc(100svh-3.5rem-var(--nav-offset))] max-w-xl flex-col items-center justify-center gap-4 px-4 py-12 text-center">
      {status !== undefined && (
        <p aria-hidden="true" className="text-6xl font-bold tracking-wider text-primary md:text-7xl">
          {status}
        </p>
      )}
      <h1 className="text-2xl md:text-3xl">{title}</h1>
      <p className="text-muted-foreground">{body}</p>
      <Button asChild size="lg" className="mt-2 px-5 text-base">
        <LocaleLink to="/">{backToTop}</LocaleLink>
      </Button>
    </main>
  );
}
