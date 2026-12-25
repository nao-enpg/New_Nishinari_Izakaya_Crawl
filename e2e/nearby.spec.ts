// 現在地から近い10件（specs/004-izakaya の spec.md の US6、research.md R-04・S-01・S-02、contracts/screens.md の「一覧」「近い10件」、
// contracts/http.md の「一覧の画面の中の移動」、contracts/google.md の「位置情報」、quickstart.md の 3「近い10件」、tasks.md T054）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts。window.__e2eGoogle に記録する）だけを使う
// - 店名・タグ・座標は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET と SYNTHETIC_SEED_EXTRAS から読む（このファイルに店の値を書かない）
// - 現在地は合成の座標（POSITION）。Playwright の context.setGeolocation で渡す。この座標が、要求の URL・本文・履歴・保存・ログ・Cookie のどこにも無いことを確かめる
// - 期待の店は、app/lib/nearby.ts の selectNearest（単体テスト済みの純粋な関数）で作る
// - ボタンを押す前に、画面が動き出す（<html data-hydrated>）のを待つ。JavaScript を止めた context だけは待たない
// - F13（specs/013-izakaya-list-random の tasks.md T022）: ふつうの一覧の並びは、E2E のビルドの決まった種で混ぜた並び（e2e/helpers/list-seed.ts の seededOrder）。
//   近い10件は種によらない（同じ距離は番号の順）。一覧を開いた後は、URL に種が書き込まれるのを待ってから URL を読む
import type { BrowserContext, ConsoleMessage, Page, Request } from "@playwright/test";

import { selectNearest } from "../app/lib/nearby.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { countPageViews, expect, open, test, type Locale } from "./fixtures";
import { actionNotice } from "./helpers/action-notice";
import { LISTED_IDS_BY_NUMBER, seededOrder, waitForSeedWritten } from "./helpers/list-seed";
import { loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

const TEXTS: Record<
  Locale,
  { nearby: string; map: string; searchByName: string; search: string; unsupported: string; failed: string }
> = {
  ja: {
    nearby: "近くの10件",
    map: "地図",
    searchByName: "店名でさがす",
    search: "検索",
    unsupported: "このブラウザは位置情報に対応していません",
    failed: "現在地を取得できませんでした。位置情報の利用を許可してください",
  },
  en: {
    nearby: "10 nearby",
    map: "Map",
    searchByName: "Search by name",
    search: "Search",
    unsupported: "Geolocation is not supported by this browser.",
    failed: "Could not get your current location. Please allow location access.",
  },
};

/** 合成の現在地（実在の場所ではない。西成区のあたりの架空の点。ほかの値に紛れない桁数にする） */
const POSITION = { lat: 34.64567, lng: 135.49876 };
/** 要求・保存・ログのどこにも入ってはいけない文字（座標の値。URL エンコードしても同じ） */
const FORBIDDEN_STRINGS = ["34.64567", "135.49876"];

// ---- 合成データから決める期待の値 ------------------------------------------------------------

const DATASET = SYNTHETIC_SEED_DATASET;
/** 載せている店（番号の順）。ふつうの一覧の並びは seededOrder で作る（F13） */
const LISTED_IDS: number[] = [...LISTED_IDS_BY_NUMBER];

const nameOf = (id: number): string => DATASET.izakayas.find((i) => i.id === id)!.name;
const tagNameOf = (tagId: number): string => DATASET.tags.find((t) => t.id === tagId)!.name;
const tagIdsOf = (id: number): number[] => DATASET.izakayaTags.filter((t) => t.izakayaId === id).map((t) => t.tagId);
/** タグで絞った一覧の並び（絞った店の組を、決まった種で混ぜた並び。F13） */
const idsWithTags = (...tagIds: number[]): number[] => seededOrder(LISTED_IDS.filter((id) => tagIds.every((t) => tagIdsOf(id).includes(t))));
/** 一覧を開いたときに出る、並びの先頭10件（F8 の段階表示。specs/008-izakaya-list-more の FR-001。F13: 決まった種の並び）。近い10件は、これによらず全店から選ぶ */
const FIRST_PAGE_IDS = seededOrder(LISTED_IDS).slice(0, 10);

/** 有効な座標のある店（取得から 30 日を過ぎた店と、座標の無い店は除く。FR-019） */
const hasValidLocation = (id: number): boolean => {
  const location = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)?.location;
  return location !== null && location !== undefined && location.age !== "over30";
};
const locationOf = (id: number): { lat: number; lng: number } => {
  const location = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.location!;
  return { lat: location.lat, lng: location.lng };
};
const markerIds = (ids: number[]): number[] => ids.filter(hasValidLocation);

/** 表示中の結果（表示順の店の番号）から、近い順に 10 件の店の番号を選ぶ */
const nearestIds = (ids: number[]): number[] =>
  selectNearest(
    markerIds(ids).map((id) => ({ id, location: locationOf(id) })),
    POSITION,
    10,
  ).map((shop) => shop.id);

/** 偽の Google が記録するピンの形（名前順にそろえる） */
const expectedMarkers = (ids: number[]) =>
  markerIds(ids)
    .map((id) => ({ title: nameOf(id), ...locationOf(id) }))
    .sort((a, b) => a.title.localeCompare(b.title));

// タグの確かめに使う 1 つ（合成データでは、タグ 1 は載せている店のうち 5 店。有効な座標のある店は 4 店だけ）
const TAG_A = 1;
const TAG_A_VALID_COUNT = 4;

// ---- 画面と記録の部品 --------------------------------------------------------------------------

type E2eGoogle = { maps: number; markers: { title: string; lat: number; lng: number }[] };

/** 偽の Google の記録のコピー */
function google(page: Page): Promise<E2eGoogle> {
  return page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __e2eGoogle: E2eGoogle }).__e2eGoogle)) as E2eGoogle);
}
const sortedMarkers = (record: E2eGoogle) => [...record.markers].sort((a, b) => a.title.localeCompare(b.title));

const cards = (page: Page) => page.getByRole("article");
const cardHeadings = (page: Page) => page.getByRole("article").getByRole("heading", { level: 2 });
const nearbyButton = (page: Page, locale: Locale = "ja") => page.getByRole("button", { name: TEXTS[locale].nearby, exact: true });
const mapButton = (page: Page, locale: Locale = "ja", state: "show" | "hide" = "show") =>
  page.getByRole("button", { name: TEXTS[locale].map, exact: true, expanded: state === "hide" });
const mapFrame = (page: Page) => page.getByTestId("map");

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

/** 位置情報の権限を与え、合成の現在地にする */
async function allowGeolocation(context: BrowserContext): Promise<void> {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: POSITION.lat, longitude: POSITION.lng });
}

/** getCurrentPosition を遅らせ、渡された options を window.__geoOptions に記録する（取っている間の aria-busy を確かめるため） */
async function delayGeolocation(page: Page, delayMs: number): Promise<void> {
  await page.addInitScript((delay) => {
    const geolocation = navigator.geolocation;
    const original = geolocation.getCurrentPosition.bind(geolocation);
    const calls: unknown[] = [];
    (window as unknown as { __geoOptions: unknown[] }).__geoOptions = calls;
    geolocation.getCurrentPosition = (success, failure, options) => {
      calls.push(options ?? null);
      setTimeout(() => original(success, failure, options), delay);
    };
  }, delayMs);
}

/** すべての要求（URL と本文）と、console の出力を記録する */
function record(page: Page) {
  const requests: { method: string; url: string; body: string }[] = [];
  const consoleTexts: string[] = [];
  const onRequest = (request: Request) => {
    requests.push({ method: request.method(), url: request.url(), body: request.postData() ?? "" });
  };
  const onConsole = (message: ConsoleMessage) => {
    consoleTexts.push(message.text());
  };
  page.on("request", onRequest);
  page.on("console", onConsole);
  return {
    requests,
    consoleTexts,
    /** 記録を空にする（これ以降の分だけを見る） */
    reset() {
      requests.length = 0;
    },
    /** .data の要求（画面のデータの要求）だけ */
    dataRequests: () => requests.filter((r) => new URL(r.url).pathname.endsWith(".data")),
    /** 一覧の loader を含む .data の要求（`_routes` が無い〈全部〉か、一覧の経路を含む） */
    listLoaderRequests: () =>
      requests.filter((r) => {
        const url = new URL(r.url);
        if (!url.pathname.endsWith(".data")) return false;
        const routes = url.searchParams.get("_routes");
        return routes === null || routes.split(",").some((route) => route.includes("izakayas"));
      }),
  };
}

/** 現在地の値が、要求の URL・本文にも、console の出力にも無い */
function expectNoCoordinates(recorded: ReturnType<typeof record>): void {
  for (const request of recorded.requests) {
    for (const value of FORBIDDEN_STRINGS) {
      expect(request.url, `要求の URL に座標がある: ${request.method}`).not.toContain(value);
      expect(request.body, `要求の本文に座標がある: ${request.method}`).not.toContain(value);
    }
  }
  for (const text of recorded.consoleTexts) for (const value of FORBIDDEN_STRINGS) expect(text).not.toContain(value);
}

/** history.state・localStorage・sessionStorage・Cookie に、現在地の値が無い（history.state は「近い10件」の印だけ） */
async function expectNoStoredCoordinates(page: Page, context: BrowserContext, expectNearbyMark: boolean): Promise<void> {
  const stored = await page.evaluate(() => ({
    history: JSON.stringify(window.history.state),
    local: JSON.stringify({ ...window.localStorage }),
    session: JSON.stringify({ ...window.sessionStorage }),
    historyState: window.history.state as { usr?: unknown } | null,
  }));
  for (const value of FORBIDDEN_STRINGS) {
    expect(stored.history).not.toContain(value);
    expect(stored.local).not.toContain(value);
    expect(stored.session).not.toContain(value);
  }
  // 履歴の状態に入るのは、「近い10件」の印だけ（React Router の usr に入る）
  expect(stored.historyState?.usr ?? null).toEqual(expectNearbyMark ? { nearby: true } : null);
  const cookies = JSON.stringify(await context.cookies());
  for (const value of FORBIDDEN_STRINGS) expect(cookies).not.toContain(value);
}

/** 偽の Google が立てたピンが、今の期待に合う */
async function expectMarkers(page: Page, ids: number[]): Promise<void> {
  await expect.poll(async () => sortedMarkers(await google(page))).toEqual(expectedMarkers(ids));
}

async function expectCards(page: Page, ids: number[]): Promise<void> {
  await expect(cardHeadings(page)).toHaveText(ids.map(nameOf));
}

/** 近い10件を押し、結果を待つ */
async function pressNearby(page: Page, expectedIds: number[], locale: Locale = "ja"): Promise<void> {
  await nearbyButton(page, locale).click();
  await expectCards(page, expectedIds);
}

// ---- 前提 ---------------------------------------------------------------------------------------

test.describe("合成データの前提", () => {
  test("有効な座標の店は 11 以上、タグ 1 の有効な座標の店は 2〜9 店", () => {
    expect(markerIds(LISTED_IDS).length).toBeGreaterThanOrEqual(11);
    expect(markerIds(idsWithTags(TAG_A))).toHaveLength(TAG_A_VALID_COUNT);
    expect(TAG_A_VALID_COUNT).toBeGreaterThanOrEqual(2);
    expect(TAG_A_VALID_COUNT).toBeLessThanOrEqual(9);
  });
});

// ---- 操作の列とボタン ---------------------------------------------------------------------------

test.describe("ボタン", () => {
  test("地図のボタンと同じ行にあり、画面が動き出した後に使える", async ({ page }) => {
    await openList(page);
    await expect(nearbyButton(page)).toBeEnabled();
    // 同じ行（同じ親）に並ぶ（F20 から、行の先頭は「タグ」の開閉の欄）
    expect(await nearbyButton(page).evaluate((el) => el.parentElement?.contains(document.querySelector('[data-testid="map-button"]')) ?? false)).toBe(true);
    await expect(nearbyButton(page)).not.toHaveAttribute("aria-busy", "true");
  });

  test("画面が動き出すまで（JavaScript を止めた画面）、ボタンは disabled", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL: baseURL!, javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto(listPath());
      await expect(nearbyButton(page)).toBeDisabled();
    } finally {
      await context.close();
    }
  });
});

// ---- 近い10件を出す -----------------------------------------------------------------------------

test.describe("近い10件を出す", () => {
  test("条件なしで押すと、ちょうど 10 件が近い順に出る。取っている間は aria-busy で、options は決まりのとおり", async ({ page, context }) => {
    await allowGeolocation(context);
    await delayGeolocation(page, 600);
    await openList(page);
    await expectCards(page, FIRST_PAGE_IDS);

    await nearbyButton(page).click();
    await expect(nearbyButton(page)).toHaveAttribute("aria-busy", "true");
    // 取っている間の 2 回目の押しは、取り直さない
    await nearbyButton(page).dispatchEvent("click");
    await expectCards(page, nearestIds(LISTED_IDS));
    await expect(nearbyButton(page)).not.toHaveAttribute("aria-busy", "true");

    const expected = nearestIds(LISTED_IDS);
    expect(expected).toHaveLength(10);
    expect(markerIds(LISTED_IDS).length).toBeGreaterThan(10);
    await expect(cards(page)).toHaveCount(10);
    expect(await page.evaluate(() => (window as unknown as { __geoOptions: unknown[] }).__geoOptions)).toEqual([
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    ]);
    // 近い10件でも、ほかの条件の欄は残る。件数の所は「現在地から近い10件」、「近くの10件」は選んだ見た目（F20 の FR-008）
    await expect(page.getByTestId("tag-search")).toBeVisible();
    await expect(page.getByTestId("name-search")).toBeVisible();
    await expect(page.getByTestId("izakaya-count")).toHaveText("現在地から近い10件");
    await expect(nearbyButton(page)).toHaveClass(/border-primary/);
  });

  test("タグで絞った状態から押すと、その結果の中から近い順に出る。2〜9 店にだけ付いたタグでは、その数だけ", async ({ page, context }) => {
    await allowGeolocation(context);
    await openList(page, [["q[tags_id_all][]", String(TAG_A)]]);
    await expectCards(page, idsWithTags(TAG_A));
    await pressNearby(page, nearestIds(idsWithTags(TAG_A)));
    await expect(cards(page)).toHaveCount(TAG_A_VALID_COUNT);
    // 選んだタグの印は残る
    await page.getByTestId("tag-search").locator("summary").click();
    await expect(page.getByTestId("tag-search").getByRole("link", { name: tagNameOf(TAG_A), exact: true })).toHaveAttribute("aria-current", "true");
    // 選んだタグは件数の行にも出る（F20 で「絞り込み解除」を置き換えた）
    await expect(page.getByRole("link", { name: `${tagNameOf(TAG_A)}を外す`, exact: true })).toBeVisible();
  });

  test("タグを選んだ状態に、画面の中の移動で来ても、同じ（条件の結果から選ぶ）", async ({ page, context }) => {
    await allowGeolocation(context);
    await openList(page);
    await page.getByTestId("tag-search").locator("summary").click();
    await page.getByTestId("tag-search").getByRole("link", { name: tagNameOf(TAG_A), exact: true }).click();
    await expectCards(page, idsWithTags(TAG_A));
    await pressNearby(page, nearestIds(idsWithTags(TAG_A)));
    await expect(cards(page)).toHaveCount(TAG_A_VALID_COUNT);
  });

  test("英語の画面でも出る", async ({ page, context }) => {
    await allowGeolocation(context);
    await openList(page, [], "en");
    await pressNearby(page, nearestIds(LISTED_IDS), "en");
  });
});

// ---- 座標を外に出さない -------------------------------------------------------------------------

test.describe("座標を外に出さない", () => {
  test("押したときの要求は 0 件（.data も出ない）。URL・本文・履歴・保存・Cookie・console に座標が無い。page_view は増えない", async ({ page, context }) => {
    await allowGeolocation(context);
    const recorded = record(page);
    await openList(page);
    await expectCards(page, FIRST_PAGE_IDS);
    const urlBefore = page.url();
    const pageViewsBefore = await countPageViews(page);
    // 押す前の要求（写真のための読み込みなど）が落ち着くのを待ってから、記録を空にする
    await page.waitForLoadState("networkidle");
    recorded.reset();

    await pressNearby(page, nearestIds(LISTED_IDS));
    await page.waitForLoadState("networkidle");

    // 近い10件を押したときの要求は 1 つも無い（サイト内の移動も、loader の呼び直しも無い）
    expect(recorded.dataRequests()).toEqual([]);
    expect(recorded.requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([]);
    // URL は変わらない
    expect(page.url()).toBe(urlBefore);
    expect(await countPageViews(page)).toBe(pageViewsBefore);
    expectNoCoordinates(recorded);
    await expectNoStoredCoordinates(page, context, true);
  });

  test("条件の変更・読み直しを含めて、すべての要求の URL と本文に座標が無い", async ({ page, context }) => {
    await allowGeolocation(context);
    const recorded = record(page);
    await openList(page);
    await pressNearby(page, nearestIds(LISTED_IDS));
    await page.getByTestId("tag-search").locator("summary").click();
    await page.getByTestId("tag-search").getByRole("link", { name: tagNameOf(TAG_A), exact: true }).click();
    await expectCards(page, idsWithTags(TAG_A));
    await page.reload();
    await waitForHydration(page);
    await expectCards(page, idsWithTags(TAG_A));
    expect(recorded.requests.length).toBeGreaterThan(0);
    expectNoCoordinates(recorded);
    await expectNoStoredCoordinates(page, context, false);
  });
});

// ---- 条件の変更・戻る・読み直し ------------------------------------------------------------------

test.describe("条件の変更・戻る・読み直し", () => {
  test("タグを変えると、ふつうの一覧（種の並び）に戻る。近い10件をもう一度出すには、押し直す", async ({ page, context }) => {
    await allowGeolocation(context);
    await openList(page);
    await pressNearby(page, nearestIds(LISTED_IDS));

    await page.getByTestId("tag-search").locator("summary").click();
    await page.getByTestId("tag-search").getByRole("link", { name: tagNameOf(TAG_A), exact: true }).click();
    await expect(page).toHaveURL((url) => url.searchParams.getAll("q[tags_id_all][]").length === 1);
    // 新しい条件の、ふつうの一覧（有効な座標の無い店も含めて、種の並び）
    await expectCards(page, idsWithTags(TAG_A));
    expect(idsWithTags(TAG_A).length).toBeGreaterThan(TAG_A_VALID_COUNT);
    await expectNoStoredCoordinates(page, context, false);

    await pressNearby(page, nearestIds(idsWithTags(TAG_A)));
    await expect(cards(page)).toHaveCount(TAG_A_VALID_COUNT);
  });

  test("出している間にもう一度押すと解除され、押す前の一覧に戻る（loader を呼ばず、取り直さない）。また押すと出る（2026-12-25 Nao）", async ({ page, context }) => {
    await allowGeolocation(context);
    const recorded = record(page);
    await openList(page);
    await expectCards(page, FIRST_PAGE_IDS);
    await expect(nearbyButton(page)).toHaveAttribute("aria-pressed", "false");
    await page.evaluate(() => {
      const geolocation = navigator.geolocation;
      const original = geolocation.getCurrentPosition.bind(geolocation);
      (window as unknown as { __geoCalls: number }).__geoCalls = 0;
      geolocation.getCurrentPosition = (...args: Parameters<Geolocation["getCurrentPosition"]>) => {
        (window as unknown as { __geoCalls: number }).__geoCalls += 1;
        original(...args);
      };
    });
    await pressNearby(page, nearestIds(LISTED_IDS));
    await expect(nearbyButton(page)).toHaveAttribute("aria-pressed", "true");
    await page.waitForLoadState("networkidle");
    recorded.reset();

    // 解除: ふつうの一覧（種の並びの先頭10件）、選んだ見た目と件数の文も戻る
    await nearbyButton(page).click();
    await expectCards(page, FIRST_PAGE_IDS);
    await expect(nearbyButton(page)).toHaveAttribute("aria-pressed", "false");
    await expect(nearbyButton(page)).not.toHaveClass(/border-primary/);
    await expect(page.getByTestId("izakaya-count")).not.toHaveText("現在地から近い10件");
    await page.waitForLoadState("networkidle");
    expect(recorded.listLoaderRequests()).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __geoCalls: number }).__geoCalls)).toBe(1);
    await expectNoStoredCoordinates(page, context, false);
    expectNoCoordinates(recorded);

    // また押すと、現在地を取り直して近い10件が出る
    await pressNearby(page, nearestIds(LISTED_IDS));
    await expect(nearbyButton(page)).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => (window as unknown as { __geoCalls: number }).__geoCalls)).toBe(2);
  });

  for (const via of ["detail", "reload"] as const) {
    test(`${via === "detail" ? "近い10件から詳細へ移って「戻る」" : "近い10件で読み直し"}の後でも、押して出してからもう一度押すと1回で解除される（履歴を足さずに置き換える）`, async ({ page, context }) => {
      await allowGeolocation(context);
      await openList(page);
      await pressNearby(page, nearestIds(LISTED_IDS));
      const lengthAfterFirst = await page.evaluate(() => window.history.length);
      if (via === "detail") {
        const first = nearestIds(LISTED_IDS)[0]!;
        await page.locator(`#izakaya-${first} h2 a`).click();
        await expect(page).toHaveURL((url) => url.pathname === `/izakayas/${first}`);
        await page.goBack();
      } else {
        await page.reload();
      }
      await waitForHydration(page);
      // 履歴に印は残っても、現在地はメモリから消えているので、ふつうの一覧
      await expectCards(page, FIRST_PAGE_IDS);
      await expect(nearbyButton(page)).toHaveAttribute("aria-pressed", "false");

      await pressNearby(page, nearestIds(LISTED_IDS));
      await expect(nearbyButton(page)).toHaveAttribute("aria-pressed", "true");
      // 印のある今の履歴を置き換えた（詳細の項目は「戻る」で残っているので、数はそれ以上増えない）
      expect(await page.evaluate(() => window.history.length)).toBe(via === "detail" ? lengthAfterFirst + 1 : lengthAfterFirst);

      await nearbyButton(page).click();
      await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
      await expectCards(page, FIRST_PAGE_IDS);
      await expect(nearbyButton(page)).toHaveAttribute("aria-pressed", "false");
      await expectNoStoredCoordinates(page, context, false);
    });
  }

  test("解除が画面に出る前に2回押しても、1つだけ戻る（一覧の前の画面へは移らない）", async ({ page, context }) => {
    await allowGeolocation(context);
    // 一覧の前に、サイトの別の画面を履歴に置く
    await open(page, "/?locale=ja");
    await openList(page);
    await pressNearby(page, nearestIds(LISTED_IDS));

    await page.evaluate(() => {
      const button = document.querySelector<HTMLButtonElement>('[data-testid="nearby-button"]')!;
      button.click();
      button.click();
    });
    await expectCards(page, FIRST_PAGE_IDS);
    await page.waitForTimeout(500);
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
    await expectCards(page, FIRST_PAGE_IDS);
  });

  test("「次の10件を表示」で20件にしてから出して解除すると、20件とスクロールの位置に戻る", async ({ page, context }) => {
    await allowGeolocation(context);
    const first20 = seededOrder(LISTED_IDS).slice(0, 20);
    await openList(page);
    await page.getByTestId("izakaya-list-more").click();
    await expectCards(page, first20);
    await expect(page).toHaveURL((url) => url.searchParams.get("shown") === "20");

    // ボタンが見えたまま、少し下へスクロールした位置で押す
    await page.evaluate(() => {
      const button = document.querySelector<HTMLButtonElement>('[data-testid="nearby-button"]')!;
      window.scrollTo({ top: Math.max(0, button.getBoundingClientRect().top + window.scrollY - 120), behavior: "instant" });
    });
    const before = await page.evaluate(() => window.scrollY);
    await pressNearby(page, nearestIds(LISTED_IDS));

    await nearbyButton(page).click();
    await expectCards(page, first20);
    await expect(page).toHaveURL((url) => url.searchParams.get("shown") === "20");
    await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThanOrEqual(2);
  });

  test("1つ前の履歴が無いとき（最初の履歴に印がある）も、出して解除できる（印を外した同じ URL で置き換える）", async ({ page, context }) => {
    await allowGeolocation(context);
    await openList(page);
    // 最初の履歴（idx 0）に印だけを入れて読み直す（座標はメモリに無いので、ふつうの一覧）
    await page.evaluate(() => {
      const state = window.history.state as Record<string, unknown> | null;
      window.history.replaceState({ ...state, usr: { nearby: true } }, "");
    });
    await page.reload();
    await waitForHydration(page);
    await expectCards(page, FIRST_PAGE_IDS);
    expect(await page.evaluate(() => (window.history.state as { idx?: number } | null)?.idx)).toBe(0);

    await pressNearby(page, nearestIds(LISTED_IDS));
    expect(await page.evaluate(() => (window.history.state as { idx?: number } | null)?.idx)).toBe(0);

    await nearbyButton(page).click();
    await expectCards(page, FIRST_PAGE_IDS);
    await expect(nearbyButton(page)).toHaveAttribute("aria-pressed", "false");
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
    await expectNoStoredCoordinates(page, context, false);
    // また押すと出る
    await pressNearby(page, nearestIds(LISTED_IDS));
  });

  test("店名を検索すると、ふつうの一覧に戻る", async ({ page, context }) => {
    await allowGeolocation(context);
    await openList(page);
    await pressNearby(page, nearestIds(LISTED_IDS));

    const word = nameOf(markerIds(LISTED_IDS)[0]!);
    await page.getByRole("textbox", { name: TEXTS.ja.searchByName }).fill(word);
    await page.getByRole("button", { name: TEXTS.ja.search, exact: true }).click();
    await expect(page).toHaveURL((url) => url.searchParams.has("q[name_cont]"));
    await expectCards(page, seededOrder(LISTED_IDS.filter((id) => nameOf(id).includes(word))));
  });

  test("「戻る」で近い10件の前の一覧に戻り、一覧の loader を呼ばない。「進む」で近い10件が出る（これも loader を呼ばない）", async ({ page, context }) => {
    await allowGeolocation(context);
    const recorded = record(page);
    await openList(page, [["q[tags_id_all][]", String(TAG_A)]]);
    await expectCards(page, idsWithTags(TAG_A));
    await pressNearby(page, nearestIds(idsWithTags(TAG_A)));
    await page.waitForLoadState("networkidle");
    recorded.reset();

    await page.goBack();
    // 近い10件を出す前の一覧（有効な座標の無い店も含む）
    await expectCards(page, idsWithTags(TAG_A));
    await page.waitForLoadState("networkidle");
    expect(recorded.listLoaderRequests()).toEqual([]);
    await expectNoStoredCoordinates(page, context, false);

    await page.goForward();
    await expectCards(page, nearestIds(idsWithTags(TAG_A)));
    await page.waitForLoadState("networkidle");
    expect(recorded.listLoaderRequests()).toEqual([]);
    expectNoCoordinates(recorded);
  });

  test("読み直すと、ふつうの一覧（履歴に印は残っても、現在地はメモリにしか無い）", async ({ page, context }) => {
    await allowGeolocation(context);
    await openList(page);
    await pressNearby(page, nearestIds(LISTED_IDS));
    await page.reload();
    await waitForHydration(page);
    await expectCards(page, FIRST_PAGE_IDS);
    await expectNoStoredCoordinates(page, context, true);
  });
});

// ---- ハート（ログイン中）と「戻る」 ----------------------------------------------------------------

test.describe("ハートの状態は、近い10件を出して「戻る」でも、最後の応答のまま", () => {
  /** 近い10件に入らない載せている店（座標が無い・古い店か、遠い店）。最初の10件の中から選ぶ（ハートを押すため。F8） */
  const OUTSIDE_ID = FIRST_PAGE_IDS.find((id) => !nearestIds(LISTED_IDS).includes(id))!;
  const heartOf = (page: Page, id: number) =>
    page.getByRole("article", { name: nameOf(id), exact: true }).getByRole("button", { name: "お気に入り", exact: true });

  /** 新しい人（お気に入りが無い）でログインして、一覧を開く */
  async function openListAsNewUser(page: Page, testInfo: Parameters<typeof uniqueGoogleSub>[0]): Promise<void> {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のハート利用者" });
    await open(page, "/", { locale: "ja" });
    await loginViaNav(page, "ja");
    await openList(page);
  }

  test("近い10件の外の店を登録して近い10件を出し、「戻る」と、その店のハートは入っている（aria-pressed が true）", async ({ page, context }, testInfo) => {
    await allowGeolocation(context);
    expect(nearestIds(LISTED_IDS)).not.toContain(OUTSIDE_ID);
    await openListAsNewUser(page, testInfo);
    await expect(heartOf(page, OUTSIDE_ID)).toHaveAttribute("aria-pressed", "false");

    await heartOf(page, OUTSIDE_ID).click();
    await expect(heartOf(page, OUTSIDE_ID)).toHaveAttribute("aria-pressed", "true");

    await pressNearby(page, nearestIds(LISTED_IDS));
    await expect(page.getByRole("article", { name: nameOf(OUTSIDE_ID), exact: true })).toHaveCount(0);
    await page.goBack();
    await expectCards(page, FIRST_PAGE_IDS);
    await expect(heartOf(page, OUTSIDE_ID)).toHaveAttribute("aria-pressed", "true");
  });

  test("入っていた店を外して近い10件を出し、「戻る」と、その店のハートは入っていない（false）。続けて押すと登録できる", async ({ page, context }, testInfo) => {
    await allowGeolocation(context);
    await openListAsNewUser(page, testInfo);
    await heartOf(page, OUTSIDE_ID).click();
    await expect(heartOf(page, OUTSIDE_ID)).toHaveAttribute("aria-pressed", "true");
    // 読み直して、一覧の loader の値を「入っている」にする
    await page.reload();
    await waitForHydration(page);
    await expect(heartOf(page, OUTSIDE_ID)).toHaveAttribute("aria-pressed", "true");

    await heartOf(page, OUTSIDE_ID).click();
    await expect(heartOf(page, OUTSIDE_ID)).toHaveAttribute("aria-pressed", "false");

    await pressNearby(page, nearestIds(LISTED_IDS));
    await page.goBack();
    await expectCards(page, FIRST_PAGE_IDS);
    await expect(heartOf(page, OUTSIDE_ID)).toHaveAttribute("aria-pressed", "false");

    // 古い番号で解除を送らない（登録の送信になり、入る）
    await heartOf(page, OUTSIDE_ID).click();
    await expect(heartOf(page, OUTSIDE_ID)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("alert").filter({ hasText: "お気に入りが見つかりませんでした" })).toHaveCount(0);
  });
});

// ---- 地図 ---------------------------------------------------------------------------------------

test.describe("地図を開いているとき", () => {
  test("ピンが近い10件に合い、地図は1つのまま。「戻る」でもとの結果に合う", async ({ page, context }) => {
    await allowGeolocation(context);
    await openList(page);
    await mapButton(page).click();
    await expect.poll(async () => (await google(page)).maps).toBe(1);
    await expectMarkers(page, LISTED_IDS);

    await pressNearby(page, nearestIds(LISTED_IDS));
    await expectMarkers(page, nearestIds(LISTED_IDS));
    expect((await google(page)).markers).toHaveLength(10);
    await expect(mapFrame(page)).toBeVisible();
    expect((await google(page)).maps).toBe(1);

    await page.goBack();
    await expectCards(page, FIRST_PAGE_IDS);
    await expectMarkers(page, LISTED_IDS);
    expect((await google(page)).maps).toBe(1);
  });

  test("近い10件を出した後に地図を開いても、ピンは10件", async ({ page, context }) => {
    await allowGeolocation(context);
    await openList(page);
    await pressNearby(page, nearestIds(LISTED_IDS));
    await mapButton(page).click();
    await expect.poll(async () => (await google(page)).maps).toBe(1);
    await expectMarkers(page, nearestIds(LISTED_IDS));
  });
});

// ---- 失敗 ---------------------------------------------------------------------------------------

for (const locale of ["ja", "en"] as const) {
  test.describe(`失敗の知らせ（${locale}）`, () => {
    test("位置情報の権限が無い（拒否される）と、geolocation_failed の警告が出て、ページは移らず、一覧もそのまま", async ({ page }) => {
      // grantPermissions を呼ばない（Chromium は拒否として失敗を返す）
      await openList(page, [], locale);
      await expectCards(page, FIRST_PAGE_IDS);
      const urlBefore = page.url();
      const historyBefore = await page.evaluate(() => window.history.length);
      await page.evaluate(() => {
        (window as unknown as { __stay?: number }).__stay = 1;
      });

      await nearbyButton(page, locale).click();
      await expect(actionNotice(page).getByRole("alert").filter({ hasText: TEXTS[locale].failed })).toBeVisible();
      expect(page.url()).toBe(urlBefore);
      expect(await page.evaluate(() => window.history.length)).toBe(historyBefore);
      expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);
      await expectCards(page, FIRST_PAGE_IDS);
      await expect(nearbyButton(page, locale)).not.toHaveAttribute("aria-busy", "true");
      await expect(nearbyButton(page, locale)).toBeEnabled();
    });

    test("navigator.geolocation が無いと、geolocation_unsupported の警告が出て、ページは移らない", async ({ page, context }) => {
      await allowGeolocation(context);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "geolocation", { value: undefined, configurable: true });
      });
      await openList(page, [], locale);
      const urlBefore = page.url();
      const historyBefore = await page.evaluate(() => window.history.length);

      await nearbyButton(page, locale).click();
      await expect(actionNotice(page).getByRole("alert").filter({ hasText: TEXTS[locale].unsupported })).toBeVisible();
      expect(page.url()).toBe(urlBefore);
      expect(await page.evaluate(() => window.history.length)).toBe(historyBefore);
      await expectCards(page, FIRST_PAGE_IDS);
      await expect(nearbyButton(page, locale)).not.toHaveAttribute("aria-busy", "true");
    });
  });
}

test.describe("失敗の後", () => {
  test("失敗の知らせは、次にサイトの中で移動すると消える。その後、許可して押せば出る", async ({ page, context }) => {
    await openList(page);
    await nearbyButton(page).click();
    await expect(actionNotice(page).getByRole("alert").filter({ hasText: TEXTS.ja.failed })).toBeVisible();

    await page.getByTestId("tag-search").locator("summary").click();
    await page.getByTestId("tag-search").getByRole("link", { name: tagNameOf(TAG_A), exact: true }).click();
    await expectCards(page, idsWithTags(TAG_A));
    await expect(page.getByRole("alert").filter({ hasText: TEXTS.ja.failed })).toHaveCount(0);

    await allowGeolocation(context);
    await pressNearby(page, nearestIds(idsWithTags(TAG_A)));
  });
});
