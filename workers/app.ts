import { createRequestHandler } from "react-router";
import { isAuthProxyPath, proxyFirebaseAuth } from "../app/lib/auth/auth-proxy.server";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env) {
    // PoC d: /__/auth/* は React Router に渡さず、Firebase の authDomain へ中継する。
    // アプリのセキュリティヘッダーを付ける処理より前で返す（中継先のヘッダーを上書きしない）
    if (isAuthProxyPath(new URL(request.url).pathname)) {
      if (!env.FIREBASE_AUTH_DOMAIN) return new Response("Not Found", { status: 404 });
      return proxyFirebaseAuth(request, { authDomain: env.FIREBASE_AUTH_DOMAIN });
    }
    return requestHandler(request);
  },
} satisfies ExportedHandler<Env>;
