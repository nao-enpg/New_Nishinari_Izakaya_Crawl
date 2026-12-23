// 居酒屋のクチコミを読む・書く（specs/023-izakaya-reviews の spec の US3・US4、contracts/screens.md の 4・5・7・9、contracts/http.md の 1、
// research.md R-05・R-06・R-09・R-14・R-15・S-01 の B・S-02 の A・S-03 の D・S-04 の A、tasks.md T025・T033・T043）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。店は e2e/helpers/reviews.ts の「E2E の決まり」のテーブルのとおり
//   （REVIEW_SHOP_MIXED・EMPTY・MANY は読むだけ。書くテストは1本ごとにクチコミの無い店 W1〜W9 を1つ使う。W4 を使う4本は順に流す。US5 の消すは W6〜W8）
// - 書く・上限のテストは、どれも uniqueGoogleSub の新しい人でログインする。合成の旧ユーザー（LEGACY_GOOGLE_SUB）は読むだけ（「自分」の印を見る）
// - 件数は書く前の数との差で確かめ、自分の行は本文に入れたテストごとに一意の合成の印で見分ける（CI のやり直しで同じ店に2回書いても崩れない）
// - Radix のシートは <main> の外に描かれる（portal）。シートの中は page.getByRole("dialog", …) から探す
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Cookie, Locator, Page, TestInfo } from "@playwright/test";

import { SYNTHETIC_REVIEWS, SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { ACTION_NOTICE_TEXTS, actionNotice } from "./helpers/action-notice";
import { deleteConfirm } from "./helpers/delete-confirm";
import { induceFailure, loginAs, waitForActionRoute } from "./helpers/error-notices";
import { LEGACY_GOOGLE_SUB, loginPageButton, loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";
import {
  LEGACY_REVIEW_IDS,
  REVIEW_ANONYMOUS_ONLY_AUTHOR_NAME,
  REVIEW_SHOP_EMPTY,
  REVIEW_SHOP_MANY,
  REVIEW_SHOP_MIXED,
  REVIEW_SHOP_W1,
  REVIEW_SHOP_W2,
  REVIEW_SHOP_W3,
  REVIEW_SHOP_W4,
  REVIEW_SHOP_W5,
  REVIEW_SHOP_W6,
  REVIEW_SHOP_W7,
  REVIEW_SHOP_W8,
  REVIEW_SHOP_W9,
  SYNTHETIC_GOOGLE_SUB_MARK,
  SYNTHETIC_REVIEW_IDS,
} from "./helpers/reviews";

type Texts = {
  heading: (n: number) => string;
  reviewsAction: (n: number) => string;
  empty: string;
  more: string;
  capped: string;
  anonymous: string;
  mine: string;
  loginPrompt: string;
  login: string;
  write: string;
  sheetTitle: string;
  body: string;
  displayNamed: (name: string) => string;
  displayAnonymous: string;
  submit: string;
  posted: string;
  limited: string;
  blank: string;
  tooLong: string;
  date: (dayJst: string) => string;
  actions: (date: string) => string;
  del: string;
  cancel: string;
  confirmDelete: string;
  destroyed: string;
};

const TEXTS: Record<Locale, Texts> = {
  ja: {
    heading: (n) => `クチコミ ${n}件`,
    reviewsAction: (n) => `クチコミ ${n}`,
    empty: "まだクチコミはありません",
    more: "もっと見る",
    capped: "新しい50件を表示しています",
    anonymous: "匿名",
    mine: "自分",
    loginPrompt: "ログインするとクチコミを書けます",
    login: "ログイン",
    write: "書く",
    sheetTitle: "クチコミを書く",
    body: "クチコミ",
    displayNamed: (name) => `ユーザー名で出す（${name}）`,
    displayAnonymous: "匿名で出す",
    submit: "投稿する",
    posted: "クチコミを投稿しました。",
    limited: "今日はもう書けません（1日10件まで）。明日またどうぞ。",
    blank: "クチコミを入力してください。",
    tooLong: "200文字以内で入力してください。",
    date: (d) => {
      const [y, m, day] = d.split("-").map(Number);
      return `${y}年${m}月${day}日`;
    },
    actions: (date) => `${date}の自分のクチコミの操作`,
    del: "削除",
    cancel: "キャンセル",
    confirmDelete: "このクチコミを削除しますか？",
    destroyed: "クチコミを削除しました。",
  },
  en: {
    heading: (n) => `Reviews ${n}`,
    reviewsAction: (n) => `Reviews ${n}`,
    empty: "No reviews yet",
    more: "Show more",
    capped: "Showing the newest 50",
    anonymous: "Anonymous",
    mine: "You",
    loginPrompt: "Log in to write a review",
    login: "Log in",
    write: "Write",
    sheetTitle: "Write a review",
    body: "Review",
    displayNamed: (name) => `Show my name (${name})`,
    displayAnonymous: "Post anonymously",
    submit: "Post",
    posted: "Review posted.",
    limited: "You've reached today's limit (10 reviews a day). Please try again tomorrow.",
    blank: "Please enter a review.",
    tooLong: "Please keep it within 200 characters.",
    date: (d) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" }).format(new Date(`${d}T00:00:00Z`)),
    actions: (date) => `Actions for your review on ${date}`,
    del: "Delete",
    cancel: "Cancel",
    confirmDelete: "Delete this review?",
    destroyed: "Review deleted.",
  },
};

const LOCALES: Locale[] = ["ja", "en"];
const SESSION_COOKIE = "__Host-session";

const shopOf = (id: number) => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!;
/** その店の合成のクチコミ（新しい順。番号の大きい順） */
const reviewsOf = (id: number) => SYNTHETIC_REVIEWS.filter((r) => r.izakayaId === id).sort((a, b) => b.id - a.id);

// ---- 画面の部品 --------------------------------------------------------------------------------

const main = (page: Page) => page.getByRole("main");
const sectionOf = (page: Page) => main(page).locator('section[aria-labelledby="reviews"]');
const headingOf = (page: Page) => sectionOf(page).getByRole("heading", { level: 2 });
const articlesOf = (page: Page) => sectionOf(page).getByRole("listitem").getByRole("article");
const moreOf = (page: Page, locale: Locale) => sectionOf(page).getByRole("button", { name: TEXTS[locale].more, exact: true });
const writeOf = (page: Page, locale: Locale) => sectionOf(page).getByRole("button", { name: TEXTS[locale].write, exact: true });
const sheetOf = (page: Page, locale: Locale) => page.getByRole("dialog", { name: TEXTS[locale].sheetTitle, exact: true });
const bodyOf = (page: Page, locale: Locale) => sheetOf(page, locale).getByRole("textbox", { name: TEXTS[locale].body, exact: true });
const anonymousRadioOf = (page: Page, locale: Locale) => sheetOf(page, locale).getByRole("radio", { name: TEXTS[locale].displayAnonymous, exact: true });
const namedRadioOf = (page: Page, locale: Locale, name: string) => sheetOf(page, locale).getByRole("radio", { name: TEXTS[locale].displayNamed(name), exact: true });
const submitOf = (page: Page, locale: Locale) => sheetOf(page, locale).getByRole("button", { name: TEXTS[locale].submit, exact: true });
const reviewsActionOf = (page: Page, locale: Locale, n: number) => main(page).getByRole("link", { name: TEXTS[locale].reviewsAction(n), exact: true });

/** 店の詳細を開き、画面が動き出すのを待つ */
async function openDetail(page: Page, locale: Locale, shopId: number): Promise<void> {
  await open(page, `/izakayas/${shopId}`, { locale });
  await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(shopOf(shopId).name);
  await waitForHydration(page);
}

/** 節の見出しの件数（「クチコミ 3件」の 3） */
async function headingCount(page: Page): Promise<number> {
  const text = (await headingOf(page).textContent()) ?? "";
  return Number(/([0-9]+)/.exec(text)![1]);
}

/** テストごとに一意の合成の印（本文に入れて自分の行を見分ける） */
function marker(testInfo: TestInfo, label: string): string {
  return `合成の印-${label}-${testInfo.retry}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 書くシートを開く（開いたシートを返す） */
async function openWriteSheet(page: Page, locale: Locale): Promise<Locator> {
  await writeOf(page, locale).click();
  const sheet = sheetOf(page, locale);
  await expect(sheet).toBeVisible();
  return sheet;
}

/** 書く口への POST（シートから送った要求）を数える */
function countReviewPosts(page: Page): { count: () => number; bodies: () => string[] } {
  const bodies: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname.startsWith("/izakaya_reviews")) bodies.push(request.postData() ?? "");
  });
  return { count: () => bodies.length, bodies: () => [...bodies] };
}

/** 送った要求の本文（multipart か urlencoded）から、request_id を取り出す */
function requestIdOf(postData: string): string | null {
  return /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/.exec(postData)?.[1] ?? null;
}

/** 旧ユーザー（読むだけ。名前を変えない）でログインする */
async function loginLegacy(page: Page, locale: Locale): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
  await open(page, "/", { locale });
  await loginViaNav(page, locale);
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

/** 数の前後に数字が続かない形で探す */
const numberPattern = (n: number) => new RegExp(`(?<![0-9])${n}(?![0-9])`);

/** 応答の文字に、合成データの一意の値（クチコミの番号・Google の ID の印・匿名だけを書く人の名前）と "mine" が無い（allowedIds は出てよい番号） */
function expectNoAuthorValues(text: string, allowedIds: readonly number[] = []): void {
  expect(text).not.toContain(SYNTHETIC_GOOGLE_SUB_MARK);
  expect(text).not.toContain(REVIEW_ANONYMOUS_ONLY_AUTHOR_NAME);
  for (const id of SYNTHETIC_REVIEW_IDS) {
    if (allowedIds.includes(id)) continue;
    expect(text, `クチコミの番号 ${id}`).not.toMatch(numberPattern(id));
  }
}

/**
 * 書く口へ直に送る（シートと同じ形の本文。Origin を付ける）。送り先は、画面の fetcher と同じ single fetch の action の URL（/izakaya_reviews.data）。
 * 応答の状態は action の値の状態（200・429 など）。ふつうの URL へ送ると、action の後に経路の loader（いつも 404）まで描くため
 */
async function postReview(page: Page, origin: string, shopId: number, body: string, requestId: string): Promise<APIResponse> {
  return page.request.post("/izakaya_reviews.data?locale=ja", {
    form: {
      "izakaya_review[izakaya_id]": String(shopId),
      "izakaya_review[body]": body,
      "izakaya_review[display]": "anonymous",
      "izakaya_review[request_id]": requestId,
      inline: "1",
    },
    headers: { Origin: origin },
    maxRedirects: 0,
  });
}

/** 日本時間の日付（YYYY-MM-DD） */
function jstDay(date: Date): string {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// ---- US3: クチコミを読む ----------------------------------------------------------------------

test.describe("クチコミを読む（US3）", () => {
  for (const locale of LOCALES) {
    const t = TEXTS[locale];

    test(`${locale}: 節に件数と新しい順の5件。名前・匿名・日付（場面 1・2）`, async ({ page }) => {
      const expected = reviewsOf(REVIEW_SHOP_MIXED);
      await openDetail(page, locale, REVIEW_SHOP_MIXED);
      await expect(headingOf(page)).toHaveText(t.heading(expected.length));
      await expect(reviewsActionOf(page, locale, expected.length)).toBeVisible();
      const articles = articlesOf(page);
      await expect(articles).toHaveCount(Math.min(5, expected.length));
      for (const [i, review] of expected.slice(0, 5).entries()) {
        const article = articles.nth(i);
        await expect(article).toContainText(review.body.split("\n")[0]!);
        await expect(article).toContainText(review.display === "anonymous" ? t.anonymous : review.displayName!);
        await expect(article.locator("time")).toHaveAttribute("datetime", review.dayJst);
        await expect(article.locator("time")).toHaveText(t.date(review.dayJst));
      }
    });
  }

  test("ja: クチコミの無い店は「まだクチコミはありません」と「クチコミ 0」（場面 3）", async ({ page }) => {
    await openDetail(page, "ja", REVIEW_SHOP_EMPTY);
    await expect(sectionOf(page).getByText(TEXTS.ja.empty, { exact: true })).toBeVisible();
    await expect(articlesOf(page)).toHaveCount(0);
    await expect(reviewsActionOf(page, "ja", 0)).toBeVisible();
    await expect(headingOf(page)).toHaveText(TEXTS.ja.heading(0));
  });

  test("ja: 51 件以上ある店で「もっと見る」が10件ずつ足し、足した最初のクチコミにフォーカス、50 件で止まって「新しい50件を表示しています」（場面 4）", async ({
    page,
  }) => {
    const total = reviewsOf(REVIEW_SHOP_MANY).length;
    expect(total).toBeGreaterThan(50);
    await openDetail(page, "ja", REVIEW_SHOP_MANY);
    await expect(headingOf(page)).toHaveText(TEXTS.ja.heading(total));
    await expect(articlesOf(page)).toHaveCount(5);
    await expect(sectionOf(page).getByText(TEXTS.ja.capped, { exact: true })).toHaveCount(0);
    for (const shown of [15, 25, 35, 45, 50]) {
      const before = await articlesOf(page).count();
      await moreOf(page, "ja").click();
      await expect(articlesOf(page)).toHaveCount(shown);
      await expect(articlesOf(page).nth(before)).toBeFocused();
    }
    await expect(moreOf(page, "ja")).toHaveCount(0);
    await expect(sectionOf(page).getByText(TEXTS.ja.capped, { exact: true })).toBeVisible();
    // 50 件目は、新しい順の 50 件目
    await expect(articlesOf(page).nth(49)).toContainText(reviewsOf(REVIEW_SHOP_MANY)[49]!.body);
  });

  test("ja: 改行と HTML のような文字は、文字のまま（要素にならない）で改行を保つ（場面 5）", async ({ page }) => {
    const tricky = reviewsOf(REVIEW_SHOP_MIXED).find((r) => r.body.includes("<b>"))!;
    await openDetail(page, "ja", REVIEW_SHOP_MIXED);
    const article = articlesOf(page).filter({ hasText: "太字にしない" });
    await expect(article).toHaveCount(1);
    await expect(article.locator("b")).toHaveCount(0);
    await expect(article.locator("script")).toHaveCount(0);
    const text = await article.locator("p").last().innerText();
    expect(text).toContain("<b>太字にしない</b>");
    expect(text).toContain("\n");
    expect(tricky.body).toContain("\n");
  });

  for (const locale of LOCALES) {
    test(`${locale}: 詳細の HTML と .data に、合成データの書いた人の値と "mine" が無い（ログインしていない・他人としてログイン。SC-004）`, async ({
      page,
      browser,
      baseURL,
    }, testInfo) => {
      // ログインしていない（Cookie の無い context）
      const anonymous = await newContextWith(browser, baseURL!, [], true);
      try {
        const html = await (await anonymous.request.get(`/izakayas/${REVIEW_SHOP_MIXED}?locale=${locale}`)).text();
        const data = await (await anonymous.request.get(`/izakayas/${REVIEW_SHOP_MIXED}.data?locale=${locale}`)).text();
        for (const text of [html, data]) {
          expectNoAuthorValues(text);
          expect(text).not.toContain('"mine"');
        }
      } finally {
        await anonymous.close();
      }
      // 他人（新しい人）としてログイン
      await loginAs(page, locale, uniqueGoogleSub(testInfo), "合成のクチコミを読む人");
      const html = await (await page.request.get(`/izakayas/${REVIEW_SHOP_MIXED}?locale=${locale}`)).text();
      const data = await (await page.request.get(`/izakayas/${REVIEW_SHOP_MIXED}.data?locale=${locale}`)).text();
      for (const text of [html, data]) {
        expectNoAuthorValues(text);
        expect(text).not.toContain('"mine"');
      }
    });
  }

  test("ja: 旧ユーザーとして見たときは、その人の合成のクチコミの番号だけがあり、「自分」の印が付く", async ({ page }) => {
    await loginLegacy(page, "ja");
    const data = await (await page.request.get(`/izakayas/${REVIEW_SHOP_MIXED}.data?locale=ja`)).text();
    expectNoAuthorValues(data, LEGACY_REVIEW_IDS);
    for (const id of LEGACY_REVIEW_IDS) expect(data).toMatch(numberPattern(id));
    await openDetail(page, "ja", REVIEW_SHOP_MIXED);
    const legacyBodies = SYNTHETIC_REVIEWS.filter((r) => LEGACY_REVIEW_IDS.includes(r.id)).map((r) => r.body);
    for (const body of legacyBodies) {
      const article = articlesOf(page).filter({ hasText: body });
      if ((await article.count()) === 0) continue; // 5 件目より後は「もっと見る」の後
      await expect(article.getByText(TEXTS.ja.mine, { exact: true })).toBeVisible();
    }
    // ほかの人のクチコミには「自分」の印が無い
    const others = articlesOf(page).filter({ hasNotText: TEXTS.ja.mine });
    expect(await others.count()).toBeGreaterThan(0);
  });

  test("ja: JavaScript を切った文脈で、51 件以上の店の節に 50 件が全部見え、「もっと見る」が無く、「新しい50件を表示しています」が見える（U4）", async ({
    browser,
    baseURL,
  }) => {
    const context = await newContextWith(browser, baseURL!, [], false);
    try {
      const plain = await context.newPage();
      await plain.goto(`/izakayas/${REVIEW_SHOP_MANY}?locale=ja`);
      await expect(articlesOf(plain)).toHaveCount(50);
      for (let i = 0; i < 50; i += 7) await expect(articlesOf(plain).nth(i)).toBeVisible();
      await expect(articlesOf(plain).nth(49)).toBeVisible();
      await expect(moreOf(plain, "ja")).toHaveCount(0);
      await expect(sectionOf(plain).getByText(TEXTS.ja.capped, { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });
});

// ---- US4: クチコミを書く ----------------------------------------------------------------------

test.describe("クチコミを書く（US4）", () => {
  // 1本の中で ja・en を順に確かめる（同じ店 REVIEW_SHOP_W1 を並べて使うと、件数の差が揺れるため。US5 の場面 1 と同じ。E1）
  test("ja・en: 匿名で投稿 → 閉じて帯、一番上に「匿名」と「自分」、件数が1つ増える。もう一度書くと匿名に戻っていて、名前でも書ける（場面 1・2）", async ({
    page,
  }, testInfo) => {
    const name = "合成の書く人";
    await loginAs(page, "ja", uniqueGoogleSub(testInfo), name);
    for (const locale of LOCALES) {
      const t = TEXTS[locale];
      await openDetail(page, locale, REVIEW_SHOP_W1);
      await waitForActionRoute(page, "routes/izakaya-reviews");
      const url = page.url();
      const before = await headingCount(page);
      await markPhotoWidget(page);

      const sheet = await openWriteSheet(page, locale);
      // 開いたときはシートそのものにフォーカスし、本文の欄にはフォーカスしない（iPhone でキーボードが勝手に開かないように。2026-12-23 Nao）
      await expect(sheet).toBeFocused();
      await expect(bodyOf(page, locale)).not.toBeFocused();
      await expect(anonymousRadioOf(page, locale)).toBeChecked();
      const first = marker(testInfo, `匿名-${locale}`);
      await bodyOf(page, locale).fill(first);
      await submitOf(page, locale).click();
      await expect(sheet).toHaveCount(0);
      const status = actionNotice(page).getByRole("status");
      await expect(status).toContainText(t.posted);
      // 成功の帯は aria-hidden の祖先の中に無い（閉じ終えてから出す。A1）
      expect(await status.evaluate((el) => el.closest('[aria-hidden="true"]') === null)).toBe(true);
      await expect(writeOf(page, locale)).toBeFocused();
      expect(page.url()).toBe(url);
      await expect(headingOf(page)).toHaveText(t.heading(before + 1));
      await expect(reviewsActionOf(page, locale, before + 1)).toBeVisible();
      const top = articlesOf(page).first();
      await expect(top).toContainText(first);
      await expect(top).toContainText(t.anonymous);
      await expect(top.getByText(t.mine, { exact: true })).toBeVisible();
      // loader を読み直しても、写真の部品は作り直されない（T065）
      await expectPhotoWidgetKept(page);

      // もう一度: 空の欄・匿名に戻っている → 名前で出す
      await openWriteSheet(page, locale);
      await expect(bodyOf(page, locale)).toHaveValue("");
      await expect(anonymousRadioOf(page, locale)).toBeChecked();
      const second = marker(testInfo, `名前-${locale}`);
      await bodyOf(page, locale).fill(second);
      await namedRadioOf(page, locale, name).check();
      await submitOf(page, locale).click();
      await expect(sheetOf(page, locale)).toHaveCount(0);
      await expect(headingOf(page)).toHaveText(t.heading(before + 2));
      const newest = articlesOf(page).first();
      await expect(newest).toContainText(second);
      await expect(newest).toContainText(name);
      await expect(newest.getByText(t.mine, { exact: true })).toBeVisible();
    }
  });

  test("ja: 空・空白だけ・201 文字は送らずに欄の下に理由、欄にフォーカス、入れた文字が残る。画面の高さを縮めても「投稿する」に届く（場面 3・M1）", async ({
    page,
  }, testInfo) => {
    const t = TEXTS.ja;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成の書く人");
    await openDetail(page, "ja", REVIEW_SHOP_W2);
    const posts = countReviewPosts(page);
    await openWriteSheet(page, "ja");
    for (const [value, message] of [
      ["", t.blank],
      ["  \n　 ", t.blank],
      ["あ".repeat(201), t.tooLong],
    ] as const) {
      await bodyOf(page, "ja").fill(value);
      await submitOf(page, "ja").click();
      await expect(sheetOf(page, "ja").getByText(message, { exact: true })).toBeVisible();
      await expect(bodyOf(page, "ja")).toBeFocused();
      await expect(bodyOf(page, "ja")).toHaveAttribute("aria-invalid", "true");
      await expect(bodyOf(page, "ja")).toHaveValue(value);
    }
    expect(posts.count()).toBe(0);

    // 画面の高さを縮める（キーボードが出たときの代わり）。シートの中を送ると「投稿する」が画面の中に入って押せる
    await bodyOf(page, "ja").fill("");
    await page.setViewportSize({ width: 390, height: 400 });
    await submitOf(page, "ja").scrollIntoViewIfNeeded();
    await expect(submitOf(page, "ja")).toBeInViewport();
    await expect(submitOf(page, "ja")).toBeEnabled();
  });

  test("ja: ログインしていない人は「ログインするとクチコミを書けます」→「ログイン」→ ログインの後は同じ店の詳細（場面 4）", async ({ page }, testInfo) => {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のログインする人" });
    await openDetail(page, "ja", REVIEW_SHOP_EMPTY);
    await expect(sectionOf(page).getByText(TEXTS.ja.loginPrompt, { exact: true })).toBeVisible();
    await expect(writeOf(page, "ja")).toHaveCount(0);
    const login = sectionOf(page).getByRole("link", { name: TEXTS.ja.login, exact: true });
    await expect(login).toHaveAttribute("href", `/login?locale=ja&return_to=${encodeURIComponent(`/izakayas/${REVIEW_SHOP_EMPTY}?locale=ja`)}`);
    await login.click();
    await expect(page).toHaveURL((url) => url.pathname === "/login");
    await waitForHydration(page);
    await loginPageButton(page, "ja").click();
    await expect(page).toHaveURL((url) => url.pathname === `/izakayas/${REVIEW_SHOP_EMPTY}` && url.searchParams.get("locale") === "ja");
    await waitForHydration(page);
    await expect(writeOf(page, "ja")).toBeEnabled();
  });

  test("ja: 上限: 口へ10件送った後、シートから11件目を書くと、シートの中に上限の知らせ、入れた文字が残る（場面 5）", async ({ page, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成の上限の人");
    const origin = new URL(baseURL!).origin;
    // 10 件と 11 件目が同じ日本時間の日付になるまでやり直す（UTC の 15 時をまたいだら 10 件から送り直す。E1）
    for (let attempt = 0; attempt < 2; attempt++) {
      const day = jstDay(new Date());
      for (let i = 0; i < 10; i++) {
        const response = await postReview(page, origin, REVIEW_SHOP_W3, `${marker(testInfo, `上限${i}`)}`, crypto.randomUUID());
        expect(response.status(), `${i + 1} 件目`).toBe(200);
      }
      if (jstDay(new Date()) === day) break;
    }
    await openDetail(page, "ja", REVIEW_SHOP_W3);
    await waitForActionRoute(page, "routes/izakaya-reviews");
    const before = await headingCount(page);
    const sheet = await openWriteSheet(page, "ja");
    const text = marker(testInfo, "11件目");
    await bodyOf(page, "ja").fill(text);
    await submitOf(page, "ja").click();
    const inline = sheet.getByTestId("inline-action-notice");
    await expect(inline.getByRole("alert")).toContainText(TEXTS.ja.limited);
    await expect(sheet).toBeVisible();
    await expect(bodyOf(page, "ja")).toHaveValue(text);
    expect((await inline.boundingBox())!.y).toBeLessThan((await submitOf(page, "ja").boundingBox())!.y);
    await page.keyboard.press("Escape");
    await expect(headingOf(page)).toHaveText(TEXTS.ja.heading(before));
  });

  // 同じ店 REVIEW_SHOP_W4 を使う4本（network・server・U6・ログイン切れ）は、並べて流さずに順に流す（件数の差が揺れるため。店は増やさない。
  // 居酒屋一覧の件数のテストを変えないため。E1）。件数は前との差、自分の行は本文の一意の印で確かめる
  test.describe("同じ店に書く失敗の場面（順に流す）", () => {
    test.describe.configure({ mode: "serial" });

    for (const failure of ["network", "server"] as const) {
      test(`ja: ${failure}: 失敗するとシートは開いたまま知らせ、入れた文字が残る。もう一度押すと同じ request_id で1件だけ（場面 6）`, async ({ page }, testInfo) => {
        const n = ACTION_NOTICE_TEXTS.ja;
        await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成の失敗の人");
        await openDetail(page, "ja", REVIEW_SHOP_W4);
        await waitForActionRoute(page, "routes/izakaya-reviews");
        const before = await headingCount(page);
        const posts = countReviewPosts(page);
        const sheet = await openWriteSheet(page, "ja");
        const text = marker(testInfo, failure);
        await bodyOf(page, "ja").fill(text);
        const restore = await induceFailure(page, failure, (target) => target.pathname.startsWith("/izakaya_reviews"));
        await submitOf(page, "ja").click();
        const inline = sheet.getByTestId("inline-action-notice");
        await expect(inline.getByRole("alert")).toContainText(failure === "network" ? n.network : n.server);
        await expect(sheet).toBeVisible();
        await expect(bodyOf(page, "ja")).toHaveValue(text);
        await restore();
        await submitOf(page, "ja").click();
        await expect(sheet).toHaveCount(0);
        await expect(actionNotice(page).getByRole("status")).toContainText(TEXTS.ja.posted);
        await expect(headingOf(page)).toHaveText(TEXTS.ja.heading(before + 1));
        await expect(articlesOf(page).filter({ hasText: text })).toHaveCount(1);
        // 送り直しは同じ request_id（サーバーの失敗では1回目も届いている）
        const ids = posts.bodies().map(requestIdOf).filter((id): id is string => id !== null);
        expect(new Set(ids).size).toBe(1);
      });
    }

    test("ja: 通信の失敗の後に本文を直してから押すと、新しい request_id で送られる（U6）", async ({ page }, testInfo) => {
      await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成の直す人");
      await openDetail(page, "ja", REVIEW_SHOP_W4);
      await waitForActionRoute(page, "routes/izakaya-reviews");
      const posts = countReviewPosts(page);
      const sheet = await openWriteSheet(page, "ja");
      await bodyOf(page, "ja").fill(marker(testInfo, "直す前"));
      const restore = await induceFailure(page, "server", (target) => target.pathname.startsWith("/izakaya_reviews"));
      await submitOf(page, "ja").click();
      await expect(sheet.getByTestId("inline-action-notice").getByRole("alert")).toBeVisible();
      await restore();
      const fixed = marker(testInfo, "直した後");
      await bodyOf(page, "ja").fill(fixed);
      await submitOf(page, "ja").click();
      await expect(sheet).toHaveCount(0);
      const ids = posts.bodies().map(requestIdOf);
      expect(ids).toHaveLength(2);
      expect(ids[0]).not.toBe(ids[1]);
      await expect(articlesOf(page).first()).toContainText(fixed);
    });

    test("ja: ログインが切れていると、シートは開いたまま知らせとログインのボタン、入れた文字が残る（場面 6）", async ({ page }, testInfo) => {
      const n = ACTION_NOTICE_TEXTS.ja;
      await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成のログイン切れの人");
      await openDetail(page, "ja", REVIEW_SHOP_W4);
      await waitForActionRoute(page, "routes/izakaya-reviews");
      const url = new URL(page.url());
      const sheet = await openWriteSheet(page, "ja");
      const text = marker(testInfo, "ログイン切れ");
      await bodyOf(page, "ja").fill(text);
      await page.context().clearCookies();
      await submitOf(page, "ja").click();
      const inline = sheet.getByTestId("inline-action-notice");
      await expect(inline.getByRole("alert")).toContainText(n.sessionExpired);
      await expect(inline.getByRole("link", { name: n.login, exact: true })).toHaveAttribute(
        "href",
        `/login?locale=ja&return_to=${encodeURIComponent(url.pathname + url.search)}`,
      );
      await expect(bodyOf(page, "ja")).toHaveValue(text);
      expect(page.url()).toBe(url.href);
    });
  });

  test("ja: 失敗の後に閉じて開き直すと書きかけ（本文と名前の出し方）が戻る。送っている途中で閉じても結果は帯に出て、節の一番上に出る（U2）", async ({
    page,
  }, testInfo) => {
    const name = "合成の書きかけの人";
    await loginAs(page, "ja", uniqueGoogleSub(testInfo), name);
    await openDetail(page, "ja", REVIEW_SHOP_W9);
    await waitForActionRoute(page, "routes/izakaya-reviews");
    const sheet = await openWriteSheet(page, "ja");
    const draft = marker(testInfo, "書きかけ");
    await bodyOf(page, "ja").fill(draft);
    await namedRadioOf(page, "ja", name).check();
    const restore = await induceFailure(page, "server", (target) => target.pathname.startsWith("/izakaya_reviews"));
    await submitOf(page, "ja").click();
    await expect(sheet.getByTestId("inline-action-notice").getByRole("alert")).toBeVisible();
    await restore();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await openWriteSheet(page, "ja");
    await expect(bodyOf(page, "ja")).toHaveValue(draft);
    await expect(namedRadioOf(page, "ja", name)).toBeChecked();

    // 応答を遅らせて、送った後すぐに Esc で閉じる
    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname.startsWith("/izakaya_reviews"),
      async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        await released;
        return route.continue();
      },
    );
    await submitOf(page, "ja").click();
    await page.keyboard.press("Escape");
    await expect(sheetOf(page, "ja")).toHaveCount(0);
    release();
    await expect(actionNotice(page).getByRole("status")).toContainText(TEXTS.ja.posted);
    await expect(articlesOf(page).first()).toContainText(draft);
    // 成功の後は書きかけが空・匿名に戻る
    await openWriteSheet(page, "ja");
    await expect(bodyOf(page, "ja")).toHaveValue("");
    await expect(anonymousRadioOf(page, "ja")).toBeChecked();
  });

  test("ja: 二重押し（「投稿する」を続けて押す）でも1件だけ", async ({ page }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成の二重押しの人");
    await openDetail(page, "ja", REVIEW_SHOP_W5);
    await waitForActionRoute(page, "routes/izakaya-reviews");
    const before = await headingCount(page);
    await openWriteSheet(page, "ja");
    const text = marker(testInfo, "二重押し");
    await bodyOf(page, "ja").fill(text);
    await submitOf(page, "ja").dblclick();
    await expect(sheetOf(page, "ja")).toHaveCount(0);
    await expect(headingOf(page)).toHaveText(TEXTS.ja.heading(before + 1));
    await expect(articlesOf(page).filter({ hasText: text })).toHaveCount(1);
  });

  test("ja: JavaScript を切った文脈（ログイン中）で、節が読めて「書く」は disabled、書くフォームの枠が無い（S-01 の B）", async ({ page, browser, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成の JavaScript なしの人");
    const cookies = await page.context().cookies();
    expect(cookies.some((cookie) => cookie.name === SESSION_COOKIE)).toBe(true);
    const context = await newContextWith(browser, baseURL!, cookies, false);
    try {
      const plain = await context.newPage();
      await plain.goto(`/izakayas/${REVIEW_SHOP_MIXED}?locale=ja`);
      await expect(articlesOf(plain)).toHaveCount(reviewsOf(REVIEW_SHOP_MIXED).length);
      await expect(writeOf(plain, "ja")).toBeDisabled();
      await expect(plain.locator("textarea")).toHaveCount(0);
      await expect(plain.locator("#review-write")).toHaveCount(0);
      await expect(sectionOf(plain).getByText(TEXTS.ja.loginPrompt, { exact: true })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("ja: 書いた口の応答の文字に、合成データの一意の値が無い（SC-004）", async ({ page, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成の口の人");
    const origin = new URL(baseURL!).origin;
    const response = await postReview(page, origin, REVIEW_SHOP_W5, marker(testInfo, "口"), crypto.randomUUID());
    expect(response.status()).toBe(200);
    expectNoAuthorValues(await response.text());
  });
});

// ---- US5: 自分のクチコミを消す ----------------------------------------------------------------

/** そのクチコミ（本文の一意の印）の <article> */
const articleWith = (page: Page, text: string) => articlesOf(page).filter({ hasText: text });
/** クチコミの「…」（<details> の <summary>） */
const menuOf = (article: Locator) => article.locator("summary");

/** 「…」を開いて、開いたことを確かめる */
async function openReviewMenu(article: Locator): Promise<void> {
  const details = article.locator("details");
  if ((await details.getAttribute("open")) !== null) return;
  await menuOf(article).click();
  await expect(details).toHaveAttribute("open", "");
}

/** 自分のクチコミの「削除」のフォームの送り先から、クチコミの番号を取り出す（本人の画面にだけある） */
async function reviewIdOf(article: Locator): Promise<number> {
  const action = (await article.locator("form").getAttribute("action"))!;
  const match = /^\/izakaya_reviews\/([0-9]+)\?locale=(ja|en)$/.exec(action);
  expect(match, action).not.toBeNull();
  return Number(match![1]);
}

/** 消す口へ直に送る（画面と同じ形。single fetch の action の URL へ。応答の状態は action の値の状態） */
/**
 * 写真の部品（gmp-place-details）が作られるのを待って印を付ける（T065。plan.md の Constraints「書いた・消した後の読み直しで写真の部品は作り直されない」）。
 * 作り直されると印は消える。e2e/izakayas.spec.ts の一覧の印と同じやり方
 */
async function markPhotoWidget(page: Page): Promise<void> {
  await expect(page.locator("gmp-place-details")).toHaveCount(1);
  await page.locator("gmp-place-details").evaluate((element) => {
    (element as unknown as { __mark?: number }).__mark = 1;
  });
}

/** 写真の部品が1つのままで、印が残っている（作り直されていない） */
async function expectPhotoWidgetKept(page: Page): Promise<void> {
  await expect(page.locator("gmp-place-details")).toHaveCount(1);
  expect(await page.locator("gmp-place-details").evaluate((element) => (element as unknown as { __mark?: number }).__mark)).toBe(1);
}

async function deleteReview(request: APIRequestContext, origin: string, id: number): Promise<APIResponse> {
  return request.delete(`/izakaya_reviews/${id}.data?locale=ja`, { form: { inline: "1" }, headers: { Origin: origin }, maxRedirects: 0 });
}

/** 別の文脈で、新しい人としてログインしたページ（外部への通信は止める） */
async function otherPerson(browser: Browser, baseURL: string, locale: Locale, googleSub: string, name: string): Promise<{ page: Page; context: BrowserContext }> {
  const context = await newContextWith(browser, baseURL, [], true);
  const page = await context.newPage();
  await loginAs(page, locale, googleSub, name);
  return { page, context };
}

test.describe("自分のクチコミを消す（US5）", () => {
  // 1本の中で ja・en を順に確かめる（同じ店 REVIEW_SHOP_W6 を並べて使うと、件数の差が揺れるため。E1）
  test("ja・en: 「…」→「削除」→ 確認（開いたときは「キャンセル」）→「削除」で帯、消えて件数が1つ減り、節の見出しにフォーカス、URL は変わらない。「…」は Esc で閉じる（場面 1）", async ({
    page,
    baseURL,
  }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成の消す人");
    for (const locale of LOCALES) {
      const t = TEXTS[locale];
      const text = marker(testInfo, `消す-${locale}`);
      expect((await postReview(page, new URL(baseURL!).origin, REVIEW_SHOP_W6, text, crypto.randomUUID())).status()).toBe(200);
      await openDetail(page, locale, REVIEW_SHOP_W6);
      await waitForActionRoute(page, "routes/izakaya-review");
      const url = page.url();
      const before = await headingCount(page);
      await markPhotoWidget(page);
      const article = articleWith(page, text);
      await expect(article).toHaveCount(1);
      await expect(article.getByText(t.mine, { exact: true })).toBeVisible();
      const day = (await article.locator("time").getAttribute("datetime"))!;
      const menu = menuOf(article);
      await expect(menu).toHaveAccessibleName(t.actions(t.date(day)));
      const box = (await menu.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      // 「削除」の読み上げの名前は「削除」＋「{日付}の自分のクチコミの操作」。閉じているときは読み上げにも出ない
      const delName = `${t.del} ${t.actions(t.date(day))}`;
      await expect(article.getByRole("button", { name: delName, exact: true })).toHaveCount(0);

      // 「…」を開いて Esc で閉じると、「…」にフォーカスが戻る
      await openReviewMenu(article);
      const del = article.getByRole("button", { name: delName, exact: true });
      await expect(del).toBeVisible();
      await del.focus();
      await page.keyboard.press("Escape");
      await expect(article.locator("details")).not.toHaveAttribute("open", /.*/);
      await expect(menu).toBeFocused();

      // 「削除」→ 確認（キャンセルなら残る）
      await openReviewMenu(article);
      await del.click();
      const dialog = deleteConfirm(page);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("heading")).toHaveText(t.confirmDelete);
      await expect(dialog.getByRole("button", { name: t.cancel, exact: true })).toBeFocused();
      await dialog.getByRole("button", { name: t.cancel, exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(article).toHaveCount(1);

      // 「削除」→ 確認の「削除」
      await del.click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: t.del, exact: true }).click();
      await expect(page.getByRole("status").filter({ hasText: t.destroyed })).toBeVisible();
      await expect(articleWith(page, text)).toHaveCount(0);
      await expect(headingOf(page)).toHaveText(t.heading(before - 1));
      await expect(reviewsActionOf(page, locale, before - 1)).toBeVisible();
      await expect(headingOf(page)).toBeFocused();
      expect(page.url()).toBe(url);
      // loader を読み直しても、写真の部品は作り直されない（T065）
      await expectPhotoWidgetKept(page);
    }
  });

  test("ja: 別の新しい人とログインしていない人には「自分」も「…」も無く、DELETE は別の人は 404・ログインしていない人は 401 で消えない（場面 2）", async ({
    page,
    browser,
    baseURL,
  }, testInfo) => {
    const origin = new URL(baseURL!).origin;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成の書いた人");
    const text = marker(testInfo, "他人には消せない");
    expect((await postReview(page, origin, REVIEW_SHOP_W7, text, crypto.randomUUID())).status()).toBe(200);
    await openDetail(page, "ja", REVIEW_SHOP_W7);
    const id = await reviewIdOf(articleWith(page, text));

    // 別の新しい人
    const other = await otherPerson(browser, baseURL!, "ja", `${uniqueGoogleSub(testInfo)}-b`.slice(0, 64), "合成の別の人");
    try {
      await openDetail(other.page, "ja", REVIEW_SHOP_W7);
      const seen = articleWith(other.page, text);
      await expect(seen).toHaveCount(1);
      await expect(seen.getByText(TEXTS.ja.mine, { exact: true })).toHaveCount(0);
      await expect(seen.locator("summary")).toHaveCount(0);
      await expect(seen.locator("form")).toHaveCount(0);
      const response = await deleteReview(other.page.request, origin, id);
      expect(response.status()).toBe(404);
      expectNoAuthorValues(await response.text());
    } finally {
      await other.context.close();
    }

    // ログインしていない人
    const anonymous = await newContextWith(browser, baseURL!, [], true);
    try {
      const plain = await anonymous.newPage();
      await openDetail(plain, "ja", REVIEW_SHOP_W7);
      const seen = articleWith(plain, text);
      await expect(seen).toHaveCount(1);
      await expect(seen.getByText(TEXTS.ja.mine, { exact: true })).toHaveCount(0);
      await expect(seen.locator("summary")).toHaveCount(0);
      expect((await deleteReview(anonymous.request, origin, id)).status()).toBe(401);
    } finally {
      await anonymous.close();
    }

    // 書いた人の画面では消えていない
    await page.reload();
    await waitForHydration(page);
    await expect(articleWith(page, text)).toHaveCount(1);
  });

  test("ja: 匿名で書いた本人には「自分」と「…」が出て、ほかの人の画面と .data には本人の印もクチコミの番号も request_id も無い。旧ユーザーの合成のクチコミにも「…」（場面 3）", async ({
    page,
    browser,
    baseURL,
  }, testInfo) => {
    const origin = new URL(baseURL!).origin;
    await loginAs(page, "ja", uniqueGoogleSub(testInfo), "合成の匿名の本人");
    const text = marker(testInfo, "匿名の本人");
    const requestId = crypto.randomUUID();
    expect((await postReview(page, origin, REVIEW_SHOP_W8, text, requestId)).status()).toBe(200);
    await openDetail(page, "ja", REVIEW_SHOP_W8);
    const own = articleWith(page, text);
    await expect(own).toContainText(TEXTS.ja.anonymous);
    await expect(own.getByText(TEXTS.ja.mine, { exact: true })).toBeVisible();
    await expect(menuOf(own)).toHaveCount(1);
    const id = await reviewIdOf(own);

    const other = await otherPerson(browser, baseURL!, "ja", `${uniqueGoogleSub(testInfo)}-b`.slice(0, 64), "合成のほかの人");
    try {
      await openDetail(other.page, "ja", REVIEW_SHOP_W8);
      const seen = articleWith(other.page, text);
      await expect(seen).toContainText(TEXTS.ja.anonymous);
      await expect(seen.getByText(TEXTS.ja.mine, { exact: true })).toHaveCount(0);
      await expect(seen.locator("summary")).toHaveCount(0);
      const html = await (await other.page.request.get(`/izakayas/${REVIEW_SHOP_W8}?locale=ja`)).text();
      const data = await (await other.page.request.get(`/izakayas/${REVIEW_SHOP_W8}.data?locale=ja`)).text();
      for (const body of [html, data]) {
        expect(body).toContain(text);
        expect(body).not.toContain('"mine"');
        expect(body).not.toContain(requestId);
        expect(body).not.toMatch(numberPattern(id));
        expect(body).not.toContain(`/izakaya_reviews/${id}`);
        expectNoAuthorValues(body);
      }
    } finally {
      await other.context.close();
    }

    // 旧ユーザー（読むだけ。消さない）: 合成の自分のクチコミに「自分」と「…」
    const legacy = await newContextWith(browser, baseURL!, [], true);
    try {
      const legacyPage = await legacy.newPage();
      await setE2eLogin(legacyPage, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
      await open(legacyPage, "/", { locale: "ja" });
      await loginViaNav(legacyPage, "ja");
      await openDetail(legacyPage, "ja", REVIEW_SHOP_MIXED);
      const legacyBodies = SYNTHETIC_REVIEWS.filter((r) => LEGACY_REVIEW_IDS.includes(r.id)).map((r) => r.body.split("\n")[0]!);
      let checked = 0;
      for (const body of legacyBodies) {
        const article = articleWith(legacyPage, body);
        if ((await article.count()) === 0) continue; // 5 件目より後は「もっと見る」の後
        await expect(article.getByText(TEXTS.ja.mine, { exact: true })).toBeVisible();
        await expect(menuOf(article)).toHaveCount(1);
        checked += 1;
      }
      expect(checked).toBeGreaterThan(0);
    } finally {
      await legacy.close();
    }
  });
});
