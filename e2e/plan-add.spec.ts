// 居酒屋一覧から旅程表に店を足す（specs/005-plans の spec.md の US2、quickstart.md の 3、contracts/http.md の R17・「店の追加」、
// contracts/screens.md の「居酒屋一覧」「詳細」、research.md S-05・R-01・R-14、tasks.md T026・T071）。
// 旅程表のプルダウンは一覧の上に1つ（共有のフォーム）、各カードには「追加」だけ（form 属性で共有のフォームに結ぶ。差分台帳 C-024）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。店名は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET から読む
// - 合成のユーザー1（LEGACY_GOOGLE_SUB）の旅程表は変えない（読むだけ）。旅程表を作る・店を足すテストは、uniqueGoogleSub の新しい人でログインして、その人の旅程表に足す
// - Google の地図・写真の部品の通信先への要求は、e2e/fixtures.ts が止めて、起きたらテストを失敗にする
// - Playwright の request で GET・HEAD 以外を送るときは、Origin（サイトのオリジン）を付ける（付けないと入口の CSRF の確かめで 403。F3）
import type { Browser, BrowserContext, Cookie, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { E2E_LIST_SEED, LISTED_IDS_SEEDED, searchWithoutRandom, waitForSeedWritten } from "./helpers/list-seed";
import { LEGACY_GOOGLE_SUB, loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

type Texts = {
  login: string;
  mypage: string;
  selectPlan: string;
  add: string;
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
/** 一覧の上の共有のプルダウン（1つだけ。読み上げの名前は「旅程表を選択」） */
const selectOf = (page: Page, locale: Locale) => main(page).getByRole("combobox", { name: TEXTS[locale].selectPlan, exact: true });
/** カードの「追加」（読み上げの名前は「追加 + 店名」） */
const addOf = (page: Page, locale: Locale, shopName: string) => cardOf(page, shopName).getByRole("button", { name: `${TEXTS[locale].add} ${shopName}`, exact: true });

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

function placeOf(page: Page): string {
  const url = new URL(page.url());
  return url.pathname + url.search;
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
 * 一覧で「追加」を押し、画面を移らずに足せたことを確かめる（F14。specs/014-in-page-actions の US1）。
 * 送った POST の応答を待ってから、画面の下の帯に「旅程表に追加しました。」が出ることを確かめる（続けて押すときに、前の帯と取り違えないため）
 */
async function addInPlace(page: Page, locale: Locale, shopName: string): Promise<void> {
  const url = page.url();
  const posted = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.startsWith("/izakaya_plans"));
  await addOf(page, locale, shopName).click();
  await posted;
  const bar = page.getByTestId("action-notice");
  await expect(bar).toContainText(TEXTS[locale].added);
  await expect(bar.getByRole("link", { name: TEXTS[locale].viewPlan, exact: true })).toBeVisible();
  expect(page.url()).toBe(url);
}

// ---- 追加する ----------------------------------------------------------------------------------

test.describe("居酒屋一覧のプルダウンから足す", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 一覧の上にプルダウンが1つ（最初は「${TEXTS[locale].selectPlan}」、続けて新しい順）、各カードに「${TEXTS[locale].add}」。選んで押すと、画面を移らずに最後に入り、帯に知らせと「旅程表を見る」が出る。同じ店をもう一度足すと2件になる`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      const suffix = uniqueGoogleSub(testInfo).slice(-10);
      const planA = `合成の旅程表A ${suffix}`;
      const planB = `合成の旅程表B ${suffix}`;
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const idA = await createPlan(page, locale, planA);
      await createPlan(page, locale, planB);
      await openIzakayas(page, locale);

      // プルダウンは1つだけ。各カードに「追加」がある（カードの数だけ）
      const cardCount = await main(page).getByRole("article").count();
      expect(cardCount).toBeGreaterThan(1);
      await expect(main(page).getByRole("combobox")).toHaveCount(1);
      await expect(main(page).getByRole("button", { name: new RegExp(`^${t.add} `) })).toHaveCount(cardCount);

      const select = selectOf(page, locale);
      await expect(select).toBeVisible();
      // カードの並びより前にある（文書の順で、最初のカードより前）
      const beforeFirstCard = await select.evaluate((element) => {
        const first = document.querySelector("main article");
        return first !== null && (element.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      });
      expect(beforeFirstCard).toBe(true);
      // 最初は「旅程表を選択」（値が空で選ばれている）。続けて新しい順
      expect((await select.locator("option").allTextContents()).map((text) => text.trim())).toEqual([t.selectPlan, planB, planA]);
      await expect(select.locator("option").first()).toHaveAttribute("value", "");
      await expect(select).toHaveValue("");
      await expect(addOf(page, locale, nameOf(SHOP))).toHaveAttribute("type", "submit");
      // 共有のフォームは POST で /izakaya_plans へ（言語を保つ）。中にほかの入力の欄は無い。「追加」は form 属性でこのフォームに結ばれ、店の番号を value で送る
      const form = main(page).locator("form[action^='/izakaya_plans']");
      await expect(form).toHaveCount(1);
      await expect(form).toHaveAttribute("method", "post");
      await expect(form).toHaveAttribute("action", `/izakaya_plans?locale=${locale}`);
      await expect(form.locator("input, button")).toHaveCount(0);
      const formId = await form.getAttribute("id");
      expect(formId).toBeTruthy();
      await expect(addOf(page, locale, nameOf(SHOP))).toHaveAttribute("form", formId!);
      await expect(addOf(page, locale, nameOf(SHOP))).toHaveAttribute("name", "izakaya_plan[izakaya_id]");
      await expect(addOf(page, locale, nameOf(SHOP))).toHaveAttribute("value", String(SHOP));

      // 選んで追加 → 画面は移らず（F14）、帯に知らせと「旅程表を見る」。同じ店をもう一度足すと、もう1件として最後に入る（D-014）。別の店も最後に入る
      await select.selectOption({ label: planA });
      await addInPlace(page, locale, nameOf(SHOP));
      await addInPlace(page, locale, nameOf(SHOP));
      await addInPlace(page, locale, nameOf(OTHER_SHOP));
      // 帯の「旅程表を見る」で、足した旅程表の詳細へ移る（言語を保つ）
      await page.getByTestId("action-notice").getByRole("link", { name: t.viewPlan, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/plans/${idA}\\?locale=${locale}$`));
      expect(await itemNames(page)).toEqual([nameOf(SHOP), nameOf(SHOP), nameOf(OTHER_SHOP)]);
    });

    test(`${locale}: 選ばずに「${TEXTS[locale].add}」を押すと、送らずに、旅程表を選ぶ欄の下に理由が出て欄へフォーカスが移る（ヘッダーの下・帯の知らせは無い）。選ぶと理由が消える。旅程表に店は入らない（言語を保つ）`, async ({ page }, testInfo) => {
      const t = TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const planId = await createPlan(page, locale, "合成の選ばない旅程表");
      await openIzakayas(page, locale);
      let posted = 0;
      page.on("request", (request) => {
        if (request.method() === "POST" && new URL(request.url()).pathname.startsWith("/izakaya_plans")) posted += 1;
      });

      await addOf(page, locale, nameOf(SHOP)).click();
      // 送らないので、一覧の URL（種の書き込みの後。F13）のまま
      await expect(page).toHaveURL((url) => url.pathname + url.search === `/izakayas?locale=${locale}&random=${E2E_LIST_SEED}`);
      await expectPlanRequired(page, locale);
      await expect(selectOf(page, locale)).toBeFocused();
      expect(posted).toBe(0);
      // 一覧のプルダウンは、最初の「旅程表を選択」のまま
      await expect(selectOf(page, locale)).toHaveValue("");

      // 旅程表を選ぶと、理由が消える
      await selectOf(page, locale).selectOption({ label: "合成の選ばない旅程表" });
      await expect(main(page).getByText(t.planRequired)).toHaveCount(0);
      // 選んだ後は、読み上げの名前で探さず、欄の name で探す（選んだ後も名前が「旅程表を選択」のままかは、別に確かめる）
      const selectByName = main(page).locator('select[name="izakaya_plan[plan_id]"]');
      await expect(selectByName).not.toHaveAttribute("aria-invalid", "true");
      await expect(selectByName).toHaveAccessibleName(TEXTS[locale].selectPlan);

      await page.goto(`/plans/${planId}?locale=${locale}`);
      expect(await itemNames(page)).toEqual([]);
    });
  }

  test("一覧の後ろのほうのカードの「追加」でも足せる（プルダウンは一覧の上のまま）", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "ja", "合成の旅程表");
    await openIzakayas(page, "ja");

    const headings = main(page).getByRole("article").getByRole("heading", { level: 2 });
    const lastName = ((await headings.last().textContent()) ?? "").trim();
    expect(lastName).not.toBe("");
    const last = cardOf(page, lastName);
    await last.scrollIntoViewIfNeeded();
    await selectOf(page, "ja").selectOption({ label: "合成の旅程表" });
    await addInPlace(page, "ja", lastName);
    await page.goto(`/plans/${planId}?locale=ja`);
    expect(await itemNames(page)).toEqual([lastName]);
  });

  test("合成のユーザー1（旅程表が複数ある）は、自分の旅程表だけが新しい順に選べる。他人の旅程表は出ない（読むだけ）", async ({ page }) => {
    await loginAs(page, "ja", LEGACY_GOOGLE_SUB);
    await openIzakayas(page, "ja");
    const options = (await selectOf(page, "ja").locator("option").allTextContents()).map((text) => text.trim());
    const plans = SYNTHETIC_SEED_DATASET.plans.filter((p) => p.userId === 1).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    // 他のテストが作る旅程表はユーザー1のものではない。名前の無い旅程表は「名前なし」
    expect(options).toEqual([TEXTS.ja.selectPlan, ...plans.map((p) => p.name ?? TEXTS.ja.untitled)]);
    const otherPlans = SYNTHETIC_SEED_DATASET.plans.filter((p) => p.userId !== 1);
    for (const plan of otherPlans) expect(options).not.toContain(plan.name);
  });

  test("プルダウンの読み上げの名前は「旅程表を選択」（見た目は隠した label）、「追加」は「追加 + 店名」で、自分の文字と見出しを指す", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await createPlan(page, "ja", "合成の旅程表");
    await openIzakayas(page, "ja");
    const select = selectOf(page, "ja");
    await expect(select).toHaveAccessibleName(TEXTS.ja.selectPlan);
    const selectId = await select.getAttribute("id");
    const label = main(page).locator(`label[for="${selectId}"]`);
    await expect(label).toHaveText(TEXTS.ja.selectPlan);
    await expect(label).toHaveClass(/sr-only/);

    const card = cardOf(page, nameOf(SHOP));
    const headingId = await card.getByRole("heading", { level: 2 }).getAttribute("id");
    const add = card.getByRole("button", { name: /^追加 / });
    const addLabelledBy = (await add.getAttribute("aria-labelledby"))!.split(/\s+/);
    expect(addLabelledBy).toHaveLength(2);
    expect(addLabelledBy).toContain(headingId);
    await expect(add).toHaveAccessibleName(`${TEXTS.ja.add} ${nameOf(SHOP)}`);
  });

  test("旅程表の詳細の「居酒屋を追加」から居酒屋一覧に移る（言語を保つ）。他人の公開の旅程表には無い", async ({ page, browser, baseURL }, testInfo) => {
    await loginAs(page, "en", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "en", "合成の旅程表");
    const link = main(page).getByRole("link", { name: TEXTS.en.addIzakaya, exact: true });
    // 一覧の外からのリンクには種を付けない（F13 の FR-003）。移った後に種が書き込まれるので、URL は種を除いて比べる
    await expect(link).toHaveAttribute("href", "/izakayas?locale=en");
    await link.click();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && searchWithoutRandom(url.search) === "?locale=en");
    await expect(selectOf(page, "en")).toBeVisible();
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

  test("JavaScript を切った文脈でも、足せる（ふつうのフォームの送信）。選ばなければ、一覧に戻って旅程表を選ぶ欄の下に理由と autofocus（ヘッダーの下には出ない）", async ({ page, browser, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "ja", "合成の JavaScript なしの旅程表");
    const cookies = await page.context().cookies();
    expect(cookies.some((cookie) => cookie.name === SESSION_COOKIE)).toBe(true);

    const context = await newContextWith(browser, baseURL!, cookies, false);
    try {
      const plain = await context.newPage();
      await plain.goto("/izakayas?locale=ja");
      await selectOf(plain, "ja").selectOption({ label: "合成の JavaScript なしの旅程表" });
      await addOf(plain, "ja", nameOf(SHOP)).click();
      await expect(plain).toHaveURL(new RegExp(`/plans/${planId}\\?locale=ja$`));
      await expect(plain.getByRole("status").filter({ hasText: TEXTS.ja.added })).toBeVisible();
      expect(await itemNames(plain)).toEqual([nameOf(SHOP)]);

      await plain.goto("/izakayas?locale=ja");
      await addOf(plain, "ja", nameOf(OTHER_SHOP)).click();
      await expect(plain).toHaveURL(/\/izakayas\?locale=ja$/);
      await expectPlanRequired(plain, "ja");
      await expect(selectOf(plain, "ja")).toHaveAttribute("autofocus", "");
    } finally {
      await context.close();
    }
  });
});

// ---- プルダウンが出ないところ ------------------------------------------------------------------

test.describe("プルダウンが出ないところ", () => {
  test("未ログインの居酒屋一覧には、プルダウンも「追加」も無い", async ({ page }) => {
    await openIzakayas(page, "ja");
    await expect(main(page).getByRole("article").first()).toBeVisible();
    await expect(main(page).getByRole("combobox")).toHaveCount(0);
    await expect(main(page).locator("form[action^='/izakaya_plans']")).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: /^追加 / })).toHaveCount(0);
  });

  test("旅程表の無い人の居酒屋一覧には、プルダウンも「追加」も無い（ハートはある）", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await openIzakayas(page, "ja");
    await expect(main(page).getByRole("article").first()).toBeVisible();
    await expect(main(page).getByRole("combobox")).toHaveCount(0);
    await expect(main(page).locator("form[action^='/izakaya_plans']")).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: /^追加 / })).toHaveCount(0);
    await expect(main(page).locator("form[action^='/favorites']").first()).toBeVisible();
  });

  test("カードが0件の検索では、旅程表のある人でも、プルダウンも「追加」も無い", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await createPlan(page, "ja", "合成の旅程表");
    await open(page, `/izakayas?${new URLSearchParams({ "q[name_cont]": "存在しない店名zzz" }).toString()}`, { locale: "ja" });
    await waitForHydration(page);
    await expect(main(page).getByRole("article")).toHaveCount(0);
    await expect(main(page).getByRole("combobox")).toHaveCount(0);
    await expect(main(page).locator("form[action^='/izakaya_plans']")).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: /^追加 / })).toHaveCount(0);
  });

  test("居酒屋の詳細・マイページのお気に入りのカードには、旅程表のある人でも、プルダウンが無い", async ({ page, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await createPlan(page, "ja", "合成の旅程表");

    await page.goto(`/izakayas/${SHOP}?locale=ja`);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(nameOf(SHOP));
    await expect(main(page).getByRole("combobox")).toHaveCount(0);
    await expect(main(page).locator("form[action^='/izakaya_plans']")).toHaveCount(0);

    // お気に入りに入れて、マイページのカードを見る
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
      expect(response.headers()["location"]).toBe("/izakayas?locale=ja");
    } finally {
      await context.close();
    }

    // A の旅程表に店は入っていない
    await page.goto(`/plans/${planId}?locale=ja`);
    expect(await itemNames(page)).toEqual([]);
  });

  test("選んでいない・番号の形が合わない・無い旅程表・無い店・載せていない店は、どれも同じ失敗の応答（303 /izakayas?locale=<言語>）。行が増えない", async ({ page, baseURL }, testInfo) => {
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
      expect(response.headers()["location"], JSON.stringify(form)).toBe("/izakayas?locale=en");
    }
    await page.goto(`/plans/${planId}?locale=en`);
    expect(await itemNames(page)).toEqual([]);
  });

  test("未ログインの POST は 302 で /login へ（戻り先は居酒屋一覧）。POST 以外は 404（画面のデータの URL も）", async ({ request, baseURL }) => {
    const origin = { Origin: baseURL! };
    const post = await request.post("/izakaya_plans?locale=en", {
      form: { "izakaya_plan[plan_id]": "1", "izakaya_plan[izakaya_id]": String(SHOP) },
      headers: origin,
      maxRedirects: 0,
    });
    expect(post.status()).toBe(302);
    expect(post.headers()["location"]).toBe(`/login?locale=en&return_to=${encodeURIComponent("/izakayas?locale=en")}`);
    for (const method of ["put", "patch", "delete"] as const) {
      const response = await request[method]("/izakaya_plans?locale=ja", { headers: origin, maxRedirects: 0 });
      expect(response.status(), method).toBe(404);
    }
    expect((await request.get("/izakaya_plans?locale=ja")).status()).toBe(404);
    expect((await request.get("/izakaya_plans.data?locale=ja")).status()).toBe(404);
  });
});
