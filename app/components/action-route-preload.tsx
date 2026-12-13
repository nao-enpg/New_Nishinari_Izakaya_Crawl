// 送り先の経路を、画面が動き出した後に先に読んでおく（specs/007-error-notices の research.md R-03、tasks.md T015。
// F5 の並べ替えの ReorderRoutePreload〈specs/005-plans の tasks.md T075・FR-016〉を共通にした）。
// React Router は、経路の情報（/__manifest）と経路の JavaScript を、初めて使うときに取りに行く。最初の送信のときに電波が無いと、
// clientAction が動く前に止まり、画面全体がエラーページになる（/__manifest の失敗）か、ページが読み直される（経路の JavaScript の失敗）。
// 先に読んでおけば、最初の送信も、2回目からと同じく clientAction が失敗を受け止める。
// - 経路の情報: 見えない <Form>（data-discover）を置くと、画面が動き出した後に /__manifest をまとめて取る
// - 経路の JavaScript: RoutePreloadLinks の <link rel="modulepreload">（経路の情報が届くと出る。PrefetchPageLinks は使わない。下を見る）
// 見えない <Form> と <link> は body の直下へ出す（本文の中に、操作でない form を増やさない。本文の form の数を数えるテスト・読み上げのため）。
// 画面が動き出すまでは何も描かない。
import { useContext } from "react";
import { createPortal } from "react-dom";
import {
  Form,
  type HTMLFormMethod,
  UNSAFE_DataRouterContext,
  UNSAFE_DataRouterStateContext,
  UNSAFE_FrameworkContext,
} from "react-router";

import { useHydrated } from "~/components/locale-link";

export type ActionRoutePreloadProps = {
  /** 送り先の URL（言語つきのパス。例 `/izakaya_plans/13/reorder?locale=ja`） */
  action: string;
  /** 見えないフォームの方法（送るときと同じ方法） */
  method: HTMLFormMethod;
  /** 経路の情報で当たったときに読む経路の ID（app/routes.ts のファイル名から React Router が付ける。例 `routes/izakaya-plan-reorder`） */
  routeId: string;
  /**
   * 経路の情報だけを先に取る、ほかの送り先（番号の入った経路。例 ほかの店の行の並べ替え）。React Router は、番号の入った経路への送信のたびに、
   * まだ取っていない URL の経路の情報（/__manifest）を取りに行く（fog of war）ので、通信が切れた後の最初の送信がエラーページにならないように、見えない <Form> で先に取る
   */
  discoverActions?: readonly string[];
};

export function ActionRoutePreload({ action, method, routeId, discoverActions = [] }: ActionRoutePreloadProps) {
  const hydrated = useHydrated();
  if (!hydrated) return null;
  return createPortal(
    <>
      <Form method={method} action={action} hidden aria-hidden="true" />
      {discoverActions
        .filter((other) => other !== action)
        .map((other) => (
          <Form key={other} method={method} action={other} hidden aria-hidden="true" />
        ))}
      <RoutePreloadLinks page={action} routeId={routeId} />
    </>,
    document.body,
  );
}

/**
 * 経路の JavaScript（経路本体・clientAction・取り込む部品）を <link rel="modulepreload"> で先に読む。
 * React Router の PrefetchPageLinks は使わない: これは経路の loader のデータ（`GET ….data`。経路の情報が届く前は「すべてに当たる経路」の loader も）まで
 * 先読みし、要求ごとに session の middleware が動くため。
 * 経路の情報（/__manifest）は、見えない <Form>（data-discover）で取る。届くと routes が差し替わり、状態が更新されて、ここが描き直される
 *
 * React Router の UNSAFE_ の文脈（DataRouterContext・DataRouterStateContext・FrameworkContext）を使う。版は package.json で固定している。
 * 版を上げて形が変わっても、例外を投げずに何も描かない（先読みが無くなるだけ）ようにした。先読みが無くなったことは、
 * e2e/plan-reorder.spec.ts の T075 のテスト（先読みが済むのを待つ）で分かる
 */
function RoutePreloadLinks({ page, routeId }: { page: string; routeId: string }) {
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  const manifest = useContext(UNSAFE_FrameworkContext)?.manifest;
  useContext(UNSAFE_DataRouterStateContext); // 経路の情報が届いた後の更新で、描き直すため
  if (typeof router?.match !== "function" || manifest?.routes === undefined) return null;
  const hrefs = new Set<string>();
  for (const match of router.match(page) ?? []) {
    if (match.route.id !== routeId) continue; // 経路の情報が届く前は、すべてに当たる経路に当たる。それは読まない
    const route = manifest.routes[match.route.id];
    if (route === undefined) continue;
    for (const href of [route.module, route.clientActionModule, ...(route.imports ?? [])]) if (typeof href === "string" && href !== "") hrefs.add(href);
  }
  return (
    <>
      {[...hrefs].map((href) => (
        <link key={href} rel="modulepreload" href={href} />
      ))}
    </>
  );
}
