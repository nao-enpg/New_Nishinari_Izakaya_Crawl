// 画面の撮影（specs/001-foundation/research.md R-12、SC-008）。`pnpm screenshots` で流す（ふだんの `pnpm test:e2e` には含まない）。
// - スマホ幅（390×844、DPR 2、ページ全体）: トップ・問い合わせ・規約・プライバシー・404・500
// - PC 幅（1280×800）: トップと問い合わせ
// - それぞれライト／ダーク × 日本語／英語。JPEG で保存する
// - 保存先は SCREENSHOTS_DIR（既定は specs/001-foundation/screenshots/。後の機能でも使う）
// - 見た目を正しく撮るため、Google Fonts だけは本物に届ける（届かなければ端末のフォントで撮れる）。GA などほかの外部は止めたまま
// - 画面に出るのは、サイトの固定の文言だけ（利用者のデータは無い。CLAUDE.md「画面の撮影は合成データで行う」）
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, open, test } from "./fixtures";

const OUT_DIR = resolve(process.env.SCREENSHOTS_DIR ?? "specs/001-foundation/screenshots");

const PAGES = [
  { slug: "top", path: "/", status: 200, desktop: true },
  { slug: "contact", path: "/contact", status: 200, desktop: true },
  { slug: "terms", path: "/terms", status: 200, desktop: false },
  { slug: "privacy-policy", path: "/privacy_policy", status: 200, desktop: false },
  { slug: "404", path: "/no-such-page", status: 404, desktop: false },
  { slug: "500", path: "/__e2e/server-error", status: 500, desktop: false },
] as const;

const DEVICES = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, fullPage: true },
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, fullPage: false },
} as const;

test.beforeAll(() => {
  mkdirSync(OUT_DIR, { recursive: true });
});

for (const [device, settings] of Object.entries(DEVICES)) {
  test.describe(device, () => {
    test.use({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor });

    for (const target of PAGES) {
      if (device === "desktop" && !target.desktop) continue;
      for (const colorScheme of ["light", "dark"] as const) {
        for (const locale of ["ja", "en"] as const) {
          const name = `${target.slug}-${device}-${colorScheme}-${locale}.jpg`;
          test(name, async ({ page }) => {
            await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.continue());
            const response = await open(page, target.path, { locale, colorScheme });
            expect(response?.status()).toBe(target.status);
            await page.waitForLoadState("networkidle");
            await page.evaluate(() => document.fonts.ready);
            await page.screenshot({ path: join(OUT_DIR, name), type: "jpeg", quality: 70, fullPage: settings.fullPage });
          });
        }
      }
    }
  });
}
