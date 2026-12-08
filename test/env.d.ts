declare namespace Cloudflare {
  interface Env {
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
    /** マイグレーションを前もって当てない D1（vitest.config.ts。test/helpers/migrate-to.ts で使う） */
    MIGRATION_TEST_DB: D1Database;
  }
}
