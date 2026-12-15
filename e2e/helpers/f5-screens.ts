// F5（旅程表）の画面を「ある状態」にして開く部品（画面の撮影 e2e/screenshots.spec.ts とコントラストの検査 e2e/contrast.spec.ts が共有する。tasks.md T059）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。旅程表名・店名は scripts/seed/synthetic.ts から読む
// - ログインはテスト用ログイン（setE2eLogin）。持ち主の画面は新しい人（googleSub はテストごとに一意）で、旅程表を作ってから開く。
//   他人の旅程表・載せていない店の入った旅程表・マイページの旅程表は、合成のユーザー1（読むだけ。名前も旅程表も変えない）で開く
// - どの関数も、画面が動き出す（<html data-hydrated>）のを待ってから返る。ボタンやリンクを押す前に、いつも待つ（contracts/screens.md）
// - 写真の場所は F4 の settlePhotos（全部をいちど画面に入れて作らせてから先頭に戻す）で整える
// - 旅程表に店を足すのは、居酒屋一覧のフォームと同じ要求（POST /izakaya_plans。Origin を付ける）。画面の操作の確かめは各 spec が担う
import type { Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../../scripts/seed/synthetic.ts";
import { expect, open, type ColorScheme, type Locale } from "../fixtures";
import { gotoAndHydrate, loginAtTop, settlePhotos, waitForAnimations } from "./f4-screens";
import { SYNTHETIC_NAME } from "./f3-screens";
import { LEGACY_GOOGLE_SUB, waitForHydration } from "./login";

const TEXTS: Record<
  Locale,
  { name: string; isPublic: string; description: string; submit: string; update: string; down: string; nameBlank: string; reorderFailed: string; xShare: string; selectPlan: string; planList: string }
> = {
  ja: {
    name: "旅程タイトル",
    isPublic: "他の人に公開する",
    description: "旅程の説明",
    submit: "作成",
    update: "更新",
    down: "下へ",
    // 欄の下の理由（F7。specs/007-error-notices の tasks.md T026。フォームの上の知らせは出ない）
    nameBlank: "旅程タイトルを入力してください",
    // 並べ替えの保存の 500 の帯の文（F7 の T037 から、サーバーの失敗の共通の文 action_server_failure）
    reorderFailed: "サーバーで問題が起きました。時間を置いて、もう一度お試しください。",
    xShare: "Xに投稿",
    selectPlan: "旅程表を選択",
    planList: "作成した旅程表",
  },
  en: {
    name: "Plan Title",
    isPublic: "Public Status",
    description: "Plan Description",
    submit: "Create",
    update: "Update",
    down: "Move down",
    nameBlank: "Please enter a plan title",
    reorderFailed: "A problem occurred on the server. Please wait a moment and try again.",
    xShare: "Post on X",
    selectPlan: "Select Itinerary",
    planList: "Created Itineraries",
  },
};

/** 画面の状態の名前 */
export type F5State =
  | "plans-list"
  | "plans-list-logged-in"
  | "plan-new"
  | "plan-new-invalid"
  | "plan-edit"
  | "plan-show-owner"
  | "plan-show-other"
  | "plan-show-unlisted"
  | "plan-reorder-failed"
  | "izakayas-select"
  | "profile-plans";

interface Options {
  locale: Locale;
  colorScheme: ColorScheme;
  /** 新しい人の Google アカウントの ID（uniqueGoogleSub の値）。合成のユーザー1で開く状態では使わない */
  googleSub: string;
}

// ---- 合成データから決める値 ------------------------------------------------------------------

const DATASET = SYNTHETIC_SEED_DATASET;
/** 載せている店（合成データの店 1・2・4・5）。新しい人の旅程表に、この順で足す */
const SHOPS = [1, 2, 4, 5];
const nameOf = (id: number): string => DATASET.izakayas.find((i) => i.id === id)!.name;
/** 合成のユーザー2の公開中の旅程表（他人の旅程表。読むだけ） */
const OTHER_PUBLIC_PLAN_ID = 5;
/** 合成のユーザー1の、載せていない店（先頭）と place_id の無い店が入った旅程表（読むだけ） */
const UNLISTED_PLAN_ID = 6;
/** 合成のユーザー1の旅程表の数（マイページに出る。e2e/profile.spec.ts の PLAN_IDS_NEWEST_FIRST） */
const LEGACY_PLAN_COUNT = 4;
/** 合成のユーザー1の名前（ログインで名前を変えないよう、同じ値を渡す。scripts/seed/synthetic.ts の user(1)） */
const LEGACY_NAME = "合成ユーザー1";
/** 旅程表一覧（未ログイン）に出る、合成データの公開中の旅程表の数（旅程表 1・5・7。ほかの E2E が作る公開の旅程表も混ざりうるので「以上」で確かめる） */
const SEED_PUBLIC_PLAN_COUNT = 3;
/** 撮影用の旅程表の名前と説明（合成。説明は 2 行で、改行が保たれることが見える） */
const SHOWCASE_NAME = "合成の旅程表（撮影用）";
const SECOND_NAME = "合成の旅程表（撮影用・2 つ目）";
const SHOWCASE_DESCRIPTION = "合成の説明です。\n2 行目の説明です。";

// ---- 部品 -------------------------------------------------------------------------------------

const main = (page: Page) => page.getByRole("main");

function fields(page: Page, locale: Locale) {
  const t = TEXTS[locale];
  return {
    name: page.getByLabel(t.name, { exact: true }),
    isPublic: page.getByLabel(t.isPublic, { exact: true }),
    description: page.getByLabel(t.description, { exact: true }),
    submit: page.getByRole("button", { name: t.submit, exact: true }),
    update: page.getByRole("button", { name: t.update, exact: true }),
  };
}

/** 新しい人でログインする（ナビの「ログイン」→ /login のボタンから。ログイン中のナビになるまで待つ） */
async function loginAsNewcomer(page: Page, options: Options): Promise<void> {
  await loginAtTop(page, options.locale, options.colorScheme, options.googleSub, SYNTHETIC_NAME[options.locale]);
}

/** 合成のユーザー1でログインする（読むだけ） */
async function loginAsLegacy(page: Page, options: Options): Promise<void> {
  await loginAtTop(page, options.locale, options.colorScheme, LEGACY_GOOGLE_SUB, LEGACY_NAME);
}

/** 作成の画面で旅程表を作り、詳細に移るまで待って、番号を返す（ログインした後に使う） */
async function createPlan(page: Page, locale: Locale, values: { name: string; isPublic?: boolean; description?: string }): Promise<number> {
  await gotoAndHydrate(page, "/plans/new", locale);
  const f = fields(page, locale);
  await f.name.fill(values.name);
  if (values.isPublic) await f.isPublic.check();
  if (values.description !== undefined) await f.description.fill(values.description);
  await f.submit.click();
  await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
  return Number(new URL(page.url()).pathname.split("/").at(-1));
}

/** 居酒屋一覧のフォームと同じ要求で、旅程表に店を足す（Origin はサイトのオリジン。付けないと入口の CSRF の確かめで 403） */
async function addShops(page: Page, planId: number, shops: readonly number[]): Promise<void> {
  const origin = new URL(page.url()).origin;
  for (const shop of shops) {
    const response = await page.request.post("/izakaya_plans?locale=ja", {
      form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": String(shop) },
      headers: { Origin: origin },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(303);
  }
  // 足した後の「旅程表に追加しました。」の知らせは Cookie に入っていて、次に開く画面に出てしまう。画面の撮影・検査では別の知らせ（並べ替えの失敗など）を見たいので、
  // 同じ Cookie を持つ要求で詳細を1回読んで、知らせを先に使い切らせる
  const consumed = await page.request.get(`/plans/${planId}?locale=ja`);
  expect(consumed.status()).toBe(200);
}

/** 新しい人でログインし、店 1・2・4・5 を足した旅程表を作る。番号を返す（開いた画面は旅程表の詳細のまま） */
async function createShowcasePlan(page: Page, options: Options, values: { name: string; isPublic?: boolean; description?: string }): Promise<number> {
  const planId = await createPlan(page, options.locale, values);
  await addShops(page, planId, SHOPS);
  return planId;
}

/** 詳細を開き直し、店のカードが並ぶのを待つ */
async function openDetail(page: Page, locale: Locale, planId: number, cardCount: number): Promise<void> {
  await gotoAndHydrate(page, `/plans/${planId}`, locale);
  await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
  await expect(main(page).getByRole("article")).toHaveCount(cardCount);
}

/** 詳細の「下へ」ボタン（読み上げの名前は「ボタンの文字 + 店名 + n 番目」） */
function downButton(page: Page, locale: Locale, shopName: string, position: number): Locator {
  const positionText = locale === "ja" ? `${position} 番目` : `No. ${position}`;
  return main(page).getByRole("button", { name: `${TEXTS[locale].down} ${shopName} ${positionText}`, exact: true });
}

// ---- 状態 -------------------------------------------------------------------------------------

/** 状態になるまで操作する。呼び出し側は、続けて撮る・測る（どちらも、移り変わりが終わった後） */
export async function openF5State(page: Page, state: F5State, options: Options): Promise<void> {
  await openF5StateInner(page, state, options);
  await waitForAnimations(page);
}

async function openF5StateInner(page: Page, state: F5State, options: Options): Promise<void> {
  const { locale, colorScheme } = options;
  const t = TEXTS[locale];

  switch (state) {
    case "plans-list": {
      // 未ログイン。合成データの公開中の旅程表だけが出る。「旅程表を作成(Googleログイン)」
      await open(page, "/plans", { locale, colorScheme });
      await waitForHydration(page);
      expect(await main(page).getByRole("article").count()).toBeGreaterThanOrEqual(SEED_PUBLIC_PLAN_COUNT);
      await settlePhotos(page, false);
      break;
    }
    case "plans-list-logged-in": {
      // 新しい人。店の入った旅程表（公開）と、店の無い旅程表（非公開。写真の代替の画像）。自分のカードに「編集」「削除」が出る
      await loginAsNewcomer(page, options);
      await createShowcasePlan(page, options, { name: SHOWCASE_NAME, isPublic: true, description: SHOWCASE_DESCRIPTION });
      await createPlan(page, locale, { name: SECOND_NAME });
      await gotoAndHydrate(page, "/plans", locale);
      // 並べて動く他の撮影・検査が同じ名前の公開の旅程表を作りうるので、同じ名前が複数あってもよい（自分の旅程表は作った日時が新しく、先頭に近い）
      await expect(main(page).getByRole("article", { name: SHOWCASE_NAME, exact: true }).first()).toBeVisible();
      await expect(main(page).getByRole("article", { name: SECOND_NAME, exact: true }).first()).toBeVisible();
      await settlePhotos(page, false);
      break;
    }
    case "plan-new": {
      await loginAsNewcomer(page, options);
      await gotoAndHydrate(page, "/plans/new", locale);
      await expect(fields(page, locale).name).toBeVisible();
      break;
    }
    case "plan-new-invalid": {
      // 空の名前で送る → 422。入れた値が残り、旅程タイトルの欄の下に理由、欄が aria-invalid（F7 からフォームの上の知らせは無い）
      await loginAsNewcomer(page, options);
      await gotoAndHydrate(page, "/plans/new", locale);
      const f = fields(page, locale);
      await f.name.fill("   ");
      await f.isPublic.check();
      await f.description.fill(SHOWCASE_DESCRIPTION.split("\n")[0]!);
      await f.submit.click();
      await expect(f.name).toHaveAttribute("aria-invalid", "true");
      await expect(main(page).getByText(t.nameBlank, { exact: true })).toBeVisible();
      break;
    }
    case "plan-edit": {
      // 自分の旅程表の編集の画面（今の値が入っている）
      await loginAsNewcomer(page, options);
      const planId = await createPlan(page, locale, { name: SHOWCASE_NAME, isPublic: true, description: SHOWCASE_DESCRIPTION });
      await gotoAndHydrate(page, `/plans/${planId}/edit`, locale);
      await expect(fields(page, locale).name).toHaveValue(SHOWCASE_NAME);
      await expect(fields(page, locale).update).toBeVisible();
      break;
    }
    case "plan-show-owner": {
      // 持ち主・公開中で「Xに投稿」あり。店が 4 件
      await loginAsNewcomer(page, options);
      const planId = await createShowcasePlan(page, options, { name: SHOWCASE_NAME, isPublic: true, description: SHOWCASE_DESCRIPTION });
      await openDetail(page, locale, planId, SHOPS.length);
      await expect(main(page).getByRole("link", { name: t.xShare, exact: true })).toBeVisible();
      await settlePhotos(page, false);
      break;
    }
    case "plan-show-other": {
      // 他人（合成のユーザー2）の公開中の旅程表を、合成のユーザー1で開く。持ち主の操作は出ない
      await loginAsLegacy(page, options);
      await openDetail(page, locale, OTHER_PUBLIC_PLAN_ID, DATASET.planItems.filter((i) => i.planId === OTHER_PUBLIC_PLAN_ID).length);
      await settlePhotos(page, false);
      break;
    }
    case "plan-show-unlisted": {
      // 合成のユーザー1の旅程表 6（先頭が載せていない店、次が place_id の無い店）。持ち主として開く（読むだけ）
      await loginAsLegacy(page, options);
      await openDetail(page, locale, UNLISTED_PLAN_ID, DATASET.planItems.filter((i) => i.planId === UNLISTED_PLAN_ID).length);
      await settlePhotos(page, false);
      break;
    }
    case "plan-reorder-failed": {
      // 並べ替えの保存の要求を 500 にして、先頭の店の「下へ」を押す。元の順に戻り、帯にサーバーの失敗の知らせが出る（F7）
      await loginAsNewcomer(page, options);
      const planId = await createShowcasePlan(page, options, { name: SHOWCASE_NAME, description: SHOWCASE_DESCRIPTION });
      await openDetail(page, locale, planId, SHOPS.length);
      await settlePhotos(page, false);
      await page.route(
        (url) => /^\/izakaya_plans\/[1-9][0-9]*\/reorder\.data$/.test(url.pathname),
        (route) => route.fulfill({ status: 500, contentType: "text/plain", body: "server error" }),
      );
      await downButton(page, locale, nameOf(SHOPS[0]!), 1).click();
      await expect(page.getByRole("alert").filter({ hasText: t.reorderFailed })).toBeVisible();
      // 元の順（先頭の店が先頭のまま）に戻っている
      await expect(main(page).getByRole("article").getByRole("heading", { level: 2 }).first()).toHaveText(nameOf(SHOPS[0]!));
      break;
    }
    case "izakayas-select": {
      // 新しい人で旅程表を 2 つ作り、居酒屋一覧を開く。一覧の上のプルダウンで新しい方を選んだ状態。各カードに「追加」
      await loginAsNewcomer(page, options);
      await createPlan(page, locale, { name: SECOND_NAME });
      await createPlan(page, locale, { name: SHOWCASE_NAME });
      await gotoAndHydrate(page, "/izakayas", locale);
      const select = main(page).getByRole("combobox", { name: t.selectPlan, exact: true });
      await expect(select).toBeVisible();
      await select.selectOption({ label: SHOWCASE_NAME });
      await expect(select).not.toHaveValue("");
      await settlePhotos(page, false);
      break;
    }
    case "profile-plans": {
      // 合成のユーザー1（読むだけ）。「作成した旅程表」の節に、自分の旅程表のカード（見るだけ。編集・削除は無い）
      await loginAsLegacy(page, options);
      await gotoAndHydrate(page, "/profile", locale);
      const plans = main(page).getByRole("region", { name: t.planList, exact: true });
      await expect(plans.getByRole("article")).toHaveCount(LEGACY_PLAN_COUNT);
      await settlePhotos(page, false);
      // PC 幅（画面の上の部分だけを撮る）では、「作成した旅程表」の見出しがヘッダーの下に来るまでスクロールする（お気に入りの節に隠れて、旅程表の節が写らないため）。スマホ幅は全体を撮る
      if ((page.viewportSize()?.width ?? 0) >= 768) {
        await plans.getByRole("heading", { level: 2, name: t.planList, exact: true }).evaluate((heading) => {
          heading.scrollIntoView({ block: "start" });
          window.scrollBy(0, -80); // 上に固定のヘッダー（高さ 57px）に見出しが隠れないよう、少し戻す
        });
      }
      break;
    }
  }
}
