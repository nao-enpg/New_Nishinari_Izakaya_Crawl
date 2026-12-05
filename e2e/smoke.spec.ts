// 仮のテスト（T012）。この作業環境で E2E が動くことを確かめる。T030 以降の本物ができたら消す。
// 確かめた結果（2026-12-05）: vite preview で public/_headers が静的ファイルに効く。public/.assetsignore も効く。
import { expect, open, test } from "./fixtures";

test("雛形のトップが開ける", async ({ page }) => {
  const response = await open(page, "/");
  expect(response?.status()).toBe(200);
  await expect(page.locator("main")).toBeVisible();
});

test("public/images/README.md は配らない（public/.assetsignore）", async ({ request }) => {
  const response = await request.get("/images/README.md");
  expect(response.status()).toBe(404);
});
