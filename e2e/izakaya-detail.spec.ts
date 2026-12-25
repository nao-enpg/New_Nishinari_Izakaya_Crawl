// 居酒屋の詳細（specs/004-izakaya の spec.md の US2、quickstart.md の 3「詳細」、contracts/http.md の R06・R07、contracts/screens.md の「共通」「詳細」、
// contracts/google.md の「写真の部品」「E2E の差し替え」、research.md R-08・S-09、tasks.md T035）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts。window.__e2eGoogle に記録する）だけを使う
// - 店名・タグ名・紹介文・place_id は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET と SYNTHETIC_SEED_EXTRAS から読む（このファイルに値を書かない）
// - ログインはしない（未ログインの詳細には、お気に入りも旅程表への追加も無い。ログイン中の「旅程表に追加」は F15 の e2e/plan-add.spec.ts）。合成のユーザー1のお気に入りは変えない
// - リンクを押す前に、画面が動き出す（<html data-hydrated>）のを待つ
// - F9（specs/009-design-refresh の FR-012・FR-014、contracts/screens.md の 5、tasks.md T020）: 順（店名とタグ → 写真の部品 → 3つのリンク〈1行ずつ〉→ 紹介文）と、
//   写真の部品の枠の幅（250〜400px。390px と 1280px の幅）、部品を包むリンクや上に重なる要素が無いこと
// - #64（#53 の1件目）: 自前の「Googleマップで見る」は出さない（写真の部品が地図で開く導線を出す）。順は、店名とタグ → 写真の部品 → 紹介文 →
//   行き方を調べる → YouTube。ボタンは2つ（TEXTS の googleMap は、出ないことの確かめに使う）
// - F23（specs/023-izakaya-reviews の contracts/screens.md の 1・2、research.md R-14、tasks.md T047）: 2つのボタンは、店名とタグのすぐ下の丸いボタンの列の
//   「経路検索」「動画検索」（横に並ぶ。読み上げの名前の後ろに見えない文字「（新しいタブで開きます）」）になった。順は、店名とタグ → 丸いボタンの列 → 写真の部品 →
//   紹介文 → クチコミの節。確かめる中身は今のまま、名前と置き場所だけを直した。クチコミの節の <ol> と <article> は、タグの <ul> と一覧のカードと分けて探す
import type { Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { LISTED_IDS_SEEDED } from "./helpers/list-seed";
import { waitForHydration } from "./helpers/login";

const TEXTS: Record<Locale, Record<"googleMap" | "directions" | "youtube" | "photoAlt" | "notFoundTitle" | "backToTop" | "siteName" | "newTab", string>> = {
  ja: {
    googleMap: "Google Mapで見る",
    directions: "経路検索",
    youtube: "動画検索",
    photoAlt: "居酒屋の写真",
    notFoundTitle: "ページが見つかりません",
    backToTop: "トップへ戻る",
    siteName: "西成泥酔旅行",
    newTab: "（新しいタブで開きます）",
  },
  en: {
    googleMap: "View on Google Map",
    directions: "Route",
    youtube: "YouTube",
    photoAlt: "Izakaya photo",
    notFoundTitle: "Page not found",
    backToTop: "Back to top",
    siteName: "Nishinari Izakaya Crawl",
    newTab: "(opens in a new tab)",
  },
};

// ---- 合成データから決める期待の値 ------------------------------------------------------------

const DATASET = SYNTHETIC_SEED_DATASET;
const EXTRAS = SYNTHETIC_SEED_EXTRAS;
const UNLISTED = EXTRAS.filter((e) => e.hidden || e.placeId === null);
const HIDDEN_ID = EXTRAS.find((e) => e.hidden)!.izakayaId;
const NO_PLACE_ID_ID = EXTRAS.find((e) => e.placeId === null)!.izakayaId;
const LISTED_IDS = EXTRAS.filter((e) => !e.hidden && e.placeId !== null)
  .map((e) => e.izakayaId)
  .sort((a, b) => a - b);

const shopOf = (id: number) => DATASET.izakayas.find((i) => i.id === id)!;
const placeIdOf = (id: number): string => EXTRAS.find((e) => e.izakayaId === id)!.placeId!;
const tagNamesOf = (id: number): string[] =>
  DATASET.izakayaTags
    .filter((t) => t.izakayaId === id)
    .map((t) => DATASET.tags.find((tag) => tag.id === t.tagId)!)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    .map((tag) => tag.name);

/** 紹介文のある店（タグを 2 つ以上もつ）と、紹介文の無い店（NULL の店）。載せている店から選ぶ */
const WITH_DESCRIPTION_ID = LISTED_IDS.find((id) => shopOf(id).description !== null && tagNamesOf(id).length >= 2)!;
const WITHOUT_DESCRIPTION_ID = LISTED_IDS.find((id) => shopOf(id).description === null)!;
/** 改行と HTML の記号を含む紹介文の店（改行を保ち、HTML として解釈しないことの確かめに使う） */
const MULTILINE_DESCRIPTION_ID = LISTED_IDS.find((id) => /\n/.test(shopOf(id).description ?? "") && /</.test(shopOf(id).description ?? ""))!;
/** 店名に区切りの文字（% や \）を含む店。ボタンの URL のエンコードの確かめに使う */
const SPECIAL_NAME_ID = LISTED_IDS.find((id) => /[%\\]/.test(shopOf(id).name))!;

// ---- 画面の部品 --------------------------------------------------------------------------------

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const description = (page: Page) => page.getByTestId("shop-description");
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 新しいタブで開くリンクの読み上げの名前（名前の後ろに見えない文字「（新しいタブで開きます）」。F23） */
const newTabName = (locale: Locale, label: string) => new RegExp(`^${escapeRegExp(label)}\\s?${escapeRegExp(TEXTS[locale].newTab)}$`);
const buttons = (page: Page, locale: Locale) => ({
  directions: page.getByRole("link", { name: newTabName(locale, TEXTS[locale].directions) }),
  youtube: page.getByRole("link", { name: newTabName(locale, TEXTS[locale].youtube) }),
});
/** タグの一覧（<ul>。クチコミの節の一覧は <ol> なので含めない。F23） */
const tagList = (page: Page) => page.getByRole("main").locator("ul");

function detailPath(id: number | string): string {
  return `/izakayas/${id}`;
}

/** 詳細を開き、画面が動き出すのを待つ */
async function openDetail(page: Page, id: number | string, locale: Locale = "ja"): Promise<void> {
  const response = await open(page, detailPath(id), { locale });
  expect(response?.status()).toBe(200);
  await waitForHydration(page);
}

async function expectNewTabLink(link: Locator): Promise<void> {
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
}

/** 404 のエラーページ（表示中の言語。サイトの枠の中。フッターは無い） */
async function expectNotFoundPage(page: Page, locale: Locale): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
  await expect(heading(page)).toHaveText(TEXTS[locale].notFoundTitle);
  await expect(page.getByRole("banner").getByRole("link", { name: TEXTS[locale].siteName, exact: true })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("link", { name: TEXTS[locale].backToTop, exact: true })).toHaveAttribute(
    "href",
    `/?locale=${locale}`,
  );
}

function placeElements(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __e2eGoogle: { placeElements: string[] } }).__e2eGoogle.placeElements.slice());
}

// ---- 一覧から詳細へ ----------------------------------------------------------------------------

test.describe("一覧の店名から詳細へ移る", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`店名のリンクを押すと、その店の詳細に移り、言語が残る（${locale}）`, async ({ page }) => {
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      const id = WITH_DESCRIPTION_ID;
      // その店は、一覧の最初の10件のカードに出る（F13: 一覧は E2E のビルドの決まった種で混ぜた並び）
      expect(LISTED_IDS_SEEDED.slice(0, 10)).toContain(id);
      await page.getByRole("article").getByRole("heading", { level: 2 }).getByRole("link", { name: shopOf(id).name, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === detailPath(id) && url.searchParams.get("locale") === locale);
      await expect(heading(page)).toHaveText(shopOf(id).name);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
    });
  }
});

// ---- 詳細の中身 --------------------------------------------------------------------------------

test.describe("詳細の中身（日本語）", () => {
  test("見出し（h1）は自前の店名。写真の場所に place_id。紹介文。1つの店だけを出す", async ({ page }) => {
    const id = WITH_DESCRIPTION_ID;
    await openDetail(page, id);
    await expect(heading(page)).toHaveCount(1);
    await expect(heading(page)).toHaveText(shopOf(id).name);
    // 店名は日本語の画面では lang を付けない
    await expect(heading(page)).not.toHaveAttribute("lang");
    await expect(page.getByTestId("place-photo")).toHaveCount(1);
    await expect(page.getByTestId("place-photo")).toHaveAttribute("data-place-id", placeIdOf(id));
    await expect(description(page)).toHaveText(shopOf(id).description!);
    // 一覧のカード（article）は出さない（クチコミの節の <article> は除く。F23）
    await expect(page.getByRole("article").filter({ hasNot: page.locator("time") })).toHaveCount(0);
  });

  test("タグは表示順の ul", async ({ page }) => {
    const id = WITH_DESCRIPTION_ID;
    await openDetail(page, id);
    const list = tagList(page);
    await expect(list.getByRole("listitem")).toHaveText(tagNamesOf(id));
  });

  test("タグの無い店には、タグの一覧を出さない", async ({ page }) => {
    const noTags = LISTED_IDS.find((id) => tagNamesOf(id).length === 0);
    test.skip(noTags === undefined, "合成データにタグの無い載せている店が無い");
    await openDetail(page, noTags!);
    await expect(tagList(page)).toHaveCount(0);
  });

  test("2つのボタンはリンクで、新しいタブで開き、opener を渡さない。URL の形は行き方・YouTube。「Googleマップで見る」は無い", async ({ page }) => {
    const id = WITH_DESCRIPTION_ID;
    const { name } = shopOf(id);
    await openDetail(page, id);
    const links = buttons(page, "ja");
    for (const link of Object.values(links)) await expectNewTabLink(link);
    // #64: 自前の「Googleマップで見る」と、Google マップの検索の URL へのリンクは出さない
    await expect(page.getByRole("link", { name: TEXTS.ja.googleMap, exact: true })).toHaveCount(0);
    await expect(page.locator('main a[href^="https://www.google.com/maps/search/"]')).toHaveCount(0);
    await expect(page.getByRole("main").locator('a[target="_blank"]')).toHaveCount(2);

    const dir = new URL((await links.directions.getAttribute("href"))!);
    expect(dir.origin + dir.pathname).toBe("https://www.google.com/maps/dir/");
    expect(dir.searchParams.get("api")).toBe("1");
    expect(dir.searchParams.get("destination")).toBe(name);
    expect(dir.searchParams.get("destination_place_id")).toBe(placeIdOf(id));
    // 出発は指定しない（利用者の現在地。座標を使わない）
    expect(dir.searchParams.has("origin")).toBe(false);

    const yt = new URL((await links.youtube.getAttribute("href"))!);
    expect(yt.origin + yt.pathname).toBe("https://www.youtube.com/results");
    expect(yt.searchParams.get("search_query")).toBe(`西成 ${name}`);

    // どのリンクにも座標を入れない
    for (const link of Object.values(links)) expect(await link.getAttribute("href")).not.toMatch(/lat|lng/);
  });

  test("店名に % や \\ を含む店でも、ボタンの URL の値は店名のまま読み戻せる（エンコード）", async ({ page }) => {
    const id = SPECIAL_NAME_ID;
    await openDetail(page, id);
    const links = buttons(page, "ja");
    const dir = new URL((await links.directions.getAttribute("href"))!);
    expect(dir.searchParams.get("destination")).toBe(shopOf(id).name);
    expect(dir.searchParams.get("destination_place_id")).toBe(placeIdOf(id));
    expect(dir.hash).toBe("");
    const yt = new URL((await links.youtube.getAttribute("href"))!);
    expect(yt.searchParams.get("search_query")).toBe(`西成 ${shopOf(id).name}`);
  });

  test("未ログインでは、お気に入りと旅程表への追加は無い（ボタン・フォーム・ハートが無い。F15 の S-02 の B）", async ({ page }) => {
    await openDetail(page, WITH_DESCRIPTION_ID);
    const main = page.getByRole("main");
    // 本文の中のボタンは「チェックイン」だけ（未ログインで押すと「ログインが必要です」のシートを開く。2026-12-25 Nao。差分台帳 A-012）
    await expect(main.getByRole("button")).toHaveCount(1);
    await expect(main.getByTestId("checkin").getByRole("button", { name: "チェックイン", exact: true })).toBeVisible();
    await expect(main.locator("form")).toHaveCount(0);
    await expect(main.locator("[aria-pressed]")).toHaveCount(0);
    // 本文の中だけを見る（画面の下のナビの「旅程表」は、F9 の共通のナビで、追加の操作ではない）
    await expect(main.getByRole("link", { name: /お気に入り|旅程|Favorite|Plan/ })).toHaveCount(0);
    // フッターは無い（F1）
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
  });

  test("写真の部品は、画面に入ると作られ、<a> の中に入らない。代替の画像は出さない", async ({ page }) => {
    const id = WITH_DESCRIPTION_ID;
    await openDetail(page, id);
    await expect.poll(async () => (await placeElements(page)).length).toBe(1);
    expect(await placeElements(page)).toEqual([placeIdOf(id)]);
    // 詳細は詳しい版（F6）。Compact は使わない
    await expect(page.locator("gmp-place-details")).toHaveCount(1);
    await expect(page.locator("gmp-place-details-compact")).toHaveCount(0);
    await expect(page.locator("a gmp-place-details")).toHaveCount(0);
    await expect(page.locator("gmp-place-name")).toHaveCount(0);
    await expect(page.locator("gmp-place-media[lightbox-preferred]")).toHaveCount(0);
    await expect(page.getByRole("img", { name: TEXTS.ja.photoAlt })).toHaveCount(0);
  });
});

// ---- 紹介文 ------------------------------------------------------------------------------------

test.describe("紹介文", () => {
  test("改行を保つ表示（white-space: pre-line）で、文字のまま出る。HTML として解釈しない（子の要素が無い）", async ({ page }) => {
    const id = MULTILINE_DESCRIPTION_ID;
    expect(id, "改行と < を含む紹介文の店が合成データに無い").toBeDefined();
    await openDetail(page, id);
    const element = description(page);
    await expect(element).toHaveCSS("white-space", "pre-line");
    // 文字のまま（子の要素を持たない。<b> も文字として出る）
    expect(await element.evaluate((node) => node.children.length)).toBe(0);
    expect(await element.evaluate((node) => node.textContent)).toBe(shopOf(id).description);
    // 表示の上でも改行が保たれる（innerText は描画の結果の改行を返す）
    const lines = (await element.evaluate((node) => (node as HTMLElement).innerText)).split("\n");
    expect(lines).toEqual(shopOf(id).description!.split("\n"));
  });

  test("紹介文の無い店では、紹介文の要素が無い（空の見出しも枠も出ない）", async ({ page }) => {
    await openDetail(page, WITHOUT_DESCRIPTION_ID);
    await expect(heading(page)).toHaveText(shopOf(WITHOUT_DESCRIPTION_ID).name);
    await expect(description(page)).toHaveCount(0);
    // 2つのボタンはそのまま使える
    for (const link of Object.values(buttons(page, "ja"))) await expectNewTabLink(link);
  });
});

// ---- 404 ---------------------------------------------------------------------------------------

test.describe("404（表示中の言語のエラーページ）", () => {
  /** [表示, パスの末尾] */
  const cases: [string, string][] = [
    ["無い番号", "999999"],
    ["先頭が 0 の番号", "01"],
    ["favorites", "favorites"],
    ["数字と文字", "1-x"],
    ["10 桁の番号", "1234567890"],
    ["非表示の店", String(HIDDEN_ID)],
    ["place_id の無い店", String(NO_PLACE_ID_ID)],
  ];

  for (const locale of ["ja", "en"] as const) {
    for (const [label, id] of cases) {
      test(`${label}（/izakayas/${id}）は 404（${locale}）`, async ({ page }) => {
        const response = await open(page, detailPath(id), { locale });
        expect(response?.status()).toBe(404);
        await expectNotFoundPage(page, locale);
        // 詳細の内容を出さない
        await expect(page.getByTestId("place-photo")).toHaveCount(0);
        await expect(page.getByRole("link", { name: TEXTS[locale].directions, exact: true })).toHaveCount(0);
      });
    }
  }

  test("載せていない店は、無い番号と同じ応答（状態コードと本文の構造が同じ）", async ({ page }) => {
    const hidden = await open(page, detailPath(HIDDEN_ID));
    const hiddenText = await page.getByRole("main").innerText();
    const missing = await open(page, detailPath(999999));
    const missingText = await page.getByRole("main").innerText();
    expect(hidden?.status()).toBe(404);
    expect(missing?.status()).toBe(404);
    expect(hiddenText).toBe(missingText);
    // 載せていない店の名前を漏らさない
    for (const extra of UNLISTED) expect(hiddenText).not.toContain(shopOf(extra.izakayaId).name);
  });

  test("404 のエラーページから、言語を保ってトップへ戻れる", async ({ page }) => {
    await open(page, detailPath(999999), { locale: "en" });
    await page.getByRole("main").getByRole("link", { name: TEXTS.en.backToTop, exact: true }).click();
    await expect(page).toHaveURL(/\/\?locale=en$/);
  });

  test("HEAD も同じ 404（本文なし）", async ({ request }) => {
    const response = await request.head(`${detailPath(999999)}?locale=ja`);
    expect(response.status()).toBe(404);
  });
});

// ---- 英語の画面 --------------------------------------------------------------------------------

test.describe("英語の画面（?locale=en）", () => {
  test("2つのボタンの文言が英語で、店名・タグ・紹介文の要素に lang=ja が付く", async ({ page }) => {
    const id = WITH_DESCRIPTION_ID;
    await openDetail(page, id, "en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    for (const link of Object.values(buttons(page, "en"))) await expectNewTabLink(link);
    // 日本語の文言は出ない。英語の「View on Google Map」も出ない（#64）
    await expect(page.getByRole("link", { name: newTabName("ja", TEXTS.ja.directions) })).toHaveCount(0);
    await expect(page.getByRole("link", { name: TEXTS.en.googleMap, exact: true })).toHaveCount(0);

    await expect(heading(page)).toHaveText(shopOf(id).name);
    await expect(heading(page)).toHaveAttribute("lang", "ja");
    const tagItems = tagList(page).getByRole("listitem");
    await expect(tagItems).toHaveText(tagNamesOf(id));
    for (let i = 0; i < tagNamesOf(id).length; i += 1) await expect(tagItems.nth(i)).toHaveAttribute("lang", "ja");
    await expect(description(page)).toHaveAttribute("lang", "ja");
    await expect(description(page)).toHaveText(shopOf(id).description!);
  });

  test("日本語の画面では、店名・タグ・紹介文に lang を付けない", async ({ page }) => {
    await openDetail(page, WITH_DESCRIPTION_ID, "ja");
    await expect(page.locator("main [lang]")).toHaveCount(0);
  });

  test("ボタンの URL は言語で変わらない（店名と place_id は同じ）", async ({ page }) => {
    const id = WITH_DESCRIPTION_ID;
    await openDetail(page, id, "ja");
    const ja = await buttons(page, "ja").directions.getAttribute("href");
    await openDetail(page, id, "en");
    const en = await buttons(page, "en").directions.getAttribute("href");
    expect(en).toBe(ja);
  });
});

// ---- 写真の読み込みの失敗 ----------------------------------------------------------------------

test.describe("写真の読み込みに失敗しても（e2e.google=fail）、ほかは使える（SC-010）", () => {
  test("写真の場所に代替の画像が出て、リンクではない。店名・タグ・紹介文・2つのボタンはそのまま", async ({ page }) => {
    const id = WITH_DESCRIPTION_ID;
    await page.addInitScript(() => window.localStorage.setItem("e2e.google", "fail"));
    await openDetail(page, id);

    const photo = page.getByTestId("place-photo");
    await expect(photo).toHaveAttribute("data-place-id", placeIdOf(id));
    const image = photo.getByRole("img", { name: TEXTS.ja.photoAlt });
    await expect(image).toBeVisible();
    // 同じ画面なので、代替の画像はリンクにしない
    await expect(photo.getByRole("link")).toHaveCount(0);
    await expect(page.locator("a:has([role=img])")).toHaveCount(0);
    expect(await placeElements(page)).toEqual([]);

    await expect(heading(page)).toHaveText(shopOf(id).name);
    await expect(tagList(page).getByRole("listitem")).toHaveText(tagNamesOf(id));
    await expect(description(page)).toHaveText(shopOf(id).description!);
    for (const link of Object.values(buttons(page, "ja"))) await expectNewTabLink(link);
  });

  test("部品がエラーを返すと（e2e.google=photo-error）、代替の画像に替わる（リンクにしない）", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("e2e.google", "photo-error"));
    await openDetail(page, WITH_DESCRIPTION_ID);
    const photo = page.getByTestId("place-photo");
    await expect(photo.getByRole("img", { name: TEXTS.ja.photoAlt })).toBeVisible();
    await expect(photo.getByRole("link")).toHaveCount(0);
    for (const link of Object.values(buttons(page, "ja"))) await expectNewTabLink(link);
  });
});

// ---- 詳細の形（F9。contracts/screens.md の 5） ---------------------------------------------------

for (const viewport of [
  { name: "スマホ", width: 390, height: 844 },
  { name: "パソコン", width: 1280, height: 800 },
] as const) {
  test.describe(`F9 詳細の形: ${viewport.name}（${viewport.width}×${viewport.height}）`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("順は、店名（h1）とタグ → 2つのリンク（丸いボタンの列で横に並ぶ。経路検索 → 動画検索）→ 写真の部品 → 紹介文（F23。パソコンの幅では紹介文が写真の部品の右。C-056）", async ({ page }) => {
      const id = WITH_DESCRIPTION_ID;
      await openDetail(page, id);
      await expect.poll(async () => (await placeElements(page)).length).toBe(1);
      const links = buttons(page, "ja");
      const order = await page.getByRole("main").evaluate((main) => {
        const before = (a: Element | null, b: Element | null) => a !== null && b !== null && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        const h1 = main.querySelector("h1");
        const tags = main.querySelector("ul");
        const photo = main.querySelector('[data-testid="place-photo"]');
        const external = [...main.querySelectorAll('a[target="_blank"]')];
        const descriptionElement = main.querySelector('[data-testid="shop-description"]');
        return {
          h1BeforeTags: before(h1, tags),
          tagsBeforeLinks: external.length === 2 && external.every((link) => before(tags, link)),
          linksBeforePhoto: external.length === 2 && external.every((link) => before(link, photo)),
          photoBeforeDescription: before(photo, descriptionElement),
        };
      });
      expect(order).toEqual({ h1BeforeTags: true, tagsBeforeLinks: true, linksBeforePhoto: true, photoBeforeDescription: true });

      // 2つのリンクは写真の部品の枠より上に見え、紹介文は写真の部品の枠より下に見える
      const photoBox = (await page.getByTestId("place-photo").boundingBox())!;
      const descriptionBox = (await description(page).boundingBox())!;
      const directionsBox = (await links.directions.boundingBox())!;
      const youtubeBox = (await links.youtube.boundingBox())!;
      expect(directionsBox.y + directionsBox.height).toBeLessThanOrEqual(photoBox.y + 1);
      if (viewport.width >= 1024) {
        // パソコンの幅（差分台帳 C-056。案C）: 紹介文は写真の部品の右の列で、上は写真の部品とそろう
        expect(descriptionBox.x).toBeGreaterThanOrEqual(photoBox.x + photoBox.width - 1);
        expect(Math.abs(descriptionBox.y - photoBox.y)).toBeLessThanOrEqual(1);
      } else {
        expect(descriptionBox.y).toBeGreaterThanOrEqual(photoBox.y + photoBox.height - 1);
      }

      // 2つのリンクは1列に横に並ぶ（経路検索 → 動画検索 の順に、左から右へ）
      expect(Math.abs(youtubeBox.y - directionsBox.y)).toBeLessThanOrEqual(1);
      expect(youtubeBox.x).toBeGreaterThanOrEqual(directionsBox.x + directionsBox.width - 1);
    });

    test("写真の部品の枠の幅が 250〜400px。部品はリンクに包まれず、上に重なる要素が無い", async ({ page }) => {
      await openDetail(page, WITH_DESCRIPTION_ID);
      await expect.poll(async () => (await placeElements(page)).length).toBe(1);
      const part = page.locator("gmp-place-details").first();
      await part.evaluate((element) => element.scrollIntoView({ block: "center" }));
      const frame = await part.evaluate((element) => {
        const parent = element.parentElement!;
        const frameBox = parent.getBoundingClientRect();
        const partBox = element.getBoundingClientRect();
        // 枠の真ん中に出ている要素は枠の中のもの。部品の真ん中に出ている要素は、部品かその子
        const atFrame = document.elementFromPoint(frameBox.left + frameBox.width / 2, frameBox.top + frameBox.height / 2);
        const box = partBox.width > 0 && partBox.height > 0 ? partBox : frameBox;
        const atPart = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return {
          width: frameBox.width,
          frameCenterInside: atFrame !== null && parent.contains(atFrame),
          partCenterIsPart: atPart !== null && (atPart === element || element.contains(atPart)),
          insideLink: element.closest("a") !== null,
        };
      });
      expect(frame.width).toBeGreaterThanOrEqual(250);
      expect(frame.width).toBeLessThanOrEqual(400);
      expect(frame.insideLink).toBe(false);
      expect(frame.frameCenterInside).toBe(true);
      expect(frame.partCenterIsPart).toBe(true);
    });
  });
}
