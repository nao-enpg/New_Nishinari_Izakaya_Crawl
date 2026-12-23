// 入力の誤りの知らせ（specs/007-error-notices の spec.md の US1、contracts/screens.md の 3・4、research.md R-06〜R-09・R-14、
// data-model.md の 3、tasks.md T020）。名前（その場・/profile/edit）、旅程表（作成・編集）、店の追加、問い合わせで、
// 理由は誤った欄のすぐ下だけに出し（フォームの上・ヘッダーの下・画面の下の帯の知らせは出さない）、最初の誤りの欄へ移ることを確かめる。
// - 日本語・英語、JavaScript がある・無い（javaScriptEnabled: false の context。JavaScript の動く context でログインした Cookie を入れる）
// - 確かめること: 欄の下の理由、aria-invalid、aria-describedby が「理由の id」「決まりの説明・残りの文字数の id」をこの順で指す、フォーカスの移り先
//   （JavaScript がある: focus()、無い: autofocus）、欄が上に貼り付くヘッダーに隠れない、入れた値が残る、直して1回の送り直しで保存できる（SC-003）、
//   残りの文字数（動き出した後。超えたら印と超過の文。JavaScript が無いときは決まりの説明）
// - ログインは、テスト用ログイン（E2E のビルドだけ）で、テストごとに一意の googleSub（新しい人）を使う。合成のユーザー1のデータは変えない
// - 文言は辞書の案（関門2で Nao が承認する）。変わったら、e2e/helpers/error-notices.ts の ERROR_NOTICE_TEXTS を直す
// - 共通の部品（ログイン・旅程表の作成・失敗の起こし方・経路の先読みの待ち方など）は e2e/helpers/error-notices.ts（T049 で移した。動きは同じ）
import type { Browser, BrowserContext, Cookie, Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { ACTION_NOTICE_TEXTS, actionNotice } from "./helpers/action-notice";
import {
  addShopByRequest,
  createPlan,
  describedTexts,
  ERROR_NOTICE_TEXTS as TEXTS,
  expectNoErrorPage,
  type Failure,
  heartOf,
  induceFailure,
  loginAs,
  main,
  planFields,
  US2_TEXTS,
  waitForActionRoute,
  waitForDiscovered,
} from "./helpers/error-notices";
import { E2E_LIST_SEED, LISTED_IDS_SEEDED, waitForSeedWritten } from "./helpers/list-seed";
import { loginPageButton, navMypageLink, uniqueGoogleSub, waitForHydration } from "./helpers/login";
import { acceptDeleteConfirmations } from "./helpers/delete-confirm";
import { detailAddButton, detailAddSelect, detailAddSheet, detailAddSubmit, openDetailAddSheet } from "./helpers/detail-add-sheet";
import { openPlanCardMenu } from "./helpers/plan-card";

const LOCALES: Locale[] = ["ja", "en"];
const SESSION_COOKIE = "__Host-session";
const NAME_51 = "あ".repeat(51);
const DESCRIPTION_501 = "い".repeat(501);
/**
 * 載せている店。一覧の最初の10件のカードに出る店（F13: 一覧は決まった種で混ぜた並びなので、その並びの2つ目。
 * 番号の順の頃の店 2 と同じ位置）
 */
const SHOP = LISTED_IDS_SEEDED[1]!;
const shopName = SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === SHOP)!.name;

// ---- 共通の部品 ----------------------------------------------------------------------------------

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

/** 欄の上の端が、上に貼り付くヘッダーの下の端より下（ヘッダーに隠れていない） */
async function expectBelowHeader(page: Page, field: Locator): Promise<void> {
  // F23: 旅程表追加はシート（小窓）の中。開いている間は、シートの外（ヘッダーを含む）が読み上げから外れる（aria-hidden）ので、隠れたものも含めて探す
  const header = await page.getByRole("banner", { includeHidden: true }).boundingBox();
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

// F23（specs/023-izakaya-reviews の contracts/screens.md の 3・7、research.md R-14、S-01 の B、tasks.md T047）: 詳細の欄と「追加」は、丸いボタンの「旅程表追加」から開く
// シート（<main> の外の dialog）の中に移った。シートの中から探す。JavaScript が無いと「旅程表追加」は押せない（C-037 の JavaScript 無しの追加をやめた。C-043）
const selectOf = (page: Page, locale: Locale) => detailAddSelect(page, locale);
/** 居酒屋の詳細の「追加」（F15。specs/015-detail-add-to-plan で一覧から詳細へ移した。欄とボタンは1つずつ。F23 でシートの中） */
const addOf = (page: Page, locale: Locale) => detailAddSubmit(page, locale);

test.describe("店の追加の誤り（US1）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: スマホの幅で詳細の「${TEXTS[locale].add}」を選ばずに押すと、送らずに、旅程表を選ぶ欄の下に理由が出て欄へ移る（ヘッダーに隠れない）。選んで押し直すと足せる`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      await page.setViewportSize({ width: 390, height: 844 });
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      // 旅程表が2つなので、欄は「旅程表を選択」から（F15 の S-03 の A）
      const planId = await createPlan(page, locale, "合成の追加の誤り");
      await createPlan(page, locale, "合成の追加の誤り2");
      await open(page, `/izakayas/${SHOP}`, { locale });
      await waitForHydration(page);
      let posted = 0;
      page.on("request", (request) => {
        if (request.method() === "POST" && new URL(request.url()).pathname.startsWith("/izakaya_plans")) posted += 1;
      });

      await openDetailAddSheet(page, locale);
      const add = addOf(page, locale);
      await add.scrollIntoViewIfNeeded();
      await add.click();
      const select = selectOf(page, locale);
      await expectFieldError(page, select, t.planRequired, null);
      await expect(select).toBeFocused();
      await expectBelowHeader(page, select);
      expect(posted).toBe(0);

      // 選ぶと理由が消え、押し直すと足せる（SC-003）
      await select.selectOption({ label: "合成の追加の誤り" });
      // 選んだ後は、読み上げの名前で探さず、欄の name で探す（選んだ後も名前が「旅程表を選択」のままかは、別に確かめる）
      const selectByName = detailAddSheet(page, locale).locator('select[name="izakaya_plan[plan_id]"]');
      await expect(selectByName).not.toHaveAttribute("aria-invalid", "true");
      await expect(selectByName).toHaveAccessibleName(t.selectPlan);
      await expect(detailAddSheet(page, locale).getByText(t.planRequired)).toHaveCount(0);
      // F14（specs/014-in-page-actions）: 足しても画面を移らず、帯に知らせ
      const url = page.url();
      await addOf(page, locale).click();
      await expect(actionNotice(page).getByRole("status")).toContainText(t.added);
      expect(page.url()).toBe(url);
      await page.goto(`/plans/${planId}?locale=${locale}`);
      await expect(main(page).getByRole("article")).toHaveCount(1);
    });
  }

  test("JavaScript が無いとき: 詳細の「旅程表追加」は押せず、旅程表を選ぶ欄も「追加」も無い（欄の下の理由を出す場所が無い。F23 の S-01 の B。C-043）", async ({ page, browser, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await createPlan(page, "ja", "合成の JavaScript なしの追加");
    await createPlan(page, "ja", "合成の JavaScript なしの追加2");
    const context = await noScriptContext(page, browser, baseURL!);
    try {
      const plain = await context.newPage();
      await plain.goto(`/izakayas/${SHOP}?locale=ja`);
      await expect(detailAddButton(plain, "ja")).toBeDisabled();
      await expect(plain.getByRole("combobox")).toHaveCount(0);
      await expect(plain.getByRole("button", { name: TEXTS.ja.add, exact: true })).toHaveCount(0);
      await expect(plain.locator("form[action^='/izakaya_plans']")).toHaveCount(0);
      await expect(plain.getByRole("alert")).toHaveCount(0);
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

const FAILURES: Failure[] = ["network", "server"];

/** 帯の役割の付いた文（失敗・ログインが切れたは alert） */
const noticeAlert = (page: Page, text: string): Locator => actionNotice(page).getByRole("alert").filter({ hasText: text });

/** 失敗の種類の帯の文 */
const failureText = (locale: Locale, failure: Failure): string => ACTION_NOTICE_TEXTS[locale][failure];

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
        await acceptDeleteConfirmations(page);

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
        // 「削除」は「…」の中（F22）
        await openPlanCardMenu(card);
        await card.getByRole("button", { name: `${u.del} ${name}`, exact: true }).click();
        await expect(noticeAlert(page, failureText(locale, failure))).toBeVisible();
        await expect(card).toBeVisible();
        await expectNoErrorPage(page);
        await restore();
        await openPlanCardMenu(card);
        await card.getByRole("button", { name: `${u.del} ${name}`, exact: true }).click();
        await expect(page.getByRole("status").filter({ hasText: u.destroyed })).toBeVisible();
        await expect(main(page).getByRole("article", { name, exact: true })).toHaveCount(0);
      });
    }
  }

  test("削除と店を外すの成功の後も、画面を移らず履歴の数が変わらない（戻るボタンで前の画面。F14 で移動そのものが無くなった）", async ({ page, baseURL }, testInfo) => {
    const u = US2_TEXTS.ja;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const name = "合成の履歴の旅程表";
    const id = await createPlan(page, "ja", name);
    await addShopByRequest(page, baseURL!, id, SHOP);
    await acceptDeleteConfirmations(page);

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
    await openPlanCardMenu(main(page).getByRole("article", { name, exact: true }));
    await main(page).getByRole("article", { name, exact: true }).getByRole("button", { name: `${u.del} ${name}`, exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: u.destroyed })).toBeVisible();
    expect(await page.evaluate(() => window.history.length)).toBe(listLength);
    await expect(page).toHaveURL(/\/plans\?locale=ja$/);
  });
});

// 422 の後に、直した値の送信が通信・サーバーで失敗したとき（T056 のレビューで直した）: 欄の下の前の理由は消え（今の値には当たらない）、
// 欄に aria-invalid も無い。帯の知らせはフォーカスを動かさない（FR-009）ので、フォーカスは押したボタンに残る
test.describe("422 の後の通信・サーバーの失敗（US1・US2。T056）", () => {
  for (const failure of FAILURES) {
    test(`ja・${failure}: 名前のその場の編集で 422 の後に直した名前が失敗すると、欄の下の前の理由は消え、フォーカスは「更新」に残る。戻してもう一度押すと保存できる`, async ({ page }, testInfo) => {
      const t = TEXTS.ja;
      await loginAs(page, "ja", uniqueGoogleSub(testInfo));
      await page.goto("/profile?locale=ja");
      await waitForHydration(page);
      await main(page).getByRole("link", { name: t.editName, exact: true }).click();
      const input = main(page).getByLabel(t.nameLabel, { exact: true });
      const submit = main(page).getByRole("button", { name: t.update, exact: true });

      await input.fill("");
      await submit.click();
      await expectFieldError(page, input, t.nameBlank, t.remaining(50));
      await expect(input).toBeFocused();

      // 直した名前（8 文字）が失敗する
      await input.fill("合成の新しい名前");
      const restore = await induceFailure(page, failure, (url) => url.pathname === "/profile.data");
      await submit.click();
      await expect(noticeAlert(page, failureText("ja", failure))).toBeVisible();
      await expectNoFieldError(page, input, t.remaining(42));
      await expect(main(page).getByText(t.nameBlank, { exact: true })).toHaveCount(0);
      await expect(submit).toBeFocused();
      await expect(input).toHaveValue("合成の新しい名前");
      await expectNoErrorPage(page);

      await restore();
      await submit.click();
      await expect(input).toHaveCount(0);
      await expect(main(page).getByText("合成の新しい名前", { exact: true })).toBeVisible();
    });

    test(`ja・${failure}: 旅程表の作成で 422 の後に直した値が失敗すると、欄の下の前の理由は消え、フォーカスは「作成」に残る。戻してもう一度押すと保存できる`, async ({ page }, testInfo) => {
      const t = TEXTS.ja;
      await loginAs(page, "ja", uniqueGoogleSub(testInfo));
      await open(page, "/plans/new", { locale: "ja" });
      await waitForHydration(page);
      await waitForActionRoute(page, "routes/plans");
      const f = planFields(page, "ja");
      const submit = main(page).getByRole("button", { name: t.create, exact: true });

      await submit.click();
      await expectFieldError(page, f.name, t.planNameBlank, t.remaining(50));
      await expect(f.name).toBeFocused();

      // 直した旅程タイトル（6 文字）が失敗する
      await f.name.fill("合成の旅程表");
      const restore = await induceFailure(page, failure, (url) => url.pathname === "/plans.data");
      await submit.click();
      await expect(noticeAlert(page, failureText("ja", failure))).toBeVisible();
      await expect(page).toHaveURL(/\/plans\/new\?locale=ja$/);
      await expectNoFieldError(page, f.name, t.remaining(44));
      await expectNoFieldError(page, f.description, t.remaining(500));
      await expect(main(page).getByText(t.planNameBlank, { exact: true })).toHaveCount(0);
      await expect(submit).toBeFocused();
      await expect(f.name).toHaveValue("合成の旅程表");
      await expectNoErrorPage(page);

      await restore();
      await submit.click();
      await expect(page).toHaveURL(/\/plans\/[1-9][0-9]*\?locale=ja$/);
      await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("合成の旅程表");
    });
  }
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

    // Tab で移ったフォーカスの要素も帯に隠れない（scroll-padding-bottom）。
    // 隠れないは「フォーカスの要素の矩形が帯の矩形と重ならない」こと。帯より上（一覧のカード）か、
    // 帯より下（画面の下に貼り付いたナビのリンク。最後のハートの次の Tab の先）のどちらか。重なっていれば落とす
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
      const barTop = currentBar.y;
      const barBottom = currentBar.y + currentBar.height;
      const above = focused.bottom <= barTop + 1;
      const below = focused.top >= barBottom - 1;
      expect(
        above || below,
        `フォーカスの要素（top ${focused.top}、bottom ${focused.bottom}）が帯（top ${barTop}、bottom ${barBottom}）と重なる`,
      ).toBe(true);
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
    await navMypageLink(page, "ja").click();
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

      // ハート（ログイン中に開いた一覧で、Cookie を消してから押す）。一覧の URL には、動き出した後に種が書き込まれる（F13）
      const listUrl = `/izakayas?locale=${locale}&random=${E2E_LIST_SEED}`;
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      await waitForSeedWritten(page);
      await page.context().clearCookies();
      await heartOf(page, locale, shopName).click();
      await expect(noticeAlert(page, n.sessionExpired)).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname + url.search === listUrl);
      await expect(heartOf(page, locale, shopName)).toHaveAttribute("aria-pressed", "false");
      const loginLink = actionNotice(page).getByRole("link", { name: n.login, exact: true });
      // 戻り先は今の URL（種を含む。ログインの後も同じ並びに戻る。F13 の spec の Edge Cases）
      await expect(loginLink).toHaveAttribute("href", `/login?locale=${locale}&return_to=${encodeURIComponent(listUrl)}`);

      // リンクからログインの画面へ。ログインすると元の画面（一覧）に戻る
      await loginLink.click();
      await expect(page).toHaveURL((url) => url.pathname === "/login");
      await waitForHydration(page);
      // F9 から、/login で Google のログインを始めるのは画面の中のボタンだけ（ヘッダーにログインは無い。tasks.md T027）
      await loginPageButton(page, locale).click();
      await expect(navMypageLink(page, locale)).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname + url.search === listUrl);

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

    test(`${locale}: 旅程表の作成は、ログインの画面に移り、ヘッダーの下に理由が出る（帯ではない）。削除は画面を移らず、帯に理由とログインのリンク（F14）。ログインすると元の画面`, async ({ page }, testInfo) => {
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
      await loginPageButton(page, locale).click();
      await expect(page).toHaveURL(new RegExp(`/plans/new\\?locale=${locale}$`));
      await expect(planFields(page, locale).name).toHaveValue("");

      // 削除（旅程表一覧のカード）。F14（specs/014-in-page-actions の US4）から、画面を移らない操作（ハートと同じく帯にログインのリンク）
      await open(page, "/plans", { locale });
      await waitForHydration(page);
      await acceptDeleteConfirmations(page);
      await page.context().clearCookies();
      await openPlanCardMenu(main(page).getByRole("article", { name, exact: true }));
      await main(page).getByRole("article", { name, exact: true }).getByRole("button", { name: `${u.del} ${name}`, exact: true }).click();
      await expect(noticeAlert(page, n.sessionExpired)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/plans\\?locale=${locale}$`));
      await expect(main(page).getByRole("article", { name, exact: true })).toBeVisible();
      const plansLogin = actionNotice(page).getByRole("link", { name: n.login, exact: true });
      await expect(plansLogin).toHaveAttribute("href", `/login?locale=${locale}&return_to=${encodeURIComponent(`/plans?locale=${locale}`)}`);
      await plansLogin.click();
      await expect(page).toHaveURL((url) => url.pathname === "/login");
      await waitForHydration(page);
      await loginPageButton(page, locale).click();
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
    searchByName: "店名でさがす",
    search: "検索",
    home: "Welcome to DEEP OSAKA",
  },
  en: {
    serverTitle: "Something went wrong",
    networkTitle: "Could not open the page",
    notFoundTitle: "Page not found",
    back: "Back to top",
    searchByName: "Search by name",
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
      // 店名の欄はいつも開いている（F20）
      const details = page.getByTestId("name-search");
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
