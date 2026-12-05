// E2E 用の経路（/__e2e/server-error）が、E2E の環境のほかでは閉じていること（research.md R-11、憲法 VI）。
// 判定の関数は APP_ENV を引数で受けるので、4つの環境の値を渡して確かめる。
import { describe, expect, it } from "vitest";

import { E2E_SERVER_ERROR_MESSAGE, e2eServerError } from "../app/lib/e2e-route.server";

describe("e2eServerError", () => {
  it("e2e では失敗を投げる（500 のエラーページを確かめるため）", () => {
    expect(() => e2eServerError("e2e")).toThrowError(E2E_SERVER_ERROR_MESSAGE);
  });

  it.each(["local", "staging", "production"] as const)("%s では 404 の応答を投げる", (appEnv) => {
    let thrown: unknown;
    try {
      e2eServerError(appEnv);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(404);
  });
});
