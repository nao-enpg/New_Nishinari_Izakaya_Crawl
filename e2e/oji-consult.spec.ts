// 西成おぢに相談（specs/010-oji-consult の spec.md の US1 の受け入れの場面 1〜6、FR-001〜FR-005・FR-027、SC-001・SC-002、
// contracts/screens.md の 1・2、tasks.md T021）。US2（おすすめから詳細と旅程表へ。FR-009〜FR-011、contracts/http.md の 4、tasks.md T027）と、
// US3（一時的なやりとり。FR-012・FR-013、data-model.md の 5、tasks.md T030）と、US4（守り。FR-014・FR-015・FR-019、
// contracts/http.md の 1、contracts/screens.md の 2、data-model.md の 6、tasks.md T032）も、ここに足す。
// - 合成データ（pnpm db:reset の後）と、E2E のビルドの差し替えの Gemini（app/lib/oji/gemini-client.e2e.server.ts。外に通信しない）だけを使う
// - 相談するテストは、どれもテストごとに新しい人（uniqueGoogleSub）でログインする（e2e/helpers/oji.ts）
// - Gemini を呼ぶのはサーバーなので、ブラウザの要求の差し替えでは止められない。本物を呼ばないことはビルドの検査（scripts/check-build-artifacts.ts の
//   --expect-present）で守り、ここでは、ブラウザから generativelanguage.googleapis.com への要求が無いことだけを確かめる
// - 店名は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET から読む。差し替えは、載せている店のうち番号の小さい2店（1・2）をすすめる
import type { Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { ACTION_NOTICE_TEXTS } from "./helpers/action-notice";
import { createPlan } from "./helpers/error-notices";
import { loginPageButton, mainNav, navMypageLink, NAV_TEXTS, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";
import {
  chooseOjiAnswer,
  closeOjiSheet,
  consultUntilRecommended,
  countOjiRequests,
  loginAsNewPerson,
  OJI_STUB,
  OJI_TEXTS,
  ojiButton,
  ojiRetryAtText,
  ojiSheet,
  openOjiSheet,
  readOjiRecommendations,
  recordOjiStartRequests,
  type OjiCloseWay,
} from "./helpers/oji";

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;

/** ブラウザから Gemini の宛先へ出た要求の数を数える（FR-027） */
function countGeminiRequests(page: Page): () => number {
  let count = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).hostname === "generativelanguage.googleapis.com") count += 1;
  });
  return () => count;
}

/** /oji/answers の応答を少し遅らせる（考え中の表示を確かめるため。中身は変えない） */
async function delayAnswers(page: Page, ms: number): Promise<void> {
  await page.route(
    (url) => url.pathname === "/oji/answers",
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      await route.continue();
    },
  );
}

test.describe("おぢのボタン（場面 1、FR-001）", () => {
  test("ログイン中に、トップ・居酒屋一覧・詳細・旅程表の一覧・マイページにボタンがあり、名前は「西成おぢに相談」、押せる大きさは 44px 以上", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    for (const path of ["/", "/izakayas", "/izakayas/1", "/plans", "/profile"]) {
      await open(page, path, { locale: "ja" });
      await waitForHydration(page);
      const button = ojiButton(page, "ja");
      await expect(button, path).toBeVisible();
      const box = await button.boundingBox();
      expect(box, path).not.toBeNull();
      expect(box!.width, path).toBeGreaterThanOrEqual(44);
      expect(box!.height, path).toBeGreaterThanOrEqual(44);
    }
  });

  test("404 と 500 のエラーページには無い（ログイン中）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    for (const path of ["/no-such-page", "/__e2e/server-error"]) {
      await open(page, path, { locale: "ja" });
      await waitForHydration(page);
      await expect(page.locator("html[data-hydrated]")).toHaveCount(1);
      await expect(ojiButton(page, "ja"), path).toHaveCount(0);
    }
  });

  test("/login には無い", async ({ page }) => {
    await open(page, "/login", { locale: "ja" });
    await waitForHydration(page);
    await expect(ojiButton(page, "ja")).toHaveCount(0);
  });

  test.describe("JavaScript を止めた画面", () => {
    test.use({ javaScriptEnabled: false });

    test("ボタンは無い", async ({ page }) => {
      for (const path of ["/", "/izakayas"]) {
        await open(page, path, { locale: "ja" });
        await expect(ojiButton(page, "ja"), path).toHaveCount(0);
      }
    });
  });
});

test.describe("相談の流れ（場面 2〜5、FR-002〜FR-004）", () => {
  test("押すとシートが開き、フォーカスが中に移り、後ろを押せない。あいさつと1問目と「1/3」", async ({ page }, testInfo) => {
    const geminiRequests = countGeminiRequests(page);
    await loginAsNewPerson(page, testInfo, "ja", "/izakayas");
    const sheet = await openOjiSheet(page, "ja");
    await expect(sheet.getByText(OJI_STUB.ja.greeting, { exact: true })).toBeVisible();
    await expect(sheet.getByText("1/3", { exact: true })).toBeVisible();
    for (const choice of OJI_STUB.ja.choices[0]) await expect(sheet.getByRole("button", { name: choice, exact: true })).toBeVisible();
    // フォーカスはシートの中
    expect(await sheet.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    // 後ろの画面は読み上げからも外れ（aria-hidden）、押せない
    await expect(page.getByRole("main")).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).pointerEvents)).toBe("none");
    // Esc で閉じると、フォーカスはボタンに戻る
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(ojiButton(page, "ja")).toBeFocused();
    expect(geminiRequests()).toBe(0);
  });

  test("3問に答えると、考え中の表示（role=status）が出て、おすすめの店（載せている店の 1・2）と理由が出る。前の質問と答えは上に残る", async ({ page }, testInfo) => {
    const geminiRequests = countGeminiRequests(page);
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openOjiSheet(page, "ja");

    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[0][0]!);
    await expect(sheet.getByText(OJI_STUB.ja.questions[1], { exact: true })).toBeVisible();
    await expect(sheet.getByText("2/3", { exact: true })).toBeVisible();
    // 前の質問と答えは上に小さく残る（押せない文字として）
    await expect(sheet.getByText(OJI_STUB.ja.questions[0], { exact: true })).toBeVisible();
    await expect(sheet.getByRole("button", { name: OJI_STUB.ja.choices[0][0]!, exact: true })).toHaveCount(0);

    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[1][1]!);
    await expect(sheet.getByText(OJI_STUB.ja.questions[2], { exact: true })).toBeVisible();
    await expect(sheet.getByText("3/3", { exact: true })).toBeVisible();

    await delayAnswers(page, 800);
    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[2][0]!);
    const status = sheet.getByRole("status");
    await expect(status).toHaveText(OJI_TEXTS.ja.thinking);

    await expect(sheet.getByRole("heading", { name: OJI_TEXTS.ja.recommended, exact: true })).toBeVisible();
    await expect(sheet.getByText(OJI_STUB.ja.intro, { exact: true })).toBeVisible();
    expect(await readOjiRecommendations(sheet)).toEqual([
      { name: nameOf(1), reason: OJI_STUB.ja.reasons[0] },
      { name: nameOf(2), reason: OJI_STUB.ja.reasons[1] },
    ]);
    await expect(status).toHaveText("");
    expect(geminiRequests()).toBe(0);
  });

  test("Gemini が失敗すると、シートの中に失敗の1文が出る（ページは止まらない）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openOjiSheet(page, "ja");
    await chooseOjiAnswer(sheet, "失敗する");
    await expect(sheet.getByText(OJI_TEXTS.ja.failed, { exact: true })).toBeVisible();
    await sheet.getByRole("button", { name: OJI_TEXTS.ja.close, exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole("main")).toBeVisible();
  });
});

test.describe("英語（場面 6、FR-005）", () => {
  test("?locale=en で、決まった文言とおぢの文が英語", async ({ page }, testInfo) => {
    const locale: Locale = "en";
    const geminiRequests = countGeminiRequests(page);
    await loginAsNewPerson(page, testInfo, locale);
    const button = ojiButton(page, locale);
    await expect(button).toBeVisible();
    const sheet = await openOjiSheet(page, locale);
    await expect(sheet.getByText(OJI_STUB.en.greeting, { exact: true })).toBeVisible();
    await chooseOjiAnswer(sheet, OJI_STUB.en.choices[0][1]!);
    await chooseOjiAnswer(sheet, OJI_STUB.en.choices[1][0]!);
    await chooseOjiAnswer(sheet, OJI_STUB.en.choices[2][1]!);
    await expect(sheet.getByRole("heading", { name: OJI_TEXTS.en.recommended, exact: true })).toBeVisible();
    expect(await readOjiRecommendations(sheet)).toEqual([
      { name: nameOf(1), reason: OJI_STUB.en.reasons[0] },
      { name: nameOf(2), reason: OJI_STUB.en.reasons[1] },
    ]);
    await expect(sheet.getByRole("button", { name: OJI_TEXTS.en.close, exact: true })).toBeVisible();
    expect(geminiRequests()).toBe(0);
  });
});

// ---- US2: おすすめから詳細と旅程表へ（場面 1〜4、FR-009〜FR-011、contracts/http.md の 4） ---------------------------------

/** F5 の文言（旅程表の選ぶ欄・追加・知らせ・欄の下の理由）。今ある辞書の訳語のまま（izakayas.index.*・flash.messages.*） */
const F5_TEXTS: Record<Locale, { selectPlan: string; add: string; added: string; planRequired: string; logout: string }> = {
  ja: { selectPlan: "旅程表を選択", add: "追加", added: "旅程表に追加しました。", planRequired: "追加する旅程表を選んでください。", logout: "ログアウト" },
  en: { selectPlan: "Select Itinerary", add: "Add", added: "Added to the itinerary.", planRequired: "Choose an itinerary to add to.", logout: "Logout" },
};

/** シートの中の、旅程表を選ぶ欄（1つだけ）と、店ごとの「追加」（読み上げの名前は「追加 + 店名」） */
const sheetSelect = (sheet: Locator, locale: Locale) => sheet.getByRole("combobox", { name: F5_TEXTS[locale].selectPlan, exact: true });
const sheetAdd = (sheet: Locator, locale: Locale, shopName: string) =>
  sheet.getByRole("button", { name: `${F5_TEXTS[locale].add} ${shopName}`, exact: true });

/** 旅程表の詳細の店の見出し（並べた順） */
async function planItemNames(page: Page): Promise<string[]> {
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  return (await main.getByRole("article").getByRole("heading", { level: 2 }).allTextContents()).map((text) => text.trim());
}

test.describe("おすすめから詳細と旅程表へ（US2、FR-009〜FR-011）", () => {
  test("「詳細を見る」で、シートが閉じて、その店の詳細（今の言語のまま）へ移る（場面 1、FR-010）", async ({ page }, testInfo) => {
    const locale: Locale = "en";
    await loginAsNewPerson(page, testInfo, locale);
    const sheet = await consultUntilRecommended(page, locale);
    const card = sheet.getByRole("article", { name: nameOf(1), exact: true });
    await card.getByRole("link", { name: `${OJI_TEXTS[locale].showDetail} ${nameOf(1)}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/izakayas/1\\?locale=${locale}$`));
    await expect(ojiSheet(page, locale)).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText(nameOf(1));
  });

  test("旅程表がある人: シートの欄で旅程表を選んで店の「追加」を押すと、その旅程表の詳細へ移り、最後にその店があり、F5 の知らせが出る（場面 2、FR-011）", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    const planId = await createPlan(page, locale, "合成のおぢの旅程表");
    await open(page, "/", { locale });
    const sheet = await consultUntilRecommended(page, locale);

    // 選ぶ欄はシートの中に1つ。最初は「旅程表を選択」、続けて自分の旅程表
    await expect(sheetSelect(sheet, locale)).toHaveCount(1);
    await expect(sheetSelect(sheet, locale)).toHaveValue("");
    await sheetSelect(sheet, locale).selectOption({ label: "合成のおぢの旅程表" });
    await sheetAdd(sheet, locale, nameOf(2)).click();

    await expect(page).toHaveURL(new RegExp(`/plans/${planId}\\?locale=${locale}$`));
    await expect(ojiSheet(page, locale)).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: F5_TEXTS[locale].added })).toBeVisible();
    expect(await planItemNames(page)).toEqual([nameOf(2)]);
  });

  test("旅程表を選ばずに「追加」を押すと、送らずに、シートの欄の下に理由が出る（場面 2、F7 の欄の下の理由）", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    const planId = await createPlan(page, locale, "合成の選ばないおぢの旅程表");
    await open(page, "/", { locale });
    let posted = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname.startsWith("/izakaya_plans")) posted += 1;
    });
    const sheet = await consultUntilRecommended(page, locale);

    await sheetAdd(sheet, locale, nameOf(1)).click();
    const select = sheetSelect(sheet, locale);
    await expect(select).toHaveAttribute("aria-invalid", "true");
    const reasonId = ((await select.getAttribute("aria-describedby")) ?? "").split(" ")[0]!;
    await expect(sheet.locator(`[id="${reasonId}"]`)).toHaveText(F5_TEXTS[locale].planRequired);
    await expect(select).toBeFocused();
    // シートは開いたまま、画面も移らない
    await expect(ojiSheet(page, locale)).toBeVisible();
    await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("locale") === locale);
    expect(posted).toBe(0);

    await page.goto(`/plans/${planId}?locale=${locale}`);
    expect(await planItemNames(page)).toEqual([]);
  });

  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: 旅程表が無い人には、選ぶ欄と「追加」の代わりに、旅程表を作る画面（/plans/new）への案内が出る（場面 3）`, async ({ page }, testInfo) => {
      await loginAsNewPerson(page, testInfo, locale);
      const sheet = await consultUntilRecommended(page, locale);
      await expect(sheet.getByText(OJI_TEXTS[locale].noPlans, { exact: true })).toBeVisible();
      await expect(sheet.getByRole("link", { name: OJI_TEXTS[locale].createPlan, exact: true })).toHaveAttribute("href", `/plans/new?locale=${locale}`);
      await expect(sheet.getByRole("combobox")).toHaveCount(0);
      await expect(sheet.getByRole("button", { name: new RegExp(`^${F5_TEXTS[locale].add} `) })).toHaveCount(0);
    });
  }

  test("おすすめの中に、写真の部品（Places UI Kit）と地図が無い（FR-009）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    await createPlan(page, "ja", "合成のおぢの旅程表");
    await open(page, "/", { locale: "ja" });
    const sheet = await consultUntilRecommended(page, "ja");
    expect(await readOjiRecommendations(sheet)).toHaveLength(2);
    expect(await sheet.evaluate((element) => [...element.querySelectorAll("*")].filter((el) => el.tagName.toLowerCase().startsWith("gmp-")).length)).toBe(0);
    await expect(sheet.locator("iframe")).toHaveCount(0);
    // 絵は見出しのおぢだけ（店の写真は無い）
    await expect(sheet.getByRole("article").locator("img")).toHaveCount(0);
  });

  test("おすすめを出した後に、別のタブでログアウトしてから「追加」を押すと、F5 の決まりでログインの画面へ移る（場面 4）", async ({ page, context }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    await createPlan(page, locale, "合成のおぢの旅程表");
    await open(page, "/", { locale });
    const sheet = await consultUntilRecommended(page, locale);

    // 別のタブ（同じ Cookie）で、マイページの最後のボタンからログアウトする
    const other = await context.newPage();
    await other.goto(`/profile?locale=${locale}`);
    await waitForHydration(other);
    await other.getByRole("main").getByRole("button", { name: F5_TEXTS[locale].logout, exact: true }).click();
    await expect(other).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("locale") === locale);
    await other.close();

    await sheetSelect(sheet, locale).selectOption({ label: "合成のおぢの旅程表" });
    await sheetAdd(sheet, locale, nameOf(1)).click();
    await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("return_to") === `/izakayas?locale=${locale}`);
    await expect(page.getByRole("alert").filter({ hasText: ACTION_NOTICE_TEXTS[locale].sessionExpired })).toBeVisible();
  });
});

// ---- US3: 相談は一時的なやりとり（場面 1〜3、FR-012・FR-013、data-model.md の 5） ---------------------------------------------

/** 新しい相談の始め（あいさつと1問目と「1/3」。前の質問と答えは残っていない）が出ていることを確かめる */
async function expectFreshConsultation(sheet: Locator, locale: Locale): Promise<void> {
  await expect(sheet.getByText(OJI_STUB[locale].greeting, { exact: true })).toBeVisible();
  await expect(sheet.getByText(OJI_STUB[locale].questions[0], { exact: true })).toBeVisible();
  await expect(sheet.getByText("1/3", { exact: true })).toBeVisible();
  await expect(sheet.getByText(OJI_STUB[locale].questions[1], { exact: true })).toHaveCount(0);
  await expect(sheet.getByRole("heading", { name: OJI_TEXTS[locale].recommended, exact: true })).toHaveCount(0);
}

/** requestId がどれも UUID の形で、重なっていない */
function expectDistinctRequestIds(ids: string[], count: number): void {
  expect(ids).toHaveLength(count);
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  expect(new Set(ids).size).toBe(count);
}

/** シートを開いている間、後ろの画面は読み上げから外れて押せない。画面の部品のクリックの出来事だけを送る（リンクの移動は React Router が受ける） */
async function clickBehindSheet(link: Locator): Promise<void> {
  await link.dispatchEvent("click", { button: 0 });
}

const CLOSE_WAYS: readonly { way: OjiCloseWay; label: string }[] = [
  { way: "button", label: "閉じるボタン" },
  { way: "escape", label: "Esc" },
  { way: "backdrop", label: "背景" },
];

test.describe("閉じたら消える（US3 の場面 1・2、FR-012）", () => {
  for (const { way, label } of CLOSE_WAYS) {
    test(`相談の途中に${label}で閉じると、フォーカスがボタンに戻り、開き直すとあいさつと1問目から（新しい requestId）`, async ({ page }, testInfo) => {
      const startIds = recordOjiStartRequests(page);
      await loginAsNewPerson(page, testInfo, "ja");
      const sheet = await openOjiSheet(page, "ja");
      await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[0][1]!);
      await expect(sheet.getByText(OJI_STUB.ja.questions[1], { exact: true })).toBeVisible();

      await closeOjiSheet(page, sheet, way, "ja");
      await expect(ojiButton(page, "ja")).toBeFocused();

      const reopened = await openOjiSheet(page, "ja");
      await expectFreshConsultation(reopened, "ja");
      expectDistinctRequestIds(startIds(), 2);
    });

    test(`おすすめの後に${label}で閉じると、フォーカスがボタンに戻り、開き直すとあいさつと1問目から（新しい requestId）`, async ({ page }, testInfo) => {
      const startIds = recordOjiStartRequests(page);
      await loginAsNewPerson(page, testInfo, "ja");
      const sheet = await consultUntilRecommended(page, "ja");

      await closeOjiSheet(page, sheet, way, "ja");
      await expect(ojiButton(page, "ja")).toBeFocused();

      const reopened = await openOjiSheet(page, "ja");
      await expectFreshConsultation(reopened, "ja");
      expect(await readOjiRecommendations(reopened)).toEqual([]);
      expectDistinctRequestIds(startIds(), 2);
    });
  }
});

test.describe("「もう一度相談する」（US3 の場面 3、FR-013）", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: おすすめの後に「もう一度相談する」を押すと、新しい相談（あいさつと1問目。新しい requestId）が始まる`, async ({ page }, testInfo) => {
      const startIds = recordOjiStartRequests(page);
      await loginAsNewPerson(page, testInfo, locale);
      const sheet = await consultUntilRecommended(page, locale);
      await sheet.getByRole("button", { name: OJI_TEXTS[locale].retry, exact: true }).click();
      await expectFreshConsultation(sheet, locale);
      await expect(sheet.getByRole("button", { name: OJI_TEXTS[locale].retry, exact: true })).toHaveCount(0);
      expectDistinctRequestIds(startIds(), 2);

      // 新しい相談も最後まで進められる
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[0][0]!);
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[1][0]!);
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[2][0]!);
      await expect(sheet.getByRole("heading", { name: OJI_TEXTS[locale].recommended, exact: true })).toBeVisible();
      expect(startIds()).toHaveLength(2);
    });
  }

  test("「もう一度相談する」を続けて2回押しても、始める要求は1つ（送っている間は押せない）", async ({ page }, testInfo) => {
    const startIds = recordOjiStartRequests(page);
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await consultUntilRecommended(page, "ja");
    expect(startIds()).toHaveLength(1);

    const response = page.waitForResponse((r) => new URL(r.url()).pathname === "/oji/consultations" && r.request().method() === "POST");
    await sheet.getByRole("button", { name: OJI_TEXTS.ja.retry, exact: true }).dblclick();
    await response;
    await expectFreshConsultation(sheet, "ja");
    expectDistinctRequestIds(startIds(), 2);
  });
});

test.describe("二重押し（spec の Edge Cases）", () => {
  test("おぢのボタンを続けて2回押しても、始める要求は1つ", async ({ page }, testInfo) => {
    const startIds = recordOjiStartRequests(page);
    await loginAsNewPerson(page, testInfo, "ja");
    await waitForHydration(page);
    const response = page.waitForResponse((r) => new URL(r.url()).pathname === "/oji/consultations" && r.request().method() === "POST");
    await ojiButton(page, "ja").dblclick();
    await response;
    // 2回目の押下で要求が出るなら、1つ目の応答より前に出ている
    expectDistinctRequestIds(startIds(), 1);
  });
});

test.describe("開いたまま画面を移ると閉じる（FR-012）", () => {
  test("ナビで画面を移ると、シートが閉じている。開き直すと新しい相談", async ({ page }, testInfo) => {
    const startIds = recordOjiStartRequests(page);
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openOjiSheet(page, "ja");
    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[0][0]!);
    await expect(sheet.getByText(OJI_STUB.ja.questions[1], { exact: true })).toBeVisible();

    const plansLink = page.getByRole("banner").getByRole("link", { name: "旅程表", exact: true, includeHidden: true });
    await clickBehindSheet(plansLink);
    await expect(page).toHaveURL((url) => url.pathname === "/plans" && url.searchParams.get("locale") === "ja");
    await expect(ojiSheet(page, "ja")).toHaveCount(0);
    await expect(page.getByRole("main")).toBeVisible();

    const reopened = await openOjiSheet(page, "ja");
    await expectFreshConsultation(reopened, "ja");
    expectDistinctRequestIds(startIds(), 2);
  });

  test("言語を切り替えると、シートが閉じている。開き直すと、切り替えた言語の新しい相談", async ({ page }, testInfo) => {
    const startIds = recordOjiStartRequests(page);
    await loginAsNewPerson(page, testInfo, "ja", "/izakayas");
    const sheet = await consultUntilRecommended(page, "ja");

    const enLink = page.getByRole("banner").getByRole("link", { name: "EN", exact: true, includeHidden: true });
    await clickBehindSheet(enLink);
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.searchParams.get("locale") === "en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(sheet).toHaveCount(0);
    await expect(ojiSheet(page, "en")).toHaveCount(0);

    const reopened = await openOjiSheet(page, "en");
    await expectFreshConsultation(reopened, "en");
    expectDistinctRequestIds(startIds(), 2);
  });
});

// ---- US4: 回数の上限などでおぢを守る（場面 1〜4、FR-014・FR-015・FR-019、SC-004、contracts/http.md の 1） -------------------------

/** 別のタブ（同じ Cookie）で、マイページの最後のボタンからログアウトする */
async function logoutInAnotherTab(page: Page, locale: Locale): Promise<void> {
  const other = await page.context().newPage();
  await other.goto(`/profile?locale=${locale}`);
  await waitForHydration(other);
  await other.getByRole("main").getByRole("button", { name: NAV_TEXTS[locale].logout, exact: true }).click();
  await expect(other).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("locale") === locale);
  await other.close();
}

/** シートの中のログインの案内（文と、ログインの画面へのリンク）。リンクの戻り先は今の画面 */
async function expectLoginGuide(sheet: Locator, locale: Locale, returnTo: string): Promise<Locator> {
  await expect(sheet.getByText(OJI_TEXTS[locale].loginRequired, { exact: true })).toBeVisible();
  const link = sheet.getByRole("link", { name: OJI_TEXTS[locale].login, exact: true });
  await expect(link).toHaveAttribute("href", `/login?locale=${locale}&return_to=${encodeURIComponent(returnTo)}`);
  // 選択肢・おすすめ・「もう一度相談する」は無い
  await expect(sheet.getByText(OJI_STUB[locale].questions[0], { exact: true })).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: OJI_TEXTS[locale].retry, exact: true })).toHaveCount(0);
  return link;
}

/** 画面の中の fetch で、相談の口に JSON を送り、状態の番号と本文を返す（同じオリジン。CSRF の確かめを通る） */
async function postOji(page: Page, path: "/oji/consultations" | "/oji/answers", body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  return page.evaluate(
    async ({ path, body }) => {
      const response = await fetch(path, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return { status: response.status, json: (await response.json()) as Record<string, unknown> };
    },
    { path, body },
  );
}

test.describe("ログインしていない人（US4、FR-014）", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: ボタンを押すと、シートにログインの案内が出て、口への要求が出ない。リンクからログインすると元の画面へ戻る`, async ({ page }, testInfo) => {
      const ojiRequests = countOjiRequests(page);
      await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のおぢの相談者" });
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);

      await ojiButton(page, locale).click();
      const sheet = ojiSheet(page, locale);
      await expect(sheet).toBeVisible();
      const link = await expectLoginGuide(sheet, locale, `/izakayas?locale=${locale}`);
      expect(ojiRequests()).toBe(0);

      // リンクからログインすると、元の画面（居酒屋一覧）へ戻り、相談できる
      await link.click();
      await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("return_to") === `/izakayas?locale=${locale}`);
      await waitForHydration(page);
      await loginPageButton(page, locale).click();
      await expect(navMypageLink(page, locale)).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.searchParams.get("locale") === locale);
      expect(ojiRequests()).toBe(0);
      await openOjiSheet(page, locale);
    });
  }

  test("相談の途中に、別のタブでログアウトしてから答えると、シートがログインの案内に替わる（contracts/http.md の 1 の 401）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openOjiSheet(page, "ja");
    await logoutInAnotherTab(page, "ja");

    const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/oji/answers" && r.request().method() === "POST");
    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[0][0]!);
    expect((await answered).status()).toBe(401);
    await expectLoginGuide(sheet, "ja", "/?locale=ja");
    await expect(sheet.getByRole("alert")).toHaveCount(0);
  });
});

test.describe("1人1日の上限（US4 の場面 1、FR-015、data-model.md の 6）", () => {
  test("20 回始めた人がボタンを押すと、上限の知らせといつからまた使えるか（日本時間）が出て、「もう一度相談する」が無い", async ({ page }, testInfo) => {
    const geminiRequests = countGeminiRequests(page);
    // 上限の確かめだけに使う合成の新しい人
    await loginAsNewPerson(page, testInfo, "ja");
    for (let i = 0; i < 20; i += 1) {
      const { status } = await postOji(page, "/oji/consultations", { requestId: crypto.randomUUID(), locale: "ja" });
      expect(status, `${i + 1} 回目`).toBe(200);
    }

    const limited = page.waitForResponse((r) => new URL(r.url()).pathname === "/oji/consultations" && r.request().method() === "POST");
    await ojiButton(page, "ja").click();
    const response = await limited;
    expect(response.status()).toBe(429);
    const body = (await response.json()) as { error?: unknown; scope?: unknown; retryAt?: unknown };
    expect(body).toMatchObject({ error: "limited", scope: "user" });
    expect(typeof body.retryAt).toBe("string");

    const sheet = ojiSheet(page, "ja");
    const alert = sheet.getByRole("alert");
    await expect(alert).toContainText(OJI_TEXTS.ja.limitedUser);
    await expect(alert).toContainText(ojiRetryAtText(body.retryAt as string, "ja"));
    await expect(sheet.getByRole("button", { name: OJI_TEXTS.ja.retry, exact: true })).toHaveCount(0);
    await expect(sheet.getByText(OJI_STUB.ja.questions[0], { exact: true })).toHaveCount(0);

    // シートを閉じれば、ナビと後ろの画面が使える
    await sheet.getByRole("button", { name: OJI_TEXTS.ja.close, exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await mainNav(page, "ja").getByRole("link", { name: NAV_TEXTS.ja.search, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
    await expect(page.getByRole("main")).toBeVisible();
    expect(geminiRequests()).toBe(0);
  });
});

test.describe("Gemini の失敗・時間切れ・形の崩れ（US4 の場面 3、FR-019、SC-004）", () => {
  const CASES = [
    { choice: "失敗する", text: OJI_TEXTS.ja.failed, label: "失敗" },
    { choice: "遅れる", text: OJI_TEXTS.ja.timeout, label: "時間切れ" },
    { choice: "形が崩れる", text: OJI_TEXTS.ja.failed, label: "失敗" },
  ] as const;

  for (const { choice, text, label } of CASES) {
    test(`1問目で「${choice}」を選ぶと、${label}の知らせと「もう一度相談する」が出る。押すと新しい相談、閉じればナビと後ろの画面が使える`, async ({ page }, testInfo) => {
      const startIds = recordOjiStartRequests(page);
      await loginAsNewPerson(page, testInfo, "ja");
      const sheet = await openOjiSheet(page, "ja");
      await chooseOjiAnswer(sheet, choice);

      await expect(sheet.getByRole("alert")).toHaveText(text);
      const retry = sheet.getByRole("button", { name: OJI_TEXTS.ja.retry, exact: true });
      await expect(retry).toBeVisible();

      // 「もう一度相談する」で、新しい相談（新しい requestId）が始まる（FR-013）
      await retry.click();
      await expectFreshConsultation(sheet, "ja");
      await expect(sheet.getByRole("alert")).toHaveCount(0);
      expectDistinctRequestIds(startIds(), 2);

      await sheet.getByRole("button", { name: OJI_TEXTS.ja.close, exact: true }).click();
      await expect(sheet).toHaveCount(0);
      await mainNav(page, "ja").getByRole("link", { name: NAV_TEXTS.ja.plans, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/plans");
      await expect(page.getByRole("main")).toBeVisible();
    });
  }

  test("英語の画面でも、失敗の知らせが英語で出る", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "en");
    const sheet = await openOjiSheet(page, "en");
    await chooseOjiAnswer(sheet, "Delay");
    await expect(sheet.getByRole("alert")).toHaveText(OJI_TEXTS.en.timeout);
    await expect(sheet.getByRole("button", { name: OJI_TEXTS.en.retry, exact: true })).toBeVisible();
  });
});

test.describe("選択肢に無い答え（US4 の場面 4、FR-017a）", () => {
  test("受けた選択肢の数を超える choice を送ると 400 rejected、その後の答えは 409", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const start = await postOji(page, "/oji/consultations", { requestId: crypto.randomUUID(), locale: "ja" });
    expect(start.status).toBe(200);
    const consultationId = start.json.consultationId as number;

    const second = await postOji(page, "/oji/answers", { consultationId, turn: 1, choice: 0 });
    expect(second.status).toBe(200);
    expect(second.json).toMatchObject({ ok: true, kind: "question", turn: 2 });
    const choices = second.json.choices as string[];
    expect(choices).toHaveLength(OJI_STUB.ja.choices[1].length);

    // 2問目の選択肢は3つ（0〜2）。3 は選択肢に無い
    const rejected = await postOji(page, "/oji/answers", { consultationId, turn: 2, choice: choices.length });
    expect(rejected).toEqual({ status: 400, json: { ok: false, error: "rejected" } });

    const after = await postOji(page, "/oji/answers", { consultationId, turn: 2, choice: 0 });
    expect(after).toEqual({ status: 409, json: { ok: false, error: "conflict" } });
  });
});
