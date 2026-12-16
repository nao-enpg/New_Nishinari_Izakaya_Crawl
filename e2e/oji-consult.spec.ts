// 西成おぢに相談（specs/010-oji-consult の spec.md の US1 の受け入れの場面 1〜6、FR-001〜FR-005・FR-027、SC-001・SC-002、
// contracts/screens.md の 1・2、tasks.md T021）。
// - 合成データ（pnpm db:reset の後）と、E2E のビルドの差し替えの Gemini（app/lib/oji/gemini-client.e2e.server.ts。外に通信しない）だけを使う
// - 相談するテストは、どれもテストごとに新しい人（uniqueGoogleSub）でログインする（e2e/helpers/oji.ts）
// - Gemini を呼ぶのはサーバーなので、ブラウザの要求の差し替えでは止められない。本物を呼ばないことはビルドの検査（scripts/check-build-artifacts.ts の
//   --expect-present）で守り、ここでは、ブラウザから generativelanguage.googleapis.com への要求が無いことだけを確かめる
// - 店名は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET から読む。差し替えは、載せている店のうち番号の小さい2店（1・2）をすすめる
import type { Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { waitForHydration } from "./helpers/login";
import {
  chooseOjiAnswer,
  loginAsNewPerson,
  OJI_STUB,
  OJI_TEXTS,
  ojiButton,
  ojiSheet,
  openOjiSheet,
  readOjiRecommendations,
} from "./helpers/oji";

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;

/** ブラウザから Gemini の宛先へ出た要求の数を数える（FR-027） */
function countGeminiRequests(page: Page): () => number {
  let count = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).hostname === "generativelanguage.googleapis.com") count += 1;
  });
  return () => count;
}

/** /oji/answers の応答を少し遅らせる（考え中の表示を確かめるため。中身は変えない） */
async function delayAnswers(page: Page, ms: number): Promise<void> {
  await page.route(
    (url) => url.pathname === "/oji/answers",
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      await route.continue();
    },
  );
}

test.describe("おぢのボタン（場面 1、FR-001）", () => {
  test("ログイン中に、トップ・居酒屋一覧・詳細・旅程表の一覧・マイページにボタンがあり、名前は「西成おぢに相談」、押せる大きさは 44px 以上", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    for (const path of ["/", "/izakayas", "/izakayas/1", "/plans", "/profile"]) {
      await open(page, path, { locale: "ja" });
      await waitForHydration(page);
      const button = ojiButton(page, "ja");
      await expect(button, path).toBeVisible();
      const box = await button.boundingBox();
      expect(box, path).not.toBeNull();
      expect(box!.width, path).toBeGreaterThanOrEqual(44);
      expect(box!.height, path).toBeGreaterThanOrEqual(44);
    }
  });

  test("404 と 500 のエラーページには無い（ログイン中）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    for (const path of ["/no-such-page", "/__e2e/server-error"]) {
      await open(page, path, { locale: "ja" });
      await waitForHydration(page);
      await expect(page.locator("html[data-hydrated]")).toHaveCount(1);
      await expect(ojiButton(page, "ja"), path).toHaveCount(0);
    }
  });

  test("/login には無い", async ({ page }) => {
    await open(page, "/login", { locale: "ja" });
    await waitForHydration(page);
    await expect(ojiButton(page, "ja")).toHaveCount(0);
  });

  test.describe("JavaScript を止めた画面", () => {
    test.use({ javaScriptEnabled: false });

    test("ボタンは無い", async ({ page }) => {
      for (const path of ["/", "/izakayas"]) {
        await open(page, path, { locale: "ja" });
        await expect(ojiButton(page, "ja"), path).toHaveCount(0);
      }
    });
  });
});

test.describe("相談の流れ（場面 2〜5、FR-002〜FR-004）", () => {
  test("押すとシートが開き、フォーカスが中に移り、後ろを押せない。あいさつと1問目と「1/3」", async ({ page }, testInfo) => {
    const geminiRequests = countGeminiRequests(page);
    await loginAsNewPerson(page, testInfo, "ja", "/izakayas");
    const sheet = await openOjiSheet(page, "ja");
    await expect(sheet.getByText(OJI_STUB.ja.greeting, { exact: true })).toBeVisible();
    await expect(sheet.getByText("1/3", { exact: true })).toBeVisible();
    for (const choice of OJI_STUB.ja.choices[0]) await expect(sheet.getByRole("button", { name: choice, exact: true })).toBeVisible();
    // フォーカスはシートの中
    expect(await sheet.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    // 後ろの画面は読み上げからも外れ（aria-hidden）、押せない
    await expect(page.getByRole("main")).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).pointerEvents)).toBe("none");
    // Esc で閉じると、フォーカスはボタンに戻る
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(ojiButton(page, "ja")).toBeFocused();
    expect(geminiRequests()).toBe(0);
  });

  test("3問に答えると、考え中の表示（role=status）が出て、おすすめの店（載せている店の 1・2）と理由が出る。前の質問と答えは上に残る", async ({ page }, testInfo) => {
    const geminiRequests = countGeminiRequests(page);
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openOjiSheet(page, "ja");

    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[0][0]!);
    await expect(sheet.getByText(OJI_STUB.ja.questions[1], { exact: true })).toBeVisible();
    await expect(sheet.getByText("2/3", { exact: true })).toBeVisible();
    // 前の質問と答えは上に小さく残る（押せない文字として）
    await expect(sheet.getByText(OJI_STUB.ja.questions[0], { exact: true })).toBeVisible();
    await expect(sheet.getByRole("button", { name: OJI_STUB.ja.choices[0][0]!, exact: true })).toHaveCount(0);

    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[1][1]!);
    await expect(sheet.getByText(OJI_STUB.ja.questions[2], { exact: true })).toBeVisible();
    await expect(sheet.getByText("3/3", { exact: true })).toBeVisible();

    await delayAnswers(page, 800);
    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[2][0]!);
    const status = sheet.getByRole("status");
    await expect(status).toHaveText(OJI_TEXTS.ja.thinking);

    await expect(sheet.getByRole("heading", { name: OJI_TEXTS.ja.recommended, exact: true })).toBeVisible();
    await expect(sheet.getByText(OJI_STUB.ja.intro, { exact: true })).toBeVisible();
    expect(await readOjiRecommendations(sheet)).toEqual([
      { name: nameOf(1), reason: OJI_STUB.ja.reasons[0] },
      { name: nameOf(2), reason: OJI_STUB.ja.reasons[1] },
    ]);
    await expect(status).toHaveText("");
    expect(geminiRequests()).toBe(0);
  });

  test("Gemini が失敗すると、シートの中に失敗の1文が出る（ページは止まらない）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openOjiSheet(page, "ja");
    await chooseOjiAnswer(sheet, "失敗する");
    await expect(sheet.getByText(OJI_TEXTS.ja.failed, { exact: true })).toBeVisible();
    await sheet.getByRole("button", { name: OJI_TEXTS.ja.close, exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole("main")).toBeVisible();
  });
});

test.describe("英語（場面 6、FR-005）", () => {
  test("?locale=en で、決まった文言とおぢの文が英語", async ({ page }, testInfo) => {
    const locale: Locale = "en";
    const geminiRequests = countGeminiRequests(page);
    await loginAsNewPerson(page, testInfo, locale);
    const button = ojiButton(page, locale);
    await expect(button).toBeVisible();
    const sheet = await openOjiSheet(page, locale);
    await expect(sheet.getByText(OJI_STUB.en.greeting, { exact: true })).toBeVisible();
    await chooseOjiAnswer(sheet, OJI_STUB.en.choices[0][1]!);
    await chooseOjiAnswer(sheet, OJI_STUB.en.choices[1][0]!);
    await chooseOjiAnswer(sheet, OJI_STUB.en.choices[2][1]!);
    await expect(sheet.getByRole("heading", { name: OJI_TEXTS.en.recommended, exact: true })).toBeVisible();
    expect(await readOjiRecommendations(sheet)).toEqual([
      { name: nameOf(1), reason: OJI_STUB.en.reasons[0] },
      { name: nameOf(2), reason: OJI_STUB.en.reasons[1] },
    ]);
    await expect(sheet.getByRole("button", { name: OJI_TEXTS.en.close, exact: true })).toBeVisible();
    expect(geminiRequests()).toBe(0);
  });
});
