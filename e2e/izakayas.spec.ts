// 居酒屋の一覧（specs/004-izakaya の spec.md の US1、quickstart.md の 3「一覧」「写真の部品」、contracts/screens.md の「共通」「一覧」、
// contracts/http.md の R05・「一覧の画面の中の移動」・「入口の 0 番」、contracts/google.md の「写真の部品」「E2E の差し替え」、tasks.md T028）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts。window.__e2eGoogle に記録する）だけを使う
// - 店名・タグ名・タグの組・place_id は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET と SYNTHETIC_SEED_EXTRAS から読む（このファイルに値を書かない）
// - ログインはしない（ハートは US3）。合成のユーザー1のお気に入りは変えない
// - ボタンやリンクを押す前に、画面が動き出す（<html data-hydrated>）のを待つ（サイト内の移動を確かめるため）。JavaScript を止めた context だけは待たない
// - F9（specs/009-design-refresh の FR-011・FR-013・FR-014、SC-004、contracts/screens.md の 4、data-model.md の 5、tasks.md T020・T021）:
//   カードの中の順（店名のリンク → 写真の部品 → タグ → ハートと追加）、スマホで1列、写真の部品の枠の幅（180〜300px）、
//   部品を包むリンクが無く、上には色の無いカードの覆い（Issue #92）だけがあること、帰属の dark-scheme-color="white" と枠の color-scheme: dark。ハートと追加の順だけはログインして確かめる
// - F13（specs/013-izakaya-list-random の tasks.md T022）: 一覧の並びは、E2E のビルドの決まった種で混ぜた並び（e2e/helpers/list-seed.ts）。
//   絞った一覧は、絞った店の組を同じ種で混ぜた並び。動き出した後に URL へ種が書き込まれるので、URL は種を除いて比べる
import type { Browser, Page } from "@playwright/test";

import { groupTagsByCategory, TAG_CATEGORY_KEYS, TAG_CATEGORY_SEED } from "../app/lib/tag-categories.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { LISTED_IDS_BY_NUMBER, LISTED_IDS_SEEDED, searchWithoutRandom, seededOrder, waitForSeedWritten } from "./helpers/list-seed";
import { loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

// F20（specs/020-izakaya-list-toolbar）: 店名の欄はいつも開いている。「タグ」は開閉の欄。条件は件数の行で1つずつ外し、2つ以上なら「すべて解除」
const TEXTS: Record<Locale, Record<"nameLabel" | "tags" | "search" | "clearAll" | "photoAlt", string>> = {
  ja: {
    nameLabel: "店名でさがす",
    tags: "タグ",
    search: "検索",
    clearAll: "すべて解除",
    photoAlt: "居酒屋の写真",
  },
  en: {
    nameLabel: "Search by name",
    tags: "Tags",
    search: "Search",
    clearAll: "Clear all",
    photoAlt: "Izakaya photo",
  },
};

/** 条件の行の「{name}を外す」のリンク（F20） */
const removeLink = (page: Page, locale: Locale, name: string) =>
  page.getByTestId("izakaya-conditions").getByRole("link", { name: locale === "ja" ? `${name}を外す` : `Remove ${name}`, exact: true });

// ---- 合成データから決める期待の値 ------------------------------------------------------------

const DATASET = SYNTHETIC_SEED_DATASET;
/** 載せている店（一覧の並び。F13: 決まった種で混ぜた並び） */
const LISTED_IDS: number[] = [...LISTED_IDS_SEEDED];
const UNLISTED_IDS = SYNTHETIC_SEED_EXTRAS.filter((e) => e.hidden || e.placeId === null).map((e) => e.izakayaId);
/** 一覧を開いたときに出る、並びの先頭10件（F8 の段階表示。specs/008-izakaya-list-more の FR-001） */
const FIRST_PAGE_IDS = LISTED_IDS.slice(0, 10);
/** 全店を1ページに出す shown（F8。10 の倍数に切り上げた、載せている店の数以上の値） */
const SHOW_ALL = String(Math.ceil(LISTED_IDS.length / 10) * 10);

const nameOf = (id: number): string => DATASET.izakayas.find((i) => i.id === id)!.name;
const placeIdOf = (id: number): string => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.placeId!;
const tagNameOf = (tagId: number): string => DATASET.tags.find((t) => t.id === tagId)!.name;
const tagIdsOf = (id: number): number[] => DATASET.izakayaTags.filter((t) => t.izakayaId === id).map((t) => t.tagId);
const namesOf = (ids: number[]): string[] => ids.map(nameOf);
/** 載せている店のうち、指定したタグをすべて持つ店（絞った店の組を、決まった種で混ぜた並び。F13） */
const idsWithTags = (...tagIds: number[]): number[] => seededOrder(LISTED_IDS_BY_NUMBER.filter((id) => tagIds.every((t) => tagIdsOf(id).includes(t))));

// タグの確かめに使う2つ（合成データでは、タグ 1 が 5 店、タグ 2 が 8 店、両方を持つ店が 2 店）
const TAG_A = 1;
const TAG_B = 2;

// ---- 画面の部品 --------------------------------------------------------------------------------

const cards = (page: Page) => page.getByRole("article");
const cardHeadings = (page: Page) => page.getByRole("article").getByRole("heading", { level: 2 });
const nameSearch = (page: Page) => page.getByTestId("name-search");
const tagSearch = (page: Page) => page.getByTestId("tag-search");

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

function currentParams(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

async function expectCards(page: Page, ids: number[]): Promise<void> {
  await expect(cardHeadings(page)).toHaveText(namesOf(ids));
}

/** 店名の欄（F20 からいつも開いている）に語を入れて「検索」を押す */
async function searchByName(page: Page, locale: Locale, word: string): Promise<void> {
  await page.getByRole("textbox", { name: TEXTS[locale].nameLabel }).fill(word);
  await page.getByRole("button", { name: TEXTS[locale].search, exact: true }).click();
}

async function openTags(page: Page): Promise<void> {
  const details = tagSearch(page);
  if ((await details.getAttribute("open")) === null) await details.locator("summary").click();
}

// ---- 一覧 --------------------------------------------------------------------------------------

test.describe("一覧に出る店", () => {
  test("載せている店だけが種の並びで出る（非表示の店・place_id の無い店は出ない）", async ({ page }) => {
    // F8 から最初は10件なので、shown で全店を1ページに出して確かめる
    const response = await open(page, `/izakayas?locale=ja&shown=${SHOW_ALL}`);
    expect(response?.status()).toBe(200);
    await expectCards(page, LISTED_IDS);
    for (const id of UNLISTED_IDS) await expect(page.getByText(nameOf(id), { exact: true })).toHaveCount(0);
  });

  test("カードは見出し（h2）の中の店名が詳細へのリンクで、写真の場所とタグの一覧がある", async ({ page }) => {
    await open(page, "/izakayas?locale=ja");
    const first = cards(page).first();
    const heading = first.getByRole("heading", { level: 2 });
    await expect(heading).toHaveText(nameOf(LISTED_IDS[0]!));
    await expect(heading.getByRole("link")).toHaveAttribute("href", `/izakayas/${LISTED_IDS[0]}?locale=ja`);
    // article は見出しの id で名前が付く
    await expect(first).toHaveAccessibleName(nameOf(LISTED_IDS[0]!));
    await expect(first.getByTestId("place-photo")).toHaveAttribute("data-place-id", placeIdOf(LISTED_IDS[0]!));
    // タグは表示順の ul
    await expect(first.getByRole("list").getByRole("listitem")).toHaveText(tagIdsOf(LISTED_IDS[0]!).map(tagNameOf));
    // タグの無い店には、タグの一覧を出さない（最初の10件の中から選ぶ。F8）
    const noTags = FIRST_PAGE_IDS.find((id) => tagIdsOf(id).length === 0);
    if (noTags !== undefined) await expect(cards(page).filter({ hasText: nameOf(noTags) }).getByRole("list")).toHaveCount(0);
  });

  test("0 件のときは、カードも案内の文言も出ない", async ({ page }) => {
    await openList(page, [["q[name_cont]", "存在しない店名zzz"]]);
    await expect(cards(page)).toHaveCount(0);
    // 画面の本文（main）に、案内の文言（status・alert）も見出しも無い（ヘッダーの下の知らせの場所は main の外）
    const main = page.getByRole("main");
    await expect(main.getByRole("status")).toHaveCount(0);
    await expect(main.getByRole("alert")).toHaveCount(0);
    await expect(main.getByRole("heading")).toHaveCount(0);
    // 操作の列は残る
    await expect(nameSearch(page)).toBeVisible();
  });

  test("許可していないパラメータは無視する（q[s]・lat・lng・ほかの q[…]）", async ({ page }) => {
    const response = await open(page, "/izakayas?locale=ja&q[s]=name+desc&q[id_eq]=2&q[description_cont]=合成&foo=bar");
    expect(response?.status()).toBe(200);
    // 条件の無い一覧と同じ（並びの先頭10件。F8）
    await expectCards(page, FIRST_PAGE_IDS);
  });
});

test.describe("店名の検索", () => {
  const cases: { word: string; ids: number[]; note: string }[] = [
    { word: "いろは", ids: [1], note: "部分一致" },
    { word: "　いろは  ", ids: [1], note: "前後の空白（全角を含む）は除く" },
    { word: "100%", ids: [9], note: "% は文字どおり（100円 に当たらない）" },
    { word: "a_b", ids: [11], note: "_ は文字どおり（axb に当たらない）" },
    { word: "c\\d", ids: [13], note: "\\ は文字どおり（cd に当たらない）" },
    { word: "bar abc", ids: [15], note: "半角英字は大文字と小文字を区別しない" },
    { word: "ＡＢＣ", ids: [16], note: "全角英字は区別する（半角の Bar ABC に当たらない）" },
  ];
  for (const { word, ids, note } of cases) {
    test(`「${word}」: ${note}`, async ({ page }) => {
      await openList(page);
      await searchByName(page, "ja", word);
      await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.searchParams.has("q[name_cont]"));
      expect(currentParams(page).get("q[name_cont]")).toBe(word);
      await expectCards(page, ids);
      // 入力欄には、前後の空白を除いた語が入る
      await expect(page.getByRole("textbox", { name: TEXTS.ja.nameLabel })).toHaveValue(word.trim());
    });
  }

  test("半角の abc は全角の ＡＢＣ に当たらない（Bar ABC だけ）", async ({ page }) => {
    await openList(page, [["q[name_cont]", "abc"]]);
    await expectCards(page, [15]);
  });

  test("空の語で検索すると、全店（並びの先頭10件から。F8）", async ({ page }) => {
    await openList(page, [["q[name_cont]", "いろは"]]);
    await expectCards(page, [1]);
    await searchByName(page, "ja", "   ");
    await expectCards(page, FIRST_PAGE_IDS);
  });
});

test.describe("タグの絞り込み", () => {
  test("タグを押すと絞り込まれ、選んだタグには aria-current と印（アイコン）が付く。もう一度押すと外れる", async ({ page }) => {
    await openList(page);
    await openTags(page);
    const tagA = tagSearch(page).getByRole("link", { name: tagNameOf(TAG_A), exact: true });
    const tagB = tagSearch(page).getByRole("link", { name: tagNameOf(TAG_B), exact: true });
    await expect(tagA).not.toHaveAttribute("aria-current");
    await expect(tagA.locator("svg")).toHaveCount(0);

    await tagA.click();
    await expect(page).toHaveURL((url) => url.searchParams.getAll("q[tags_id_all][]").join(",") === String(TAG_A));
    await expectCards(page, idsWithTags(TAG_A));
    await expect(tagA).toHaveAttribute("aria-current", "true");
    await expect(tagA.locator("svg")).toHaveCount(1);
    await expect(tagB).not.toHaveAttribute("aria-current");

    // 2つ目は AND
    await tagB.click();
    await expect(page).toHaveURL((url) => url.searchParams.getAll("q[tags_id_all][]").join(",") === `${TAG_A},${TAG_B}`);
    await expectCards(page, idsWithTags(TAG_A, TAG_B));
    await expect(tagB).toHaveAttribute("aria-current", "true");

    // 選んだタグをもう一度押すと外れる
    await tagB.click();
    await expect(page).toHaveURL((url) => url.searchParams.getAll("q[tags_id_all][]").join(",") === String(TAG_A));
    await expectCards(page, idsWithTags(TAG_A));
    await expect(tagB).not.toHaveAttribute("aria-current");
    await expect(tagB.locator("svg")).toHaveCount(0);
  });

  test("店名とタグの組み合わせ", async ({ page }) => {
    await openList(page, [["q[tags_id_all][]", String(TAG_B)]]);
    await searchByName(page, "ja", "bar");
    await expectCards(page, [15]);
    expect(currentParams(page).getAll("q[tags_id_all][]")).toEqual([String(TAG_B)]);
    // タグを足しても店名は残る
    await openTags(page);
    await tagSearch(page).getByRole("link", { name: tagNameOf(TAG_A), exact: true }).click();
    await expect(cards(page)).toHaveCount(0);
    expect(currentParams(page).get("q[name_cont]")).toBe("bar");
  });

  test("タグの番号が数でない（abc）と 0 件。存在しない番号も 0 件", async ({ page }) => {
    await openList(page, [["q[tags_id_all][]", "abc"]]);
    await expect(cards(page)).toHaveCount(0);
    // 0 件でも、タグの欄にはすべてのタグが出る（FR-004。抜け道が条件を外すリンクだけにならない）。
    // 並びは見出しごと（C-054。見出しの順、見出しの中は表示順）
    await openTags(page);
    const categoryOf = (name: string) => TAG_CATEGORY_KEYS.find((key) => TAG_CATEGORY_SEED[key].includes(name.trim())) ?? null;
    const grouped = groupTagsByCategory(DATASET.tags.map((tag) => ({ name: tag.name, category: categoryOf(tag.name) })));
    await expect(tagSearch(page).getByRole("link")).toHaveText(grouped.flatMap((group) => group.tags.map((tag) => tag.name)));
    await openList(page, [["q[tags_id_all][]", "999999"]]);
    await expect(cards(page)).toHaveCount(0);
  });

  test("選んだタグは件数の行に出て、そのタグを外すと店名と言語が残る（F20 で「絞り込み解除」を置き換えた）", async ({ page }) => {
    await openList(page, [["q[name_cont]", "架空酒場"]]);
    await expect(removeLink(page, "ja", tagNameOf(TAG_B))).toHaveCount(0);

    await openTags(page);
    await tagSearch(page).getByRole("link", { name: tagNameOf(TAG_B), exact: true }).click();
    await expectCards(page, idsWithTags(TAG_B));
    await expect(removeLink(page, "ja", tagNameOf(TAG_B))).toBeVisible();

    await removeLink(page, "ja", tagNameOf(TAG_B)).click();
    // 店名「架空酒場」はどの店にも当たるので、全店の並びの先頭10件（F8）
    await expectCards(page, FIRST_PAGE_IDS);
    await expect(removeLink(page, "ja", tagNameOf(TAG_B))).toHaveCount(0);
    expect(currentParams(page).getAll("q[tags_id_all][]")).toEqual([]);
    expect(currentParams(page).get("q[name_cont]")).toBe("架空酒場");
    expect(currentParams(page).get("locale")).toBe("ja");
  });

  test("店名を外すと、タグと言語が残り、入力欄が空になる（F20 で「検索解除」を置き換えた）", async ({ page }) => {
    await openList(page, [
      ["q[name_cont]", "架空酒場"],
      ["q[tags_id_all][]", String(TAG_B)],
    ]);
    const input = page.getByRole("textbox", { name: TEXTS.ja.nameLabel });
    await expect(input).toHaveValue("架空酒場");

    await removeLink(page, "ja", "架空酒場").click();
    await expect(page).toHaveURL((url) => !url.searchParams.has("q[name_cont]"));
    expect(currentParams(page).getAll("q[tags_id_all][]")).toEqual([String(TAG_B)]);
    expect(currentParams(page).get("locale")).toBe("ja");
    await expect(input).toHaveValue("");
    await expectCards(page, idsWithTags(TAG_B));
  });
});

test.describe("欄の開閉", () => {
  test("店名の欄はいつも開いている。「タグ」の欄は一覧の中の移動で開いたまま。読み直すと閉じる", async ({ page }) => {
    await openList(page);
    const tags = tagSearch(page);
    await expect(page.getByRole("textbox", { name: TEXTS.ja.nameLabel })).toBeVisible();
    await expect(tags).not.toHaveAttribute("open");
    await expect(tags.locator("summary")).toContainText(TEXTS.ja.tags);

    await tags.locator("summary").click();
    await expect(tags).toHaveAttribute("open", "");

    // 条件を変えて移っても（サイト内の移動）、開いたまま
    await tags.getByRole("link", { name: tagNameOf(TAG_A), exact: true }).click();
    await expectCards(page, idsWithTags(TAG_A));
    await expect(tags).toHaveAttribute("open", "");

    // もう一度押すと閉じる
    await tags.locator("summary").click();
    await expect(tags).not.toHaveAttribute("open");
    await tags.locator("summary").click();

    // 読み直すと閉じている
    await page.reload();
    await waitForHydration(page);
    await expect(tags).not.toHaveAttribute("open");
  });

  test("JavaScript を止めても、店名のフォームが送れ、「タグ」の <details> が開閉でき、条件を外せる", async ({ browser, baseURL }) => {
    const context = await newContext(browser, baseURL!, false);
    const page = await context.newPage();
    try {
      const response = await page.goto("/izakayas?locale=ja");
      expect(response?.status()).toBe(200);
      // 最初は並びの先頭10件（F8）
      await expect(cards(page)).toHaveCount(FIRST_PAGE_IDS.length);

      await page.getByRole("textbox", { name: TEXTS.ja.nameLabel }).fill("いろは");
      await page.getByRole("button", { name: TEXTS.ja.search, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.searchParams.get("q[name_cont]") === "いろは");
      expect(currentParams(page).get("locale")).toBe("ja");
      await expect(cardHeadings(page)).toHaveText([nameOf(1)]);

      // タグのリンクは、JavaScript が無くても、ふつうのリンクとして動く（ページを読み直す）
      const tags = tagSearch(page);
      await expect(tags).not.toHaveAttribute("open");
      await tags.locator("summary").click();
      await expect(tags).toHaveAttribute("open", "");
      await tags.getByRole("link", { name: tagNameOf(TAG_B), exact: true }).click();
      await expect(page).toHaveURL((url) => url.searchParams.getAll("q[tags_id_all][]").join(",") === String(TAG_B));
      // 店名「いろは」とタグ B の両方に当たるのは店 1 だけ
      await expectCards(page, [1]);

      // 「すべて解除」も、ふつうのリンクとして動く
      await page.getByRole("link", { name: TEXTS.ja.clearAll, exact: true }).click();
      await expect(page).toHaveURL((url) => !url.searchParams.has("q[name_cont]") && url.searchParams.getAll("q[tags_id_all][]").length === 0);
      await expect(cards(page)).toHaveCount(FIRST_PAGE_IDS.length);
    } finally {
      await context.close();
    }
  });
});

/** 別の context（外部への通信は止める）。JavaScript を止めた画面の確かめに使う */
async function newContext(browser: Browser, baseURL: string, javaScriptEnabled: boolean) {
  const context = await browser.newContext({ baseURL, javaScriptEnabled });
  await context.route(
    (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
    (route) => route.abort("blockedbyclient"),
  );
  return context;
}

test.describe("英語の画面", () => {
  test("文言が英語で、店名とタグ名に lang=ja が付き、移動しても locale=en が残る", async ({ page }) => {
    await openList(page, [], "en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("textbox", { name: TEXTS.en.nameLabel })).toBeVisible();
    await expect(tagSearch(page).locator("summary")).toContainText(TEXTS.en.tags);

    // 店名とタグ名の要素に lang=ja（カード）
    const first = cards(page).first();
    await expect(first.getByRole("heading", { level: 2 }).getByRole("link")).toHaveAttribute("lang", "ja");
    await expect(first.getByRole("heading", { level: 2 }).getByRole("link")).toHaveAttribute("href", `/izakayas/${LISTED_IDS[0]}?locale=en`);
    await expect(first.getByRole("listitem").first()).toHaveAttribute("lang", "ja");

    // タグの欄のタグ名にも lang=ja
    await openTags(page);
    const tagA = tagSearch(page).getByRole("link", { name: tagNameOf(TAG_A), exact: true });
    await expect(tagA).toHaveAttribute("lang", "ja");

    // 移動で locale=en が残る
    await tagA.click();
    await expect(page).toHaveURL((url) => url.searchParams.get("locale") === "en" && url.searchParams.getAll("q[tags_id_all][]").length === 1);
    await expectCards(page, idsWithTags(TAG_A));
    await searchByName(page, "en", "bar");
    await expect(page).toHaveURL((url) => url.searchParams.get("locale") === "en" && url.searchParams.get("q[name_cont]") === "bar");
    expect(currentParams(page).getAll("q[tags_id_all][]")).toEqual([String(TAG_A)]);
    await expect(removeLink(page, "en", tagNameOf(TAG_A))).toHaveAttribute("href", /locale=en/);
    await expect(removeLink(page, "en", "bar")).toHaveAttribute("href", /locale=en/);
    await expect(page.getByRole("link", { name: TEXTS.en.clearAll, exact: true })).toHaveAttribute("href", /locale=en/);
  });

  test("日本語の画面では、店名とタグ名に lang を付けない", async ({ page }) => {
    await openList(page);
    await expect(cards(page).first().locator("[lang]")).toHaveCount(0);
    await openTags(page);
    await expect(tagSearch(page).locator("[lang]")).toHaveCount(0);
  });
});

// ---- 写真の部品 --------------------------------------------------------------------------------

/** 偽の Google が記録した、作った写真の要素の place_id */
function placeElements(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __e2eGoogle: { placeElements: string[] } }).__e2eGoogle.placeElements.slice());
}

/** 1 つ以上できて、増えなくなる（読み込みの Promise と要素の組み立てが終わる）まで待ち、その数を返す */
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

test.describe("写真の部品: スマホ（390×844）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("開いた直後に作る写真の要素は 1 以上 4 以下（全店では作らない）。スクロールで増える", async ({ page }) => {
    await openList(page);
    const initial = await settledPlaceElements(page);
    expect(initial.length).toBeGreaterThanOrEqual(1);
    expect(initial.length).toBeLessThanOrEqual(4);
    expect(initial.length).toBeLessThan(LISTED_IDS.length);
    // 画面の上にある最初の店の要素は作られている
    expect(initial).toContain(placeIdOf(LISTED_IDS[0]!));

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect.poll(async () => (await placeElements(page)).length).toBeGreaterThan(initial.length);
    // 同じ店の要素を 2 回作らない
    const all = await placeElements(page);
    expect(new Set(all).size).toBe(all.length);
  });

  test("F9: 作った写真の部品の帰属に dark-scheme-color=\"white\" があり、部品の枠は color-scheme: dark（数はスマホ 4 以下のまま）", async ({ page }) => {
    await openList(page);
    const initial = await settledPlaceElements(page);
    expect(initial.length).toBeLessThanOrEqual(4);
    await expectDarkPhotoParts(page, "gmp-place-details-compact");
  });
});

test.describe("写真の部品: パソコン（1280×800）", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("開いた直後に作る写真の要素は 1 以上 12 以下。条件を変えても、残った店の要素は作り直さない", async ({ page }) => {
    await openList(page);
    const initial = await settledPlaceElements(page);
    expect(initial.length).toBeGreaterThanOrEqual(1);
    expect(initial.length).toBeLessThanOrEqual(12);

    // 最初の店の要素に印を付ける（作り直されたら消える）
    const firstId = LISTED_IDS[0]!;
    // 最初の店を残す条件: 最初の店が持つタグ（F13: 並びは種で決まるので、タグは最初の店から選ぶ）
    const keepTag = tagIdsOf(firstId)[0];
    expect(keepTag, "並びの最初の店にタグがある").toBeDefined();
    await page.evaluate((placeId) => {
      const element = document.querySelector(`[data-testid="place-photo"][data-place-id="${placeId}"] gmp-place-details-compact`);
      (element as unknown as { __mark?: number }).__mark = 1;
    }, placeIdOf(firstId));

    // 最初の店を残す条件に変える（サイト内の移動）
    await openTags(page);
    await tagSearch(page).getByRole("link", { name: tagNameOf(keepTag!), exact: true }).click();
    await expectCards(page, idsWithTags(keepTag!));
    expect(idsWithTags(keepTag!)).toContain(firstId);
    const after = await settledPlaceElements(page);
    expect(after.slice(0, initial.length)).toEqual(initial);
    expect(new Set(after).size).toBe(after.length);
    const mark = await page.evaluate(
      (placeId) =>
        (document.querySelector(`[data-testid="place-photo"][data-place-id="${placeId}"] gmp-place-details-compact`) as unknown as { __mark?: number } | null)?.__mark,
      placeIdOf(firstId),
    );
    expect(mark).toBe(1);
  });

  test("写真の要素の中に gmp-place-name・lightbox-preferred が無く、写真の要素は <a> の中に無い", async ({ page }) => {
    await openList(page);
    await settledPlaceElements(page);
    const compact = page.locator("gmp-place-details-compact");
    expect(await compact.count()).toBeGreaterThan(0);
    await expect(page.locator("gmp-place-name")).toHaveCount(0);
    await expect(page.locator("gmp-place-media[lightbox-preferred]")).toHaveCount(0);
    await expect(page.locator("gmp-place-media").first()).toBeAttached();
    await expect(page.locator("a gmp-place-details-compact")).toHaveCount(0);
    await expect(page.locator("a:has(gmp-place-details-compact)")).toHaveCount(0);
    // 要素は、自分の place_id を子の place-request に持つ
    await expect(compact.first().locator("gmp-place-details-place-request")).toHaveAttribute("place", placeIdOf(LISTED_IDS[0]!));
    // 正常なときは、代替の画像を出さない
    await expect(page.getByRole("img", { name: TEXTS.ja.photoAlt })).toHaveCount(0);
  });

  test("F9: 作った写真の部品の帰属に dark-scheme-color=\"white\" があり、部品の枠は color-scheme: dark（数はパソコン 12 以下のまま）", async ({ page }) => {
    await openList(page);
    const initial = await settledPlaceElements(page);
    expect(initial.length).toBeLessThanOrEqual(12);
    await expectDarkPhotoParts(page, "gmp-place-details-compact");
  });

  test("読み込みに失敗すると（e2e.google=fail）、代替の画像が出て、詳細へのリンクになる", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("e2e.google", "fail"));
    await openList(page);
    const first = cards(page).first();
    const image = first.getByRole("img", { name: TEXTS.ja.photoAlt });
    await expect(image).toBeVisible();
    await expect(first.getByRole("link", { name: TEXTS.ja.photoAlt })).toHaveAttribute("href", `/izakayas/${LISTED_IDS[0]}?locale=ja`);
    expect(await placeElements(page)).toEqual([]);
    // 店名・タグは使える
    await expect(first.getByRole("heading", { level: 2 })).toHaveText(nameOf(LISTED_IDS[0]!));
  });

  test("部品がエラーを返すと（e2e.google=photo-error）、代替の画像に替わる", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("e2e.google", "photo-error"));
    await openList(page);
    const first = cards(page).first();
    await expect(first.getByRole("img", { name: TEXTS.ja.photoAlt })).toBeVisible();
    await expect(first.getByRole("link", { name: TEXTS.ja.photoAlt })).toHaveAttribute("href", `/izakayas/${LISTED_IDS[0]}?locale=ja`);
    expect((await placeElements(page)).length).toBeGreaterThan(0);
  });
});

/**
 * 作った写真の部品（tag）の全部で、帰属（gmp-place-attribution）に dark-scheme-color="white" があり、部品の枠（部品の親）の color-scheme が dark
 * （F9。data-model.md の 5、docs/design.md の 7、FR-014）
 */
async function expectDarkPhotoParts(page: Page, tag: "gmp-place-details-compact" | "gmp-place-details"): Promise<void> {
  const parts = await page.evaluate((name) => {
    return [...document.querySelectorAll(name)].map((element) => ({
      attributions: [...element.querySelectorAll("gmp-place-attribution")].map((a) => a.getAttribute("dark-scheme-color")),
      frameScheme: element.parentElement === null ? null : getComputedStyle(element.parentElement).colorScheme,
    }));
  }, tag);
  expect(parts.length).toBeGreaterThan(0);
  for (const part of parts) {
    expect(part.attributions).toEqual(["white"]);
    expect(part.frameScheme).toBe("dark");
  }
}

/**
 * 写真の部品（最初の1つ）の枠（部品の親）の幅と、包むリンクが無いこと、部品の上に出ているのがカードの覆い（Issue #92。押すと詳細へ）だけで、
 * 覆いは色も不透明度も持たない（帰属を隠さない・薄めない）ことを測る（部品を画面の真ん中に入れてから）
 */
async function measurePhotoFrame(page: Page, tag: "gmp-place-details-compact" | "gmp-place-details") {
  const part = page.locator(tag).first();
  await expect(part).toBeAttached();
  await part.evaluate((element) => element.scrollIntoView({ block: "center" }));
  return part.evaluate((element) => {
    const frame = element.parentElement!;
    const frameBox = frame.getBoundingClientRect();
    const partBox = element.getBoundingClientRect();
    // 枠の真ん中に出ている要素は、枠の中のもの（枠・部品・部品の子。外の要素が重なっていない）
    const atFrame = document.elementFromPoint(frameBox.left + frameBox.width / 2, frameBox.top + frameBox.height / 2);
    // 部品の真ん中に出ている要素は、部品かその子
    const box = partBox.width > 0 && partBox.height > 0 ? partBox : frameBox;
    const atPart = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    const isCover = (node: Element | null) => node instanceof HTMLElement && node.dataset.cardCover !== undefined;
    const cover = atPart instanceof HTMLElement && isCover(atPart) ? atPart : null;
    const style = cover === null ? null : getComputedStyle(cover);
    return {
      width: frameBox.width,
      // 枠の真ん中・部品の真ん中に出ている要素は、カードの覆い（同じ入れ物の中。外の要素は重なっていない）
      frameCenterIsCover: isCover(atFrame) && atFrame!.parentElement!.contains(frame),
      partCenterIsCover: cover !== null && cover.parentElement!.contains(element),
      coverPlain:
        style !== null &&
        style.backgroundColor === "rgba(0, 0, 0, 0)" &&
        style.backgroundImage === "none" &&
        style.opacity === "1" &&
        style.backdropFilter === "none" &&
        cover!.getAttribute("aria-hidden") === "true",
      insideLink: element.closest("a") !== null,
    };
  });
}

// ---- カードの形（F9。contracts/screens.md の 4） --------------------------------------------------

for (const viewport of [
  { name: "スマホ", width: 390, height: 844 },
  { name: "パソコン", width: 1280, height: 800 },
] as const) {
  test.describe(`F9 カードの形: ${viewport.name}（${viewport.width}×${viewport.height}）`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("写真の部品の枠の幅が 180〜300px。部品はリンクに包まれず、上に出ているのは色の無いカードの覆いだけ（Issue #92）", async ({ page }) => {
      await openList(page);
      await settledPlaceElements(page);
      const frame = await measurePhotoFrame(page, "gmp-place-details-compact");
      expect(frame.width).toBeGreaterThanOrEqual(180);
      expect(frame.width).toBeLessThanOrEqual(300);
      expect(frame.insideLink).toBe(false);
      expect(frame.frameCenterIsCover).toBe(true);
      expect(frame.partCenterIsCover).toBe(true);
      expect(frame.coverPlain).toBe(true);
      await expect(page.locator("a:has(gmp-place-details-compact)")).toHaveCount(0);
    });

    test("ログイン中のカードの中の順は、店名のリンク → 写真の部品 → タグ → ハートと追加", async ({ page }, testInfo) => {
      await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のカードの形の利用者" });
      await open(page, "/", { locale: "ja" });
      await loginViaNav(page, "ja");
      await openList(page);
      // タグのある最初の店のカード
      const id = FIRST_PAGE_IDS.find((i) => tagIdsOf(i).length > 0)!;
      const card = cards(page).filter({ has: page.getByRole("heading", { level: 2, name: nameOf(id), exact: true }) });
      await expect(card).toHaveCount(1);
      await expect(card.getByRole("button", { name: "お気に入り", exact: true })).toBeVisible();
      const order = await card.evaluate((article) => {
        const before = (a: Element | null, b: Element | null) => a !== null && b !== null && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        const nameLink = article.querySelector("h2 a");
        const photo = article.querySelector('[data-testid="place-photo"]');
        const tags = article.querySelector("ul");
        // ハートと追加（カードの中のボタン・選ぶ欄・フォーム）は、どれもタグの後
        const actions = [...article.querySelectorAll("button, select, form")];
        return {
          nameBeforePhoto: before(nameLink, photo),
          photoBeforeTags: before(photo, tags),
          actions: actions.length,
          actionsAfterTags: actions.every((action) => before(tags, action)),
        };
      });
      expect(order.nameBeforePhoto).toBe(true);
      expect(order.photoBeforeTags).toBe(true);
      expect(order.actions).toBeGreaterThan(0);
      expect(order.actionsAfterTags).toBe(true);
    });
  });
}

test.describe("F9 カードの並び: スマホ（390×844）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("カードは1列（左の端がそろい、上から下へ並ぶ）", async ({ page }) => {
    await openList(page);
    const boxes = await cards(page).evaluateAll((articles) => articles.slice(0, 3).map((a) => a.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, bottom: r.bottom })));
    expect(boxes.length).toBe(3);
    for (let i = 1; i < boxes.length; i += 1) {
      expect(Math.abs(boxes[i]!.x - boxes[0]!.x)).toBeLessThanOrEqual(1);
      expect(boxes[i]!.y).toBeGreaterThanOrEqual(boxes[i - 1]!.bottom);
    }
  });
});

// ---- 入口の 0 番 -------------------------------------------------------------------------------

test.describe("URL の座標を外す（入口の 0 番。C-015）", () => {
  test("/izakayas/?lat=1&lng=2&locale=en は、lat・lng の無い URL に移る（http://localhost のまま）", async ({ page, baseURL }) => {
    const response = await page.goto("/izakayas/?lat=1&lng=2&locale=en");
    expect(response?.status()).toBe(200);
    const url = new URL(page.url());
    expect(url.protocol).toBe("http:");
    expect(url.hostname).toBe("localhost");
    expect(url.origin).toBe(new URL(baseURL!).origin);
    expect(url.pathname).toBe("/izakayas/");
    // 動き出した後に種が書き込まれることがあるので、種を除いて比べる（F13）
    expect(searchWithoutRandom(url.search)).toBe("?locale=en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });

  test("ほかのクエリは元の文字のまま残る（302 の Location）", async ({ request }) => {
    const response = await request.get("/izakayas?q%5Bname_cont%5D=a+b&lat=1&lng=2", { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    expect(new URL(response.headers().location!, "http://localhost").search).toBe("?q%5Bname_cont%5D=a+b");
  });
});
