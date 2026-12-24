// 居酒屋の一覧の地図（specs/004-izakaya の spec.md の US5、quickstart.md の 3「地図」、contracts/google.md の「地図」「E2E の差し替え」、
// contracts/screens.md の「一覧」、research.md R-05・R-07、tasks.md T051）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts。window.__e2eGoogle に記録する）だけを使う
// - 店名・タグ・座標は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET と SYNTHETIC_SEED_EXTRAS から読む（このファイルに値を書かない）
// - ボタンを押す前に、画面が動き出す（<html data-hydrated>）のを待つ。JavaScript を止めた context だけは待たない
// - F9（specs/009-design-refresh の FR-018、contracts/screens.md の 10、research.md S-03、tasks.md T022）: 地図を作るときに colorScheme: "DARK" を渡す
//   （偽物が記録する mapOptions に入る）。読むライブラリは maps・marker のまま（core を読まない）。Map ID・読む回数は今のまま
// - F13（specs/013-izakaya-list-random の tasks.md T022）: カードの並びは、E2E のビルドの決まった種で混ぜた並び（e2e/helpers/list-seed.ts の seededOrder）。
//   ピンは種によらない（偽物の記録は名前順にそろえて比べる）
import type { Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { ACTION_NOTICE_TEXTS, actionNotice } from "./helpers/action-notice";
import { LISTED_IDS_BY_NUMBER, seededOrder, waitForSeedWritten } from "./helpers/list-seed";
import { waitForHydration } from "./helpers/login";

// F20（specs/020-izakaya-list-toolbar の S-04）: 地図のボタンの文字は開いても閉じても「地図」。開いているかは aria-expanded
const TEXTS: Record<Locale, { map: string; searchByName: string; search: string }> = {
  ja: { map: "地図", searchByName: "店名でさがす", search: "検索" },
  en: { map: "Map", searchByName: "Search by name", search: "Search" },
};

/** contracts/google.md の「地図」で固定した値 */
const MAP_CENTER = { lat: 34.6492213, lng: 135.5033723 };
const MAP_ZOOM = 16;
/** wrangler.jsonc の e2e の vars（合成の値） */
const MAP_ID = "e2e-dummy-map-id";

// ---- 合成データから決める期待の値 ------------------------------------------------------------

const DATASET = SYNTHETIC_SEED_DATASET;
/** 載せている店（番号の順）。カードの並びは seededOrder で作る（F13） */
const LISTED_IDS: number[] = [...LISTED_IDS_BY_NUMBER];

const nameOf = (id: number): string => DATASET.izakayas.find((i) => i.id === id)!.name;
const tagNameOf = (tagId: number): string => DATASET.tags.find((t) => t.id === tagId)!.name;
const tagIdsOf = (id: number): number[] => DATASET.izakayaTags.filter((t) => t.izakayaId === id).map((t) => t.tagId);
/** タグで絞った一覧のカードの並び（絞った店の組を、決まった種で混ぜた並び。F13） */
const idsWithTags = (...tagIds: number[]): number[] => seededOrder(LISTED_IDS.filter((id) => tagIds.every((t) => tagIdsOf(id).includes(t))));
/** 一覧を開いたときにカードで出る、並びの先頭10件（F8 の段階表示。specs/008-izakaya-list-more の FR-001。F13: 決まった種の並び）。ピンは、これによらず全店（FR-009） */
const FIRST_PAGE_IDS = seededOrder(LISTED_IDS).slice(0, 10);

/** 有効な座標のある店（取得から 30 日を過ぎた店と、座標の無い店は除く。FR-019） */
const hasValidLocation = (id: number): boolean => {
  const location = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)?.location;
  return location !== null && location !== undefined && location.age !== "over30";
};
const markerIds = (ids: number[]): number[] => ids.filter(hasValidLocation);
const locationOf = (id: number): { lat: number; lng: number } => {
  const location = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.location!;
  return { lat: location.lat, lng: location.lng };
};
/** 偽の Google が記録するピンの形（名前順にそろえる） */
const expectedMarkers = (ids: number[]) =>
  markerIds(ids)
    .map((id) => ({ title: nameOf(id), ...locationOf(id) }))
    .sort((a, b) => a.title.localeCompare(b.title));

// タグの確かめに使う 1 つ（合成データでは、タグ 1 が 5 店）
const TAG_A = 1;

// ---- 画面と記録の部品 --------------------------------------------------------------------------

type E2eGoogle = {
  loads: number;
  libraries: string[];
  maps: number;
  /** colorScheme は F9 から（地図を作るときに渡した値。偽物が記録する） */
  mapOptions: { center: { lat: number; lng: number }; zoom: number; mapId: string | null; colorScheme?: string }[];
  markers: { title: string; lat: number; lng: number }[];
};

/** 偽の Google の記録のコピー */
function google(page: Page): Promise<E2eGoogle> {
  return page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __e2eGoogle: E2eGoogle }).__e2eGoogle)) as E2eGoogle);
}

const sortedMarkers = (record: E2eGoogle) => [...record.markers].sort((a, b) => a.title.localeCompare(b.title));

const cards = (page: Page) => page.getByRole("article");
const cardHeadings = (page: Page) => page.getByRole("article").getByRole("heading", { level: 2 });
const mapFrame = (page: Page) => page.getByTestId("map");
/** 地図のボタン。"show" は閉じている（押すと開く）、"hide" は開いている（押すと閉じる）ときのボタン */
const mapButton = (page: Page, locale: Locale, state: "show" | "hide" = "show") =>
  page.getByRole("button", { name: TEXTS[locale].map, exact: true, expanded: state === "hide" });

function listPath(params: [string, string][] = [], locale: Locale = "ja"): string {
  const query = new URLSearchParams(params);
  query.set("locale", locale);
  return `/izakayas?${query.toString()}`;
}

/** 一覧を開き、画面が動き出して URL に種が書き込まれる（F13）のを待つ */
async function openList(page: Page, params: [string, string][] = [], locale: Locale = "ja"): Promise<void> {
  await open(page, listPath(params, locale));
  await waitForHydration(page);
  await waitForSeedWritten(page);
}

/** 地図を開く（ボタンを押し、地図が1つできてピンが立つまで待つ） */
async function openMap(page: Page, locale: Locale = "ja"): Promise<void> {
  await mapButton(page, locale).click();
  await expect.poll(async () => (await google(page)).maps).toBe(1);
}

async function expectMarkers(page: Page, ids: number[]): Promise<void> {
  await expect.poll(async () => sortedMarkers(await google(page))).toEqual(expectedMarkers(ids));
}

// ---- 初めて開くまで作らない ---------------------------------------------------------------------

test.describe("地図を開く前", () => {
  test("一覧を開いただけでは地図を作らず、maps・marker を読み込まない。ボタンは動き出した後に使える", async ({ page }) => {
    await openList(page);
    await expect(mapButton(page, "ja")).toBeEnabled();
    await expect(mapFrame(page)).toHaveCount(0);
    // 写真のための places の読み込みは別。写真が読み込まれるのを待ってから確かめる
    await expect.poll(async () => (await google(page)).libraries).toContain("places");
    const record = await google(page);
    expect(record.maps).toBe(0);
    expect(record.libraries).not.toContain("maps");
    expect(record.libraries).not.toContain("marker");
    expect(record.mapOptions).toEqual([]);
    expect(record.markers).toEqual([]);
  });

  test("画面が動き出すまで（JavaScript を止めた画面）、ボタンは disabled", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL: baseURL!, javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto(listPath());
      await expect(mapButton(page, "ja")).toBeDisabled();
      await expect(mapFrame(page)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

// ---- 開く・閉じる -------------------------------------------------------------------------------

test.describe("地図を開く", () => {
  test("開くと地図が1つでき（中心・ズーム・Map ID）、有効な座標の店だけにピンが立つ。文言が「隠す」に替わる", async ({ page }) => {
    await openList(page);
    await openMap(page);
    const record = await google(page);
    expect(record.libraries).toEqual(expect.arrayContaining(["maps", "marker"]));
    // 暗い配色は colorScheme で渡す。そのために core を読まない（S-03）
    expect(record.libraries).not.toContain("core");
    expect(record.mapOptions).toEqual([{ center: MAP_CENTER, zoom: MAP_ZOOM, mapId: MAP_ID, colorScheme: "DARK" }]);
    expect(record.loads).toBe(1);
    await expectMarkers(page, LISTED_IDS);
    // 座標の無い店・古い座標の店のピンは無い（合成データに、載せている店で有効な座標が無い店がある）
    expect(markerIds(LISTED_IDS).length).toBeLessThan(LISTED_IDS.length);
    await expect(mapFrame(page)).toBeVisible();
    await expect(mapFrame(page).getByText("E2E 地図")).toBeVisible();
    await expect(mapButton(page, "ja", "hide")).toBeVisible();
    await expect(mapButton(page, "ja", "show")).toHaveCount(0);
  });

  test("ピンの名前は自前の店名で、座標のある店の数だけ並ぶ", async ({ page }) => {
    await openList(page);
    await openMap(page);
    await expectMarkers(page, LISTED_IDS);
    const names = markerIds(LISTED_IDS).map(nameOf);
    for (const name of names) await expect(mapFrame(page).getByRole("button", { name, exact: true })).toHaveCount(1);
    await expect(mapFrame(page).getByTestId("e2e-marker")).toHaveCount(names.length);
  });

  test("ピンは gmpClickable: true で作る（押せて、キーボードで選べる。T061 のレビュー）", async ({ page }) => {
    await openList(page);
    await openMap(page);
    await expectMarkers(page, LISTED_IDS);
    const count = markerIds(LISTED_IDS).length;
    // 偽のピンは、渡された gmpClickable を属性 data-gmp-clickable に出す
    await expect(mapFrame(page).locator("[data-gmp-clickable]")).toHaveCount(count);
    await expect(mapFrame(page).locator('[data-gmp-clickable="true"]')).toHaveCount(count);
  });

  test("閉じると欄が隠れ、開き直しても地図は1つのまま（作り直さない）", async ({ page }) => {
    await openList(page);
    await openMap(page);
    await expectMarkers(page, LISTED_IDS);

    await mapButton(page, "ja", "hide").click();
    await expect(mapFrame(page)).toBeHidden();
    await expect(mapButton(page, "ja", "show")).toBeVisible();
    expect((await google(page)).maps).toBe(1);

    await mapButton(page, "ja", "show").click();
    await expect(mapFrame(page)).toBeVisible();
    await expect(mapButton(page, "ja", "hide")).toBeVisible();
    await expectMarkers(page, LISTED_IDS);
    const record = await google(page);
    expect(record.maps).toBe(1);
    expect(record.mapOptions).toHaveLength(1);
    expect(record.loads).toBe(1);
  });

  test("英語の画面では、文言が英語になる", async ({ page }) => {
    await openList(page, [], "en");
    await openMap(page, "en");
    await expect(mapButton(page, "en", "hide")).toBeVisible();
    await mapButton(page, "en", "hide").click();
    await expect(mapButton(page, "en", "show")).toBeVisible();
  });
});

// ---- 結果が変わったとき -------------------------------------------------------------------------

test.describe("結果が変わったとき", () => {
  test("タグを選ぶとピンが新しい結果に合い、地図は1つのまま。解除でもとに戻る", async ({ page }) => {
    await openList(page);
    await openMap(page);
    await expectMarkers(page, LISTED_IDS);
    // 同じ地図の要素を使い続けることの印（作り直されたら消える）
    await page.evaluate(() => {
      (document.querySelector('[data-testid="map"]') as unknown as { __mark?: number }).__mark = 1;
    });

    await page.getByTestId("tag-search").locator("summary").click();
    await page.getByTestId("tag-search").getByRole("link", { name: tagNameOf(TAG_A), exact: true }).click();
    await expect(cardHeadings(page)).toHaveText(idsWithTags(TAG_A).map(nameOf));
    await expectMarkers(page, idsWithTags(TAG_A));
    expect((await google(page)).maps).toBe(1);

    // タグを外す（F20 で「絞り込み解除」を置き換えた）
    await page.getByRole("link", { name: `${tagNameOf(TAG_A)}を外す`, exact: true }).click();
    await expect(cardHeadings(page)).toHaveText(FIRST_PAGE_IDS.map(nameOf));
    await expectMarkers(page, LISTED_IDS);
    const record = await google(page);
    expect(record.maps).toBe(1);
    expect(record.loads).toBe(1);
    expect(await page.evaluate(() => (document.querySelector('[data-testid="map"]') as unknown as { __mark?: number } | null)?.__mark)).toBe(1);
  });

  test("店名を変えるとピンが新しい結果に合い、地図は1つのまま", async ({ page }) => {
    await openList(page);
    await openMap(page);
    await expectMarkers(page, LISTED_IDS);

    const target = markerIds(LISTED_IDS)[0]!;
    const word = nameOf(target);
    await page.getByRole("textbox", { name: TEXTS.ja.searchByName }).fill(word);
    await page.getByRole("button", { name: TEXTS.ja.search, exact: true }).click();
    await expect(page).toHaveURL((url) => url.searchParams.has("q[name_cont]"));
    const matched = seededOrder(LISTED_IDS.filter((id) => nameOf(id).includes(word)));
    await expect(cardHeadings(page)).toHaveText(matched.map(nameOf));
    await expectMarkers(page, matched);
    expect((await google(page)).maps).toBe(1);
  });

  test("0 件になるとピンは無くなる。地図は残る", async ({ page }) => {
    await openList(page);
    await openMap(page);
    await expectMarkers(page, LISTED_IDS);
    await page.getByRole("textbox", { name: TEXTS.ja.searchByName }).fill("存在しない店名zzz");
    await page.getByRole("button", { name: TEXTS.ja.search, exact: true }).click();
    await expect(cards(page)).toHaveCount(0);
    await expectMarkers(page, []);
    await expect(mapFrame(page)).toBeVisible();
    expect((await google(page)).maps).toBe(1);
  });
});

// ---- ピンから詳細へ -----------------------------------------------------------------------------
// 改善2（差分台帳 C-047。2026-12-24 Nao）から、ピンを押すとすぐには移らず、地図の下の札の「詳細」で移る（札のほかの確かめは e2e/nearby-distance.spec.ts）

const DETAILS_TEXT: Record<Locale, string> = { ja: "詳細", en: "Details" };

for (const locale of ["ja", "en"] as const) {
  test.describe(`ピンを押す（${locale}）`, () => {
    test("札が出て移らない。札の「詳細」で、その店の詳細へ、言語を保ってサイト内の移動で移る", async ({ page }) => {
      await openList(page, [], locale);
      await openMap(page, locale);
      await expectMarkers(page, LISTED_IDS);
      const id = markerIds(LISTED_IDS)[1]!;
      // 文書の読み込み直しでなく、サイト内の移動であることの印
      await page.evaluate(() => {
        (window as unknown as { __stay?: number }).__stay = 1;
      });
      await mapFrame(page).getByRole("button", { name: nameOf(id), exact: true }).click();
      const card = page.getByTestId("map-card");
      await expect(card.getByRole("heading", { name: nameOf(id), exact: true })).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
      await card.getByRole("link", { name: `${DETAILS_TEXT[locale]} ${nameOf(id)}` }).click();
      await expect(page).toHaveURL((url) => url.pathname === `/izakayas/${id}` && url.searchParams.get("locale") === locale);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(nameOf(id));
      expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);
    });
  });
}

// ---- 失敗 ---------------------------------------------------------------------------------------

test.describe("読み込みに失敗したとき", () => {
  test("e2e.google=fail では地図の場所が出ず、帯に「地図を読み込めませんでした。」が出て、一覧はそのまま使える", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("e2e.google", "fail"));
    await openList(page);
    await mapButton(page, "ja").click();
    // 失敗の扱いが終わるのを待つ（読み込みの結果は、次のタスクの後に決まる）
    await page.waitForTimeout(500);
    // 帯に失敗の知らせ（danger。役割は alert。specs/007-error-notices の tasks.md T040）
    await expect(actionNotice(page).getByRole("alert").filter({ hasText: ACTION_NOTICE_TEXTS.ja.mapLoadFailure })).toBeVisible();
    await expect(mapFrame(page)).toHaveCount(0);
    await expect(page.getByTestId("e2e-map")).toHaveCount(0);
    expect((await google(page)).maps).toBe(0);
    // 一覧とボタンは使える
    await expect(cardHeadings(page)).toHaveText(FIRST_PAGE_IDS.map(nameOf));
    await expect(mapButton(page, "ja", "hide")).toBeEnabled();
    await page.getByTestId("tag-search").locator("summary").click();
    await page.getByTestId("tag-search").getByRole("link", { name: tagNameOf(TAG_A), exact: true }).click();
    await expect(cardHeadings(page)).toHaveText(idsWithTags(TAG_A).map(nameOf));
    await expect(mapFrame(page)).toHaveCount(0);
  });
});

// ---- 言語の切り替え -----------------------------------------------------------------------------

test.describe("Maps を読み込んだ後の JP / EN", () => {
  test("地図を開いた後に EN を押すと、ページが読み込み直され、地図の欄が閉じ、表示が英語になる", async ({ page }) => {
    await openList(page);
    await openMap(page);
    await expectMarkers(page, LISTED_IDS);
    await page.evaluate(() => {
      (window as unknown as { __stay?: number }).__stay = 1;
    });
    await page.getByRole("banner").getByRole("link", { name: "EN", exact: true }).click();
    await page.waitForURL((url) => url.searchParams.get("locale") === "en");
    await waitForHydration(page);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBeUndefined();
    await expect(mapFrame(page)).toHaveCount(0);
    await expect(mapButton(page, "en", "show")).toBeVisible();
    expect((await google(page)).maps).toBe(0);
  });

  test("写真だけを読み込んだ後でも、EN を押すとページが読み込み直される", async ({ page }) => {
    await openList(page);
    await expect.poll(async () => (await google(page)).libraries).toContain("places");
    await page.evaluate(() => {
      (window as unknown as { __stay?: number }).__stay = 1;
    });
    await page.getByRole("banner").getByRole("link", { name: "EN", exact: true }).click();
    await page.waitForURL((url) => url.searchParams.get("locale") === "en");
    await waitForHydration(page);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBeUndefined();
  });
});
