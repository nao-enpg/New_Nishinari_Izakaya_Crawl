// Worker の入口。順序と中身は workers/handler.ts（specs/001-foundation/contracts/http.md）。
import { createRequestHandler } from "react-router";
import { isAuthProxyPath, proxyFirebaseAuth } from "../app/lib/auth/auth-proxy.server";

import { handleRequest } from "./handler";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env) {
    // PoC d（poc/staging だけ。main に入れない）: /__/auth/* は React Router に渡さず、Firebase の authDomain へ中継する。
    // F1 の入口（https への転送・セキュリティヘッダー・要求のログ）より前で返す（中継先のヘッダーを上書きしない。
    // 中継の URL を要求のログに出さない）。F3 では workers/handler.ts の 2 に移す。
    // Firebase の設定が無い環境（手元・e2e・本番）では中継せず、F1 と同じく React Router の 404 にする
    if (env.FIREBASE_AUTH_DOMAIN && isAuthProxyPath(new URL(request.url).pathname)) {
      return proxyFirebaseAuth(request, { authDomain: env.FIREBASE_AUTH_DOMAIN });
    }
    return handleRequest(request, { appEnv: env.APP_ENV, app: (req) => requestHandler(req) });
  },
} satisfies ExportedHandler<Env>;
