// 配色のコントラストの自動の検査（specs/001-foundation/spec.md の US1 シナリオ6、FR-005・FR-035、research.md R-13）。
// F1 の画面を、ライトとダーク × 日本語と英語で開き、axe の color-contrast の違反が無いことを確かめる。
// 写真の上の文字は axe が判定できない（「要確認」になる）ため、test/node/contrast.test.ts が地の色で確かめる。
import AxeBuilder from "@axe-core/playwright";

import { expect, F1_PAGES, open, test } from "./fixtures";

for (const target of F1_PAGES) {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const locale of ["ja", "en"] as const) {
      test(`${target.name}（${target.path}）: ${colorScheme}・${locale}`, async ({ page }) => {
        const response = await open(page, target.path, { locale, colorScheme });
        expect(response?.status()).toBe(target.status);
        const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
        const summary = results.violations.flatMap((violation) =>
          violation.nodes.map((node) => `${node.target.join(" ")}: ${node.failureSummary ?? ""}`),
        );
        expect(summary).toEqual([]);
      });
    }
  }
}
