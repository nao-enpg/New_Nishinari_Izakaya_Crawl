// 居酒屋一覧のランダムな並び（specs/013-izakaya-list-random の spec.md の US1〜US3、FR-002〜FR-009〈戻る・読み直しは FR-006〉、
// SC-002〜SC-004、research.md S-01・R-02〜R-06、tasks.md T021）。
// - E2E のビルドでは、種（random）の無い一覧は決まった種（e2e/helpers/list-seed.ts の E2E_LIST_SEED。wrangler.jsonc の env.e2e.vars.LIST_SEED_FOR_TEST）で
//   混ぜた並びで出て、動き出した後に URL の末尾へ &random=<種> が書き込まれる（S-01 の A）
// - 決まった種のままでは、種の引き継ぎが漏れても同じ並びになり見逃すので、決まった種と違う種（OTHER_SEED = 777）の URL から始め、
//   移った先の URL・リンクの href・フォームの hidden の random の値を確かめる（research.md の独立したレビューの高1）
// - 期待の並びは、loader と同じ作り方（店の番号の順に並べてから seededShuffle）で作る。店の番号をこのファイルに書かない
// - 合成データ（pnpm db:reset の後。載せている店は 25 店）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。現在地は合成の座標
// - ボタンやリンクを押す前に、画面が動き出す（<html data-hydrated>）のを待つ。JavaScript を止めた context だけは待たない
// - 開き直すと種が変わること（乱数で決まる種）は、単体テスト（test/izakayas-route.test.ts）で確かめる。E2E では、開き直した後の種が決まった種になる
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Browser, BrowserContext, Page } from "@playwright/test";

import { selectNearest } from "../app/lib/nearby.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { countPageViews, expect, open, test, type Locale } from "./fixtures";
import {
  E2E_LIST_SEED,
  expectedSeedOf,
  LISTED_IDS_BY_NUMBER,
  LISTED_IDS_SEEDED,
  randomOf,
  seededOrder,
  waitForSeedWritten,
} from "./helpers/list-seed";
import { mainNav, NAV_TEXTS, waitForHydration } from "./helpers/login";

const TEXTS: Record<
  Locale,
  {
    showMore: string;
    showRemaining: (n: number) => string;
    shownCount: (shown: number, total: number) => string;
    searchByName: string;
    search: string;
    clearSearch: string;
    clearNarrowDown: string;
    nearby: string;
    showMap: string;
    /** トップのカード「呑みに行く」（e2e/top.spec.ts と同じ） */
    topIzakaya: string;
  }
> = {
  ja: {
    showMore: "次の10件を表示",
    showRemaining: (n) => `残りの${n}件を表示`,
    shownCount: (shown, total) => `${total}件中${shown}件を表示`,
    searchByName: "店名で検索する",
    search: "検索",
    clearSearch: "検索解除",
    clearNarrowDown: "絞り込み解除",
    nearby: "現在地から近い10件を表示",
    showMap: "Googleマップを表示",
    topIzakaya: "呑みに行く",
  },
  en: {
    showMore: "Show next 10",
    showRemaining: (n) => `Show remaining ${n}`,
    shownCount: (shown, total) => `Showing ${shown} of ${total}`,
    searchByName: "Search by Name",
    search: "Search",
    clearSearch: "Clear Search",
    clearNarrowDown: "Clear Narrow Down",
    nearby: "Show 10 Nearby from Current Location",
    showMap: "Show Google Map",
    topIzakaya: "Go Drinking",
  },
};

const LOCALES: readonly Locale[] = ["ja", "en"];
const VIEWPORTS = [
  { name: "スマホ", width: 390, height: 844 },
  { name: "パソコン", width: 1280, height: 800 },
] as const;

// ---- 合成データと種から決める期待の値 --------------------------------------------------------------

const DATASET = SYNTHETIC_SEED_DATASET;
/** 決まった種と違う種（S-01） */
const OTHER_SEED = 777;
const TOTAL = LISTED_IDS_BY_NUMBER.length;
/** 種 777 の並び（載せている全店） */
const ORDER_OTHER = seededOrder(LISTED_IDS_BY_NUMBER, OTHER_SEED);
/** 決まった種の並び（載せている全店） */
const ORDER_E2E = [...LISTED_IDS_SEEDED];

const nameOf = (id: number): string => DATASET.izakayas.find((i) => i.id === id)!.name;
const tagIdsOf = (id: number): number[] => DATASET.izakayaTags.filter((t) => t.izakayaId === id).map((t) => t.tagId);
const tagNameOf = (tagId: number): string => DATASET.tags.find((t) => t.id === tagId)!.name;
/** タグの確かめに使うタグ（合成データの番号 1。載せている店のうち 5 店。e2e/izakaya-list-more.spec.ts の TAG_A と同じ） */
const TAG_A = 1;
const IDS_WITH_TAG_A = LISTED_IDS_BY_NUMBER.filter((id) => tagIdsOf(id).includes(TAG_A));
/** 載せている全店の店名に含まれる語（店名の検索で全店に当てる） */
const COMMON_WORD = nameOf(LISTED_IDS_BY_NUMBER[0]!).split(" ")[0]!;

/** 合成の現在地（実在の場所ではない。e2e/nearby.spec.ts の POSITION と同じ架空の点） */
const NEARBY_POSITION = { lat: 34.64567, lng: 135.49876 };
/** 有効な座標のある店（取得から 30 日を過ぎた店と、座標の無い店は除く） */
const hasValidLocation = (id: number): boolean => {
  const location = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)?.location;
  return location !== null && location !== undefined && location.age !== "over30";
};
const locationOf = (id: number): { lat: number; lng: number } => {
  const location = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.location!;
  return { lat: location.lat, lng: location.lng };
};
/** 座標のある載せている店（番号の順。地図のピンを置く順。FR-007・R-06） */
const MARKER_IDS = LISTED_IDS_BY_NUMBER.filter(hasValidLocation);
/** 全店から選んだ近い10件（単体テスト済みの selectNearest。同じ距離は番号の順なので、渡す順によらない） */
const NEAREST_IDS = selectNearest(
  MARKER_IDS.map((id) => ({ id, location: locationOf(id) })),
  NEARBY_POSITION,
  10,
).map((shop) => shop.id);

// ---- 画面の部品 ------------------------------------------------------------------------------------

const main = (page: Page) => page.getByRole("main");
const cardHeadings = (page: Page) => main(page).getByRole("article").getByRole("heading", { level: 2 });
const shownCount = (page: Page) => main(page).getByRole("status");
const moreButton = (page: Page, name: string) => main(page).getByRole("link", { name, exact: true });
const banner = (page: Page) => page.getByRole("banner");

async function expectCards(page: Page, ids: readonly number[]): Promise<void> {
  await expect(cardHeadings(page)).toHaveText(ids.map(nameOf));
}

/** 種の付いた一覧の URL（パスとクエリ）。クエリの順は locale → random（→ shown） */
function listPath(locale: Locale, seed: number, shown?: number): string {
  return `/izakayas?locale=${locale}&random=${seed}${shown === undefined ? "" : `&shown=${shown}`}`;
}

/** 一覧を開き、画面が動き出して URL の種がそろう（書き込みが要るときは書き込まれる）のを待つ */
async function openList(page: Page, path: string): Promise<void> {
  await open(page, path);
  await waitForHydration(page);
  await waitForSeedWritten(page, expectedSeedOf(path));
}

/** 開閉の欄（店名検索・タグ）を開く */
async function openDisclosure(page: Page, testId: "name-search" | "tag-search"): Promise<void> {
  const details = page.getByTestId(testId);
  if ((await details.getAttribute("open")) === null) await details.locator("summary").click();
  await expect(details).toHaveAttribute("open", "");
}

/** href を URL に分ける（パスとクエリで比べる） */
function parseHref(href: string | null): URL {
  expect(href).not.toBeNull();
  return new URL(href!, "http://e2e.invalid");
}

/** 別の context（外部への通信は止める）。JavaScript を止めた画面の確かめに使う（e2e/izakaya-list-more.spec.ts と同じ形） */
async function newContext(browser: Browser, baseURL: string, javaScriptEnabled: boolean): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL, javaScriptEnabled });
  await context.route(
    (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
    (route) => route.abort("blockedbyclient"),
  );
  return context;
}

type E2eGoogleMaps = { maps: number; markers: { title: string; lat: number; lng: number }[] };

/** 偽の Google の記録（地図とピン）のコピー */
function googleMaps(page: Page): Promise<E2eGoogleMaps> {
  return page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __e2eGoogle: E2eGoogleMaps }).__e2eGoogle)) as E2eGoogleMaps);
}

// ---- 前提 -------------------------------------------------------------------------------------------

test.describe("前提（research.md S-01）", () => {
  test("決まった種は、wrangler.jsonc の e2e の LIST_SEED_FOR_TEST と同じ値（1つだけ）", () => {
    const text = readFileSync(resolve("wrangler.jsonc"), "utf8");
    const values = [...text.matchAll(/"LIST_SEED_FOR_TEST"\s*:\s*"([^"]*)"/g)].map((match) => match[1]);
    expect(values).toEqual([String(E2E_LIST_SEED)]);
  });

  test("載せている店は 21〜29 店。決まった種と 777 では、最初の10件もタグで絞った並びも違う", () => {
    expect(TOTAL).toBeGreaterThan(20);
    expect(TOTAL).toBeLessThan(30);
    expect(OTHER_SEED).not.toBe(E2E_LIST_SEED);
    expect(ORDER_OTHER.slice(0, 10)).not.toEqual(ORDER_E2E.slice(0, 10));
    expect(seededOrder(IDS_WITH_TAG_A, OTHER_SEED)).not.toEqual(seededOrder(IDS_WITH_TAG_A));
    // どちらの並びも、載せている全店をちょうど1回ずつ含む
    for (const order of [ORDER_OTHER, ORDER_E2E]) expect([...order].sort((a, b) => a - b)).toEqual([...LISTED_IDS_BY_NUMBER]);
    // タグで絞った一覧は 10 件以下、店名の語は全店に当たる
    expect(IDS_WITH_TAG_A.length).toBeGreaterThan(1);
    expect(IDS_WITH_TAG_A.length).toBeLessThanOrEqual(10);
    expect(LISTED_IDS_BY_NUMBER.every((id) => nameOf(id).includes(COMMON_WORD))).toBe(true);
  });

  test("決まった種の並びで、ほかの E2E の前提が成り立つ（F8 の段階表示・近い10件・地図・お気に入り・詳細）", () => {
    const first10 = ORDER_E2E.slice(0, 10);
    const next10 = ORDER_E2E.slice(10, 20);
    // F8: 詳細へ移って「戻る」の店（次の10件の7つ目）がある
    expect(next10[6]).toBeDefined();
    // F8・地図: 最初の10件のカードに無いピン（座標のある店）がある
    const pinsOutsideFirst10 = MARKER_IDS.filter((id) => !first10.includes(id));
    expect(pinsOutsideFirst10.length).toBeGreaterThan(0);
    // F8: 全店から選んだ近い10件に、最初の10件の外の店が入る
    expect(NEAREST_IDS).toHaveLength(10);
    expect(NEAREST_IDS.some((id) => !first10.includes(id))).toBe(true);
    // 近い10件: 最初の10件に、近い10件に入らない店がある（ハートの確かめ）
    expect(first10.some((id) => !NEAREST_IDS.includes(id))).toBe(true);
    // お気に入り: 最初の10件に、合成のユーザー1のお気に入りでない店が2つ以上ある
    const legacyFavorites = DATASET.favorites.filter((f) => f.userId === 1).map((f) => f.izakayaId);
    expect(first10.filter((id) => !legacyFavorites.includes(id)).length).toBeGreaterThanOrEqual(2);
    // 一覧: 最初の10件に、タグのある店とタグの無い店がある。並びの最初の店にタグがある（写真の要素を残す条件の確かめ）
    expect(first10.some((id) => tagIdsOf(id).length > 0)).toBe(true);
    expect(first10.some((id) => tagIdsOf(id).length === 0)).toBe(true);
    expect(tagIdsOf(first10[0]!).length).toBeGreaterThan(0);
    // 詳細: 紹介文とタグ2つ以上の店（e2e/izakaya-detail.spec.ts の WITH_DESCRIPTION_ID と同じ選び方）が、最初の10件にある
    const withDescription = LISTED_IDS_BY_NUMBER.find((id) => DATASET.izakayas.find((i) => i.id === id)!.description !== null && tagIdsOf(id).length >= 2)!;
    expect(first10).toContain(withDescription);
  });
});

// ---- US1: 開くたびに並びが変わる -----------------------------------------------------------------------

for (const viewport of VIEWPORTS) {
  for (const locale of LOCALES) {
    test.describe(`US1: ${viewport.name}（${viewport.width}×${viewport.height}）・${locale}`, () => {
      test.use({ viewport: { width: viewport.width, height: viewport.height } });

      test("トップのカードと下のナビの「さがす」の href に random が無い。種 777 の一覧から「さがす」で開き直すと、決まった種の並びになり、URL に random が書き込まれ、履歴は1つだけ増える", async ({ page }) => {
        const t = TEXTS[locale];
        // トップのカード（一覧の外からのリンク。FR-003）
        await open(page, `/?locale=${locale}`);
        await waitForHydration(page);
        const card = parseHref(await main(page).getByRole("link", { name: t.topIzakaya, exact: true }).getAttribute("href"));
        expect(card.pathname + card.search).toBe(`/izakayas?locale=${locale}`);
        expect(card.searchParams.has("random")).toBe(false);

        // 種 777 の一覧
        await openList(page, listPath(locale, OTHER_SEED));
        await expectCards(page, ORDER_OTHER.slice(0, 10));
        const search = mainNav(page, locale).getByRole("link", { name: NAV_TEXTS[locale].search, exact: true });
        const searchHref = parseHref(await search.getAttribute("href"));
        expect(searchHref.pathname).toBe("/izakayas");
        expect(searchHref.searchParams.get("locale")).toBe(locale);
        expect(searchHref.searchParams.has("random")).toBe(false);

        // 「さがす」で開き直す: 新しい種（E2E では決まった種）の並び。種は履歴を足さずに書き込まれる（FR-002）
        const historyBefore = await page.evaluate(() => window.history.length);
        await search.click();
        await waitForSeedWritten(page, E2E_LIST_SEED);
        await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.search === `?locale=${locale}&random=${E2E_LIST_SEED}`);
        await expectCards(page, ORDER_E2E.slice(0, 10));
        await expect(shownCount(page)).toHaveText(t.shownCount(10, TOTAL));
        expect(await page.evaluate(() => window.history.length)).toBe(historyBefore + 1);
      });

      test("同じ種（777）の URL を2回開くと、同じ並び（URL は変わらない）。サーバーが描く HTML のカードも同じ順", async ({ page, request }) => {
        const path = listPath(locale, OTHER_SEED);
        for (let i = 0; i < 2; i += 1) {
          await openList(page, path);
          await expectCards(page, ORDER_OTHER.slice(0, 10));
          const url = new URL(page.url());
          expect(url.pathname + url.search).toBe(path);
        }
        const html = await (await request.get(path)).text();
        const ids = [...html.matchAll(/<article\b[^>]*\bid="izakaya-(\d+)"/g)].map((match) => Number(match[1]));
        expect(ids).toEqual(ORDER_OTHER.slice(0, 10));
      });
    });
  }
}

test.describe("US1: 種の無い・形に合わない URL", () => {
  test("種の無い /izakayas?locale=ja は、決まった種の並びで出て、URL の末尾に random が書き込まれる（履歴は増えない）", async ({ page }) => {
    // 履歴の数は、文書を読み込んだ直後（書き込みの前）に記録する（動き出した後に測ると、push でも同じ値になり見逃すため）
    await page.addInitScript(() => {
      (window as unknown as { __historyAtStart: number }).__historyAtStart = window.history.length;
    });
    // 書き込みで画面のデータの要求（.data。一覧と root の loader の呼び直し）が出ないこと（R-03）
    const dataRequests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.endsWith(".data")) dataRequests.push(request.url());
    });
    await open(page, "/izakayas?locale=ja");
    await waitForHydration(page);
    const historyBefore = await page.evaluate(() => (window as unknown as { __historyAtStart: number }).__historyAtStart);
    await waitForSeedWritten(page);
    expect(dataRequests).toEqual([]);
    expect(new URL(page.url()).search).toBe(`?locale=ja&random=${E2E_LIST_SEED}`);
    await expectCards(page, ORDER_E2E.slice(0, 10));
    expect(await page.evaluate(() => window.history.length)).toBe(historyBefore);
  });

  test("random=abc は、無いときと同じ（決まった種の並び）で、URL の random が置き換わる。ほかのクエリと順と # は残る", async ({ page }) => {
    await open(page, "/izakayas?locale=ja&random=abc&shown=20#izakaya-1");
    await waitForHydration(page);
    await waitForSeedWritten(page);
    await expect(page).toHaveURL((url) => url.search === `?locale=ja&shown=20&random=${E2E_LIST_SEED}` && url.hash === "#izakaya-1");
    await expectCards(page, ORDER_E2E.slice(0, 20));
  });
});

// ---- US2: 段階表示・戻る・条件の変更でも、店が重ならず抜けない ----------------------------------------------

test.describe("US2: JavaScript を止めた一覧（種 777）", () => {
  test("「次の10件を表示」を2回押すと、移った先の URL は random=777 のまま。出た25件は種 777 の並びで、重なりも抜けも無い。言語の切り替え・タグ・店名検索にも 777", async ({ browser, baseURL }) => {
    const t = TEXTS.ja;
    const context = await newContext(browser, baseURL!, false);
    const page = await context.newPage();
    try {
      const response = await page.goto(listPath("ja", OTHER_SEED));
      expect(response?.status()).toBe(200);
      await expectCards(page, ORDER_OTHER.slice(0, 10));
      // サーバーが描いたリンクとフォームに、URL の種（FR-002・FR-004・FR-005）
      await expect(banner(page).getByRole("link", { name: "EN", exact: true })).toHaveAttribute("href", listPath("en", OTHER_SEED));
      await expect(page.getByTestId("name-search").locator('input[type="hidden"][name="random"]')).toHaveAttribute("value", String(OTHER_SEED));
      await expect(page.getByTestId("tag-search").locator("a").filter({ hasText: tagNameOf(TAG_A) })).toHaveAttribute(
        "href",
        `/izakayas?q%5Btags_id_all%5D%5B%5D=${TAG_A}&random=${OTHER_SEED}&locale=ja`,
      );

      // 1回目: 11〜20件目
      const first = moreButton(page, t.showMore);
      await expect(first).toHaveAttribute("href", `${listPath("ja", OTHER_SEED, 20)}#izakaya-${ORDER_OTHER[10]}`);
      await first.click();
      await expect(page).toHaveURL((url) => url.pathname + url.search === listPath("ja", OTHER_SEED, 20) && url.hash === `#izakaya-${ORDER_OTHER[10]}`);
      await page.waitForLoadState("load");
      await expectCards(page, ORDER_OTHER.slice(0, 20));
      await expect(banner(page).getByRole("link", { name: "EN", exact: true })).toHaveAttribute("href", listPath("en", OTHER_SEED, 20));

      // 2回目: 残りの5件
      const remaining = moreButton(page, t.showRemaining(TOTAL - 20));
      await expect(remaining).toHaveAttribute("href", `${listPath("ja", OTHER_SEED, 30)}#izakaya-${ORDER_OTHER[20]}`);
      await remaining.click();
      await expect(page).toHaveURL((url) => url.pathname + url.search === listPath("ja", OTHER_SEED, 30));
      await page.waitForLoadState("load");
      await expectCards(page, ORDER_OTHER);
      await expect(shownCount(page)).toHaveText(t.shownCount(TOTAL, TOTAL));
      await expect(page.getByTestId("izakaya-list-more")).toHaveCount(0);

      // 出た店の組は、載せている店とちょうど同じ（重なり 0、抜け 0。SC-003）
      const headings = (await cardHeadings(page).allTextContents()).map((text) => text.trim());
      expect(headings).toHaveLength(TOTAL);
      expect(new Set(headings).size).toBe(TOTAL);
      expect([...headings].sort()).toEqual(LISTED_IDS_BY_NUMBER.map(nameOf).sort());
      expect(randomOf(page.url())).toBe(String(OTHER_SEED));
    } finally {
      await context.close();
    }
  });
});

test.describe("US2: JavaScript のある一覧（種 777）", () => {
  test("「次の10件を表示」を押すと、URL は random=777&shown=20 で、種 777 の並びの続き（重ならない）", async ({ page }) => {
    await openList(page, listPath("ja", OTHER_SEED));
    await expectCards(page, ORDER_OTHER.slice(0, 10));
    await moreButton(page, TEXTS.ja.showMore).click();
    await expect(page).toHaveURL((url) => url.search === `?locale=ja&random=${OTHER_SEED}&shown=20` && url.hash === "");
    await expectCards(page, ORDER_OTHER.slice(0, 20));
    await moreButton(page, TEXTS.ja.showRemaining(TOTAL - 20)).click();
    await expect(page).toHaveURL((url) => url.search === `?locale=ja&random=${OTHER_SEED}&shown=30`);
    await expectCards(page, ORDER_OTHER);
  });

  test.describe("スマホ（390×844）", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("random=777&shown=20 から詳細を開いて「戻る」・読み直しで、同じ20件が同じ順。EN と JP でも同じ（href にも random=777）", async ({ page }) => {
      const path = listPath("ja", OTHER_SEED, 20);
      await openList(page, path);
      await expectCards(page, ORDER_OTHER.slice(0, 20));

      // 詳細へ（足した10件の中の店）→「戻る」
      const target = ORDER_OTHER[16]!;
      await main(page).locator(`#izakaya-${target} h2 a`).click();
      await expect(page).toHaveURL((url) => url.pathname === `/izakayas/${target}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(nameOf(target));
      await page.goBack();
      await expect(page).toHaveURL((url) => url.pathname + url.search === path);
      await expectCards(page, ORDER_OTHER.slice(0, 20));
      await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(20, TOTAL));

      // 読み直し（URL の種のとおり）
      await page.reload();
      await waitForHydration(page);
      await expect(page).toHaveURL((url) => url.pathname + url.search === path);
      await expectCards(page, ORDER_OTHER.slice(0, 20));

      // EN（地図・写真を読み込んだ後は文書の読み込み直しになることがある。どちらでも URL と並びは同じ）
      const en = banner(page).getByRole("link", { name: "EN", exact: true });
      await expect(en).toHaveAttribute("href", listPath("en", OTHER_SEED, 20));
      await en.click();
      await page.waitForURL((url) => url.searchParams.get("locale") === "en");
      await waitForHydration(page);
      await expect(page).toHaveURL((url) => url.pathname + url.search === listPath("en", OTHER_SEED, 20));
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expectCards(page, ORDER_OTHER.slice(0, 20));
      await expect(shownCount(page)).toHaveText(TEXTS.en.shownCount(20, TOTAL));

      // JP に戻す
      const ja = banner(page).getByRole("link", { name: "JP", exact: true });
      await expect(ja).toHaveAttribute("href", path);
      await ja.click();
      await page.waitForURL((url) => url.searchParams.get("locale") === "ja");
      await waitForHydration(page);
      await expect(page).toHaveURL((url) => url.pathname + url.search === path);
      await expectCards(page, ORDER_OTHER.slice(0, 20));
    });
  });

  for (const locale of LOCALES) {
    test(`${locale}: タグ・絞り込み解除・店名の検索・検索解除で、random=777 が残り、shown が外れて10件に戻る（href とフォームの hidden の値も 777）`, async ({ page }) => {
      const t = TEXTS[locale];
      await openList(page, listPath(locale, OTHER_SEED, 20));
      await expectCards(page, ORDER_OTHER.slice(0, 20));

      // タグ
      await openDisclosure(page, "tag-search");
      const tag = page.getByTestId("tag-search").getByRole("link", { name: tagNameOf(TAG_A), exact: true });
      await expect(tag).toHaveAttribute("href", `/izakayas?q%5Btags_id_all%5D%5B%5D=${TAG_A}&random=${OTHER_SEED}&locale=${locale}`);
      await tag.click();
      await expect(page).toHaveURL((url) => url.searchParams.getAll("q[tags_id_all][]").join(",") === String(TAG_A));
      expect(randomOf(page.url())).toBe(String(OTHER_SEED));
      expect(new URL(page.url()).searchParams.has("shown")).toBe(false);
      await expectCards(page, seededOrder(IDS_WITH_TAG_A, OTHER_SEED));

      // 絞り込み解除
      const clearNarrow = main(page).getByRole("link", { name: t.clearNarrowDown, exact: true });
      await expect(clearNarrow).toHaveAttribute("href", `/izakayas?random=${OTHER_SEED}&locale=${locale}`);
      await clearNarrow.click();
      await expect(page).toHaveURL((url) => url.pathname + url.search === `/izakayas?random=${OTHER_SEED}&locale=${locale}`);
      await expectCards(page, ORDER_OTHER.slice(0, 10));
      await expect(moreButton(page, t.showMore)).toBeVisible();

      // 店名の検索（全店に当たる語）。フォームの hidden に種
      await openDisclosure(page, "name-search");
      await expect(page.getByTestId("name-search").locator('input[type="hidden"][name="random"]')).toHaveAttribute("value", String(OTHER_SEED));
      await page.getByRole("textbox", { name: t.searchByName }).fill(COMMON_WORD);
      await page.getByRole("button", { name: t.search, exact: true }).click();
      await expect(page).toHaveURL((url) => url.searchParams.get("q[name_cont]") === COMMON_WORD);
      expect(randomOf(page.url())).toBe(String(OTHER_SEED));
      expect(new URL(page.url()).searchParams.has("shown")).toBe(false);
      await expectCards(page, ORDER_OTHER.slice(0, 10));

      // 検索解除
      await openDisclosure(page, "name-search");
      const clearSearch = main(page).getByRole("link", { name: t.clearSearch, exact: true });
      await expect(clearSearch).toHaveAttribute("href", `/izakayas?random=${OTHER_SEED}&locale=${locale}`);
      await clearSearch.click();
      await expect(page).toHaveURL((url) => url.pathname + url.search === `/izakayas?random=${OTHER_SEED}&locale=${locale}`);
      await expectCards(page, ORDER_OTHER.slice(0, 10));
    });
  }
});

// ---- US3: 地図・近い10件・計測・検索エンジンは変わらない -----------------------------------------------------

test.describe("US3: canonical と og:url（FR-008）", () => {
  test("?random=12345&shown=20&locale=ja の canonical と og:url は /izakayas?locale=ja（random と shown を除く）", async ({ page, baseURL }) => {
    await openList(page, "/izakayas?random=12345&shown=20&locale=ja");
    const expected = new URL("/izakayas?locale=ja", baseURL).toString();
    await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute("href", expected);
    await expect(page.locator('head meta[property="og:url"]')).toHaveAttribute("content", expected);
  });

  test("種の無い URL で開いて種が書き込まれた後も、canonical と og:url に random は入らない", async ({ page, baseURL }) => {
    await openList(page, "/izakayas?locale=ja");
    const expected = new URL("/izakayas?locale=ja", baseURL).toString();
    await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute("href", expected);
    await expect(page.locator('head meta[property="og:url"]')).toHaveAttribute("content", expected);
  });
});

test.describe("US3: 計測（FR-009、SC-004）", () => {
  test("種だけの書き込みと「次の10件を表示」で page_view は増えない。送った page_location に random は無い", async ({ page }) => {
    await open(page, "/izakayas?locale=ja");
    await waitForHydration(page);
    await expect.poll(() => countPageViews(page)).toBe(1);
    await waitForSeedWritten(page);
    await page.waitForTimeout(300);
    expect(await countPageViews(page)).toBe(1);

    await moreButton(page, TEXTS.ja.showMore).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("shown") === "20");
    await page.waitForTimeout(300);
    expect(await countPageViews(page)).toBe(1);

    const locations = await page.evaluate(() =>
      Array.from((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [])
        .filter((entry) => entry?.[0] === "event" && entry?.[1] === "page_view")
        .map((entry) => (entry[2] as { page_location: string }).page_location),
    );
    expect(locations).toHaveLength(1);
    for (const location of locations) expect(new URL(location).searchParams.has("random"), location).toBe(false);
  });
});

test.describe("US3: 近い10件と地図のピンは、種によらない（FR-007）", () => {
  for (const start of [
    { label: "種の無い URL（決まった種）", path: "/izakayas?locale=ja", order: ORDER_E2E },
    { label: "種 777", path: listPath("ja", OTHER_SEED), order: ORDER_OTHER },
  ]) {
    test(`${start.label}: 地図のピンは座標のある全店で、店の番号の順に置く。近い10件は全店から距離の順（同じ結果）`, async ({ page, context }) => {
      await context.grantPermissions(["geolocation"]);
      await context.setGeolocation({ latitude: NEARBY_POSITION.lat, longitude: NEARBY_POSITION.lng });
      await openList(page, start.path);
      await expectCards(page, start.order.slice(0, 10));

      // 地図のピン（偽の Google が置いた順のまま比べる）
      await main(page).getByRole("button", { name: TEXTS.ja.showMap, exact: true }).click();
      await expect.poll(async () => (await googleMaps(page)).maps).toBe(1);
      await expect
        .poll(async () => (await googleMaps(page)).markers)
        .toEqual(MARKER_IDS.map((id) => ({ title: nameOf(id), ...locationOf(id) })));

      // 近い10件（カードの順も、ピンも、種によらない）
      await main(page).getByRole("button", { name: TEXTS.ja.nearby, exact: true }).click();
      await expectCards(page, NEAREST_IDS);
      await expect
        .poll(async () => (await googleMaps(page)).markers.map((marker) => marker.title))
        .toEqual([...NEAREST_IDS].sort((a, b) => a - b).map(nameOf));
      // URL の種はそのまま
      expect(randomOf(page.url())).toBe(String(expectedSeedOf(start.path)));
    });
  }
});
