// CSP（差分台帳 A-003、workers/security-headers.ts、app/entry.server.tsx）。
// 主な画面で違反が0件であることは、すべてのテストで fixtures.ts の cspViolations が確かめる。ここでは、入り込んだ HTML のスクリプトが止まることを確かめる。
import { expect, open, test } from "./fixtures";
import { waitForHydration } from "./helpers/login";

test.describe("入り込んだ HTML のスクリプトは動かない", () => {
  test("innerHTML で足した <img onerror> は CSP に止められる", async ({ page, cspViolations }) => {
    await open(page, "/", { locale: "ja" });
    await waitForHydration(page);
    await page.evaluate(() => {
      const box = document.createElement("div");
      box.innerHTML = '<img src="/__e2e/no-such-image.png" alt="" onerror="window.__e2eInjected = true">';
      document.body.appendChild(box);
    });
    await expect.poll(() => cspViolations.map((v) => v.directive)).toContain("script-src-attr");
    expect(await page.evaluate(() => (window as unknown as { __e2eInjected?: boolean }).__e2eInjected)).toBeUndefined();
    // わざと起こした違反なので、共通の確かめ（0件）から外す
    cspViolations.splice(0);
  });

  // 'strict-dynamic' は、DOM の関数（createElement など）で足したスクリプトを通す（Maps JS・gtag.js が足すスクリプトのため。CSP の仕様どおり）。
  // 止まるのは、HTML として読み込まれた（パーサーが入れた）nonce の無いスクリプト。入り込んだ HTML の形に近い srcdoc の iframe で確かめる（srcdoc は親の CSP を引き継ぐ）。
  test("HTML として入り込んだ nonce の無い <script> は動かない", async ({ page, cspViolations }) => {
    const refused: string[] = [];
    page.on("console", (message) => {
      if (message.text().includes("Content Security Policy")) refused.push(message.text());
    });
    await open(page, "/", { locale: "ja" });
    await waitForHydration(page);
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const frame = document.createElement("iframe");
          frame.addEventListener("load", () => resolve(), { once: true });
          frame.srcdoc = '<p id="e2e-srcdoc">入り込んだ HTML</p><script>parent.__e2eInjected = true</script>';
          document.body.appendChild(frame);
        }),
    );
    // iframe の中身は読み込まれた（CSP で iframe ごと止まったのではない）
    await expect(page.frameLocator("iframe[srcdoc]").locator("#e2e-srcdoc")).toHaveText("入り込んだ HTML");
    expect(await page.evaluate(() => (window as unknown as { __e2eInjected?: boolean }).__e2eInjected)).toBeUndefined();
    await expect.poll(() => refused.length + cspViolations.length).toBeGreaterThan(0);
    // わざと起こした違反なので、共通の確かめ（0件）から外す
    cspViolations.splice(0);
  });

  test("画面が動き出し、自前のインラインのスクリプト（gtag の設定）が動く", async ({ page }) => {
    await open(page, "/", { locale: "ja" });
    await waitForHydration(page);
    // gtag の設定のインラインのスクリプトが nonce で動いた（dataLayer に config が積まれる）
    const hasConfig = await page.evaluate(() =>
      Array.from((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? []).some((entry) => entry?.[0] === "config"),
    );
    expect(hasConfig).toBe(true);
  });
});
