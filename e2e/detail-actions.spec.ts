// 居酒屋の詳細の丸いボタンの列と、旅程表追加のシート（specs/023-izakaya-reviews の spec の US1・US2、contracts/screens.md の 1・2・3・9、
// research.md R-01・R-02・R-09・R-14・S-04 の A、tasks.md T014・T020）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。店名は scripts/seed/synthetic.ts から読む
// - 「クチコミ X」の件数を読む店は REVIEW_SHOP_MIXED（e2e/helpers/reviews.ts。書かない）。旅程表に足すテストは、uniqueGoogleSub の新しい人で
//   ログインして、その人の旅程表に足す（クチコミは書かないので、どの店に足しても「一番上」「件数」は揺れない）。合成の旧ユーザーの旅程表は変えない
// - Radix のシートは <main> の外に描かれる（portal）。シートの中は page.getByRole("dialog", …) から探す
// - リンクを押す前に、画面が動き出す（<html data-hydrated>）のを待つ。新しいタブは開かずに、属性で確かめる
// - 店名の右のお気に入り（差分台帳 A-010）: uniqueGoogleSub の新しい人で入れて外す（合成の旧ユーザーのお気に入りは変えない）
import type { Locator, Page } from "@playwright/test";

import { izakayaLinks } from "../app/lib/izakaya-links.ts";
import { SYNTHETIC_REVIEWS, SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { ACTION_NOTICE_TEXTS, actionNotice } from "./helpers/action-notice";
import { createPlan, induceFailure, loginAs, waitForActionRoute } from "./helpers/error-notices";
import { uniqueGoogleSub, waitForHydration } from "./helpers/login";
import { REVIEW_SHOP_MIXED } from "./helpers/reviews";

type Texts = {
  group: string;
  addToPlan: string;
  directions: string;
  youtube: string;
  /** 新しいタブの読み上げ（見えない文字） */
  newTab: string;
  reviews: (n: number) => string;
  /** 節の見出し（「クチコミ」と件数） */
  reviewsHeading: (n: number) => string;
  /** 旅程表追加のシートの題 */
  sheetTitle: string;
  close: string;
  selectPlan: string;
  add: string;
  added: string;
  viewPlan: string;
  noPlans: string;
  createPlan: string;
  /** やめた2つの行の文 */
  oldRows: [string, string];
};

const TEXTS: Record<Locale, Texts> = {
  ja: {
    group: "この店の操作",
    addToPlan: "旅程表追加",
    directions: "経路検索",
    youtube: "動画検索",
    newTab: "（新しいタブで開きます）",
    reviews: (n) => `クチコミ ${n}`,
    reviewsHeading: (n) => `クチコミ ${n}件`,
    sheetTitle: "旅程表に追加",
    close: "閉じる",
    selectPlan: "旅程表を選択",
    add: "追加",
    added: "旅程表に追加しました。",
    viewPlan: "旅程表を見る",
    noPlans: "旅程表を作ると、この店を旅程表に追加できます。",
    createPlan: "旅程表を作成",
    oldRows: ["行き方を調べる", "YouTubeで検索"],
  },
  en: {
    group: "Actions for this izakaya",
    addToPlan: "Add to plan",
    directions: "Route",
    youtube: "YouTube",
    newTab: "(opens in a new tab)",
    reviews: (n) => `Reviews ${n}`,
    reviewsHeading: (n) => `Reviews ${n}`,
    sheetTitle: "Add to a plan",
    close: "Close",
    selectPlan: "Select Itinerary",
    add: "Add",
    added: "Added to the itinerary.",
    viewPlan: "View itinerary",
    noPlans: "Create a plan to add this izakaya to it.",
    createPlan: "Create Itinerary",
    oldRows: ["Search Directions", "Search on YouTube"],
  },
};

const LOCALES: Locale[] = ["ja", "en"];

const shopOf = (id: number) => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!;
const placeIdOf = (id: number) => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.placeId!;
/** REVIEW_SHOP_MIXED のクチコミの数（合成データ） */
const MIXED_COUNT = SYNTHETIC_REVIEWS.filter((r) => r.izakayaId === REVIEW_SHOP_MIXED).length;

// ---- 画面の部品 --------------------------------------------------------------------------------

const main = (page: Page) => page.getByRole("main");
const groupOf = (page: Page, locale: Locale) => main(page).getByRole("group", { name: TEXTS[locale].group, exact: true });
/** 列の中の押せる要素（並びのまま） */
const controlsOf = (page: Page, locale: Locale) => groupOf(page, locale).locator("a, button");
const addButtonOf = (page: Page, locale: Locale) => groupOf(page, locale).getByRole("button", { name: TEXTS[locale].addToPlan, exact: true });
const reviewsLinkOf = (page: Page, locale: Locale, n: number) => groupOf(page, locale).getByRole("link", { name: TEXTS[locale].reviews(n), exact: true });
const sheetOf = (page: Page, locale: Locale) => page.getByRole("dialog", { name: TEXTS[locale].sheetTitle, exact: true });
const selectOf = (page: Page, locale: Locale) => sheetOf(page, locale).getByRole("combobox", { name: TEXTS[locale].selectPlan, exact: true });
const sheetAddOf = (page: Page, locale: Locale) => sheetOf(page, locale).getByRole("button", { name: TEXTS[locale].add, exact: true });

/** 店の詳細を開き、画面が動き出すのを待つ */
async function openDetail(page: Page, locale: Locale, shopId: number): Promise<void> {
  await open(page, `/izakayas/${shopId}`, { locale });
  await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(shopOf(shopId).name);
  await waitForHydration(page);
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 新しいタブで開くリンクの読み上げの名前（名前の後ろに見えない文字「（新しいタブで開きます）」。間の空白は1つまで） */
const newTabName = (locale: Locale, label: string) => new RegExp(`^${escapeRegExp(label)}\\s?${escapeRegExp(TEXTS[locale].newTab)}$`);

/** 列の中の押せる要素の読み上げの名前を、並びのまま確かめる */
async function expectControls(page: Page, locale: Locale, names: (string | RegExp)[]): Promise<void> {
  const controls = controlsOf(page, locale);
  await expect(controls).toHaveCount(names.length);
  for (const [i, name] of names.entries()) await expect(controls.nth(i)).toHaveAccessibleName(name);
}

/** 旅程表追加のシートを開く（開いたシートを返す） */
async function openSheet(page: Page, locale: Locale): Promise<Locator> {
  await addButtonOf(page, locale).click();
  const sheet = sheetOf(page, locale);
  await expect(sheet).toBeVisible();
  return sheet;
}

/** 新しい人でログインし、旅程表を names の順に作る（作った番号を返す） */
async function loginWithPlans(page: Page, locale: Locale, googleSub: string, names: string[]): Promise<number[]> {
  await loginAs(page, locale, googleSub, "合成の丸いボタンの利用者");
  const ids: number[] = [];
  for (const name of names) ids.push(await createPlan(page, locale, name));
  return ids;
}

/** 旅程表の詳細の店の数 */
async function itemCount(page: Page, locale: Locale, planId: number): Promise<number> {
  await open(page, `/plans/${planId}`, { locale });
  await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
  return main(page).getByRole("article").count();
}

// ---- US1: 丸いボタンの列 ----------------------------------------------------------------------

test.describe("丸いボタンの列（US1）", () => {
  for (const locale of LOCALES) {
    const t = TEXTS[locale];

    test(`${locale}: ログインしていないときは3つ（経路検索・動画検索・クチコミ X）。2つの行と「旅程表に追加」の枠は無い（場面 1）`, async ({ page }) => {
      await openDetail(page, locale, REVIEW_SHOP_MIXED);
      await expectControls(page, locale, [newTabName(locale, t.directions), newTabName(locale, t.youtube), t.reviews(MIXED_COUNT)]);
      await expect(groupOf(page, locale).getByRole("button")).toHaveCount(0);
      for (const old of t.oldRows) await expect(page.getByRole("link", { name: old, exact: true })).toHaveCount(0);
      await expect(main(page).getByRole("region", { name: t.sheetTitle, exact: true })).toHaveCount(0);
      await expect(main(page).getByRole("combobox")).toHaveCount(0);
    });

    test(`${locale}: ログイン中は4つ（旅程表追加・経路検索・動画検索・クチコミ X の順）（場面 2）`, async ({ page }, testInfo) => {
      await loginAs(page, locale, uniqueGoogleSub(testInfo), "合成の丸いボタンの利用者");
      await openDetail(page, locale, REVIEW_SHOP_MIXED);
      await expectControls(page, locale, [t.addToPlan, newTabName(locale, t.directions), newTabName(locale, t.youtube), t.reviews(MIXED_COUNT)]);
      for (const old of t.oldRows) await expect(page.getByRole("link", { name: old, exact: true })).toHaveCount(0);
    });

    test(`${locale}: 経路検索・動画検索は新しいタブで開くリンク（opener を渡さない）（場面 3）`, async ({ page }) => {
      await openDetail(page, locale, REVIEW_SHOP_MIXED);
      const expected = izakayaLinks({ name: shopOf(REVIEW_SHOP_MIXED).name, placeId: placeIdOf(REVIEW_SHOP_MIXED) });
      for (const [name, href] of [
        [newTabName(locale, t.directions), expected.directions],
        [newTabName(locale, t.youtube), expected.youtube],
      ] as const) {
        const link = groupOf(page, locale).getByRole("link", { name });
        await expect(link).toHaveAttribute("href", href);
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      }
    });
  }

  test("ja: 「クチコミ X」を押すと節の見出しにフォーカスが移り、URL に # が付かず、「戻る」1回で前の画面へ（場面 4）", async ({ page }) => {
    await open(page, "/", { locale: "ja" });
    await waitForHydration(page);
    const before = page.url();
    await openDetail(page, "ja", REVIEW_SHOP_MIXED);
    const detailUrl = page.url();
    await reviewsLinkOf(page, "ja", MIXED_COUNT).click();
    const heading = main(page).getByRole("heading", { level: 2, name: TEXTS.ja.reviewsHeading(MIXED_COUNT), exact: true });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
    expect(page.url()).toBe(detailUrl);
    expect(new URL(page.url()).hash).toBe("");
    await page.goBack();
    await expect(page).toHaveURL(before);
  });

  for (const locale of LOCALES) {
    test(`${locale}: 390px で4つが1列、名前が折り返さず、押せる大きさ 44px 以上。店名と列がスクロールせずに見え、写真の部品と重ならない（場面 5・SC-001）`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await loginAs(page, locale, uniqueGoogleSub(testInfo), "合成の丸いボタンの利用者");
      await openDetail(page, locale, REVIEW_SHOP_MIXED);
      const controls = controlsOf(page, locale);
      await expect(controls).toHaveCount(4);
      const boxes = [];
      for (let i = 0; i < 4; i++) boxes.push((await controls.nth(i).boundingBox())!);
      for (const box of boxes) {
        expect(Math.abs(box.y - boxes[0]!.y)).toBeLessThan(1);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      // 名前は1行（名前の要素の高さが、1行の高さ〈13px × 行の高さ〉に収まる）
      for (let i = 0; i < 4; i++) {
        const label = controls.nth(i).locator(":scope > span").last();
        const lineHeight = await label.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
        expect((await label.boundingBox())!.height).toBeLessThan(lineHeight * 1.5);
      }
      // 店名と列が、スクロールせずに見える
      const h1 = (await main(page).getByRole("heading", { level: 1 }).boundingBox())!;
      const group = (await groupOf(page, locale).boundingBox())!;
      expect(h1.y).toBeGreaterThanOrEqual(0);
      expect(group.y + group.height).toBeLessThanOrEqual(844);
      // 写真の部品の箱と重ならない（列は写真の部品の上）
      const photo = (await page.getByTestId("place-photo").boundingBox())!;
      expect(group.y + group.height).toBeLessThanOrEqual(photo.y);
    });

    test(`${locale}: 拡大 200%（CSS の幅 195px）でも、列からはみ出さない`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 195, height: 422 });
      await loginAs(page, locale, uniqueGoogleSub(testInfo), "合成の丸いボタンの利用者");
      await openDetail(page, locale, REVIEW_SHOP_MIXED);
      const group = (await groupOf(page, locale).boundingBox())!;
      const controls = controlsOf(page, locale);
      for (let i = 0; i < 4; i++) {
        const box = (await controls.nth(i).boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(group.x - 0.5);
        expect(box.x + box.width).toBeLessThanOrEqual(group.x + group.width + 0.5);
        // 中身（名前）も押せる所の幅を超えない
        const overflow = await controls.nth(i).evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      }
    });
  }
});

// ---- パソコンの幅の形（差分台帳 C-056。2026-12-25 Nao が案C を選んだ） ----------------------------------------------
// 1024px 以上だけ: 上の帯（店名・タグ ｜ ハートとチェックイン）→ 文字つきの横長のボタンの行（下に線）→ 下の2列（写真の部品 ｜ 紹介文とクチコミ）。
// 1023px 以下（タブレット・スマホ）は今のまま（チェックインはタグの下で幅いっぱい、丸いボタンは丸の下に名前）

const checkinOf = (page: Page) => main(page).getByTestId("checkin");
const reviewsHeadingOf = (page: Page) => main(page).locator("#reviews");

test.describe("パソコンの幅の形（C-056）", () => {
  for (const [locale, width] of [
    ["ja", 1280],
    ["ja", 1440],
    ["en", 1280],
    ["ja", 1024],
  ] as const) {
    test(`${locale}・${width}px: 店名の右にハートとチェックイン、その下に横長のボタン4つが1行、下に写真の部品とクチコミが横に並ぶ`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await loginAs(page, locale, uniqueGoogleSub(testInfo), "合成の丸いボタンの利用者");
      await openDetail(page, locale, REVIEW_SHOP_MIXED);
      const h1 = (await main(page).getByRole("heading", { level: 1 }).boundingBox())!;
      const tags = (await main(page).getByRole("list").first().boundingBox())!;
      const checkin = (await checkinOf(page).boundingBox())!;
      const heart = (await main(page).getByRole("button", { name: locale === "ja" ? "お気に入り" : "Favorite", exact: true }).boundingBox())!;
      // 帯: チェックインは店名の右（同じ帯の上の方）で幅 280px、ハートはチェックインの左
      expect(checkin.x).toBeGreaterThanOrEqual(h1.x + h1.width);
      expect(checkin.y).toBeLessThan(tags.y + tags.height);
      expect(Math.abs(checkin.width - 280)).toBeLessThanOrEqual(1);
      expect(heart.x + heart.width).toBeLessThanOrEqual(checkin.x);
      expect(checkin.x + checkin.width).toBeLessThanOrEqual(width);
      // ボタンの行: 帯の下で、4つが1行。高さ 44px 以上・60px 未満（文字つきの横長）、アイコンと名前が横に並ぶ
      const group = (await groupOf(page, locale).boundingBox())!;
      expect(group.y).toBeGreaterThanOrEqual(Math.max(tags.y + tags.height, checkin.y + checkin.height));
      const controls = controlsOf(page, locale);
      await expect(controls).toHaveCount(4);
      const boxes = [];
      for (let i = 0; i < 4; i++) boxes.push((await controls.nth(i).boundingBox())!);
      for (const [i, box] of boxes.entries()) {
        expect(Math.abs(box.y - boxes[0]!.y)).toBeLessThan(1);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeLessThan(60);
        if (i > 0) expect(box.x).toBeGreaterThanOrEqual(boxes[i - 1]!.x + boxes[i - 1]!.width);
        const [icon, label] = [controls.nth(i).locator(":scope > span").first(), controls.nth(i).locator(":scope > span").last()];
        const iconBox = (await icon.boundingBox())!;
        const labelBox = (await label.boundingBox())!;
        expect(labelBox.x).toBeGreaterThanOrEqual(iconBox.x + iconBox.width);
        const lineHeight = await label.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
        expect(labelBox.height).toBeLessThan(lineHeight * 1.5);
      }
      // 下の2列: 写真の部品はボタンの行の下の左、クチコミの節の見出しはその右（写真の部品の下端より上）
      const photo = (await page.getByTestId("place-photo").boundingBox())!;
      const reviews = (await reviewsHeadingOf(page).boundingBox())!;
      expect(photo.y).toBeGreaterThanOrEqual(group.y + group.height);
      expect(Math.abs(photo.width - 400)).toBeLessThanOrEqual(1);
      expect(reviews.x).toBeGreaterThanOrEqual(photo.x + photo.width + 40);
      expect(reviews.y).toBeLessThan(photo.y + photo.height);
      // 横にはみ出さない
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }

  for (const width of [1023, 390]) {
    test(`ja・${width}px: 今の形のまま（チェックインはタグの下で幅いっぱい、丸いボタンは丸の下に名前、写真の部品はクチコミの上）`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成の丸いボタンの利用者");
      await openDetail(page, "ja", REVIEW_SHOP_MIXED);
      const tags = (await main(page).getByRole("list").first().boundingBox())!;
      const checkin = (await checkinOf(page).boundingBox())!;
      const group = (await groupOf(page, "ja").boundingBox())!;
      expect(checkin.y).toBeGreaterThanOrEqual(tags.y + tags.height);
      expect(Math.abs(checkin.width - group.width)).toBeLessThanOrEqual(1);
      expect(group.y).toBeGreaterThanOrEqual(checkin.y + checkin.height);
      const controls = controlsOf(page, "ja");
      for (let i = 0; i < 4; i++) {
        expect((await controls.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(76);
        const iconBox = (await controls.nth(i).locator(":scope > span").first().boundingBox())!;
        const labelBox = (await controls.nth(i).locator(":scope > span").last().boundingBox())!;
        expect(labelBox.y).toBeGreaterThanOrEqual(iconBox.y + iconBox.height);
      }
      const photo = (await page.getByTestId("place-photo").boundingBox())!;
      const reviews = (await reviewsHeadingOf(page).boundingBox())!;
      expect(reviews.y).toBeGreaterThanOrEqual(photo.y + photo.height);
    });
  }
});

// ---- 店名の右のお気に入り（差分台帳 A-010） -------------------------------------------------------

const FAVORITE: Record<Locale, string> = { ja: "お気に入り", en: "Favorite" };
const favoriteOf = (page: Page, locale: Locale) => main(page).getByRole("button", { name: FAVORITE[locale], exact: true });

test.describe("店名の右のお気に入り（A-010）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 押すと画面を移らずに入り（aria-pressed=true）、読み直しても入ったまま。もう一度押すと外れる`, async ({ page }, testInfo) => {
      await loginAs(page, locale, uniqueGoogleSub(testInfo), "合成のお気に入りの利用者");
      await openDetail(page, locale, REVIEW_SHOP_MIXED);
      await waitForActionRoute(page, "routes/favorites");
      await expect(favoriteOf(page, locale)).toHaveAttribute("aria-pressed", "false");
      const url = page.url();
      await favoriteOf(page, locale).click();
      await expect(favoriteOf(page, locale)).toHaveAttribute("aria-pressed", "true");
      expect(page.url()).toBe(url);
      // サーバーに入っている（読み直しても入ったまま）
      await page.reload();
      await waitForHydration(page);
      await expect(favoriteOf(page, locale)).toHaveAttribute("aria-pressed", "true");
      await waitForActionRoute(page, "routes/favorite");
      await favoriteOf(page, locale).click();
      await expect(favoriteOf(page, locale)).toHaveAttribute("aria-pressed", "false");
      await page.reload();
      await waitForHydration(page);
      await expect(favoriteOf(page, locale)).toHaveAttribute("aria-pressed", "false");
    });
  }

  test("ja: 390px で、ハートは店名の右（同じ行の上端から）にあり、44px 以上で、店名と重ならない。丸いボタンの列は4つのまま", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成のお気に入りの利用者");
    await openDetail(page, "ja", REVIEW_SHOP_MIXED);
    const h1 = (await main(page).getByRole("heading", { level: 1 }).boundingBox())!;
    const heart = (await favoriteOf(page, "ja").boundingBox())!;
    expect(heart.x).toBeGreaterThanOrEqual(h1.x + h1.width);
    expect(Math.abs(heart.y - h1.y)).toBeLessThan(12);
    expect(heart.width).toBeGreaterThanOrEqual(44);
    expect(heart.height).toBeGreaterThanOrEqual(44);
    expect(heart.x + heart.width).toBeLessThanOrEqual(390);
    await expect(controlsOf(page, "ja")).toHaveCount(4);
    // 丸いボタンの列の中には無い
    await expect(groupOf(page, "ja").getByRole("button", { name: FAVORITE.ja, exact: true })).toHaveCount(0);
  });

  test("ja: 320px でも、ハートは店名の右で画面からはみ出さず、店名と重ならない（店名は残りの幅で折り返す）", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成のお気に入りの利用者");
    await openDetail(page, "ja", REVIEW_SHOP_MIXED);
    const h1 = (await main(page).getByRole("heading", { level: 1 }).boundingBox())!;
    const heart = (await favoriteOf(page, "ja").boundingBox())!;
    expect(heart.x).toBeGreaterThanOrEqual(h1.x + h1.width);
    expect(heart.x + heart.width).toBeLessThanOrEqual(320);
    expect(heart.width).toBeGreaterThanOrEqual(44);
    expect(heart.height).toBeGreaterThanOrEqual(44);
    // 横にはみ出さない（ページ全体が横に送れない）
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  test("ja: ログインしていないときは、ハートが無い", async ({ page }) => {
    await openDetail(page, "ja", REVIEW_SHOP_MIXED);
    await expect(favoriteOf(page, "ja")).toHaveCount(0);
  });
});

// ---- US2: 旅程表追加のシート ---------------------------------------------------------------------

test.describe("旅程表追加のシート（US2）", () => {
  for (const locale of LOCALES) {
    const t = TEXTS[locale];

    test(`${locale}: 開くと新しい順の旅程表、フォーカスは欄。選んで「追加」→ シートが閉じ、帯に知らせと「旅程表を見る」、URL は変わらず、旅程表に店が入る（場面 1・2）`, async ({
      page,
    }, testInfo) => {
      const [older, newer] = await loginWithPlans(page, locale, uniqueGoogleSub(testInfo), ["合成の旅程表（古い）", "合成の旅程表（新しい）"]);
      const shop = REVIEW_SHOP_MIXED;
      await openDetail(page, locale, shop);
      await waitForActionRoute(page, "routes/izakaya-plans");
      const photoParts = await page.locator("gmp-place-details").count();
      const url = page.url();
      const sheet = await openSheet(page, locale);
      // 開いたときはシートそのものにフォーカスし、選ぶ欄にはフォーカスしない（iPhone で選ぶ部品が勝手に開かないように。2026-12-23 Nao）
      await expect(sheet).toBeFocused();
      await expect(selectOf(page, locale)).not.toBeFocused();
      const options = await selectOf(page, locale).locator("option").allTextContents();
      expect(options).toEqual([t.selectPlan, "合成の旅程表（新しい）", "合成の旅程表（古い）"]);
      await selectOf(page, locale).selectOption({ label: "合成の旅程表（古い）" });
      await sheetAddOf(page, locale).click();
      await expect(sheet).toHaveCount(0);
      const status = actionNotice(page).getByRole("status");
      await expect(status).toContainText(t.added);
      await expect(actionNotice(page).getByRole("link", { name: t.viewPlan, exact: true })).toBeVisible();
      // 成功の帯は aria-hidden の祖先の中に無い（閉じ終えてから出す。A1）
      expect(await status.evaluate((el) => el.closest('[aria-hidden="true"]') === null)).toBe(true);
      await expect(addButtonOf(page, locale)).toBeFocused();
      expect(page.url()).toBe(url);
      // 足した後も写真の部品は作り直されない（数が増えない）
      await expect(page.locator("gmp-place-details")).toHaveCount(photoParts);
      expect(await itemCount(page, locale, older!)).toBe(1);
      expect(await itemCount(page, locale, newer!)).toBe(0);
    });

    test(`${locale}: 旅程表の無い人には、案内と「旅程表を作成」。開いたときのフォーカスはシートそのもの（場面 3）`, async ({ page }, testInfo) => {
      await loginWithPlans(page, locale, uniqueGoogleSub(testInfo), []);
      await openDetail(page, locale, REVIEW_SHOP_MIXED);
      const sheet = await openSheet(page, locale);
      await expect(sheet.getByText(t.noPlans, { exact: true })).toBeVisible();
      const create = sheet.getByRole("link", { name: t.createPlan, exact: true });
      await expect(create).toHaveAttribute("href", `/plans/new?locale=${locale}`);
      await expect(sheet).toBeFocused();
      await expect(sheet.getByRole("combobox")).toHaveCount(0);
    });
  }

  for (const how of ["閉じるボタン", "背景", "Esc"] as const) {
    test(`ja: ${how}で閉じると「旅程表追加」にフォーカスが戻る（場面 4）`, async ({ page }, testInfo) => {
      await loginWithPlans(page, "ja", uniqueGoogleSub(testInfo), ["合成の旅程表"]);
      await openDetail(page, "ja", REVIEW_SHOP_MIXED);
      const sheet = await openSheet(page, "ja");
      if (how === "閉じるボタン") await sheet.getByRole("button", { name: TEXTS.ja.close, exact: true }).click();
      else if (how === "背景") await page.mouse.click(5, 5);
      else await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      await expect(addButtonOf(page, "ja")).toBeFocused();
    });
  }

  test("ja: 開いている間は Tab でシートの外に出ない（場面 4）", async ({ page }, testInfo) => {
    await loginWithPlans(page, "ja", uniqueGoogleSub(testInfo), ["合成の旅程表"]);
    await openDetail(page, "ja", REVIEW_SHOP_MIXED);
    const sheet = await openSheet(page, "ja");
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
  });

  test("ja: ログイン中の詳細に、F15 の「旅程表に追加」の枠（欄と「追加」）が無い（US1 の場面 2。S-01 の B）", async ({ page }, testInfo) => {
    await loginWithPlans(page, "ja", uniqueGoogleSub(testInfo), ["合成の旅程表"]);
    await openDetail(page, "ja", REVIEW_SHOP_MIXED);
    await expect(main(page).getByRole("region", { name: TEXTS.ja.sheetTitle, exact: true })).toHaveCount(0);
    await expect(main(page).getByRole("combobox")).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: TEXTS.ja.add, exact: true })).toHaveCount(0);
  });

  for (const failure of ["network", "server"] as const) {
    test(`ja: ${failure}: 足すのに失敗すると、シートは開いたまま、「追加」の上に知らせ。戻して押し直すと足せる（S-04 の A）`, async ({ page }, testInfo) => {
      const n = ACTION_NOTICE_TEXTS.ja;
      const [planId] = await loginWithPlans(page, "ja", uniqueGoogleSub(testInfo), ["合成の失敗の旅程表"]);
      await openDetail(page, "ja", REVIEW_SHOP_MIXED);
      await waitForActionRoute(page, "routes/izakaya-plans");
      const sheet = await openSheet(page, "ja");
      const restore = await induceFailure(page, failure, (target) => target.pathname.startsWith("/izakaya_plans"));
      await sheetAddOf(page, "ja").click();
      const inline = sheet.getByTestId("inline-action-notice");
      await expect(inline.getByRole("alert")).toContainText(failure === "network" ? n.network : n.server);
      await expect(sheet).toBeVisible();
      // 知らせは「追加」の上
      expect((await inline.boundingBox())!.y).toBeLessThan((await sheetAddOf(page, "ja").boundingBox())!.y);
      await expect(actionNotice(page)).toHaveCount(0);
      await restore();
      await sheetAddOf(page, "ja").click();
      await expect(sheet).toHaveCount(0);
      await expect(actionNotice(page).getByRole("status")).toContainText(TEXTS.ja.added);
      expect(await itemCount(page, "ja", planId!)).toBe(1);
    });
  }

  test("ja: ログインが切れていると、シートは開いたまま、知らせとログインのボタン", async ({ page }, testInfo) => {
    const n = ACTION_NOTICE_TEXTS.ja;
    await loginWithPlans(page, "ja", uniqueGoogleSub(testInfo), ["合成のログイン切れの旅程表"]);
    await openDetail(page, "ja", REVIEW_SHOP_MIXED);
    await waitForActionRoute(page, "routes/izakaya-plans");
    const url = new URL(page.url());
    const sheet = await openSheet(page, "ja");
    await page.context().clearCookies();
    await sheetAddOf(page, "ja").click();
    const inline = sheet.getByTestId("inline-action-notice");
    await expect(inline.getByRole("alert")).toContainText(n.sessionExpired);
    await expect(inline.getByRole("link", { name: n.login, exact: true })).toHaveAttribute(
      "href",
      `/login?locale=ja&return_to=${encodeURIComponent(url.pathname + url.search)}`,
    );
    expect(page.url()).toBe(url.href);
  });

  test("ja: 送っている途中で閉じても送信は続き、結果は画面の下の帯に出る。開き直すと選んだ旅程表が残っている（U2）", async ({ page }, testInfo) => {
    const [first, second] = await loginWithPlans(page, "ja", uniqueGoogleSub(testInfo), ["合成の旅程表（一つ目）", "合成の旅程表（二つ目）"]);
    await openDetail(page, "ja", REVIEW_SHOP_MIXED);
    await waitForActionRoute(page, "routes/izakaya-plans");
    // 送り先の応答を遅らせる（送った後すぐに閉じるため）
    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname.startsWith("/izakaya_plans"),
      async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        await released;
        return route.continue();
      },
    );
    const sheet = await openSheet(page, "ja");
    await selectOf(page, "ja").selectOption({ label: "合成の旅程表（一つ目）" });
    await sheetAddOf(page, "ja").click();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    release();
    await expect(actionNotice(page).getByRole("status")).toContainText(TEXTS.ja.added);
    // 開き直すと、選んだ旅程表が残っている
    await openSheet(page, "ja");
    await expect(selectOf(page, "ja").locator("option:checked")).toHaveText("合成の旅程表（一つ目）");
    await page.keyboard.press("Escape");
    expect(await itemCount(page, "ja", first!)).toBe(1);
    expect(await itemCount(page, "ja", second!)).toBe(0);
  });
});
