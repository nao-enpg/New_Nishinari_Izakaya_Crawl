// 表示の速さ（specs/001-foundation/spec.md の SC-006、research.md R-18）。
// スマホ幅で、キャッシュを使わず、遅い 4G 相当（下り 1.6Mbps、上り 750kbps、遅延 150ms。Lighthouse の携帯の既定）に絞って
// トップを開き、見出しとカード2枚が見えるまでが3秒以内であることを確かめる。
// - GA への通信は止める（e2e/fixtures.ts。外部への通信はすべて止まる）
// - Google Fonts の CSS には中身の無い CSS を返す。差し替えた応答には回線の模擬が効かないため、
//   接続と要求の往復（遅延 150ms × 4）を待ってから返し、その時間も含めて測る
// 本当の回線と端末での速さは、マージの後に staging で Nao の携帯で見る（quickstart の 5）。
import { EMPTY_CSS, expect, test } from "./fixtures";

const SLOW_4G = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};
const FONT_CSS_DELAY_MS = 150 * 4;
const BUDGET_MS = 3_000;

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("遅い 4G で、トップの見出しとカード2枚が3秒以内に見える", async ({ page, request }) => {
  // サーバー（vite preview）の起動直後の遅れを測らないよう、先に1回開いておく
  expect((await request.get("/")).status()).toBe(200);

  await page.route("https://fonts.googleapis.com/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, FONT_CSS_DELAY_MS));
    await route.fulfill({ status: 200, contentType: "text/css", body: EMPTY_CSS });
  });

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", SLOW_4G);

  const started = Date.now();
  await page.goto("/", { waitUntil: "commit" });
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible({ timeout: BUDGET_MS * 2 });
  await expect(main.getByRole("link", { name: "呑みに行く", exact: true })).toBeVisible({ timeout: BUDGET_MS * 2 });
  await expect(main.getByRole("link", { name: "呑み計画を立てる", exact: true })).toBeVisible({ timeout: BUDGET_MS * 2 });
  const elapsed = Date.now() - started;

  test.info().annotations.push({ type: "elapsed", description: `${elapsed}ms` });
  expect(elapsed, `${elapsed}ms`).toBeLessThanOrEqual(BUDGET_MS);
});
