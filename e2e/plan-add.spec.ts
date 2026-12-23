// 居酒屋の詳細から旅程表に店を足す（specs/015-detail-add-to-plan の US1〜US3・US5、FR-001〜FR-011、SC-001・SC-002・SC-004・SC-005。差分台帳 C-037）。
// F5（specs/005-plans の US2。居酒屋一覧のプルダウンとカードの「追加」〈C-024〉）を、F15 で居酒屋の詳細の「旅程表に追加」の枠に移した。
// 旅程表が1つならそれを選んでおく。0件は作成への案内。未ログインは何も出さない（S-01・S-03 の A、S-02 の B）。
// F23（specs/023-izakaya-reviews の contracts/screens.md の 2・3・7、research.md R-14、S-01 の B、tasks.md T047。差分台帳 C-043）: 枠は、詳細の丸いボタンの列の
// 「旅程表追加」から開くシート（<main> の外の dialog）に移った。確かめる中身は今のまま、押す所と探し方だけを直した（e2e/helpers/detail-add-sheet.ts）。
// JavaScript が無いと「旅程表追加」は押せない（C-037 の JavaScript 無しの追加をやめた）。口（/izakaya_plans）へ直に送る確かめは、口を変えないので今のまま
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。店名は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET から読む
// - 合成のユーザー1（LEGACY_GOOGLE_SUB）の旅程表は変えない（読むだけ）。旅程表を作る・店を足すテストは、uniqueGoogleSub の新しい人でログインして、その人の旅程表に足す
// - Google の地図・写真の部品の通信先への要求は、e2e/fixtures.ts が止めて、起きたらテストを失敗にする
// - Playwright の request で GET・HEAD 以外を送るときは、Origin（サイトのオリジン）を付ける（付けないと入口の CSRF の確かめで 403。F3）
import type { Browser, BrowserContext, Cookie, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { LISTED_IDS_SEEDED, searchWithoutRandom, waitForSeedWritten } from "./helpers/list-seed";
import { detailAddButton, detailAddSheet, openDetailAddSheet } from "./helpers/detail-add-sheet";
import { LEGACY_GOOGLE_SUB, loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

type Texts = {
  login: string;
  mypage: string;
  selectPlan: string;
  add: string;
  /** 旅程表追加のシートの題（F15 の枠の見出し。F23 でシートの題） */
  addToPlan: string;
  /** 旅程表が無いときの案内（F15） */
  noPlans: string;
  createPlan: string;
  /** 詳細の丸いボタンの「経路検索」（F23） */
  directions: string;
  addIzakaya: string;
  added: string;
  /** 追加の成功の帯の、足した旅程表へのリンク（F14） */
  viewPlan: string;
  /** 旅程表を選んでいないときの欄の下の理由（F7 の flash.messages.izakaya_plans_plan_required） */
  planRequired: string;
  untitled: string;
  name: string;
  submit: string;
};

const TEXTS: Record<Locale, Texts> = {
  ja: {
    login: "Googleログイン",
    mypage: "マイページ",
    selectPlan: "旅程表を選択",
    add: "追加",
    addToPlan: "旅程表に追加",
    noPlans: "旅程表を作ると、この店を旅程表に追加できます。",
    createPlan: "旅程表を作成",
    directions: "経路検索",
    addIzakaya: "居酒屋を追加",
    added: "旅程表に追加しました。",
    viewPlan: "旅程表を見る",
    planRequired: "追加する旅程表を選んでください。",
    untitled: "名前なし",
    name: "旅程タイトル",
    submit: "作成",
  },
  en: {
    login: "Google Login",
    mypage: "My Page",
    selectPlan: "Select Itinerary",
    add: "Add",
    addToPlan: "Add to a plan",
    noPlans: "Create a plan to add this izakaya to it.",
    createPlan: "Create Itinerary",
    directions: "Directions",
    addIzakaya: "Add Izakaya",
    added: "Added to the itinerary.",
    viewPlan: "View itinerary",
    planRequired: "Choose an itinerary to add to.",
    untitled: "Untitled",
    name: "Plan Title",
    submit: "Create",
  },
};

const LOCALES: Locale[] = ["ja", "en"];
const SESSION_COOKIE = "__Host-session";

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
/**
 * 載せている店（一覧の最初の10件のカードに出る、決まった種の並びの2つ目と3つ目。番号の順の頃の店 2・4 と同じ位置。F13）。
 * 非表示の店 8・place_id の無い店 7 は一覧に出ない
 */
const SHOP = LISTED_IDS_SEEDED[1]!;
const OTHER_SHOP = LISTED_IDS_SEEDED[2]!;

// ---- 画面の部品 --------------------------------------------------------------------------------

const main = (page: Page) => page.getByRole("main");
const cardOf = (page: Page, name: string) => main(page).getByRole("article", { name, exact: true });
/** 旅程表追加のシート（F15 の枠。F23 で「旅程表追加」から開くシートに移った。<main> の外の dialog で、題「旅程表に追加」で名前が付く） */
const boxOf = (page: Page, locale: Locale) => detailAddSheet(page, locale);
/** シートの中の旅程表を選ぶ欄（読み上げの名前は「旅程表を選択」） */
const selectOf = (page: Page, locale: Locale) => boxOf(page, locale).getByRole("combobox", { name: TEXTS[locale].selectPlan, exact: true });
/** シートの中の「追加」 */
const addOf = (page: Page, locale: Locale) => boxOf(page, locale).getByRole("button", { name: TEXTS[locale].add, exact: true });

/** シートを開いて（もう開いていればそのまま）、旅程表を選ぶ（成功の後はシートが閉じるので、選び直す前に開く） */
async function selectPlanInSheet(page: Page, locale: Locale, label: string): Promise<void> {
  await openDetailAddSheet(page, locale);
  await selectOf(page, locale).selectOption({ label });
}

/**
 * 旅程表を選ぶ欄の下に、選んでいない理由が出ていることを確かめる（F7。欄の aria-invalid、aria-describedby が理由の文を指す。
 * ヘッダーの下・帯の役割の付いた知らせは無い。specs/007-error-notices の contracts/screens.md の 3、research.md S-02 の A）
 */
async function expectPlanRequired(page: Page, locale: Locale): Promise<void> {
  const select = selectOf(page, locale);
  await expect(select).toHaveAttribute("aria-invalid", "true");
  const reasonId = ((await select.getAttribute("aria-describedby")) ?? "").split(" ")[0]!;
  await expect(page.locator(`[id="${reasonId}"]`)).toHaveText(TEXTS[locale].planRequired);
  await expect(page.getByRole("alert")).toHaveCount(0);
}

/** ナビの「ログイン」→ /login のボタンから、一意の googleSub でログインする。ログイン中のナビになるまで待つ（F9。specs/009-design-refresh の tasks.md T013a） */
async function loginAs(page: Page, locale: Locale, googleSub: string): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name: "合成の旅程表利用者" });
  await open(page, "/", { locale });
  await loginViaNav(page, locale);
}

/** 一覧を開き、画面が動き出して URL に種が書き込まれる（F13）のを待つ */
async function openIzakayas(page: Page, locale: Locale): Promise<void> {
  await open(page, "/izakayas", { locale });
  await waitForHydration(page);
  await waitForSeedWritten(page);
}

/** 店の詳細を開き、画面が動き出すのを待つ */
async function openDetail(page: Page, locale: Locale, shopId: number): Promise<void> {
  await open(page, `/izakayas/${shopId}`, { locale });
  await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(nameOf(shopId));
  await waitForHydration(page);
}

/** 旅程表を作って、番号を返す（新しい人でログインした後に使う） */
async function createPlan(page: Page, locale: Locale, name: string): Promise<number> {
  await open(page, "/plans/new", { locale });
  await waitForHydration(page);
  await page.getByLabel(TEXTS[locale].name, { exact: true }).fill(name);
  await page.getByRole("button", { name: TEXTS[locale].submit, exact: true }).click();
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

/** 詳細の店のカードの見出し（並べた順） */
async function itemNames(page: Page): Promise<string[]> {
  // 詳細の読み込みを待ってから読む（h1 は旅程表名）
  await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
  return (await main(page).getByRole("article").getByRole("heading", { level: 2 }).allTextContents()).map((text) => text.trim());
}

/**
 * シートの「追加」を押し、画面を移らずに足せたことを確かめる（F14 の送り方。F15 の US1。F23 でシートの中から。閉じていれば開く。選んだ旅程表はシートを閉じても残る〈U2〉）。
 * 送った POST の応答を待ってから、画面の下の帯に「旅程表に追加しました。」が出ることを確かめる（続けて押すときに、前の帯と取り違えないため）。成功でシートは閉じる
 */
async function addInPlace(page: Page, locale: Locale): Promise<void> {
  const url = page.url();
  await openDetailAddSheet(page, locale);
  const posted = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.startsWith("/izakaya_plans"));
  await addOf(page, locale).click();
  await posted;
  await expect(boxOf(page, locale)).toHaveCount(0);
  const bar = page.getByTestId("action-notice");
  await expect(bar).toContainText(TEXTS[locale].added);
  await expect(bar.getByRole("link", { name: TEXTS[locale].viewPlan, exact: true })).toBeVisible();
  expect(page.url()).toBe(url);
}

// ---- 追加する ----------------------------------------------------------------------------------

test.describe("居酒屋の詳細から足す（F15 の US1）", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 「${TEXTS[locale].directions}」の前の「旅程表追加」から「${TEXTS[locale].addToPlan}」のシート。選んで「${TEXTS[locale].add}」を押すと、画面を移らずに最後に入り、帯に知らせと「旅程表を見る」が出る。詳細を読み直さない。同じ店をもう一度足すと2件になる`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      const suffix = uniqueGoogleSub(testInfo).slice(-10);
      const planA = `合成の旅程表A ${suffix}`;
      const planB = `合成の旅程表B ${suffix}`;
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const idA = await createPlan(page, locale, planA);
      const idB = await createPlan(page, locale, planB);
      await openDetail(page, locale, SHOP);

      // 「旅程表追加」は「経路検索」より前（F23 の丸いボタンの列。経路検索の名前の後ろには見えない文字「（新しいタブで開きます）」が続く）
      const beforeDirections = await detailAddButton(page, locale).evaluate((element, label) => {
        const link = [...document.querySelectorAll("main a")].find((a) => a.textContent?.trim().startsWith(label));
        return link !== undefined && (element.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      }, t.directions);
      expect(beforeDirections).toBe(true);
      const box = await openDetailAddSheet(page, locale);
      await expect(box).toBeVisible();
      // 欄とボタンは1つずつ。最初は「旅程表を選択」（2つ以上なので空。S-03 の A）。続けて新しい順
      await expect(box.getByRole("combobox")).toHaveCount(1);
      await expect(main(page).getByRole("combobox")).toHaveCount(0);
      const select = selectOf(page, locale);
      expect((await select.locator("option").allTextContents()).map((text) => text.trim())).toEqual([t.selectPlan, planB, planA]);
      await expect(select).toHaveValue("");
      // フォームは POST で /izakaya_plans へ（言語を保つ）。店の番号は隠し欄
      const form = box.locator("form");
      await expect(form).toHaveAttribute("method", "post");
      await expect(form).toHaveAttribute("action", `/izakaya_plans?locale=${locale}`);
      await expect(form.locator('input[type="hidden"][name="izakaya_plan[izakaya_id]"]')).toHaveValue(String(SHOP));
      await expect(addOf(page, locale)).toHaveAttribute("type", "submit");

      // 詳細の loader の要求（.data）を数える（足した後は呼び直さない。FR-003）
      let detailData = 0;
      page.on("request", (request) => {
        if (new URL(request.url()).pathname === `/izakayas/${SHOP}.data`) detailData += 1;
      });
      const historyLength = await page.evaluate(() => history.length);
      await selectPlanInSheet(page, locale, planA);
      await addInPlace(page, locale);
      await addInPlace(page, locale);
      await selectPlanInSheet(page, locale, planB);
      await addInPlace(page, locale);
      expect(await page.evaluate(() => history.length)).toBe(historyLength);
      expect(detailData).toBe(0);

      // 帯の「旅程表を見る」で、足した旅程表の詳細へ移る（言語を保つ）
      await page.getByTestId("action-notice").getByRole("link", { name: t.viewPlan, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/plans/${idB}\\?locale=${locale}$`));
      // サイト内の移動は、URL が変わってから画面が描き変わるまでに少し間があるので、待って読む
      await expect.poll(() => itemNames(page)).toEqual([nameOf(SHOP)]);
      await page.goto(`/plans/${idA}?locale=${locale}`);
      expect(await itemNames(page)).toEqual([nameOf(SHOP), nameOf(SHOP)]);
    });

    test(`${locale}: 選ばずに「${TEXTS[locale].add}」を押すと、送らずに、旅程表を選ぶ欄の下に理由が出て欄へフォーカスが移る。選ぶと理由が消える。旅程表に店は入らない`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const planId = await createPlan(page, locale, "合成の選ばない旅程表A");
      await createPlan(page, locale, "合成の選ばない旅程表B");
      await openDetail(page, locale, SHOP);
      let posted = 0;
      page.on("request", (request) => {
        if (request.method() === "POST" && new URL(request.url()).pathname.startsWith("/izakaya_plans")) posted += 1;
      });

      await openDetailAddSheet(page, locale);
      await addOf(page, locale).click();
      await expect(page).toHaveURL((url) => url.pathname === `/izakayas/${SHOP}`);
      await expectPlanRequired(page, locale);
      await expect(selectOf(page, locale)).toBeFocused();
      expect(posted).toBe(0);

      await selectOf(page, locale).selectOption({ label: "合成の選ばない旅程表A" });
      await expect(boxOf(page, locale).getByText(t.planRequired)).toHaveCount(0);
      const selectByName = boxOf(page, locale).locator('select[name="izakaya_plan[plan_id]"]');
      await expect(selectByName).not.toHaveAttribute("aria-invalid", "true");
      await expect(selectByName).toHaveAccessibleName(t.selectPlan);

      await page.goto(`/plans/${planId}?locale=${locale}`);
      expect(await itemNames(page)).toEqual([]);
    });
  }

  test("旅程表が1つだけなら、それを選んだ状態で出し、「追加」を押すだけで足せる（S-03 の A）。スマホの幅で欄とボタンは高さ 44px 以上（SC-005）", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "ja", "合成のひとつの旅程表");
    await openDetail(page, "ja", OTHER_SHOP);
    // 足しても画面は移らず、スクロールの位置も変わらない（SC-002）。シートを開く前の位置で比べる
    await detailAddButton(page, "ja").scrollIntoViewIfNeeded();
    const scrollY = await page.evaluate(() => window.scrollY);
    await openDetailAddSheet(page, "ja");
    const select = selectOf(page, "ja");
    await expect(select).toHaveValue(String(planId));
    for (const control of [select, addOf(page, "ja")]) {
      const box = await control.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    await addInPlace(page, "ja");
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrollY)).toBeLessThanOrEqual(50);
    await page.goto(`/plans/${planId}?locale=ja`);
    expect(await itemNames(page)).toEqual([nameOf(OTHER_SHOP)]);
  });

  test("合成のユーザー1（旅程表が複数ある）は、自分の旅程表だけが新しい順に選べる。他人の旅程表は出ない（読むだけ）", async ({ page }) => {
    await loginAs(page, "ja", LEGACY_GOOGLE_SUB);
    await openDetail(page, "ja", SHOP);
    await openDetailAddSheet(page, "ja");
    const options = (await selectOf(page, "ja").locator("option").allTextContents()).map((text) => text.trim());
    const plans = SYNTHETIC_SEED_DATASET.plans.filter((p) => p.userId === 1).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    expect(options).toEqual([TEXTS.ja.selectPlan, ...plans.map((p) => p.name ?? TEXTS.ja.untitled)]);
    for (const plan of SYNTHETIC_SEED_DATASET.plans.filter((p) => p.userId !== 1)) expect(options).not.toContain(plan.name);
  });

  test("欄の読み上げの名前は「旅程表を選択」（見た目は隠した label）。シートは題「旅程表に追加」で名前が付く", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await createPlan(page, "ja", "合成の旅程表");
    await openDetail(page, "ja", SHOP);
    await openDetailAddSheet(page, "ja");
    const select = selectOf(page, "ja");
    await expect(select).toHaveAccessibleName(TEXTS.ja.selectPlan);
    const selectId = await select.getAttribute("id");
    const label = boxOf(page, "ja").locator(`label[for="${selectId}"]`);
    await expect(label).toHaveText(TEXTS.ja.selectPlan);
    await expect(label).toHaveClass(/sr-only/);
    await expect(boxOf(page, "ja").getByRole("heading", { name: TEXTS.ja.addToPlan, exact: true })).toBeVisible();
  });

  test("旅程表の詳細の「居酒屋を追加」から居酒屋一覧に移る（言語を保つ）。他人の公開の旅程表には無い", async ({ page, browser, baseURL }, testInfo) => {
    await loginAs(page, "en", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "en", "合成の旅程表");
    const link = main(page).getByRole("link", { name: TEXTS.en.addIzakaya, exact: true });
    // 一覧の外からのリンクには種を付けない（F13 の FR-003）。移った後に種が書き込まれるので、URL は種を除いて比べる
    await expect(link).toHaveAttribute("href", "/izakayas?locale=en");
    await link.click();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && searchWithoutRandom(url.search) === "?locale=en");
    await page.goto(`/plans/${planId}?locale=ja`);
    await expect(main(page).getByRole("link", { name: TEXTS.ja.addIzakaya, exact: true })).toHaveAttribute("href", "/izakayas?locale=ja");

    // 他人（合成のユーザー2）の公開の旅程表には出ない（未ログインでも出ない）
    const publicPlan = SYNTHETIC_SEED_DATASET.plans.find((p) => p.userId === 2 && p.isPublic)!;
    await page.goto(`/plans/${publicPlan.id}?locale=ja`);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(publicPlan.name!);
    await expect(main(page).getByRole("link", { name: TEXTS.ja.addIzakaya, exact: true })).toHaveCount(0);
    const context = await newContextWith(browser, baseURL!, [], true);
    try {
      const anonymous = await context.newPage();
      await anonymous.goto(`/plans/${publicPlan.id}?locale=ja`);
      await expect(anonymous.getByRole("heading", { level: 1 })).toHaveText(publicPlan.name!);
      await expect(anonymous.getByRole("link", { name: TEXTS.ja.addIzakaya, exact: true })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("JavaScript が無いと「旅程表追加」は押せない（disabled で、F15 の枠〈欄と「追加」〉も無い。S-01 の B。C-037 の JavaScript 無しの追加をやめた。C-043）", async ({ page, browser, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "ja", "合成の JavaScript なしの旅程表");
    await createPlan(page, "ja", "合成の JavaScript なしの旅程表2");
    const cookies = await page.context().cookies();
    expect(cookies.some((cookie) => cookie.name === SESSION_COOKIE)).toBe(true);

    const context = await newContextWith(browser, baseURL!, cookies, false);
    try {
      const plain = await context.newPage();
      await plain.goto(`/izakayas/${SHOP}?locale=ja`);
      await expect(main(plain).getByRole("heading", { level: 1 })).toHaveText(nameOf(SHOP));
      // ログイン中なので「旅程表追加」はあるが、押せない
      await expect(detailAddButton(plain, "ja")).toBeVisible();
      await expect(detailAddButton(plain, "ja")).toBeDisabled();
      // F15 の枠（欄と「追加」と POST のフォーム）は無い
      await expect(plain.getByRole("combobox")).toHaveCount(0);
      await expect(plain.locator("form[action^='/izakaya_plans']")).toHaveCount(0);
      await expect(main(plain).getByRole("region", { name: TEXTS.ja.addToPlan })).toHaveCount(0);
      await expect(plain.getByRole("button", { name: TEXTS.ja.add, exact: true })).toHaveCount(0);
      // 押しても何も起きない（シートは開かず、画面も移らない）
      await detailAddButton(plain, "ja").click({ force: true });
      await expect(plain.getByRole("dialog")).toHaveCount(0);
      await expect(plain).toHaveURL(new RegExp(`/izakayas/${SHOP}\\?locale=ja$`));
    } finally {
      await context.close();
    }
    // 旅程表に店は入っていない
    await page.goto(`/plans/${planId}?locale=ja`);
    expect(await itemNames(page)).toEqual([]);
  });
});

// ---- 出ないところ・案内 ------------------------------------------------------------------------

test.describe("一覧には無い。旅程表が無い人とログインしていない人（F15 の US2・US3）", () => {
  test("旅程表のある人の居酒屋一覧には、旅程表を選ぶ欄も「追加」も無い（ハートはある。SC-001）", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await createPlan(page, "ja", "合成の旅程表");
    await openIzakayas(page, "ja");
    await expect(main(page).getByRole("article").first()).toBeVisible();
    await expect(main(page).getByRole("combobox")).toHaveCount(0);
    await expect(main(page).locator("form[action^='/izakaya_plans']")).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: /^追加/ })).toHaveCount(0);
    await expect(main(page).locator("form[action^='/favorites']").first()).toBeVisible();
  });

  test("旅程表の無い人の詳細には、欄の代わりに案内と「旅程表を作成」（作成の画面へ）", async ({ page }, testInfo) => {
    await loginAs(page, "en", uniqueGoogleSub(testInfo));
    await openDetail(page, "en", SHOP);
    const box = await openDetailAddSheet(page, "en");
    await expect(box).toContainText(TEXTS.en.noPlans);
    await expect(box.getByRole("combobox")).toHaveCount(0);
    const create = box.getByRole("link", { name: TEXTS.en.createPlan, exact: true });
    await expect(create).toHaveAttribute("href", "/plans/new?locale=en");
    await create.click();
    await expect(page).toHaveURL(/\/plans\/new\?locale=en$/);
  });

  test("ログインしていない人の詳細には、枠も案内も無い（S-02 の B）。F23 の「旅程表追加」も無い", async ({ page }) => {
    await openDetail(page, "ja", SHOP);
    await expect(detailAddButton(page, "ja")).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(main(page).getByRole("region", { name: TEXTS.ja.addToPlan })).toHaveCount(0);
    await expect(main(page).getByText(TEXTS.ja.addToPlan)).toHaveCount(0);
    await expect(main(page).getByRole("combobox")).toHaveCount(0);
    await expect(main(page).locator("form[action^='/izakaya_plans']")).toHaveCount(0);
  });

  test("マイページのお気に入りのカードには、旅程表のある人でも欄が無い", async ({ page, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await createPlan(page, "ja", "合成の旅程表");
    const favorite = await page.request.post(`/favorites?izakaya_id=${SHOP}&locale=ja`, { headers: { Origin: baseURL! }, maxRedirects: 0 });
    expect(favorite.status()).toBe(303);
    await page.goto("/profile?locale=ja");
    await waitForHydration(page);
    await expect(cardOf(page, nameOf(SHOP))).toBeVisible();
    await expect(main(page).getByRole("combobox")).toHaveCount(0);
    await expect(main(page).locator("form[action^='/izakaya_plans']")).toHaveCount(0);
  });
});

// ---- 要求（安全） ------------------------------------------------------------------------------

test.describe("追加の要求", () => {
  test("他人の旅程表には足せない（同じ失敗の応答で、行が増えない）。本文の user_id は無視する", async ({ page, browser, baseURL }, testInfo) => {
    const origin = { Origin: baseURL! };
    // 持ち主 A が旅程表を作る
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "ja", "合成の持ち主 A の旅程表");

    // 別の新しい人 B（旅程表を作っておく。プルダウンの対象は B のもの）が、A の旅程表に足そうとする
    const context = await newContextWith(browser, baseURL!, [], true);
    try {
      const other = await context.newPage();
      await loginAs(other, "ja", `${uniqueGoogleSub(testInfo)}-b`.slice(0, 64));
      await createPlan(other, "ja", "合成の持ち主 B の旅程表");
      const response = await other.request.post("/izakaya_plans?locale=ja", {
        form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": String(SHOP), user_id: "1", "izakaya_plan[user_id]": "1" },
        headers: origin,
        maxRedirects: 0,
      });
      expect(response.status()).toBe(303);
      // JavaScript が無いときの戻り先は、足そうとした店の詳細（F15 の FR-010）
      expect(response.headers()["location"]).toBe(`/izakayas/${SHOP}?locale=ja`);
    } finally {
      await context.close();
    }

    // A の旅程表に店は入っていない
    await page.goto(`/plans/${planId}?locale=ja`);
    expect(await itemNames(page)).toEqual([]);
  });

  test("選んでいない・番号の形が合わない・無い旅程表・無い店・載せていない店は、どれも同じ失敗の応答（303 で店の番号の形が合えばその店の詳細、合わなければ一覧。F15）。行が増えない", async ({ page, baseURL }, testInfo) => {
    const origin = { Origin: baseURL! };
    await loginAs(page, "en", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "en", "合成の旅程表");
    const cases: Record<string, string>[] = [
      { "izakaya_plan[plan_id]": "", "izakaya_plan[izakaya_id]": String(SHOP) },
      { "izakaya_plan[plan_id]": "abc", "izakaya_plan[izakaya_id]": String(SHOP) },
      { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": "x" },
      { "izakaya_plan[plan_id]": "999999999", "izakaya_plan[izakaya_id]": String(SHOP) },
      { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": "999999999" },
      // 非表示の店 8・place_id の無い店 7
      { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": "8" },
      { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": "7" },
      {},
    ];
    for (const form of cases) {
      const response = await page.request.post("/izakaya_plans?locale=en", { form, headers: origin, maxRedirects: 0 });
      expect(response.status(), JSON.stringify(form)).toBe(303);
      const shop = form["izakaya_plan[izakaya_id]"];
      const back = shop !== undefined && /^[1-9][0-9]{0,8}$/.test(shop) ? `/izakayas/${shop}?locale=en` : "/izakayas?locale=en";
      expect(response.headers()["location"], JSON.stringify(form)).toBe(back);
    }
    await page.goto(`/plans/${planId}?locale=en`);
    expect(await itemNames(page)).toEqual([]);
  });

  test("未ログインの POST は 302 で /login へ（戻り先は足そうとした店の詳細。F15）。POST 以外は 404（画面のデータの URL も）", async ({ request, baseURL }) => {
    const origin = { Origin: baseURL! };
    const post = await request.post("/izakaya_plans?locale=en", {
      form: { "izakaya_plan[plan_id]": "1", "izakaya_plan[izakaya_id]": String(SHOP) },
      headers: origin,
      maxRedirects: 0,
    });
    expect(post.status()).toBe(302);
    expect(post.headers()["location"]).toBe(`/login?locale=en&return_to=${encodeURIComponent(`/izakayas/${SHOP}?locale=en`)}`);
    for (const method of ["put", "patch", "delete"] as const) {
      const response = await request[method]("/izakaya_plans?locale=ja", { headers: origin, maxRedirects: 0 });
      expect(response.status(), method).toBe(404);
    }
    expect((await request.get("/izakaya_plans?locale=ja")).status()).toBe(404);
    expect((await request.get("/izakaya_plans.data?locale=ja")).status()).toBe(404);
  });
});
