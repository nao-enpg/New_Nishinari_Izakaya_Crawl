// Worker の入口。要求の順序と中身は workers/handler.ts（specs/001-foundation/contracts/http.md）、定期の処理は workers/location-refresh.ts。
import { createRequestHandler } from "react-router";

import { handleRequest } from "./handler";
import { placesServerKey, refreshLocations } from "./location-refresh";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env) {
    return handleRequest(request, { appEnv: env.APP_ENV, env, app: (req) => requestHandler(req) });
  },
  // 座標の定期の更新（staging と本番の Cron。specs/002-data-migration の contracts/location-refresh.md、research.md R-09）
  async scheduled(_controller, env) {
    await refreshLocations({ db: env.DB, apiKey: placesServerKey(env), now: new Date() });
  },
} satisfies ExportedHandler<Env>;
