// Playwright の設定（specs/001-foundation/research.md R-12）。
// E2E 用のビルド（CLOUDFLARE_ENV=e2e）を vite preview（workerd）で動かし、Chromium で開く。
//
//   pnpm test:e2e      ふだんの E2E（project chromium）
//   pnpm screenshots   画面の撮影（project screenshots。ふだんは流さない）
//
// ブラウザ: CI は `pnpm exec playwright install --with-deps chromium` で入れる。
// 版の違う Chromium がすでに入っている環境では、PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH にその場所を入れる（CLAUDE.md）。
import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const launchOptions = executablePath ? { executablePath } : {};
const isCI = !!process.env.CI;
const scheme = process.env.E2E_HTTPS_KEY ? "https" : "http";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `${scheme}://localhost:${PORT}`,
    ignoreHTTPSErrors: true,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: /(screenshots|debug-touch)\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"], launchOptions },
    },
    { name: "webkit-iphone", testMatch: /debug-touch\.spec\.ts$/, use: { ...devices["iPhone 15"] } },
    { name: "chromium-touch", testMatch: /debug-touch\.spec\.ts$/, use: { ...devices["Pixel 7"], launchOptions } },
    {
      name: "screenshots",
      testMatch: /screenshots\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"], launchOptions },
    },
  ],
  webServer: {
    command: `pnpm build:e2e && pnpm exec vite preview --port ${PORT} --strictPort`,
    url: `${scheme}://localhost:${PORT}/robots.txt`,
    ignoreHTTPSErrors: true,
    reuseExistingServer: !isCI,
    timeout: 180_000,
  },
});
