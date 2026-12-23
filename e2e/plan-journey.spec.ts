// 旅程表の通しの流れ（specs/005-plans の spec.md の SC-009、quickstart.md の 3、tasks.md T057）。
// 新しい人でログイン → 旅程表を作る → 居酒屋一覧から店を3つ足す → 詳細で並べ替える → 編集で公開にする → 「Xに投稿」のリンクの href。
// - 画面の案内（ボタンとリンク）だけで進める。URL を直接開くのは、最初のページ（トップ）とログインだけ（e2e/plan-share.spec.ts と同じやり方）
// - 店は、居酒屋一覧の上のプルダウンで旅程表を選び、カードの「追加」で足す（一覧の上に1つのプルダウン。差分台帳 C-024）
// - 合成データ（pnpm db:reset の後）と偽の Google だけを使う。店名は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET から読む。
//   合成のユーザー1の旅程表は変えない（uniqueGoogleSub の新しい人でログインして、その人の旅程表だけを変える）
// - Google の地図・写真の部品の通信先と X への通信は、e2e/fixtures.ts が止める（リンクの href を確かめるだけ）
import type { Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { openDetailAddSheet } from "./helpers/detail-add-sheet";
import { LISTED_IDS_SEEDED, searchWithoutRandom, waitForSeedWritten } from "./helpers/list-seed";
import { loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";
import { openPlanCardMenu } from "./helpers/plan-card";

type Texts = {
  login: string;
  mypage: string;
  siteName: string;
  topPlan: string;
  create: string;
  name: string;
  submit: string;
  addIzakaya: string;
  selectPlan: string;
  add: string;
  added: string;
  /** 追加の成功の帯の、足した旅程表へのリンク（F14） */
  viewPlan: string;
  down: string;
  position: (n: number) => string;
  edit: string;
  isPublic: string;
  update: string;
  updated: string;
  publicLabel: string;
  publicTrue: string;
  publicFalse: string;
  xShare: string;
  xMessage: string;
};

const TEXTS: Record<Locale, Texts> = {
  ja: {
    login: "Googleログイン",
    mypage: "マイページ",
    siteName: "西成泥酔旅行",
    topPlan: "呑み計画を立てる",
    create: "旅程表を作成",
    name: "旅程タイトル",
    submit: "作成",
    addIzakaya: "居酒屋を追加",
    selectPlan: "旅程表を選択",
    add: "追加",
    added: "旅程表に追加しました。",
    viewPlan: "旅程表を見る",
    down: "下へ",
    position: (n) => `${n} 番目`,
    edit: "編集",
    isPublic: "他の人に公開する",
    update: "更新",
    updated: "更新しました",
    publicLabel: "他の人に公開する",
    publicTrue: "公開",
    publicFalse: "非公開",
    xShare: "Xに投稿",
    xMessage: "を企画しました！ #西成泥酔旅行",
  },
  en: {
    login: "Google Login",
    mypage: "My Page",
    siteName: "Nishinari Izakaya Crawl",
    topPlan: "Make a Drinking Plan",
    create: "Create Itinerary",
    name: "Plan Title",
    submit: "Create",
    addIzakaya: "Add Izakaya",
    selectPlan: "Select Itinerary",
    add: "Add",
    added: "Added to the itinerary.",
    viewPlan: "View itinerary",
    down: "Move down",
    position: (n) => `No. ${n}`,
    edit: "Edit",
    isPublic: "Public Status",
    update: "Update",
    updated: "Updated successfully",
    publicLabel: "Public Status",
    publicTrue: "Public",
    publicFalse: "Private",
    xShare: "Post on X",
    xMessage: "Planned! #Nishinari_Izakaya_Crawl",
  },
};

const LOCALES: Locale[] = ["ja", "en"];

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
/**
 * 足す3つの店（一覧の最初の10件のカードに出る、決まった種の並びの先頭の3店。足した順がそのまま A・B・C。
 * F13: 一覧は種で混ぜた並びなので、並びから選ぶ）
 */
const [A, B, C] = LISTED_IDS_SEEDED.slice(0, 3).map(nameOf) as [string, string, string];

const main = (page: Page) => page.getByRole("main");

/** 詳細の店のカードの見出し（並べた順） */
async function itemNames(page: Page): Promise<string[]> {
  await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
  return (await main(page).getByRole("article").getByRole("heading", { level: 2 }).allTextContents()).map((text) => text.trim());
}

for (const locale of LOCALES) {
  test(`${locale}: ログイン → 旅程表を作る → 居酒屋一覧から店を3つ足す → 並べ替える → 編集で公開にする → 「${TEXTS[locale].xShare}」のリンク（画面の案内だけで進む）`, async ({ page, baseURL }, testInfo) => {
    const t = TEXTS[locale];
    const planName = `合成の通しの旅程表 ${uniqueGoogleSub(testInfo).slice(-10)}`;

    // ログイン（最初のページはトップ。ナビの「ログイン」→ /login のボタン。F9）
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成の通しの利用者" });
    await open(page, "/", { locale });
    await loginViaNav(page, locale);

    // トップの「呑み計画を立てる」→ 旅程表一覧の「旅程表を作成」→ 作成の画面
    await waitForHydration(page);
    await main(page).getByRole("link", { name: t.topPlan, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/plans\\?locale=${locale}$`));
    await waitForHydration(page);
    await main(page).getByRole("link", { name: t.create, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/plans/new\\?locale=${locale}$`));
    await waitForHydration(page);
    await page.getByLabel(t.name, { exact: true }).fill(planName);
    await page.getByRole("button", { name: t.submit, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(planName);
    // 店が無いので、公開設定は「非公開」で、「Xに投稿」は無い
    await expect(page.getByTestId("plan-public")).toHaveText(`${t.publicLabel}: ${t.publicFalse}`);
    await expect(main(page).getByRole("link", { name: t.xShare, exact: true })).toHaveCount(0);

    // 詳細の「居酒屋を追加」→ 居酒屋一覧 → 店のカードの店名から店の詳細へ。詳細の「旅程表に追加」で「追加」を押す（旅程表が1つなので選んである）。
    // F15（specs/015-detail-add-to-plan の US1）: 画面は移らず、帯に知らせと「旅程表を見る」が出る。一覧へ戻って次の店も足す。最後に帯の「旅程表を見る」で詳細へ戻る
    // F23（specs/023-izakaya-reviews の contracts/screens.md の 3、tasks.md T047）: 詳細の欄と「追加」は、丸いボタンの「旅程表追加」から開くシート（<main> の外）の中
    const planUrl = page.url();
    await waitForHydration(page);
    await main(page).getByRole("link", { name: t.addIzakaya, exact: true }).click();
    // 一覧の URL には、動き出した後に種が書き込まれる（F13）ので、種を除いて比べる
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && searchWithoutRandom(url.search) === `?locale=${locale}`);
    await waitForHydration(page);
    await waitForSeedWritten(page);
    // 一覧には旅程表を選ぶ欄が無い（F15）
    await expect(main(page).getByRole("combobox", { name: t.selectPlan, exact: true })).toHaveCount(0);
    for (const shop of [A, B, C]) {
      await main(page).getByRole("article", { name: shop, exact: true }).getByRole("link", { name: shop, exact: true }).click();
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(shop);
      await waitForHydration(page);
      const detailUrl = page.url();
      const sheet = await openDetailAddSheet(page, locale);
      await expect(sheet.getByRole("combobox", { name: t.selectPlan, exact: true })).toHaveValue(new RegExp(`^${new URL(planUrl).pathname.split("/").at(-1)}$`));
      const posted = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.startsWith("/izakaya_plans"));
      await sheet.getByRole("button", { name: t.add, exact: true }).click();
      await posted;
      await expect(page.getByTestId("action-notice")).toContainText(t.added);
      expect(page.url()).toBe(detailUrl);
      if (shop !== C) {
        await page.goBack();
        await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
        await waitForHydration(page);
      }
    }
    await page.getByTestId("action-notice").getByRole("link", { name: t.viewPlan, exact: true }).click();
    await expect(page).toHaveURL(planUrl);
    expect(await itemNames(page)).toEqual([A, B, C]);

    // 詳細で並べ替える: A の「下へ」→ B・A・C。保存の要求が成功するまで待つ
    await waitForHydration(page);
    const saved = page.waitForResponse(
      (response) => response.request().method() === "PATCH" && /^\/izakaya_plans\/[1-9][0-9]*\/reorder\.data$/.test(new URL(response.url()).pathname) && response.ok(),
    );
    await main(page).getByRole("button", { name: `${t.down} ${A} ${t.position(1)}`, exact: true }).click();
    await saved;
    await expect.poll(() => itemNames(page)).toEqual([B, A, C]);

    // 旅程表一覧へ戻る（ヘッダーのサイト名 → トップ → 「呑み計画を立てる」）。自分の旅程表のカードの「編集」
    await page.getByRole("banner").getByRole("link", { name: t.siteName, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/\\?locale=${locale}$`));
    await waitForHydration(page);
    await main(page).getByRole("link", { name: t.topPlan, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/plans\\?locale=${locale}$`));
    await waitForHydration(page);
    // 「編集」は「…」の中（F22）
    await openPlanCardMenu(main(page).getByRole("article", { name: planName, exact: true }));
    await main(page).getByRole("article", { name: planName, exact: true }).getByRole("link", { name: `${t.edit} ${planName}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*/edit\\?locale=${locale}$`));
    await waitForHydration(page);

    // 公開にして更新 → 詳細。知らせ・公開設定・並べ替えた順（保存されている）
    await page.getByLabel(t.isPublic, { exact: true }).check();
    await page.getByRole("button", { name: t.update, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
    await expect(page.getByRole("status").filter({ hasText: t.updated })).toBeVisible();
    await expect(page.getByTestId("plan-public")).toHaveText(`${t.publicLabel}: ${t.publicTrue}`);
    expect(await itemNames(page)).toEqual([B, A, C]);

    // 「Xに投稿」のリンク（X には通信しない。href の本文は「<旅程表名> <メッセージ> <詳細の URL>」）
    const share = main(page).getByRole("link", { name: t.xShare, exact: true });
    await expect(share).toHaveCount(1);
    const href = new URL((await share.getAttribute("href"))!);
    expect(`${href.origin}${href.pathname}`).toBe("https://x.com/intent/tweet");
    const detail = new URL(page.url());
    expect(href.searchParams.get("text")).toBe(`${planName} ${t.xMessage} ${new URL(baseURL!).origin}${detail.pathname}?locale=${locale}`);
  });
}
