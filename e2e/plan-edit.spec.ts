// 旅程表の編集と削除（specs/005-plans の spec.md の US4、quickstart.md の 3、contracts/http.md の R14〜R16・「更新」「削除」、
// contracts/screens.md の「共通」「旅程表一覧」「作成と編集」、research.md R-01・R-07・S-03・S-05、tasks.md T045）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。旅程表名・店名は
//   scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET から読む（このファイルに実データの値を書かない）
// - 合成のユーザー1（LEGACY_GOOGLE_SUB）の旅程表は読むだけ（編集の画面を開くだけで、更新も削除もしない）。
//   変えるテスト・消すテストは、uniqueGoogleSub の新しい人でログインして、その人の旅程表で行う
// - Google の地図・写真の部品の通信先への要求は、e2e/fixtures.ts が止めて、起きたらテストを失敗にする
// - ボタンを押す前に、画面が動き出す（<html data-hydrated>）のを待つ。JavaScript を止めた context だけは待たない
// - Playwright の request で GET・HEAD 以外を送るときは、Origin（サイトのオリジン）を付ける（付けないと入口の CSRF の確かめで 403。F3）
// - 受けない方法（GET・HEAD・OPTIONS など）の 404 は、経路のテスト（test/plans-route.test.ts）で確かめる（OPTIONS は入口が先に応える）
// - 削除の確認は画面の中の確認（Issue #85）。e2e/helpers/delete-confirm.ts の answerDeleteConfirm で答える
import type { Browser, BrowserContext, Cookie, Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { LEGACY_GOOGLE_SUB, loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";
import { acceptDeleteConfirmations, answerDeleteConfirm } from "./helpers/delete-confirm";
import { openPlanCardMenu, planCardMenu } from "./helpers/plan-card";

type Texts = {
  login: string;
  mypage: string;
  show: string;
  edit: string;
  del: string;
  confirmDelete: string;
  name: string;
  isPublic: string;
  description: string;
  create: string;
  update: string;
  back: string;
  updated: string;
  /** 欄の下の理由（F7 の field_errors.plan_*） */
  nameBlank: string;
  nameTooLong: string;
  descriptionTooLong: string;
  destroyed: string;
  notFound: string;
};

const TEXTS: Record<Locale, Texts> = {
  ja: {
    login: "Googleログイン",
    mypage: "マイページ",
    show: "見る",
    edit: "編集",
    del: "削除",
    confirmDelete: "削除しますか？",
    name: "旅程タイトル",
    isPublic: "他の人に公開する",
    description: "旅程の説明",
    create: "作成",
    update: "更新",
    back: "戻る",
    updated: "更新しました",
    nameBlank: "旅程タイトルを入力してください",
    nameTooLong: "旅程タイトルは 50 文字までです",
    descriptionTooLong: "旅程の説明は 500 文字までです",
    destroyed: "削除しました",
    notFound: "ページが見つかりません",
  },
  en: {
    login: "Google Login",
    mypage: "My Page",
    show: "View",
    edit: "Edit",
    del: "Delete",
    confirmDelete: "Are you sure you want to delete?",
    name: "Plan Title",
    isPublic: "Public Status",
    description: "Plan Description",
    create: "Create",
    update: "Update",
    back: "Back",
    updated: "Updated successfully",
    nameBlank: "Please enter a plan title",
    nameTooLong: "Plan title can be up to 50 characters",
    descriptionTooLong: "Plan description can be up to 500 characters",
    destroyed: "Deleted successfully",
    notFound: "Page not found",
  },
};

const LOCALES: Locale[] = ["ja", "en"];
const SESSION_COOKIE = "__Host-session";
/** 合成のユーザー1の名前（ログインで名前を変えないよう、同じ値を渡す。scripts/seed/synthetic.ts の user(1)） */
const LEGACY_NAME = "合成ユーザー1";

// ---- 合成データから決める期待の値 ------------------------------------------------------------

const PLANS = SYNTHETIC_SEED_DATASET.plans;
const planOf = (id: number) => PLANS.find((p) => p.id === id)!;
/** ユーザー1の名前の無い旅程表（非公開）・ユーザー1の公開中の旅程表・他人（ユーザー2）の公開中・非公開の旅程表 */
const UNTITLED_PLAN = 3;
const LEGACY_PUBLIC_PLAN = 7;
const OTHER_PUBLIC_PLAN = 5;
const OTHER_PRIVATE_PLAN = 4;
/** 載せている店（合成データの店 2） */
const SHOP = 2;

// ---- 画面の部品 --------------------------------------------------------------------------------

const main = (page: Page) => page.getByRole("main");
const cardOf = (page: Page, name: string) => main(page).getByRole("article", { name, exact: true });

function placeOf(page: Page): string {
  const url = new URL(page.url());
  return url.pathname + url.search;
}

/** ナビの「ログイン」→ /login のボタンから、一意の googleSub でログインする。ログイン中のナビになるまで待つ（F9。specs/009-design-refresh の tasks.md T013a） */
async function loginAs(page: Page, locale: Locale, googleSub: string, name = "合成の旅程表利用者"): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name });
  await open(page, "/", { locale });
  await loginViaNav(page, locale);
}

async function openList(page: Page, locale: Locale): Promise<void> {
  await open(page, "/plans", { locale });
  await waitForHydration(page);
}

/** 作成の画面で作り、詳細に移るまで待って、番号を返す（新しい人でログインした後に使う） */
async function createPlan(page: Page, locale: Locale, values: { name: string; isPublic?: boolean; description?: string }): Promise<number> {
  const t = TEXTS[locale];
  await open(page, "/plans/new", { locale });
  await waitForHydration(page);
  await page.getByLabel(t.name, { exact: true }).fill(values.name);
  if (values.isPublic) await page.getByLabel(t.isPublic, { exact: true }).check();
  if (values.description !== undefined) await page.getByLabel(t.description, { exact: true }).fill(values.description);
  await page.getByRole("button", { name: t.create, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
  return Number(new URL(page.url()).pathname.split("/").at(-1));
}

/** 編集の画面の欄 */
function fields(page: Page, locale: Locale) {
  const t = TEXTS[locale];
  return {
    name: page.getByLabel(t.name, { exact: true }),
    isPublic: page.getByLabel(t.isPublic, { exact: true }),
    description: page.getByLabel(t.description, { exact: true }),
    submit: page.getByRole("button", { name: t.update, exact: true }),
  };
}

/** 一意の接尾辞（他のテストが同時に作る旅程表と、名前が重ならないように） */
/**
 * 欄の下の理由を確かめる（F7。欄の aria-invalid、aria-describedby の最初の id が理由の文。specs/007-error-notices の contracts/screens.md の 3）。
 * 理由が null なら、欄は誤りでない（aria-invalid が無い）
 */
async function expectFieldReason(page: Page, field: Locator, reason: string | null): Promise<void> {
  if (reason === null) {
    await expect(field).not.toHaveAttribute("aria-invalid", "true");
    return;
  }
  await expect(field).toHaveAttribute("aria-invalid", "true");
  const reasonId = ((await field.getAttribute("aria-describedby")) ?? "").split(" ")[0]!;
  await expect(page.locator(`[id="${reasonId}"]`)).toHaveText(reason);
}

function suffixOf(testInfo: Parameters<typeof uniqueGoogleSub>[0]): string {
  return uniqueGoogleSub(testInfo).slice(-10);
}

/** 別の context を作り、Cookie を入れる（外部への通信は止める） */
async function newContextWith(browser: Browser, baseURL: string, cookies: Cookie[], javaScriptEnabled: boolean): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL, javaScriptEnabled });
  await context.route(
    (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
    (route) => route.abort("blockedbyclient"),
  );
  await context.addCookies(cookies);
  return context;
}

/** 旅程表に店を足す（Playwright の request。持ち主のログインの Cookie が要る） */
async function addShop(page: Page, baseURL: string, planId: number, izakayaId: number): Promise<void> {
  const response = await page.request.post("/izakaya_plans?locale=ja", {
    form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": String(izakayaId) },
    headers: { Origin: baseURL },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
  expect(response.headers()["location"]).toBe(`/plans/${planId}?locale=ja`);
}

// ---- 編集 ------------------------------------------------------------------------------------

test.describe("旅程表を編集する", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 一覧の「${TEXTS[locale].edit}」から編集の画面（今の値・4行の説明の欄）に移り、変えて「${TEXTS[locale].update}」を押すと、詳細に戻って知らせと新しい値が出る`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      const suffix = suffixOf(testInfo);
      const before = `合成の編集前の旅程表 ${suffix}`;
      const after = `合成の編集後の旅程表 ${suffix}`;
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const id = await createPlan(page, locale, { name: before, description: "合成の編集前の説明" });

      await openList(page, locale);
      // 「編集」は「…」の中（F22）
      await openPlanCardMenu(cardOf(page, before));
      const edit = cardOf(page, before).getByRole("link", { name: `${t.edit} ${before}`, exact: true });
      await expect(edit).toHaveAttribute("href", `/plans/${id}/edit?locale=${locale}`);
      await edit.click();
      await expect(page).toHaveURL(new RegExp(`/plans/${id}/edit\\?locale=${locale}$`));

      // 今の値が入っている。公開は外れた状態の、ふつうのチェックボックス。説明の欄は4行の textarea
      const f = fields(page, locale);
      await expect(f.name).toHaveValue(before);
      await expect(f.isPublic).not.toBeChecked();
      await expect(f.isPublic).toHaveAttribute("type", "checkbox");
      await expect(f.description).toHaveValue("合成の編集前の説明");
      expect(await f.description.evaluate((element) => element.tagName)).toBe("TEXTAREA");
      await expect(f.description).toHaveAttribute("rows", "4");
      // フォームは POST で /plans/<番号> へ。「戻る」は一覧へ
      const form = main(page).locator("form");
      await expect(form).toHaveAttribute("method", "post");
      await expect(form).toHaveAttribute("action", `/plans/${id}?locale=${locale}`);
      await expect(main(page).getByRole("link", { name: t.back, exact: true })).toHaveAttribute("href", `/plans?locale=${locale}`);

      await f.name.fill(after);
      await f.isPublic.check();
      await f.description.fill("合成の編集後の説明\n2 行目");
      await f.submit.click();

      // 詳細に戻り、知らせと新しい値。言語の指定は保たれる
      await expect(page).toHaveURL(new RegExp(`/plans/${id}\\?locale=${locale}$`));
      await expect(page.getByRole("status").filter({ hasText: t.updated })).toBeVisible();
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(after);
      await expect(page.getByTestId("plan-description")).toHaveText("合成の編集後の説明\n2 行目");

      // 編集の画面を開き直すと、新しい値（公開に印）
      await open(page, `/plans/${id}/edit`, { locale });
      await expect(fields(page, locale).name).toHaveValue(after);
      await expect(fields(page, locale).isPublic).toBeChecked();
    });
  }

  for (const locale of LOCALES) {
    test(`${locale}: 空の名前で「${TEXTS[locale].update}」を押すと、編集の画面（/plans/<番号>/edit）のまま欄の下の理由が出て（フォームの上の知らせは無い）、入れた値が残り、名前の欄にフォーカスが移る。読み直すと詳細で、何も変わっていない`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      const original = `合成の変えない旅程表 ${suffixOf(testInfo)}`;
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const id = await createPlan(page, locale, { name: original, description: "合成の説明" });

      await open(page, `/plans/${id}/edit`, { locale });
      await waitForHydration(page);
      const f = fields(page, locale);
      await f.name.fill("   ");
      await f.isPublic.check();
      await f.description.fill("残る説明");
      await f.submit.click();

      // JavaScript があるときは、画面を移らずに送る（F7 の S-04）ので、URL は編集の画面のまま
      await expect(page).toHaveURL(new RegExp(`/plans/${id}/edit\\?locale=${locale}$`));
      const after = fields(page, locale);
      await expectFieldReason(page, after.name, t.nameBlank);
      await expectFieldReason(page, after.description, null);
      await expect(after.name).toBeFocused();
      await expect(page.getByRole("alert")).toHaveCount(0);
      // 入れた値が残る。説明は4行の欄
      await expect(after.name).toHaveValue("   ");
      await expect(after.isPublic).toBeChecked();
      await expect(after.description).toHaveValue("残る説明");
      expect(await after.description.evaluate((element) => element.tagName)).toBe("TEXTAREA");
      // フォームの action は変わらず /plans/<番号>
      await expect(main(page).locator("form")).toHaveAttribute("action", `/plans/${id}?locale=${locale}`);

      // 詳細を開くと、何も変わっていない
      await page.goto(`/plans/${id}?locale=${locale}`);
      await expect(main(page).locator("form")).toHaveCount(0);
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(original);
      await expect(page.getByTestId("plan-description")).toHaveText("合成の説明");
    });
  }

  test("名前が 51 文字・説明が 501 文字だと通らない（その欄の下に理由）。50 文字・500 文字は通る", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "ja", { name: `合成の旅程表 ${suffixOf(testInfo)}` });

    await open(page, `/plans/${id}/edit`, { locale: "ja" });
    await waitForHydration(page);
    await fields(page, "ja").name.fill("あ".repeat(51));
    await fields(page, "ja").submit.click();
    await expectFieldReason(page, fields(page, "ja").name, TEXTS.ja.nameTooLong);

    await open(page, `/plans/${id}/edit`, { locale: "ja" });
    await waitForHydration(page);
    await fields(page, "ja").description.fill("い".repeat(501));
    await fields(page, "ja").submit.click();
    await expectFieldReason(page, fields(page, "ja").description, TEXTS.ja.descriptionTooLong);
    await expectFieldReason(page, fields(page, "ja").name, null);
    await expect(fields(page, "ja").description).toBeFocused();

    await open(page, `/plans/${id}/edit`, { locale: "ja" });
    await waitForHydration(page);
    await fields(page, "ja").name.fill("う".repeat(50));
    await fields(page, "ja").description.fill("え".repeat(500));
    await fields(page, "ja").submit.click();
    await expect(page).toHaveURL(new RegExp(`/plans/${id}\\?locale=ja$`));
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("う".repeat(50));
  });

  test("合成のユーザー1で、名前の無い旅程表の編集の画面を開くと、名前の欄が空（読むだけで、更新しない）", async ({ page }) => {
    await loginAs(page, "ja", LEGACY_GOOGLE_SUB, LEGACY_NAME);
    await open(page, `/plans/${UNTITLED_PLAN}/edit`, { locale: "ja" });
    await waitForHydration(page);
    const f = fields(page, "ja");
    await expect(f.name).toBeVisible();
    await expect(f.name).toHaveValue("");
    await expect(f.isPublic).not.toBeChecked();
    await expect(f.description).toHaveValue("");
  });

  test("JavaScript を切った文脈でも、編集できる（ふつうのフォームの POST）。失敗でもフォームが出て値が残る", async ({ page, browser, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "ja", { name: `合成の旅程表 ${suffixOf(testInfo)}` });
    const cookies = await page.context().cookies();
    expect(cookies.some((cookie) => cookie.name === SESSION_COOKIE)).toBe(true);

    const context = await newContextWith(browser, baseURL!, cookies, false);
    try {
      const plain = await context.newPage();
      await plain.goto(`/plans/${id}/edit?locale=ja`);
      await plain.getByLabel(TEXTS.ja.name, { exact: true }).fill("合成の JavaScript なしの更新後");
      await plain.getByRole("button", { name: TEXTS.ja.update, exact: true }).click();
      await expect(plain).toHaveURL(new RegExp(`/plans/${id}\\?locale=ja$`));
      await expect(plain.getByRole("heading", { level: 1 })).toHaveText("合成の JavaScript なしの更新後");
      await expect(plain.getByRole("status").filter({ hasText: TEXTS.ja.updated })).toBeVisible();

      await plain.goto(`/plans/${id}/edit?locale=ja`);
      await plain.getByLabel(TEXTS.ja.name, { exact: true }).fill("");
      await plain.getByLabel(TEXTS.ja.description, { exact: true }).fill("残る説明");
      await plain.getByRole("button", { name: TEXTS.ja.update, exact: true }).click();
      await expect(plain).toHaveURL(new RegExp(`/plans/${id}\\?locale=ja$`));
      await expectFieldReason(plain, plain.getByLabel(TEXTS.ja.name, { exact: true }), TEXTS.ja.nameBlank);
      await expect(plain.getByLabel(TEXTS.ja.name, { exact: true })).toHaveAttribute("autofocus", "");
      await expect(plain.getByRole("alert")).toHaveCount(0);
      await expect(plain.getByLabel(TEXTS.ja.description, { exact: true })).toHaveValue("残る説明");
    } finally {
      await context.close();
    }
  });
});

// ---- 一覧の「編集」「削除」 --------------------------------------------------------------------

test.describe("旅程表一覧の持ち主の操作", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 自分のカードにだけ「${TEXTS[locale].edit}」「${TEXTS[locale].del}」があり、他人の公開中のカードと未ログインでは無い`, async ({ page, browser, baseURL }, testInfo) => {
      const t = TEXTS[locale];
      const own = `合成の自分の旅程表 ${suffixOf(testInfo)}`;
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const id = await createPlan(page, locale, { name: own, isPublic: true });
      await openList(page, locale);

      // 自分のカード: 名前のリンクと「…」の中の「編集」「削除」（F22）。読み上げの名前は「ボタンの文字 + 見出し」
      const mine = cardOf(page, own);
      await expect(mine.getByRole("heading", { level: 2 }).getByRole("link")).toHaveAttribute("href", `/plans/${id}?locale=${locale}`);
      await expect(planCardMenu(mine)).toBeVisible();
      await openPlanCardMenu(mine);
      await expect(mine.getByRole("link", { name: `${t.edit} ${own}`, exact: true })).toHaveAttribute("href", `/plans/${id}/edit?locale=${locale}`);
      await expect(mine.getByRole("button", { name: `${t.del} ${own}`, exact: true })).toBeEnabled();
      // 他人の公開中のカード（合成のユーザー1・2の旅程表）には、名前のリンクのほかの操作（「…」も）が無い
      for (const planId of [LEGACY_PUBLIC_PLAN, OTHER_PUBLIC_PLAN]) {
        const other = cardOf(page, planOf(planId).name!);
        await expect(other).toBeVisible();
        await expect(other.getByRole("link")).toHaveCount(1);
        await expect(other.getByRole("button")).toHaveCount(0);
        await expect(other.getByRole("link", { name: t.edit })).toHaveCount(0);
        await expect(other.getByRole("button", { name: t.del })).toHaveCount(0);
        await expect(planCardMenu(other)).toHaveCount(0);
      }

      // 未ログイン（別の context）では、公開中の自分のカードも名前のリンクだけ（「…」も無い）
      const context = await newContextWith(browser, baseURL!, [], true);
      try {
        const anonymous = await context.newPage();
        await openList(anonymous, locale);
        const card = cardOf(anonymous, own);
        await expect(card).toBeVisible();
        await expect(card.getByRole("link")).toHaveCount(1);
        await expect(card.getByRole("button")).toHaveCount(0);
        await expect(planCardMenu(card)).toHaveCount(0);
      } finally {
        await context.close();
      }
    });
  }

  test("合成のユーザー1の一覧: 自分の旅程表（公開・非公開）にだけ「編集」「削除」があり、ユーザー2の公開中には無い（読むだけ）", async ({ page }) => {
    await loginAs(page, "ja", LEGACY_GOOGLE_SUB, LEGACY_NAME);
    await openList(page, "ja");
    for (const planId of [LEGACY_PUBLIC_PLAN, 1]) {
      const card = cardOf(page, planOf(planId).name!);
      await openPlanCardMenu(card);
      await expect(card.getByRole("link", { name: new RegExp(`^${TEXTS.ja.edit} `) })).toHaveCount(1);
      await expect(card.getByRole("button", { name: new RegExp(`^${TEXTS.ja.del} `) })).toHaveCount(1);
    }
    // 名前の無い旅程表（自分の非公開）も「編集」「削除」がある。読み上げの名前は「名前なし」を含む
    const untitled = cardOf(page, "名前なし");
    await openPlanCardMenu(untitled);
    await expect(untitled.getByRole("link", { name: "編集 名前なし", exact: true })).toHaveAttribute("href", `/plans/${UNTITLED_PLAN}/edit?locale=ja`);
    await expect(untitled.getByRole("button", { name: "削除 名前なし", exact: true })).toBeEnabled();
    const other = cardOf(page, planOf(OTHER_PUBLIC_PLAN).name!);
    await expect(other.getByRole("link", { name: new RegExp(`^${TEXTS.ja.edit} `) })).toHaveCount(0);
    await expect(other.getByRole("button")).toHaveCount(0);
    await expect(planCardMenu(other)).toHaveCount(0);
  });
});

// ---- 削除 ------------------------------------------------------------------------------------

test.describe("旅程表を削除する", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 一覧の「${TEXTS[locale].del}」で確認が出て、取り消すと消えず、確かめると消えて一覧に戻り「${TEXTS[locale].destroyed}」。消した旅程表の詳細・編集の画面は 404`, async ({ page, baseURL }, testInfo) => {
      const t = TEXTS[locale];
      const name = `合成の削除する旅程表 ${suffixOf(testInfo)}`;
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const id = await createPlan(page, locale, { name, description: "合成の説明" });
      await addShop(page, baseURL!, id, SHOP);

      await openList(page, locale);
      const card = cardOf(page, name);
      await openPlanCardMenu(card);
      const del = card.getByRole("button", { name: `${t.del} ${name}`, exact: true });

      // 取り消すと、何も送らずに消えない
      const messages: string[] = [];
      await del.click();
      messages.push(await answerDeleteConfirm(page, "cancel"));
      expect(messages).toEqual([t.confirmDelete]);
      await expect(card).toBeVisible();
      expect(placeOf(page)).toBe(`/plans?locale=${locale}`);

      // 確かめると消えて、一覧に戻る。知らせ（success）
      await del.click();
      messages.push(await answerDeleteConfirm(page, "confirm"));
      await expect(page.getByRole("status").filter({ hasText: t.destroyed })).toBeVisible();
      expect(placeOf(page)).toBe(`/plans?locale=${locale}`);
      await expect(main(page).getByRole("article", { name, exact: true })).toHaveCount(0);
      expect(messages).toEqual([t.confirmDelete, t.confirmDelete]);

      // 消した旅程表の詳細と編集の画面は、404 のエラーページ（表示中の言語）
      for (const path of [`/plans/${id}`, `/plans/${id}/edit`]) {
        const response = await page.goto(`${path}?locale=${locale}`);
        expect(response?.status(), path).toBe(404);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.notFound);
      }
      // 「戻る」でも同じ（ブラウザの履歴に残っていても、中身は出ない）
      await page.goBack();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.notFound);
    });
  }

  test("合成の店を載せた旅程表を消すと、旅程表の店も消える（詳細の中身は 404 のページで読めない）。ほかの人の旅程表は残る", async ({ page, baseURL }, testInfo) => {
    const name = `合成の店つきの旅程表 ${suffixOf(testInfo)}`;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "ja", { name });
    await addShop(page, baseURL!, id, SHOP);
    await addShop(page, baseURL!, id, SHOP);
    await open(page, `/plans/${id}`, { locale: "ja" });
    await expect(main(page).getByRole("article")).toHaveCount(2);

    await openList(page, "ja");
    await acceptDeleteConfirmations(page);
    await openPlanCardMenu(cardOf(page, name));
    await cardOf(page, name).getByRole("button", { name: `${TEXTS.ja.del} ${name}`, exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: TEXTS.ja.destroyed })).toBeVisible();

    expect((await page.goto(`/plans/${id}?locale=ja`))?.status()).toBe(404);
    // 他の旅程表（合成データの公開中）は残っている
    await openList(page, "ja");
    await expect(cardOf(page, planOf(OTHER_PUBLIC_PLAN).name!)).toBeVisible();
  });

  test("JavaScript を切った文脈では、一覧の「削除」と詳細の店の「削除」が押せない（disabled。C-022）。消えない", async ({ page, browser, baseURL }, testInfo) => {
    const name = `合成の JavaScript なしの旅程表 ${suffixOf(testInfo)}`;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "ja", { name });
    await addShop(page, baseURL!, id, SHOP);
    const cookies = await page.context().cookies();

    const context = await newContextWith(browser, baseURL!, cookies, false);
    try {
      const plain = await context.newPage();
      await plain.goto("/plans?locale=ja");
      // 「…」は JavaScript が無くても開ける（<details>。F22 の S-03 の A）
      await openPlanCardMenu(cardOf(plain, name));
      const del = cardOf(plain, name).getByRole("button", { name: `${TEXTS.ja.del} ${name}`, exact: true });
      await expect(del).toBeVisible();
      await expect(del).toBeDisabled();
      // 「編集」は JavaScript が無くてもリンクで開ける
      await expect(cardOf(plain, name).getByRole("link", { name: `${TEXTS.ja.edit} ${name}`, exact: true })).toHaveAttribute("href", `/plans/${id}/edit?locale=ja`);

      await plain.goto(`/plans/${id}?locale=ja`);
      const itemDelete = main(plain).getByRole("button", { name: new RegExp(`^${TEXTS.ja.del} `) });
      await expect(itemDelete).toHaveCount(1);
      await expect(itemDelete).toBeDisabled();
    } finally {
      await context.close();
    }
    // 旅程表は残っている
    await openList(page, "ja");
    await expect(cardOf(page, name)).toBeVisible();
  });
});

// ---- 本人以外・未ログイン -----------------------------------------------------------------------

test.describe("本人以外は何も変えられない", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 他人の旅程表（公開中・非公開）の編集の画面は 404 のエラーページ。無い番号・番号の形が合わない URL も 404`, async ({ page }, testInfo) => {
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      for (const id of [OTHER_PUBLIC_PLAN, OTHER_PRIVATE_PLAN, LEGACY_PUBLIC_PLAN, 999999, 2]) {
        const response = await page.goto(`/plans/${id}/edit?locale=${locale}`);
        expect(response?.status(), String(id)).toBe(404);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(TEXTS[locale].notFound);
      }
      for (const id of ["0", "01", "1-x", "1234567890"]) {
        const response = await page.goto(`/plans/${id}/edit?locale=${locale}`);
        expect(response?.status(), id).toBe(404);
      }
    });
  }

  test("他人の旅程表の更新・削除の要求は 404 で、何も変わらない（検証に通らない値でも 404）", async ({ page, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const origin = { Origin: baseURL! };
    for (const id of [OTHER_PUBLIC_PLAN, OTHER_PRIVATE_PLAN, LEGACY_PUBLIC_PLAN]) {
      for (const method of ["patch", "put", "post"] as const) {
        for (const name of ["乗っ取り", ""]) {
          const response = await page.request[method](`/plans/${id}?locale=ja`, { form: { "plan[name]": name }, headers: origin, maxRedirects: 0 });
          expect(response.status(), `${method} ${id} ${name}`).toBe(404);
        }
      }
      const response = await page.request.delete(`/plans/${id}?locale=ja`, { headers: origin, maxRedirects: 0 });
      expect(response.status(), `delete ${id}`).toBe(404);
    }
    // 何も変わらない（他人の公開中の旅程表は、名前もカードも元のまま）
    await openList(page, "ja");
    for (const id of [OTHER_PUBLIC_PLAN, LEGACY_PUBLIC_PLAN]) await expect(cardOf(page, planOf(id).name!)).toBeVisible();
    await expect(main(page).getByText("乗っ取り")).toHaveCount(0);
  });

  test("未ログイン: 編集の画面は /login へ（戻り先は編集の画面）。更新は /login（戻り先は編集の画面）、削除は /login（戻り先は一覧）。何も変わらない", async ({ page, request, baseURL }) => {
    await page.goto("/plans/1/edit?locale=en");
    const loginUrl = new URL(page.url());
    expect(loginUrl.pathname).toBe("/login");
    expect(loginUrl.searchParams.get("locale")).toBe("en");
    expect(loginUrl.searchParams.get("return_to")).toBe("/plans/1/edit?locale=en");

    const origin = { Origin: baseURL! };
    for (const method of ["patch", "put", "post"] as const) {
      const response = await request[method]("/plans/1?locale=en", { form: { "plan[name]": "合成の未ログインの更新" }, headers: origin, maxRedirects: 0 });
      expect(response.status(), method).toBe(302);
      expect(response.headers()["location"], method).toBe(`/login?locale=en&return_to=${encodeURIComponent("/plans/1/edit?locale=en")}`);
    }
    const del = await request.delete("/plans/1?locale=en", { headers: origin, maxRedirects: 0 });
    expect(del.status()).toBe(302);
    expect(del.headers()["location"]).toBe(`/login?locale=en&return_to=${encodeURIComponent("/plans?locale=en")}`);

    // 何も変わらない（公開中の旅程表の名前は元のまま）
    await page.goto("/plans/1?locale=ja");
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(planOf(1).name!);
  });
});
