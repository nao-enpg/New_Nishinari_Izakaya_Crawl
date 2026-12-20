// 居酒屋一覧の段階表示（specs/008-izakaya-list-more の spec.md の US1〈受け入れシナリオ 1〜6〉、FR-001〜FR-003・FR-005・FR-006・FR-013〜FR-015、
// SC-001・SC-004・SC-005、contracts/screens.md の「カードの並び」「件数の文とボタン」「押したとき（JavaScript あり）」、contracts/http.md の R05・
// 「一覧の中の移り方」、research.md S-01・R-02・R-03・R-05、tasks.md T007）。
// US2（受け入れシナリオ 1〜5。FR-004・FR-007・FR-008、SC-003、research.md R-04・R-05、tasks.md T013）: 詳細から「戻る」「進む」、読み直し、
// 検索・検索解除・タグ・絞り込み解除、JP / EN、JavaScript を止めたときの押下。
// - 合成データ（pnpm db:reset の後。載せている店は 25 店）と、偽の Google（app/lib/google/maps-loader.e2e.ts。window.__e2eGoogle に記録する）だけを使う
// - 店名・place_id は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET と SYNTHETIC_SEED_EXTRAS から読む（このファイルに店の値を書かない）
// - ボタンやリンクを押す前に、画面が動き出す（<html data-hydrated>）のを待つ（e2e/helpers/login.ts の waitForHydration）
// - 合成のユーザー1のお気に入りと旅程表は変えない。ハートと旅程表の「追加」は、uniqueGoogleSub の新しい人でログインして確かめる
// US3（受け入れシナリオ 1〜3。FR-009・FR-010、contracts/screens.md の「地図のピン」、research.md R-02、tasks.md T015）: 地図のピンは
// 出している件数によらず全店（押しても立て直さない）、近い10件は全店から選び、「戻る」で shown の件数に戻る。
// - 現在地は合成の座標（NEARBY_POSITION）。Playwright の context.setGeolocation で渡す（F4 の e2e/nearby.spec.ts と同じ形）
// - US4（計測と canonical）の確かめは e2e/head-and-analytics.spec.ts にある（tasks.md T018）
// F13（specs/013-izakaya-list-random の tasks.md T022）: 一覧の並びは、E2E のビルドの決まった種（e2e/helpers/list-seed.ts の E2E_LIST_SEED）で混ぜた並び。
// 期待の並びは seededShuffle で作る。種の無い URL で開くと、動き出した後に URL の末尾へ &random=<種> が書き込まれるので、URL はその形で比べる
import type { Browser, BrowserContext, Page, Request } from "@playwright/test";

import { selectNearest } from "../app/lib/nearby.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { E2E_LIST_SEED, expectedSeedOf, LISTED_IDS_SEEDED, seededOrder, waitForSeedWritten } from "./helpers/list-seed";
import { loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

const TEXTS: Record<
  Locale,
  {
    showMore: string;
    showRemaining: (n: number) => string;
    shownCount: (shown: number, total: number) => string;
    searchByName: string;
    search: string;
    login: string;
    mypage: string;
    favorite: string;
  }
> = {
  ja: {
    showMore: "次の10件を表示",
    showRemaining: (n) => `残りの${n}件を表示`,
    shownCount: (shown, total) => `${total}件中${shown}件を表示`,
    searchByName: "店名で検索する",
    search: "検索",
    login: "Googleログイン",
    mypage: "マイページ",
    favorite: "お気に入り",
  },
  en: {
    showMore: "Show next 10",
    showRemaining: (n) => `Show remaining ${n}`,
    shownCount: (shown, total) => `Showing ${shown} of ${total}`,
    searchByName: "Search by Name",
    search: "Search",
    login: "Google Login",
    mypage: "My Page",
    favorite: "Favorite",
  },
};

/** 旅程表の「追加」の確かめに使う文言（F5 の e2e/plan-add.spec.ts と同じ） */
const PLAN_TEXTS = { selectPlan: "旅程表を選択", add: "追加", added: "旅程表に追加しました。", name: "旅程タイトル", submit: "作成" };

// ---- 合成データから決める期待の値 ------------------------------------------------------------

const DATASET = SYNTHETIC_SEED_DATASET;
/** 載せている店（一覧の並び。F13: 決まった種で混ぜた並び） */
const LISTED_IDS: number[] = [...LISTED_IDS_SEEDED];
const TOTAL = LISTED_IDS.length;
const FIRST_10 = LISTED_IDS.slice(0, 10);
const FIRST_20 = LISTED_IDS.slice(0, 20);
const NEXT_10 = LISTED_IDS.slice(10, 20);
const LAST = LISTED_IDS.slice(20);

const nameOf = (id: number): string => DATASET.izakayas.find((i) => i.id === id)!.name;
const placeIdOf = (id: number): string => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.placeId!;
const tagIdsOf = (id: number): number[] => DATASET.izakayaTags.filter((t) => t.izakayaId === id).map((t) => t.tagId);
const tagNameOf = (tagId: number): string => DATASET.tags.find((t) => t.id === tagId)!.name;

/** タグで絞った一覧（10 件以下）の確かめに使うタグ（合成データでは 5 店） */
const TAG_A = 1;
/** タグで絞った一覧の並び（絞った店の組を、決まった種で混ぜた並び。F13） */
const idsWithTagA = seededOrder(LISTED_IDS.filter((id) => tagIdsOf(id).includes(TAG_A)));
/** 種の書き込みの後の、言語だけの一覧のクエリ（F13） */
const SEEDED = (locale: Locale) => `?locale=${locale}&random=${E2E_LIST_SEED}`;
/** 種の書き込みの後に「次の10件を表示」を押した URL のクエリ（shown は種の後ろ。F13） */
const SEEDED_SHOWN = (shown: number, locale: Locale = "ja") => `${SEEDED(locale)}&shown=${shown}`;

// ---- 画面の部品 --------------------------------------------------------------------------------

const main = (page: Page) => page.getByRole("main");
const cardHeadings = (page: Page) => main(page).getByRole("article").getByRole("heading", { level: 2 });
/** 件数の文（role="status"。ヘッダーの案内の場所は main の外なので数えない） */
const shownCount = (page: Page) => main(page).getByRole("status");
/** 「次の10件を表示」「残りの◯件を表示」のボタン（中身は <a>） */
const moreButton = (page: Page, name: string) => main(page).getByRole("link", { name, exact: true });
/** 文言によらない、ボタンの要素 */
const anyMoreButton = (page: Page) => page.getByTestId("izakaya-list-more");
/** カードの見出しのリンク（押した後のフォーカスの先） */
const headingLinkOf = (page: Page, id: number) => page.locator(`#izakaya-${id} h2 a`);
const heartOf = (page: Page, id: number) =>
  main(page).getByRole("article", { name: nameOf(id), exact: true }).getByRole("button", { name: TEXTS.ja.favorite, exact: true });

async function expectCards(page: Page, ids: number[]): Promise<void> {
  await expect(cardHeadings(page)).toHaveText(ids.map(nameOf));
}

/** 一覧を開き、画面が動き出して URL に種が書き込まれる（F13）のを待つ */
async function openList(page: Page, path = "/izakayas?locale=ja"): Promise<void> {
  await open(page, path);
  await waitForHydration(page);
  await waitForSeedWritten(page, expectedSeedOf(path));
}

/** .data の要求（画面のデータの要求。一覧と root の loader の呼び直し、お気に入りの送信）を「方法 パス」で記録する。reset() で記録を空にする */
function recordDataRequests(page: Page) {
  const requests: string[] = [];
  page.on("request", (request: Request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith(".data")) requests.push(`${request.method()} ${url.pathname}`);
  });
  return {
    requests,
    reset() {
      requests.length = 0;
    },
  };
}

/** 偽の Google が記録した、作った写真の要素の place_id */
function placeElements(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __e2eGoogle: { placeElements: string[] } }).__e2eGoogle.placeElements.slice());
}

/** 写真の要素の数が増えなくなる（読み込みの Promise と要素の組み立てが終わる）まで待ち、その記録を返す */
async function settledPlaceElements(page: Page): Promise<string[]> {
  await expect.poll(async () => (await placeElements(page)).length).toBeGreaterThan(0);
  let last = (await placeElements(page)).length;
  for (let i = 0; i < 10; i += 1) {
    await page.waitForTimeout(150);
    const now = (await placeElements(page)).length;
    if (now === last && i >= 2) break;
    last = now;
  }
  return placeElements(page);
}

/** 最後までスクロールし、写真の要素ができ終わるのを待つ（途中のカードも画面に入るよう、少しずつ下げる） */
async function scrollToBottom(page: Page): Promise<string[]> {
  for (let i = 0; i < 40; i += 1) {
    const atBottom = await page.evaluate(() => {
      window.scrollBy(0, Math.round(window.innerHeight * 0.8));
      return window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
    });
    await page.waitForTimeout(50);
    if (atBottom) break;
  }
  return settledPlaceElements(page);
}

/** ナビの「ログイン」→ /login のボタンから、一意の googleSub でログインする。ログイン中のナビになるまで待つ（F9。specs/009-design-refresh の tasks.md T013a） */
async function loginAsNewUser(page: Page, testInfo: Parameters<typeof uniqueGoogleSub>[0]): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成の段階表示利用者" });
  await open(page, "/", { locale: "ja" });
  await loginViaNav(page, "ja");
}

// ---- 前提 ---------------------------------------------------------------------------------------

test.describe("合成データの前提（data-model.md の 6）", () => {
  test("載せている店は 25 店。決まった種の並びの最初の10件・次の10件・残りの5件は、重なりも抜けも無い", () => {
    expect(TOTAL).toBe(25);
    expect(FIRST_10).toHaveLength(10);
    expect(NEXT_10).toHaveLength(10);
    expect(LAST).toHaveLength(5);
    expect(new Set([...FIRST_10, ...NEXT_10, ...LAST]).size).toBe(TOTAL);
    // タグで絞った一覧は 10 件以下（ボタンも件数の文も出ない形の確かめに使う）
    expect(idsWithTagA.length).toBeGreaterThan(0);
    expect(idsWithTagA.length).toBeLessThanOrEqual(10);
  });
});

// ---- 最初の10件 ----------------------------------------------------------------------------------

test.describe("開いたとき（US1 の 1・5・6）", () => {
  test("最初の10件だけがカードで出て、カードの並びの下に件数の文「25件中10件を表示」とボタン「次の10件を表示」が出る", async ({ page }) => {
    const response = await open(page, "/izakayas?locale=ja");
    expect(response?.status()).toBe(200);
    await waitForHydration(page);
    await expectCards(page, FIRST_10);
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(10, TOTAL));
    const button = moreButton(page, TEXTS.ja.showMore);
    await expect(button).toBeVisible();
    // ボタンはふつうの <a>。href は shown を 10 増やし、足す最初の店の # を付けたもの（JavaScript が無いとき用）
    await expect(button).toHaveAttribute("href", `/izakayas${SEEDED_SHOWN(20)}#izakaya-${NEXT_10[0]}`);
    // 件数の文とボタンは、最後のカードより後（文書の順）
    const afterLastCard = await button.evaluate((element) => {
      const cards = document.querySelectorAll("main article");
      const last = cards[cards.length - 1];
      return last !== undefined && (last.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    });
    expect(afterLastCard).toBe(true);
    // 各カードの <article> に id="izakaya-<番号>"
    for (const id of FIRST_10) await expect(page.locator(`article#izakaya-${id}`)).toHaveCount(1);
  });

  test("サーバーが描く HTML のカードも10件（SC-005）", async ({ request }) => {
    const response = await request.get("/izakayas?locale=ja");
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html.match(/<article\b/g) ?? []).toHaveLength(10);
    for (const id of FIRST_10) expect(html).toContain(`id="izakaya-${id}"`);
    expect(html).not.toContain(`id="izakaya-${NEXT_10[0]}"`);
  });

  test("英語（?locale=en）では「Showing 10 of 25」「Show next 10」。押すと「Showing 20 of 25」「Show remaining 5」", async ({ page }) => {
    await openList(page, "/izakayas?locale=en");
    await expect(shownCount(page)).toHaveText(TEXTS.en.shownCount(10, TOTAL));
    await moreButton(page, TEXTS.en.showMore).click();
    await expectCards(page, FIRST_20);
    await expect(shownCount(page)).toHaveText(TEXTS.en.shownCount(20, TOTAL));
    await expect(moreButton(page, TEXTS.en.showRemaining(LAST.length))).toBeVisible();
    expect(new URL(page.url()).search).toBe(SEEDED_SHOWN(20, "en"));
  });

  test("10 件以下の一覧（タグで絞った一覧）では、ボタンも件数の文も出ない", async ({ page }) => {
    await openList(page, `/izakayas?locale=ja&q%5Btags_id_all%5D%5B%5D=${TAG_A}`);
    await expectCards(page, idsWithTagA);
    await expect(shownCount(page)).toHaveCount(0);
    await expect(anyMoreButton(page)).toHaveCount(0);
    // タグの名前は合成データのもの（確かめの取り違えを防ぐ）
    expect(tagNameOf(TAG_A)).not.toBe("");
  });

  test("0 件（店名で当たらない検索）では、カードもボタンも件数の文も出ない", async ({ page }) => {
    await openList(page, `/izakayas?locale=ja&q%5Bname_cont%5D=${encodeURIComponent("存在しない店名zzz")}`);
    await expect(main(page).getByRole("article")).toHaveCount(0);
    await expect(shownCount(page)).toHaveCount(0);
    await expect(anyMoreButton(page)).toHaveCount(0);
  });

  test("shown=abc は10件、shown=200 は全店でボタンが無い。どちらも 200 で、URL は種が足されるだけ（FR-005）", async ({ page }) => {
    for (const [value, ids] of [
      ["abc", FIRST_10],
      ["200", LISTED_IDS],
    ] as const) {
      const path = `/izakayas?locale=ja&shown=${value}`;
      const response = await open(page, path);
      expect(response?.status()).toBe(200);
      await waitForHydration(page);
      await waitForSeedWritten(page);
      await expectCards(page, [...ids]);
      const url = new URL(page.url());
      // shown はそのまま。末尾に種が書き込まれる（F13）
      expect(url.pathname + url.search).toBe(`${path}&random=${E2E_LIST_SEED}`);
      if (value === "200") {
        await expect(anyMoreButton(page)).toHaveCount(0);
        await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(TOTAL, TOTAL));
      } else {
        await expect(moreButton(page, TEXTS.ja.showMore)).toBeVisible();
      }
    }
  });
});

// ---- 押したとき ----------------------------------------------------------------------------------

test.describe("「次の10件を表示」を押す（US1 の 2〜4、FR-003・FR-006、SC-004）", () => {
  test("11〜20件目が下に足され、URL は shown=20（# なし）。履歴は増えず、.data の要求も無く、先頭に戻らない。前のカードと写真の要素は同じ要素のまま", async ({ page }) => {
    const recorded = recordDataRequests(page);
    await openList(page);
    await expectCards(page, FIRST_10);
    await settledPlaceElements(page);
    // 前の10件の <article> と、写真の場所・写真の要素に印を付ける（作り直されたら消える）
    await page.evaluate(() => {
      for (const element of document.querySelectorAll('main article, main [data-testid="place-photo"], main gmp-place-details-compact')) {
        (element as unknown as { __mark?: number }).__mark = 1;
      }
    });
    const markedPhotos = await page.evaluate(() => document.querySelectorAll("main gmp-place-details-compact").length);
    expect(markedPhotos).toBeGreaterThan(0);
    const placesBefore = await placeElements(page);
    const historyBefore = await page.evaluate(() => window.history.length);
    const button = moreButton(page, TEXTS.ja.showMore);
    await button.scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    expect(scrollBefore).toBeGreaterThan(0);
    await page.waitForLoadState("networkidle");
    recorded.reset();

    await button.click();
    await expectCards(page, FIRST_20);
    await expect(page).toHaveURL((url) => url.search === SEEDED_SHOWN(20) && url.hash === "");
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(20, TOTAL));
    await expect(moreButton(page, TEXTS.ja.showRemaining(LAST.length))).toBeVisible();
    await expect(moreButton(page, TEXTS.ja.showRemaining(LAST.length))).toHaveAttribute(
      "href",
      `/izakayas${SEEDED_SHOWN(30)}#izakaya-${LAST[0]}`,
    );
    await page.waitForLoadState("networkidle");
    expect(recorded.requests).toEqual([]);
    expect(await page.evaluate(() => window.history.length)).toBe(historyBefore);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

    // 前の10件の要素は作り直されていない（印が残る）
    const marks = await page.evaluate(() => ({
      articles: [...document.querySelectorAll("main article")].map((element) => (element as unknown as { __mark?: number }).__mark ?? 0),
      photos: [...document.querySelectorAll('main [data-testid="place-photo"]')].map((element) => (element as unknown as { __mark?: number }).__mark ?? 0),
      compacts: [...document.querySelectorAll("main gmp-place-details-compact")].filter((element) => (element as unknown as { __mark?: number }).__mark === 1).length,
    }));
    expect(marks.articles).toEqual([...Array<number>(10).fill(1), ...Array<number>(10).fill(0)]);
    expect(marks.photos.slice(0, 10)).toEqual(Array<number>(10).fill(1));
    expect(marks.compacts).toBe(markedPhotos);
    // 写真の要素は、前の分を作り直さず、同じ店の要素を 2 回作らない
    const placesAfter = await settledPlaceElements(page);
    expect(placesAfter.slice(0, placesBefore.length)).toEqual(placesBefore);
    expect(new Set(placesAfter).size).toBe(placesAfter.length);
  });

  test("押した後のフォーカスは、足した最初のカード（並びの11件目）の見出しのリンク。件数の文は role=status。最後に押すとボタンが消え、フォーカスは21件目の見出しのリンク", async ({ page }) => {
    await openList(page);
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(10, TOTAL));

    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    await expect(headingLinkOf(page, NEXT_10[0]!)).toBeFocused();
    await expect(headingLinkOf(page, NEXT_10[0]!)).toHaveText(nameOf(NEXT_10[0]!));
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(20, TOTAL));

    await moreButton(page, TEXTS.ja.showRemaining(LAST.length)).click();
    await expectCards(page, LISTED_IDS);
    await expect(anyMoreButton(page)).toHaveCount(0);
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(TOTAL, TOTAL));
    await expect(headingLinkOf(page, LAST[0]!)).toBeFocused();
    expect(new URL(page.url()).search).toBe(SEEDED_SHOWN(30));
    // フォーカスが body に落ちていない
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("A");
  });

  test("素早く2回押す（描画の前に2回）と、2回目は1回目で増えた件数から足す。全店（shown=30）が出て、同じ店が重ならない。.data の要求も無い", async ({ page }) => {
    const recorded = recordDataRequests(page);
    await openList(page);
    await page.waitForLoadState("networkidle");
    recorded.reset();

    await moreButton(page, TEXTS.ja.showMore).evaluate((element) => {
      (element as HTMLAnchorElement).click();
      (element as HTMLAnchorElement).click();
    });
    await expectCards(page, LISTED_IDS);
    await expect(page).toHaveURL((url) => url.search === SEEDED_SHOWN(30) && url.hash === "");
    await expect(anyMoreButton(page)).toHaveCount(0);
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(TOTAL, TOTAL));
    // フォーカスは最後の押下で足した最初の店の見出しのリンク
    await expect(headingLinkOf(page, LAST[0]!)).toBeFocused();
    const headings = (await cardHeadings(page).allTextContents()).map((text) => text.trim());
    expect(new Set(headings).size).toBe(headings.length);
    await page.waitForLoadState("networkidle");
    expect(recorded.requests).toEqual([]);
  });

  test("20件が出るのを待ってから、もう一度押すと全店（shown=30）", async ({ page }) => {
    await openList(page);
    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    await moreButton(page, TEXTS.ja.showRemaining(LAST.length)).click();
    await expectCards(page, LISTED_IDS);
    expect(new URL(page.url()).search).toBe(SEEDED_SHOWN(30));
  });

  test("キーボード（Tab でボタンに移り Enter）でも押せる", async ({ page }) => {
    await openList(page);
    // 最後のカードの見出しのリンクから Tab で進み、ボタンに着く
    await headingLinkOf(page, FIRST_10.at(-1)!).focus();
    const button = moreButton(page, TEXTS.ja.showMore);
    for (let i = 0; i < 15; i += 1) {
      if (await button.evaluate((element) => element === document.activeElement)) break;
      await page.keyboard.press("Tab");
    }
    await expect(button).toBeFocused();
    await page.keyboard.press("Enter");
    await expectCards(page, FIRST_20);
    await expect(headingLinkOf(page, NEXT_10[0]!)).toBeFocused();
    expect(new URL(page.url()).search).toBe(SEEDED_SHOWN(20));
  });

  test("Ctrl（macOS は ⌘）を押しながら押すと、新しいページで shown=20 と # 付きの URL が開き、元のページは変わらない。Shift と中ボタンの押下も止めない", async ({ page, context }) => {
    await openList(page);
    const urlBefore = page.url();
    const button = moreButton(page, TEXTS.ja.showMore);

    const [opened] = await Promise.all([context.waitForEvent("page"), button.click({ modifiers: ["ControlOrMeta"] })]);
    await opened.waitForLoadState();
    const openedUrl = new URL(opened.url());
    expect(openedUrl.pathname + openedUrl.search).toBe(`/izakayas${SEEDED_SHOWN(20)}`);
    expect(openedUrl.hash).toBe(`#izakaya-${NEXT_10[0]}`);
    await expect(cardHeadings(opened)).toHaveCount(20);
    await opened.close();
    // 元のページは 10 件のまま
    expect(page.url()).toBe(urlBefore);
    await expectCards(page, FIRST_10);

    // Shift を押しながら押すと、新しい窓で開く（既定の動きを止めない。元のページは変わらない）
    const [shiftOpened] = await Promise.all([context.waitForEvent("page"), button.click({ modifiers: ["Shift"] })]);
    await shiftOpened.close();
    expect(page.url()).toBe(urlBefore);
    await expectCards(page, FIRST_10);

    // 中ボタン: 新しいタブで開く操作をブラウザに任せる（元のページの URL と件数は変わらない）
    context.on("page", (other) => void other.close());
    await button.click({ button: "middle" });
    await page.waitForTimeout(300);
    expect(page.url()).toBe(urlBefore);
    await expectCards(page, FIRST_10);
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(10, TOTAL));
  });

  test("言語の指定の無い /izakayas で開いて押しても、URL は /izakayas?random=<種>&shown=20 で、.data の要求が無い", async ({ page }) => {
    const recorded = recordDataRequests(page);
    await page.goto("/izakayas");
    await waitForHydration(page);
    await waitForSeedWritten(page);
    await expectCards(page, FIRST_10);
    await page.waitForLoadState("networkidle");
    recorded.reset();

    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    const url = new URL(page.url());
    expect(url.pathname + url.search + url.hash).toBe(`/izakayas?random=${E2E_LIST_SEED}&shown=20`);
    await page.waitForLoadState("networkidle");
    expect(recorded.requests).toEqual([]);
  });
});

// ---- ログイン中（ハートと旅程表の「追加」） -------------------------------------------------------

test.describe("ログイン中（FR-003 のハート、FR-014・C-024 の「追加」）", () => {
  test("ハートの最後の応答は、押しても残る。足したカード（並びの11件目）のハートも F4 のとおり動く", async ({ page }, testInfo) => {
    await loginAsNewUser(page, testInfo);
    const recorded = recordDataRequests(page);
    await openList(page);
    const shop = FIRST_10[1]!;
    const added = NEXT_10[0]!;
    await expect(heartOf(page, shop)).toHaveAttribute("aria-pressed", "false");
    await heartOf(page, shop).click();
    await expect(heartOf(page, shop)).toHaveAttribute("aria-pressed", "true");
    await page.waitForLoadState("networkidle");
    recorded.reset();

    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    // loader を呼び直さないので、前に押したハートの結果が残る
    await expect(heartOf(page, shop)).toHaveAttribute("aria-pressed", "true");
    await page.waitForLoadState("networkidle");
    expect(recorded.requests).toEqual([]);

    // 足したカードのハートを押すと、登録の送信（.data は /favorites の1つだけ）
    await expect(heartOf(page, added)).toHaveAttribute("aria-pressed", "false");
    await heartOf(page, added).click();
    await expect(heartOf(page, added)).toHaveAttribute("aria-pressed", "true");
    await page.waitForLoadState("networkidle");
    expect(recorded.requests).toEqual(["POST /favorites.data"]);
    // 読み直しても、どちらも入っている（shown=20 で 20 件のまま）
    await page.reload();
    await waitForHydration(page);
    await expectCards(page, FIRST_20);
    await expect(heartOf(page, shop)).toHaveAttribute("aria-pressed", "true");
    await expect(heartOf(page, added)).toHaveAttribute("aria-pressed", "true");
  });

  test("旅程表のある人は、足したカード（並びの11件目）の「追加」で旅程表に足せる（プルダウンは一覧の上に1つのまま）", async ({ page }, testInfo) => {
    await loginAsNewUser(page, testInfo);
    const planName = `合成の段階表示の旅程表 ${uniqueGoogleSub(testInfo).slice(-10)}`;
    await open(page, "/plans/new", { locale: "ja" });
    await waitForHydration(page);
    await page.getByLabel(PLAN_TEXTS.name, { exact: true }).fill(planName);
    await page.getByRole("button", { name: PLAN_TEXTS.submit, exact: true }).click();
    await expect(page).toHaveURL(/\/plans\/[1-9][0-9]*\?locale=ja$/);
    const planId = Number(new URL(page.url()).pathname.split("/").at(-1));

    await openList(page);
    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    await expect(main(page).getByRole("combobox")).toHaveCount(1);
    // 足したカードにも「追加」がある（カードの数だけ）
    await expect(main(page).getByRole("button", { name: new RegExp(`^${PLAN_TEXTS.add} `) })).toHaveCount(20);

    const added = NEXT_10[0]!;
    await main(page).getByRole("combobox", { name: PLAN_TEXTS.selectPlan, exact: true }).selectOption({ label: planName });
    // F14（specs/014-in-page-actions の US1・SC-002・SC-004）: 足しても画面は移らず、出している件数とスクロールの位置はそのまま。一覧の loader も呼び直さない
    const listUrl = page.url();
    const addButton = main(page)
      .getByRole("article", { name: nameOf(added), exact: true })
      .getByRole("button", { name: `${PLAN_TEXTS.add} ${nameOf(added)}`, exact: true });
    await addButton.scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    const historyBefore = await page.evaluate(() => history.length);
    let listLoads = 0;
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (request.method() === "GET" && url.pathname.endsWith(".data")) listLoads += 1;
    });
    const posted = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.startsWith("/izakaya_plans"));
    await addButton.click();
    await posted;
    await expect(page.getByTestId("action-notice")).toContainText(PLAN_TEXTS.added);
    expect(page.url()).toBe(listUrl);
    await expectCards(page, FIRST_20);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore)).toBeLessThanOrEqual(50);
    expect(await page.evaluate(() => history.length)).toBe(historyBefore);
    expect(listLoads).toBe(0);
    // 足したボタンにフォーカスが残る
    await expect(addButton).toBeFocused();

    await page.goto(`/plans/${planId}?locale=ja`);
    await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
    await expect(main(page).getByRole("article").getByRole("heading", { level: 2 })).toHaveText([nameOf(added)]);
  });
});

// ---- 写真の要素の数（SC-001・FR-013） -------------------------------------------------------------

test.describe("写真の要素の数: スマホ（390×844）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("最後までスクロールしても 10 個以下。1回押して最後までスクロールしても 20 個以下。同じ店の要素を 2 回作らない", async ({ page }) => {
    await openList(page);
    const firstPlaces = new Set(FIRST_10.map(placeIdOf));
    const twentyPlaces = new Set(FIRST_20.map(placeIdOf));

    const afterOpen = await scrollToBottom(page);
    expect(afterOpen.length).toBeGreaterThan(0);
    expect(afterOpen.length).toBeLessThanOrEqual(10);
    expect(afterOpen.every((placeId) => firstPlaces.has(placeId))).toBe(true);
    expect(new Set(afterOpen).size).toBe(afterOpen.length);

    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    const afterMore = await scrollToBottom(page);
    expect(afterMore.length).toBeLessThanOrEqual(20);
    expect(afterMore.length).toBeGreaterThan(afterOpen.length);
    expect(afterMore.every((placeId) => twentyPlaces.has(placeId))).toBe(true);
    expect(new Set(afterMore).size).toBe(afterMore.length);
    // 前に作った要素は作り直さない（記録の先頭が同じ）
    expect(afterMore.slice(0, afterOpen.length)).toEqual(afterOpen);
  });
});

// ---- US2: 戻る・読み直し・条件の変更・言語の切り替え・JavaScript を止めたとき ---------------------------

/** US2 で使う一覧の文言（日本語。F4 の e2e/izakayas.spec.ts・e2e/map.spec.ts と同じ） */
const LIST_TEXTS = {
  searchByTags: "タグで検索する",
  clearSearch: "検索解除",
  clearNarrowDown: "絞り込み解除",
  showMap: "Googleマップを表示",
};

/** 詳細へ移って「戻る」の確かめに使う店（次の10件の中の7つ目。並びの17件目で、スマホの幅では画面の下の外にある。F13: 決まった種の並びから決める） */
const BACK_TARGET = NEXT_10[6]!;
/** 載せている店のすべての店名に含まれる語（合成データの店名の頭の語。店名の検索で全店に当てる） */
const COMMON_WORD = nameOf(LISTED_IDS[0]!).split(" ")[0]!;
/** スクロールの位置の誤差（写真の部品の高さの差。research.md R-04） */
const SCROLL_TOLERANCE = 100;

const scrollY = (page: Page): Promise<number> => page.evaluate(() => window.scrollY);

/** 今の URL に shown が無いことを待つ（locale は残る） */
async function expectNoShown(page: Page, locale: Locale = "ja"): Promise<void> {
  await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && !url.searchParams.has("shown") && url.searchParams.get("locale") === locale);
}

/** 開閉の欄（店名検索・タグ）を開く */
async function openDisclosure(page: Page, testId: "name-search" | "tag-search"): Promise<void> {
  const details = page.getByTestId(testId);
  if ((await details.getAttribute("open")) === null) await details.locator("summary").click();
  await expect(details).toHaveAttribute("open", "");
}

/** 別の context（外部への通信は止める）。JavaScript を止めた画面の確かめに使う（e2e/izakayas.spec.ts と同じ形） */
async function newContext(browser: Browser, baseURL: string, javaScriptEnabled: boolean) {
  const context = await browser.newContext({ baseURL, javaScriptEnabled });
  await context.route(
    (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
    (route) => route.abort("blockedbyclient"),
  );
  return context;
}

test.describe("US2 の前提", () => {
  test("詳細へ移る店は押して足した10件の中にあり、店名の検索に使う語は載せている全店の店名に含まれる", () => {
    expect(NEXT_10).toContain(BACK_TARGET);
    expect(COMMON_WORD).not.toBe("");
    expect(LISTED_IDS.every((id) => nameOf(id).includes(COMMON_WORD))).toBe(true);
  });
});

test.describe("詳細から「戻る」「進む」: スマホ（390×844。US2 の 1、FR-007、SC-003、research.md R-04）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("押して20件にし、並びの17件目のカードまでスクロールして詳細へ移り、「戻る」で20件とスクロールの位置が戻る。「進む」から、もう一度「戻る」でも20件", async ({ page }) => {
    await openList(page);
    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    await expect(page).toHaveURL((url) => url.search === SEEDED_SHOWN(20));

    const link = headingLinkOf(page, BACK_TARGET);
    await link.scrollIntoViewIfNeeded();
    // 写真の部品ができ終わり、高さが落ち着いてから位置を読む
    await settledPlaceElements(page);
    await link.scrollIntoViewIfNeeded();
    const before = await scrollY(page);
    expect(before).toBeGreaterThan(844);

    // 店名のリンクで詳細へ（サイト内の移動）
    await link.click();
    await expect(page).toHaveURL((url) => url.pathname === `/izakayas/${BACK_TARGET}` && url.searchParams.get("locale") === "ja");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(nameOf(BACK_TARGET));

    // 「戻る」: 押した後の件数（shown=20）で戻る。押した移動は履歴を置き換えたので、10件の項目には戻らない
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.search === SEEDED_SHOWN(20));
    await expectCards(page, FIRST_20);
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(20, TOTAL));
    await expect.poll(async () => Math.abs((await scrollY(page)) - before)).toBeLessThanOrEqual(SCROLL_TOLERANCE);

    // 「進む」で詳細へ、もう一度「戻る」でも20件
    await page.goForward();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(nameOf(BACK_TARGET));
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.search === SEEDED_SHOWN(20));
    await expectCards(page, FIRST_20);
    await expect.poll(async () => Math.abs((await scrollY(page)) - before)).toBeLessThanOrEqual(SCROLL_TOLERANCE);
  });
});

test.describe("読み直し（US2 の 2、FR-007、SC-003）", () => {
  test("押して20件にした後に読み直すと20件。サーバーが描く HTML のカードも20件", async ({ page, request }) => {
    await openList(page);
    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);

    await page.reload();
    await waitForHydration(page);
    await expect(page).toHaveURL((url) => url.search === SEEDED_SHOWN(20));
    await expectCards(page, FIRST_20);
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(20, TOTAL));
    await expect(moreButton(page, TEXTS.ja.showRemaining(LAST.length))).toBeVisible();

    // 最初の描画で、その件数のカードがそろっている（FR-007。URL の種のとおりの並び）
    const response = await request.get(`/izakayas${SEEDED_SHOWN(20)}`);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html.match(/<article\b/g) ?? []).toHaveLength(20);
    for (const id of FIRST_20) expect(html).toContain(`id="izakaya-${id}"`);
  });
});

test.describe("条件を変えると shown が外れ、新しい条件の先頭10件から出る（US2 の 3、FR-008、research.md R-05）", () => {
  const FROM = "/izakayas?locale=ja&shown=20";

  test("店名の検索（全店に当たる語）: URL に shown が無く、先頭10件と「次の10件を表示」", async ({ page }) => {
    await openList(page, FROM);
    await expectCards(page, FIRST_20);
    await openDisclosure(page, "name-search");
    await page.getByRole("textbox", { name: TEXTS.ja.searchByName }).fill(COMMON_WORD);
    await page.getByRole("button", { name: TEXTS.ja.search, exact: true }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("q[name_cont]") === COMMON_WORD);
    await expectNoShown(page);
    await expectCards(page, FIRST_10);
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(10, TOTAL));
    await expect(moreButton(page, TEXTS.ja.showMore)).toBeVisible();
  });

  test("検索解除: URL に shown が無く、先頭10件", async ({ page }) => {
    await openList(page, `/izakayas?locale=ja&q%5Bname_cont%5D=${encodeURIComponent(COMMON_WORD)}&shown=20`);
    await expectCards(page, FIRST_20);
    await openDisclosure(page, "name-search");
    const clear = main(page).getByRole("link", { name: LIST_TEXTS.clearSearch, exact: true });
    // 種を引き継ぐ（F13。random は locale の前）
    await expect(clear).toHaveAttribute("href", `/izakayas?random=${E2E_LIST_SEED}&locale=ja`);
    await clear.click();
    await expectNoShown(page);
    await expect(page).toHaveURL((url) => !url.searchParams.has("q[name_cont]"));
    await expectCards(page, FIRST_10);
    await expect(moreButton(page, TEXTS.ja.showMore)).toBeVisible();
  });

  test("タグ: URL に shown が無く、そのタグの店（10 件以下）だけ", async ({ page }) => {
    await openList(page, FROM);
    await expectCards(page, FIRST_20);
    await openDisclosure(page, "tag-search");
    await page.getByTestId("tag-search").getByRole("link", { name: tagNameOf(TAG_A), exact: true }).click();
    await expect(page).toHaveURL((url) => url.searchParams.getAll("q[tags_id_all][]").join(",") === String(TAG_A));
    await expectNoShown(page);
    await expectCards(page, idsWithTagA);
    await expect(anyMoreButton(page)).toHaveCount(0);
  });

  test("絞り込み解除: URL に shown が無く、先頭10件", async ({ page }) => {
    await openList(page, `/izakayas?locale=ja&q%5Btags_id_all%5D%5B%5D=${TAG_A}&shown=20`);
    await expectCards(page, idsWithTagA);
    const clear = main(page).getByRole("link", { name: LIST_TEXTS.clearNarrowDown, exact: true });
    await expect(clear).toHaveAttribute("href", `/izakayas?random=${E2E_LIST_SEED}&locale=ja`);
    await clear.click();
    await expectNoShown(page);
    await expect(page).toHaveURL((url) => !url.searchParams.has("q[tags_id_all][]"));
    await expectCards(page, FIRST_10);
    await expect(moreButton(page, TEXTS.ja.showMore)).toBeVisible();
  });
});

test.describe("JP / EN で shown が残る（US2 の 4、FR-008、research.md R-05）", () => {
  // 地図を開く前: E2E の偽の Google は、写真の部品のために画面を開くとすぐ Maps を「読み込む」。そのままでは EN が文書の読み込み直しになるので、
  // 読み込みを失敗させ（e2e.google=fail。写真は代替の画像になる）、Maps を読み込む前の JP / EN（サイト内の移動）を確かめる
  test("地図を開く前（Maps を読み込む前）: 押して20件にした後に EN を押すと、サイト内の移動で shown=20 が残り、20件。JP に戻しても20件", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("e2e.google", "fail"));
    await openList(page);
    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    // 文書の読み込み直しでなく、サイト内の移動であることの印
    await page.evaluate(() => {
      (window as unknown as { __stay?: number }).__stay = 1;
    });
    expect(await page.evaluate(() => Boolean((window as unknown as { google?: { maps?: unknown } }).google?.maps))).toBe(false);

    const banner = page.getByRole("banner");
    await expect(banner.getByRole("link", { name: "EN", exact: true })).toHaveAttribute("href", `/izakayas${SEEDED_SHOWN(20, "en")}`);
    await banner.getByRole("link", { name: "EN", exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.search === SEEDED_SHOWN(20, "en"));
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expectCards(page, FIRST_20);
    await expect(shownCount(page)).toHaveText(TEXTS.en.shownCount(20, TOTAL));
    await expect(moreButton(page, TEXTS.en.showRemaining(LAST.length))).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);

    await banner.getByRole("link", { name: "JP", exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.search === SEEDED_SHOWN(20));
    await expect(page.locator("html")).toHaveAttribute("lang", "ja");
    await expectCards(page, FIRST_20);
    expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);
  });

  test("地図を開いた後（文書の読み込み直し）: 押して20件にし、地図を開いてから EN を押すと、shown=20 が残り、20件", async ({ page }) => {
    await openList(page);
    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    await page.getByRole("button", { name: LIST_TEXTS.showMap, exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __e2eGoogle: { maps: number } }).__e2eGoogle.maps)).toBe(1);
    await page.evaluate(() => {
      (window as unknown as { __stay?: number }).__stay = 1;
    });

    await page.getByRole("banner").getByRole("link", { name: "EN", exact: true }).click();
    await page.waitForURL((url) => url.searchParams.get("locale") === "en");
    await waitForHydration(page);
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.search === SEEDED_SHOWN(20, "en"));
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    // 文書の読み込み直し（F4 の research.md R-07）なので、印は消える
    expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBeUndefined();
    await expectCards(page, FIRST_20);
    await expect(shownCount(page)).toHaveText(TEXTS.en.shownCount(20, TOTAL));
  });
});

test.describe("JavaScript を止めた一覧（US2 の 5、FR-004、contracts/screens.md の「押したとき（JavaScript なし）」）", () => {
  test("「次の10件を表示」はふつうのリンクとして、random=<種>&shown=20#izakaya-<11件目> に移り（履歴が1つ増える）、11件目のカードの見出しが、貼り付くヘッダーに隠れずに画面に入る", async ({ browser, baseURL }) => {
    const context = await newContext(browser, baseURL!, false);
    const page = await context.newPage();
    try {
      const response = await page.goto("/izakayas?locale=ja");
      expect(response?.status()).toBe(200);
      await expectCards(page, FIRST_10);
      const button = moreButton(page, TEXTS.ja.showMore);
      // JavaScript が無くても、サーバーが決めた種がリンクに付く（F13 の FR-002）
      await expect(button).toHaveAttribute("href", `/izakayas${SEEDED_SHOWN(20)}#izakaya-${NEXT_10[0]}`);

      await button.click();
      await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.search === SEEDED_SHOWN(20) && url.hash === `#izakaya-${NEXT_10[0]}`);
      await page.waitForLoadState("load");
      await expectCards(page, FIRST_20);
      await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(20, TOTAL));

      // 足した最初のカードの見出しが画面に入り、貼り付くヘッダーの下にある（scroll-margin-top。data-model.md の 4）
      const heading = page.locator(`#izakaya-${NEXT_10[0]} h2`);
      // JavaScript を止めた context なので、ページの中の観測（toBeInViewport）に頼らず、要素の位置で確かめる
      const viewport = page.viewportSize()!;
      await expect
        .poll(async () => {
          const [headingBox, bannerBox] = await Promise.all([heading.boundingBox(), page.getByRole("banner").boundingBox()]);
          if (headingBox === null || bannerBox === null) return false;
          return headingBox.y >= bannerBox.y + bannerBox.height - 1 && headingBox.y + headingBox.height <= viewport.height;
        })
        .toBe(true);

      // ふつうのリンクなので、履歴が1つ増えている（「戻る」で10件の一覧。JavaScript が無いので種は書き込まれない）
      await page.goBack();
      await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.search === "?locale=ja" && url.hash === "");
      await expectCards(page, FIRST_10);
    } finally {
      await context.close();
    }
  });
});

// ---- US3: 地図のピンと近い10件は、出している件数に左右されない --------------------------------------

/** US3 で使う一覧の文言（日本語。F4 の e2e/nearby.spec.ts と同じ） */
const NEARBY_TEXT = "現在地から近い10件を表示";

/** 合成の現在地（実在の場所ではない。F4 の e2e/nearby.spec.ts の POSITION と同じ架空の点） */
const NEARBY_POSITION = { lat: 34.64567, lng: 135.49876 };

/** 有効な座標のある店（取得から 30 日を過ぎた店と、座標の無い店は除く。F4 の FR-019。合成データでは 19〜28 も座標が無い） */
const hasValidLocation = (id: number): boolean => {
  const location = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)?.location;
  return location !== null && location !== undefined && location.age !== "over30";
};
const markerIds = (ids: number[]): number[] => ids.filter(hasValidLocation);
const locationOf = (id: number): { lat: number; lng: number } => {
  const location = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.location!;
  return { lat: location.lat, lng: location.lng };
};
/** 条件に合う店（表示順の番号）から、合成の現在地に近い順に 10 件の番号を選ぶ（単体テスト済みの selectNearest） */
const nearestIds = (ids: number[]): number[] =>
  selectNearest(
    markerIds(ids).map((id) => ({ id, location: locationOf(id) })),
    NEARBY_POSITION,
    10,
  ).map((shop) => shop.id);
/** 偽の Google が記録するピンの形（名前順にそろえる） */
const expectedMarkers = (ids: number[]) =>
  markerIds(ids)
    .map((id) => ({ title: nameOf(id), ...locationOf(id) }))
    .sort((a, b) => a.title.localeCompare(b.title));

/** 全店のピン（座標のある載せている店）のうち、最初の10件のカードに無い店（決まった種の並びから決める） */
const PINS_OUTSIDE_FIRST_10 = markerIds(LISTED_IDS).filter((id) => !FIRST_10.includes(id));
/** 全店から選んだ近い10件 */
const NEAREST_ALL = nearestIds(LISTED_IDS);

type E2eGoogleMaps = { maps: number; markers: { title: string; lat: number; lng: number }[] };

/** 偽の Google の記録（地図とピン）のコピー */
function googleMaps(page: Page): Promise<E2eGoogleMaps> {
  return page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __e2eGoogle: E2eGoogleMaps }).__e2eGoogle)) as E2eGoogleMaps);
}

const mapFrame = (page: Page) => page.getByTestId("map");
const nearbyButton = (page: Page) => page.getByRole("button", { name: NEARBY_TEXT, exact: true });
/** 偽の地図のピン（偽の AdvancedMarkerElement の中のボタン） */
const pinButtons = (page: Page) => mapFrame(page).locator('[data-testid="e2e-marker"]');

/** 地図を開き、地図が1つできるまで待つ */
async function openMap(page: Page): Promise<void> {
  await page.getByRole("button", { name: LIST_TEXTS.showMap, exact: true }).click();
  await expect.poll(async () => (await googleMaps(page)).maps).toBe(1);
}

/** 立っているピンが、その店の分（有効な座標のある店だけ）に合うまで待つ */
async function expectMarkers(page: Page, ids: number[]): Promise<void> {
  await expect.poll(async () => [...(await googleMaps(page)).markers].sort((a, b) => a.title.localeCompare(b.title))).toEqual(expectedMarkers(ids));
}

/** 位置情報の権限を与え、合成の現在地にする */
async function allowGeolocation(context: BrowserContext): Promise<void> {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: NEARBY_POSITION.lat, longitude: NEARBY_POSITION.lng });
}

/** ピンの要素（とその地図の要素）に JS の印を付ける（立て直されたら、新しい要素には印が無い） */
async function markPins(page: Page): Promise<number> {
  return page.evaluate(() => {
    const pins = document.querySelectorAll('[data-testid="map"] [data-testid="e2e-marker"]');
    for (const pin of pins) (pin as unknown as { __pin?: number }).__pin = 1;
    (document.querySelector('[data-testid="map"]') as unknown as { __pin?: number }).__pin = 1;
    return pins.length;
  });
}

/** 今あるピンの要素のうち、印の残っている数と、全部の数。地図の要素の印も返す */
function pinMarks(page: Page): Promise<{ marked: number; total: number; map: number | undefined }> {
  return page.evaluate(() => {
    const pins = [...document.querySelectorAll('[data-testid="map"] [data-testid="e2e-marker"]')];
    return {
      marked: pins.filter((pin) => (pin as unknown as { __pin?: number }).__pin === 1).length,
      total: pins.length,
      map: (document.querySelector('[data-testid="map"]') as unknown as { __pin?: number } | null)?.__pin,
    };
  });
}

test.describe("US3 の前提（data-model.md の 6）", () => {
  test("座標のある載せている店は 13 店。最初の10件のカードに無いピンがあり、全店から選んだ近い10件にも最初の10件の外の店が入る", () => {
    expect(markerIds(LISTED_IDS)).toHaveLength(13);
    expect(PINS_OUTSIDE_FIRST_10.length).toBeGreaterThan(0);
    expect(NEAREST_ALL).toHaveLength(10);
    const outside = NEAREST_ALL.filter((id) => !FIRST_10.includes(id));
    expect(outside.length).toBeGreaterThan(0);
    expect(outside.every((id) => PINS_OUTSIDE_FIRST_10.includes(id))).toBe(true);
  });
});

test.describe("地図のピンは、出している件数によらず全店（US3 の 1、FR-009、contracts/screens.md の「地図のピン」）", () => {
  test("10件の一覧で地図を開くと、座標のある載せている店すべてのピン（カードに無い店も）。押して20件・25件にしても、ピンを立て直さず、地図は開いたまま", async ({ page }) => {
    await openList(page);
    await expectCards(page, FIRST_10);
    await openMap(page);
    await expectMarkers(page, LISTED_IDS);
    // カードに出ていない店のピンもある
    for (const id of PINS_OUTSIDE_FIRST_10) await expect(mapFrame(page).getByRole("button", { name: nameOf(id), exact: true })).toHaveCount(1);
    await expect(pinButtons(page)).toHaveCount(markerIds(LISTED_IDS).length);
    const pinCount = await markPins(page);
    expect(pinCount).toBe(markerIds(LISTED_IDS).length);

    // 押して20件。フォーカスが移る（一覧の部品の効果が流れた）のを待ってから、ピンの要素を比べる
    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    await expect(headingLinkOf(page, NEXT_10[0]!)).toBeFocused();
    await expectMarkers(page, LISTED_IDS);
    expect(await pinMarks(page)).toEqual({ marked: pinCount, total: pinCount, map: 1 });
    await expect(mapFrame(page)).toBeVisible();
    expect((await googleMaps(page)).maps).toBe(1);

    // もう一度押して全店。ピンはそのまま
    await moreButton(page, TEXTS.ja.showRemaining(LAST.length)).click();
    await expectCards(page, LISTED_IDS);
    await expect(headingLinkOf(page, LAST[0]!)).toBeFocused();
    await expectMarkers(page, LISTED_IDS);
    expect(await pinMarks(page)).toEqual({ marked: pinCount, total: pinCount, map: 1 });
    await expect(mapFrame(page)).toBeVisible();
    expect((await googleMaps(page)).maps).toBe(1);
  });

  for (const shown of ["20", "30"] as const) {
    test(`shown=${shown} で開いて地図を開いても、ピンは全店の分`, async ({ page }) => {
      await openList(page, `/izakayas?locale=ja&shown=${shown}`);
      await expectCards(page, shown === "20" ? FIRST_20 : LISTED_IDS);
      await openMap(page);
      await expectMarkers(page, LISTED_IDS);
    });
  }
});

test.describe("近い10件は、出している件数によらず全店から選ぶ（US3 の 2・3、FR-010）", () => {
  for (const start of [
    // seeded は、種の書き込みの後の URL（末尾に random。F13）
    { label: "shown なし（10件）", path: "/izakayas?locale=ja", seeded: `/izakayas?locale=ja&random=${E2E_LIST_SEED}`, before: FIRST_10 },
    {
      label: "shown=20 で開いた一覧（20件）",
      path: "/izakayas?locale=ja&shown=20",
      seeded: `/izakayas?locale=ja&shown=20&random=${E2E_LIST_SEED}`,
      before: FIRST_20,
    },
  ]) {
    test(`${start.label}で押すと、最初の10件の外の店も含む全店からの近い10件。ボタンと件数の文は出ない。「戻る」で元の件数に戻る`, async ({ page, context }) => {
      await allowGeolocation(context);
      await openList(page, start.path);
      await expectCards(page, start.before);
      await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(start.before.length, TOTAL));

      await nearbyButton(page).click();
      await expectCards(page, NEAREST_ALL);
      // 最初の10件のカードに無かった店も入る
      expect(NEAREST_ALL.some((id) => PINS_OUTSIDE_FIRST_10.includes(id))).toBe(true);
      await expect(shownCount(page)).toHaveCount(0);
      await expect(anyMoreButton(page)).toHaveCount(0);
      // URL は変わらない（shown と種も残る）
      const url = new URL(page.url());
      expect(url.pathname + url.search).toBe(start.seeded);

      await page.goBack();
      await expect(page).toHaveURL((after) => after.pathname + after.search === start.seeded);
      await expectCards(page, start.before);
      await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(start.before.length, TOTAL));
      await expect(anyMoreButton(page)).toHaveCount(1);
    });
  }

  test("押して20件にし、地図を開いてから近い10件を押すと、ピンはその10件。「戻る」で shown=20 の20件と、全店のピンに戻る（地図は1つのまま）", async ({ page, context }) => {
    await allowGeolocation(context);
    await openList(page);
    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    await expect(page).toHaveURL((url) => url.search === SEEDED_SHOWN(20));
    await openMap(page);
    await expectMarkers(page, LISTED_IDS);

    await nearbyButton(page).click();
    await expectCards(page, NEAREST_ALL);
    await expect(shownCount(page)).toHaveCount(0);
    await expect(anyMoreButton(page)).toHaveCount(0);
    await expectMarkers(page, NEAREST_ALL);
    expect((await googleMaps(page)).markers).toHaveLength(10);
    await expect(page).toHaveURL((url) => url.search === SEEDED_SHOWN(20));
    await expect(mapFrame(page)).toBeVisible();
    expect((await googleMaps(page)).maps).toBe(1);

    // 「戻る」: 近い10件を出す前の、shown=20 の一覧（押した移動は履歴を置き換えたので、ひとつ前が20件の項目）
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.search === SEEDED_SHOWN(20));
    await expectCards(page, FIRST_20);
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(20, TOTAL));
    await expect(moreButton(page, TEXTS.ja.showRemaining(LAST.length))).toBeVisible();
    await expectMarkers(page, LISTED_IDS);
    expect((await googleMaps(page)).maps).toBe(1);
  });

  test("現在地の取得を待つ間に「次の10件を表示」を押しても、取れた後に近い10件が出る（shown だけが変わった URL は、条件の変更とみなさない）。「戻る」で shown=20 の20件", async ({ page, context }) => {
    await allowGeolocation(context);
    // getCurrentPosition を 2 秒遅らせる（F4 の e2e/nearby.spec.ts の delayGeolocation と同じやり方）
    await page.addInitScript(() => {
      const geolocation = navigator.geolocation;
      const original = geolocation.getCurrentPosition.bind(geolocation);
      geolocation.getCurrentPosition = (success, failure, options) => {
        setTimeout(() => original(success, failure, options), 2000);
      };
    });
    await openList(page);

    await nearbyButton(page).click();
    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    await expect(page).toHaveURL((url) => url.search === SEEDED_SHOWN(20));

    // 取れた後: 全店から選んだ近い10件（押した件数の URL のまま）
    await expectCards(page, NEAREST_ALL);
    await expect(shownCount(page)).toHaveCount(0);
    await expect(anyMoreButton(page)).toHaveCount(0);
    await expect(page).toHaveURL((url) => url.search === SEEDED_SHOWN(20));

    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.search === SEEDED_SHOWN(20));
    await expectCards(page, FIRST_20);
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(20, TOTAL));
  });
});
