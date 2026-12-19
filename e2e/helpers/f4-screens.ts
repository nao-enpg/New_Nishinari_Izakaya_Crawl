// F4（居酒屋）の画面を「ある状態」にして開く部品（画面の撮影 e2e/screenshots.spec.ts とコントラストの検査 e2e/contrast.spec.ts が共有する。tasks.md T057）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。店名・タグ・座標は scripts/seed/synthetic.ts から読む
// - ログインはテスト用ログイン（setE2eLogin）。新しい人（googleSub はテストごとに一意）と、合成のユーザー1（読むだけ。名前もお気に入りも変えない）
// - どの関数も、画面が動き出す（<html data-hydrated>）のを待ってから返る。ボタンやリンクを押す前に、いつも待つ（contracts/screens.md）
// - 写真の場所は、全部をいちど画面に入れて作らせてから先頭に戻す（ページ全体の撮影で、写真の枠が空のままにならないように）
// - F13（specs/013-izakaya-list-random の tasks.md T022）: 居酒屋一覧は、動き出した後に URL へ種が書き込まれる。一覧を開いたら、その書き込みも待ってから操作する
//   （並びは E2E のビルドの決まった種で決まるので、撮影の中身は毎回同じ）
import type { Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";
import { expect, open, withLocaleParam, type ColorScheme, type Locale } from "../fixtures";
import { SYNTHETIC_NAME } from "./f3-screens";
import { waitForSeedIfList, waitForSeedWritten } from "./list-seed";
import { LEGACY_GOOGLE_SUB, loginViaNav, setE2eLogin, waitForHydration } from "./login";

const TEXTS: Record<Locale, { showMap: string; nearby: string; searchByName: string; searchByTags: string; search: string; favorite: string; failed: string }> = {
  ja: {
    showMap: "Googleマップを表示",
    nearby: "現在地から近い10件を表示",
    searchByName: "店名で検索する",
    searchByTags: "タグで検索する",
    search: "検索",
    favorite: "お気に入り",
    failed: "現在地を取得できませんでした。位置情報の利用を許可してください",
  },
  en: {
    showMap: "Show Google Map",
    nearby: "Show 10 Nearby from Current Location",
    searchByName: "Search by Name",
    searchByTags: "Search by Tags",
    search: "Search",
    favorite: "Favorite",
    failed: "Could not get your current location. Please allow location access.",
  },
};

/** 合成の現在地（実在の場所ではない。西成区のあたりの架空の点。e2e/nearby.spec.ts と同じ） */
const POSITION = { latitude: 34.64567, longitude: 135.49876 };
/** 合成のユーザー1の名前（scripts/seed/synthetic.ts の user(1)。ログインで名前を変えないよう、同じ値を渡す） */
const LEGACY_NAME = "合成ユーザー1";

/** 画面の状態の名前 */
export type F4State =
  | "list"
  | "list-search"
  | "list-map"
  | "list-logged-in"
  | "list-search-logged-in"
  | "nearby"
  | "nearby-failed"
  | "detail"
  | "detail-no-description"
  | "profile-favorites";

interface Options {
  locale: Locale;
  colorScheme: ColorScheme;
  /** 新しい人の Google アカウントの ID（uniqueGoogleSub の値）。マイページのお気に入りは合成のユーザー1で開くので使わない */
  googleSub: string;
  /** 写真の部品がエラーを返す状態にする（代替の画像を見る。偽の Google への指示 e2e.google=photo-error） */
  photoFallback?: boolean;
}

// ---- 合成データから決める値 ------------------------------------------------------------------

const DATASET = SYNTHETIC_SEED_DATASET;
const LISTED_IDS = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null)
  .map((e) => e.izakayaId)
  .sort((a, b) => a - b);
/** 一覧を開いたときに出るカードの数（F8 の段階表示で、表示順の先頭10件まで。specs/008-izakaya-list-more の FR-001） */
const FIRST_PAGE_COUNT = Math.min(10, LISTED_IDS.length);
const shopOf = (id: number) => DATASET.izakayas.find((i) => i.id === id)!;
const tagIdsOf = (id: number): number[] => DATASET.izakayaTags.filter((t) => t.izakayaId === id).map((t) => t.tagId);
const tagNamesOf = (id: number): string[] => tagIdsOf(id).map((tagId) => DATASET.tags.find((t) => t.id === tagId)!.name);

/** 紹介文のある店（タグを 2 つ以上もつ）と、紹介文の無い店。載せている店から選ぶ（e2e/izakaya-detail.spec.ts と同じ選び方） */
export const WITH_DESCRIPTION_ID = LISTED_IDS.find((id) => shopOf(id).description !== null && tagNamesOf(id).length >= 2)!;
export const WITHOUT_DESCRIPTION_ID = LISTED_IDS.find((id) => shopOf(id).description === null)!;
/** タグの選びに使う 1 つ（合成データのタグ 1。載せている店が複数ある） */
const TAG_ID = 1;
const TAG_NAME = DATASET.tags.find((t) => t.id === TAG_ID)!.name;
/** 店名の検索に使う語（合成の店名の共通の頭。全店が合う） */
const NAME_QUERY = "架空酒場";

// ---- 部品 -------------------------------------------------------------------------------------

function main(page: Page) {
  return page.getByRole("main");
}

/** CSS の移り変わり（transition）が終わるのを待つ。途中の色を測ったり撮ったりしないため */
export async function waitForAnimations(page: Page): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined))).then(() => undefined));
}

/** 偽の Google の指示を、以降の移動で localStorage に入れる */
async function setFakeGoogle(page: Page, instruction: string): Promise<void> {
  await page.addInitScript((value) => {
    window.localStorage.setItem("e2e.google", value);
  }, instruction);
}

/** トップからナビの「ログイン」→ /login のボタンでログインし、ログイン中のナビになるまで待つ（F9。specs/009-design-refresh の tasks.md T013a） */
export async function loginAtTop(page: Page, locale: Locale, colorScheme: ColorScheme, googleSub: string, name: string): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name });
  await open(page, "/", { locale, colorScheme });
  await loginViaNav(page, locale);
}

/** パスを開き直して（ログインの知らせを消して）動き出すのを待つ。居酒屋一覧なら、URL に種が書き込まれるのも待つ（F13） */
export async function gotoAndHydrate(page: Page, path: string, locale: Locale): Promise<void> {
  await page.goto(withLocaleParam(path, locale));
  await waitForHydration(page);
  await waitForSeedIfList(page);
}

/** 画面の上の写真の場所を全部画面に入れて作らせ、できる（または代替の画像になる）のを待ち、先頭に戻す */
export async function settlePhotos(page: Page, fallback: boolean): Promise<void> {
  const frames = page.getByTestId("place-photo");
  const count = await frames.count();
  for (let i = 0; i < count; i++) await frames.nth(i).scrollIntoViewIfNeeded();
  if (fallback) {
    await expect(frames.getByRole("img")).toHaveCount(count);
  } else {
    // 偽の写真の部品（Compact と詳しい版）は、place_id を文字にした箱（e2e-place-photo か e2e-place-details）を入れる（app/lib/google/maps-loader.e2e.ts）。
    // 写真の枠の中の箱の数が、place_id のある枠の数と同じになるのを待つ。
    // place_id の無い枠（載せている店が無い旅程表のカード。F5 のマイページ）は、設定があっても代替の画像で、箱は入らない
    await expect(frames.locator('[data-testid="e2e-place-photo"], [data-testid="e2e-place-details"]')).toHaveCount(
      await page.locator('[data-testid="place-photo"][data-place-id]').count(),
    );
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

const hearts = (page: Page, locale: Locale) => main(page).getByRole("article").getByRole("button", { name: TEXTS[locale].favorite, exact: true });

/** 先頭から 2 枚のカードのハートを押して入れる（塗りと白抜きの両方がある状態にする。新しい人のお気に入りを足すだけ） */
async function pressFirstHearts(page: Page, locale: Locale): Promise<void> {
  for (const index of [0, 1]) {
    const heart = hearts(page, locale).nth(index);
    await heart.click();
    await expect(heart).toHaveAttribute("aria-pressed", "true");
    await expect(heart).toBeEnabled();
  }
  await expect(hearts(page, locale).nth(2)).toHaveAttribute("aria-pressed", "false");
}

/** 店名検索とタグの欄を開き、店名を入れて検索し、タグを選ぶ（欄は開いたまま） */
async function searchByNameAndTag(page: Page, locale: Locale): Promise<void> {
  const texts = TEXTS[locale];
  const nameSearch = page.getByTestId("name-search");
  const tagSearch = page.getByTestId("tag-search");
  await nameSearch.locator("summary").click();
  await tagSearch.locator("summary").click();
  await expect(nameSearch).toHaveAttribute("open", "");
  await expect(tagSearch).toHaveAttribute("open", "");

  await nameSearch.getByLabel(texts.searchByName, { exact: true }).fill(NAME_QUERY);
  await nameSearch.getByRole("button", { name: texts.search, exact: true }).click();
  await expect(page).toHaveURL((url) => url.searchParams.get("q[name_cont]") === NAME_QUERY);

  await tagSearch.getByRole("link", { name: TAG_NAME, exact: true }).click();
  await expect(tagSearch.getByRole("link", { name: TAG_NAME, exact: true })).toHaveAttribute("aria-current", "true");
  await expect(nameSearch).toHaveAttribute("open", "");
  await expect(tagSearch).toHaveAttribute("open", "");
}

/** 状態になるまで操作する。呼び出し側は、続けて撮る・測る（どちらも、移り変わりが終わった後） */
export async function openF4State(page: Page, state: F4State, options: Options): Promise<void> {
  await openF4StateInner(page, state, options);
  await waitForAnimations(page);
}

async function openF4StateInner(page: Page, state: F4State, options: Options): Promise<void> {
  const { locale, colorScheme, googleSub } = options;
  const fallback = options.photoFallback === true;
  if (fallback) await setFakeGoogle(page, "photo-error");

  switch (state) {
    case "list": {
      await open(page, "/izakayas", { locale, colorScheme });
      await waitForHydration(page);
      await waitForSeedWritten(page);
      await expect(main(page).getByRole("article")).toHaveCount(FIRST_PAGE_COUNT);
      await settlePhotos(page, fallback);
      break;
    }
    case "list-search": {
      await open(page, "/izakayas", { locale, colorScheme });
      await waitForHydration(page);
      await waitForSeedWritten(page);
      await searchByNameAndTag(page, locale);
      await expect(main(page).getByRole("article").first()).toBeVisible();
      await settlePhotos(page, fallback);
      break;
    }
    case "list-map": {
      await open(page, "/izakayas", { locale, colorScheme });
      await waitForHydration(page);
      await waitForSeedWritten(page);
      const showMap = main(page).getByRole("button", { name: TEXTS[locale].showMap, exact: true });
      await expect(showMap).toBeEnabled();
      await showMap.click();
      await expect(page.getByTestId("map").getByText("E2E 地図")).toBeVisible();
      await expect(page.getByTestId("map").getByTestId("e2e-marker").first()).toBeAttached();
      await settlePhotos(page, fallback);
      break;
    }
    case "list-logged-in": {
      await loginAtTop(page, locale, colorScheme, googleSub, SYNTHETIC_NAME[locale]);
      await gotoAndHydrate(page, "/izakayas", locale);
      await expect(main(page).getByRole("article")).toHaveCount(FIRST_PAGE_COUNT);
      await pressFirstHearts(page, locale);
      await settlePhotos(page, fallback);
      break;
    }
    case "list-search-logged-in": {
      await loginAtTop(page, locale, colorScheme, googleSub, SYNTHETIC_NAME[locale]);
      await gotoAndHydrate(page, "/izakayas", locale);
      await searchByNameAndTag(page, locale);
      await expect(main(page).getByRole("article").first()).toBeVisible();
      await pressFirstHearts(page, locale);
      await settlePhotos(page, fallback);
      break;
    }
    case "nearby": {
      await page.context().grantPermissions(["geolocation"]);
      await page.context().setGeolocation(POSITION);
      await open(page, "/izakayas", { locale, colorScheme });
      await waitForHydration(page);
      await waitForSeedWritten(page);
      const button = main(page).getByRole("button", { name: TEXTS[locale].nearby, exact: true });
      await expect(button).toBeEnabled();
      await button.click();
      await expect(main(page).getByRole("article")).toHaveCount(10);
      await expect(button).not.toHaveAttribute("aria-busy", "true");
      await settlePhotos(page, fallback);
      break;
    }
    case "nearby-failed": {
      // 権限を与えない（Chromium は拒否として失敗を返す）
      await open(page, "/izakayas", { locale, colorScheme });
      await waitForHydration(page);
      await waitForSeedWritten(page);
      const button = main(page).getByRole("button", { name: TEXTS[locale].nearby, exact: true });
      await expect(button).toBeEnabled();
      await button.click();
      await expect(page.getByRole("alert").filter({ hasText: TEXTS[locale].failed })).toBeVisible();
      await expect(button).not.toHaveAttribute("aria-busy", "true");
      await settlePhotos(page, fallback);
      break;
    }
    case "detail": {
      await open(page, `/izakayas/${WITH_DESCRIPTION_ID}`, { locale, colorScheme });
      await waitForHydration(page);
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(shopOf(WITH_DESCRIPTION_ID).name);
      await expect(page.getByTestId("shop-description")).toBeVisible();
      await settlePhotos(page, fallback);
      break;
    }
    case "detail-no-description": {
      await open(page, `/izakayas/${WITHOUT_DESCRIPTION_ID}`, { locale, colorScheme });
      await waitForHydration(page);
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(shopOf(WITHOUT_DESCRIPTION_ID).name);
      await expect(page.getByTestId("shop-description")).toHaveCount(0);
      await settlePhotos(page, fallback);
      break;
    }
    case "profile-favorites": {
      // 合成のユーザー1（読むだけ）。お気に入りは、載せている店が入れた日時の新しい順（e2e/profile.spec.ts の FAVORITE_IDS_NEWEST_FIRST）
      await loginAtTop(page, locale, colorScheme, LEGACY_GOOGLE_SUB, LEGACY_NAME);
      await gotoAndHydrate(page, "/profile", locale);
      // お気に入りの節（先頭の section）のカードだけを数える（F5 US6 で、その後に旅程表の節が増えた）。全体は、お気に入り 4 + 旅程表 4（合成のユーザー1。e2e/profile.spec.ts の PLAN_IDS_NEWEST_FIRST）
      await expect(main(page).getByRole("region").first().getByRole("article")).toHaveCount(4);
      await expect(main(page).getByRole("article")).toHaveCount(8);
      await settlePhotos(page, fallback);
      break;
    }
  }
}
