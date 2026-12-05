// Worker の入口。順序と中身は workers/handler.ts（specs/001-foundation/contracts/http.md）。
import { createRequestHandler } from "react-router";

import { handleRequest } from "./handler";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env) {
    return handleRequest(request, { appEnv: env.APP_ENV, app: (req) => requestHandler(req) });
  },
} satisfies ExportedHandler<Env>;
