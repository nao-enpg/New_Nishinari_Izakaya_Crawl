// 旅程表の詳細の「お気に入りから追加」（改善点の洗い出しの 10。差分台帳 A-011）。
// - 合成データ（pnpm db:reset の後）と、偽の Google だけを使う。旅程表を作る・変えるテストは、uniqueGoogleSub の新しい人でログインしてから行う
// - お気に入りと旅程表の店は、Playwright の request で入れる（Origin を付ける。付けないと入口の CSRF の確かめで 403）
// - ボタンを押す前に、画面が動き出す（<html data-hydrated>）のを待つ。JavaScript を止めた context だけは待たない
import type { Page } from "@playwright/test";

import { expect, open, test, type Locale } from "./fixtures";
import { loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

type Texts = { name: string; create: string; button: string; title: string; inPlan: string; submit: (n: number) => string; success: string; empty: string; emptyLink: string; close: string };

const TEXTS: Record<Locale, Texts> = {
  ja: {
    name: "旅程タイトル",
    create: "作成",
    button: "お気に入りから",
    title: "お気に入りから追加",
    inPlan: "追加済み",
    submit: (n) => `${n}店を追加`,
    success: "お気に入りの店を旅程表に追加しました。",
    empty: "お気に入りの店がありません。居酒屋の一覧や詳細でハートを押すと、ここから旅程表に足せます。",
    emptyLink: "居酒屋一覧へ",
    close: "閉じる",
  },
  en: {
    name: "Plan Title",
    create: "Create",
    button: "From Favorites",
    title: "Add from Favorites",
    inPlan: "Already added",
    submit: (n) => `Add ${n}`,
    success: "Added your favorites to the itinerary.",
    empty: "You have no favorites yet. Tap the heart on an izakaya, and you can add it here.",
    emptyLink: "Go to Izakaya List",
    close: "Close",
  },
};

const LOCALES: Locale[] = ["ja", "en"];
/** お気に入りに入れる店（合成データの店 2 と 4。4 を後に入れるので、シートでは 4 が先） */
const SHOP_A = 2;
const SHOP_B = 4;

const main = (page: Page) => page.getByRole("main");

async function loginAs(page: Page, locale: Locale, googleSub: string): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name: "合成のお気に入り利用者" });
  await open(page, "/", { locale });
  await loginViaNav(page, locale);
}

async function createPlan(page: Page, locale: Locale, name: string): Promise<number> {
  const t = TEXTS[locale];
  await open(page, "/plans/new", { locale });
  await waitForHydration(page);
  await page.getByLabel(t.name, { exact: true }).fill(name);
  await page.getByRole("button", { name: t.create, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
  return Number(new URL(page.url()).pathname.split("/").at(-1));
}

async function addFavorite(page: Page, origin: string, izakayaId: number): Promise<void> {
  const response = await page.request.post(`/favorites?izakaya_id=${izakayaId}&locale=ja`, { headers: { Origin: origin }, maxRedirects: 0 });
  expect(response.status()).toBe(303);
}

async function addShop(page: Page, origin: string, planId: number, izakayaId: number): Promise<void> {
  const response = await page.request.post("/izakaya_plans?locale=ja", {
    form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": String(izakayaId) },
    headers: { Origin: origin },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
}

/** 旅程表の店のカードの見出し（店名）の並び */
const itemNames = (page: Page) => main(page).getByRole("list").first().getByRole("heading", { level: 2 });

test.describe("お気に入りから追加（持ち主）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: シートでお気に入りの店を選び、まとめて旅程表の最後に足す。既にある店には「${TEXTS[locale].inPlan}」`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const origin = new URL(page.url()).origin;
      await addFavorite(page, origin, SHOP_A);
      await addFavorite(page, origin, SHOP_B);
      const planId = await createPlan(page, locale, `お気に入りから ${locale}`);
      await addShop(page, origin, planId, SHOP_A);

      await open(page, `/plans/${planId}`, { locale });
      await waitForHydration(page);
      await expect(itemNames(page)).toHaveCount(1);
      const existing = (await itemNames(page).first().textContent())!.trim();

      await main(page).getByRole("button", { name: t.button, exact: true }).click();
      const sheet = page.getByRole("dialog", { name: t.title });
      await expect(sheet).toBeVisible();
      const boxes = sheet.getByRole("checkbox");
      await expect(boxes).toHaveCount(2);
      // 新しい順（4 が先）。旅程表にある店 2 には「追加済み」
      await expect(sheet.getByRole("listitem").nth(1)).toContainText(existing);
      await expect(sheet.getByRole("listitem").nth(1)).toContainText(t.inPlan);
      await expect(sheet.getByRole("listitem").first()).not.toContainText(t.inPlan);
      const firstName = (await sheet.getByRole("listitem").first().textContent())!.trim();

      // 1つも選んでいなければ送らない
      const submit = sheet.getByRole("button", { name: t.submit(0), exact: true });
      await expect(submit).toHaveAttribute("aria-disabled", "true");

      // 行（名前）を押しても選べる
      await sheet.getByText(firstName, { exact: true }).click();
      await boxes.nth(1).check();
      await expect(boxes.first()).toBeChecked();
      await sheet.getByRole("button", { name: t.submit(2), exact: true }).click();

      await expect(sheet).toBeHidden();
      await expect(page.getByTestId("action-notice")).toContainText(t.success);
      // 閉じたら開いたボタンへフォーカスが戻る
      await expect(main(page).getByRole("button", { name: t.button, exact: true })).toBeFocused();
      // シートの並びの順で最後に入る（4、2）。画面を移らずに店のカードが増える
      await expect(itemNames(page)).toHaveCount(3);
      await expect(itemNames(page)).toHaveText([existing, firstName, existing]);
      expect(new URL(page.url()).pathname).toBe(`/plans/${planId}`);

      // 開き直すと、選んだ印は外れていて、足した店はどちらも「追加済み」
      await main(page).getByRole("button", { name: t.button, exact: true }).click();
      await expect(sheet.getByRole("checkbox", { checked: true })).toHaveCount(0);
      await expect(sheet.getByText(t.inPlan, { exact: true })).toHaveCount(2);
    });
  }

  test("ja: お気に入りが無い人には、案内と「居酒屋一覧へ」", async ({ page }, testInfo) => {
    const t = TEXTS.ja;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "ja", "お気に入りなし");
    await open(page, `/plans/${planId}`, { locale: "ja" });
    await waitForHydration(page);
    await main(page).getByRole("button", { name: t.button, exact: true }).click();
    const sheet = page.getByRole("dialog", { name: t.title });
    await expect(sheet).toContainText(t.empty);
    await expect(sheet.getByRole("checkbox")).toHaveCount(0);
    await sheet.getByRole("link", { name: t.emptyLink, exact: true }).click();
    // 一覧は並びの種（random）を URL に足すことがある（F13）
    await expect(page).toHaveURL(/\/izakayas\?locale=ja(&|$)/);
  });

  test("ja: 足せなかった（ログインが切れた）ときは、シートを開いたまま中に知らせ、選んだ印を残す", async ({ page }, testInfo) => {
    const t = TEXTS.ja;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const origin = new URL(page.url()).origin;
    await addFavorite(page, origin, SHOP_A);
    const planId = await createPlan(page, "ja", "切れる");
    await open(page, `/plans/${planId}`, { locale: "ja" });
    await waitForHydration(page);
    await main(page).getByRole("button", { name: t.button, exact: true }).click();
    const sheet = page.getByRole("dialog", { name: t.title });
    await sheet.getByRole("checkbox").first().check();
    await page.context().clearCookies();
    await sheet.getByRole("button", { name: t.submit(1), exact: true }).click();
    await expect(sheet.getByRole("alert")).toBeVisible();
    await expect(sheet.getByRole("checkbox").first()).toBeChecked();
  });

  test("ja: 持ち主でない人（未ログインを含む）には、ボタンを出さない", async ({ page }) => {
    await open(page, "/plans/1", { locale: "ja" });
    await waitForHydration(page);
    await expect(main(page).getByRole("button", { name: TEXTS.ja.button, exact: true })).toHaveCount(0);
  });
});

test.describe("お気に入りから追加（JavaScript が無いとき）", () => {
  test("ja: ボタンは押せない（disabled）", async ({ page, browser, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "ja", "JS なし");
    const cookies = await page.context().cookies();
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
    await context.route(
      (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
      (route) => route.abort("blockedbyclient"),
    );
    await context.addCookies(cookies);
    const noJs = await context.newPage();
    await noJs.goto(`/plans/${planId}?locale=ja`);
    await expect(noJs.getByRole("main").getByRole("button", { name: TEXTS.ja.button, exact: true })).toBeDisabled();
    await context.close();
  });
});
