// 西成おぢのおすすめに戻れる（F16。specs/016-oji-return の spec.md の US1・US2、FR-001〜FR-007、SC-001〜SC-004、tasks.md T007・T010）。
// - おすすめから「詳細を見る」で詳細へ移り、ブラウザで戻ると、シートが開いて同じ結果が出る。その間に相談の口（/oji/*）への要求は無い
// - 自分で閉じた後・下のナビで一覧を新しく開いたとき・ログアウトの後は開かない
// - 合成データ（pnpm db:reset の後）と、E2E のビルドの差し替えの Gemini だけを使う。相談するテストは、テストごとに新しい人でログインする
import type { Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { createPlan } from "./helpers/error-notices";
import { logoutViaProfile, mainNav, NAV_TEXTS, waitForHydration } from "./helpers/login";
import { closeOjiSheet, consultUntilRecommended, countOjiRequests, loginAsNewPerson, OJI_TEXTS, ojiSheet, readOjiRecommendations } from "./helpers/oji";

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;

/** sessionStorage の鍵（app/lib/oji/return-state.ts の OJI_RETURN_STORAGE_KEY） */
const STORAGE_KEY = "nishinari:oji-return";

/** シートの中の、その店の「詳細を見る」のリンク（同じ店が2つの回にあれば最後） */
const detailLink = (sheet: Locator, locale: Locale, name: string) =>
  sheet.getByRole("link", { name: `${OJI_TEXTS[locale].showDetail} ${name}`, exact: true }).last();

/** 「詳細を見る」で詳細へ移る（シートが閉じて詳細の見出しが出るまで待つ） */
async function showDetail(page: Page, sheet: Locator, locale: Locale, name: string): Promise<void> {
  await detailLink(sheet, locale, name).click();
  await expect(page).toHaveURL((url) => /^\/izakayas\/[1-9][0-9]*$/.test(url.pathname));
  await expect(ojiSheet(page, locale)).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText(name);
}

/** ブラウザで戻り、一覧に戻ったことを待つ */
async function backToList(page: Page): Promise<void> {
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
  await waitForHydration(page);
}

test.describe("詳細を見てから戻ると、同じおすすめに戻れる（US1、FR-001〜FR-005）", () => {
  test("ja: 「詳細を見る」→ 戻る で、シートが開いて同じ結果が出る。相談の口は呼ばない。フォーカスは押したリンク。2回続けても同じ（場面 1・4、SC-001〜SC-003）", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    const sheet = await consultUntilRecommended(page, locale);
    const shown = await readOjiRecommendations(sheet);
    expect(shown.length).toBeGreaterThanOrEqual(2);
    const listUrl = page.url();
    const ojiRequests = countOjiRequests(page);

    await showDetail(page, sheet, locale, shown[0]!.name);
    await backToList(page);
    expect(page.url()).toBe(listUrl);
    const reopened = ojiSheet(page, locale);
    await expect(reopened).toBeVisible();
    expect(await readOjiRecommendations(reopened)).toEqual(shown);
    await expect(detailLink(reopened, locale, shown[0]!.name)).toBeFocused();

    // 2回目: 別の店で
    await showDetail(page, reopened, locale, shown[1]!.name);
    await backToList(page);
    await expect(ojiSheet(page, locale)).toBeVisible();
    expect(await readOjiRecommendations(ojiSheet(page, locale))).toEqual(shown);
    await expect(detailLink(ojiSheet(page, locale), locale, shown[1]!.name)).toBeFocused();

    expect(ojiRequests()).toBe(0);
  });

  test("ja: 「ほかの店も」の回も戻り、残りの回数も保たれる（場面 2）", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    const sheet = await consultUntilRecommended(page, locale);
    await sheet.getByRole("button", { name: OJI_TEXTS[locale].others, exact: true }).click();
    await expect(sheet.getByRole("heading", { name: OJI_TEXTS[locale].othersHeading(1), exact: true })).toBeVisible();
    const shown = await readOjiRecommendations(sheet);
    const ojiRequests = countOjiRequests(page);

    await showDetail(page, sheet, locale, shown.at(-1)!.name);
    await backToList(page);
    const reopened = ojiSheet(page, locale);
    await expect(reopened).toBeVisible();
    expect(await readOjiRecommendations(reopened)).toEqual(shown);
    await expect(reopened.getByRole("heading", { name: OJI_TEXTS[locale].othersHeading(1), exact: true })).toBeVisible();
    await expect(detailLink(reopened, locale, shown.at(-1)!.name)).toBeFocused();
    // 「ほかの店も」はあと1回押せる
    await expect(reopened.getByRole("button", { name: OJI_TEXTS[locale].others, exact: true })).toBeVisible();
    expect(ojiRequests()).toBe(0);
  });

  test("ja: 戻ったシートで旅程表を選んで「追加」すると、F14 のとおり移らずに欄の下に知らせが出る（場面 3、FR-004）", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    await createPlan(page, locale, "合成の戻るおぢの旅程表");
    await open(page, "/izakayas", { locale });
    await waitForHydration(page);
    const sheet = await consultUntilRecommended(page, locale);
    const shown = await readOjiRecommendations(sheet);

    await showDetail(page, sheet, locale, shown[0]!.name);
    await backToList(page);
    const reopened = ojiSheet(page, locale);
    await expect(reopened).toBeVisible();
    const url = page.url();
    await reopened.getByRole("combobox", { name: "旅程表を選択", exact: true }).selectOption({ label: "合成の戻るおぢの旅程表" });
    const posted = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.startsWith("/izakaya_plans"));
    await reopened.getByRole("button", { name: `追加 ${shown[0]!.name}`, exact: true }).click();
    await posted;
    expect(page.url()).toBe(url);
    await expect(reopened.getByTestId("inline-action-notice").getByRole("status")).toContainText("旅程表に追加しました。");
  });

  test("en: 英語の画面でも、戻ると同じ結果が開く", async ({ page }, testInfo) => {
    const locale: Locale = "en";
    await loginAsNewPerson(page, testInfo, locale);
    const sheet = await consultUntilRecommended(page, locale);
    const shown = await readOjiRecommendations(sheet);
    await showDetail(page, sheet, locale, shown[0]!.name);
    await backToList(page);
    await expect(ojiSheet(page, locale)).toBeVisible();
    expect(await readOjiRecommendations(ojiSheet(page, locale))).toEqual(shown);
  });
});

test.describe("開き直さないとき（US2、FR-006・FR-007、SC-004）", () => {
  test("自分で閉じた後に、一覧から移って戻っても開かない（場面 1）", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    const sheet = await consultUntilRecommended(page, locale);
    await closeOjiSheet(page, sheet, "button", locale);
    await mainNav(page, locale).getByRole("link", { name: NAV_TEXTS[locale].plans, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/plans");
    await backToList(page);
    await expect(ojiSheet(page, locale)).toHaveCount(0);
  });

  test("詳細から下のナビの「さがす」で一覧を新しく開いたときは開かない（場面 2）", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    const sheet = await consultUntilRecommended(page, locale);
    const shown = await readOjiRecommendations(sheet);
    await showDetail(page, sheet, locale, shown[0]!.name);
    await mainNav(page, locale).getByRole("link", { name: NAV_TEXTS[locale].search, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
    await waitForHydration(page);
    await expect(ojiSheet(page, locale)).toHaveCount(0);
  });

  test("詳細からログアウトすると、持っていた結果を捨てる（場面 3）", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    const sheet = await consultUntilRecommended(page, locale);
    const shown = await readOjiRecommendations(sheet);
    await showDetail(page, sheet, locale, shown[0]!.name);
    expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).not.toBeNull();
    await logoutViaProfile(page);
    // 捨てるのはログアウトの後の画面が動き出してから（少し後になることがある）なので、待って読む
    await expect.poll(() => page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBeNull();
  });
});
