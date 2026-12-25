// 居酒屋のチェックインと来店回数（F24。specs/024-izakaya-checkins の spec の US1〜US3、research.md R-17、quickstart の 2、tasks.md T014・T021・T025）。
// - 合成データ（pnpm db:reset の後）だけを使う。店の値・座標は scripts/seed/synthetic.ts から読む（このファイルに店の値を書かない）
// - 合成の旧ユーザー（synthetic-user-0001。合成のユーザー1）は読むだけ（チェックインしない）。店 1 に 3 回・店 2 に 1 回の合成のチェックインがある
// - チェックインするテストは、テストごとに新しい人（uniqueGoogleSub）でログインする（E2E は並べて動き、同じ D1 を使うため）
// - 現在地は Playwright の setGeolocation（合成の座標）。位置情報を断ったときは grantPermissions を呼ばない
// - 期待の距離と日付の文字は、ここで別に計算する（10m 単位の切り上げ・朝5時区切りの日本時間の日付）
import type { BrowserContext, Page, Request } from "@playwright/test";

import { SYNTHETIC_CHECKIN_SHOPS, SYNTHETIC_CHECKINS, SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { actionNotice } from "./helpers/action-notice";
import { waitForSeedWritten } from "./helpers/list-seed";
import {
  LEGACY_GOOGLE_SUB,
  loginPageButton,
  loginViaNav,
  logoutViaProfile,
  mainNav,
  NAV_TEXTS,
  setE2eLogin,
  uniqueGoogleSub,
  waitForHydration,
} from "./helpers/login";
import { loginAs } from "./helpers/error-notices";
import { consultUntilRecommended } from "./helpers/oji";

const TEXTS: Record<
  Locale,
  {
    button: string;
    checking: string;
    doneToday: string;
    noLocation: string;
    success: string;
    already: string;
    denied: string;
    far: (distance: string) => string;
    sessionExpired: string;
    nearby: string;
    /** ログインしていないときのシート（2026-12-25 Nao。差分台帳 A-012） */
    loginTitle: string;
    loginText: string;
    loginButton: string;
    loginClose: string;
  }
> = {
  ja: {
    button: "チェックイン",
    checking: "現在地を確かめています…",
    doneToday: "今日はチェックイン済み",
    noLocation: "この店は位置を確かめられないため、今はチェックインできません",
    success: "チェックインしました",
    already: "今日はチェックイン済みです",
    denied: "位置情報の利用が許可されていないため、チェックインできません。ブラウザの設定で許可してください。",
    far: (distance) => `お店から${distance}離れています（100m 以内でチェックインできます）`,
    sessionExpired: "ログインが切れました。もう一度ログインしてください。",
    nearby: "近くの10件",
    loginTitle: "ログインが必要です",
    loginText: "Googleアカウントでログインすると、お店でチェックインできます。来店した回数を記録できます。",
    loginButton: "ログイン画面に進む",
    loginClose: "閉じる",
  },
  en: {
    button: "Check in",
    checking: "Checking your location…",
    doneToday: "Checked in today",
    noLocation: "We can't confirm this izakaya's location, so check-in isn't available right now",
    success: "Checked in",
    already: "You've already checked in here today",
    denied: "Location access is turned off, so you can't check in. Allow it in your browser settings.",
    far: (distance) => `You're ${distance} away (check-in works within 100 m)`,
    sessionExpired: "Your login has expired. Please log in again.",
    nearby: "10 nearby",
    loginTitle: "Login required",
    loginText: "Log in with your Google account to check in at the bar. You can keep a record of how many times you've visited.",
    loginButton: "Go to log in",
    loginClose: "Close",
  },
};

const DATASET = SYNTHETIC_SEED_DATASET;
const nameOf = (id: number): string => DATASET.izakayas.find((i) => i.id === id)!.name;
const locationOf = (id: number): { lat: number; lng: number } => {
  const location = SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.location!;
  return { lat: location.lat, lng: location.lng };
};

/** 本人（新しい人）がチェックインする店。合成の本人もまだ来ていない、座標の新しい載せている店 */
const TARGET = SYNTHETIC_CHECKIN_SHOPS.notVisited;
/** 合成の旧ユーザーが 3 回・1 回来た店 */
const THREE = SYNTHETIC_CHECKIN_SHOPS.threeVisits;
const ONE = SYNTHETIC_CHECKIN_SHOPS.oneVisit;
/** 座標の無い載せている店 */
const NO_LOCATION = SYNTHETIC_SEED_EXTRAS.find((e) => !e.hidden && e.placeId !== null && e.location === null)!.izakayaId;

/** 緯度だけをずらした点（北へ meters m。1度は約 111,320m） */
function northOf(point: { lat: number; lng: number }, meters: number): { lat: number; lng: number } {
  return { lat: point.lat + meters / 111_320, lng: point.lng };
}

/** 大円の距離（m）。実装と別に計算する */
function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h)) * 1000;
}

/** 遠いときの距離の文字（10m 単位の切り上げ。1,000m 以上は 0.1km 単位の切り上げ） */
function farLabel(meters: number, locale: Locale): string {
  const ceiled = Math.ceil(meters / 10) * 10;
  if (ceiled < 1000) return locale === "ja" ? `約${ceiled}m` : `about ${ceiled} m`;
  const km = (Math.ceil(ceiled / 100) / 10).toFixed(1);
  return locale === "ja" ? `約${km}km` : `about ${km} km`;
}

/** 朝5時区切りの日本時間の日付 YYYY-MM-DD */
function visitDay(now: Date = new Date()): string {
  return new Date(now.getTime() + (9 - 5) * 3_600_000).toISOString().slice(0, 10);
}

/** 最後に来た日の形（年を出さない） */
function dayLabel(day: string, locale: Locale): string {
  const [, month, date] = day.split("-").map(Number) as [number, number, number];
  if (locale === "ja") return `${month}月${date}日`;
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(Date.UTC(2000, month - 1, date)));
}

function visitsText(count: number, day: string, locale: Locale): string {
  if (locale === "ja") return `来店 ${count}回・最終来店 ${dayLabel(day, locale)}`;
  return count === 1 ? `1 visit · last visit ${dayLabel(day, locale)}` : `${count} visits · last visit ${dayLabel(day, locale)}`;
}

const main = (page: Page) => page.getByRole("main");
const checkinArea = (page: Page) => page.getByTestId("checkin");
const checkinButton = (page: Page) => checkinArea(page).getByRole("button");
/** ログインしていないときの「ログインが必要です」のシート（Radix のシートは <main> の外に描かれる） */
const loginSheet = (page: Page, locale: Locale) => page.getByRole("dialog", { name: TEXTS[locale].loginTitle, exact: true });

async function allowAt(context: BrowserContext, point: { lat: number; lng: number }): Promise<void> {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: point.lat, longitude: point.lng });
}

async function loginAsNew(page: Page, testInfo: Parameters<typeof uniqueGoogleSub>[0], locale: Locale): Promise<void> {
  await loginAs(page, locale, uniqueGoogleSub(testInfo), "合成のチェックインの人");
}

async function openDetail(page: Page, id: number, locale: Locale): Promise<void> {
  await open(page, `/izakayas/${id}`, { locale });
  await waitForHydration(page);
}

/** チェックインの要求（POST /izakaya_checkins〈.data〉）を記録する */
function recordCheckinRequests(page: Page): Request[] {
  const requests: Request[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname.startsWith("/izakaya_checkins")) requests.push(request);
  });
  return requests;
}

for (const locale of ["ja", "en"] as const) {
  const t = TEXTS[locale];

  test.describe(`店の近くでチェックインする（US1・${locale}）`, () => {
    test("スマホの幅（390px）では、チェックインはタグの下・丸いボタンの列の上で幅いっぱい（S-03 の A。パソコンの形〈C-056〉は 1024px 以上だけ）", async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await loginAsNew(page, testInfo, locale);
      await openDetail(page, TARGET, locale);
      const [tags, area, group] = await Promise.all([
        main(page).getByRole("list").first().boundingBox(),
        checkinArea(page).boundingBox(),
        main(page).getByRole("group").boundingBox(),
      ]);
      expect(area!.y).toBeGreaterThanOrEqual(tags!.y + tags!.height);
      expect(group!.y).toBeGreaterThanOrEqual(area!.y + area!.height);
      expect(Math.abs(area!.width - group!.width)).toBeLessThanOrEqual(1);
    });

    test("50m で押すと、帯「チェックインしました」と回数が出て、済みの形になる。要求は店の番号と inline だけ", async ({ page, context }, testInfo) => {
      await loginAsNew(page, testInfo, locale);
      await allowAt(context, northOf(locationOf(TARGET), 50));
      const requests = recordCheckinRequests(page);
      const responses: string[] = [];
      page.on("response", async (response) => {
        if (response.request().method() === "POST" && new URL(response.url()).pathname.startsWith("/izakaya_checkins")) responses.push(await response.text());
      });
      await openDetail(page, TARGET, locale);

      // 置き場所（S-03 の A）: タグの下・丸いボタンの列の上。この試験の幅（Desktop Chrome の 1280px）では、パソコンの形（差分台帳 C-056。案C）で
      // 店名とタグの右の帯に置き、ボタンの列はその下。スマホの幅の置き場所は e2e/detail-actions.spec.ts の「パソコンの幅の形」の 1023px と 390px の試験で見る
      const boxes = await Promise.all([
        main(page).getByRole("list").first().boundingBox(),
        checkinArea(page).boundingBox(),
        main(page).getByRole("group").boundingBox(),
      ]);
      expect(boxes[1]!.x).toBeGreaterThanOrEqual(boxes[0]!.x + boxes[0]!.width);
      expect(boxes[2]!.y).toBeGreaterThanOrEqual(boxes[1]!.y + boxes[1]!.height);
      expect(boxes[2]!.y).toBeGreaterThanOrEqual(boxes[0]!.y + boxes[0]!.height);
      // 0 回なので回数の文は無い
      await expect(checkinArea(page)).not.toContainText(locale === "ja" ? "来店" : "visit");

      const button = checkinButton(page);
      await expect(button).toHaveText(t.button);
      await button.click();
      await expect(actionNotice(page).getByRole("status")).toContainText(t.success);
      await expect(checkinArea(page)).toContainText(visitsText(1, visitDay(), locale));
      await expect(button).toHaveText(t.doneToday);
      await expect(button).toHaveAttribute("aria-disabled", "true");

      // 要求（場面 6）: URL に店の番号が無く、本文は izakaya_id と inline だけ。座標の数が無い
      expect(requests).toHaveLength(1);
      const url = new URL(requests[0]!.url());
      expect(url.searchParams.has("izakaya_id")).toBe(false);
      expect(url.searchParams.get("locale")).toBe(locale);
      const body = new URLSearchParams(requests[0]!.postData() ?? "");
      expect([...body.keys()].sort()).toEqual(["inline", "izakaya_id"]);
      expect(body.get("izakaya_id")).toBe(String(TARGET));
      const lat = String(locationOf(TARGET).lat).slice(0, 6);
      expect(requests[0]!.postData()).not.toContain(lat);
      expect(responses.join("\n")).not.toContain(lat);

      // 読み直しても済みの形
      await page.reload();
      await waitForHydration(page);
      await expect(checkinButton(page)).toHaveText(t.doneToday);
      await expect(checkinArea(page)).toContainText(visitsText(1, visitDay(), locale));
    });
  });
}

test.describe("押している間と、ほかのタブ（US1 の場面 3・4）", () => {
  test("押している間は aria-busy で、続けて押しても要求は1回", async ({ page, context }, testInfo) => {
    await loginAsNew(page, testInfo, "ja");
    await allowAt(context, northOf(locationOf(TARGET), 20));
    const requests = recordCheckinRequests(page);
    await openDetail(page, TARGET, "ja");
    // 口の応答を遅らせて、押している間の形を見る
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname.startsWith("/izakaya_checkins"),
      async (route) => {
        await held;
        await route.continue();
      },
    );
    const button = checkinButton(page);
    await button.click();
    await expect(button).toHaveAttribute("aria-busy", "true");
    await expect(button).toHaveText(TEXTS.ja.checking);
    await button.click({ force: true });
    release();
    await expect(button).toHaveText(TEXTS.ja.doneToday);
    expect(requests).toHaveLength(1);
  });

  test("先に開いておいた2つ目のタブで押すと「今日はチェックイン済みです」で、回数は 1 のまま", async ({ page, context }, testInfo) => {
    await loginAsNew(page, testInfo, "ja");
    await allowAt(context, northOf(locationOf(TARGET), 30));
    await openDetail(page, TARGET, "ja");
    const second = await context.newPage();
    await openDetail(second, TARGET, "ja");

    await checkinButton(page).click();
    await expect(checkinButton(page)).toHaveText(TEXTS.ja.doneToday);

    await checkinButton(second).click();
    await expect(actionNotice(second).getByRole("status")).toContainText(TEXTS.ja.already);
    await expect(checkinArea(second)).toContainText(visitsText(1, visitDay(), "ja"));
    await expect(checkinButton(second)).toHaveText(TEXTS.ja.doneToday);
    await second.close();
  });

  test("チェックインの後におぢのおすすめを開いても、店に距離が出ない（現在地を置き場に入れない。2026-12-25 Nao）", async ({ page, context }, testInfo) => {
    await loginAsNew(page, testInfo, "ja");
    await allowAt(context, northOf(locationOf(TARGET), 30));
    await openDetail(page, TARGET, "ja");
    await checkinButton(page).click();
    await expect(checkinButton(page)).toHaveText(TEXTS.ja.doneToday);
    // 同じタブのまま一覧へ移り（近い10件は押さない）、おぢに相談する
    await mainNav(page, "ja").getByRole("link", { name: NAV_TEXTS.ja.search, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
    await waitForHydration(page);
    await waitForSeedWritten(page);
    const sheet = await consultUntilRecommended(page, "ja");
    await expect(sheet.locator("[data-oji-distance]")).toHaveCount(0);
    await expect(page.getByTestId("izakaya-distance")).toHaveCount(0);
  });

  test("送っている間に別の店の詳細へ移ると、移った先に前の店の回数と済みの形が出ない（レビューの指摘）", async ({ page, context }, testInfo) => {
    await loginAsNew(page, testInfo, "ja");
    await allowAt(context, northOf(locationOf(TARGET), 30));
    await openDetail(page, TARGET, "ja");
    // チェックインの要求を止めておく（送っている間に移るため）
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/izakaya_checkins/, async (route) => {
      if (route.request().method() === "POST") await held;
      // 移ったときにブラウザが要求を取り消していたら、通す先が無い（それで良い）
      await route.continue().catch(() => undefined);
    });
    // 要求の終わり（応答が届いた・取り消された）は、押す前から待ち受ける（移った時点で取り消されることがあるため）
    const isCheckin = (r: Request) => r.method() === "POST" && new URL(r.url()).pathname.startsWith("/izakaya_checkins");
    const settled = new Promise<void>((resolve) => {
      page.on("requestfinished", (r) => isCheckin(r) && resolve());
      page.on("requestfailed", (r) => isCheckin(r) && resolve());
    });
    await checkinButton(page).click();
    await expect(checkinButton(page)).toHaveAttribute("aria-busy", "true");

    // 詳細から別の店の詳細へ、画面を読み直さずに移る。今の画面には詳細から別の詳細へのリンクが無いので、
    // ルーターの navigate で移る（同じ詳細の画面の部品が残ったまま、店だけが替わる移り方）
    const other = ONE;
    await page.evaluate((path) => (window as unknown as { __reactRouterDataRouter: { navigate: (to: string) => Promise<void> } }).__reactRouterDataRouter.navigate(path), `/izakayas/${other}?locale=ja`);
    await expect(main(page).getByRole("heading", { level: 1 })).toHaveText(nameOf(other));
    await expect(checkinButton(page)).toHaveText(TEXTS.ja.button);
    await expect(checkinButton(page)).not.toHaveAttribute("aria-busy", "true");

    // 止めていた要求を通し、応答が届いた（または取り消された）後も、移った先は前の店の結果を受けない
    release();
    await settled;
    await page.waitForTimeout(500); // 応答を扱う描画を待つ（前の店の結果が出るなら、この間に出る）
    await expect(checkinButton(page)).toHaveText(TEXTS.ja.button);
    await expect(checkinArea(page)).not.toContainText("来店");
    await expect(actionNotice(page)).toHaveCount(0); // 前の店の「チェックインしました」の帯も出ない
  });
});

test.describe("自分の来店回数を見る（US2）", () => {
  test("合成の旧ユーザー: 一覧・近い10件・マイページで「来店 3回」、詳細で回数と最後の日。0回の店と旅程表の店のカードには出ない", async ({ page, context }) => {
    await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
    await open(page, "/", { locale: "ja" });
    await loginViaNav(page, "ja");

    const lastOf = (shop: number) =>
      SYNTHETIC_CHECKINS.filter((c) => c.userId === 1 && c.izakayaId === shop)
        .map((c) => c.visitDay)
        .sort()
        .at(-1)!;
    const cardOf = (id: number) => page.getByRole("article").filter({ has: page.getByRole("heading", { level: 2, name: nameOf(id), exact: true }) });

    // ふつうの一覧
    await open(page, "/izakayas", { locale: "ja" });
    await waitForHydration(page);
    await waitForSeedWritten(page);
    await expect(cardOf(THREE).getByTestId("izakaya-visits")).toHaveText("来店 3回");
    await expect(cardOf(ONE).getByTestId("izakaya-visits")).toHaveText("来店 1回");
    await expect(cardOf(TARGET).getByTestId("izakaya-visits")).toHaveCount(0);

    // 近い10件（店 1 のそばに立つ）
    await allowAt(context, northOf(locationOf(THREE), 10));
    await page.getByRole("button", { name: TEXTS.ja.nearby, exact: true }).click();
    await expect(page.getByTestId("izakaya-rank").first()).toBeVisible();
    await expect(cardOf(THREE).getByTestId("izakaya-visits")).toHaveText("来店 3回");

    // 詳細
    await openDetail(page, THREE, "ja");
    await expect(checkinArea(page)).toContainText(visitsText(3, lastOf(THREE), "ja"));

    // マイページのお気に入り（店 1 は旧ユーザーのお気に入り）
    await open(page, "/profile", { locale: "ja" });
    await waitForHydration(page);
    await expect(cardOf(THREE).getByTestId("izakaya-visits")).toHaveText("来店 3回");

    // 旅程表の詳細の店のカードには出ない
    await open(page, "/plans/1", { locale: "ja" });
    await waitForHydration(page);
    await expect(main(page)).not.toContainText("来店");
  });

  test("ほかの人・ログインしていない人には、旧ユーザーの回数が出ない", async ({ page }, testInfo) => {
    await loginAsNew(page, testInfo, "ja");
    await open(page, "/izakayas", { locale: "ja" });
    await waitForHydration(page);
    await expect(page.getByTestId("izakaya-visits")).toHaveCount(0);
    await openDetail(page, THREE, "ja");
    await expect(checkinArea(page)).not.toContainText("来店");

    await logoutViaProfile(page);
    await open(page, "/izakayas", { locale: "ja" });
    await waitForHydration(page);
    await expect(page.getByTestId("izakaya-visits")).toHaveCount(0);
    await openDetail(page, THREE, "ja");
    await expect(checkinArea(page)).not.toContainText("来店");
  });
});

test.describe("押せないときに理由が分かる（US3）", () => {
  test("位置情報を断ると、断られたときの文が出て、要求は出ず、押せる形に戻る", async ({ page }, testInfo) => {
    await loginAsNew(page, testInfo, "ja");
    // grantPermissions を呼ばない（Chromium は拒否として失敗を返す）
    const requests = recordCheckinRequests(page);
    await openDetail(page, TARGET, "ja");
    await checkinButton(page).click();
    await expect(actionNotice(page).getByRole("alert")).toContainText(TEXTS.ja.denied);
    await expect(checkinButton(page)).toHaveText(TEXTS.ja.button);
    await expect(checkinButton(page)).not.toHaveAttribute("aria-disabled", "true");
    expect(requests).toHaveLength(0);
  });

  for (const locale of ["ja", "en"] as const) {
    test(`300m 離れていると、切り上げた距離の文が出て、要求は出ない（${locale}）`, async ({ page, context }, testInfo) => {
      await loginAsNew(page, testInfo, locale);
      const here = northOf(locationOf(TARGET), 300);
      await allowAt(context, here);
      const requests = recordCheckinRequests(page);
      await openDetail(page, TARGET, locale);
      await checkinButton(page).click();
      await expect(actionNotice(page).getByRole("alert")).toContainText(TEXTS[locale].far(farLabel(distanceMeters(here, locationOf(TARGET)), locale)));
      await expect(checkinButton(page)).toHaveText(TEXTS[locale].button);
      expect(requests).toHaveLength(0);
    });
  }

  test("座標の無い店では、押せないボタンと添え書き（aria-describedby）", async ({ page }, testInfo) => {
    await loginAsNew(page, testInfo, "ja");
    await openDetail(page, NO_LOCATION, "ja");
    const button = checkinButton(page);
    await expect(button).toBeDisabled();
    await expect(button).toHaveAccessibleDescription(TEXTS.ja.noLocation);
  });

  test("ログインしていないと押してもすぐには移らず、「ログインが必要です」のシートが出る。「ログイン画面に進む」でログインすると同じ詳細へ戻る", async ({ page }, testInfo) => {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のチェックインの人" });
    await openDetail(page, TARGET, "ja");
    const url = page.url();
    const requests = recordCheckinRequests(page);
    await checkinArea(page).getByRole("button", { name: TEXTS.ja.button, exact: true }).click();
    const sheet = loginSheet(page, "ja");
    await expect(sheet).toBeVisible();
    // 開いたときはシートそのものにフォーカスする（詳細のほかのシートと同じ）
    await expect(sheet).toBeFocused();
    await expect(sheet).toHaveAccessibleDescription(TEXTS.ja.loginText);
    expect(page.url()).toBe(url);
    const login = sheet.getByRole("link", { name: TEXTS.ja.loginButton, exact: true });
    await expect(login).toHaveAttribute("href", `/login?locale=ja&return_to=${encodeURIComponent(`/izakayas/${TARGET}?locale=ja`)}`);
    await login.click();
    await expect(page).toHaveURL((u) => u.pathname === "/login" && u.searchParams.get("return_to") === `/izakayas/${TARGET}?locale=ja`);
    await waitForHydration(page);
    await loginPageButton(page, "ja").click();
    await expect(page).toHaveURL((u) => u.pathname === `/izakayas/${TARGET}`);
    await waitForHydration(page);
    await expect(checkinButton(page)).toHaveText(TEXTS.ja.button);
    expect(requests).toHaveLength(0);
  });

  for (const locale of ["ja", "en"] as const) {
    test(`ログインしていないときのシートは「${TEXTS[locale].loginClose}」・×・Esc で閉じ、フォーカスはボタンに戻る。要求は出ず、URL も変わらない（${locale}）`, async ({ page }) => {
      await openDetail(page, TARGET, locale);
      const url = page.url();
      const requests = recordCheckinRequests(page);
      const opener = checkinArea(page).getByRole("button", { name: TEXTS[locale].button, exact: true });
      const sheet = loginSheet(page, locale);

      await opener.click();
      await expect(sheet).toBeVisible();
      await expect(sheet.getByText(TEXTS[locale].loginText, { exact: true })).toBeVisible();
      // 下の「閉じる」（文字のボタン。読み上げの名前は右上の × と同じで、× はシートの中の最後に描かれる）
      await sheet.getByRole("button", { name: TEXTS[locale].loginClose, exact: true }).first().click();
      await expect(sheet).toHaveCount(0);
      await expect(opener).toBeFocused();

      // 右上の ×
      await opener.click();
      await expect(sheet).toBeVisible();
      await sheet.locator('[data-slot="sheet-close"]').click();
      await expect(sheet).toHaveCount(0);
      await expect(opener).toBeFocused();

      // Esc
      await opener.click();
      await expect(sheet).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      await expect(opener).toBeFocused();

      expect(page.url()).toBe(url);
      expect(requests).toHaveLength(0);
    });
  }

  test("JavaScript が動く前（サーバーの描画）は、ログインの画面へのふつうのリンク（戻り先は同じ詳細）", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await open(page, `/izakayas/${TARGET}`, { locale: "ja" });
    await expect(checkinArea(page).getByRole("link", { name: TEXTS.ja.button, exact: true })).toHaveAttribute(
      "href",
      `/login?locale=ja&return_to=${encodeURIComponent(`/izakayas/${TARGET}?locale=ja`)}`,
    );
    await context.close();
  });

  test("ログインが切れていると、ログインのボタンつきの帯が出て、行は作らない", async ({ page, context }, testInfo) => {
    await loginAsNew(page, testInfo, "ja");
    await allowAt(context, northOf(locationOf(TARGET), 30));
    await openDetail(page, TARGET, "ja");
    await context.clearCookies();
    await checkinButton(page).click();
    await expect(actionNotice(page).getByRole("alert")).toContainText(TEXTS.ja.sessionExpired);
    await expect(actionNotice(page).getByRole("link")).toBeVisible();
    await expect(checkinButton(page)).toHaveText(TEXTS.ja.button);
  });
});
