// 旅程表の店の並べ替えと外す（specs/005-plans の spec.md の US3、quickstart.md の 3、contracts/http.md の R18・R19、contracts/screens.md の「共通」「詳細」の並べ替え、
// research.md S-01・S-02・S-03・R-05・R-06・R-13、tasks.md T037）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）だけを使う。店名は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET から読む
// - 合成のユーザー1（LEGACY_GOOGLE_SUB）の旅程表は変えない。旅程表を作る・並べ替えるテストは、uniqueGoogleSub の新しい人でログインして、その人の旅程表に店を足してから使う
// - Google の地図・写真の部品の通信先への要求は、e2e/fixtures.ts が止めて、起きたらテストを失敗にする
// - Playwright の request で GET・HEAD 以外を送るときは、Origin（サイトのオリジン）を付ける（付けないと入口の CSRF の確かめで 403。F3）
// - ドラッグのテストは、画面を細くして（1 列）、すべてのカードが見える高さにする（自動のスクロールに頼らない）
// - 写真の部品の付け直しの回数（research.md R-13）を数えるテストは、F17（specs/017-plan-card-plain）で、部品を作らないことの確かめに替えた
import type { Locator, Page, Route } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { ACTION_NOTICE_TEXTS, actionNotice } from "./helpers/action-notice";
import { loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";
import { acceptDeleteConfirmations, answerDeleteConfirm } from "./helpers/delete-confirm";

type Texts = {
  login: string;
  mypage: string;
  up: string;
  down: string;
  del: string;
  unavailable: string;
  name: string;
  submit: string;
  removed: string;
  reorderFailed: string;
  /** `plans.show.position` の `{n}` を埋めたもの */
  position: (n: number) => string;
  /** `plans.show.moved` の `{name}`・`{n}` を埋めたもの */
  moved: (name: string, n: number) => string;
  description: string;
};

const TEXTS: Record<Locale, Texts> = {
  ja: {
    login: "Googleログイン",
    mypage: "マイページ",
    up: "上へ",
    down: "下へ",
    del: "削除",
    unavailable: "今は見られない店",
    name: "旅程タイトル",
    submit: "作成",
    removed: "旅程表から削除しました。",
    reorderFailed: "並び順を保存できませんでした。元の順に戻しました。",
    position: (n) => `${n} 番目`,
    moved: (name, n) => `${name}を ${n} 番目に動かしました`,
    description: "カードをつかんで、行きたい順に動かせます（スマホは長押し）",
  },
  en: {
    login: "Google Login",
    mypage: "My Page",
    up: "Move up",
    down: "Move down",
    del: "Delete",
    unavailable: "Currently unavailable",
    name: "Plan Title",
    submit: "Create",
    removed: "Removed from the itinerary.",
    reorderFailed: "Could not save the order. The previous order has been restored.",
    position: (n) => `No. ${n}`,
    moved: (name, n) => `Moved ${name} to position ${n}`,
    description: "Grab a card and drag it into the order you want to visit (on a phone, press and hold first).",
  },
};

const LOCALES: Locale[] = ["ja", "en"];

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
/** 載せている店（合成データの店 1・2・4・5）。並べた順がそのまま A・B・C・D */
const SHOPS = [1, 2, 4, 5];
const NAMES = SHOPS.map(nameOf);
const [A, B, C, D] = NAMES as [string, string, string, string];

/** 合成のユーザー2の公開中の旅程表（他人の旅程表。読むだけ） */
const OTHER_PUBLIC_PLAN = SYNTHETIC_SEED_DATASET.plans.find((p) => p.userId === 2 && p.isPublic)!;

// ---- 画面の部品 --------------------------------------------------------------------------------

const main = (page: Page) => page.getByRole("main");
const cardOf = (page: Page, name: string) => main(page).getByRole("article", { name, exact: true });

/** 詳細の店のカードの見出し（並べた順） */
async function itemNames(page: Page): Promise<string[]> {
  await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
  return (await main(page).getByRole("article").getByRole("heading", { level: 2 }).allTextContents()).map((text) => text.trim());
}

/** ボタン（「上へ」「下へ」「削除」）。読み上げの名前は「ボタンの文字 + 店名 + n 番目」 */
const buttonOf = (page: Page, locale: Locale, label: "up" | "down" | "del", name: string, position: number): Locator =>
  main(page).getByRole("button", { name: `${TEXTS[locale][label]} ${name} ${TEXTS[locale].position(position)}`, exact: true });

/** カードの削除の行の番号（削除のフォームの action から読む。並べた順） */
async function itemIds(page: Page): Promise<number[]> {
  await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
  return main(page)
    .locator("form[action^='/izakaya_plans/']")
    .evaluateAll((forms) => forms.map((form) => Number(new URL((form as HTMLFormElement).action).pathname.split("/").at(-1))));
}

/** ナビの「ログイン」→ /login のボタンから、一意の googleSub でログインする。ログイン中のナビになるまで待つ（F9。specs/009-design-refresh の tasks.md T013a） */
async function loginAs(page: Page, locale: Locale, googleSub: string): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name: "合成の旅程表利用者" });
  await open(page, "/", { locale });
  await loginViaNav(page, locale);
}

/** 旅程表を作って番号を返す（新しい人でログインした後に使う） */
async function createPlan(page: Page, locale: Locale, name: string): Promise<number> {
  await open(page, "/plans/new", { locale });
  await waitForHydration(page);
  await page.getByLabel(TEXTS[locale].name, { exact: true }).fill(name);
  await page.getByRole("button", { name: TEXTS[locale].submit, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
  return Number(new URL(page.url()).pathname.split("/").at(-1));
}

/** 要求で店を足す（居酒屋一覧のフォームと同じ要求） */
async function addShops(page: Page, baseURL: string, planId: number, shops: number[]): Promise<void> {
  for (const shop of shops) {
    const response = await page.request.post("/izakaya_plans?locale=ja", {
      form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": String(shop) },
      headers: { Origin: baseURL },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(303);
    expect(response.headers()["location"]).toBe(`/plans/${planId}?locale=ja`);
  }
}

/** 新しい人でログインし、店 A〜D を足した旅程表の詳細を開く */
async function openOwnPlan(page: Page, baseURL: string, locale: Locale, testTitle: string, googleSub: string): Promise<number> {
  await loginAs(page, locale, googleSub);
  const planId = await createPlan(page, locale, `合成の並べ替えの旅程表 ${testTitle}`);
  await addShops(page, baseURL, planId, SHOPS);
  await openDetail(page, locale, planId);
  return planId;
}

async function openDetail(page: Page, locale: Locale, planId: number): Promise<void> {
  await open(page, `/plans/${planId}`, { locale });
  await waitForHydration(page);
  await expect(main(page).getByRole("article")).toHaveCount(SHOPS.length);
}

/** 並べ替えの要求（PATCH /izakaya_plans/<番号>/reorder.data）か */
const isReorderRequest = (url: URL): boolean => /^\/izakaya_plans\/[1-9][0-9]*\/reorder\.data$/.test(url.pathname);

/** 並べ替えの経路の先読みが済んだか（ページの読み込みの記録から。`/__manifest` のうち並べ替えの経路を含むものと、経路の JavaScript が、どちらも終わった） */
async function reorderRouteLoads(page: Page): Promise<{ manifest: boolean; script: boolean }> {
  return page.evaluate(() => {
    const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const done = (entry: PerformanceResourceTiming): boolean => entry.responseEnd > 0;
    return {
      manifest: entries.some((entry) => {
        const url = new URL(entry.name);
        return url.pathname === "/__manifest" && (url.searchParams.get("paths") ?? "").includes("/reorder") && done(entry);
      }),
      script: entries.some((entry) => new URL(entry.name).pathname.includes("izakaya-plan-reorder") && entry.name.includes(".js") && done(entry)),
    };
  });
}

/** 並べ替えの保存の要求を追う（呼んだ後の要求だけ）。数・終わった数・同時に動いた最大の数 */
type ReorderTracker = {
  /** 出た要求の数 */
  started: () => number;
  /** 終わった要求（応答を受けた・失敗した）の数 */
  finished: () => number;
  /** 同時に動いていた要求の最大の数 */
  maxConcurrent: () => number;
  /** 出た要求が、すべて終わるまで待つ */
  settled: () => Promise<void>;
};

function trackReorder(page: Page): ReorderTracker {
  let started = 0;
  let finished = 0;
  let inFlight = 0;
  let maxConcurrent = 0;
  const matches = (request: { method: () => string; url: () => string }): boolean =>
    request.method() === "PATCH" && isReorderRequest(new URL(request.url()));
  page.on("request", (request) => {
    if (!matches(request)) return;
    started += 1;
    inFlight += 1;
    maxConcurrent = Math.max(maxConcurrent, inFlight);
  });
  const done = (request: { method: () => string; url: () => string }): void => {
    if (!matches(request)) return;
    finished += 1;
    inFlight -= 1;
  };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  return {
    started: () => started,
    finished: () => finished,
    maxConcurrent: () => maxConcurrent,
    settled: async () => {
      await expect.poll(() => finished === started).toBe(true);
    },
  };
}

/**
 * カードを別のカードの場所までマウスでドラッグする（押し始めの場所は、カードの余白。リンク・ボタン・写真の部品を避ける）。
 * 画面は 1 列（細い幅）で、すべてのカードが見えている前提
 */
async function dragCard(page: Page, from: string, to: string): Promise<void> {
  const source = await cardOf(page, from).boundingBox();
  const target = await cardOf(page, to).boundingBox();
  if (source === null || target === null) throw new Error("カードの位置が取れない");
  // 押し始め: カードの左上の余白（padding 12px の中）
  const startX = source.x + 6;
  const startY = source.y + 6;
  // 動かすカードの中心が、相手のカードの中心に重なるだけ動かす
  const dx = target.x + target.width / 2 - (source.x + source.width / 2);
  const dy = target.y + target.height / 2 - (source.y + source.height / 2);
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  // 5px の距離で始まる。小さく動かしてから、相手まで動かす
  await page.mouse.move(startX + 8, startY + 8, { steps: 4 });
  await page.mouse.move(startX + dx, startY + dy, { steps: 20 });
  await page.mouse.up();
}

/** Tab で、そのボタンにフォーカスが来るまで進む（Tab だけで届くことの確かめ） */
async function tabTo(page: Page, target: Locator, limit = 60): Promise<void> {
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab を ${limit} 回押しても、フォーカスが届かない`);
}

/** 細い画面（1 列）で、すべてのカードが見える高さにする */
async function useTallNarrowViewport(page: Page): Promise<void> {
  await page.setViewportSize({ width: 420, height: 3200 });
}

// 並べ替えの失敗の知らせ（ブラウザ側の知らせ。F7 から画面の下の帯に出る。specs/007-error-notices の tasks.md T016）。
// F7 の T037 から、失敗の種類で文が替わる（research.md R-02）: 404・400 は「並び順を保存できませんでした…」（danger）、通信の失敗・サーバーの失敗は
// 共通の文（danger）、ログインが切れた（401）はログインのリンク付き（alert）、409 は「ほかの画面で並び順が変わっていた…」（notice。役割は status）
type FailureKind = "danger" | "network" | "server" | "session" | "conflict";
const FAILURE_FLASH = (page: Page, locale: Locale, kind: FailureKind = "danger"): Locator => {
  const n = ACTION_NOTICE_TEXTS[locale];
  const text = { danger: n.reorderFailed, network: n.network, server: n.server, session: n.sessionExpired, conflict: n.reorderConflict }[kind];
  return actionNotice(page).getByRole(kind === "conflict" ? "status" : "alert").filter({ hasText: text });
};

// ---- ドラッグ ----------------------------------------------------------------------------------

test.describe("ドラッグで並べ替える", () => {
  test("カードをドラッグして離すと、画面の順がすぐ変わり、保存される（読み直しても同じ順）。dnd-kit の既定の英語は DOM に無い", async ({ page, baseURL }, testInfo) => {
    await useTallNarrowViewport(page);
    const planId = await openOwnPlan(page, baseURL!, "ja", "ドラッグ", uniqueGoogleSub(testInfo));
    expect(await itemNames(page)).toEqual([A, B, C, D]);
    // 並べ替えの説明が出ている（持ち主だけ）。dnd-kit の隠れた説明は、その訳語（英語の直書きは無い）
    await expect(main(page).locator("p", { hasText: TEXTS.ja.description })).toBeVisible();

    const reorder = trackReorder(page);
    // 並べ替えの後に、詳細と root の loader の要求（.data の GET）が出ない
    const loaderRequests: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (request.method() === "GET" && url.pathname.endsWith(".data")) loaderRequests.push(url.pathname);
    });

    // A を C の場所へ → B・C・A・D
    await dragCard(page, A, C);
    await expect.poll(() => itemNames(page)).toEqual([B, C, A, D]);
    await expect.poll(reorder.started).toBe(1);
    await reorder.settled();
    // 読み上げの領域に「A を 3 番目に動かしました」
    await expect(page.locator("[aria-live='polite']").filter({ hasText: TEXTS.ja.moved(A, 3) })).toHaveCount(1);
    // 失敗の知らせは出ていない
    await expect(FAILURE_FLASH(page, "ja")).toHaveCount(0);

    // dnd-kit の既定の英語（読み上げと隠れた説明）が DOM に無い
    const html = await page.content();
    expect(html).not.toContain("Picked up draggable item");
    expect(html).not.toContain("To pick up a draggable item");
    expect(html).not.toContain("draggable item");

    // 保存の後に、loader の要求（.data の GET）は出ていない
    await page.waitForTimeout(300);
    expect(loaderRequests).toEqual([]);

    // 読み直しても同じ順
    await openDetail(page, "ja", planId);
    expect(await itemNames(page)).toEqual([B, C, A, D]);
  });

  test("後ろのカードを前へドラッグできる（D を A の場所へ）", async ({ page, baseURL }, testInfo) => {
    await useTallNarrowViewport(page);
    const planId = await openOwnPlan(page, baseURL!, "ja", "後ろから前", uniqueGoogleSub(testInfo));
    const reorder = trackReorder(page);
    await dragCard(page, D, A);
    await expect.poll(() => itemNames(page)).toEqual([D, A, B, C]);
    await expect.poll(reorder.started).toBe(1);
    await reorder.settled();
    await openDetail(page, "ja", planId);
    expect(await itemNames(page)).toEqual([D, A, B, C]);
  });

  test("ボタンで押し始めたときは、ドラッグが始まらない（順も変わらず、保存の要求も出ない）", async ({ page, baseURL }, testInfo) => {
    await useTallNarrowViewport(page);
    await openOwnPlan(page, baseURL!, "ja", "ボタンからはドラッグしない", uniqueGoogleSub(testInfo));
    const reorder = trackReorder(page);

    // 「下へ」のボタンで押し始め、C のカードまで動かして離す
    const button = await buttonOf(page, "ja", "down", A, 1).boundingBox();
    const target = await cardOf(page, C).boundingBox();
    if (button === null || target === null) throw new Error("位置が取れない");
    const startX = button.x + button.width / 2;
    const startY = button.y + button.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 8, startY + 8, { steps: 4 });
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 20 });
    await page.mouse.up();

    await page.waitForTimeout(300);
    expect(await itemNames(page)).toEqual([A, B, C, D]);
    expect(reorder.started()).toBe(0);
  });

  test("並べ替えても、写真の部品は作られない（F17。specs/017-plan-card-plain の FR-001・SC-001。旅程表の詳細の店のカードは写真なし）", async ({ page, baseURL }, testInfo) => {
    await useTallNarrowViewport(page);
    await openOwnPlan(page, baseURL!, "ja", "写真の部品の数え", uniqueGoogleSub(testInfo));
    const placeElementCount = () =>
      page.evaluate(() => (window as unknown as { __e2eGoogle?: { placeElements: string[] } }).__e2eGoogle?.placeElements.length ?? 0);
    await expect(main(page).locator("gmp-place-details-compact")).toHaveCount(0);
    expect(await placeElementCount()).toBe(0);

    await buttonOf(page, "ja", "down", A, 1).click();
    await expect.poll(() => itemNames(page)).toEqual([B, A, C, D]);
    await page.waitForTimeout(300);

    await expect(main(page).locator("gmp-place-details-compact")).toHaveCount(0);
    await expect(main(page).getByTestId("place-photo")).toHaveCount(0);
    expect(await placeElementCount()).toBe(0);
  });
});

// ---- 「上へ」「下へ」 --------------------------------------------------------------------------

test.describe("「上へ」「下へ」で並べ替える", () => {
  for (const locale of LOCALES) {
    test(`${locale}: キーボードだけ（Tab と Enter）で押せる。同じ順で保存され、フォーカスは動かした店の同じボタンに残り、読み上げの領域に知らせが出る。先頭の「上へ」と最後の「下へ」は aria-disabled`, async ({ page, baseURL }, testInfo) => {
      const t = TEXTS[locale];
      const planId = await openOwnPlan(page, baseURL!, locale, `キーボード ${locale}`, uniqueGoogleSub(testInfo));
      expect(await itemNames(page)).toEqual([A, B, C, D]);

      // 読み上げの名前は「ボタンの文字 + 店名 + n 番目」。先頭の「上へ」と最後の「下へ」は押せない形
      await expect(buttonOf(page, locale, "up", A, 1)).toHaveAttribute("aria-disabled", "true");
      await expect(buttonOf(page, locale, "down", D, 4)).toHaveAttribute("aria-disabled", "true");
      await expect(buttonOf(page, locale, "down", A, 1)).not.toHaveAttribute("aria-disabled", "true");
      await expect(buttonOf(page, locale, "up", B, 2)).not.toHaveAttribute("aria-disabled", "true");
      // どれも type="button"（フォームの送信にならない）。矢印のアイコンは飾り
      await expect(buttonOf(page, locale, "down", A, 1)).toHaveAttribute("type", "button");
      await expect(buttonOf(page, locale, "down", A, 1).locator("svg[aria-hidden='true']")).toHaveCount(1);

      const reorder = trackReorder(page);

      // 先頭の「上へ」を押しても、順は変わらず、要求も出ない
      await tabTo(page, buttonOf(page, locale, "up", A, 1));
      await page.keyboard.press("Enter");
      await page.waitForTimeout(300);
      expect(await itemNames(page)).toEqual([A, B, C, D]);
      expect(reorder.started()).toBe(0);
      // 押せない形でも、フォーカスは外れない
      await expect(buttonOf(page, locale, "up", A, 1)).toBeFocused();

      // A の「下へ」を Tab で届けて Enter → B・A・C・D。フォーカスは、動かした A の「下へ」（2 番目）に残る
      await tabTo(page, buttonOf(page, locale, "down", A, 1));
      await page.keyboard.press("Enter");
      await expect.poll(() => itemNames(page)).toEqual([B, A, C, D]);
      await expect(buttonOf(page, locale, "down", A, 2)).toBeFocused();
      await expect(page.locator("[aria-live='polite']").filter({ hasText: t.moved(A, 2) })).toHaveCount(1);
      await expect.poll(reorder.started).toBe(1);
      await reorder.settled();

      // もう1回 Enter（フォーカスはそのまま）→ B・C・A・D
      await page.keyboard.press("Enter");
      await expect.poll(() => itemNames(page)).toEqual([B, C, A, D]);
      await expect(buttonOf(page, locale, "down", A, 3)).toBeFocused();
      await expect(page.locator("[aria-live='polite']").filter({ hasText: t.moved(A, 3) })).toHaveCount(1);

      // 最後の1つ手前から最後へ（A の「下へ」→ 最後の店は押せない形になる）
      await page.keyboard.press("Enter");
      await expect.poll(() => itemNames(page)).toEqual([B, C, D, A]);
      await expect(buttonOf(page, locale, "down", A, 4)).toBeFocused();
      await expect(buttonOf(page, locale, "down", A, 4)).toHaveAttribute("aria-disabled", "true");
      // 最後に着いた後にまた押しても、何も起きない
      await page.keyboard.press("Enter");
      await page.waitForTimeout(300);
      expect(await itemNames(page)).toEqual([B, C, D, A]);
      await expect.poll(reorder.started).toBe(3);
      await reorder.settled();

      // 読み直しても同じ順
      await openDetail(page, locale, planId);
      expect(await itemNames(page)).toEqual([B, C, D, A]);

      // 「上へ」でも動く（D の「上へ」）
      await buttonOf(page, locale, "up", D, 3).click();
      await expect.poll(() => itemNames(page)).toEqual([B, D, C, A]);
      await expect(buttonOf(page, locale, "up", D, 2)).toBeFocused();
      await expect(page.locator("[aria-live='polite']").filter({ hasText: t.moved(D, 2) })).toHaveCount(1);
    });
  }

  test("店が1つのときは、「上へ」も「下へ」も押せない形", async ({ page, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "ja", "合成の1件の旅程表");
    await addShops(page, baseURL!, planId, [SHOPS[0]!]);
    await open(page, `/plans/${planId}`, { locale: "ja" });
    await waitForHydration(page);
    await expect(buttonOf(page, "ja", "up", A, 1)).toHaveAttribute("aria-disabled", "true");
    await expect(buttonOf(page, "ja", "down", A, 1)).toHaveAttribute("aria-disabled", "true");
  });

  test("素早く続けて3回動かすと、最後の順が保存される（要求は1つずつ）", async ({ page, baseURL }, testInfo) => {
    const planId = await openOwnPlan(page, baseURL!, "ja", "素早く続ける", uniqueGoogleSub(testInfo));
    const reorder = trackReorder(page);
    // 保存の要求を 400ms 遅らせて、続けて動かしたときに、前の要求が終わる前に次が出ないこと（要求が1つずつ）を確かめる
    await page.route(
      (url) => isReorderRequest(url),
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 400));
        await route.continue();
      },
    );

    await tabTo(page, buttonOf(page, "ja", "down", A, 1));
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    // 画面の順はすぐ変わる（A が最後まで）
    await expect.poll(() => itemNames(page)).toEqual([B, C, D, A]);
    // 要求が全部終わるまで待つ。1つ目と、保存中に動かした最後の順の2つ（途中の順は送らない）。同時には動かない
    await expect.poll(reorder.finished, { timeout: 15_000 }).toBe(2);
    await reorder.settled();
    expect(reorder.started()).toBe(2);
    expect(reorder.maxConcurrent()).toBe(1);

    await openDetail(page, "ja", planId);
    expect(await itemNames(page)).toEqual([B, C, D, A]);
    await expect(FAILURE_FLASH(page, "ja")).toHaveCount(0);
  });
});

// ---- 保存の失敗 --------------------------------------------------------------------------------

test.describe("保存に失敗したとき", () => {
  /** 失敗の後の確かめ: 元の順に戻り、失敗の種類の知らせが帯に出て、エラーページにならない */
  async function expectRestored(page: Page, locale: Locale, expected: string[], kind: FailureKind = "danger"): Promise<void> {
    await expect(FAILURE_FLASH(page, locale, kind)).toBeVisible();
    await expect.poll(() => itemNames(page)).toEqual(expected);
    // エラーページ（404・500）にならない。詳細の見出しと店のカードがある
    await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
  }

  for (const locale of LOCALES) {
    test(`${locale}: 409（別のページで店を1つ外した後に並べ替える）は、元の順に戻って知らせが出て、画面の値が読み直される（外した店が消える）`, async ({ page, baseURL }, testInfo) => {
      const planId = await openOwnPlan(page, baseURL!, locale, `409 ${locale}`, uniqueGoogleSub(testInfo));
      const ids = await itemIds(page);
      expect(ids).toHaveLength(4);

      // 2つ目のページ（同じログイン）で、動かす店（A）とは別の店 C を外す
      const second = await page.context().newPage();
      await second.goto(`/plans/${planId}?locale=${locale}`);
      const removed = await second.request.delete(`/izakaya_plans/${ids[2]}?locale=${locale}`, { headers: { Origin: baseURL! }, maxRedirects: 0 });
      expect(removed.status()).toBe(303);
      await second.close();

      // 1つ目のページで A を下へ → 送った組（4 件）が今（3 件）と違うので 409。元の順に戻り、知らせが出て、画面の値が読み直される（C が消える）
      await buttonOf(page, locale, "down", A, 1).click();
      await expect(FAILURE_FLASH(page, locale, "conflict")).toBeVisible();
      await expect.poll(() => itemNames(page)).toEqual([A, B, D]);
      await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();

    });
  }

  test("404（動かす店そのものを、別のページで外した後に並べ替える）は、元の順に戻って知らせが出る。エラーページにならない", async ({ page, baseURL }, testInfo) => {
    const planId = await openOwnPlan(page, baseURL!, "ja", "404", uniqueGoogleSub(testInfo));
    const ids = await itemIds(page);
    const second = await page.context().newPage();
    await second.goto(`/plans/${planId}?locale=ja`);
    const removed = await second.request.delete(`/izakaya_plans/${ids[0]}?locale=ja`, { headers: { Origin: baseURL! }, maxRedirects: 0 });
    expect(removed.status()).toBe(303);
    await second.close();

    // A（もう無い）を下へ → 404。元の順（A が先頭）に戻り、知らせが出る
    await buttonOf(page, "ja", "down", A, 1).click();
    await expectRestored(page, "ja", [A, B, C, D]);
  });

  test("401（Cookie を消してから並べ替える）は、元の順に戻って知らせが出る。ログインの画面へ移らない", async ({ page, baseURL }, testInfo) => {
    await openOwnPlan(page, baseURL!, "ja", "401", uniqueGoogleSub(testInfo));
    await page.context().clearCookies();
    await buttonOf(page, "ja", "down", A, 1).click();
    await expectRestored(page, "ja", [A, B, C, D], "session");
    // 帯にログインの画面へのリンク（戻り先は今の詳細）
    await expect(actionNotice(page).getByRole("link", { name: ACTION_NOTICE_TEXTS.ja.login, exact: true })).toHaveAttribute("href", /^\/login\?locale=ja&return_to=%2Fplans%2F[1-9][0-9]*%3Flocale%3Dja$/);
    await expect(page).toHaveURL(/\/plans\/[1-9][0-9]*\?locale=ja$/);
  });

  test("通信の失敗（要求を abort する）は、元の順に戻って知らせが出る。エラーページにならない", async ({ page, baseURL }, testInfo) => {
    await openOwnPlan(page, baseURL!, "ja", "通信の失敗", uniqueGoogleSub(testInfo));
    await page.route(
      (url) => isReorderRequest(url),
      (route) => route.abort("failed"),
    );
    await buttonOf(page, "ja", "down", A, 1).click();
    await expectRestored(page, "ja", [A, B, C, D], "network");
  });

  test("詳細を開いた後、最初の並べ替えの前に通信が切れても（経路の一覧・経路の JavaScript・保存の要求）、エラーページや読み直しにならず、元の順に戻して知らせを出す（T075・FR-016）", async ({ page, baseURL }, testInfo) => {
    await openOwnPlan(page, baseURL!, "ja", "最初の並べ替えの前の通信の失敗", uniqueGoogleSub(testInfo));
    // 画面が動き出した後に、並べ替えの経路の情報（/__manifest）と JavaScript の先読みが済むのを待つ
    await expect
      .poll(() => reorderRouteLoads(page), { message: "並べ替えの経路の情報と JavaScript の先読み" })
      .toEqual({ manifest: true, script: true });
    // 通信が切れた状態にする（経路の一覧・並べ替えの経路の JavaScript・保存の要求）
    await page.route(
      (url) => url.pathname === "/__manifest" || (url.pathname.endsWith(".js") && url.pathname.includes("izakaya-plan-reorder")) || isReorderRequest(url),
      (route) => route.abort("failed"),
    );
    // 読み直し（window.location.reload）を見分ける印
    await page.evaluate(() => {
      (window as unknown as { __e2eMarker: number }).__e2eMarker = 1;
    });
    await buttonOf(page, "ja", "down", A, 1).click();
    await expectRestored(page, "ja", [A, B, C, D], "network");
    expect(await page.evaluate(() => (window as unknown as { __e2eMarker?: number }).__e2eMarker)).toBe(1);
  });

  test("持ち主の詳細を開いても、並べ替えの経路のデータ（GET …/reorder.data）の要求は出ない（先読みで root の loader を無駄に動かさない）", async ({ page, baseURL }, testInfo) => {
    const dataRequests: string[] = [];
    page.on("request", (request) => {
      if (isReorderRequest(new URL(request.url()))) dataRequests.push(`${request.method()} ${request.url()}`);
    });
    await openOwnPlan(page, baseURL!, "ja", "データの先読みが無い", uniqueGoogleSub(testInfo));
    await expect
      .poll(() => reorderRouteLoads(page), { message: "並べ替えの経路の情報と JavaScript の先読み" })
      .toEqual({ manifest: true, script: true });
    // 先読みの後、少し待っても出ない
    await page.waitForTimeout(500);
    expect(dataRequests).toEqual([]);
  });

  test("持ち主でない人が公開中の旅程表の詳細を開いても、並べ替えの経路の JavaScript も経路の情報も読まない", async ({ page }) => {
    const loaded: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.includes("izakaya-plan-reorder") || (url.pathname === "/__manifest" && (url.searchParams.get("paths") ?? "").includes("/reorder"))) {
        loaded.push(request.url());
      }
    });
    await page.goto(`/plans/${OTHER_PUBLIC_PLAN.id}?locale=ja`);
    await waitForHydration(page);
    await expect(main(page).getByRole("article").first()).toBeVisible();
    await page.waitForTimeout(500);
    expect(loaded).toEqual([]);
  });

  test("500（要求に状態 500 を返す）は、元の順に戻って知らせが出る。エラーページにならない。ドラッグでも同じ", async ({ page, baseURL }, testInfo) => {
    await useTallNarrowViewport(page);
    await openOwnPlan(page, baseURL!, "ja", "500", uniqueGoogleSub(testInfo));
    await page.route(
      (url) => isReorderRequest(url),
      (route) => route.fulfill({ status: 500, contentType: "text/plain", body: "server error" }),
    );
    await buttonOf(page, "ja", "down", A, 1).click();
    await expectRestored(page, "ja", [A, B, C, D], "server");

    // ドラッグでも、元の順に戻る
    await dragCard(page, A, C);
    await expect.poll(() => itemNames(page)).toEqual([A, B, C, D]);
    await expect(FAILURE_FLASH(page, "ja", "server")).toBeVisible();
  });

  test("失敗の後に、次の並べ替えが通る（取り消した順の次から、また保存できる）", async ({ page, baseURL }, testInfo) => {
    const planId = await openOwnPlan(page, baseURL!, "ja", "失敗の後に成功", uniqueGoogleSub(testInfo));
    let failNext = true;
    await page.route(
      (url) => isReorderRequest(url),
      (route) => {
        if (failNext) {
          failNext = false;
          return route.fulfill({ status: 500, contentType: "text/plain", body: "server error" });
        }
        return route.continue();
      },
    );
    await buttonOf(page, "ja", "down", A, 1).click();
    await expectRestored(page, "ja", [A, B, C, D], "server");

    await buttonOf(page, "ja", "down", B, 2).click();
    await expect.poll(() => itemNames(page)).toEqual([A, C, B, D]);
    await page.waitForTimeout(500);
    await openDetail(page, "ja", planId);
    expect(await itemNames(page)).toEqual([A, C, B, D]);
  });

  /** 並べ替えの要求を、数で分けて扱う。n 回目の要求は handlers[n - 1] に渡す（足りなければ素通し）。1つ目の応答は、release() を呼ぶまで返さない */
  async function routeReorderByCount(
    page: Page,
    handlers: Array<(route: Route) => Promise<void>>,
  ): Promise<{ release: () => void }> {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    await page.route(
      (url) => isReorderRequest(url),
      async (route) => {
        const index = calls;
        calls += 1;
        // 1つ目だけ、テストが放すまで待たせる（待ち時間の長さに頼らない）
        if (index === 0) await gate;
        const handler = handlers[index];
        if (handler === undefined) await route.continue();
        else await handler(route);
      },
    );
    return { release };
  }

  test("1つ目の保存が失敗するとき、その間に動かした2つ目は送られない。1つ目より前の順に戻り、フォーカスは最後に押した「上へ」に残る。読み直しても最初の順", async ({ page, baseURL }, testInfo) => {
    const planId = await openOwnPlan(page, baseURL!, "ja", "1つ目の失敗の間に動かす", uniqueGoogleSub(testInfo));
    const reorder = trackReorder(page);
    const { release } = await routeReorderByCount(page, [(route) => route.fulfill({ status: 500, contentType: "text/plain", body: "server error" })]);

    // D の「上へ」を、キーボードで2回（1つ目の保存は止まっている）: A・B・D・C → A・D・B・C
    await tabTo(page, buttonOf(page, "ja", "up", D, 4));
    await page.keyboard.press("Enter");
    await expect.poll(() => itemNames(page)).toEqual([A, B, D, C]);
    await expect.poll(reorder.started).toBe(1);
    await expect(buttonOf(page, "ja", "up", D, 3)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect.poll(() => itemNames(page)).toEqual([A, D, B, C]);
    await expect(buttonOf(page, "ja", "up", D, 2)).toBeFocused();
    // 2つ目の要求は、1つ目が終わるまで出ない
    expect(reorder.started()).toBe(1);

    // 失敗の応答が来る前に、フォーカスが外れた状態にする（DOM の並べ替えでフォーカスが外れるブラウザと同じ。React が commit でフォーカスを戻せない形）
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(page.locator("body")).toBeFocused();

    release();
    // 1つ目の失敗: 1つ目より前（最初）の順に戻り、知らせが出る。フォーカスは、最後に押した D の「上へ」（4 番目）に残る
    await expectRestored(page, "ja", [A, B, C, D], "server");
    await expect(buttonOf(page, "ja", "up", D, 4)).toBeFocused();
    await reorder.settled();
    // 捨てた2つ目は、後からも送られない
    await page.waitForTimeout(300);
    expect(reorder.started()).toBe(1);

    await openDetail(page, "ja", planId);
    expect(await itemNames(page)).toEqual([A, B, C, D]);
  });

  test("1つ目の保存は成功し、その間に動かした2つ目が失敗するとき、1つ目の後の順に戻る（最初の順ではない）。読み直しても1つ目の後の順", async ({ page, baseURL }, testInfo) => {
    const planId = await openOwnPlan(page, baseURL!, "ja", "2つ目の失敗", uniqueGoogleSub(testInfo));
    const reorder = trackReorder(page);
    const { release } = await routeReorderByCount(page, [
      (route) => route.continue(),
      (route) => route.fulfill({ status: 500, contentType: "text/plain", body: "server error" }),
    ]);

    // A の「下へ」を2回（1つ目の保存は止まっている）: B・A・C・D → B・C・A・D
    await tabTo(page, buttonOf(page, "ja", "down", A, 1));
    await page.keyboard.press("Enter");
    await expect.poll(() => itemNames(page)).toEqual([B, A, C, D]);
    await expect.poll(reorder.started).toBe(1);
    await expect(buttonOf(page, "ja", "down", A, 2)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect.poll(() => itemNames(page)).toEqual([B, C, A, D]);
    expect(reorder.started()).toBe(1);

    release();
    // 1つ目は成功（サーバーの順は B・A・C・D）、2つ目が失敗: 画面は1つ目の後の順に戻る
    await expectRestored(page, "ja", [B, A, C, D], "server");
    await expect(buttonOf(page, "ja", "down", A, 2)).toBeFocused();
    await reorder.settled();
    expect(reorder.started()).toBe(2);

    await openDetail(page, "ja", planId);
    expect(await itemNames(page)).toEqual([B, A, C, D]);
  });

  test("保存の応答を待つ間に一覧の外の部品へ移ったら、失敗で元の順に戻してもフォーカスを奪わない", async ({ page, baseURL }, testInfo) => {
    await openOwnPlan(page, baseURL!, "ja", "失敗の間に外へ移る", uniqueGoogleSub(testInfo));
    const reorder = trackReorder(page);
    const { release } = await routeReorderByCount(page, [(route) => route.fulfill({ status: 500, contentType: "text/plain", body: "server error" })]);

    // A の「下へ」をキーボードで押す（保存は止まっている）: B・A・C・D
    await tabTo(page, buttonOf(page, "ja", "down", A, 1));
    await page.keyboard.press("Enter");
    await expect.poll(() => itemNames(page)).toEqual([B, A, C, D]);
    await expect.poll(reorder.started).toBe(1);

    // 応答を待つ間に、一覧の外のリンク（「居酒屋を追加」）へ移る
    const outside = main(page).getByRole("link", { name: "居酒屋を追加", exact: true });
    await outside.focus();
    await expect(outside).toBeFocused();

    release();
    // 失敗: 元の順に戻り、知らせが出る。フォーカスは一覧の外のリンクのまま
    await expectRestored(page, "ja", [A, B, C, D], "server");
    await expect(outside).toBeFocused();
    await reorder.settled();
  });
});

// ---- 外す --------------------------------------------------------------------------------------

test.describe("店を外す", () => {
  for (const locale of LOCALES) {
    test(`${locale}: 「${TEXTS[locale].del}」で確認が出る。取り消すと何も消えない。確かめると消え、詳細に戻って「${TEXTS[locale].removed}」、残りの順は変わらない`, async ({ page, baseURL }, testInfo) => {
      const t = TEXTS[locale];
      const planId = await openOwnPlan(page, baseURL!, locale, `外す ${locale}`, uniqueGoogleSub(testInfo));
      // まず並べ替えて、外した後に残りの順が変わらないことを確かめる（B・A・C・D）
      await buttonOf(page, locale, "down", A, 1).click();
      await expect.poll(() => itemNames(page)).toEqual([B, A, C, D]);
      await page.waitForTimeout(400);

      // 削除のボタンは、画面が動いた後は押せる。確認の文言は、表示中の言語の確認の文言
      const confirmText = locale === "ja" ? "削除しますか？" : "Are you sure you want to delete?";
      const dialogs: string[] = [];

      // 取り消す → 何も消えない
      await buttonOf(page, locale, "del", A, 2).click();
      dialogs.push(await answerDeleteConfirm(page, "cancel"));
      await page.waitForTimeout(400);
      expect(dialogs).toEqual([confirmText]);
      expect(await itemNames(page)).toEqual([B, A, C, D]);
      await expect(page.getByRole("status").filter({ hasText: t.removed })).toHaveCount(0);

      // 確かめる → 消えて、詳細に戻り、知らせが出る。画面の順は作り直され、残りの順は変わらない
      await buttonOf(page, locale, "del", A, 2).click();
      dialogs.push(await answerDeleteConfirm(page, "confirm"));
      await expect(page).toHaveURL(new RegExp(`/plans/${planId}\\?locale=${locale}$`));
      await expect(page.getByRole("status").filter({ hasText: t.removed })).toBeVisible();
      await expect(main(page).getByRole("article")).toHaveCount(3);
      expect(await itemNames(page)).toEqual([B, C, D]);
      expect(dialogs).toEqual([confirmText, confirmText]);

      // 外した後の順は、読み直しても同じ。外した後の並べ替えは、新しい組で通る
      await openDetail2(page, locale, planId, 3);
      expect(await itemNames(page)).toEqual([B, C, D]);
      await buttonOf(page, locale, "down", B, 1).click();
      await expect.poll(() => itemNames(page)).toEqual([C, B, D]);
      await expect(FAILURE_FLASH(page, locale)).toHaveCount(0);
      await page.waitForTimeout(400);
      await openDetail2(page, locale, planId, 3);
      expect(await itemNames(page)).toEqual([C, B, D]);
    });
  }

  async function openDetail2(page: Page, locale: Locale, planId: number, count: number): Promise<void> {
    await open(page, `/plans/${planId}`, { locale });
    await waitForHydration(page);
    await expect(main(page).getByRole("article")).toHaveCount(count);
  }

  test("同じ店が2回入った旅程表では、位置の違う行を別々に外せる（読み上げの名前に位置が入る）", async ({ page, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    const planId = await createPlan(page, "ja", "合成の同じ店の旅程表");
    await addShops(page, baseURL!, planId, [SHOPS[0]!, SHOPS[1]!, SHOPS[0]!]);
    await open(page, `/plans/${planId}`, { locale: "ja" });
    await waitForHydration(page);
    expect(await itemNames(page)).toEqual([A, B, A]);
    await expect(buttonOf(page, "ja", "del", A, 1)).toBeVisible();
    await expect(buttonOf(page, "ja", "del", A, 3)).toBeVisible();

    await acceptDeleteConfirmations(page);
    await buttonOf(page, "ja", "del", A, 1).click();
    await expect(page.getByRole("status").filter({ hasText: TEXTS.ja.removed })).toBeVisible();
    // 知らせは読み直しの途中で出る（delete-button.tsx）。読み直しが届くまで待って比べる（F19 から、旅程表の詳細の読み直しは root と別の要求になった）
    await expect.poll(() => itemNames(page)).toEqual([B, A]);
  });

  test("JavaScript を切った文脈では、店の「削除」は押せない（disabled。確認なしに消えない。C-022）", async ({ page, browser, baseURL }, testInfo) => {
    const planId = await openOwnPlan(page, baseURL!, "ja", "JavaScript なし", uniqueGoogleSub(testInfo));
    const cookies = await page.context().cookies();
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
    try {
      await context.addCookies(cookies);
      const plain = await context.newPage();
      await plain.goto(`/plans/${planId}?locale=ja`);
      await expect(buttonOf(plain, "ja", "del", A, 1)).toBeDisabled();
      await expect(buttonOf(plain, "ja", "up", B, 2)).toBeDisabled();
      await expect(buttonOf(plain, "ja", "down", A, 1)).toBeDisabled();
      expect(await itemNames(plain)).toEqual([A, B, C, D]);
    } finally {
      await context.close();
    }
  });
});

// ---- 持ち主でないとき・載せていない店 ------------------------------------------------------------

test.describe("持ち主の操作が出ないところ", () => {
  test("他人の公開中の旅程表（合成のユーザー2）には、ドラッグ・「上へ」「下へ」・「削除」・並べ替えの説明が無い（ログイン中でも未ログインでも）", async ({ page, browser, baseURL }, testInfo) => {
    await loginAs(page, "ja", uniqueGoogleSub(testInfo));
    await page.goto(`/plans/${OTHER_PUBLIC_PLAN.id}?locale=ja`);
    await waitForHydration(page);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(OTHER_PUBLIC_PLAN.name!);
    await expect(main(page).getByRole("article").first()).toBeVisible();
    await expect(main(page).getByRole("button", { name: /^(削除|上へ|下へ)/ })).toHaveCount(0);
    await expect(main(page).locator("form[action^='/izakaya_plans/']")).toHaveCount(0);
    await expect(main(page).getByText(TEXTS.ja.description)).toHaveCount(0);
    await expect(main(page).locator("[aria-live='polite']")).toHaveCount(0);
    // dnd-kit の隠れた説明・読み上げの領域も無い（持ち主でないときは dnd-kit を使わない）
    expect(await page.content()).not.toContain("draggable item");

    const context = await browser.newContext({ baseURL });
    try {
      const anonymous = await context.newPage();
      await anonymous.goto(`/plans/${OTHER_PUBLIC_PLAN.id}?locale=ja`);
      await expect(anonymous.getByRole("main").getByRole("heading", { level: 1 })).toHaveText(OTHER_PUBLIC_PLAN.name!);
      await expect(anonymous.getByRole("main").getByRole("button", { name: /^(削除|上へ|下へ)/ })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("他人の店の行を外す・並べ替える要求は、どちらも 404。何も変わらない。未ログインは、外すは 302 /login、並べ替えは 401（転送しない）", async ({ page, browser, baseURL }, testInfo) => {
    const origin = { Origin: baseURL! };
    // 持ち主 A が旅程表を作る
    const planId = await openOwnPlan(page, baseURL!, "ja", "他人の行", uniqueGoogleSub(testInfo));
    const ids = await itemIds(page);

    // 別の新しい人 B が、A の行を外す・動かす
    const context = await browser.newContext({ baseURL });
    try {
      const other = await context.newPage();
      await loginAs(other, "ja", `${uniqueGoogleSub(testInfo)}-b`.slice(0, 64));

      const remove = await other.request.delete(`/izakaya_plans/${ids[0]}?locale=ja`, { headers: origin, maxRedirects: 0 });
      expect(remove.status()).toBe(404);

      // 画面のデータの URL（.data）へ直に送る。応答は single fetch の形式（本文は JSON ではない）なので、状態だけを確かめる（本文の中身は、画面の失敗の E2E と経路のテストで確かめる）
      const reorder = await other.request.patch(`/izakaya_plans/${ids[0]}/reorder.data?locale=ja`, {
        data: { order: [...ids].reverse() },
        headers: origin,
        maxRedirects: 0,
      });
      expect(reorder.status()).toBe(404);
    } finally {
      await context.close();
    }

    // 未ログインの文脈
    const anonymousContext = await browser.newContext({ baseURL });
    try {
      const anonymous = anonymousContext.request;
      const remove = await anonymous.delete(`/izakaya_plans/${ids[0]}?locale=en`, { headers: origin, maxRedirects: 0 });
      expect(remove.status()).toBe(302);
      expect(remove.headers()["location"]).toBe(`/login?locale=en&return_to=${encodeURIComponent("/plans?locale=en")}`);
      const reorder = await anonymous.patch(`/izakaya_plans/${ids[0]}/reorder.data?locale=en`, { data: { order: [...ids].reverse() }, headers: origin, maxRedirects: 0 });
      expect(reorder.status()).toBe(401);
      // POST（JavaScript の無いフォームの送信）は、外すを受けない（404）
      const post = await anonymous.post(`/izakaya_plans/${ids[0]}?locale=en`, { headers: origin, maxRedirects: 0 });
      expect(post.status()).toBe(404);
      // 画面のデータの URL を GET しても 404
      expect((await anonymous.get(`/izakaya_plans/${ids[0]}.data?locale=en`)).status()).toBe(404);
      expect((await anonymous.get(`/izakaya_plans/${ids[0]}/reorder.data?locale=en`)).status()).toBe(404);
      expect((await anonymous.get(`/izakaya_plans/${ids[0]}?locale=en`)).status()).toBe(404);
    } finally {
      await anonymousContext.close();
    }

    // A の旅程表は変わらない
    await openDetail(page, "ja", planId);
    expect(await itemNames(page)).toEqual([A, B, C, D]);
  });

  test("載せていない店（合成のユーザー1の旅程表）も、持ち主には「削除」「上へ」「下へ」がある（店名はリンクにしない）。読むだけ", async ({ page }) => {
    // 合成のユーザー1でログインして読むだけ（並べ替えない）
    await setE2eLogin(page, { result: "success", googleSub: "synthetic-user-0001", name: "合成ユーザー1" });
    await open(page, "/", { locale: "ja" });
    await loginViaNav(page, "ja");

    const unlistedPlan = SYNTHETIC_SEED_DATASET.plans.find((p) => p.userId === 1 && p.name?.includes("載せていない店"))!;
    await page.goto(`/plans/${unlistedPlan.id}?locale=ja`);
    await waitForHydration(page);
    const unlistedName = nameOf(8);
    const card = cardOf(page, unlistedName);
    await expect(card).toBeVisible();
    await expect(card.getByText(TEXTS.ja.unavailable)).toBeVisible();
    await expect(card.getByRole("link", { name: unlistedName, exact: true })).toHaveCount(0);
    await expect(card.getByRole("button", { name: new RegExp(`^削除 ${unlistedName} `) })).toBeVisible();
    await expect(card.getByRole("button", { name: new RegExp(`^下へ ${unlistedName} `) })).toBeVisible();
    // 先頭なので「上へ」は押せない形
    await expect(card.getByRole("button", { name: new RegExp(`^上へ ${unlistedName} `) })).toHaveAttribute("aria-disabled", "true");
  });
});

// ---- 順番の数字（Issue #93。差分台帳 C-041） ------------------------------------------------------

/** 店のカードの [番号の札の数字, 見出しの店名]（並べた順） */
async function numberedNames(page: Page): Promise<[string, string][]> {
  await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
  return main(page)
    .getByRole("article")
    .evaluateAll((articles) =>
      articles.map((article) => [
        article.querySelector("[data-slot='plan-item-number']")?.textContent?.trim() ?? "",
        article.querySelector("h2")?.textContent?.trim() ?? "",
      ]),
    );
}

const numbered = (names: string[]): [string, string][] => names.map((name, index) => [String(index + 1), name]);

test.describe("順番の数字", () => {
  test("パソコンの幅（3 列）で、店名の左に 1 から順の数字が左から右・上から下に出る。「上へ」・ドラッグ・保存の失敗で戻したとき・外した後に振り直る", async ({ page, baseURL }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openOwnPlan(page, baseURL!, "ja", "順番の数字", uniqueGoogleSub(testInfo));
    expect(await numberedNames(page)).toEqual(numbered([A, B, C, D]));

    // 3 列: 1〜3 番目は同じ行で左から右、4 番目は次の行の左端。札は店名の左
    const boxes = await Promise.all([A, B, C, D].map(async (name) => (await cardOf(page, name).boundingBox())!));
    expect(boxes[1]!.y).toBeCloseTo(boxes[0]!.y, 0);
    expect(boxes[2]!.y).toBeCloseTo(boxes[0]!.y, 0);
    expect(boxes[0]!.x).toBeLessThan(boxes[1]!.x);
    expect(boxes[1]!.x).toBeLessThan(boxes[2]!.x);
    expect(boxes[3]!.y).toBeGreaterThan(boxes[0]!.y);
    expect(boxes[3]!.x).toBeCloseTo(boxes[0]!.x, 0);
    const badge = cardOf(page, A).locator("[data-slot='plan-item-number']");
    await expect(badge).toBeVisible();
    await expect(badge).toHaveAttribute("aria-hidden", "true");
    expect((await badge.boundingBox())!.x).toBeLessThan((await cardOf(page, A).getByRole("heading", { level: 2 }).boundingBox())!.x);

    // 「上へ」: B を 1 番目へ → 札も振り直る
    const reorder = trackReorder(page);
    await buttonOf(page, "ja", "up", B, 2).click();
    await expect.poll(() => numberedNames(page)).toEqual(numbered([B, A, C, D]));
    await reorder.settled();

    // ドラッグ（細い幅の 1 列で）: D を B の場所へ → D・B・A・C
    await useTallNarrowViewport(page);
    await dragCard(page, D, B);
    await expect.poll(() => numberedNames(page)).toEqual(numbered([D, B, A, C]));
    await reorder.settled();

    // 保存の失敗: 元の順に戻すと、札も元の数字に戻る
    await page.route(
      (url) => isReorderRequest(url),
      (route) => route.fulfill({ status: 500, contentType: "text/plain", body: "server error" }),
    );
    await buttonOf(page, "ja", "down", D, 1).click();
    await expect(FAILURE_FLASH(page, "ja", "server")).toBeVisible();
    await expect.poll(() => numberedNames(page)).toEqual(numbered([D, B, A, C]));
    await page.unroute((url) => isReorderRequest(url));

    // 外す: B（2 番目）を外すと、残りが 1〜3 に振り直る
    await buttonOf(page, "ja", "del", B, 2).click();
    await answerDeleteConfirm(page, "confirm");
    await expect(main(page).getByRole("article")).toHaveCount(3);
    await expect.poll(() => numberedNames(page)).toEqual(numbered([D, A, C]));
  });

  test("持ち主でない人が見る公開中の旅程表にも、1 から順の数字が出る（カードの名前は店名のまま）", async ({ page }) => {
    await page.goto(`/plans/${OTHER_PUBLIC_PLAN.id}?locale=ja`);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(OTHER_PUBLIC_PLAN.name!);
    const rows = await numberedNames(page);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map(([n]) => n)).toEqual(rows.map((_, index) => String(index + 1)));
    for (const [, name] of rows) await expect(cardOf(page, name)).toHaveCount(rows.filter(([, other]) => other === name).length);
  });
});
