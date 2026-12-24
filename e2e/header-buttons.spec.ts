// ヘッダーの看板と言語の切り替え、旅程表の「…」（specs/022-header-buttons の US1・US3、FR-001〜FR-004・FR-009・FR-010、tasks.md T005・T008・T011）。
// カードの「詳細」「見る」を外したこと（US2）は e2e/card-link.spec.ts・e2e/plans.spec.ts でも確かめる。合成データだけ
import type { Browser, BrowserContext, Cookie, Page } from "@playwright/test";

import { expect, open, test, type Locale } from "./fixtures";
import { answerDeleteConfirm } from "./helpers/delete-confirm";
import { createPlan, loginAs, main } from "./helpers/error-notices";
import { uniqueGoogleSub, waitForHydration } from "./helpers/login";
import { openPlanCardMenu, planCardMenu } from "./helpers/plan-card";

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

const TEXTS: Record<Locale, { siteName: string; language: string; edit: string; del: string; actions: (name: string) => string; destroyed: string }> = {
  ja: { siteName: "西成泥酔旅行", language: "言語", edit: "編集", del: "削除", actions: (name) => `${name}の操作`, destroyed: "削除しました" },
  en: { siteName: "Nishinari Izakaya Crawl", language: "Language", edit: "Edit", del: "Delete", actions: (name) => `Actions for ${name}`, destroyed: "Deleted successfully" },
};

const banner = (page: Page) => page.getByRole("banner");
const cardOf = (page: Page, name: string) => main(page).getByRole("article", { name, exact: true });

// ---- US1 看板と言語の切り替え ------------------------------------------------------------------

test.describe("ヘッダーの看板（US1）", () => {
  test.use({ viewport: PHONE });

  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: 看板はジョッキの絵と光るサイト名の1つのリンクで、押すとトップへ。帯の下に線が無い（場面 1）`, async ({ page }) => {
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      const sign = banner(page).getByRole("link", { name: TEXTS[locale].siteName, exact: true });
      await expect(sign).toHaveAttribute("href", `/?locale=${locale}`);
      // 絵は読み上げない
      await expect(sign.locator("svg")).toHaveAttribute("aria-hidden", "true");
      // 下の線が無い（幅 0 か色が透明）
      const border = await banner(page).evaluate((element) => {
        const style = getComputedStyle(element);
        return { width: style.borderBottomWidth, color: style.borderBottomColor };
      });
      expect(border.width === "0px" || border.color === "rgba(0, 0, 0, 0)").toBe(true);
      await sign.click();
      await expect(page).toHaveURL(new RegExp(`/\\?locale=${locale}$`));
    });
  }

  test("言語の切り替えは丸い枠1つ（名前つき）。今の言語に aria-current。EN を押すと英語になり印が移る（場面 2）", async ({ page }) => {
    await open(page, "/plans", { locale: "ja" });
    await waitForHydration(page);
    const group = banner(page).getByRole("group", { name: TEXTS.ja.language, exact: true });
    await expect(group).toBeVisible();
    const box = (await group.boundingBox())!;
    expect(Math.round(box.height)).toBeGreaterThanOrEqual(44);
    await expect(group.getByRole("link", { name: "JP", exact: true })).toHaveAttribute("aria-current", "true");
    await expect(group.getByRole("link", { name: "EN", exact: true })).not.toHaveAttribute("aria-current", /.*/);

    await group.getByRole("link", { name: "EN", exact: true }).click();
    await expect(page).toHaveURL(/\/plans\?locale=en$/);
    const enGroup = banner(page).getByRole("group", { name: TEXTS.en.language, exact: true });
    await expect(enGroup.getByRole("link", { name: "EN", exact: true })).toHaveAttribute("aria-current", "true");
    await expect(enGroup.getByRole("link", { name: "JP", exact: true })).not.toHaveAttribute("aria-current", /.*/);
  });
});

test.describe("パソコンの幅のヘッダー（US1 の場面 3）", () => {
  test.use({ viewport: DESKTOP });

  test("看板と言語の切り替えの間に4項目のナビ", async ({ page }) => {
    await open(page, "/", { locale: "ja" });
    await waitForHydration(page);
    const sign = banner(page).getByRole("link", { name: TEXTS.ja.siteName, exact: true });
    const nav = banner(page).getByRole("navigation");
    const group = banner(page).getByRole("group", { name: TEXTS.ja.language, exact: true });
    await expect(nav.getByRole("link")).toHaveCount(4);
    const [signBox, navBox, groupBox] = [(await sign.boundingBox())!, (await nav.boundingBox())!, (await group.boundingBox())!];
    expect(navBox.x).toBeGreaterThan(signBox.x + signBox.width);
    expect(groupBox.x).toBeGreaterThan(navBox.x + navBox.width);
  });
});

// ---- US3 旅程表の「…」 -------------------------------------------------------------------------

async function newContextWith(browser: Browser, baseURL: string, cookies: Cookie[], javaScriptEnabled: boolean): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL, javaScriptEnabled, viewport: PHONE });
  await context.route(
    (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
    (route) => route.abort("blockedbyclient"),
  );
  await context.addCookies(cookies);
  return context;
}

test.describe("旅程表の「…」（US3）", () => {
  test.use({ viewport: PHONE });

  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: 「…」で「編集」「削除」が名前の下に開き、写真の部品に重ならない。もう一度押すと閉じる。カードの詳細へは移らない（場面 1）`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      const name = `合成の「…」の旅程表 ${testInfo.workerIndex}-${testInfo.repeatEachIndex}`;
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await createPlan(page, locale, name);
      await open(page, "/plans", { locale });
      await waitForHydration(page);
      const url = page.url();
      const card = cardOf(page, name);
      const menu = planCardMenu(card);
      await expect(menu).toHaveAccessibleName(t.actions(name));
      // 閉じているときは「編集」「削除」が読み上げにも出ない
      await expect(card.getByRole("link", { name: `${t.edit} ${name}`, exact: true })).toHaveCount(0);

      await openPlanCardMenu(card);
      const edit = card.getByRole("link", { name: `${t.edit} ${name}`, exact: true });
      const del = card.getByRole("button", { name: `${t.del} ${name}`, exact: true });
      await expect(edit).toBeVisible();
      await expect(del).toBeVisible();
      // 名前の下、写真の部品の上の端より上（重ならない）
      const heading = (await card.getByRole("heading", { level: 3 }).boundingBox())!;
      const photo = (await card.getByTestId("place-photo").boundingBox())!;
      for (const box of [(await edit.boundingBox())!, (await del.boundingBox())!]) {
        expect(box.y).toBeGreaterThanOrEqual(heading.y + heading.height - 1);
        expect(box.y + box.height).toBeLessThanOrEqual(photo.y + 1);
      }
      expect(page.url()).toBe(url);

      await menu.click();
      await expect(card.locator("details")).not.toHaveAttribute("open", /.*/);
      await page.waitForTimeout(300);
      expect(page.url()).toBe(url);
    });
  }

  test("ja: 開いた「…」は Esc で閉じ、フォーカスは「…」に戻る", async ({ page }, testInfo) => {
    const name = `合成の Esc の旅程表 ${testInfo.workerIndex}-${testInfo.repeatEachIndex}`;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await createPlan(page, "ja", name);
    await open(page, "/plans", { locale: "ja" });
    await waitForHydration(page);
    const card = cardOf(page, name);
    await openPlanCardMenu(card);
    await card.getByRole("link", { name: `${TEXTS.ja.edit} ${name}`, exact: true }).focus();
    await page.keyboard.press("Escape");
    await expect(card.locator("details")).not.toHaveAttribute("open", /.*/);
    await expect(planCardMenu(card)).toBeFocused();
  });

  test("ja: 「編集」で編集の画面へ（場面 2）。「削除」は確認でキャンセルなら残り、「削除」で消えて帯で知らせる（場面 3）", async ({ page }, testInfo) => {
    const name = `合成の編集と削除の旅程表 ${testInfo.workerIndex}-${testInfo.repeatEachIndex}`;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "ja", name);
    await open(page, "/plans", { locale: "ja" });
    await waitForHydration(page);

    await openPlanCardMenu(cardOf(page, name));
    await cardOf(page, name).getByRole("link", { name: `${TEXTS.ja.edit} ${name}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/plans/${id}/edit\\?locale=ja$`));

    await open(page, "/plans", { locale: "ja" });
    await waitForHydration(page);
    const card = cardOf(page, name);
    await openPlanCardMenu(card);
    const del = card.getByRole("button", { name: `${TEXTS.ja.del} ${name}`, exact: true });
    await del.click();
    await answerDeleteConfirm(page, "cancel");
    await expect(card).toBeVisible();
    await del.click();
    await answerDeleteConfirm(page, "confirm");
    await expect(page.getByRole("status").filter({ hasText: TEXTS.ja.destroyed })).toBeVisible();
    await expect(cardOf(page, name)).toHaveCount(0);
  });

  test("ja: 持ち主でない人・ログインしていない人には「…」が無い（場面 4）。JavaScript が無くても「…」が開き「編集」へ移れる", async ({ page, browser, baseURL }, testInfo) => {
    const name = `合成の JavaScript なしの「…」 ${testInfo.workerIndex}-${testInfo.repeatEachIndex}`;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "ja", name);
    const cookies = await page.context().cookies();

    // ログインしていない人（公開中の合成の旅程表のカード）
    const anonymous = await newContextWith(browser, baseURL!, [], true);
    try {
      const other = await anonymous.newPage();
      await other.goto("/plans?locale=ja");
      await expect(main(other).getByRole("article").first()).toBeVisible();
      await expect(main(other).locator("summary")).toHaveCount(0);
    } finally {
      await anonymous.close();
    }

    // JavaScript を切った持ち主
    const plain = await newContextWith(browser, baseURL!, cookies, false);
    try {
      const noScript = await plain.newPage();
      await noScript.goto("/plans?locale=ja");
      const card = cardOf(noScript, name);
      await openPlanCardMenu(card);
      await card.getByRole("link", { name: `${TEXTS.ja.edit} ${name}`, exact: true }).click();
      await expect(noScript).toHaveURL(new RegExp(`/plans/${id}/edit\\?locale=ja$`));
    } finally {
      await plain.close();
    }
  });
});
