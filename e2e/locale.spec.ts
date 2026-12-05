// 言語の切り替えと、言語を保つリンク（specs/001-foundation/spec.md の US1 シナリオ2〜5、contracts/locale.md、D-008・D-009）。
// JavaScript を切った状態でも、表示・切り替え・リンクの移動ができる（spec の Edge Cases）。
import type { Page } from "@playwright/test";

import { expect, open, test } from "./fixtures";

const header = (page: Page) => page.getByRole("banner");

for (const javaScriptEnabled of [true, false]) {
  test.describe(`JavaScript ${javaScriptEnabled ? "あり" : "なし"}`, () => {
    test.use({ javaScriptEnabled });

    test("EN を押すと同じページが英語になり、JP で日本語に戻る", async ({ page }) => {
      await open(page, "/");
      await header(page).getByRole("link", { name: "EN", exact: true }).click();
      await expect(page).toHaveURL(/\/\?locale=en$/);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(header(page).getByRole("link", { name: "Nishinari Izakaya Crawl", exact: true })).toBeVisible();

      await header(page).getByRole("link", { name: "JP", exact: true }).click();
      await expect(page).toHaveURL(/\/\?locale=ja$/);
      await expect(page.locator("html")).toHaveAttribute("lang", "ja");
      await expect(header(page).getByRole("link", { name: "西成泥酔旅行", exact: true })).toBeVisible();
    });

    test("言語以外のクエリは、切り替えても残る", async ({ page }) => {
      await open(page, "/?foo=1");
      await header(page).getByRole("link", { name: "EN", exact: true }).click();
      await expect(page).toHaveURL(/\/\?foo=1&locale=en$/);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
    });

    // 移った先の画面ができるのは US2（問い合わせ・規約・プライバシーポリシー）と F4・F5（一覧）。
    // それまではエラーページ（404）になるが、表示中の言語は保たれる（Q-006: エラーページは表示中の言語）。
    const links = [
      { where: "ヘッダーのサイト名", name: "Nishinari Izakaya Crawl", path: "/" },
      { where: "カード（呑みに行く）", name: "Go Drinking", path: "/izakayas" },
      { where: "カード（呑み計画を立てる）", name: "Make a Drinking Plan", path: "/plans" },
      { where: "フッター（お問い合わせ）", name: "Contact Us", path: "/contact" },
      { where: "フッター（利用規約）", name: "Terms of Use", path: "/terms" },
      { where: "フッター（プライバシーポリシー）", name: "Privacy Policy", path: "/privacy_policy" },
    ];
    for (const link of links) {
      test(`英語のまま、${link.where}をたどっても英語`, async ({ page }) => {
        await open(page, "/", { locale: "en" });
        await page.getByRole("link", { name: link.name, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`${link.path.replaceAll("/", "\\/")}\\?locale=en$`));
        await expect(page.locator("html")).toHaveAttribute("lang", "en");
      });
    }
  });
}

// # はサーバーに届かないので、サーバーで描いたリンクには無い。ブラウザで動き出した後に足す（contracts/locale.md）
test("ページ全体を読み込んだときも、JP / EN のリンクに # が残る（JavaScript あり）", async ({ page }) => {
  await open(page, "/terms?locale=ja#sec");
  await expect(header(page).getByRole("link", { name: "EN", exact: true })).toHaveAttribute("href", "/terms?locale=en#sec");
  await expect(header(page).getByRole("link", { name: "JP", exact: true })).toHaveAttribute("href", "/terms?locale=ja#sec");
});

test.describe("未知の言語の指定は日本語で、エラーにしない（D-009、S-05）", () => {
  for (const query of ["?locale=fr", "?locale=EN", "?locale=", "?locale=%3Cscript%3E", "?locale[]=en"]) {
    test(`/${query}`, async ({ page }) => {
      const response = await page.goto(`/${query}`);
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", "ja");
      await expect(header(page).getByRole("link", { name: "西成泥酔旅行", exact: true })).toBeVisible();
    });
  }
});
