// 保存・削除で画面を移らない（specs/014-in-page-actions の spec.md の US1〜US4、research.md R-01〜R-05・S-03、tasks.md T013・T020・T026）。
// 旅程表に追加・店を外す・旅程表の削除は、JavaScript があるときは画面を移らずに送り、結果を画面の下の帯で知らせる。
// 居酒屋一覧からの追加の基本（続けて足す・「旅程表を見る」）は e2e/plan-add.spec.ts、件数とスクロールの位置は e2e/izakaya-list-more.spec.ts、
// おぢのシートは e2e/oji-consult.spec.ts、作成・削除の通信とサーバーの失敗は e2e/error-notices.spec.ts が確かめる。ここは、それ以外の受け入れのシナリオ。
// - 合成データ（pnpm db:reset の後）と、偽の Google だけを使う。テストごとに新しい人でログインし、合成のユーザー1のデータは変えない
import type { Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { ACTION_NOTICE_TEXTS, actionNotice } from "./helpers/action-notice";
import { addShopByRequest, createPlan, induceFailure, loginAs, main, waitForActionRoute } from "./helpers/error-notices";
import { LISTED_IDS_BY_NUMBER, LISTED_IDS_SEEDED } from "./helpers/list-seed";
import { uniqueGoogleSub, waitForHydration } from "./helpers/login";
import { acceptDeleteConfirmations, answerDeleteConfirm, deleteConfirm } from "./helpers/delete-confirm";
import { detailAddInlineNotice, detailAddSelect, detailAddSheet, openDetailAddSheet } from "./helpers/detail-add-sheet";
import { openPlanCardMenu } from "./helpers/plan-card";

const TEXTS: Record<Locale, { del: string; position: (n: number) => string; removed: string; destroyed: string; itemGone: string; planGone: string; selectPlan: string; add: string; added: string; addFailed: string }> = {
  ja: {
    del: "削除",
    position: (n) => `${n} 番目`,
    removed: "旅程表から削除しました。",
    destroyed: "削除しました",
    itemGone: "この店は、すでに旅程表にありません。",
    planGone: "この旅程表は、すでにありません。",
    selectPlan: "旅程表を選択",
    add: "追加",
    added: "旅程表に追加しました。",
    addFailed: "追加に失敗しました。",
  },
  en: {
    del: "Delete",
    position: (n) => `No. ${n}`,
    removed: "Removed from the itinerary.",
    destroyed: "Deleted successfully",
    itemGone: "This izakaya is no longer in the itinerary.",
    planGone: "This itinerary no longer exists.",
    selectPlan: "Select Itinerary",
    add: "Add",
    added: "Added to the itinerary.",
    addFailed: "Failed to add.",
  },
};

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
/** 載せている店（番号の順）の最初の6店（旅程表の詳細に並べる店。名前が重ならない） */
const SIX = LISTED_IDS_BY_NUMBER.slice(0, 6);

/** 詳細の店を外すボタン（読み上げの名前は「削除 + 店名 + 位置」） */
const removeButtonOf = (page: Page, locale: Locale, name: string, position: number) =>
  main(page).getByRole("button", { name: `${TEXTS[locale].del} ${name} ${TEXTS[locale].position(position)}`, exact: true });

/** 詳細の店のカードの見出し（並べた順） */
async function itemNames(page: Page): Promise<string[]> {
  return (await main(page).getByRole("article").getByRole("heading", { level: 2 }).allTextContents()).map((text) => text.trim());
}

/** 新しい人で、店を6つ並べた旅程表を作り、詳細を開いて動き出すまで待つ */
async function openSixShopPlan(page: Page, locale: Locale, googleSub: string, baseURL: string): Promise<number> {
  await loginAs(page, locale, googleSub);
  const planId = await createPlan(page, locale, "合成の6店の旅程表");
  for (const shop of SIX) await addShopByRequest(page, baseURL, planId, shop);
  await open(page, `/plans/${planId}`, { locale });
  await waitForHydration(page);
  await waitForActionRoute(page, "routes/izakaya-plan");
  await expect(main(page).getByRole("article")).toHaveCount(6);
  return planId;
}

// ---- US2: 店を外しても、詳細の同じ場所に留まれる -----------------------------------------------------

test.describe("店を外す（US2）", () => {
  test.beforeEach(async ({ page }) => {
    await acceptDeleteConfirmations(page);
  });

  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: スマホの幅で下の方の店を外すと、URL・履歴の数はそのままで一番上へ戻らず、帯に知らせ（ヘッダーの下には出ない）。フォーカスは次の店の見出し`, async ({ page, baseURL }, testInfo) => {
      const t = TEXTS[locale];
      await page.setViewportSize({ width: 390, height: 844 });
      const planId = await openSixShopPlan(page, locale, uniqueGoogleSub(testInfo), baseURL!);
      const url = page.url();
      const historyBefore = await page.evaluate(() => history.length);

      const button = removeButtonOf(page, locale, nameOf(SIX[4]!), 5);
      // 一番下までスクロールしてから押す
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(button).toBeInViewport();
      const scrollBefore = await page.evaluate(() => window.scrollY);
      expect(scrollBefore).toBeGreaterThan(100);
      // キーボードで押す（フォーカスがボタンにある）
      await button.focus();
      await page.keyboard.press("Enter");

      await expect(actionNotice(page).getByRole("status")).toContainText(t.removed);
      await expect(main(page).getByRole("article")).toHaveCount(5);
      expect(await itemNames(page)).toEqual([0, 1, 2, 3, 5].map((i) => nameOf(SIX[i]!)));
      expect(page.url()).toBe(url);
      expect(await page.evaluate(() => history.length)).toBe(historyBefore);
      // 一番上へ戻らない（カードが1枚消えた分は動いてよい）
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollBefore / 2);
      // ヘッダーの下のフラッシュには出ない（帯だけ）
      await expect(page.getByRole("status").filter({ hasText: t.removed })).toHaveCount(1);
      // フォーカスは、消えた店の次の店（6店目。今は5番目）の見出し（S-03 の A）
      await expect(main(page).getByRole("article", { name: nameOf(SIX[5]!), exact: true }).getByRole("heading", { level: 2 })).toBeFocused();

      // 外した後も、並べ替えは新しい並びで動く
      await main(page).getByRole("button", { name: `${locale === "ja" ? "上へ" : "Move up"} ${nameOf(SIX[5]!)} ${t.position(5)}`, exact: true }).click();
      await expect.poll(() => itemNames(page)).toEqual([0, 1, 2, 5, 3].map((i) => nameOf(SIX[i]!)));
      await page.waitForTimeout(400);
      await open(page, `/plans/${planId}`, { locale });
      expect(await itemNames(page)).toEqual([0, 1, 2, 5, 3].map((i) => nameOf(SIX[i]!)));
    });
  }

  test("最後の店を外すとフォーカスは前の店の見出し、最後の1店を外すと旅程表名の見出し（h1）", async ({ page, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "ja", "合成の2店の旅程表");
    await addShopByRequest(page, baseURL!, planId, SIX[0]!);
    await addShopByRequest(page, baseURL!, planId, SIX[1]!);
    await open(page, `/plans/${planId}`, { locale: "ja" });
    await waitForHydration(page);
    await waitForActionRoute(page, "routes/izakaya-plan");

    await removeButtonOf(page, "ja", nameOf(SIX[1]!), 2).focus();
    await page.keyboard.press("Enter");
    await expect(main(page).getByRole("article")).toHaveCount(1);
    await expect(main(page).getByRole("article").getByRole("heading", { level: 2 })).toBeFocused();

    await removeButtonOf(page, "ja", nameOf(SIX[0]!), 1).focus();
    await page.keyboard.press("Enter");
    await expect(main(page).getByRole("article")).toHaveCount(0);
    await expect(main(page).getByRole("heading", { level: 1 })).toBeFocused();
    await expect(actionNotice(page).getByRole("status")).toContainText(TEXTS.ja.removed);
  });

  test("ほかの画面で外れていた店を外すと、エラーページにならず、帯に「すでに無い」知らせ（赤）。画面も読み直して、その店が消える", async ({ page, baseURL }, testInfo) => {
    const planId = await openSixShopPlan(page, "ja", uniqueGoogleSub(testInfo), baseURL!);
    void planId;
    // ほかの画面（同じログインの別の要求）で、1店目を外しておく
    const form = removeButtonOf(page, "ja", nameOf(SIX[0]!), 1).locator("xpath=ancestor::form");
    const action = (await form.getAttribute("action"))!;
    const removed = await page.request.delete(action, { headers: { Origin: baseURL! }, maxRedirects: 0 });
    expect(removed.status()).toBe(303);

    await removeButtonOf(page, "ja", nameOf(SIX[0]!), 1).click();
    await expect(actionNotice(page).getByRole("alert")).toContainText(TEXTS.ja.itemGone);
    await expect(main(page).getByRole("article")).toHaveCount(5);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("合成の6店の旅程表");
  });

  test("店の詳細へ移って戻った後も、削除の確認が画面の中に出て、取り消すと残り、確かめると消える。ブラウザの確認は出さない（Issue #85）", async ({ page, baseURL }, testInfo) => {
    // iPhone の Safari は、画面を移って（history.pushState）戻った後にブラウザの確認を出さず、押しても何も起きなかった。
    // Chromium ではその不具合は起きないので、ブラウザの確認を使わないこと（dialog の出来事が0回）と、戻った後も画面の中の確認で消せることを確かめる
    const nativeDialogs: string[] = [];
    page.on("dialog", (dialog) => {
      nativeDialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await page.removeLocatorHandler(deleteConfirm(page));
    await openSixShopPlan(page, "ja", uniqueGoogleSub(testInfo), baseURL!);
    // 店の詳細へ（サイトの中の移動）→ 戻る
    await main(page).getByRole("article", { name: nameOf(SIX[0]!), exact: true }).getByRole("heading", { level: 2 }).getByRole("link").click();
    await expect(page).toHaveURL((url) => url.pathname === `/izakayas/${SIX[0]}`);
    await page.goBack();
    await expect(main(page).getByRole("article")).toHaveCount(6);

    const button = removeButtonOf(page, "ja", nameOf(SIX[1]!), 2);
    await button.click();
    expect(await answerDeleteConfirm(page, "cancel")).toBe("削除しますか？");
    await expect(main(page).getByRole("article")).toHaveCount(6);
    // 取り消すと、フォーカスは押したボタンに戻る
    await expect(button).toBeFocused();

    await button.click();
    expect(await answerDeleteConfirm(page, "confirm")).toBe("削除しますか？");
    await expect(actionNotice(page).getByRole("status")).toContainText(TEXTS.ja.removed);
    await expect(main(page).getByRole("article")).toHaveCount(5);
    expect(nativeDialogs).toEqual([]);
  });

  test("送っている間は、もう一度押しても送らない（二重に送らない）", async ({ page, baseURL }, testInfo) => {
    await openSixShopPlan(page, "ja", uniqueGoogleSub(testInfo), baseURL!);
    let deletes = 0;
    await page.route(
      (url) => url.pathname.startsWith("/izakaya_plans/"),
      async (route) => {
        if (route.request().method() === "DELETE" || route.request().method() === "POST") deletes += 1;
        await new Promise((resolve) => setTimeout(resolve, 800));
        await route.continue();
      },
    );
    const button = removeButtonOf(page, "ja", nameOf(SIX[2]!), 3);
    await button.click();
    await expect(button).toHaveAttribute("aria-disabled", "true");
    // aria-disabled のボタンは Playwright が押せる状態を待つので、force で押す（押しても送らないことを確かめる）
    await button.click({ force: true });
    await expect(actionNotice(page).getByRole("status")).toContainText(TEXTS.ja.removed);
    await expect(main(page).getByRole("article")).toHaveCount(5);
    expect(deletes).toBe(1);
  });
});

// ---- US3: 旅程表を削除しても、旅程表一覧の同じ場所に留まれる --------------------------------------------

test.describe("旅程表の削除（US3）", () => {
  test("自分の旅程表を削除すると、URL はそのままで、そのカードが消え、帯に知らせ。フォーカスは次のカードの見出し。消えたものをもう一度消すと「すでに無い」", async ({ page, baseURL }, testInfo) => {
    await acceptDeleteConfirmations(page);
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await createPlan(page, "ja", "合成の古い旅程表");
    const newer = await createPlan(page, "ja", "合成の新しい旅程表");
    await open(page, "/plans", { locale: "ja" });
    await waitForHydration(page);
    await waitForActionRoute(page, "routes/plan");
    const url = page.url();

    const card = main(page).getByRole("article", { name: "合成の新しい旅程表", exact: true });
    // 「削除」は「…」の中（F22）
    await openPlanCardMenu(card);
    await card.getByRole("button", { name: `${TEXTS.ja.del} 合成の新しい旅程表`, exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(actionNotice(page).getByRole("status")).toContainText(TEXTS.ja.destroyed);
    await expect(card).toHaveCount(0);
    expect(page.url()).toBe(url);
    // 新しい順に並ぶので、次のカードは古い旅程表
    await expect(main(page).getByRole("article", { name: "合成の古い旅程表", exact: true }).getByRole("heading", { level: 2 })).toBeFocused();

    // ほかの画面で消えていた旅程表を消す（帯に「すでに無い」）
    const older = main(page).getByRole("article", { name: "合成の古い旅程表", exact: true });
    const olderForm = older.locator("form");
    const olderAction = (await olderForm.getAttribute("action"))!;
    expect((await page.request.delete(olderAction, { headers: { Origin: baseURL! }, maxRedirects: 0 })).status()).toBe(303);
    await openPlanCardMenu(older);
    await older.getByRole("button", { name: `${TEXTS.ja.del} 合成の古い旅程表`, exact: true }).click();
    await expect(actionNotice(page).getByRole("alert")).toContainText(TEXTS.ja.planGone);
    await expect(older).toHaveCount(0);
    expect((await page.goto(`/plans/${newer}?locale=ja`))?.status()).toBe(404);
  });
});

// ---- US4: 追加の失敗とログイン切れ（F15 で居酒屋の詳細へ移した。specs/015-detail-add-to-plan の US4） -----------------
// F23（specs/023-izakaya-reviews の contracts/screens.md の 3、research.md R-14・S-04 の A、tasks.md T047）: 詳細の追加は「旅程表追加」から開くシートの中から送る。
// 失敗はシートを開いたまま「追加」の上の知らせ（帯と同じ見た目・同じ文。inline-action-notice）、成功はシートを閉じて画面の下の帯。シートは <main> の外の dialog

test.describe("追加の失敗とログイン切れ（US4）", () => {
  /** 新しい人で旅程表を1つ作り、店の詳細を開いて旅程表を選ぶ（1つなので選んである。S-03 の A）。店の番号を返す */
  async function openListWithPlan(page: Page, locale: Locale, googleSub: string): Promise<{ planId: number; shop: number }> {
    await loginAs(page, locale, googleSub);
    const planId = await createPlan(page, locale, "合成の失敗の旅程表");
    const shop = LISTED_IDS_SEEDED[0]!;
    await open(page, `/izakayas/${shop}`, { locale });
    await waitForHydration(page);
    await waitForActionRoute(page, "routes/izakaya-plans");
    await openDetailAddSheet(page, locale);
    await detailAddSelect(page, locale).selectOption({ label: "合成の失敗の旅程表" });
    return { planId, shop };
  }
  const addOf = (page: Page, locale: Locale, _shop: number) => detailAddSheet(page, locale).getByRole("button", { name: TEXTS[locale].add, exact: true });
  /** 失敗の知らせ（シートの中。帯と同じ見た目・同じ文） */
  const failureNoticeOf = (page: Page, locale: Locale) => detailAddInlineNotice(page, locale);

  for (const failure of ["network", "server"] as const) {
    test(`${failure}: 足すのに失敗すると、画面を移らず、シートの中に理由（赤。帯と同じ文）。何も足されない。戻して押し直すと足せる（成功は帯）`, async ({ page }, testInfo) => {
      const n = ACTION_NOTICE_TEXTS.ja;
      const { planId, shop } = await openListWithPlan(page, "ja", uniqueGoogleSub(testInfo));
      const url = page.url();
      const restore = await induceFailure(page, failure, (target) => target.pathname.startsWith("/izakaya_plans"));
      await addOf(page, "ja", shop).click();
      await expect(failureNoticeOf(page, "ja").getByRole("alert")).toContainText(failure === "network" ? n.network : n.server);
      expect(page.url()).toBe(url);
      await restore();
      await addOf(page, "ja", shop).click();
      await expect(actionNotice(page).getByRole("status")).toContainText(TEXTS.ja.added);
      await page.goto(`/plans/${planId}?locale=ja`);
      await expect(main(page).getByRole("article")).toHaveCount(1);
    });
  }

  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: ログインが切れていると、画面を移らず、シートの中に理由とログインのリンク（戻り先は今の詳細）`, async ({ page }, testInfo) => {
      const n = ACTION_NOTICE_TEXTS[locale];
      const { shop } = await openListWithPlan(page, locale, uniqueGoogleSub(testInfo));
      const url = new URL(page.url());
      await page.context().clearCookies();
      await addOf(page, locale, shop).click();
      await expect(failureNoticeOf(page, locale).getByRole("alert")).toContainText(n.sessionExpired);
      await expect(failureNoticeOf(page, locale).getByRole("link", { name: n.login, exact: true })).toHaveAttribute(
        "href",
        `/login?locale=${locale}&return_to=${encodeURIComponent(url.pathname + url.search)}`,
      );
      expect(page.url()).toBe(url.href);
    });
  }

  test("ほかの画面で消えた旅程表に足すと、シートの中に「追加に失敗しました。」（赤）", async ({ page, baseURL }, testInfo) => {
    const { planId, shop } = await openListWithPlan(page, "ja", uniqueGoogleSub(testInfo));
    expect((await page.request.delete(`/plans/${planId}?locale=ja`, { headers: { Origin: baseURL! }, maxRedirects: 0 })).status()).toBe(303);
    await addOf(page, "ja", shop).click();
    await expect(failureNoticeOf(page, "ja").getByRole("alert")).toContainText(TEXTS.ja.addFailed);
  });
});
