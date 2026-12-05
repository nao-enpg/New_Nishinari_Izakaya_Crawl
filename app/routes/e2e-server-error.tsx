// /__e2e/server-error: E2E の環境でだけ 500 になる経路。ほかの環境では 404（app/lib/e2e-route.server.ts）。
import { e2eServerError } from "~/lib/e2e-route.server";
import { getAppEnv } from "~/lib/env.server";

export function loader() {
  return e2eServerError(getAppEnv());
}

// loader が必ず投げるので、描かれることは無い（root の ErrorBoundary が出す）
export default function E2eServerError() {
  return null;
}
