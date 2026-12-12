// 居酒屋一覧の段階表示（specs/006-izakaya-list-more の spec.md の US1〈受け入れシナリオ 1〜6〉、FR-001〜FR-003・FR-005・FR-006・FR-013〜FR-015、
// SC-001・SC-004・SC-005、contracts/screens.md の「カードの並び」「件数の文とボタン」「押したとき（JavaScript あり）」、contracts/http.md の R05・
// 「一覧の中の移り方」、research.md S-01・R-02・R-03・R-05、tasks.md T007）。
// - 合成データ（pnpm db:reset の後。載せている店は 25 店）と、偽の Google（app/lib/google/maps-loader.e2e.ts。window.__e2eGoogle に記録する）だけを使う
// - 店名・place_id は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET と SYNTHETIC_SEED_EXTRAS から読む（このファイルに店の値を書かない）
// - ボタンやリンクを押す前に、画面が動き出す（<html data-hydrated>）のを待つ（e2e/helpers/login.ts の waitForHydration）
// - 合成のユーザー1のお気に入りと旅程表は変えない。ハートと旅程表の「追加」は、uniqueGoogleSub の新しい人でログインして確かめる
// - US2（戻る・読み直し・言語の切り替え・JavaScript を止めたとき）・US3（地図と近い10件）・US4（計測と canonical）は、後の Phase でこのファイルに足す
import type { Page, Request } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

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
/** 載せている店（表示順。合成データでは sort_order が番号の順なので、番号の小さい順） */
const LISTED_IDS = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null)
  .map((e) => e.izakayaId)
  .sort((a, b) => a - b);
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
const idsWithTagA = LISTED_IDS.filter((id) => tagIdsOf(id).includes(TAG_A));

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

/** 一覧を開き、画面が動き出すのを待つ */
async function openList(page: Page, path = "/izakayas?locale=ja"): Promise<void> {
  await open(page, path);
  await waitForHydration(page);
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

/** ヘッダーの「Googleログイン」から、一意の googleSub でログインする。ログイン中のヘッダーになるまで待つ */
async function loginAsNewUser(page: Page, testInfo: Parameters<typeof uniqueGoogleSub>[0]): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成の段階表示利用者" });
  await open(page, "/", { locale: "ja" });
  await waitForHydration(page);
  await page.getByRole("banner").getByRole("link", { name: TEXTS.ja.login }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: TEXTS.ja.mypage })).toBeVisible();
}

// ---- 前提 ---------------------------------------------------------------------------------------

test.describe("合成データの前提（data-model.md の 6）", () => {
  test("載せている店は 25 店。最初の10件は 1・2・4・5・6・9〜13、次の10件は 14〜23、残りの5件は 24〜28", () => {
    expect(TOTAL).toBe(25);
    expect(FIRST_10).toEqual([1, 2, 4, 5, 6, 9, 10, 11, 12, 13]);
    expect(NEXT_10).toEqual([14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
    expect(LAST).toEqual([24, 25, 26, 27, 28]);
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
    await expect(button).toHaveAttribute("href", `/izakayas?locale=ja&shown=20#izakaya-${NEXT_10[0]}`);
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
    expect(new URL(page.url()).search).toBe("?locale=en&shown=20");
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

  test("shown=abc は10件、shown=200 は全店でボタンが無い。どちらも 200 で、URL は変わらない（FR-005）", async ({ page }) => {
    for (const [value, ids] of [
      ["abc", FIRST_10],
      ["200", LISTED_IDS],
    ] as const) {
      const path = `/izakayas?locale=ja&shown=${value}`;
      const response = await open(page, path);
      expect(response?.status()).toBe(200);
      await waitForHydration(page);
      await expectCards(page, [...ids]);
      const url = new URL(page.url());
      expect(url.pathname + url.search).toBe(path);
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
    await expect(page).toHaveURL((url) => url.search === "?locale=ja&shown=20" && url.hash === "");
    await expect(shownCount(page)).toHaveText(TEXTS.ja.shownCount(20, TOTAL));
    await expect(moreButton(page, TEXTS.ja.showRemaining(LAST.length))).toBeVisible();
    await expect(moreButton(page, TEXTS.ja.showRemaining(LAST.length))).toHaveAttribute(
      "href",
      `/izakayas?locale=ja&shown=30#izakaya-${LAST[0]}`,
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

  test("押した後のフォーカスは、足した最初のカード（番号 14）の見出しのリンク。件数の文は role=status。最後に押すとボタンが消え、フォーカスは番号 24 の見出しのリンク", async ({ page }) => {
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
    expect(new URL(page.url()).search).toBe("?locale=ja&shown=30");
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
    await expect(page).toHaveURL((url) => url.search === "?locale=ja&shown=30" && url.hash === "");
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
    expect(new URL(page.url()).search).toBe("?locale=ja&shown=30");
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
    expect(new URL(page.url()).search).toBe("?locale=ja&shown=20");
  });

  test("Ctrl（macOS は ⌘）を押しながら押すと、新しいページで shown=20 と # 付きの URL が開き、元のページは変わらない。中ボタンの押下も止めない", async ({ page, context }) => {
    await openList(page);
    const urlBefore = page.url();
    const button = moreButton(page, TEXTS.ja.showMore);

    const [opened] = await Promise.all([context.waitForEvent("page"), button.click({ modifiers: ["ControlOrMeta"] })]);
    await opened.waitForLoadState();
    const openedUrl = new URL(opened.url());
    expect(openedUrl.pathname + openedUrl.search).toBe("/izakayas?locale=ja&shown=20");
    expect(openedUrl.hash).toBe(`#izakaya-${NEXT_10[0]}`);
    await expect(cardHeadings(opened)).toHaveCount(20);
    await opened.close();
    // 元のページは 10 件のまま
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

  test("言語の指定の無い /izakayas で開いて押しても、URL は /izakayas?shown=20 で、.data の要求が無い", async ({ page }) => {
    const recorded = recordDataRequests(page);
    await page.goto("/izakayas");
    await waitForHydration(page);
    await expectCards(page, FIRST_10);
    await page.waitForLoadState("networkidle");
    recorded.reset();

    await moreButton(page, TEXTS.ja.showMore).click();
    await expectCards(page, FIRST_20);
    const url = new URL(page.url());
    expect(url.pathname + url.search + url.hash).toBe("/izakayas?shown=20");
    await page.waitForLoadState("networkidle");
    expect(recorded.requests).toEqual([]);
  });
});

// ---- ログイン中（ハートと旅程表の「追加」） -------------------------------------------------------

test.describe("ログイン中（FR-003 のハート、FR-014・C-024 の「追加」）", () => {
  test("ハートの最後の応答は、押しても残る。足したカード（番号 14）のハートも F4 のとおり動く", async ({ page }, testInfo) => {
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

  test("旅程表のある人は、足したカード（番号 14）の「追加」で旅程表に足せる（プルダウンは一覧の上に1つのまま）", async ({ page }, testInfo) => {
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
    await main(page)
      .getByRole("article", { name: nameOf(added), exact: true })
      .getByRole("button", { name: `${PLAN_TEXTS.add} ${nameOf(added)}`, exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/plans/${planId}\\?locale=ja$`));
    await expect(page.getByRole("status").filter({ hasText: PLAN_TEXTS.added })).toBeVisible();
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
