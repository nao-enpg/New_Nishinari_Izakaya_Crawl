// 読み上げソフトへの伝わり方の一覧（specs/007-error-notices の spec.md の US4・FR-009・FR-015・SC-004、D-020、contracts/screens.md の 2〜4・6、
// research.md R-01・R-06・R-09・R-11、tasks.md T049）。
// spec の冒頭のテーブルの操作（ログイン・名前・ハート・旅程表の作成と編集・削除と店を外す・店の追加・並べ替え・地図・現在地・エラーページ）を
// 1つのデータ（A11Y_CASES）にし、日本語・英語で、それぞれの失敗を起こして、知らせの形ごとに同じ確かめをする。
// - 帯（画面の下。ActionNoticeBar）: 役割（role）は文の要素にだけ付き（危険・注意は alert、お知らせは status）、ログインのリンクと閉じるボタンは
//   その外。文の要素の初めに、読み上げだけの種類の名前（D-020。sr-only）。帯は1つだけ。フォーカスを動かさない（帯の中に移らない。押した部品に残る）
// - ヘッダーの下（画面を移った先の Cookie のフラッシュ。FlashMessage）: 役割と種類の名前は同じ決まり。帯は出ない
// - 欄の誤り: aria-invalid、aria-describedby が「理由」「決まりの説明・残りの文字数」の順（読み上げの説明もこの順）、理由の要素に役割は無い、
//   役割の付いた知らせ（alert）も帯も出ない、最初の誤りの欄にフォーカス。残りの文字数のある欄は、超えた瞬間だけ、見えない role="status" に
//   「◯文字までです」が出る（上限以下に戻ると空になり、また超えるとまた出る）
// - エラーページ: 見出し（h1）が1つ。状態コードの数字は出さない（C-046。2026-12-24 から）。役割の付いた知らせも帯も無い
// 操作ごとの失敗は、spec が許す範囲で代表の1つにした（ほかの種類は e2e/error-notices.spec.ts・auth・map・nearby・plan-reorder の各 spec が確かめる）。
// 失敗の起こし方と待ち方は e2e/helpers/error-notices.ts（サーバーの失敗は route.fulfill の 500。経路の先読みは waitForActionRoute で、実際の状態を待つ）。
// - 旅程表の作成・編集の画面は、本文に見出しが無い（expectNoErrorPage）
// - 文言は辞書の案（関門2で Nao が承認する）。変わったら、ここの A11Y_TEXTS か e2e/helpers の文言を直す
import type { Locator, Page, TestInfo } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { ACTION_NOTICE_TEXTS, actionNotice } from "./helpers/action-notice";
import {
  addShopByRequest,
  createPlan,
  describedTexts,
  ERROR_NOTICE_TEXTS,
  expectNoErrorPage,
  heartOf,
  induceFailure,
  loginAs,
  main,
  planFields,
  US2_TEXTS,
  waitForActionRoute,
} from "./helpers/error-notices";
import { LISTED_IDS_SEEDED } from "./helpers/list-seed";
import { loginPageButton, navLoginLink, reloadedBy, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";
import { acceptDeleteConfirmations } from "./helpers/delete-confirm";
import { openDetailAddSheet } from "./helpers/detail-add-sheet";

const LOCALES: Locale[] = ["ja", "en"];
const NAME_50 = "あ".repeat(50);
const NAME_51 = "あ".repeat(51);
const DESCRIPTION_500 = "い".repeat(500);
const DESCRIPTION_501 = "い".repeat(501);
const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
/** 載せている店（一覧の最初の10件に出る、決まった種の並びの2つ目。e2e/error-notices.spec.ts と同じ。F13） */
const SHOP = LISTED_IDS_SEEDED[1]!;
const shopName = nameOf(SHOP);
/** 並べ替えに使う、載せている店（合成データの店 1・2・4。e2e/plan-reorder.spec.ts と同じ店） */
const REORDER_SHOPS = [1, 2, 4];

type NoticeType = "danger" | "alert" | "notice";

/** 種類ごとの読み上げの役割（FLASH_STYLES と同じ決まり。contracts/screens.md の 2） */
const ROLE_OF: Record<NoticeType, "alert" | "status"> = { danger: "alert", alert: "alert", notice: "status" };

/** 画面の文言（辞書の案と今の訳語） */
const A11Y_TEXTS: Record<
  Locale,
  {
    /** 読み上げだけの種類の名前（flash.types。D-020） */
    types: Record<NoticeType, string>;
    /** 残りの文字数の超えた瞬間の読み上げ（char_count.limit_reached） */
    limit: (max: number) => string;
    /** 地図のボタン（F20 から文字は替わらない。開いているかは aria-expanded） */
    map: string;
    nearby: string;
    geolocationFailed: string;
    serverTitle: string;
  }
> = {
  ja: {
    types: { danger: "エラー", alert: "注意", notice: "お知らせ" },
    limit: (max) => `${max} 文字までです`,
    map: "地図",
    nearby: "近くの10件",
    geolocationFailed: "現在地を取得できませんでした。位置情報の利用を許可してください",
    serverTitle: "エラーが発生しました",
  },
  en: {
    types: { danger: "Error", alert: "Warning", notice: "Notice" },
    limit: (max) => `Up to ${max} characters`,
    map: "Map",
    nearby: "10 nearby",
    geolocationFailed: "Could not get your current location. Please allow location access.",
    serverTitle: "Something went wrong",
  },
};

// ---- 確かめの形 ----------------------------------------------------------------------------------

/**
 * 帯のフォーカスの確かめ。どれも、フォーカスが帯の中に移っていないことを見る。
 * - kept: 押した部品にフォーカスが残る（送っている間も押せる形のまま〈aria-disabled〉の部品と、送っている間も変わらない部品）。
 *   名前のその場の編集と旅程表の作成・編集の送信のボタンも、送っている間は aria-disabled（disabled にしない）なので、押したボタンに残る
 *   （tasks.md T050。2026-12-13 Nao の決定。前は disabled で、押したボタンか body を許していた）
 * - none: 押した部品が無い（ログインは画面を読み直してから知らせを出す）
 */
type FocusCheck = { kind: "kept"; target: Locator } | { kind: "none" };

/** 帯（画面の下）に出る知らせ */
type BarCheck = { kind: "bar"; type: NoticeType; text: string; login: boolean; focus: FocusCheck };
/** ヘッダーの下に出る知らせ（画面を移った先） */
type HeaderCheck = { kind: "header"; type: NoticeType; text: string };
/** 残りの文字数の見えない role="status"（under は上限ちょうど、over は上限を1つ超える値） */
type CounterCheck = { field: Locator; max: number; under: string; over: string };
/** 欄の誤り（fields は画面の上からの順。hint は決まりの説明か残りの文字数。無ければ null） */
type FieldCheck = { kind: "field"; fields: { field: Locator; reason: string; hint: string | null }[]; focus: Locator; counter: CounterCheck | null };
/** エラーページ */
type ErrorPageCheck = { kind: "error_page"; status: number; title: string; body: string };
type A11yCheck = BarCheck | HeaderCheck | FieldCheck | ErrorPageCheck;

type CaseContext = { page: Page; locale: Locale; testInfo: TestInfo; baseURL: string };

/** 一覧の1行: 操作（spec の冒頭のテーブルの行）と、代表の失敗。run は失敗を起こし、確かめの形を返す */
type A11yCase = { operation: string; failure: string; run: (context: CaseContext) => Promise<A11yCheck> };

// ---- 一覧 ----------------------------------------------------------------------------------------

const A11Y_CASES: A11yCase[] = [
  {
    operation: "Google ログイン",
    failure: "通信の失敗（Google から戻った結果が network_error）",
    run: async ({ page, locale }) => {
      // F9 から、ナビの「ログイン」で /login へ移り、/login のボタンで始める（tasks.md T013a）
      await setE2eLogin(page, { result: "network_error" });
      await open(page, "/contact", { locale });
      await waitForHydration(page);
      await navLoginLink(page, locale).click();
      await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("return_to") === `/contact?locale=${locale}`);
      await waitForHydration(page);
      const login = loginPageButton(page, locale);
      await reloadedBy(page, () => login.click());
      return { kind: "bar", type: "danger", text: ACTION_NOTICE_TEXTS[locale].network, login: false, focus: { kind: "none" } };
    },
  },
  {
    operation: "名前のその場の編集",
    failure: "入力の誤り（51 文字）",
    run: async ({ page, locale, testInfo }) => {
      const t = ERROR_NOTICE_TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await page.goto(`/profile?locale=${locale}`);
      await waitForHydration(page);
      await main(page).getByRole("link", { name: t.editName, exact: true }).click();
      const input = main(page).getByLabel(t.nameLabel, { exact: true });
      await input.fill(NAME_51);
      await main(page).getByRole("button", { name: t.update, exact: true }).click();
      return {
        kind: "field",
        fields: [{ field: input, reason: t.nameTooLong, hint: t.over(1) }],
        focus: input,
        counter: { field: input, max: 50, under: NAME_50, over: NAME_51 },
      };
    },
  },
  {
    operation: "名前のその場の編集",
    failure: "ログインが切れた（401。帯にログインのリンク）",
    run: async ({ page, locale, testInfo }) => {
      const t = ERROR_NOTICE_TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await page.goto(`/profile?locale=${locale}`);
      await waitForHydration(page);
      await main(page).getByRole("link", { name: t.editName, exact: true }).click();
      await main(page).getByLabel(t.nameLabel, { exact: true }).fill("合成の切れた後の名前");
      await page.context().clearCookies();
      const submit = main(page).getByRole("button", { name: t.update, exact: true });
      await submit.click();
      return { kind: "bar", type: "alert", text: ACTION_NOTICE_TEXTS[locale].sessionExpired, login: true, focus: { kind: "kept", target: submit } };
    },
  },
  {
    operation: "お気に入り（ハート）",
    failure: "サーバーの失敗（500）",
    run: async ({ page, locale, testInfo }) => {
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      await waitForActionRoute(page, "routes/favorites", "routes/favorite");
      await induceFailure(page, "server", (url) => url.pathname.startsWith("/favorites"));
      const heart = heartOf(page, locale, shopName);
      await heart.click();
      return { kind: "bar", type: "danger", text: ACTION_NOTICE_TEXTS[locale].server, login: false, focus: { kind: "kept", target: heart } };
    },
  },
  {
    operation: "旅程表の作成",
    failure: "入力の誤り（旅程タイトルが空・説明が 501 文字）",
    run: async ({ page, locale, testInfo }) => {
      const t = ERROR_NOTICE_TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await open(page, "/plans/new", { locale });
      await waitForHydration(page);
      const f = planFields(page, locale);
      await f.description.fill(DESCRIPTION_501);
      await main(page).getByRole("button", { name: t.create, exact: true }).click();
      return {
        kind: "field",
        fields: [
          { field: f.name, reason: t.planNameBlank, hint: t.remaining(50) },
          { field: f.description, reason: t.planDescriptionTooLong, hint: t.over(1) },
        ],
        focus: f.name,
        counter: { field: f.description, max: 500, under: DESCRIPTION_500, over: DESCRIPTION_501 },
      };
    },
  },
  {
    operation: "旅程表の編集",
    failure: "サーバーの失敗（500）",
    run: async ({ page, locale, testInfo }) => {
      const t = ERROR_NOTICE_TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const id = await createPlan(page, locale, "合成の読み上げの編集");
      await open(page, `/plans/${id}/edit`, { locale });
      await waitForHydration(page);
      await waitForActionRoute(page, "routes/plan");
      await planFields(page, locale).name.fill("合成の直した旅程表");
      await induceFailure(page, "server", (url) => url.pathname === `/plans/${id}.data`);
      const submit = main(page).getByRole("button", { name: t.update, exact: true });
      await submit.click();
      return { kind: "bar", type: "danger", text: ACTION_NOTICE_TEXTS[locale].server, login: false, focus: { kind: "kept", target: submit } };
    },
  },
  {
    operation: "旅程表の作成",
    failure: "ログインが切れた（ログインの画面のヘッダーの下）",
    run: async ({ page, locale, testInfo }) => {
      const t = ERROR_NOTICE_TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      await open(page, "/plans/new", { locale });
      await waitForHydration(page);
      await planFields(page, locale).name.fill("合成の書きかけ");
      await page.context().clearCookies();
      await main(page).getByRole("button", { name: t.create, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/login");
      return { kind: "header", type: "alert", text: ACTION_NOTICE_TEXTS[locale].sessionExpired };
    },
  },
  {
    operation: "旅程表の店を外す（削除と店を外す）",
    failure: "サーバーの失敗（500）",
    run: async ({ page, locale, testInfo, baseURL }) => {
      const u = US2_TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const id = await createPlan(page, locale, "合成の読み上げの店を外す");
      await addShopByRequest(page, baseURL, id, SHOP);
      await acceptDeleteConfirmations(page);
      await open(page, `/plans/${id}`, { locale });
      await waitForHydration(page);
      await waitForActionRoute(page, "routes/izakaya-plan");
      await induceFailure(page, "server", (url) => url.pathname.startsWith("/izakaya_plans/"));
      const remove = main(page).getByRole("button", { name: `${u.del} ${shopName} ${u.position(1)}`, exact: true });
      await remove.click();
      return { kind: "bar", type: "danger", text: ACTION_NOTICE_TEXTS[locale].server, login: false, focus: { kind: "kept", target: remove } };
    },
  },
  {
    operation: "旅程表に店を足す（居酒屋の詳細。F15）",
    failure: "旅程表を選んでいない",
    run: async ({ page, locale, testInfo }) => {
      const t = ERROR_NOTICE_TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      // 旅程表が2つなので、欄は「旅程表を選択」から（F15 の S-03 の A）
      await createPlan(page, locale, "合成の読み上げの追加");
      await createPlan(page, locale, "合成の読み上げの追加2");
      await open(page, `/izakayas/${SHOP}`, { locale });
      await waitForHydration(page);
      // 詳細の欄と「追加」は、丸いボタンの「旅程表追加」から開くシート（<main> の外の dialog）の中（F23。specs/023-izakaya-reviews の tasks.md T047）
      const sheet = await openDetailAddSheet(page, locale);
      await sheet.getByRole("button", { name: t.add, exact: true }).click();
      const select = sheet.getByRole("combobox", { name: t.selectPlan, exact: true });
      return { kind: "field", fields: [{ field: select, reason: t.planRequired, hint: null }], focus: select, counter: null };
    },
  },
  {
    operation: "並べ替え",
    failure: "ほかの画面で変わっていた（409。お知らせ）",
    run: async ({ page, locale, testInfo, baseURL }) => {
      const u = US2_TEXTS[locale];
      await loginAs(page, locale, uniqueGoogleSub(testInfo));
      const id = await createPlan(page, locale, "合成の読み上げの並べ替え");
      for (const shop of REORDER_SHOPS) await addShopByRequest(page, baseURL, id, shop);
      await open(page, `/plans/${id}`, { locale });
      await waitForHydration(page);
      await expect(main(page).getByRole("article")).toHaveCount(REORDER_SHOPS.length);
      await waitForActionRoute(page, "routes/izakaya-plan-reorder");
      // 画面を開いた後に、別の要求で最後の店を外す（画面の組と今の組が合わなくなる）
      const itemIds = await main(page)
        .locator("form[action^='/izakaya_plans/']")
        .evaluateAll((forms) => forms.map((form) => Number(new URL((form as HTMLFormElement).action).pathname.split("/").at(-1))));
      const removed = await page.request.delete(`/izakaya_plans/${itemIds.at(-1)}?locale=${locale}`, { headers: { Origin: baseURL }, maxRedirects: 0 });
      expect(removed.status()).toBe(303);
      const first = nameOf(REORDER_SHOPS[0]!);
      const down = main(page).getByRole("button", { name: `${u.down} ${first} ${u.position(1)}`, exact: true });
      await down.click();
      // 読み直した並び（外した店が消える）
      await expect(main(page).getByRole("article")).toHaveCount(REORDER_SHOPS.length - 1);
      return { kind: "bar", type: "notice", text: ACTION_NOTICE_TEXTS[locale].reorderConflict, login: false, focus: { kind: "kept", target: down } };
    },
  },
  {
    operation: "地図（居酒屋一覧）",
    failure: "地図の部品の読み込みの失敗",
    run: async ({ page, locale }) => {
      const a = A11Y_TEXTS[locale];
      await page.addInitScript(() => window.localStorage.setItem("e2e.google", "fail"));
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      await page.getByRole("button", { name: a.map, exact: true, expanded: false }).click();
      // 押したボタンは同じ要素のまま、開いている印（aria-expanded）に替わる
      const button = page.getByRole("button", { name: a.map, exact: true, expanded: true });
      return { kind: "bar", type: "danger", text: ACTION_NOTICE_TEXTS[locale].mapLoadFailure, login: false, focus: { kind: "kept", target: button } };
    },
  },
  {
    operation: "現在地から近い10件",
    failure: "位置情報の権限が無い（D-030。注意）",
    run: async ({ page, locale }) => {
      const a = A11Y_TEXTS[locale];
      // grantPermissions を呼ばない（Chromium は拒否として失敗を返す。e2e/nearby.spec.ts と同じ）
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      const button = page.getByRole("button", { name: a.nearby, exact: true });
      await button.click();
      return { kind: "bar", type: "alert", text: a.geolocationFailed, login: false, focus: { kind: "kept", target: button } };
    },
  },
  {
    operation: "エラーページ",
    failure: "サーバーの失敗（500）",
    run: async ({ page, locale }) => {
      const response = await open(page, "/__e2e/server-error", { locale });
      expect(response?.status()).toBe(500);
      return { kind: "error_page", status: 500, title: A11Y_TEXTS[locale].serverTitle, body: ACTION_NOTICE_TEXTS[locale].server };
    },
  },
];

// ---- 確かめ --------------------------------------------------------------------------------------

/** 今のフォーカスが帯の中に無い */
async function expectFocusOutsideBar(page: Page): Promise<void> {
  const inBar = await page.evaluate(() => document.activeElement?.closest("[data-testid='action-notice']") != null);
  expect(inBar, "帯がフォーカスを取った").toBe(false);
}

/** 役割の付いた文の要素: 役割・種類の名前（sr-only。D-020）・文。リンクとボタンを含まない */
async function expectNoticeText(locale: Locale, element: Locator, type: NoticeType, text: string): Promise<void> {
  const typeName = A11Y_TEXTS[locale].types[type];
  await expect(element).toHaveAttribute("role", ROLE_OF[type]);
  await expect(element).toHaveText(`${typeName}: ${text}`);
  await expect(element.locator(".sr-only")).toHaveText(`${typeName}:`);
  await expect(element.locator("a, button, [role='link'], [role='button']")).toHaveCount(0);
}

async function expectBar(page: Page, locale: Locale, check: BarCheck): Promise<void> {
  const n = ACTION_NOTICE_TEXTS[locale];
  const bar = actionNotice(page);
  await expect(bar).toHaveCount(1);
  // 役割は文の要素にだけ（帯の中で中身のある役割の要素は1つ）。role="status" の場所は、alert の知らせのときも中身の空のまま1つ置いてある
  // （中身だけを入れ替えて読み上げる。T056 のレビュー）。役割の付いた要素はこの2つのほかに無い
  const roleElements = bar.locator("[role]:not(:empty)");
  await expect(roleElements).toHaveCount(1);
  await expectNoticeText(locale, roleElements, check.type, check.text);
  await expect(bar.locator('[role="status"]')).toHaveCount(1);
  await expect(bar.locator("[role]")).toHaveCount(ROLE_OF[check.type] === "alert" ? 2 : 1);
  if (ROLE_OF[check.type] === "alert") await expect(bar.locator('[role="status"]')).toBeEmpty();
  // 閉じるボタンと、ログインが切れたときのログインのリンクは、役割の外にある
  await expect(bar.getByRole("button", { name: n.close, exact: true })).toBeVisible();
  await expect(bar.getByRole("link", { name: n.login, exact: true })).toHaveCount(check.login ? 1 : 0);
  // 知らせは帯の1つだけ（ヘッダーの下やフォームの上に、役割の付いた知らせが重ねて出ない）
  if (ROLE_OF[check.type] === "alert") await expect(page.getByRole("alert")).toHaveCount(1);
  await expectNoErrorPage(page);
  // フォーカスを動かさない
  await expectFocusOutsideBar(page);
  if (check.focus.kind === "kept") {
    await expect(check.focus.target).toBeFocused();
  }
}

async function expectHeader(page: Page, locale: Locale, check: HeaderCheck): Promise<void> {
  const notices = page.locator(`[role="${ROLE_OF[check.type]}"]`).filter({ hasText: check.text });
  await expect(notices).toHaveCount(1);
  await expectNoticeText(locale, notices, check.type, check.text);
  await expect(actionNotice(page)).toHaveCount(0);
  await expectFocusOutsideBar(page);
}

/** 残りの文字数の見えない role="status"（欄の aria-describedby の最後の id の要素のすぐ後ろ） */
async function counterStatus(page: Page, field: Locator): Promise<Locator> {
  const ids = ((await field.getAttribute("aria-describedby")) ?? "").split(" ").filter((id) => id !== "");
  expect(ids.length).toBeGreaterThan(0);
  return page.locator(`[id="${ids.at(-1)}"] + [role="status"]`);
}

async function expectFields(page: Page, locale: Locale, check: FieldCheck): Promise<void> {
  for (const { field, reason, hint } of check.fields) {
    await expect(field).toHaveAttribute("aria-invalid", "true");
    // 説明の並び: 理由 → 決まりの説明・残りの文字数。読み上げの説明（accessible description）もこの順
    await expect.poll(() => describedTexts(page, field)).toEqual(hint === null ? [reason] : [reason, hint]);
    await expect(field).toHaveAccessibleDescription(hint === null ? reason : `${reason} ${hint}`);
    // 理由の要素に役割は無い（欄に移ったときに説明として読む。知らせとして割り込まない）
    const reasonId = ((await field.getAttribute("aria-describedby")) ?? "").split(" ")[0]!;
    await expect(page.locator(`[id="${reasonId}"]`)).not.toHaveAttribute("role", /.*/);
  }
  // 役割の付いた知らせ（フォームの上・ヘッダーの下・帯）は出ない
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(actionNotice(page)).toHaveCount(0);
  // 最初の誤りの欄にフォーカス
  await expect(check.focus).toBeFocused();

  if (check.counter === null) return;
  // 残りの文字数: 超えている間は、見えない role="status" に「◯文字までです」（超えた瞬間に1回入る）。上限以下で空になり、また超えるとまた入る
  const { field, max, under, over } = check.counter;
  const status = await counterStatus(page, field);
  const limit = A11Y_TEXTS[locale].limit(max);
  await expect(status).toHaveCount(1);
  await expect(status).toHaveClass(/(^|\s)sr-only(\s|$)/);
  await expect(status).toHaveText(limit);
  await field.fill(under);
  await expect(status).toHaveText("");
  await field.fill(over);
  await expect(status).toHaveText(limit);
}

async function expectErrorPage(page: Page, locale: Locale, check: ErrorPageCheck): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(check.title);
  // 状態コードの数字は出さない（C-046。見た目にも読み上げにも）
  await expect(main(page).locator("p[aria-hidden='true']")).toHaveCount(0);
  await expect(main(page)).not.toContainText(String(check.status));
  await expect(main(page)).toContainText(check.body);
  // エラーページは知らせではない（役割の付いた知らせも帯も無い。中身の空の role="status" の場所は数えない）
  await expect(page.locator("[role='alert'], [role='status']:not(:empty)")).toHaveCount(0);
  await expect(actionNotice(page)).toHaveCount(0);
}

async function expectA11y(page: Page, locale: Locale, check: A11yCheck): Promise<void> {
  if (check.kind === "bar") return expectBar(page, locale, check);
  if (check.kind === "header") return expectHeader(page, locale, check);
  if (check.kind === "field") return expectFields(page, locale, check);
  return expectErrorPage(page, locale, check);
}

// ---- テスト --------------------------------------------------------------------------------------

test.describe("読み上げソフトへの伝わり方の一覧（US4・SC-004）", () => {
  for (const locale of LOCALES) {
    for (const item of A11Y_CASES) {
      test(`${locale}: ${item.operation}・${item.failure}`, async ({ page, baseURL }, testInfo) => {
        const check = await item.run({ page, locale, testInfo, baseURL: baseURL! });
        await expectA11y(page, locale, check);
      });
    }
  }
});
