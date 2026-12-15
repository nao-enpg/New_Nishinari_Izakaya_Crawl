// エラーページ（specs/001-foundation/spec.md の US3 シナリオ1〜3・US1 シナリオ7、FR-017、research.md R-11、
// contracts/http.md「状態コード」、C-013・Q-006）。
// 404 と 500 を、サイトの枠（ヘッダー）と表示中の言語で出し、言語を保ってトップへ戻れる。500 では失敗の詳細を出さない。
import type { Page } from "@playwright/test";

import { expect, open, test, type Locale } from "./fixtures";

const NOT_FOUND: Record<Locale, { title: string; back: string; siteName: string }> = {
  ja: { title: "ページが見つかりません", back: "トップへ戻る", siteName: "西成泥酔旅行" },
  en: { title: "Page not found", back: "Back to top", siteName: "Nishinari Izakaya Crawl" },
};
const SERVER_ERROR: Record<Locale, string> = {
  ja: "エラーが発生しました",
  en: "Something went wrong",
};

/** E2E の環境でだけ失敗する経路（app/lib/e2e-route.server.ts）が投げる失敗のメッセージ。画面に出てはいけない */
const THROWN_MESSAGE = "e2e: intentional server error";

async function expectErrorFrame(page: Page, locale: Locale, title: string) {
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  // サイトの枠（ヘッダー）があり、フッターは無い（Q-003。F9 から、どの画面にも出さない。C-031）
  await expect(page.getByRole("banner").getByRole("link", { name: NOT_FOUND[locale].siteName, exact: true })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
  // 言語を保ってトップへ戻る
  const back = page.getByRole("main").getByRole("link", { name: NOT_FOUND[locale].back, exact: true });
  await expect(back).toHaveAttribute("href", `/?locale=${locale}`);
}

test.describe("404（存在しない URL）", () => {
  // /up は現行の Rails の死活の確認（作らない。FR-018）。/izakayas と /plans は F4・F5 で作ったので、存在しない店の /izakayas/999999 と、存在しない旅程表の /plans/999999 に替えた。
  // /__/auth/* は、F3 で中継の口ができ、E2E のビルドは合成の Firebase の設定が3つそろうので、中継先（.invalid）に届かず 502 になる。
  // そのため、この一覧から外した（「設定が無ければ 404」は test/handler.test.ts で確かめる。specs/003-auth-mypage の tasks.md T036）。
  // /Contact は大文字と小文字を区別するので 404（現行の Rails と同じ）
  // /izakayas/favorites は現行では常に 500 で、作らない（D-X02、R07）。:id の形に合わないので 404（P5 の台帳の照合で足した）
  for (const path of ["/no-such-page", "/up", "/izakayas/999999", "/izakayas/favorites", "/plans/999999", "/Contact", "/TERMS"]) {
    test(`${path} は 404`, async ({ page }) => {
      const response = await open(page, path);
      expect(response?.status()).toBe(404);
      await expectErrorFrame(page, "ja", NOT_FOUND.ja.title);
    });
  }

  test("英語で表示中なら、英語のエラーページ", async ({ page }) => {
    const response = await open(page, "/no-such-page", { locale: "en" });
    expect(response?.status()).toBe(404);
    await expectErrorFrame(page, "en", NOT_FOUND.en.title);
  });

  test("戻るリンクで、言語を保ってトップへ戻れる", async ({ page }) => {
    await open(page, "/no-such-page", { locale: "en" });
    await page.getByRole("main").getByRole("link", { name: NOT_FOUND.en.back, exact: true }).click();
    await expect(page).toHaveURL(/\/\?locale=en$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome to DEEP OSAKA");
  });

  for (const [method, path] of [
    ["POST", "/contact"],
    ["POST", "/"],
    ["PUT", "/terms"],
    ["DELETE", "/privacy_policy"],
    ["POST", "/no-such-page"],
  ] as const) {
    test(`${method} ${path} は 405 ではなく 404（現行の Rails と同じ）`, async ({ request, baseURL }) => {
      // Playwright の request は Origin も Sec-Fetch-Site も付けず、付けないと入口の CSRF の確かめで 403 になるので、サイトのオリジンを付ける
      const response = await request.fetch(path, { method, form: { a: "1" }, headers: { Origin: new URL(baseURL!).origin } });
      expect(response.status()).toBe(404);
      expect(await response.text()).toContain(NOT_FOUND.ja.title);
    });
  }

  test("Origin も Sec-Fetch-Site も無い POST /contact は、ルートを見る前に 403（素の文字 Forbidden）", async ({ request }) => {
    const response = await request.fetch("/contact", { method: "POST", form: { a: "1" } });
    expect(response.status()).toBe(403);
    expect(await response.text()).toBe("Forbidden");
  });
});

test.describe("500（サーバーの失敗）", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`同じ枠で出て、失敗の詳細は出ない（${locale}）`, async ({ page }) => {
      const response = await open(page, "/__e2e/server-error", { locale });
      expect(response?.status()).toBe(500);
      await expectErrorFrame(page, locale, SERVER_ERROR[locale]);
      const html = await page.content();
      expect(html).not.toContain(THROWN_MESSAGE);
      expect(html).not.toMatch(/\bat [\w.<>]+ \(/); // スタックの行
    });
  }
});
