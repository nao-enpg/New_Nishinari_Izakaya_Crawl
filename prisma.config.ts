import { defineConfig } from "prisma/config";

// datasource.url は接続に使わない（D1 にはアダプターでつなぐ）。
// これが無いと `prisma migrate diff` が何も出力せずに正常終了するため、置いておく（T27。research.md R-02）。
// マイグレーションの検査（scripts/check-migrations.ts）は、環境変数 PRISMA_DIFF_DATABASE_URL で一時の DB を指す。
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "migrations" },
  datasource: { url: process.env.PRISMA_DIFF_DATABASE_URL ?? "file:./prisma/dev.db" },
});
