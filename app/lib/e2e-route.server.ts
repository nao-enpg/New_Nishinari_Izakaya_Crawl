// E2E 用の経路（/__e2e/server-error）の判定（research.md R-11、contracts/http.md）。
// 500 のエラーページを E2E で確かめるため、E2E の環境（APP_ENV=e2e）でだけ、わざと失敗を投げる。
// ほかの環境（手元・staging・本番）では、存在しない URL と同じく 404 にする。test/e2e-route-guard.test.ts が4つの値で確かめる。
import type { AppEnv } from "./env.server";

export const E2E_SERVER_ERROR_MESSAGE = "e2e: intentional server error";

export function e2eServerError(appEnv: AppEnv): never {
  if (appEnv === "e2e") throw new Error(E2E_SERVER_ERROR_MESSAGE);
  throw new Response(null, { status: 404 });
}
