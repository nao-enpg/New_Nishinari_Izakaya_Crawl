// 入力の誤りの知らせ（specs/007-error-notices の spec.md の US1、contracts/screens.md の 3・4、research.md R-06〜R-09・R-14、
// data-model.md の 3、tasks.md T020）。名前（その場・/profile/edit）、旅程表（作成・編集）、店の追加、問い合わせで、
// 理由は誤った欄のすぐ下だけに出し（フォームの上・ヘッダーの下・画面の下の帯の知らせは出さない）、最初の誤りの欄へ移ることを確かめる。
// - 日本語・英語、JavaScript がある・無い（javaScriptEnabled: false の context。JavaScript の動く context でログインした Cookie を入れる）
// - 確かめること: 欄の下の理由、aria-invalid、aria-describedby が「理由の id」「決まりの説明・残りの文字数の id」をこの順で指す、フォーカスの移り先
//   （JavaScript がある: focus()、無い: autofocus）、欄が上に貼り付くヘッダーに隠れない、入れた値が残る、直して1回の送り直しで保存できる（SC-003）、
//   残りの文字数（動き出した後。超えたら印と超過の文。JavaScript が無いときは決まりの説明）
// - ログインは、テスト用ログイン（E2E のビルドだけ）で、テストごとに一意の googleSub（新しい人）を使う。合成のユーザー1のデータは変えない
// - 文言は辞書の案（関門2で Nao が承認する）。変わったら、ここの TEXTS を直す
import type { Browser, BrowserContext, Cookie, Locator, Page, Route } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { ACTION_NOTICE_TEXTS, actionNotice } from "./helpers/action-notice";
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

      // 画面を移らずに送る（S-04）ので、URL は作成の画面のまま
      await expect(page).toHaveURL(new RegExp(`/plans/new\\?locale=${locale}$`));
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

      // 画面を移らずに送る（S-04）ので、URL は編集の画面のまま
      await expect(page).toHaveURL(new RegExp(`/plans/${id}/edit\\?locale=${locale}$`));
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

// =================================================================================================
// US2: 画面を移らない操作とページを移る送信（JavaScript があるとき）の通信・サーバーの失敗、ログインが切れた
// （specs/007-error-notices の spec.md の US2、contracts/screens.md の 2、contracts/http.md の 2・5、research.md R-01〜R-05・R-14、tasks.md T033）
// - 通信の失敗は、画面が動き出し、送り先の経路の先読み（ActionRoutePreload）が済んだ後に context.setOffline(true) で起こし、確かめの後に戻す。
//   先読みの後の最初の送信で切るので、「画面を開いて最初の送信で通信が切れても同じ」も、同じテストで確かめる
// - サーバーの失敗は、送り先の `.data` の GET 以外の要求に route.fulfill({ status: 500, contentType: "text/plain" }) を返す
// - 並べ替えの通信・サーバー・ログインの失敗は e2e/plan-reorder.spec.ts、地図の読み込みの失敗は e2e/map.spec.ts、現在地の失敗は e2e/nearby.spec.ts でも確かめる
// =================================================================================================

type Failure = "network" | "server";
const FAILURES: Failure[] = ["network", "server"];

const US2_TEXTS: Record<Locale, { favorite: string; editName: string; del: string; up: string; down: string; position: (n: number) => string; destroyed: string; removed: string }> = {
  ja: { favorite: "お気に入り", editName: "名前を編集", del: "削除", up: "上へ", down: "下へ", position: (n) => `${n} 番目`, destroyed: "削除しました", removed: "旅程表から削除しました。" },
  en: { favorite: "Favorite", editName: "Edit Name", del: "Delete", up: "Move up", down: "Move down", position: (n) => `No. ${n}`, destroyed: "Deleted successfully", removed: "Removed from the itinerary." },
};

/** 帯の役割の付いた文（失敗・ログインが切れたは alert） */
const noticeAlert = (page: Page, text: string): Locator => actionNotice(page).getByRole("alert").filter({ hasText: text });

/** 失敗の種類の帯の文 */
const failureText = (locale: Locale, failure: Failure): string => ACTION_NOTICE_TEXTS[locale][failure];

/**
 * 送り先の経路の先読みが済むのを待つ: 経路の情報（/__manifest）が届いて、ページの経路の一覧（window.__reactRouterManifest.routes）に routeIds の
 * すべてが入り、それぞれの経路の JavaScript（module・clientActionModule・imports）がすべて読み終わった。通信を切る前に呼ぶ（research.md R-03・R-14）。
 * 画面の <link rel="modulepreload"> を数えるだけだと、経路の情報が届いてから <link> が出るまでの間に「すべて読み終わった」と見えてしまうため、経路の一覧から見る
 */
async function waitForActionRoute(page: Page, ...routeIds: string[]): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate((ids) => {
          type ManifestRoute = { module?: string; clientActionModule?: string; imports?: string[] };
          const routes = (window as unknown as { __reactRouterManifest?: { routes?: Record<string, ManifestRoute | undefined> } }).__reactRouterManifest?.routes;
          if (routes === undefined) return false;
          const loaded = new Set(
            (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((entry) => entry.responseEnd > 0).map((entry) => entry.name),
          );
          return ids.every((id) => {
            const route = routes[id];
            if (route === undefined) return false;
            const hrefs = [route.module, route.clientActionModule, ...(route.imports ?? [])].filter((href): href is string => typeof href === "string" && href !== "");
            return hrefs.every((href) => loaded.has(new URL(href, location.href).href));
          });
        }, routeIds),
      { message: `送り先の経路（${routeIds.join("・")}）の先読み` },
    )
    .toBe(true);
}

/** 番号の入った送り先（pathname）の経路の情報（/__manifest）が届くのを待つ（React Router は URL ごとに取りに行くため。通信を切る前に呼ぶ） */
async function waitForDiscovered(page: Page, pathname: string): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          (path) =>
            (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).some((entry) => {
              const url = new URL(entry.name);
              return url.pathname === "/__manifest" && (url.searchParams.get("paths") ?? "").split(",").includes(path) && entry.responseEnd > 0;
            }),
          pathname,
        ),
      { message: `送り先（${pathname}）の経路の情報` },
    )
    .toBe(true);
}

/** 失敗を起こす。戻すための関数を返す（通信は setOffline(false)、サーバーは経路の差し替えを外す） */
async function induceFailure(page: Page, failure: Failure, matches: (url: URL) => boolean): Promise<() => Promise<void>> {
  if (failure === "network") {
    await page.context().setOffline(true);
    return () => page.context().setOffline(false);
  }
  const predicate = (url: URL) => url.pathname.endsWith(".data") && matches(url);
  const handler = (route: Route) =>
    route.request().method() === "GET" ? route.continue() : route.fulfill({ status: 500, contentType: "text/plain", body: "server error" });
  await page.route(predicate, handler);
  return () => page.unroute(predicate, handler);
}

/** エラーページになっていない（本文があり、エラーページの見出しが無い。旅程表の作成・編集の画面は本文に見出しが無いので、見出しは数えない） */
async function expectNoErrorPage(page: Page): Promise<void> {
  await expect(main(page)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: /^(ページが見つかりません|エラーが発生しました|Page not found|Something went wrong)$/ })).toHaveCount(0);
}

const heartOf = (page: Page, locale: Locale, name: string) =>
  main(page).getByRole("article", { name, exact: true }).getByRole("button", { name: US2_TEXTS[locale].favorite, exact: true });

/** 要求で店を足す（居酒屋一覧のフォームと同じ要求） */
async function addShopByRequest(page: Page, baseURL: string, planId: number, shop: number): Promise<void> {
  const response = await page.request.post("/izakaya_plans?locale=ja", {
    form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": String(shop) },
    headers: { Origin: baseURL },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
}

test.describe("画面を移らない操作の失敗（US2）", () => {
  for (const locale of LOCALES) {
    for (const failure of FAILURES) {
      test(`${locale}・${failure}: ハートを入れる・外すが失敗すると、エラーページにならず、帯に理由、ハートは押す前の形。戻してもう一度押すと通る`, async ({ page }, testInfo) => {
        await loginAs(page, locale, uniqueGoogleSub(testInfo));
        await open(page, "/izakayas", { locale });
        await waitForHydration(page);
        await waitForActionRoute(page, "routes/favorites", "routes/favorite");
        const heart = heartOf(page, locale, shopName);
        await expect(heart).toHaveAttribute("aria-pressed", "false");

        // 入れる（画面を開いて最初の送信）
        let restore = await induceFailure(page, failure, (url) => url.pathname.startsWith("/favorites"));
        await heart.click();
        await expect(noticeAlert(page, failureText(locale, failure))).toBeVisible();
        await expect(heart).toHaveAttribute("aria-pressed", "false");
        await expectNoErrorPage(page);
        await restore();
        await heart.click();
        await expect(heart).toHaveAttribute("aria-pressed", "true");
        // 次の操作の始めで帯は消える
        await expect(actionNotice(page)).toHaveCount(0);

        // 外す（送り先 /favorites/<番号> の経路の情報が届いてから）
        const removeAction = await heart.locator("xpath=ancestor::form").getAttribute("action");
        await waitForDiscovered(page, new URL(removeAction!, "http://localhost").pathname);
        restore = await induceFailure(page, failure, (url) => url.pathname.startsWith("/favorites"));
        await heart.click();
        await expect(noticeAlert(page, failureText(locale, failure))).toBeVisible();
        await expect(heart).toHaveAttribute("aria-pressed", "true");
        await expectNoErrorPage(page);
        await restore();
        await heart.click();
        await expect(heart).toHaveAttribute("aria-pressed", "false");
        await expect(actionNotice(page)).toHaveCount(0);
      });

      test(`${locale}・${failure}: 名前のその場の編集が失敗すると、編集は開いたままで入れた値が残り、帯に理由。戻してもう一度押すと保存できる`, async ({ page }, testInfo) => {
        const t = TEXTS[locale];
        await loginAs(page, locale, uniqueGoogleSub(testInfo));
        await page.goto(`/profile?locale=${locale}`);
        await waitForHydration(page);
        await main(page).getByRole("link", { name: t.editName, exact: true }).click();
        const input = main(page).getByLabel(t.nameLabel, { exact: true });
        await input.fill("合成の新しい名前");

        const restore = await induceFailure(page, failure, (url) => url.pathname === "/profile.data");
        await main(page).getByRole("button", { name: t.update, exact: true }).click();
        await expect(noticeAlert(page, failureText(locale, failure))).toBeVisible();
        await expect(input).toBeVisible();
        await expect(input).toHaveValue("合成の新しい名前");
        await expectNoErrorPage(page);

        await restore();
        await main(page).getByRole("button", { name: t.update, exact: true }).click();
        await expect(input).toHaveCount(0);
        await expect(main(page).getByText("合成の新しい名前", { exact: true })).toBeVisible();
      });
    }
  }

  test("通信の失敗: 並べ替え（上へ）が失敗すると元の順に戻り、帯に理由。戻してもう一度押すと保存できる", async ({ page, baseURL }, testInfo) => {
    const u = US2_TEXTS.ja;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "ja", "合成の並べ替えの失敗");
    for (const shop of [1, 2]) await addShopByRequest(page, baseURL!, planId, shop);
    await open(page, `/plans/${planId}`, { locale: "ja" });
    await waitForHydration(page);
    await waitForActionRoute(page, "routes/izakaya-plan-reorder");
    // 2つ目の行の並べ替えの送り先の経路の情報も届いている（ActionRoutePreload の discoverActions）
    const secondId = await main(page)
      .locator("form[action^='/izakaya_plans/']")
      .nth(1)
      .evaluate((form) => new URL((form as HTMLFormElement).action).pathname.split("/").at(-1));
    await waitForDiscovered(page, `/izakaya_plans/${secondId}/reorder`);
    const names = () => main(page).getByRole("article").getByRole("heading", { level: 2 }).allTextContents();
    const before = (await names()).map((name) => name.trim());
    const second = before[1]!;

    const restore = await induceFailure(page, "network", () => true);
    await main(page).getByRole("button", { name: `${u.up} ${second} ${u.position(2)}`, exact: true }).click();
    await expect(noticeAlert(page, ACTION_NOTICE_TEXTS.ja.network)).toBeVisible();
    await expect.poll(async () => (await names()).map((name) => name.trim())).toEqual(before);
    await restore();
    await main(page).getByRole("button", { name: `${u.up} ${second} ${u.position(2)}`, exact: true }).click();
    await expect.poll(async () => (await names()).map((name) => name.trim())).toEqual([before[1], before[0]]);
    await expect(actionNotice(page)).toHaveCount(0);
  });
});

test.describe("ページを移る送信の失敗（US2。JavaScript があるとき。S-04）", () => {
  for (const locale of LOCALES) {
    for (const failure of FAILURES) {
      test(`${locale}・${failure}: 作成と編集が失敗すると、画面を移らず、入れた値が残り、帯に理由。戻してもう一度押すと保存できる`, async ({ page }, testInfo) => {
        const t = TEXTS[locale];
        await loginAs(page, locale, uniqueGoogleSub(testInfo));

        // 作成（画面を開いて最初の送信）
        await open(page, "/plans/new", { locale });
        await waitForHydration(page);
        await waitForActionRoute(page, "routes/plans");
        let f = planFields(page, locale);
        await f.name.fill("合成の失敗の旅程表");
        await f.isPublic.check();
        await f.description.fill("合成の説明");
        let restore = await induceFailure(page, failure, (url) => url.pathname === "/plans.data");
        await main(page).getByRole("button", { name: t.create, exact: true }).click();
        await expect(noticeAlert(page, failureText(locale, failure))).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`/plans/new\\?locale=${locale}$`));
        await expect(f.name).toHaveValue("合成の失敗の旅程表");
        await expect(f.isPublic).toBeChecked();
        await expect(f.description).toHaveValue("合成の説明");
        await expectNoErrorPage(page);
        await restore();
        await main(page).getByRole("button", { name: t.create, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
        const id = Number(new URL(page.url()).pathname.split("/").at(-1));

        // 編集
        await open(page, `/plans/${id}/edit`, { locale });
        await waitForHydration(page);
        await waitForActionRoute(page, "routes/plan");
        f = planFields(page, locale);
        await f.name.fill("合成の直した旅程表");
        restore = await induceFailure(page, failure, (url) => url.pathname === `/plans/${id}.data`);
        await main(page).getByRole("button", { name: t.update, exact: true }).click();
        await expect(noticeAlert(page, failureText(locale, failure))).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`/plans/${id}/edit\\?locale=${locale}$`));
        await expect(f.name).toHaveValue("合成の直した旅程表");
        await expectNoErrorPage(page);
        await restore();
        await main(page).getByRole("button", { name: t.update, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`/plans/${id}\\?locale=${locale}$`));
        await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("合成の直した旅程表");
      });

      test(`${locale}・${failure}: 旅程表一覧の削除と、詳細の店を外すが失敗すると、画面を移らず消えず、帯に理由。戻してもう一度押すと消える`, async ({ page, baseURL }, testInfo) => {
        const u = US2_TEXTS[locale];
        await loginAs(page, locale, uniqueGoogleSub(testInfo));
        const name = "合成の消す旅程表";
        const id = await createPlan(page, locale, name);
        await addShopByRequest(page, baseURL!, id, SHOP);
        page.on("dialog", (dialog) => void dialog.accept());

        // 店を外す（詳細）
        await open(page, `/plans/${id}`, { locale });
        await waitForHydration(page);
        await waitForActionRoute(page, "routes/izakaya-plan");
        const removeButton = main(page).getByRole("button", { name: `${u.del} ${shopName} ${u.position(1)}`, exact: true });
        await waitForDiscovered(page, new URL((await removeButton.locator("xpath=ancestor::form").getAttribute("action"))!, "http://localhost").pathname);
        let restore = await induceFailure(page, failure, (url) => url.pathname.startsWith("/izakaya_plans/"));
        await removeButton.click();
        await expect(noticeAlert(page, failureText(locale, failure))).toBeVisible();
        await expect(main(page).getByRole("article")).toHaveCount(1);
        await expect(page).toHaveURL(new RegExp(`/plans/${id}\\?locale=${locale}$`));
        await restore();
        await removeButton.click();
        await expect(page.getByRole("status").filter({ hasText: u.removed })).toBeVisible();
        await expect(main(page).getByRole("article")).toHaveCount(0);

        // 削除（旅程表一覧のカード）
        await open(page, "/plans", { locale });
        await waitForHydration(page);
        await waitForActionRoute(page, "routes/plan");
        const card = main(page).getByRole("article", { name, exact: true });
        await waitForDiscovered(page, `/plans/${id}`);
        restore = await induceFailure(page, failure, (url) => url.pathname === `/plans/${id}.data`);
        await card.getByRole("button", { name: `${u.del} ${name}`, exact: true }).click();
        await expect(noticeAlert(page, failureText(locale, failure))).toBeVisible();
        await expect(card).toBeVisible();
        await expectNoErrorPage(page);
        await restore();
        await card.getByRole("button", { name: `${u.del} ${name}`, exact: true }).click();
        await expect(page.getByRole("status").filter({ hasText: u.destroyed })).toBeVisible();
        await expect(main(page).getByRole("article", { name, exact: true })).toHaveCount(0);
      });
    }
  }

  test("削除と店を外すの成功の後の移動は、今の <Form> と同じく履歴を置き換える（履歴の数が変わらず、戻るボタンで前の画面）", async ({ page, baseURL }, testInfo) => {
    const u = US2_TEXTS.ja;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const name = "合成の履歴の旅程表";
    const id = await createPlan(page, "ja", name);
    await addShopByRequest(page, baseURL!, id, SHOP);
    page.on("dialog", (dialog) => void dialog.accept());

    // 店を外す: トップ → 詳細 → 外す（同じ詳細に置き換え）→ 戻るとトップ
    await open(page, "/", { locale: "ja" });
    await open(page, `/plans/${id}`, { locale: "ja" });
    await waitForHydration(page);
    const lengthBefore = await page.evaluate(() => window.history.length);
    await main(page).getByRole("button", { name: `${u.del} ${shopName} ${u.position(1)}`, exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: u.removed })).toBeVisible();
    expect(await page.evaluate(() => window.history.length)).toBe(lengthBefore);
    await page.goBack();
    await expect(page).toHaveURL(/\/\?locale=ja$/);

    // 削除: 旅程表一覧 → 削除（同じ一覧に置き換え）→ 戻るとトップ
    await open(page, "/plans", { locale: "ja" });
    await waitForHydration(page);
    const listLength = await page.evaluate(() => window.history.length);
    await main(page).getByRole("article", { name, exact: true }).getByRole("button", { name: `${u.del} ${name}`, exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: u.destroyed })).toBeVisible();
    expect(await page.evaluate(() => window.history.length)).toBe(listLength);
    await expect(page).toHaveURL(/\/plans\?locale=ja$/);
  });
});

test.describe("画面の下の帯の動き（US2）", () => {
  test("幅 390 px: 一覧の下のほうのハートの失敗で、帯は画面の中、カードのボタンと Tab のフォーカスは帯に隠れない。閉じる・閉じた後のフォーカス・1つだけ・時間で消えない・移動で消える", async ({ page }, testInfo) => {
    const n = ACTION_NOTICE_TEXTS.ja;
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await open(page, "/izakayas", { locale: "ja" });
    await waitForHydration(page);
    const restore = await induceFailure(page, "server", (url) => url.pathname.startsWith("/favorites"));
    const hearts = main(page).getByRole("button", { name: US2_TEXTS.ja.favorite, exact: true });
    const last = hearts.last();
    await last.scrollIntoViewIfNeeded();
    await last.click();
    const bar = actionNotice(page);
    await expect(noticeAlert(page, n.server)).toBeVisible();

    // 帯は画面の中。押したハートは帯に隠れない
    const viewport = page.viewportSize()!;
    const barBox = (await bar.boundingBox())!;
    expect(barBox.y + barBox.height).toBeLessThanOrEqual(viewport.height + 1);
    expect(barBox.y).toBeGreaterThanOrEqual(0);
    const lastBox = (await last.boundingBox())!;
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(barBox.y + 1);

    // Tab で移ったフォーカスの要素も帯に隠れない（scroll-padding-bottom）
    await last.focus();
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press("Tab");
      const focused = await page.evaluate(() => {
        const active = document.activeElement;
        if (active === null || active.closest("[data-testid='action-notice']") !== null) return null;
        const rect = active.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom };
      });
      if (focused === null) break; // 帯の中の部品（ログイン・閉じる）に入った
      const currentBar = (await bar.boundingBox())!;
      expect(focused.bottom).toBeLessThanOrEqual(currentBar.y + 1);
    }

    // 時間では消えない（数秒待っても残る）
    await page.waitForTimeout(6000);
    await expect(noticeAlert(page, n.server)).toBeVisible();

    // 続けて失敗しても1つだけ
    await last.click();
    await expect(noticeAlert(page, n.server)).toBeVisible();
    await expect(bar).toHaveCount(1);
    await expect(bar.getByRole("alert")).toHaveCount(1);

    // 閉じるボタンで消え、フォーカスは帯を出した操作の要素（ハート）へ戻る
    await bar.getByRole("button", { name: n.close, exact: true }).click();
    await expect(bar).toHaveCount(0);
    await expect(last).toBeFocused();

    // サイトの中の移動で消える
    await last.click();
    await expect(noticeAlert(page, n.server)).toBeVisible();
    await restore();
    await page.getByRole("banner").getByRole("link", { name: TEXTS.ja.mypage }).click();
    await expect(page).toHaveURL(/\/profile\?locale=ja$/);
    await expect(bar).toHaveCount(0);
  });
});

test.describe("ログインが切れた（US2）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: ハートと名前のその場の編集は、画面を移らず、帯に理由とログインのリンク。リンクからログインすると元の画面に戻る`, async ({ page }, testInfo) => {
      const n = ACTION_NOTICE_TEXTS[locale];
      const t = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));

      // ハート（ログイン中に開いた一覧で、Cookie を消してから押す）
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      await page.context().clearCookies();
      await heartOf(page, locale, shopName).click();
      await expect(noticeAlert(page, n.sessionExpired)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/izakayas\\?locale=${locale}$`));
      await expect(heartOf(page, locale, shopName)).toHaveAttribute("aria-pressed", "false");
      const loginLink = actionNotice(page).getByRole("link", { name: n.login, exact: true });
      await expect(loginLink).toHaveAttribute("href", `/login?locale=${locale}&return_to=${encodeURIComponent(`/izakayas?locale=${locale}`)}`);

      // リンクからログインの画面へ。ログインすると元の画面（一覧）に戻る
      await loginLink.click();
      await expect(page).toHaveURL((url) => url.pathname === "/login");
      await waitForHydration(page);
      await page.getByRole("banner").getByRole("link", { name: t.login }).click();
      await expect(page.getByRole("banner").getByRole("link", { name: t.mypage })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/izakayas\\?locale=${locale}$`));

      // 名前のその場の編集
      await page.goto(`/profile?locale=${locale}`);
      await waitForHydration(page);
      await main(page).getByRole("link", { name: t.editName, exact: true }).click();
      await main(page).getByLabel(t.nameLabel, { exact: true }).fill("合成の切れた後の名前");
      await page.context().clearCookies();
      await main(page).getByRole("button", { name: t.update, exact: true }).click();
      await expect(noticeAlert(page, n.sessionExpired)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/profile\\?locale=${locale}$`));
      await expect(main(page).getByLabel(t.nameLabel, { exact: true })).toHaveValue("合成の切れた後の名前");
      await expect(actionNotice(page).getByRole("link", { name: n.login, exact: true })).toHaveAttribute(
        "href",
        `/login?locale=${locale}&return_to=${encodeURIComponent(`/profile?locale=${locale}`)}`,
      );
    });

    test(`${locale}: 旅程表の作成・削除は、ログインの画面に移り、ヘッダーの下に理由が出る（帯ではない）。ログインすると元の画面`, async ({ page }, testInfo) => {
      const n = ACTION_NOTICE_TEXTS[locale];
      const t = TEXTS[locale];
      const u = US2_TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const name = "合成の切れた後の旅程表";
      await createPlan(page, locale, name);

      // 作成
      await open(page, "/plans/new", { locale });
      await waitForHydration(page);
      await planFields(page, locale).name.fill("合成の書きかけ");
      await page.context().clearCookies();
      await main(page).getByRole("button", { name: t.create, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("return_to") === `/plans/new?locale=${locale}`);
      await expect(page.getByRole("alert").filter({ hasText: n.sessionExpired })).toBeVisible();
      await expect(actionNotice(page)).toHaveCount(0);
      // ログインすると作成の画面（書きかけは戻らない）
      await waitForHydration(page);
      await page.getByRole("banner").getByRole("link", { name: t.login }).click();
      await expect(page).toHaveURL(new RegExp(`/plans/new\\?locale=${locale}$`));
      await expect(planFields(page, locale).name).toHaveValue("");

      // 削除（旅程表一覧のカード）
      await open(page, "/plans", { locale });
      await waitForHydration(page);
      page.on("dialog", (dialog) => void dialog.accept());
      await page.context().clearCookies();
      await main(page).getByRole("article", { name, exact: true }).getByRole("button", { name: `${u.del} ${name}`, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("return_to") === `/plans?locale=${locale}`);
      await expect(page.getByRole("alert").filter({ hasText: n.sessionExpired })).toBeVisible();
      await waitForHydration(page);
      await page.getByRole("banner").getByRole("link", { name: t.login }).click();
      await expect(page).toHaveURL(new RegExp(`/plans\\?locale=${locale}$`));
      // 消えていない
      await expect(main(page).getByRole("article", { name, exact: true })).toBeVisible();
    });
  }

  test("GET でマイページを開いてログインの画面に移るときは、理由を出さない", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await page.context().clearCookies();
    await page.goto("/profile?locale=ja");
    await expect(page).toHaveURL((url) => url.pathname === "/login");
    await expect(page.getByRole("alert").filter({ hasText: ACTION_NOTICE_TEXTS.ja.sessionExpired })).toHaveCount(0);
  });
});

// =================================================================================================
// US5: エラーページ（specs/007-error-notices の spec.md の US5・FR-010、contracts/screens.md の 6、research.md R-11、tasks.md T048）
// - 500 のエラーページ（/__e2e/server-error）: 今の形（状態コードの数字・見出し・本文・トップへのリンク）で、本文は帯のサーバーの失敗の文と同じ
// - ブラウザの中で画面を移るときに通信が切れた: 状態コードの数字を出さず、通信の文（errors.network_error.*）とトップへのリンク
//   - 居酒屋一覧の店名の検索（同じ経路への GET の移動。経路の情報と経路の JavaScript は読み済みなので、loader のデータ〈/izakayas.data〉の取得が
//     TypeError（Failed to fetch）で失敗し、root の ErrorBoundary に届く）
//   - 店名のリンク（詳細）: React Router は、まだ読んでいない経路の JavaScript の読み込みに失敗すると、ページを読み直す（routeModules.js の
//     loadRouteModule。通信が切れていればブラウザの「接続できません」の画面になり、このアプリのエラーページは出ない）。経路の情報（/__manifest）の
//     取得の失敗は ErrorBoundary に届くが、店名のリンクは data-discover で動き出した後に先に取られる。そのため、通信があるうちに一度詳細を開いて戻り
//     （詳細の経路の JavaScript を読み済みにする）、別の店の URL の経路の情報が届いたのを待ってから通信を切り、その店のリンクを押す。
//     loader のデータ〈/izakayas/<番号>.data〉の取得が TypeError で失敗する
//   - 「次の10件」は loader を呼ばないので使わない（tasks.md の M5）
// =================================================================================================

const US5_TEXTS: Record<Locale, { serverTitle: string; networkTitle: string; notFoundTitle: string; back: string; searchByName: string; search: string; home: string }> = {
  ja: {
    serverTitle: "エラーが発生しました",
    networkTitle: "ページを開けませんでした",
    notFoundTitle: "ページが見つかりません",
    back: "トップへ戻る",
    searchByName: "店名で検索する",
    search: "検索",
    home: "Welcome to DEEP OSAKA",
  },
  en: {
    serverTitle: "Something went wrong",
    networkTitle: "Could not open the page",
    notFoundTitle: "Page not found",
    back: "Back to top",
    searchByName: "Search by Name",
    search: "Search",
    home: "Welcome to DEEP OSAKA",
  },
};

/** 通信の失敗のエラーページ: 状態コードの数字が無く、見出しと本文は通信の文、言語を保ってトップへのリンク。500・404 の見出しは無い */
async function expectNetworkErrorPage(page: Page, locale: Locale): Promise<void> {
  const t = US5_TEXTS[locale];
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.networkTitle);
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(main(page)).toContainText(ACTION_NOTICE_TEXTS[locale].network);
  await expect(main(page)).not.toContainText(/\d/);
  for (const title of [t.serverTitle, t.notFoundTitle]) await expect(page.getByRole("heading", { name: title, exact: true })).toHaveCount(0);
  await expect(main(page).getByRole("link", { name: t.back, exact: true })).toHaveAttribute("href", `/?locale=${locale}`);
}

/** 通信を戻して「トップへ戻る」を押すと、トップに移る */
async function backToTopAfterReconnect(page: Page, locale: Locale): Promise<void> {
  await page.context().setOffline(false);
  await main(page).getByRole("link", { name: US5_TEXTS[locale].back, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/\\?locale=${locale}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(US5_TEXTS[locale].home);
}

test.describe("エラーページ（US5）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 500 のエラーページは、状態コードの数字と見出し、本文は帯のサーバーの失敗の文、トップへのリンク`, async ({ page }) => {
      const t = US5_TEXTS[locale];
      const response = await open(page, "/__e2e/server-error", { locale });
      expect(response?.status()).toBe(500);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.serverTitle);
      await expect(main(page).getByText("500", { exact: true })).toBeVisible();
      await expect(main(page)).toContainText(ACTION_NOTICE_TEXTS[locale].server);
      await expect(page.getByRole("heading", { name: t.networkTitle, exact: true })).toHaveCount(0);
      await expect(main(page).getByRole("link", { name: t.back, exact: true })).toHaveAttribute("href", `/?locale=${locale}`);
    });

    test(`${locale}: 居酒屋一覧で画面が動き出した後に通信を切って店名の検索を送ると、状態コードの数字の無い通信のエラーページ。通信を戻すとトップへ戻れる`, async ({ page }) => {
      const t = US5_TEXTS[locale];
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      const details = page.getByTestId("name-search");
      if ((await details.getAttribute("open")) === null) await details.locator("summary").click();
      await details.getByRole("textbox", { name: t.searchByName }).fill("合成の検索語");

      await page.context().setOffline(true);
      try {
        await details.getByRole("button", { name: t.search, exact: true }).click();
        await expectNetworkErrorPage(page, locale);
      } finally {
        await page.context().setOffline(false);
      }
      await backToTopAfterReconnect(page, locale);
    });

    test(`${locale}: 居酒屋一覧で画面が動き出した後に通信を切って店名のリンクを押すと、状態コードの数字の無い通信のエラーページ`, async ({ page }) => {
      const shopLinks = () => main(page).getByRole("article").getByRole("heading", { level: 2 }).getByRole("link");
      const firstLink = () => main(page).getByRole("article").getByRole("heading", { level: 2 }).getByRole("link", { name: shopName, exact: true });
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);

      // 通信があるうちに一度詳細を開いて戻る（詳細の経路の JavaScript を読み済みにする。上の説明）
      await firstLink().click();
      await expect(page).toHaveURL((url) => url.pathname === `/izakayas/${SHOP}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(shopName);
      await page.goBack();
      await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
      await expect(firstLink()).toBeVisible();

      // 通信を切ってから押すのは、まだ開いていない別の店（ブラウザの HTTP のキャッシュに頼らないため）。その URL の経路の情報が届くのを待つ
      const otherLink = shopLinks().filter({ hasNotText: shopName }).first();
      const otherPath = new URL((await otherLink.getAttribute("href"))!, "http://e2e.invalid").pathname;
      expect(otherPath).toMatch(/^\/izakayas\/\d+$/);
      await waitForDiscovered(page, otherPath);

      await page.context().setOffline(true);
      try {
        await otherLink.click();
        await expect(page).toHaveURL((url) => url.pathname === otherPath);
        await expectNetworkErrorPage(page, locale);
      } finally {
        await page.context().setOffline(false);
      }
      await backToTopAfterReconnect(page, locale);
    });
  }
});
