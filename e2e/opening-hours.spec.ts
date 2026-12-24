// F6 営業時間と閉業（specs/006-opening-hours の spec.md の US1・US2、contracts/google.md の「写真の部品」「E2E の差し替え」、tasks.md T008）。
// - 「詳細」の describe は Phase 3（US1）、「カード」の describe は Phase 4（US2）
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts。window.__e2eGoogle に記録する）だけを使う
// - 詳細はログインしない（お気に入りと旅程表への追加は無い）。カードの画面は、openF4State・openF5State を使い回す（合成のユーザー1は読むだけ。作るものは新しい人で作る）
// - 「実装の前に失敗するもの」（部品の種類・placeElementKinds・直下の子・言語の切り替えの後の作り直し）と、
//   「守りの確かめ」（実装の前後どちらでも通る。代替の画像・自前の文字が無いこと・ブラウザの保存など）を、テストの名前の頭で分けた
import type { Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { openF4State, WITH_DESCRIPTION_ID, type F4State } from "./helpers/f4-screens";
import { openF5State, type F5State } from "./helpers/f5-screens";
import { reloadedBy, uniqueGoogleSub, waitForHydration } from "./helpers/login";

// 2つのボタンは、F23（specs/023-izakaya-reviews の contracts/screens.md の 2、tasks.md T047）で丸いボタンの列の「経路検索」「動画検索」になった。
// 読み上げの名前の後ろに見えない文字「（新しいタブで開きます）」が続く（newTab）
const TEXTS: Record<Locale, { photoAlt: string; googleMap: string; directions: string; youtube: string; newTab: string }> = {
  ja: { photoAlt: "居酒屋の写真", googleMap: "Google Mapで見る", directions: "経路検索", youtube: "動画検索", newTab: "（新しいタブで開きます）" },
  en: { photoAlt: "Izakaya photo", googleMap: "View on Google Map", directions: "Route", youtube: "YouTube", newTab: "(opens in a new tab)" },
};
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 新しいタブで開くリンクの読み上げの名前 */
const newTabName = (locale: Locale, label: string) => new RegExp(`^${escapeRegExp(label)}\\s?${escapeRegExp(TEXTS[locale].newTab)}$`);

const shop = SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === WITH_DESCRIPTION_ID)!;
/** 店のタグの名前（表示順。e2e/izakaya-detail.spec.ts の tagNamesOf と同じ並べ方） */
const TAG_NAMES = SYNTHETIC_SEED_DATASET.izakayaTags
  .filter((t) => t.izakayaId === WITH_DESCRIPTION_ID)
  .map((t) => SYNTHETIC_SEED_DATASET.tags.find((tag) => tag.id === t.tagId)!)
  .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
  .map((tag) => tag.name);
const PLACE_ID = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === WITH_DESCRIPTION_ID)!.placeId!;

/** 詳細の写真の場所の部品の、直下の子の名前（gmp- で始まるもの）。偽の箱は gmp- で始まらないので除かれる */
const DETAIL_CHILDREN = ["gmp-place-details-place-request", "gmp-place-media", "gmp-place-open-now-status", "gmp-place-opening-hours", "gmp-place-attribution"];

async function openDetail(page: Page, locale: Locale): Promise<void> {
  const response = await open(page, `/izakayas/${WITH_DESCRIPTION_ID}`, { locale });
  expect(response?.status()).toBe(200);
  await waitForHydration(page);
}

const photo = (page: Page) => page.getByTestId("place-photo");

type Kinds = { tag: string; placeId: string }[];
/** 偽の読み込み口に渡された言語（呼んだ順。ページごとに0から） */
function loadLocales(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __e2eGoogle: { loadLocales: string[] } }).__e2eGoogle.loadLocales.slice());
}
function placeElementKinds(page: Page): Promise<Kinds> {
  return page.evaluate(() => (window as unknown as { __e2eGoogle: { placeElementKinds: Kinds } }).__e2eGoogle.placeElementKinds.slice());
}

/** 部品の直下の子のうち、名前が gmp- で始まるもの（偽の箱は除く） */
function directChildNames(element: Locator): Promise<string[]> {
  return element.evaluate((node) => [...node.children].map((child) => child.localName).filter((name) => name.startsWith("gmp-")));
}

for (const locale of ["ja", "en"] as const) {
  test.describe(`詳細の写真の場所（US1。${locale}）`, () => {
    test("[実装の前に失敗] 写真の場所に gmp-place-details が1つ、gmp-place-details-compact が0。種類の記録は詳しい版が1件", async ({ page }) => {
      await openDetail(page, locale);
      await expect(photo(page).locator("gmp-place-details")).toHaveCount(1);
      await expect(photo(page).locator("gmp-place-details-compact")).toHaveCount(0);
      await expect.poll(async () => (await placeElementKinds(page)).length).toBe(1);
      expect(await placeElementKinds(page)).toEqual([{ tag: "gmp-place-details", placeId: PLACE_ID }]);
    });

    test("[実装の前に失敗] 部品の直下の子は、place-request・media・open-now-status・opening-hours・attribution だけ（評価・種類・価格帯・店名が無い。営業中かどうかは C-047 で足した）", async ({ page }) => {
      await openDetail(page, locale);
      const element = photo(page).locator("gmp-place-details");
      await expect(element).toHaveCount(1);
      expect(await directChildNames(element)).toEqual(DETAIL_CHILDREN);
      await expect(page.locator("gmp-place-open-now-status")).toHaveCount(1);
      for (const tag of ["rating", "type", "price", "name"]) {
        await expect(page.locator(`gmp-place-${tag}`)).toHaveCount(0);
      }
      // 部品は属性に place_id を持つ子から読む。偽の箱にも、子の名前が出る
      await expect(photo(page).getByTestId("e2e-place-details")).toHaveText(`${PLACE_ID}・media・open-now-status・opening-hours・attribution`);
    });

    test("[守りの確かめ] media に lightbox-preferred が無く、部品は <a> の中に無い", async ({ page }) => {
      await openDetail(page, locale);
      await expect.poll(async () => (await placeElementKinds(page)).length).toBe(1);
      await expect(page.locator("gmp-place-media[lightbox-preferred]")).toHaveCount(0);
      await expect(page.locator("a gmp-place-details")).toHaveCount(0);
      await expect(page.locator("a gmp-place-details-compact")).toHaveCount(0);
    });

    test("[守りの確かめ] 写真の場所には、自前の枠・部品（gmp-）・偽の箱のほかに要素が無く、文字は偽の箱の中にだけある（自前の営業時間・閉業の表示を足さない）", async ({ page }) => {
      await openDetail(page, locale);
      await expect.poll(async () => (await placeElementKinds(page)).length).toBe(1);
      const { strays, outsideText } = await photo(page).evaluate((root) => {
        const frame = root.firstElementChild;
        const strays: string[] = [];
        for (const element of root.querySelectorAll("*")) {
          if (element === frame) continue;
          // gmp- で始まる要素か、その子孫（偽の箱とその中身を含む）は、部品のもの
          let inPart = false;
          for (let node: Element | null = element; node && node !== root; node = node.parentElement) {
            if (node.localName.startsWith("gmp-")) inPart = true;
          }
          if (!inPart) strays.push(element.localName);
        }
        // 自前の枠の div は、root の直下に1つだけ
        if (root.children.length !== 1) strays.push(`children:${root.children.length}`);
        const outsideText: string[] = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if ((node.textContent ?? "").trim() === "") continue;
          if (!node.parentElement?.closest('[data-testid^="e2e-place-"]')) outsideText.push(node.textContent!.trim());
        }
        return { strays, outsideText };
      });
      expect(strays).toEqual([]);
      expect(outsideText).toEqual([]);
    });

    test("[守りの確かめ] 部品ができた後も、ブラウザの保存（localStorage・sessionStorage）に e2e. で始まるキーしか無い（SC-005）", async ({ page }) => {
      await openDetail(page, locale);
      await expect.poll(async () => (await placeElementKinds(page)).length).toBe(1);
      // 最初に開いたページで確かめる（ScrollRestoration は、ページを離れるときに sessionStorage へ書くため）
      const keys = await page.evaluate(() => ({
        local: Object.keys(window.localStorage),
        session: Object.keys(window.sessionStorage),
      }));
      expect(keys.local.filter((key) => !key.startsWith("e2e."))).toEqual([]);
      expect(keys.session.filter((key) => !key.startsWith("e2e."))).toEqual([]);
    });

    for (const instruction of ["photo-error", "fail"] as const) {
      test(`[守りの確かめ] e2e.google=${instruction} のとき、写真の場所が代替の画像になり、ほかは出て、失敗の知らせが無い`, async ({ page }) => {
        await page.addInitScript((value) => window.localStorage.setItem("e2e.google", value), instruction);
        await openDetail(page, locale);
        const image = photo(page).getByRole("img", { name: TEXTS[locale].photoAlt });
        await expect(image).toBeVisible();
        await expect(photo(page).getByRole("link")).toHaveCount(0);
        // 読み込みの失敗（fail）では、部品を作らない。photo-error は、作った後に gmp-error を受けて代替の画像に替わる。
        // どちらも、写真の場所に部品の要素を残さない（代替の画像の中に、失敗した部品が残らない。FR-005）
        if (instruction === "photo-error") await expect.poll(async () => (await placeElementKinds(page)).length).toBe(1);
        await expect(photo(page).locator("gmp-place-details, gmp-place-details-compact")).toHaveCount(0);
        await expect(photo(page).getByTestId("e2e-place-details")).toHaveCount(0);
        // 店名・タグ・2つのボタン・紹介文は、そのまま出る（「Googleマップで見る」は #64 で外した）
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(shop.name);
        expect(TAG_NAMES.length).toBeGreaterThan(0);
        // タグの一覧は <ul>（クチコミの節の一覧〈<ol>〉と分ける。F23）
        await expect(page.getByRole("main").locator("ul").getByRole("listitem")).toHaveText(TAG_NAMES);
        await expect(page.getByTestId("shop-description")).toHaveText(shop.description!);
        for (const name of [TEXTS[locale].directions, TEXTS[locale].youtube]) {
          await expect(page.getByRole("link", { name: newTabName(locale, name) })).toBeVisible();
        }
        await expect(page.getByRole("link", { name: TEXTS[locale].googleMap, exact: true })).toHaveCount(0);
        // 本文（main）に、失敗の知らせ（status・alert）が無い（ヘッダーの下の案内の場所は main の外）
        const main = page.getByRole("main");
        await expect(main.getByRole("status")).toHaveCount(0);
        await expect(main.getByRole("alert")).toHaveCount(0);
      });
    }
  });
}

test.describe("言語の切り替え（US1 の6）", () => {
  for (const [from, to, linkName] of [
    ["en", "ja", "JP"],
    ["ja", "en", "EN"],
  ] as const) {
    test(`[実装の前に失敗] ${from} の画面で ${linkName} を押すと、画面が読み直され、gmp-place-details がまた1つ作られる`, async ({ page }) => {
      await openDetail(page, from);
      await expect(photo(page).locator("gmp-place-details")).toHaveCount(1);
      await reloadedBy(page, () => page.getByRole("banner").getByRole("link", { name: linkName, exact: true }).click());
      await expect(page.locator("html")).toHaveAttribute("lang", to);
      await expect(photo(page).locator("gmp-place-details")).toHaveCount(1);
      await expect(photo(page).locator("gmp-place-details-compact")).toHaveCount(0);
      // 読み直したページの記録（ページごとに0から数える）に、詳しい版が1件
      await expect.poll(async () => (await placeElementKinds(page)).length).toBe(1);
      expect(await placeElementKinds(page)).toEqual([{ tag: "gmp-place-details", placeId: PLACE_ID }]);
      // 読み直したページで、読み込み口に渡る言語が、切り替えた後の言語だけ（部品は表示中の言語で出る）
      const locales = await loadLocales(page);
      expect(locales.length).toBeGreaterThan(0);
      expect(locales.filter((value) => value !== to)).toEqual([]);
    });
  }
});

/** カードの写真の場所の部品の、直下の子の名前（gmp- で始まるもの）。評価・種類・価格帯・店名・営業時間が無い */
const CARD_CHILDREN = ["gmp-place-details-place-request", "gmp-place-media", "gmp-place-open-now-status", "gmp-place-attribution"];

/** カードを出す3つの画面（tasks.md T012）。居酒屋一覧・マイページのお気に入り・旅程表一覧（マイページの旅程表は Issue #69 で外した。旅程表の詳細は F17 から部品を作らない。差分台帳 C-035。確かめは e2e/plans.spec.ts） */
const CARD_SCREENS: readonly { name: string; state: { kind: "f4"; value: F4State } | { kind: "f5"; value: F5State } }[] = [
  { name: "居酒屋一覧", state: { kind: "f4", value: "list" } },
  { name: "マイページのお気に入り", state: { kind: "f4", value: "profile-favorites" } },
  { name: "旅程表一覧", state: { kind: "f5", value: "plans-list" } },
];

for (const locale of ["ja", "en"] as const) {
  for (const screen of CARD_SCREENS) {
    test.describe(`カードの写真の場所（US2。${screen.name}。${locale}）`, () => {
      test.beforeEach(async ({ page }, testInfo) => {
        const options = { locale, colorScheme: "light", googleSub: uniqueGoogleSub(testInfo) } as const;
        if (screen.state.kind === "f4") await openF4State(page, screen.state.value, options);
        else await openF5State(page, screen.state.value, options);
      });

      // 部品のある枠だけを見る（place_id の無い枠は代替の画像で、部品が無い）
      const withPart = (page: Page) => page.locator('[data-testid="place-photo"][data-place-id]');

      test("[実装の前に失敗] どの部品も gmp-place-details-compact で、直下の子は place-request・media・open-now-status・attribution だけ（評価・種類・価格帯・店名が無い）", async ({ page }) => {
        const parts = withPart(page).locator("gmp-place-details-compact");
        expect(await parts.count()).toBeGreaterThan(0);
        await expect(parts).toHaveCount(await withPart(page).count());
        for (const part of await parts.all()) {
          expect(await directChildNames(part)).toEqual(CARD_CHILDREN);
        }
        for (const tag of ["rating", "type", "price", "name", "opening-hours"]) {
          await expect(page.locator(`gmp-place-${tag}`)).toHaveCount(0);
        }
      });

      test("[守りの確かめ] gmp-place-details と gmp-place-opening-hours が無く、種類の記録はすべて gmp-place-details-compact（FR-010）", async ({ page }) => {
        await expect(page.locator("gmp-place-details, gmp-place-opening-hours")).toHaveCount(0);
        const kinds = await placeElementKinds(page);
        expect(kinds.length).toBeGreaterThan(0);
        expect(kinds.filter((kind) => kind.tag !== "gmp-place-details-compact")).toEqual([]);
      });

      test("[守りの確かめ] 写真の場所には、自前の枠・部品（gmp-）・偽の箱のほかに要素が無く、文字は偽の箱の中にだけある（自前の営業時間・閉業の表示を足さない）", async ({ page }) => {
        const frames = withPart(page);
        const count = await frames.count();
        expect(count).toBeGreaterThan(0);
        for (let i = 0; i < count; i++) {
          const { strays, outsideText } = await frames.nth(i).evaluate((root) => {
            const frame = root.firstElementChild;
            const strays: string[] = [];
            for (const element of root.querySelectorAll("*")) {
              if (element === frame) continue;
              // gmp- で始まる要素か、その子孫（偽の箱とその中身を含む）は、部品のもの
              let inPart = false;
              for (let node: Element | null = element; node && node !== root; node = node.parentElement) {
                if (node.localName.startsWith("gmp-")) inPart = true;
              }
              if (!inPart) strays.push(element.localName);
            }
            // 自前の枠の div は、root の直下に1つだけ
            if (root.children.length !== 1) strays.push(`children:${root.children.length}`);
            const outsideText: string[] = [];
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              if ((node.textContent ?? "").trim() === "") continue;
              if (!node.parentElement?.closest('[data-testid^="e2e-place-"]')) outsideText.push(node.textContent!.trim());
            }
            return { strays, outsideText };
          });
          expect(strays).toEqual([]);
          expect(outsideText).toEqual([]);
        }
      });
    });
  }
}

// 代替の画像に替わるとき、リンクにしない代替の画像のカード（旅程表のカード。app/components/plan-card.tsx は href を渡さない）でも、
// 失敗した部品の要素を写真の場所に残さない（F6 で直した。詳細は「詳細の写真の場所」の photo-error の確かめ。FR-005）
for (const locale of ["ja", "en"] as const) {
  test(`[守りの確かめ] 旅程表一覧（${locale}）で e2e.google=photo-error のとき、カードの写真の場所に部品の要素と偽の箱が残らない`, async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("e2e.google", "photo-error"));
    const response = await open(page, "/plans", { locale });
    expect(response?.status()).toBe(200);
    await waitForHydration(page);
    // 画面に入った部品が作られ、gmp-error を受けて代替の画像に替わるのを待つ
    await expect.poll(async () => (await placeElementKinds(page)).length).toBeGreaterThan(0);
    // 店の無い旅程表のカードも代替の画像なので、数は比べない（部品を作った枠が代替の画像に替わったことは、下の0件で見る）
    await expect(page.getByTestId("place-photo").getByRole("img", { name: TEXTS[locale].photoAlt }).first()).toBeVisible();
    await expect(page.locator('[data-testid="place-photo"] gmp-place-details-compact')).toHaveCount(0);
    await expect(page.locator('[data-testid="place-photo"] [data-testid="e2e-place-photo"]')).toHaveCount(0);
  });
}
