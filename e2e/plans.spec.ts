// 旅程表の作成・一覧・詳細（specs/005-plans の spec.md の US1、quickstart.md の 3、contracts/http.md の R10〜R13・「作成」、contracts/screens.md の
// 「共通」「旅程表一覧」「作成と編集」「詳細」、research.md S-04・S-07・R-01・R-08・R-09、tasks.md T016）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。旅程表名・店名・place_id は
//   scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET と SYNTHETIC_SEED_EXTRAS から読む（このファイルに値を書かない）
// - 合成のユーザー1（LEGACY_GOOGLE_SUB）の旅程表は読むだけ。旅程表を作るテストは、uniqueGoogleSub の新しい人でログインしてから作る
// - Google の地図・写真の部品の通信先（maps.googleapis.com など）への要求は、e2e/fixtures.ts が止めて、起きたらテストを失敗にする
// - 「編集」「削除」の操作は e2e/plan-edit.spec.ts（US4）、並べ替え・店を外す・「居酒屋を追加」はほかの spec で確かめるので、ここでは確かめない（旅程表一覧に「編集」「削除」の有無だけ確かめる）
// - ボタンを押す前に、画面が動き出す（<html data-hydrated>）のを待つ。JavaScript を止めた context だけは待たない
// - Playwright の request で GET・HEAD 以外を送るときは、Origin（サイトのオリジン）を付ける（付けないと入口の CSRF の確かめで 403。F3）
import type { Browser, BrowserContext, Cookie, Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { openF5State } from "./helpers/f5-screens";
import { LEGACY_GOOGLE_SUB, loginPageButton, loginViaNav, mainNav, navMypageLink, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";
import { openPlanCardMenu } from "./helpers/plan-card";

type Texts = {
  /** `plans.show.position` の `{n}` を埋めたもの（F22。店名のリンクの説明） */
  position: (n: number) => string;
  login: string;
  mypage: string;
  create: string;
  createLogin: string;
  show: string;
  edit: string;
  del: string;
  details: string;
  name: string;
  isPublic: string;
  description: string;
  nameHint: string;
  descriptionHint: string;
  submit: string;
  back: string;
  untitled: string;
  share: string;
  goHere: string;
  mineHeading: string;
  othersHeading: string;
  itemCount: (n: number) => string;
  unavailable: string;
  created: string;
  /** 動き出した後の残りの文字数（F7 の char_count.remaining。空の欄） */
  nameRemaining: string;
  descriptionRemaining: string;
  /** 欄の下の理由（F7 の field_errors.plan_*） */
  nameBlank: string;
  nameTooLong: string;
  descriptionTooLong: string;
  privatePlan: string;
  photoAlt: string;
};

const TEXTS: Record<Locale, Texts> = {
  ja: {
    position: (n) => `${n} 番目`,
    login: "Googleログイン",
    mypage: "マイページ",
    create: "旅程表を作成",
    createLogin: "旅程表を作成(Googleログイン)",
    show: "見る",
    edit: "編集",
    del: "削除",
    details: "詳細",
    name: "旅程タイトル",
    isPublic: "他の人に公開する",
    description: "旅程の説明",
    nameHint: "必須・50 文字まで",
    descriptionHint: "500 文字まで",
    submit: "作成",
    back: "戻る",
    untitled: "名前なし",
    share: "共有",
    goHere: "ここへ行く",
    mineHeading: "自分の旅程表",
    othersHeading: "みんなの旅程表",
    itemCount: (n) => `${n}店`,
    unavailable: "今は見られない店",
    created: "旅程表を作成しました",
    nameRemaining: "残り 50 文字",
    descriptionRemaining: "残り 500 文字",
    nameBlank: "旅程タイトルを入力してください",
    nameTooLong: "旅程タイトルは 50 文字までです",
    descriptionTooLong: "旅程の説明は 500 文字までです",
    privatePlan: "この旅程表は非公開です",
    photoAlt: "居酒屋の写真",
  },
  en: {
    position: (n) => `No. ${n}`,
    login: "Google Login",
    mypage: "My Page",
    create: "Create Itinerary",
    createLogin: "Create Itinerary (Google Login)",
    show: "View",
    edit: "Edit",
    del: "Delete",
    details: "Details",
    name: "Plan Title",
    isPublic: "Public Status",
    description: "Plan Description",
    nameHint: "Required. Up to 50 characters.",
    descriptionHint: "Up to 500 characters.",
    submit: "Create",
    back: "Back",
    untitled: "Untitled",
    share: "Share",
    goHere: "Go here",
    mineHeading: "My itineraries",
    othersHeading: "Everyone's itineraries",
    itemCount: (n) => `Izakayas: ${n}`,
    unavailable: "Currently unavailable",
    created: "Plan created successfully",
    nameRemaining: "50 characters left",
    descriptionRemaining: "500 characters left",
    nameBlank: "Please enter a plan title",
    nameTooLong: "Plan title can be up to 50 characters",
    descriptionTooLong: "Plan description can be up to 500 characters",
    privatePlan: "This plan is private",
    photoAlt: "Izakaya photo",
  },
};

const LOCALES: Locale[] = ["ja", "en"];
const SESSION_COOKIE = "__Host-session";
/** 合成のユーザー1の名前（ログインで名前を変えないよう、同じ値を渡す。scripts/seed/synthetic.ts の user(1)） */
const LEGACY_NAME = "合成ユーザー1";

// ---- 合成データから決める期待の値 ------------------------------------------------------------

const PLANS = SYNTHETIC_SEED_DATASET.plans;
const planOf = (id: number) => PLANS.find((p) => p.id === id)!;
const nameOf = (izakayaId: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === izakayaId)!.name;
const placeIdOf = (izakayaId: number): string => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === izakayaId)!.placeId!;
const itemsOf = (planId: number) => SYNTHETIC_SEED_DATASET.planItems.filter((i) => i.planId === planId).sort((a, b) => a.position - b.position);

/** 公開中の旅程表（新しい順）・合成のユーザー2の公開中・合成のユーザー2の非公開・合成のユーザー1の載せていない店入り（非公開）・名前の無い旅程表（ユーザー1・非公開） */
const PUBLIC_PLAN_IDS = [7, 5, 1];
const OTHER_PUBLIC_PLAN = 5;
const OTHER_PRIVATE_PLAN = 4;
const UNLISTED_PLAN = 6;
const UNTITLED_PLAN = 3;
const MANY_PLAN = 7;

// ---- 画面の部品 --------------------------------------------------------------------------------

const main = (page: Page) => page.getByRole("main");
const cards = (page: Page) => main(page).getByRole("article");
const cardOf = (page: Page, name: string) => main(page).getByRole("article", { name, exact: true });
/** 旅程表一覧のカードの見出し（C-048 で「自分の旅程表」「みんなの旅程表」の節〈h2〉に分けたので h3） */
const cardHeadings = (page: Page) => cards(page).getByRole("heading", { level: 3 });
/** 旅程表の詳細の店のカードの見出し（h2） */
const itemHeadings = (page: Page) => cards(page).getByRole("heading", { level: 2 });
/** 旅程表一覧の節（C-048） */
const mineSection = (page: Page) => main(page).getByTestId("plans-mine");
const othersSection = (page: Page) => main(page).getByTestId("plans-others");

function listPath(locale: Locale): string {
  return `/plans?locale=${locale}`;
}

/** ナビの「ログイン」→ /login のボタンから、一意の googleSub でログインする。ログイン中のナビになるまで待つ（F9。specs/009-design-refresh の tasks.md T013a） */
async function loginAs(page: Page, locale: Locale, googleSub: string, name = "合成の旅程表利用者"): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name });
  await open(page, "/", { locale });
  await loginViaNav(page, locale);
}

/** 合成のユーザー1でログインする（読むだけ。名前を変えない） */
async function loginAsLegacy(page: Page, locale: Locale): Promise<void> {
  await loginAs(page, locale, LEGACY_GOOGLE_SUB, LEGACY_NAME);
}

async function openList(page: Page, locale: Locale): Promise<void> {
  await open(page, "/plans", { locale });
  await waitForHydration(page);
}

async function openNew(page: Page, locale: Locale): Promise<void> {
  await open(page, "/plans/new", { locale });
  await waitForHydration(page);
}

function placeOf(page: Page): string {
  const url = new URL(page.url());
  return url.pathname + url.search;
}

/** 作成の画面の欄 */
function fields(page: Page, locale: Locale) {
  const t = TEXTS[locale];
  return {
    name: page.getByLabel(t.name, { exact: true }),
    isPublic: page.getByLabel(t.isPublic, { exact: true }),
    description: page.getByLabel(t.description, { exact: true }),
    submit: page.getByRole("button", { name: t.submit, exact: true }),
  };
}

/** 作成の画面で入れて「作成」を押す */
async function submitNew(page: Page, locale: Locale, values: { name: string; isPublic?: boolean; description?: string }): Promise<void> {
  const f = fields(page, locale);
  await f.name.fill(values.name);
  if (values.isPublic) await f.isPublic.check();
  if (values.description !== undefined) await f.description.fill(values.description);
  await f.submit.click();
}

/** 作成して詳細に移るまで（新しい人でログインした後に使う） */
async function createPlan(page: Page, locale: Locale, values: { name: string; isPublic?: boolean; description?: string }): Promise<number> {
  await openNew(page, locale);
  await submitNew(page, locale, values);
  await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
  return Number(new URL(page.url()).pathname.split("/").at(-1));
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

async function textsOf(locator: Locator): Promise<string[]> {
  return (await locator.allTextContents()).map((text) => text.trim());
}

// ---- 一覧（未ログイン） -------------------------------------------------------------------------

test.describe("旅程表一覧（未ログイン）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 公開中の旅程表だけが、作った日時の新しい順にカードで出る。見出しの旅程表名が詳細へのリンク（F22。「見る」は無い）で、編集・削除・「…」は無い`, async ({ page }) => {
      const t = TEXTS[locale];
      await openList(page, locale);

      const expectedNames = PUBLIC_PLAN_IDS.map((id) => planOf(id).name!);
      // 他のテストが作る公開の旅程表も混ざりうるので、合成データの3件の並びだけを確かめる
      const names = await textsOf(cardHeadings(page));
      expect(names.filter((name) => expectedNames.includes(name))).toEqual(expectedNames);
      // 非公開の旅程表は出ない
      expect(names).not.toContain(planOf(OTHER_PRIVATE_PLAN).name);
      expect(names).not.toContain(planOf(UNLISTED_PLAN).name);
      // 未ログインは「みんなの旅程表」の節だけ（C-048）
      await expect(mineSection(page)).toHaveCount(0);
      await expect(othersSection(page).getByRole("heading", { level: 2 })).toHaveText(t.othersHeading);
      for (const id of PUBLIC_PLAN_IDS) await expect(othersSection(page).getByRole("article", { name: planOf(id).name!, exact: true })).toHaveCount(1);

      for (const id of PUBLIC_PLAN_IDS) {
        const card = cardOf(page, planOf(id).name!);
        // 見出しは旅程表名で、詳細へのリンク（F22。「見る」は外した）
        await expect(card.getByRole("heading", { level: 3 })).toHaveText(planOf(id).name!);
        const view = card.getByRole("heading", { level: 3 }).getByRole("link", { name: planOf(id).name!, exact: true });
        await expect(view).toHaveAttribute("href", `/plans/${id}?locale=${locale}`);
        await expect(card.getByRole("link", { name: new RegExp(`^${t.show} `) })).toHaveCount(0);
        await expect(card.getByRole("link")).toHaveCount(1);
        await expect(card.locator("summary")).toHaveCount(0);
        await expect(card.getByRole("button")).toHaveCount(0);
        await expect(card.getByRole("link", { name: t.edit })).toHaveCount(0);
        await expect(card.getByRole("button", { name: t.del })).toHaveCount(0);
        // 写真の場所は、並べた順の載せている店の1件目
        await expect(card.getByTestId("place-photo")).toHaveAttribute("data-place-id", placeIdOf(itemsOf(id)[0]!.izakayaId));
      }
    });
  }

  test("見出しの説明（h1）は無い。作成のボタンは「旅程表を作成(Googleログイン)」で、ログインしていないので /login へのリンク", async ({ page }) => {
    await openList(page, "ja");
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveCount(0);
    const login = main(page).getByRole("link", { name: TEXTS.ja.createLogin, exact: true });
    await expect(login).toBeVisible();
    // JavaScript が無くても /login へ移れるリンク（戻り先は作成の画面。言語を保つ）
    const href = new URL((await login.getAttribute("href"))!, "http://e2e.invalid");
    expect(href.pathname).toBe("/login");
    expect(href.searchParams.get("locale")).toBe("ja");
    expect(href.searchParams.get("return_to")).toBe("/plans/new?locale=ja");
    await expect(main(page).getByRole("link", { name: TEXTS.ja.create, exact: true })).toHaveCount(0);
  });

  // F9 から、「旅程表を作成(Googleログイン)」はその場でログインを始めず、/login へのふつうのリンク（FR-020、contracts/screens.md の 7、tasks.md T027）。
  // /login のボタンでログインすると、作成の画面に移る
  test("ログインの流れ（/login を経る）で、旅程表の作成の画面に移る（日本語）", async ({ page }, testInfo) => {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成の旅程表利用者" });
    await openList(page, "ja");
    await main(page).getByRole("link", { name: TEXTS.ja.createLogin, exact: true }).click();
    await expect(page).toHaveURL(
      (url) => url.pathname === "/login" && url.searchParams.get("locale") === "ja" && url.searchParams.get("return_to") === "/plans/new?locale=ja",
    );
    // その場でログインを始めていない（ログインの途中の印が無い）
    expect(await page.evaluate(() => window.sessionStorage.getItem("login.pending"))).toBeNull();
    await waitForHydration(page);
    await loginPageButton(page, "ja").click();
    await expect(navMypageLink(page, "ja")).toBeVisible();
    expect(placeOf(page)).toBe("/plans/new?locale=ja");
    await expect(fields(page, "ja").name).toBeVisible();
  });

  // F9 から、「旅程表を作成(Googleログイン)」はその場でログインを始めず、/login へのふつうのリンク（FR-020、contracts/screens.md の 7、tasks.md T027）。
  // /login のボタンでログインすると、作成の画面に移る
  test("ログインの流れ（/login を経る）で、旅程表の作成の画面に移る（英語の画面でも言語を保つ）", async ({ page }, testInfo) => {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成の旅程表利用者" });
    await openList(page, "en");
    await main(page).getByRole("link", { name: TEXTS.en.createLogin, exact: true }).click();
    await expect(page).toHaveURL(
      (url) => url.pathname === "/login" && url.searchParams.get("locale") === "en" && url.searchParams.get("return_to") === "/plans/new?locale=en",
    );
    // その場でログインを始めていない（ログインの途中の印が無い）
    expect(await page.evaluate(() => window.sessionStorage.getItem("login.pending"))).toBeNull();
    await waitForHydration(page);
    await loginPageButton(page, "en").click();
    await expect(navMypageLink(page, "en")).toBeVisible();
    expect(placeOf(page)).toBe("/plans/new?locale=en");
    await expect(fields(page, "en").name).toBeVisible();
  });

  test("未ログインで /plans/new を開くと、ログインの画面へ移る（戻り先は /plans/new?locale=<言語>）", async ({ page }) => {
    await page.goto("/plans/new?locale=en");
    const url = new URL(page.url());
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("locale")).toBe("en");
    expect(url.searchParams.get("return_to")).toBe("/plans/new?locale=en");
  });
});

// ---- 作成 ------------------------------------------------------------------------------------

test.describe("旅程表を作る", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 一覧の「${TEXTS[locale].create}」から作成の画面（1行の説明の欄・公開は外れた状態・決まりの説明）に移り、入れて「${TEXTS[locale].submit}」を押すと、詳細に移って知らせが出る`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await openList(page, locale);

      const create = main(page).getByRole("link", { name: t.create, exact: true });
      await expect(create).toHaveAttribute("href", `/plans/new?locale=${locale}`);
      await expect(main(page).getByRole("link", { name: t.createLogin, exact: true })).toHaveCount(0);
      await create.click();
      await expect(page).toHaveURL(new RegExp(`/plans/new\\?locale=${locale}$`));

      const f = fields(page, locale);
      await expect(f.name).toBeVisible();
      // 公開は外れた状態の、ふつうのチェックボックス。説明の欄は1行
      await expect(f.isPublic).not.toBeChecked();
      await expect(f.isPublic).toHaveAttribute("type", "checkbox");
      await expect(f.isPublic).toHaveAttribute("value", "1");
      expect(await f.description.evaluate((element) => element.tagName)).toBe("INPUT");
      // 欄の下の残りの文字数（動き出した後。欄の説明にもなる。動き出す前の決まりの説明は、JavaScript を切った文脈で確かめる。F7 の R-09）
      await expect(main(page).getByText(t.nameRemaining, { exact: true })).toBeVisible();
      await expect(main(page).getByText(t.descriptionRemaining, { exact: true })).toBeVisible();
      await expect(f.name).toHaveAccessibleDescription(t.nameRemaining);
      await expect(f.description).toHaveAccessibleDescription(t.descriptionRemaining);
      // maxlength は付けない（書記素の数え方がブラウザと合わない。F3 と同じ）
      await expect(f.name).not.toHaveAttribute("maxlength", /.*/);
      // フォームは POST で /plans へ。「戻る」は一覧へ
      const form = main(page).locator("form");
      await expect(form).toHaveAttribute("method", "post");
      await expect(form).toHaveAttribute("action", `/plans?locale=${locale}`);
      await expect(main(page).getByRole("link", { name: t.back, exact: true })).toHaveAttribute("href", `/plans?locale=${locale}`);

      await submitNew(page, locale, { name: "合成の新しい旅程表", isPublic: true, description: "合成の説明です" });
      await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
      await expect(page.getByRole("status").filter({ hasText: t.created })).toBeVisible();
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("合成の新しい旅程表");
      await expect(main(page).getByText("合成の説明です", { exact: true })).toBeVisible();
    });
  }

  // 送っている間の「作成」は、押せない形を aria-disabled で見せて読み上げる（disabled にしない。フォーカスは押したボタンに残る）。
  // 送っている間にもう一度押しても送らない（specs/007-error-notices の spec.md の US4 のシナリオ 2、tasks.md T050。2026-12-13 Nao の決定）
  test("「作成」を押している間は押せない形（aria-disabled）で、フォーカスが残り、もう一度押しても送らない（旅程表は1つだけ）", async ({ page }, testInfo) => {
    const name = `合成の送信中の旅程表 ${uniqueGoogleSub(testInfo).slice(-10)}`;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await openNew(page, "ja");
    // 送信を少し遅らせて、押している間の状態を見る。作成の要求の数を数える
    const posts: string[] = [];
    await page.route(
      (url) => url.pathname === "/plans.data",
      async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        posts.push(route.request().url());
        await new Promise((resolve) => setTimeout(resolve, 600));
        return route.fallback();
      },
    );
    const f = fields(page, "ja");
    await f.name.fill(name);
    await f.submit.click();
    await expect(f.submit).toHaveAttribute("aria-disabled", "true");
    await expect(f.submit).not.toHaveAttribute("disabled");
    await expect(f.submit).toBeFocused();
    // 送っている間にもう一度押す（フォーカスのあるボタンで Enter）。要求は増えない
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/plans\/[1-9][0-9]*\?locale=ja$/);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(name);
    expect(posts).toHaveLength(1);
    // 一覧にも1つだけ
    await openList(page, "ja");
    expect((await textsOf(cardHeadings(page))).filter((heading) => heading === name)).toHaveLength(1);
  });

  test("作った旅程表は、一覧に自分の旅程表として出る（作った日時の新しい順で、公開中の旅程表より先）", async ({ page }, testInfo) => {
    const suffix = uniqueGoogleSub(testInfo).slice(-10);
    const first = `合成の最初の旅程表 ${suffix}`;
    const second = `合成の次の旅程表 ${suffix}`;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await createPlan(page, "ja", { name: first });
    await createPlan(page, "ja", { name: second, isPublic: true });
    await openList(page, "ja");

    const names = await textsOf(cardHeadings(page));
    const publicNames = PUBLIC_PLAN_IDS.map((id) => planOf(id).name!);
    // 他のテストが同時に作る旅程表が混ざりうるので、確かめたい名前だけを取り出して並びを比べる
    expect(names.filter((name) => [first, second, ...publicNames].includes(name))).toEqual([second, first, ...publicNames]);
    // 非公開でも自分の旅程表は出る。他人の非公開は出ない
    expect(names).not.toContain(planOf(OTHER_PRIVATE_PLAN).name);
    await expect(cardOf(page, first).getByRole("heading", { level: 3 }).getByRole("link", { name: first, exact: true })).toBeVisible();
    // 自分のカードには「…」の中に「編集」「削除」がある（F22。操作は e2e/plan-edit.spec.ts〈US4〉で確かめる）
    await openPlanCardMenu(cardOf(page, first));
    await expect(cardOf(page, first).getByRole("link", { name: TEXTS.ja.edit })).toHaveCount(1);
    await expect(cardOf(page, first).getByRole("button", { name: TEXTS.ja.del })).toHaveCount(1);
    // 店が無い旅程表は、写真の場所が代替の画像
    await expect(cardOf(page, first).getByTestId("place-photo")).not.toHaveAttribute("data-place-id", /.+/);
    await expect(cardOf(page, first).getByRole("img", { name: TEXTS.ja.photoAlt })).toBeVisible();
  });

  for (const locale of LOCALES) {
    test(`${locale}: 空の名前で「${TEXTS[locale].submit}」を押すと、作成の画面（/plans/new）のまま欄の下の理由が出て（フォームの上の知らせは無い）、入れた値が残り、名前の欄にフォーカスが移る。何も作られない`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await openNew(page, locale);
      await submitNew(page, locale, { name: "   ", isPublic: true, description: "残る説明" });

      // JavaScript があるときは、画面を移らずに送る（F7 の S-04）ので、URL は作成の画面のまま
      await expect(page).toHaveURL(new RegExp(`/plans/new\\?locale=${locale}$`));
      const f = fields(page, locale);
      await expectFieldReason(page, f.name, t.nameBlank);
      await expectFieldReason(page, f.description, null);
      await expect(f.name).toBeFocused();
      await expect(page.getByRole("alert")).toHaveCount(0);
      // 入れた値が残る
      await expect(f.name).toHaveValue("   ");
      await expect(f.isPublic).toBeChecked();
      await expect(f.description).toHaveValue("残る説明");
      // 一覧は出ない（フォームだけ）
      await expect(cards(page)).toHaveCount(0);
      // 一覧を開くと、新しい旅程表は無い
      await page.goto(listPath(locale));
      await expect(main(page).locator("form")).toHaveCount(0);
      expect(await textsOf(cardHeadings(page))).not.toContain("残る説明");
    });
  }

  test("名前が 51 文字だと通らない（名前の欄の下に理由）。50 文字は通る。説明が 501 文字だと通らない（説明の欄の下に理由、フォーカスは説明）", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));

    await openNew(page, "ja");
    await submitNew(page, "ja", { name: "あ".repeat(51) });
    await expectFieldReason(page, fields(page, "ja").name, TEXTS.ja.nameTooLong);

    await openNew(page, "ja");
    await submitNew(page, "ja", { name: "合成", description: "い".repeat(501) });
    await expectFieldReason(page, fields(page, "ja").description, TEXTS.ja.descriptionTooLong);
    await expectFieldReason(page, fields(page, "ja").name, null);
    await expect(fields(page, "ja").description).toBeFocused();

    await openNew(page, "ja");
    await submitNew(page, "ja", { name: "う".repeat(50), description: "え".repeat(500) });
    await expect(page).toHaveURL(/\/plans\/[1-9][0-9]*\?locale=ja$/);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("う".repeat(50));
  });

  test("JavaScript を切った文脈でも、作成できる（ふつうのフォームの POST）", async ({ page, browser, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const cookies = await page.context().cookies();
    expect(cookies.some((cookie) => cookie.name === SESSION_COOKIE)).toBe(true);

    const context = await newContextWith(browser, baseURL!, cookies, false);
    try {
      const plain = await context.newPage();
      await plain.goto("/plans/new?locale=ja");
      // 動き出さないので、欄の下は決まりの説明のまま（欄の説明にもなる。F7 の R-09）
      await expect(plain.getByLabel(TEXTS.ja.name, { exact: true })).toHaveAccessibleDescription(TEXTS.ja.nameHint);
      await expect(plain.getByLabel(TEXTS.ja.description, { exact: true })).toHaveAccessibleDescription(TEXTS.ja.descriptionHint);
      await plain.getByLabel(TEXTS.ja.name, { exact: true }).fill("合成の JavaScript なしの旅程表");
      await plain.getByRole("button", { name: TEXTS.ja.submit, exact: true }).click();
      await expect(plain).toHaveURL(/\/plans\/[1-9][0-9]*\?locale=ja$/);
      await expect(plain.getByRole("heading", { level: 1 })).toHaveText("合成の JavaScript なしの旅程表");
      await expect(plain.getByRole("status").filter({ hasText: TEXTS.ja.created })).toBeVisible();

      // 失敗でも、フォームが出て値が残る
      await plain.goto("/plans/new?locale=ja");
      await plain.getByLabel(TEXTS.ja.description, { exact: true }).fill("残る説明");
      await plain.getByRole("button", { name: TEXTS.ja.submit, exact: true }).click();
      await expect(plain).toHaveURL(/\/plans\?locale=ja$/);
      await expectFieldReason(plain, plain.getByLabel(TEXTS.ja.name, { exact: true }), TEXTS.ja.nameBlank);
      await expect(plain.getByLabel(TEXTS.ja.name, { exact: true })).toHaveAttribute("autofocus", "");
      await expect(plain.getByRole("alert")).toHaveCount(0);
      await expect(plain.getByLabel(TEXTS.ja.description, { exact: true })).toHaveValue("残る説明");
    } finally {
      await context.close();
    }
  });

  test("旅程表名・説明に HTML を入れても、HTML として解釈されない（文字のまま出る。説明は改行を保つ）", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const name = "<b>強調</b> & <script>window.__xss = 1</script>";
    await createPlan(page, "ja", { name, isPublic: true, description: "1 行目\n<i>2 行目</i>" });

    const h1 = main(page).getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(name);
    await expect(h1.locator("b, script")).toHaveCount(0);
    const description = page.getByTestId("plan-description");
    await expect(description).toHaveText("1 行目\n<i>2 行目</i>");
    await expect(description.locator("i")).toHaveCount(0);
    await expect(description).toHaveCSS("white-space", "pre-line");
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();

    // 一覧のカードでも文字のまま
    await openList(page, "ja");
    await expect(cardOf(page, name).getByRole("heading", { level: 3 })).toHaveText(name);
    await expect(cardOf(page, name).locator("b, script")).toHaveCount(0);
  });

  test("要求の本文の plan[user_id] は無視する（持ち主はログイン中のユーザー。非公開の旅程表を作った本人だけが開ける）", async ({ page, browser, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const name = `合成の持ち主の確かめ ${uniqueGoogleSub(testInfo).slice(-10)}`;
    const response = await page.request.post("/plans?locale=ja", {
      form: { "plan[name]": name, "plan[user_id]": "1", user_id: "1" },
      headers: { Origin: baseURL! },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(303);
    const location = response.headers()["location"]!;
    expect(location).toMatch(/^\/plans\/[1-9][0-9]*\?locale=ja$/);

    // 作った本人（非公開）は開ける
    await page.goto(location);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(name);

    // 合成のユーザー1の一覧に、この旅程表は出ない（持ち主がユーザー1なら、非公開でも出る）
    const context = await newContextWith(browser, baseURL!, [], true);
    try {
      const legacy = await context.newPage();
      await loginAsLegacy(legacy, "ja");
      await openList(legacy, "ja");
      expect(await textsOf(cardHeadings(legacy))).not.toContain(name);
      // ユーザー1の旅程表（非公開を含む）は出る
      await expect(cardOf(legacy, planOf(UNLISTED_PLAN).name!)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("未ログインの POST /plans は 302 で /login へ（行は増えない）。POST 以外は 404", async ({ request, baseURL, page }) => {
    const origin = { Origin: baseURL! };
    const name = "合成の未ログインの旅程表";
    const post = await request.post("/plans?locale=en", { form: { "plan[name]": name }, headers: origin, maxRedirects: 0 });
    expect(post.status()).toBe(302);
    expect(post.headers()["location"]).toBe(`/login?locale=en&return_to=${encodeURIComponent("/plans/new?locale=en")}`);
    for (const method of ["put", "patch", "delete"] as const) {
      const response = await request[method]("/plans?locale=ja", { headers: origin, maxRedirects: 0 });
      expect(response.status(), method).toBe(404);
    }
    // 増えていない
    await openList(page, "ja");
    expect(await textsOf(cardHeadings(page))).not.toContain(name);
  });
});

// ---- 詳細 ------------------------------------------------------------------------------------

test.describe("旅程表の詳細", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 公開中の旅程表は、見出し（h1）・説明・店のカードの並び（店名は店の詳細へのリンク。F22 で「${TEXTS[locale].details}」は外した）が出る。未ログインでも開ける`, async ({ page }) => {
      const t = TEXTS[locale];
      const plan = planOf(1);
      await open(page, `/plans/1`, { locale });
      await waitForHydration(page);

      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(plan.name!);
      await expect(page.getByTestId("plan-description")).toHaveText(plan.description!);

      const items = itemsOf(1);
      await expect(itemHeadings(page)).toHaveText(items.map((item) => nameOf(item.izakayaId)));
      // 並びは <ol>。同じ店を2回入れた旅程表は、2件のカード
      await expect(main(page).locator("ol > li")).toHaveCount(items.length);
      const lang = locale === "en" ? "ja" : null;
      for (const [index, item] of items.entries()) {
        const card = cards(page).nth(index);
        const link = card.getByRole("heading", { level: 2 }).getByRole("link");
        await expect(link).toHaveText(nameOf(item.izakayaId));
        await expect(link).toHaveAttribute("href", `/izakayas/${item.izakayaId}?locale=${locale}`);
        if (lang) await expect(link).toHaveAttribute("lang", lang);
        else await expect(link).not.toHaveAttribute("lang", /.*/);
        // F17（C-035）: 店のカードに写真の部品も代替の画像も無い
        await expect(card.getByTestId("place-photo")).toHaveCount(0);
        // F22: 「詳細」のボタンは無い。店名のリンクに位置の文字（「n 番目」）を添える（aria-describedby）
        await expect(card.getByRole("link", { name: new RegExp(`^${t.details} `) })).toHaveCount(0);
        // リンクは店名と「ここへ行く」（C-050。徒歩の経路を新しいタブで開く）の2つ
        await expect(card.getByRole("link")).toHaveCount(2);
        await expect(card.getByRole("link", { name: new RegExp(`^${t.goHere} `) })).toHaveAttribute("href", /travelmode=walking/);
        await expect(link).toHaveAccessibleDescription(t.position(index + 1));
        await expect(card.getByText(t.unavailable)).toHaveCount(0);
      }
      // 持ち主の操作は出さない（未ログイン）。ボタンは公開中の旅程表の共有だけ（C-049）
      await expect(main(page).getByRole("button")).toHaveCount(1);
      await expect(main(page).getByRole("button", { name: t.share, exact: true })).toHaveCount(1);
    });
  }

  test("店が多い旅程表（7 件）は、店のカードが 7 枚並ぶ。名前の無い旅程表は、見出しに「名前なし」を斜体で出す", async ({ page }) => {
    await open(page, `/plans/${MANY_PLAN}`, { locale: "ja" });
    await expect(cards(page)).toHaveCount(itemsOf(MANY_PLAN).length);

    // 名前の無い旅程表（合成のユーザー1の非公開）は、持ち主だけが開ける。見出しは「名前なし」の斜体
    await loginAsLegacy(page, "ja");
    await open(page, `/plans/${UNTITLED_PLAN}`, { locale: "ja" });
    const h1 = main(page).getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(TEXTS.ja.untitled);
    await expect(h1.locator("em, i")).toHaveCount(1);
    await expect(h1.locator("em, i")).toHaveCSS("font-style", "italic");
    // 説明が無ければ枠を出さない。店も無い
    await expect(page.getByTestId("plan-description")).toHaveCount(0);
    await expect(cards(page)).toHaveCount(0);
  });

  for (const locale of LOCALES) {
    test(`${locale}: ログイン中は「${TEXTS[locale].mineHeading}」（非公開を含む自分の旅程表）と「${TEXTS[locale].othersHeading}」（ほかの人の公開中）に分かれ、カードに店の数が出る（C-048）`, async ({ page }) => {
      const t = TEXTS[locale];
      await loginAsLegacy(page, locale);
      await openList(page, locale);
      await expect(mineSection(page).getByRole("heading", { level: 2 })).toHaveText(t.mineHeading);
      await expect(othersSection(page).getByRole("heading", { level: 2 })).toHaveText(t.othersHeading);
      // 自分の節が先
      const order = await main(page).locator("section[data-testid]").evaluateAll((sections) => sections.map((s) => s.getAttribute("data-testid")));
      expect(order).toEqual(["plans-mine", "plans-others"]);
      // 合成のユーザー1の旅程表（1・3・6・7。6 と 3 は非公開）は自分の節に、ユーザー2の公開中（5）はみんなの節に
      for (const id of [MANY_PLAN, UNLISTED_PLAN, 1]) {
        await expect(mineSection(page).getByRole("article", { name: planOf(id).name!, exact: true })).toHaveCount(1);
        await expect(othersSection(page).getByRole("article", { name: planOf(id).name!, exact: true })).toHaveCount(0);
      }
      await expect(mineSection(page).getByRole("article", { name: t.untitled, exact: true })).toHaveCount(1);
      await expect(othersSection(page).getByRole("article", { name: planOf(OTHER_PUBLIC_PLAN).name!, exact: true })).toHaveCount(1);
      await expect(mineSection(page).getByRole("article", { name: planOf(OTHER_PUBLIC_PLAN).name!, exact: true })).toHaveCount(0);
      // 店の数（載せていない店も数える）
      for (const id of [MANY_PLAN, UNLISTED_PLAN, OTHER_PUBLIC_PLAN]) {
        await expect(cardOf(page, planOf(id).name!).getByTestId("plan-item-count")).toHaveText(t.itemCount(itemsOf(id).length));
      }
      await expect(cardOf(page, t.untitled).getByTestId("plan-item-count")).toHaveText(t.itemCount(0));
    });
  }

  for (const locale of LOCALES) {
    test(`${locale}: 名前の無い旅程表は、一覧のカードで「${TEXTS[locale].untitled}」を斜体で出す（持ち主）`, async ({ page }) => {
      await loginAsLegacy(page, locale);
      await openList(page, locale);
      const card = cardOf(page, TEXTS[locale].untitled);
      await expect(card).toBeVisible();
      const heading = card.getByRole("heading", { level: 3 });
      await expect(heading.locator("em, i")).toHaveCSS("font-style", "italic");
      await expect(heading.getByRole("link", { name: TEXTS[locale].untitled, exact: true })).toHaveAttribute(
        "href",
        `/plans/${UNTITLED_PLAN}?locale=${locale}`,
      );
    });
  }

  for (const locale of LOCALES) {
    test(`${locale}: 載せていない店（非表示・place_id なし）が入った旅程表は、店名がリンクでなく、「${TEXTS[locale].unavailable}」の印が出て。写真の場所も代替の画像も無い（持ち主。F17）`, async ({ page }) => {
      const t = TEXTS[locale];
      await loginAsLegacy(page, locale);
      await open(page, `/plans/${UNLISTED_PLAN}`, { locale });
      await waitForHydration(page);

      const items = itemsOf(UNLISTED_PLAN);
      await expect(itemHeadings(page)).toHaveText(items.map((item) => nameOf(item.izakayaId)));
      const unlisted = SYNTHETIC_SEED_EXTRAS.filter((e) => e.hidden || e.placeId === null).map((e) => e.izakayaId);
      expect(unlisted.length).toBeGreaterThan(0);

      let unavailableCount = 0;
      for (const [index, item] of items.entries()) {
        const card = cards(page).nth(index);
        if (unlisted.includes(item.izakayaId)) {
          unavailableCount += 1;
          // 店名はリンクにしない。「今は見られない店」の印。「詳細」は出さない。F17（C-035）から、代替の画像も出さない
          await expect(card.getByRole("heading", { level: 2 })).toHaveText(nameOf(item.izakayaId));
          await expect(card.getByRole("heading", { level: 2 }).getByRole("link")).toHaveCount(0);
          // 店名の要素（リンクでないので見出し）に、英語の画面では lang="ja"
          if (locale === "en") await expect(card.getByRole("heading", { level: 2 })).toHaveAttribute("lang", "ja");
          else await expect(card.getByRole("heading", { level: 2 })).not.toHaveAttribute("lang", /.*/);
          await expect(card.getByText(t.unavailable)).toBeVisible();
          await expect(card.getByTestId("place-photo")).toHaveCount(0);
          await expect(card.getByRole("img", { name: t.photoAlt })).toHaveCount(0);
          await expect(card.getByRole("link")).toHaveCount(0);
        } else {
          await expect(card.getByRole("heading", { level: 2 }).getByRole("link")).toHaveAttribute("href", `/izakayas/${item.izakayaId}?locale=${locale}`);
          await expect(card.getByText(t.unavailable)).toHaveCount(0);
          await expect(card.getByRole("link", { name: new RegExp(`^${t.details} `) })).toHaveCount(0);
          await expect(card.getByTestId("place-photo")).toHaveCount(0);
        }
      }
      expect(unavailableCount).toBe(items.filter((item) => unlisted.includes(item.izakayaId)).length);
      await expect(main(page).getByText(t.unavailable)).toHaveCount(unavailableCount);
      // 載せていない店の place_id は、画面のどこにも出ない（HTML にも）。載せている店の place_id は「ここへ行く」の経路の URL にだけ入る（C-050 で F17 を改めた）
      const html = await page.content();
      for (const id of items.map((item) => item.izakayaId).filter((id) => unlisted.includes(id))) {
        const placeId = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.placeId;
        if (placeId !== null) expect(html).not.toContain(placeId);
      }
      await expect(main(page).locator("a[href*='google.com/maps/dir/']")).toHaveCount(items.filter((item) => !unlisted.includes(item.izakayaId)).length);
    });
  }

  // ---- F17（specs/017-plan-card-plain の FR-001・FR-002・SC-001・SC-002・SC-004。C-035）------------------------------------

  /** 偽の Google の記録（app/lib/google/maps-loader.e2e.ts）。maps-loader を読み込んだページにだけ置かれる */
  async function googleRecord(page: Page): Promise<{ hasRecord: boolean; loads: number; placeElements: number; hasGoogle: boolean }> {
    return page.evaluate(() => {
      const w = window as unknown as { __e2eGoogle?: { loads: number; placeElements: string[] }; google?: unknown };
      return {
        hasRecord: w.__e2eGoogle !== undefined,
        loads: w.__e2eGoogle?.loads ?? 0,
        placeElements: w.__e2eGoogle?.placeElements.length ?? 0,
        hasGoogle: w.google !== undefined,
      };
    });
  }

  /** 最後までスクロールして、部品を作るきっかけを与えてから、Google の部品と Maps の読み込みが0件であることを確かめる */
  async function expectNoGoogle(page: Page): Promise<void> {
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await page.waitForTimeout(500);
    await expect(main(page).locator("gmp-place-details-compact, gmp-place-details, [data-testid=\"place-photo\"]")).toHaveCount(0);
    expect(await googleRecord(page)).toMatchObject({ loads: 0, placeElements: 0, hasGoogle: false });
    expect(await main(page).evaluate((node) => Array.from(node.querySelectorAll("*")).filter((el) => el.tagName.toLowerCase().startsWith("gmp-")).length)).toBe(0);
  }

  for (const locale of LOCALES) {
    test(`${locale}: 旅程表の詳細を直接開いて最後までスクロールしても、写真の部品と Maps の読み込みは0件。載せていない店の place_id は HTML に無い（ほかの人・持ち主。F17。載せている店の place_id は「ここへ行く」の経路の URL にだけ入る〈C-050〉）`, async ({ page }) => {
      // ほかの人（未ログイン）が公開中の旅程表を開く。ページ全体を読み込む（サイト内の移動では前の画面の記録が残るため）
      await open(page, `/plans/${PUBLIC_PLAN_IDS[2]}`, { locale });
      await waitForHydration(page);
      await expect(cards(page)).toHaveCount(itemsOf(PUBLIC_PLAN_IDS[2]!).length);
      await expectNoGoogle(page);
      // 載せている店の place_id は、「ここへ行く」のリンクの href の中だけ（C-050）
      const placeIdsInHrefs = await main(page)
        .locator("a[href*='google.com/maps/dir/']")
        .evaluateAll((links) => links.map((link) => new URL((link as HTMLAnchorElement).href).searchParams.get("destination_place_id")));
      expect(placeIdsInHrefs).toEqual(itemsOf(PUBLIC_PLAN_IDS[2]!).map((item) => placeIdOf(item.izakayaId)));

      // 持ち主（合成のユーザー1）が、載せていない店の入った旅程表を開く
      await loginAsLegacy(page, locale);
      await open(page, `/plans/${UNLISTED_PLAN}`, { locale });
      await waitForHydration(page);
      await expect(cards(page)).toHaveCount(itemsOf(UNLISTED_PLAN).length);
      await expectNoGoogle(page);
      // 載せていない店（非表示の店）の place_id は、どこにも入らない
      const hiddenWithPlaceId = SYNTHETIC_SEED_EXTRAS.filter((e) => e.hidden && e.placeId !== null).map((e) => e.izakayaId);
      const hiddenItems = itemsOf(UNLISTED_PLAN).filter((item) => hiddenWithPlaceId.includes(item.izakayaId));
      expect(hiddenItems.length).toBeGreaterThan(0);
      const html = await page.content();
      for (const item of hiddenItems) expect(html).not.toContain(placeIdOf(item.izakayaId));
    });

    test(`${locale}: スマホの幅（390×844）で、店 4 件の旅程表（持ち主・公開・説明あり）の最初の1画面に、店のカードが2枚以上丸ごと入る（F17 の SC-002 は ja 3枚だったが、UI 改善案の5〈主なボタンを幅いっぱい〉と「ここへ行く」〈C-050〉で 2枚に改めた。2026-12-25 Nao 承認、C-051）`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openF5State(page, "plan-show-owner", { locale, colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await expect(cards(page)).toHaveCount(4);
      const nav = await mainNav(page, locale).boundingBox();
      expect(nav).not.toBeNull();
      const bottomLimit = nav!.y;
      let fullyVisible = 0;
      for (let i = 0; i < 4; i++) {
        const box = await cards(page).nth(i).boundingBox();
        if (box !== null && box.y >= 0 && box.y + box.height <= bottomLimit) fullyVisible += 1;
      }
      testInfo.annotations.push({ type: "f17-cards-in-first-screen", description: `${locale}: ${fullyVisible} 枚（下のナビの上の端 ${Math.round(bottomLimit)}px）` });
      expect(fullyVisible).toBeGreaterThanOrEqual(2);
    });
  }

  for (const locale of LOCALES) {
    test(`${locale}: 他人の非公開の旅程表を、未ログインで開くと、一覧に移って「${TEXTS[locale].privatePlan}」の知らせが出る`, async ({ page }) => {
      await open(page, `/plans/${OTHER_PRIVATE_PLAN}`, { locale });
      expect(placeOf(page)).toBe(`/plans?locale=${locale}`);
      await expect(page.getByRole("alert").filter({ hasText: TEXTS[locale].privatePlan })).toBeVisible();
      // 中身（名前）は出ない
      expect(await textsOf(cardHeadings(page))).not.toContain(planOf(OTHER_PRIVATE_PLAN).name);
      // 読み直すと、知らせは消える（Cookie は1回だけ）
      await page.reload();
      await expect(page.getByRole("alert").filter({ hasText: TEXTS[locale].privatePlan })).toHaveCount(0);
    });

    test(`${locale}: 他人の非公開の旅程表を、新しい人でログインして開いても、一覧に移って「${TEXTS[locale].privatePlan}」の知らせが出る`, async ({ page }, testInfo) => {
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await open(page, `/plans/${UNLISTED_PLAN}`, { locale });
      expect(placeOf(page)).toBe(`/plans?locale=${locale}`);
      await expect(page.getByRole("alert").filter({ hasText: TEXTS[locale].privatePlan })).toBeVisible();
    });
  }

  test("他人の公開の旅程表は、ログインしていても開ける。持ち主の操作は出ない", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await open(page, `/plans/${OTHER_PUBLIC_PLAN}`, { locale: "ja" });
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(planOf(OTHER_PUBLIC_PLAN).name!);
    // ボタンは共有だけ（C-049）。持ち主の操作と公開の状態は出ない
    await expect(main(page).getByRole("button")).toHaveCount(1);
    await expect(main(page).getByRole("button", { name: TEXTS.ja.share, exact: true })).toHaveCount(1);
    await expect(page.getByTestId("plan-public")).toHaveCount(0);
  });

  test("持ち主は、自分の非公開の旅程表を開ける（作った直後）", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const id = await createPlan(page, "ja", { name: "合成の非公開の旅程表" });
    await open(page, `/plans/${id}`, { locale: "ja" });
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("合成の非公開の旅程表");
  });

  test.describe("存在しない旅程表・番号の形が合わない URL は 404 のエラーページ（表示中の言語）", () => {
    for (const path of ["/plans/999999", "/plans/2", "/plans/0", "/plans/01", "/plans/1-x", "/plans/1234567890"]) {
      test(`${path}`, async ({ page }) => {
        const response = await page.goto(`${path}?locale=en`);
        expect(response?.status()).toBe(404);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
      });
    }
  });
});

// ---- 応答の形 ----------------------------------------------------------------------------------

test.describe("応答の Cache-Control", () => {
  test("ログイン中の旅程表一覧・詳細・作成の画面は private, no-store", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    for (const path of ["/plans?locale=ja", "/plans/1?locale=ja", "/plans/new?locale=ja"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      expect(response?.headers()["cache-control"], path).toBe("private, no-store");
    }
  });

  test("ログイン中に非公開の旅程表を開いて移るときの応答（302）も private, no-store", async ({ page, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const response = await page.request.get(`${baseURL}/plans/${UNLISTED_PLAN}?locale=ja`, { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    expect(response.headers()["location"]).toBe("/plans?locale=ja");
    expect(response.headers()["cache-control"]).toBe("private, no-store");
  });
});
