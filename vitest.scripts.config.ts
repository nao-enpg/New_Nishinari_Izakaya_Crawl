// scripts/ の下（移行の下準備など、Node で動かすスクリプト）のテスト。
// アプリのテスト（vitest.config.ts）は Workers 上で動くので、設定を分けている。
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "scripts",
    environment: "node",
    include: ["scripts/**/*.test.ts"],
  },
});
