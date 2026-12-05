// scripts/ の下（移行の下準備など、Node で動かすスクリプト）のテストと、test/node/ の下（設定ファイルの約束、配色の計算）のテスト。
// アプリのテスト（vitest.config.ts）は Workers 上で動くので、設定を分けている。
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "scripts",
    environment: "node",
    include: ["scripts/**/*.test.ts", "test/node/**/*.test.ts"],
  },
});
