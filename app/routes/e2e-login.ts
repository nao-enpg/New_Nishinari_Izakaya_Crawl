// テスト用ログインの口（POST /__e2e/login。E2E のビルドだけ。specs/003-auth-mypage の contracts/test-login.md、research.md R-21、FR-028、tasks.md T045）。
// - 経路は app/routes.ts が、ビルドの時に CLOUDFLARE_ENV が e2e のときだけ足す。経路の中でも、APP_ENV が e2e でなければ 404 にする（二重の守り）。
// - 画面の部品の無い経路（resource route）。型は手で書く（pnpm typecheck の型の生成は CLOUDFLARE_ENV を付けずに動き、この経路の +types を作らないため）。
// - 処理は app/lib/auth/test-login.server.ts の handleE2eLogin（ここに置くと、loader・action 以外の export が `.server` に依り、React Router がビルドを止める）。
//   action は PUT・PATCH・DELETE も受けるので、方法も確かめる。loader は、いつも 404 を投げる（loader が無いと GET が 400 になるため。research.md R-08 の実験）。
// - 目印の値は、実行時に使う（handleE2eLogin に渡し、成功の応答のヘッダー x-e2e-marker に入る。使わない値は、ビルドで縮めるときに消えうるため）。
//   scripts/check-build-artifacts.ts と app/lib/auth/firebase-client.e2e.ts の同じ値と、文字のまま合わせる（共有のモジュールにしない。共有のコードに置くと staging・本番のビルドに入るため）。
import { env } from "cloudflare:workers";

import { handleE2eLogin } from "~/lib/auth/test-login.server";
import { getAppEnv } from "~/lib/env.server";

const E2E_TEST_LOGIN_MARKER = "e2e-test-login-marker-f479742e20e8901a";

/** GET などで開かれたときは、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404 });
}

export async function action({ request }: { request: Request }): Promise<Response> {
  const response = await handleE2eLogin(request, { appEnv: getAppEnv(), marker: E2E_TEST_LOGIN_MARKER, db: env.DB });
  if (response.status === 404) throw response;
  return response;
}
