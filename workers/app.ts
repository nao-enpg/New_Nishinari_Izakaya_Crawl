// Worker の入口。要求の順序と中身は workers/handler.ts（specs/001-foundation/contracts/http.md）、
// 定期の処理は workers/location-refresh.ts（座標の更新）と workers/session-cleanup.ts（期限切れのセッションの削除）。
import { createRequestHandler } from "react-router";

import { handleRequest } from "./handler";
import { placesServerKey, refreshLocations } from "./location-refresh";
import { runScheduledJobs } from "./scheduled";
import { cleanupExpiredSessions } from "./session-cleanup";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env) {
    return handleRequest(request, { appEnv: env.APP_ENV, env, app: (req) => requestHandler(req) });
  },
  // 定期の処理（staging と本番の Cron。毎時 23 分 UTC）。座標の更新（specs/002-data-migration の contracts/location-refresh.md、research.md R-09）
  // → 期限切れのセッションの削除（specs/003-auth-mypage の research.md R-20）の順に呼ぶ。片方が失敗しても、もう片方を動かす
  async scheduled(_controller, env) {
    await runScheduledJobs([
      { job: "location-refresh", run: () => refreshLocations({ db: env.DB, apiKey: placesServerKey(env), now: new Date() }) },
      { job: "session-cleanup", run: () => cleanupExpiredSessions({ db: env.DB, now: new Date() }) },
    ]);
  },
} satisfies ExportedHandler<Env>;
