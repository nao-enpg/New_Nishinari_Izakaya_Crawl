// 戻ったときに呼び直さない（F19。specs/019-back-cache の spec.md の US1〜US3、FR-001〜FR-005、SC-001〜SC-004、tasks.md T003・T006・T008）。
// - 居酒屋一覧・旅程表一覧・旅程表の詳細・マイページから詳細へ移ってブラウザで戻る間に、サーバーへの読み込み（.data）の要求が0件
// - 戻った一覧は、同じ並び・同じ表示件数・同じスクロールの位置
// - 送信（お気に入り・旅程表への追加）の後に戻ると、前の結果を使わずに読み直す。下のナビで開き直したときも読み直す
// - 合成データ（pnpm db:reset の後）だけを使う。ログインするテストは、テストごとに新しい人でログインする。スマホの幅・日本語
import type { Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test } from "./fixtures";
import { openDetailAddSheet } from "./helpers/detail-add-sheet";
import { addShopByRequest, createPlan, heartOf, loginAs, main, waitForActionRoute } from "./helpers/error-notices";
import { LISTED_IDS_SEEDED, waitForSeedWritten } from "./helpers/list-seed";
import { mainNav, NAV_TEXTS, uniqueGoogleSub, waitForHydration } from "./helpers/login";

test.use({ viewport: { width: 390, height: 844 } });

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;

const TEXTS = {
  showMore: "次の10件を表示",
  addIzakaya: "居酒屋を追加",
  selectPlan: "旅程表を選択",
  add: "追加",
  added: "旅程表に追加しました。",
} as const;

/** 数え始めてからの .data の要求（single fetch の読み込み） */
function watchDataRequests(page: Page): { count: () => number; stop: () => void } {
  const urls: string[] = [];
  const onRequest = (request: { url(): string }) => {
    if (new URL(request.url()).pathname.endsWith(".data")) urls.push(request.url());
  };
  page.on("request", onRequest);
  return { count: () => urls.length, stop: () => page.off("request", onRequest) };
}

/** 一覧のカードの店の番号（並びのまま） */
async function cardIds(page: Page): Promise<number[]> {
  return main(page)
    .locator('article[id^="izakaya-"]')
    .evaluateAll((articles) => articles.map((article) => Number(article.id.replace("izakaya-", ""))));
}

/** 一覧のカードの見出しのリンクで、店の詳細へ移る */
async function openShopFromList(page: Page, id: number): Promise<void> {
  await page.locator(`#izakaya-${id} h2 a`).click();
  await expect(page).toHaveURL((url) => url.pathname === `/izakayas/${id}`);
  await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(nameOf(id));
}

/** 戻って、要求の数を返す（戻った画面の印が出るまで待ち、少し置いて遅れた要求も数える） */
async function goBackCounting(page: Page, arrived: () => Promise<void>): Promise<number> {
  const watch = watchDataRequests(page);
  await page.goBack();
  await arrived();
  await waitForHydration(page);
  await page.waitForTimeout(300);
  watch.stop();
  return watch.count();
}

test.describe("一覧に戻るとすぐ出る（US1、FR-001・FR-002・FR-005）", () => {
  test("20件にして下へ送り、詳細 → 戻る で、.data の要求0件・同じ20件の順・同じスクロールの位置。下のナビで開き直すと読み込む（SC-001・SC-003）", async ({ page }) => {
    await open(page, "/izakayas", { locale: "ja" });
    await waitForHydration(page);
    await waitForSeedWritten(page);
    await main(page).getByRole("link", { name: TEXTS.showMore, exact: true }).click();
    await expect(main(page).locator('article[id^="izakaya-"]')).toHaveCount(20);
    const listUrl = page.url();
    const before = await cardIds(page);
    expect(before).toEqual(LISTED_IDS_SEEDED.slice(0, 20));

    // 17件目のカードまで送ってから、その店の詳細へ
    const target = before[16]!;
    await page.locator(`#izakaya-${target}`).scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    expect(scrollBefore).toBeGreaterThan(0);
    await openShopFromList(page, target);

    const requests = await goBackCounting(page, async () => {
      await expect(page).toHaveURL(listUrl);
      await expect(main(page).locator('article[id^="izakaya-"]')).toHaveCount(20);
    });
    expect(requests).toBe(0);
    expect(await cardIds(page)).toEqual(before);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollBefore - 10);
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(scrollBefore + 10);

    // 2回目（同じ位置にもう一度戻る）も0件
    await openShopFromList(page, before[0]!);
    expect(
      await goBackCounting(page, async () => {
        await expect(page).toHaveURL(listUrl);
      }),
    ).toBe(0);

    // 下のナビの「さがす」で開き直す（履歴の新しい位置）は、今のまま読み込む（FR-005）
    await openShopFromList(page, before[1]!);
    const watch = watchDataRequests(page);
    await mainNav(page).getByRole("link", { name: NAV_TEXTS.ja.search, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
    await expect.poll(watch.count).toBeGreaterThan(0);
    watch.stop();
  });

  test("タグで絞った一覧も、詳細 → 戻る で .data の要求0件・同じ店（場面 2）", async ({ page }) => {
    await open(page, "/izakayas?q%5Btags_id_all%5D%5B%5D=1", { locale: "ja" });
    await waitForHydration(page);
    await waitForSeedWritten(page);
    const listUrl = page.url();
    const before = await cardIds(page);
    expect(before.length).toBeGreaterThan(0);
    await openShopFromList(page, before[0]!);

    const requests = await goBackCounting(page, async () => {
      await expect(page).toHaveURL(listUrl);
    });
    expect(requests).toBe(0);
    expect(await cardIds(page)).toEqual(before);
  });
});

/** 作った写真の部品の種類と place_id（課金の件数）。作った順。偽の読み込み口（app/lib/google/maps-loader.e2e.ts）の記録 */
function createdPlaceElements(page: Page): Promise<{ tag: string; placeId: string }[]> {
  return page.evaluate(() =>
    (window as unknown as { __e2eGoogle: { placeElementKinds: { tag: string; placeId: string }[] } }).__e2eGoogle.placeElementKinds.slice(),
  );
}

// Places UI Kit の回数を減らす案 E（app/lib/google/place-element-cache.ts。2026-12-26 Nao）
test.describe("戻ったとき写真の部品を作り直さない（案 E）", () => {
  test("詳細 → 戻る をくり返しても部品は増えない。詳細の部品の中を押した後は、次に開いた詳細の部品だけを作り直す", async ({ page }) => {
    await open(page, "/izakayas", { locale: "ja" });
    await waitForHydration(page);
    await waitForSeedWritten(page);
    const shop = (await cardIds(page))[0]!;
    const cards = main(page).getByTestId("e2e-place-photo");
    const detail = main(page).getByTestId("e2e-place-details");
    await expect(cards.first()).toBeVisible();
    // 最初の画面の分を作り終わるまで待つ
    let listed = -1;
    await expect
      .poll(async () => {
        const previous = listed;
        listed = (await createdPlaceElements(page)).length;
        return listed > 0 && listed === previous;
      })
      .toBe(true);

    const visit = async () => {
      await openShopFromList(page, shop);
      await expect(detail).toBeVisible();
    };
    const back = async () => {
      await page.goBack();
      await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
      await expect(cards.first()).toBeVisible();
    };
    for (let i = 0; i < 3; i++) {
      await visit();
      await back();
    }
    // 増えたのは詳細の1件だけ
    expect(await createdPlaceElements(page)).toHaveLength(listed + 1);

    await visit();
    await detail.click();
    await back();
    expect(await createdPlaceElements(page)).toHaveLength(listed + 1);
    await visit();
    await expect.poll(async () => (await createdPlaceElements(page)).length).toBe(listed + 2);
    expect((await createdPlaceElements(page)).at(-1)?.tag).toBe("gmp-place-details");
  });
});

test.describe("変えた後に戻ると古い状態が出ない（US2）と、旅程表・マイページ（US3）", () => {
  test("一覧でお気に入りに登録 →「次の10件」→ 詳細 → 戻る で、ハートが登録済み（読み直す）。マイページ → お気に入りの店 → 戻る は要求0件（US2 の場面 1・3、US3 の場面 3、SC-004）", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await open(page, "/izakayas", { locale: "ja" });
    await waitForHydration(page);
    await waitForSeedWritten(page);
    const shop = LISTED_IDS_SEEDED[0]!;
    const heart = heartOf(page, "ja", nameOf(shop));
    await expect(heart).toHaveAttribute("aria-pressed", "false");
    const posted = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.startsWith("/favorites"));
    await heart.click();
    await posted;
    await expect(heart).toHaveAttribute("aria-pressed", "true");

    await main(page).getByRole("link", { name: TEXTS.showMore, exact: true }).click();
    await expect(main(page).locator('article[id^="izakaya-"]')).toHaveCount(20);
    await openShopFromList(page, LISTED_IDS_SEEDED[12]!);
    const requests = await goBackCounting(page, async () => {
      await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
      await expect(main(page).locator('article[id^="izakaya-"]')).toHaveCount(20);
    });
    // 送信の後なので前の結果は使わない（読み直す）。ハートは登録済み
    expect(requests).toBeGreaterThan(0);
    await expect(heartOf(page, "ja", nameOf(shop))).toHaveAttribute("aria-pressed", "true");

    // マイページ → お気に入りの店の詳細 → 戻る
    await mainNav(page).getByRole("link", { name: NAV_TEXTS.ja.mypage, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/profile");
    await waitForHydration(page);
    await main(page).getByRole("article", { name: nameOf(shop), exact: true }).getByRole("link", { name: nameOf(shop), exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === `/izakayas/${shop}`);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(nameOf(shop));
    expect(
      await goBackCounting(page, async () => {
        await expect(page).toHaveURL((url) => url.pathname === "/profile");
        await expect(main(page).getByRole("article", { name: nameOf(shop), exact: true })).toBeVisible();
      }),
    ).toBe(0);
  });

  test("旅程表一覧 → 詳細 → 戻る、旅程表の詳細 → 店の詳細 → 戻る は要求0件。店の詳細でその旅程表に足して戻ると、足した店が出る（US3 の場面 1・2、US2 の場面 2、SC-002）", async ({ page, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planName = `戻るの確かめ ${testInfo.workerIndex}-${testInfo.repeatEachIndex}-${Date.now()}`;
    const planId = await createPlan(page, "ja", planName);
    const [added, inPlan] = [LISTED_IDS_SEEDED[0]!, LISTED_IDS_SEEDED[1]!];
    await addShopByRequest(page, baseURL!, planId, inPlan);

    // 旅程表一覧 → 詳細 → 戻る
    await open(page, "/plans", { locale: "ja" });
    await waitForHydration(page);
    await main(page).getByRole("heading", { level: 3, name: planName, exact: true }).getByRole("link").click();
    await expect(page).toHaveURL((url) => url.pathname === `/plans/${planId}`);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(planName);
    expect(
      await goBackCounting(page, async () => {
        await expect(page).toHaveURL((url) => url.pathname === "/plans");
        await expect(main(page).getByRole("heading", { level: 3, name: planName, exact: true }).getByRole("link")).toBeVisible();
      }),
    ).toBe(0);

    // 旅程表の詳細 → 店の詳細 → 戻る
    await main(page).getByRole("heading", { level: 3, name: planName, exact: true }).getByRole("link").click();
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(planName);
    await waitForHydration(page);
    await main(page).getByRole("link", { name: nameOf(inPlan), exact: true }).first().click();
    await expect(page).toHaveURL((url) => url.pathname === `/izakayas/${inPlan}`);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(nameOf(inPlan));
    // 店の詳細の描画の後の処理（送り先の先読み・移動の後の印の片付け）が済んでから戻る。済む前に戻ると、片付けが戻った先の印まで消して読みに行くことがある
    // （人の操作では起きない速さ。F23 で詳細の部品が増えて、CI で時々当たるようになった）
    await waitForActionRoute(page, "routes/izakaya-plans", "routes/izakaya-reviews");
    expect(
      await goBackCounting(page, async () => {
        await expect(page).toHaveURL((url) => url.pathname === `/plans/${planId}`);
        await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(planName);
      }),
    ).toBe(0);

    // 旅程表の詳細 →「居酒屋を追加」→ 一覧 → 店の詳細でこの旅程表に足す → 2回戻る → 足した店が出る（送信の後なので読み直す）
    await main(page).getByRole("link", { name: TEXTS.addIzakaya, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
    await waitForHydration(page);
    await waitForSeedWritten(page);
    await openShopFromList(page, added);
    await waitForHydration(page);
    // 詳細の欄と「追加」は、丸いボタンの「旅程表追加」から開くシート（<main> の外）の中（F23。specs/023-izakaya-reviews の tasks.md T047）
    const sheet = await openDetailAddSheet(page, "ja");
    await sheet.getByRole("combobox", { name: TEXTS.selectPlan, exact: true }).selectOption(String(planId));
    const posted = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.startsWith("/izakaya_plans"));
    await sheet.getByRole("button", { name: TEXTS.add, exact: true }).click();
    await posted;
    await expect(page.getByTestId("action-notice")).toContainText(TEXTS.added);
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === `/plans/${planId}`);
    await expect(main(page).getByRole("link", { name: nameOf(added), exact: true }).first()).toBeVisible();
    await expect(main(page).getByRole("link", { name: nameOf(inPlan), exact: true }).first()).toBeVisible();
  });
});
