import { configDefaults, defineConfig } from "vitest/config";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";

export default defineConfig(async () => {
  const migrations = await readD1Migrations("./migrations");
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: { TEST_MIGRATIONS: migrations },
          // マイグレーションを前もって当てない2つ目の D1。マイグレーションを途中の版まで当てるテストに使う
          // （test/helpers/migrate-to.ts。specs/002-data-migration/research.md R-04）
          d1Databases: { MIGRATION_TEST_DB: "migration-test-db" },
        },
      }),
    ],
    // app/ の中の `~/` を解く（tsconfig.json の paths）
    resolve: { tsconfigPaths: true },
    test: {
      setupFiles: ["./test/apply-migrations.ts"],
      // test/node/ は Node 上で動かす（vitest.scripts.config.ts）
      include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
      exclude: [...configDefaults.exclude, "test/node/**"],
    },
  };
});
