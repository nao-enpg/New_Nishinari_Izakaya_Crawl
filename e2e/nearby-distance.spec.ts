// 近い10件の番号と歩く距離・地図の現在地と札・おぢのおすすめの距離（改善1・2・8 の(1)。差分台帳 A-009・C-047。2026-12-24 Nao）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts。window.__e2eGoogle に記録する）だけを使う
// - 店名・座標は scripts/seed/synthetic.ts から読む（このファイルに店の値を書かない）。現在地は合成の座標（POSITION。e2e/nearby.spec.ts と同じ点）
// - 期待の距離の文字は、ここで別に計算する（分速 80m で切り上げ、少なくとも 1 分。1km 未満は 10m 単位、以上は 0.1km 単位）
// - 位置情報を断ったとき（grantPermissions を呼ばない）は、番号・距離・現在地の点を出さず、画面はそのまま使える（2026-12-24 Nao「落ちないようハンドリングすること」）
import type { BrowserContext, Page } from "@playwright/test";

import { distanceKm, selectNearest } from "../app/lib/nearby.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { actionNotice } from "./helpers/action-notice";
import { LISTED_IDS_BY_NUMBER, seededOrder, waitForSeedWritten } from "./helpers/list-seed";
import { waitForHydration } from "./helpers/login";
import { consultUntilRecommended, loginAsNewPerson } from "./helpers/oji";

const TEXTS: Record<Locale, { nearby: string; map: string; here: string; details: string; route: string; close: string; failed: string }> = {
  ja: {
    nearby: "近くの10件",
    map: "地図",
    here: "現在地",
    details: "詳細",
    route: "経路（徒歩）",
    close: "閉じる",
    failed: "現在地を取得できませんでした。位置情報の利用を許可してください",
  },
  en: {
    nearby: "10 nearby",
    map: "Map",
    here: "You are here",
    details: "Details",
    route: "Walking route",
    close: "Close",
    failed: "Could not get your current location. Please allow location access.",
  },
};

/** 合成の現在地（e2e/nearby.spec.ts と同じ架空の点） */
const POSITION = { lat: 34.64567, lng: 135.49876 };
/** contracts/google.md の「地図」で固定した値 */
const MAP_CENTER = { lat: 34.6492213, lng: 135.5033723 };
const MAP_ZOOM = 16;

const DATASET = SYNTHETIC_SEED_DATASET;
const LISTED_IDS: number[] = [...LISTED_IDS_BY_NUMBER];
const FIRST_PAGE_IDS = seededOrder(LISTED_IDS).slice(0, 10);
const nameOf = (id: number): string => DATASET.izakayas.find((i) => i.id === id)!.name;
const hasValidLocation = (id: number): boolean => {
  const location = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)?.location;
  return location !== null && location !== undefined && location.age !== "over30";
};
const locationOf = (id: number): { lat: number; lng: number } => {
  const location = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.location!;
  return { lat: location.lat, lng: location.lng };
};
/** 近い10件の店の番号（近い順） */
const NEAREST_IDS = selectNearest(
  LISTED_IDS.filter(hasValidLocation).map((id) => ({ id, location: locationOf(id) })),
  POSITION,
  10,
).map((shop) => shop.id);

/** 期待の距離の文字（実装とは別に計算する） */
function walkLabel(id: number, locale: Locale): string {
  const meters = distanceKm(POSITION, locationOf(id)) * 1000;
  const min = Math.max(1, Math.ceil(meters / 80));
  if (meters < 995) {
    const m = Math.max(10, Math.round(meters / 10) * 10);
    return locale === "ja" ? `約${m}m・徒歩${min}分` : `About ${m} m · ${min} min walk`;
  }
  const km = (Math.round(meters / 100) / 10).toFixed(1);
  return locale === "ja" ? `約${km}km・徒歩${min}分` : `About ${km} km · ${min} min walk`;
}

type E2eGoogle = {
  maps: number;
  markers: { title: string; lat: number; lng: number }[];
  staticMarkers: { title: string; lat: number; lng: number }[];
  markerRanks: { title: string; rank: number }[];
  views: ({ kind: "fit"; bounds: { north: number; south: number; east: number; west: number }; padding: number | null } | { kind: "center"; center: { lat: number; lng: number } } | { kind: "zoom"; zoom: number })[];
};

function google(page: Page): Promise<E2eGoogle> {
  return page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __e2eGoogle: E2eGoogle }).__e2eGoogle)) as E2eGoogle);
}

const cardHeadings = (page: Page) => page.getByRole("article").getByRole("heading", { level: 2 });
const ranks = (page: Page) => page.getByTestId("izakaya-rank");
const distances = (page: Page) => page.getByTestId("izakaya-distance");
const nearbyButton = (page: Page, locale: Locale) => page.getByRole("button", { name: TEXTS[locale].nearby, exact: true });
const mapButton = (page: Page, locale: Locale) => page.getByRole("button", { name: TEXTS[locale].map, exact: true });
const mapFrame = (page: Page) => page.getByTestId("map");
const mapCard = (page: Page) => page.getByTestId("map-card");

async function openList(page: Page, locale: Locale): Promise<void> {
  await open(page, "/izakayas", { locale });
  await waitForHydration(page);
  await waitForSeedWritten(page);
}

async function allowGeolocation(context: BrowserContext): Promise<void> {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: POSITION.lat, longitude: POSITION.lng });
}

async function pressNearby(page: Page, locale: Locale): Promise<void> {
  await nearbyButton(page, locale).click();
  await expect(cardHeadings(page)).toHaveText(NEAREST_IDS.map(nameOf));
}

async function openMap(page: Page, locale: Locale): Promise<void> {
  await mapButton(page, locale).click();
  await expect(mapFrame(page)).toBeVisible();
  await expect.poll(async () => (await google(page)).markers.length).toBeGreaterThan(0);
}

for (const locale of ["ja", "en"] as const) {
  test.describe(`近い10件の番号と距離（改善1・${locale}）`, () => {
    test("近い10件のカードに、近い順の番号と歩く距離が出る。ふつうの一覧と「戻る」の後には出ない", async ({ page, context }) => {
      await allowGeolocation(context);
      await openList(page, locale);
      await expect(cardHeadings(page)).toHaveText(FIRST_PAGE_IDS.map(nameOf));
      await expect(ranks(page)).toHaveCount(0);
      await expect(distances(page)).toHaveCount(0);

      await pressNearby(page, locale);
      await expect(ranks(page)).toHaveText(NEAREST_IDS.map((_, index) => String(index + 1)));
      await expect(distances(page)).toHaveText(NEAREST_IDS.map((id) => walkLabel(id, locale)));
      // 番号は読み上げない（見出しの名前に混ざらない）
      await expect(ranks(page).first()).toHaveAttribute("aria-hidden", "true");
      await expect(page.getByRole("heading", { level: 2, name: nameOf(NEAREST_IDS[0]!), exact: true })).toBeVisible();

      await page.goBack();
      await expect(cardHeadings(page)).toHaveText(FIRST_PAGE_IDS.map(nameOf));
      await expect(ranks(page)).toHaveCount(0);
      await expect(distances(page)).toHaveCount(0);
    });

    test("ピンを押すと地図の下に札が出て、移らない。札から詳細へ移り、経路は徒歩の行き方を新しいタブで開く", async ({ page, context }) => {
      await allowGeolocation(context);
      await openList(page, locale);
      await pressNearby(page, locale);
      await openMap(page, locale);
      const id = NEAREST_IDS[0]!;
      const urlBefore = page.url();
      await page.evaluate(() => {
        (window as unknown as { __stay?: number }).__stay = 1;
      });

      await mapFrame(page).getByRole("button", { name: nameOf(id), exact: true }).click();
      const card = mapCard(page);
      await expect(card).toBeVisible();
      expect(page.url()).toBe(urlBefore);
      const heading = card.getByRole("heading", { name: nameOf(id), exact: true });
      await expect(heading).toBeFocused();
      await expect(card.getByText(walkLabel(id, locale), { exact: true })).toBeVisible();
      // 札は地図の外（下）に置く（権利の表示・ロゴを隠さない）
      await expect(mapFrame(page).getByTestId("map-card")).toHaveCount(0);
      const mapBox = (await mapFrame(page).boundingBox())!;
      const cardBox = (await card.boundingBox())!;
      expect(cardBox.y).toBeGreaterThanOrEqual(mapBox.y + mapBox.height);

      const route = card.getByRole("link", { name: `${TEXTS[locale].route} ${nameOf(id)}` });
      await expect(route).toHaveAttribute("target", "_blank");
      await expect(route).toHaveAttribute("rel", "noopener noreferrer");
      const href = new URL((await route.getAttribute("href"))!);
      expect(href.origin + href.pathname).toBe("https://www.google.com/maps/dir/");
      expect(href.searchParams.get("travelmode")).toBe("walking");
      expect(href.searchParams.getAll("travelmode")).toHaveLength(1);
      expect(href.searchParams.get("destination")).toBe(nameOf(id));
      expect(href.searchParams.get("destination_place_id")).toBe(SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.placeId);
      // 出発地（現在地の座標）は URL に入れない
      expect(href.searchParams.has("origin")).toBe(false);

      // 閉じるボタンは、ほかのボタンと同じ 44px の大きさ（レビューの指摘 1）
      const closeBox = (await card.getByRole("button", { name: TEXTS[locale].close, exact: true }).boundingBox())!;
      expect(closeBox.width).toBeGreaterThanOrEqual(44);
      expect(closeBox.height).toBeGreaterThanOrEqual(44);

      // Esc で閉じる。閉じるボタンでも閉じる
      await page.keyboard.press("Escape");
      await expect(card).toHaveCount(0);
      await mapFrame(page).getByRole("button", { name: nameOf(id), exact: true }).click();
      await mapCard(page).getByRole("button", { name: TEXTS[locale].close, exact: true }).click();
      await expect(mapCard(page)).toHaveCount(0);

      await mapFrame(page).getByRole("button", { name: nameOf(id), exact: true }).click();
      await mapCard(page).getByRole("link", { name: `${TEXTS[locale].details} ${nameOf(id)}` }).click();
      await expect(page).toHaveURL((url) => url.pathname === `/izakayas/${id}` && url.searchParams.get("locale") === locale);
      expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);
    });
  });
}

test.describe("地図の現在地と番号（改善2）", () => {
  test("近い10件では現在地の点を出し、現在地とピンが全部入るよう寄せ、ピンはカードと同じ番号の丸。「戻る」で点と番号が消え、決まりの中心とズームに戻る", async ({ page, context }) => {
    await allowGeolocation(context);
    await openList(page, "ja");
    await openMap(page, "ja");
    // 近い10件の前は、現在地の点も番号も寄せも無い
    let record = await google(page);
    expect(record.staticMarkers).toEqual([]);
    expect(record.markerRanks).toEqual([]);
    expect(record.views).toEqual([]);

    await pressNearby(page, "ja");
    await expect.poll(async () => (await google(page)).staticMarkers).toEqual([{ title: TEXTS.ja.here, ...POSITION }]);
    await expect
      .poll(async () => [...(await google(page)).markerRanks].sort((a, b) => a.rank - b.rank))
      .toEqual(NEAREST_IDS.map((id, index) => ({ title: nameOf(id), rank: index + 1 })));
    // 番号の丸は、カードの番号と同じ
    await expect(ranks(page)).toHaveText(NEAREST_IDS.map((_, index) => String(index + 1)));
    record = await google(page);
    const fit = record.views.at(-1);
    const points = [POSITION, ...NEAREST_IDS.map(locationOf)];
    expect(fit).toEqual({
      kind: "fit",
      bounds: {
        north: Math.max(...points.map((p) => p.lat)),
        south: Math.min(...points.map((p) => p.lat)),
        east: Math.max(...points.map((p) => p.lng)),
        west: Math.min(...points.map((p) => p.lng)),
      },
      padding: 48,
    });
    // 地図は作り直さない（読み込みの件数は増えない）
    expect(record.maps).toBe(1);
    // 現在地の点は押せない（押せるピンの数に入らない）
    await expect(mapFrame(page).getByTestId("e2e-marker")).toHaveCount(NEAREST_IDS.length);

    await page.goBack();
    await expect(cardHeadings(page)).toHaveText(FIRST_PAGE_IDS.map(nameOf));
    await expect.poll(async () => (await google(page)).staticMarkers).toEqual([]);
    record = await google(page);
    expect(record.markerRanks).toEqual([]);
    expect(record.views.slice(-2)).toEqual([
      { kind: "center", center: MAP_CENTER },
      { kind: "zoom", zoom: MAP_ZOOM },
    ]);
    expect(record.maps).toBe(1);
  });

  test("地図を閉じたまま近い10件を出し、後から開いても寄せる", async ({ page, context }) => {
    await allowGeolocation(context);
    await openList(page, "ja");
    await pressNearby(page, "ja");
    await openMap(page, "ja");
    await expect.poll(async () => (await google(page)).views.at(-1)?.kind).toBe("fit");
    await expect.poll(async () => (await google(page)).staticMarkers).toEqual([{ title: TEXTS.ja.here, ...POSITION }]);
  });
});

test.describe("札を開いたまま絞り込んだとき（レビューの指摘 2）", () => {
  test("選んでいた店が結果から消えると札が消え、条件を戻しても札は勝手に開かない（フォーカスも動かない）", async ({ page }) => {
    await openList(page, "ja");
    await openMap(page, "ja");
    const id = FIRST_PAGE_IDS.find(hasValidLocation)!;
    await mapFrame(page).getByRole("button", { name: nameOf(id), exact: true }).click();
    await expect(mapCard(page)).toBeVisible();

    // どの店にも当たらない店名で絞る（ピンが全部消える）
    await page.getByRole("textbox", { name: "店名でさがす" }).fill("存在しない店名zzz");
    await page.getByRole("button", { name: "検索", exact: true }).click();
    await expect(cardHeadings(page)).toHaveCount(0);
    await expect(mapCard(page)).toHaveCount(0);

    // 条件を戻す（「戻る」）。ピンは戻るが、札は開かない
    await page.goBack();
    await expect(cardHeadings(page)).toHaveText(FIRST_PAGE_IDS.map(nameOf));
    await expect(mapFrame(page).getByRole("button", { name: nameOf(id), exact: true })).toHaveCount(1);
    await expect(mapCard(page)).toHaveCount(0);
    await expect(page.locator("[data-testid='map-card'] h3:focus")).toHaveCount(0);
  });
});

test.describe("位置情報を断ったとき（2026-12-24 Nao「落ちないようハンドリングすること」）", () => {
  test("番号・距離・現在地の点・寄せは出ず、一覧と地図と札はそのまま使える", async ({ page }) => {
    // grantPermissions を呼ばない（Chromium は拒否として失敗を返す）
    await openList(page, "ja");
    await nearbyButton(page, "ja").click();
    await expect(actionNotice(page).getByRole("alert").filter({ hasText: TEXTS.ja.failed })).toBeVisible();
    await expect(cardHeadings(page)).toHaveText(FIRST_PAGE_IDS.map(nameOf));
    await expect(ranks(page)).toHaveCount(0);
    await expect(distances(page)).toHaveCount(0);

    await openMap(page, "ja");
    const record = await google(page);
    expect(record.staticMarkers).toEqual([]);
    expect(record.markerRanks).toEqual([]);
    expect(record.views).toEqual([]);
    // 札は距離なしで出る
    const id = FIRST_PAGE_IDS.find(hasValidLocation)!;
    await mapFrame(page).getByRole("button", { name: nameOf(id), exact: true }).click();
    const card = mapCard(page);
    await expect(card.getByRole("heading", { name: nameOf(id), exact: true })).toBeVisible();
    // 距離の文字（「約○m・徒歩○分」）は出ない（「経路（徒歩）」のボタンは出る）
    await expect(card.getByText(/^約.+徒歩\d+分$/)).toHaveCount(0);
    await expect(card.getByRole("link", { name: `${TEXTS.ja.details} ${nameOf(id)}` })).toBeVisible();
  });
});

test.describe("おぢのおすすめの距離（改善8 の(1)）", () => {
  // おすすめは、渡された店のうち番号の小さい2店（店 1・2。どちらも有効な座標がある。e2e/helpers/oji.ts の OJI_STUB）
  const RECOMMENDED_IDS = [1, 2];

  test("近い10件で現在地を取った後に相談すると、おすすめの店名の下に歩く距離が出る", async ({ page, context }, testInfo) => {
    await allowGeolocation(context);
    await loginAsNewPerson(page, testInfo, "ja");
    await pressNearby(page, "ja");
    const sheet = await consultUntilRecommended(page, "ja");
    await expect(sheet.locator("[data-oji-distance]")).toHaveText(RECOMMENDED_IDS.map((id) => walkLabel(id, "ja")));
  });

  test("近い10件を押していないときは、距離を出さない", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await consultUntilRecommended(page, "ja");
    await expect(sheet.getByRole("article")).toHaveCount(RECOMMENDED_IDS.length);
    await expect(sheet.locator("[data-oji-distance]")).toHaveCount(0);
  });

  test("位置情報を断ったときも、相談はふつうに進み、距離を出さないだけ", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    await nearbyButton(page, "ja").click();
    await expect(actionNotice(page).getByRole("alert").filter({ hasText: TEXTS.ja.failed })).toBeVisible();
    const sheet = await consultUntilRecommended(page, "ja");
    await expect(sheet.getByRole("article")).toHaveCount(RECOMMENDED_IDS.length);
    await expect(sheet.locator("[data-oji-distance]")).toHaveCount(0);
  });
});
