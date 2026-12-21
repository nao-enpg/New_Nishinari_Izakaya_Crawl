// カード全体を押して詳細へ（F18。specs/018-card-link の spec US1〜US4、FR-001〜FR-006、SC-001〜SC-004、research.md R-06、tasks.md T004）。
// 居酒屋一覧・マイページのお気に入り・旅程表一覧・旅程表の詳細のカードで、ボタンでない所を押すと詳細へ移り、操作の部品・ドラッグの後・修飾キー付きでは移らないこと、写真の部品の上は覆いが受けて移ること（Issue #92）、
// 居酒屋のカードの「詳細」、Tab で止まる所とリンクの数、指したときの見た目を確かめる。スマホの幅を主にする。合成データだけ
import type { Locator, Page } from "@playwright/test";

import { expect, test, type Locale } from "./fixtures";
import { openF4State } from "./helpers/f4-screens";
import { openF5State } from "./helpers/f5-screens";
import { uniqueGoogleSub } from "./helpers/login";
import { answerDeleteConfirm } from "./helpers/delete-confirm";

const TEXTS: Record<Locale, { details: string; favorite: string; show: string; edit: string; del: string; up: string; down: string; planDetails: string }> = {
  ja: { details: "詳細", favorite: "お気に入り", show: "見る", edit: "編集", del: "削除", up: "上へ", down: "下へ", planDetails: "詳細" },
  en: { details: "Details", favorite: "Favorite", show: "View", edit: "Edit", del: "Delete", up: "Move up", down: "Move down", planDetails: "Details" },
};

const LOCALES: Locale[] = ["ja", "en"];
const PHONE = { width: 390, height: 844 };

const main = (page: Page) => page.getByRole("main");
const cards = (page: Page) => main(page).getByRole("article");

/** カードの見出しのリンクの行き先（パス + ?locale=） */
async function headingHref(card: Locator): Promise<string> {
  const href = await card.getByRole("heading", { level: 2 }).getByRole("link").getAttribute("href");
  expect(href).not.toBeNull();
  return href!;
}

/** カードの左下の余白（中の余白 16px の内）を押す。カードそのもの（<article>）に当たる */
async function clickCardPadding(card: Locator, options: { modifiers?: ("Control" | "Meta" | "Shift" | "Alt")[] } = {}): Promise<void> {
  const box = await card.boundingBox();
  expect(box).not.toBeNull();
  await card.click({ position: { x: 6, y: box!.height - 6 }, modifiers: options.modifiers });
}

/** 押した後、少し待っても URL が変わらない（移らない） */
async function expectStays(page: Page, url: string): Promise<void> {
  await page.waitForTimeout(400);
  expect(page.url()).toBe(url);
}

/** パス + クエリが一致するまで待つ */
async function expectAt(page: Page, pathAndSearch: string): Promise<void> {
  await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe(pathAndSearch);
}

/** カードの中の Tab で止まる要素の数（リンク・押せるボタン・入力・tabindex が 0 以上） */
async function focusableCount(card: Locator): Promise<number> {
  return card.evaluate(
    (element) =>
      element.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]):not([type='hidden']), select, textarea, [tabindex]:not([tabindex='-1'])").length,
  );
}

/** <article> にリンクやボタンの役割・Tab の止まる所を足していない */
async function expectPlainArticle(card: Locator): Promise<void> {
  await expect(card).not.toHaveAttribute("tabindex", /.*/);
  await expect(card).not.toHaveAttribute("role", /.*/);
}

test.describe("居酒屋一覧（US1）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 写真の部品の上・タグ・余白を押すと店の詳細へ（写真の上は Issue #92）`, async ({ page }, testInfo) => {
      await page.setViewportSize(PHONE);
      await openF4State(page, "list", { locale, colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
      const listUrl = page.url();
      const card = cards(page).first();
      const href = await headingHref(card);

      // 写真の部品（偽の部品の箱）の上: 覆いが押しを受けて、店名のリンクと同じ移動（指で押したときと同じく、部品の真ん中を押す。覆いが上にあるので force）
      await card.getByTestId("e2e-place-photo").click({ force: true });
      await expectAt(page, href);
      await page.goBack();
      await expect.poll(() => page.url()).toBe(listUrl);

      // タグ
      await cards(page).first().getByRole("listitem").first().click();
      await expectAt(page, href);
      await page.goBack();
      await expect.poll(() => page.url()).toBe(listUrl);

      // カードの余白
      await clickCardPadding(cards(page).first());
      await expectAt(page, href);
    });

    test(`${locale}: どのカードにも「詳細」があり、名前は「詳細 + 店名」、押すと店の詳細へ。カードの Tab の止まる所は店名と「詳細」の2つ`, async ({ page }, testInfo) => {
      await page.setViewportSize(PHONE);
      await openF4State(page, "list", { locale, colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
      const count = await cards(page).count();
      for (let i = 0; i < count; i++) {
        const card = cards(page).nth(i);
        const name = (await card.getByRole("heading", { level: 2 }).textContent())!.trim();
        const details = card.getByRole("link", { name: `${TEXTS[locale].details} ${name}`, exact: true });
        await expect(details).toHaveAttribute("href", await headingHref(card));
        expect(await focusableCount(card)).toBe(2);
        await expectPlainArticle(card);
      }
      const first = cards(page).first();
      const href = await headingHref(first);
      await first.getByRole("link", { name: new RegExp(`^${TEXTS[locale].details} `) }).click();
      await expectAt(page, href);
    });
  }

  test("ja: ログイン中は「詳細」とハートが同じ行に並ぶ。ハートを押すとお気に入りが切り替わり、画面は移らない", async ({ page }, testInfo) => {
    await page.setViewportSize(PHONE);
    await openF4State(page, "list-logged-in", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    const listUrl = page.url();
    const card = cards(page).nth(3);
    const heart = card.getByRole("button", { name: TEXTS.ja.favorite, exact: true });
    const details = card.getByRole("link", { name: /^詳細 / });
    // 同じ行（上の端がそろう）
    const [heartBox, detailsBox] = [await heart.boundingBox(), await details.boundingBox()];
    expect(Math.abs(heartBox!.y - detailsBox!.y)).toBeLessThan(4);
    expect(heartBox!.x).toBeGreaterThan(detailsBox!.x);
    expect(await focusableCount(card)).toBe(3);

    const pressed = await heart.getAttribute("aria-pressed");
    await heart.click();
    await expect(heart).not.toHaveAttribute("aria-pressed", pressed!);
    await expectStays(page, listUrl);
  });

  test("ja: Ctrl を押しながらカードの余白を押しても、今の画面は移らない（パソコンの幅）", async ({ page }, testInfo) => {
    await openF4State(page, "list", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    const listUrl = page.url();
    await clickCardPadding(cards(page).first(), { modifiers: ["Control"] });
    await expectStays(page, listUrl);
  });
});

test.describe("マイページのお気に入り（US1）", () => {
  test("ja: カードの余白を押すと店の詳細へ。「詳細」もある", async ({ page }, testInfo) => {
    await page.setViewportSize(PHONE);
    await openF4State(page, "profile-favorites", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    const card = cards(page).first();
    const href = await headingHref(card);
    const name = (await card.getByRole("heading", { level: 2 }).textContent())!.trim();
    await expect(card.getByRole("link", { name: `${TEXTS.ja.details} ${name}`, exact: true })).toHaveAttribute("href", href);
    await clickCardPadding(card);
    await expectAt(page, href);
  });
});

test.describe("旅程表一覧（US2）", () => {
  test("ja: 持ち主のカードの名前・余白を押すと旅程表の詳細へ。「編集」は編集の画面へ。「削除」を取りやめると移らない", async ({ page }, testInfo) => {
    await page.setViewportSize(PHONE);
    await openF5State(page, "plans-list-logged-in", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    const listUrl = page.url();
    // 自分のカード（「編集」がある。並べて動くほかのテストの公開の旅程表も並ぶので、それで選ぶ）
    const ownCard = () => cards(page).filter({ has: page.getByRole("link", { name: new RegExp(`^${TEXTS.ja.edit} `) }) }).first();
    const card = ownCard();
    const name = (await card.getByRole("heading", { level: 2 }).textContent())!.trim();
    const show = card.getByRole("link", { name: `${TEXTS.ja.show} ${name}`, exact: true });
    const href = (await show.getAttribute("href"))!;
    expect(await focusableCount(card)).toBe(3);
    await expectPlainArticle(card);

    // 「削除」: 確かめを取りやめる → 消えず、移らない
    await card.getByRole("button", { name: `${TEXTS.ja.del} ${name}`, exact: true }).click();
    await answerDeleteConfirm(page, "cancel");
    await expectStays(page, listUrl);

    // 名前（見出し。リンクではない）
    await card.getByRole("heading", { level: 2 }).click();
    await expectAt(page, href);
    await page.goBack();
    await expect.poll(() => page.url()).toBe(listUrl);

    // 余白
    await clickCardPadding(ownCard());
    await expectAt(page, href);
    await page.goBack();
    await expect.poll(() => page.url()).toBe(listUrl);

    // 「編集」
    await ownCard().getByRole("link", { name: `${TEXTS.ja.edit} ${name}`, exact: true }).click();
    await expect.poll(() => new URL(page.url()).pathname).toMatch(/^\/plans\/[1-9][0-9]*\/edit$/);
  });

  test("ja: 写真の部品の上を押すと旅程表の詳細へ（Issue #92）", async ({ page }, testInfo) => {
    await page.setViewportSize(PHONE);
    await openF5State(page, "plans-list", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    const card = cards(page).filter({ has: page.getByTestId("e2e-place-photo") }).first();
    const name = (await card.getByRole("heading", { level: 2 }).textContent())!.trim();
    const href = (await card.getByRole("link", { name: `${TEXTS.ja.show} ${name}`, exact: true }).getAttribute("href"))!;
    await card.getByTestId("e2e-place-photo").click({ force: true });
    await expectAt(page, href);
  });
});

test.describe("旅程表の詳細（US3）", () => {
  test("ja: 持ち主のカードの余白を押すと店の詳細へ。「上へ」「下へ」では移らない。ドラッグで並べ替えても移らない", async ({ page }, testInfo) => {
    await page.setViewportSize(PHONE);
    await openF5State(page, "plan-show-owner", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    const planUrl = page.url();
    const names = async () => (await cards(page).getByRole("heading", { level: 2 }).allTextContents()).map((text) => text.trim());
    const start = await names();
    // 持ち主のカード: 店名・「詳細」・「削除」・「上へ」・「下へ」
    expect(await focusableCount(cards(page).first())).toBe(5);
    await expectPlainArticle(cards(page).first());

    // 「下へ」（先頭の店）: 並びが変わり、移らない
    await cards(page).first().getByRole("button", { name: new RegExp(`^${TEXTS.ja.down} `) }).click();
    await expect.poll(names).toEqual([start[1], start[0], ...start.slice(2)]);
    await expectStays(page, planUrl);

    // ドラッグ: 1枚目を2枚目の場所へ（押し始めはカードの左上の余白）
    const source = (await cards(page).nth(0).boundingBox())!;
    const target = (await cards(page).nth(1).boundingBox())!;
    const startX = source.x + 6;
    const startY = source.y + 6;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 8, startY + 8, { steps: 4 });
    await page.mouse.move(startX + (target.x - source.x), startY + (target.y + target.height / 2 - (source.y + source.height / 2)), { steps: 20 });
    await page.mouse.up();
    await expect.poll(names).toEqual(start);
    await expectStays(page, planUrl);

    // 余白を押すと、その店の詳細へ（ドラッグの印は次の押し始めで下りる）
    const card = cards(page).first();
    const href = await headingHref(card);
    await clickCardPadding(card);
    await expectAt(page, href);
  });

  test("ja: ほかの人の公開中の旅程表でも、余白を押すと店の詳細へ", async ({ page }, testInfo) => {
    await page.setViewportSize(PHONE);
    await openF5State(page, "plan-show-other", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    const card = cards(page).first();
    expect(await focusableCount(card)).toBe(2);
    const href = await headingHref(card);
    await clickCardPadding(card);
    await expectAt(page, href);
  });

  test("ja: 載せていない店のカードは押しても移らない", async ({ page }, testInfo) => {
    await page.setViewportSize(PHONE);
    await openF5State(page, "plan-show-unlisted", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    const planUrl = page.url();
    // 先頭は載せていない店（見出しにリンクが無い）
    const card = cards(page).first();
    await expect(card.getByRole("heading", { level: 2 }).getByRole("link")).toHaveCount(0);
    await clickCardPadding(card);
    await card.getByRole("heading", { level: 2 }).click();
    await expectStays(page, planUrl);
  });
});

test.describe("指したときの見た目（FR-005。パソコンの幅）", () => {
  /** --primary の色を、計算した rgb の形で */
  const primaryColor = (page: Page) =>
    page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.color = "var(--primary)";
      document.body.appendChild(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
  const styleOf = (card: Locator) => card.evaluate((element) => ({ cursor: getComputedStyle(element).cursor, border: getComputedStyle(element).borderTopColor }));

  test("ja: 居酒屋のカードを指すと指の形のカーソルとシアンの線", async ({ page }, testInfo) => {
    await openF4State(page, "list", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    const card = cards(page).first();
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + 6, box.y + box.height - 6);
    await expect.poll(() => styleOf(card)).toEqual({ cursor: "pointer", border: await primaryColor(page) });
  });

  test("ja: 旅程表の詳細の持ち主のカードはつかむ形のカーソルのまま線がシアン。載せていない店のカードは変わらない", async ({ page }, testInfo) => {
    await openF5State(page, "plan-show-unlisted", { locale: "ja", colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
    const primary = await primaryColor(page);
    const unlisted = cards(page).first();
    let box = (await unlisted.boundingBox())!;
    await page.mouse.move(box.x + 6, box.y + 6);
    const unlistedStyle = await styleOf(unlisted);
    expect(unlistedStyle.border).not.toBe(primary);
    expect(unlistedStyle.cursor).not.toBe("pointer");

    // 載せている店（見出しがリンクのカード）
    const listed = cards(page).filter({ has: page.getByRole("heading", { level: 2 }).getByRole("link") }).first();
    box = (await listed.boundingBox())!;
    await page.mouse.move(box.x + 6, box.y + 6);
    await expect.poll(() => styleOf(listed)).toEqual({ cursor: "grab", border: primary });
  });
});
