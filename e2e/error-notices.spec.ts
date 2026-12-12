// 入力の誤りの知らせ（specs/007-error-notices の spec.md の US1、contracts/screens.md の 3・4、research.md R-06〜R-09・R-14、
// data-model.md の 3、tasks.md T020）。名前（その場・/profile/edit）、旅程表（作成・編集）、店の追加、問い合わせで、
// 理由は誤った欄のすぐ下だけに出し（フォームの上・ヘッダーの下・画面の下の帯の知らせは出さない）、最初の誤りの欄へ移ることを確かめる。
// - 日本語・英語、JavaScript がある・無い（javaScriptEnabled: false の context。JavaScript の動く context でログインした Cookie を入れる）
// - 確かめること: 欄の下の理由、aria-invalid、aria-describedby が「理由の id」「決まりの説明・残りの文字数の id」をこの順で指す、フォーカスの移り先
//   （JavaScript がある: focus()、無い: autofocus）、欄が上に貼り付くヘッダーに隠れない、入れた値が残る、直して1回の送り直しで保存できる（SC-003）、
//   残りの文字数（動き出した後。超えたら印と超過の文。JavaScript が無いときは決まりの説明）
// - ログインは、テスト用ログイン（E2E のビルドだけ）で、テストごとに一意の googleSub（新しい人）を使う。合成のユーザー1のデータは変えない
// - 文言は辞書の案（関門2で Nao が承認する）。変わったら、ここの TEXTS を直す
import type { Browser, BrowserContext, Cookie, Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { actionNotice } from "./helpers/action-notice";
import { setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

type Texts = {
  login: string;
  mypage: string;
  editName: string;
  nameLabel: string;
  update: string;
  planName: string;
  planPublic: string;
  planDescription: string;
  create: string;
  selectPlan: string;
  add: string;
  added: string;
  email: string;
  message: string;
  send: string;
  // 欄の下の理由（field_errors.* と flash.messages.izakaya_plans_plan_required）
  nameBlank: string;
  nameTooLong: string;
  planNameBlank: string;
  planNameTooLong: string;
  planDescriptionTooLong: string;
  planRequired: string;
  emailBlank: string;
  messageBlank: string;
  // 決まりの説明（動き出す前）と残りの文字数（動き出した後）
  nameHint: string;
  planNameHint: string;
  planDescriptionHint: string;
  remaining: (n: number) => string;
  over: (n: number) => string;
};

const TEXTS: Record<Locale, Texts> = {
  ja: {
    login: "Googleログイン",
    mypage: "マイページ",
    editName: "名前を編集",
    nameLabel: "名前",
    update: "更新",
    planName: "旅程タイトル",
    planPublic: "他の人に公開する",
    planDescription: "旅程の説明",
    create: "作成",
    selectPlan: "旅程表を選択",
    add: "追加",
    added: "旅程表に追加しました。",
    email: "メールアドレス",
    message: "お問い合わせ内容",
    send: "送信",
    nameBlank: "名前を入力してください",
    nameTooLong: "名前は 50 文字までです",
    planNameBlank: "旅程タイトルを入力してください",
    planNameTooLong: "旅程タイトルは 50 文字までです",
    planDescriptionTooLong: "旅程の説明は 500 文字までです",
    planRequired: "追加する旅程表を選んでください。",
    emailBlank: "メールアドレスを入力してください",
    messageBlank: "お問い合わせ内容を入力してください",
    nameHint: "必須・50 文字まで",
    planNameHint: "必須・50 文字まで",
    planDescriptionHint: "500 文字まで",
    remaining: (n) => `残り ${n} 文字`,
    over: (n) => `${n} 文字多いです`,
  },
  en: {
    login: "Google Login",
    mypage: "My Page",
    editName: "Edit Name",
    nameLabel: "Name",
    update: "Update",
    planName: "Plan Title",
    planPublic: "Public Status",
    planDescription: "Plan Description",
    create: "Create",
    selectPlan: "Select Itinerary",
    add: "Add",
    added: "Added to the itinerary.",
    email: "E-mail address",
    message: "Content of inquiry",
    send: "Send",
    nameBlank: "Please enter your name",
    nameTooLong: "Name can be up to 50 characters",
    planNameBlank: "Please enter a plan title",
    planNameTooLong: "Plan title can be up to 50 characters",
    planDescriptionTooLong: "Plan description can be up to 500 characters",
    planRequired: "Choose an itinerary to add to.",
    emailBlank: "Please enter your email address",
    messageBlank: "Please enter your inquiry",
    nameHint: "Required. Up to 50 characters.",
    planNameHint: "Required. Up to 50 characters.",
    planDescriptionHint: "Up to 500 characters.",
    remaining: (n) => `${n} characters left`,
    over: (n) => `${n} characters too many`,
  },
};

const LOCALES: Locale[] = ["ja", "en"];
const SESSION_COOKIE = "__Host-session";
const NAME_51 = "あ".repeat(51);
const DESCRIPTION_501 = "い".repeat(501);
/** 載せている店（合成データの店 2） */
const SHOP = 2;
const shopName = SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === SHOP)!.name;

// ---- 共通の部品 ----------------------------------------------------------------------------------

const main = (page: Page) => page.getByRole("main");

/** ヘッダーの「Googleログイン」から、一意の googleSub でログインする。ログイン中のヘッダーになるまで待つ */
async function loginAs(page: Page, locale: Locale, googleSub: string, name = "合成の誤りの確かめ"): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name });
  await open(page, "/", { locale });
  await waitForHydration(page);
  await page.getByRole("banner").getByRole("link", { name: TEXTS[locale].login }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: TEXTS[locale].mypage })).toBeVisible();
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

/** JavaScript を切った context を、今のログインの Cookie で作る */
async function noScriptContext(page: Page, browser: Browser, baseURL: string): Promise<BrowserContext> {
  const cookies = await page.context().cookies();
  expect(cookies.some((cookie) => cookie.name === SESSION_COOKIE)).toBe(true);
  return newContextWith(browser, baseURL, cookies, false);
}

/** 欄の aria-describedby の id が指す要素の文（並びのまま） */
async function describedTexts(page: Page, field: Locator): Promise<string[]> {
  const ids = ((await field.getAttribute("aria-describedby")) ?? "").split(" ").filter((id) => id !== "");
  const texts: string[] = [];
  for (const id of ids) texts.push(((await page.locator(`[id="${id}"]`).textContent()) ?? "").trim());
  return texts;
}

/** 欄の上の端が、上に貼り付くヘッダーの下の端より下（ヘッダーに隠れていない） */
async function expectBelowHeader(page: Page, field: Locator): Promise<void> {
  const header = await page.getByRole("banner").boundingBox();
  const box = await field.boundingBox();
  expect(header).not.toBeNull();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1);
}

/**
 * 欄の誤りを確かめる: aria-invalid、aria-describedby は「理由」「決まりの説明か残りの文字数」の順（hint が null なら理由だけ）、
 * 役割の付いた知らせ（フォームの上・ヘッダーの下・帯）は無い
 */
async function expectFieldError(page: Page, field: Locator, reason: string, hint: string | null): Promise<void> {
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect.poll(() => describedTexts(page, field)).toEqual(hint === null ? [reason] : [reason, hint]);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(actionNotice(page)).toHaveCount(0);
}

/** 欄に誤りが無い（aria-invalid が無い。説明は決まりの説明か残りの文字数だけ） */
async function expectNoFieldError(page: Page, field: Locator, hint: string): Promise<void> {
  await expect(field).not.toHaveAttribute("aria-invalid", "true");
  await expect.poll(() => describedTexts(page, field)).toEqual([hint]);
}

// ---- 名前（マイページのその場・/profile/edit） ---------------------------------------------------

test.describe("名前の誤り（US1）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: その場の編集で空・51 文字を送ると、欄の下に理由が出て欄にフォーカスが移り、入れた値が残る。残りの文字数が出て、直して1回で保存できる`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await page.goto(`/profile?locale=${locale}`);
      await waitForHydration(page);
      await main(page).getByRole("link", { name: t.editName, exact: true }).click();
      const input = main(page).getByLabel(t.nameLabel, { exact: true });
      const submit = main(page).getByRole("button", { name: t.update, exact: true });

      // 空
      await input.fill("");
      await expectNoFieldError(page, input, t.remaining(50));
      await submit.click();
      await expectFieldError(page, input, t.nameBlank, t.remaining(50));
      await expect(input).toBeFocused();
      await expect(input).toHaveValue("");
      await expectBelowHeader(page, input);

      // 51 文字: 送る前に超過の文（印つき）。送れて、サーバーの理由が出る
      await input.fill(NAME_51);
      await expect(main(page).getByText(t.over(1), { exact: true })).toBeVisible();
      await submit.click();
      await expectFieldError(page, input, t.nameTooLong, t.over(1));
      await expect(input).toBeFocused();
      await expect(input).toHaveValue(NAME_51);

      // 直して1回で保存できる（SC-003）
      await input.fill("合成の直した名前");
      await submit.click();
      await expect(input).toHaveCount(0);
      await expect(main(page).getByText("合成の直した名前", { exact: true })).toBeVisible();
    });

    test(`${locale}: /profile/edit（JavaScript あり。ふつうの POST）で空を送ると、/profile で欄の下に理由が出て欄にフォーカス。直して1回で保存できる`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await page.goto(`/profile/edit?locale=${locale}`);
      await waitForHydration(page);
      const input = main(page).getByLabel(t.nameLabel, { exact: true });
      await input.fill("");
      await main(page).getByRole("button", { name: t.update, exact: true }).click();

      await expect(page).toHaveURL((url) => url.pathname === "/profile");
      await waitForHydration(page);
      await expectFieldError(page, input, t.nameBlank, t.remaining(50));
      await expect(input).toBeFocused();
      await expectBelowHeader(page, input);

      await input.fill("合成の画面で直した名前");
      await main(page).getByRole("button", { name: t.update, exact: true }).click();
      await expect(main(page).getByText("合成の画面で直した名前", { exact: true })).toBeVisible();
      await expect(input).toHaveCount(0);
    });
  }

  test("JavaScript が無いとき: /profile/edit は決まりの説明。51 文字を送ると、欄の下に理由と決まりの説明、欄に autofocus、入れた値が残る。直して1回で保存できる", async ({ page, browser, baseURL }, testInfo) => {
    const t = TEXTS.en;
    await loginAs(page, "en", uniqueGoogleSub(testInfo));
    const context = await noScriptContext(page, browser, baseURL!);
    try {
      const plain = await context.newPage();
      await plain.goto("/profile/edit?locale=en");
      const input = main(plain).getByLabel(t.nameLabel, { exact: true });
      await expectNoFieldError(plain, input, t.nameHint);

      await input.fill(NAME_51);
      await main(plain).getByRole("button", { name: t.update, exact: true }).click();
      await expect(plain).toHaveURL((url) => url.pathname === "/profile");
      await expectFieldError(plain, input, t.nameTooLong, t.nameHint);
      await expect(input).toHaveAttribute("autofocus", "");
      await expect(input).toBeFocused();
      await expect(input).toHaveValue(NAME_51);
      await expectBelowHeader(plain, input);

      await input.fill("Synthetic fixed name");
      await main(plain).getByRole("button", { name: t.update, exact: true }).click();
      await expect(main(plain).getByText("Synthetic fixed name", { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });
});

// ---- 旅程表（作成・編集） ------------------------------------------------------------------------

/** 作成・編集の画面の欄 */
function planFields(page: Page, locale: Locale) {
  const t = TEXTS[locale];
  return {
    name: main(page).getByLabel(t.planName, { exact: true }),
    isPublic: main(page).getByLabel(t.planPublic, { exact: true }),
    description: main(page).getByLabel(t.planDescription, { exact: true }),
  };
}

/** 作成して詳細に移るまで（JavaScript あり） */
async function createPlan(page: Page, locale: Locale, name: string): Promise<number> {
  await open(page, "/plans/new", { locale });
  await waitForHydration(page);
  await planFields(page, locale).name.fill(name);
  await main(page).getByRole("button", { name: TEXTS[locale].create, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
  return Number(new URL(page.url()).pathname.split("/").at(-1));
}

test.describe("旅程表の誤り（US1）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 作成で旅程タイトルが空・説明が 501 文字だと、両方の欄の下に理由、フォーカスは旅程タイトル。公開の印と入れた値が残り、直して1回で保存できる`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await open(page, "/plans/new", { locale });
      await waitForHydration(page);
      const f = planFields(page, locale);
      await expectNoFieldError(page, f.name, t.remaining(50));
      await expectNoFieldError(page, f.description, t.remaining(500));

      await f.isPublic.check();
      await f.description.fill(DESCRIPTION_501);
      // 送る前に超過の文（送ることは止めない）
      await expect(main(page).getByText(t.over(1), { exact: true })).toBeVisible();
      await main(page).getByRole("button", { name: t.create, exact: true }).click();

      await expect(page).toHaveURL(new RegExp(`/plans\\?locale=${locale}$`));
      await expectFieldError(page, f.name, t.planNameBlank, t.remaining(50));
      await expectFieldError(page, f.description, t.planDescriptionTooLong, t.over(1));
      await expect(f.name).toBeFocused();
      await expectBelowHeader(page, f.name);
      await expect(f.isPublic).toBeChecked();
      await expect(f.description).toHaveValue(DESCRIPTION_501);

      // 直して1回で保存できる（SC-003）。公開の印は残ったまま
      await f.name.fill("合成の直した旅程表");
      await f.description.fill("合成の説明");
      await main(page).getByRole("button", { name: t.create, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("合成の直した旅程表");
    });

    test(`${locale}: 編集で旅程タイトルが 51 文字・説明が 501 文字だと、両方の欄の下に理由、フォーカスは旅程タイトル。直して1回で保存できる`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const id = await createPlan(page, locale, "合成の編集の誤り");
      await open(page, `/plans/${id}/edit`, { locale });
      await waitForHydration(page);
      const f = planFields(page, locale);
      await f.name.fill(NAME_51);
      await f.description.fill(DESCRIPTION_501);
      await main(page).getByRole("button", { name: t.update, exact: true }).click();

      await expect(page).toHaveURL(new RegExp(`/plans/${id}\\?locale=${locale}$`));
      await expectFieldError(page, f.name, t.planNameTooLong, t.over(1));
      await expectFieldError(page, f.description, t.planDescriptionTooLong, t.over(1));
      await expect(f.name).toBeFocused();
      await expect(f.name).toHaveValue(NAME_51);

      await f.name.fill("合成の編集の直した名前");
      await f.description.fill("合成の直した説明");
      await main(page).getByRole("button", { name: t.update, exact: true }).click();
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("合成の編集の直した名前");
    });
  }

  test("説明だけが誤りのときは、フォーカスは説明の欄（最初の誤りの欄）", async ({ page }, testInfo) => {
    const t = TEXTS.ja;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await open(page, "/plans/new", { locale: "ja" });
    await waitForHydration(page);
    const f = planFields(page, "ja");
    await f.name.fill("合成の旅程表");
    await f.description.fill(DESCRIPTION_501);
    await main(page).getByRole("button", { name: t.create, exact: true }).click();
    await expectFieldError(page, f.description, t.planDescriptionTooLong, t.over(1));
    await expectNoFieldError(page, f.name, t.remaining(44));
    await expect(f.description).toBeFocused();
    await expectBelowHeader(page, f.description);
  });

  test("JavaScript が無いとき: 決まりの説明。空・501 文字を送ると、両方の欄の下に理由と決まりの説明、旅程タイトルに autofocus、公開の印と値が残る。直して1回で保存できる", async ({ page, browser, baseURL }, testInfo) => {
    const t = TEXTS.ja;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const context = await noScriptContext(page, browser, baseURL!);
    try {
      const plain = await context.newPage();
      await plain.goto("/plans/new?locale=ja");
      const f = planFields(plain, "ja");
      await expectNoFieldError(plain, f.name, t.planNameHint);
      await expectNoFieldError(plain, f.description, t.planDescriptionHint);

      await f.isPublic.check();
      await f.description.fill(DESCRIPTION_501);
      await main(plain).getByRole("button", { name: t.create, exact: true }).click();
      await expect(plain).toHaveURL(/\/plans\?locale=ja$/);
      await expectFieldError(plain, f.name, t.planNameBlank, t.planNameHint);
      await expectFieldError(plain, f.description, t.planDescriptionTooLong, t.planDescriptionHint);
      await expect(f.name).toHaveAttribute("autofocus", "");
      await expect(f.description).not.toHaveAttribute("autofocus", /.*/);
      await expect(f.name).toBeFocused();
      await expect(f.isPublic).toBeChecked();
      await expect(f.description).toHaveValue(DESCRIPTION_501);

      await f.name.fill("合成の JavaScript なしで直した旅程表");
      await f.description.fill("");
      await main(plain).getByRole("button", { name: t.create, exact: true }).click();
      await expect(plain).toHaveURL(/\/plans\/[1-9][0-9]*\?locale=ja$/);
      await expect(main(plain).getByRole("heading", { level: 1 })).toHaveText("合成の JavaScript なしで直した旅程表");
    } finally {
      await context.close();
    }
  });
});

// ---- 店の追加（旅程表を選んでいない） --------------------------------------------------------------

const selectOf = (page: Page, locale: Locale) => main(page).getByRole("combobox", { name: TEXTS[locale].selectPlan, exact: true });
const addButtons = (page: Page, locale: Locale) => main(page).getByRole("button", { name: new RegExp(`^${TEXTS[locale].add} `) });
const addOf = (page: Page, locale: Locale, name: string) =>
  main(page).getByRole("article", { name, exact: true }).getByRole("button", { name: `${TEXTS[locale].add} ${name}`, exact: true });

test.describe("店の追加の誤り（US1）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: スマホの幅で一覧の下のほうの「${TEXTS[locale].add}」を選ばずに押すと、送らずに、旅程表を選ぶ欄の下に理由が出て欄へ移る（ヘッダーに隠れない）。選んで押し直すと足せる`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      await page.setViewportSize({ width: 390, height: 844 });
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const planId = await createPlan(page, locale, "合成の追加の誤り");
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      let posted = 0;
      page.on("request", (request) => {
        if (request.method() === "POST" && new URL(request.url()).pathname.startsWith("/izakaya_plans")) posted += 1;
      });

      const last = addButtons(page, locale).last();
      await last.scrollIntoViewIfNeeded();
      await last.click();
      const select = selectOf(page, locale);
      await expectFieldError(page, select, t.planRequired, null);
      await expect(select).toBeFocused();
      await expectBelowHeader(page, select);
      expect(posted).toBe(0);

      // 選ぶと理由が消え、押し直すと足せる（SC-003）
      await select.selectOption({ label: "合成の追加の誤り" });
      // 選んだ後は、読み上げの名前で探さず、欄の name で探す（選んだ後も名前が「旅程表を選択」のままかは、別に確かめる）
      const selectByName = main(page).locator('select[name="izakaya_plan[plan_id]"]');
      await expect(selectByName).not.toHaveAttribute("aria-invalid", "true");
      await expect(selectByName).toHaveAccessibleName(t.selectPlan);
      await expect(main(page).getByText(t.planRequired)).toHaveCount(0);
      await addOf(page, locale, shopName).click();
      await expect(page).toHaveURL(new RegExp(`/plans/${planId}\\?locale=${locale}$`));
      await expect(page.getByRole("status").filter({ hasText: t.added })).toBeVisible();
    });
  }

  test("JavaScript が無いとき: 選ばずに押すと、一覧に戻って、旅程表を選ぶ欄の下に理由と autofocus（ヘッダーの下には出ない）。選んで押し直すと足せる", async ({ page, browser, baseURL }, testInfo) => {
    const t = TEXTS.ja;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "ja", "合成の JavaScript なしの追加");
    const context = await noScriptContext(page, browser, baseURL!);
    try {
      const plain = await context.newPage();
      await plain.goto("/izakayas?locale=ja");
      await addOf(plain, "ja", shopName).click();
      await expect(plain).toHaveURL(/\/izakayas\?locale=ja$/);
      const select = selectOf(plain, "ja");
      await expectFieldError(plain, select, t.planRequired, null);
      await expect(select).toHaveAttribute("autofocus", "");
      await expect(select).toBeFocused();

      await select.selectOption({ label: "合成の JavaScript なしの追加" });
      await addOf(plain, "ja", shopName).click();
      await expect(plain).toHaveURL(new RegExp(`/plans/${planId}\\?locale=ja$`));
    } finally {
      await context.close();
    }
  });
});

// ---- 問い合わせ ----------------------------------------------------------------------------------

test.describe("問い合わせの誤り（US1）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: JavaScript があるとき、空・前後の空白だけの欄は送らずに、欄の下に理由が出て、最初の誤りの欄へ移る。入れた値が残り、直して1回で送れる`, async ({ page }) => {
      const t = TEXTS[locale];
      const sent: string[] = [];
      await page.route("https://docs.google.com/**", async (route) => {
        // 送った後の画面の付きもの（favicon など）は数えない
        if (route.request().method() === "POST") sent.push(route.request().method());
        await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>sent</title>" });
      });
      await open(page, "/contact", { locale });
      await waitForHydration(page);
      const email = main(page).getByLabel(t.email, { exact: true });
      const message = main(page).getByLabel(t.message, { exact: true });
      const send = main(page).getByRole("button", { name: t.send, exact: true });

      await email.fill("   ");
      await send.click();
      await expectFieldError(page, email, t.emailBlank, null);
      await expectFieldError(page, message, t.messageBlank, null);
      await expect(email).toBeFocused();
      await expectBelowHeader(page, email);
      await expect(email).toHaveValue("   ");

      await email.fill("someone@example.com");
      await message.fill(" \n ");
      await send.click();
      await expect(email).not.toHaveAttribute("aria-invalid", "true");
      await expectFieldError(page, message, t.messageBlank, null);
      await expect(message).toBeFocused();
      expect(sent).toEqual([]);

      await message.fill("合成の問い合わせ");
      await send.click();
      await expect.poll(() => sent).toEqual(["POST"]);
    });
  }

  test("JavaScript が無いとき: 空の欄はブラウザ標準の確かめで送られない（欄の下の理由は出ない）", async ({ browser, baseURL }) => {
    const context = await newContextWith(browser, baseURL!, [], false);
    try {
      const plain = await context.newPage();
      const posted: string[] = [];
      plain.on("request", (request) => {
        if (request.method() === "POST") posted.push(new URL(request.url()).hostname);
      });
      await plain.goto("/contact?locale=ja");
      await main(plain).getByRole("button", { name: TEXTS.ja.send, exact: true }).click();
      await expect(plain).toHaveURL(/\/contact\?locale=ja$/);
      await expect(main(plain).getByLabel(TEXTS.ja.email, { exact: true })).not.toHaveAttribute("aria-invalid", "true");
      await expect(main(plain).getByText(TEXTS.ja.emailBlank)).toHaveCount(0);
      expect(posted).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
