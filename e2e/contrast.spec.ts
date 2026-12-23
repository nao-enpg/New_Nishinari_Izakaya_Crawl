// 配色のコントラストの自動の検査（specs/001-foundation/spec.md の US1 シナリオ6、FR-005・FR-035、research.md R-13）。
// F9（specs/009-design-refresh の FR-003・FR-017、SC-001、tasks.md T008）から、組は「スマホ（390×844）／パソコン（1280×800）× 日本語／英語 × OS のライト／ダークの設定」。
// 暗い地だけになるので、OS のライトの設定でも同じ暗い地で違反が 0 であることを確かめる（research.md R-01）。範囲は plan.md の Scale/Scope の全部の画面
// （トップ・居酒屋の一覧と詳細・旅程表の一覧・詳細・作成・編集・公開・マイページ・名前の編集・ログイン・問い合わせ・規約・プライバシー・エラーページ・404）。
// F1 の画面を開き、axe の color-contrast の違反が無いことを確かめる。
// F3 の画面（ログインの画面・ログイン中のナビ・マイページの表示と編集中・名前の編集の画面）も、同じ検査をする（tasks.md T077。D-019 は白地に白だった）。
// F4 の画面（一覧・詳細・マイページのお気に入り。tasks.md T057）も同じ検査をする。
// F5 の画面（旅程表一覧・作成〈失敗の知らせ〉・編集・詳細〈持ち主・他人の旅程表・載せていない店の印・並べ替えの失敗の知らせ〉・居酒屋一覧のプルダウン・マイページの旅程表。tasks.md T059）も同じ検査をする。axe が測るのは文字の色だけ（文字でない図形、たとえばハートの塗りや代替の画像のアイコンは測らない）。
// F8 の居酒屋一覧の段階表示（件数の文とボタン「次の10件を表示」「残りの◯件を表示」が出た状態。最初の10件と、1回押した後の残りの5件。
// specs/008-izakaya-list-more の research.md R-10、tasks.md T023。C-008 の 4.5:1）も同じ検査をする。状態は e2e/helpers/f8-screens.ts で開く。
// F7 の画面の下の帯（種類ごと）と、欄の下の理由・残りの文字数の超過の色（specs/007-error-notices の tasks.md T041）も同じ検査をする。
// フォーカスの輪（F9。docs/design.md の 1・5、research.md R-07）は、Tab で移したリンク・ボタン・入力欄の輪の色と、輪のすぐ外の地の色の比が 3:1 以上であることを、
// 写真の背景の無い画面（居酒屋の一覧。店名検索の欄を開く）で確かめる（axe は輪を測らない）。写真の上の半透明の枠の中の部品として、
// /login の Google のログインのボタンも同じ測り方で確かめる（輪の隙間は地の色に固める。T039 のレビュー）。
// 写真の上の文字（トップの入口の写真のカード〈T049〉と、写真の上の枠）は axe が判定できない（「要確認」になる）ため、
// test/node/contrast.test.ts が地の色（写真が白と黒のときの --photo-scrim）で確かめる。文字が --photo-scrim の地の上にあることは e2e/top.spec.ts が確かめる。
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { waitForSeedIfList } from "./helpers/list-seed";
import { expect, F1_PAGES, open, test, type ColorScheme, type Locale } from "./fixtures";
import { actionNotice } from "./helpers/action-notice";
import { openF3State, type F3State } from "./helpers/f3-screens";
import { openF4State, type F4State } from "./helpers/f4-screens";
import { openF5State, type F5State } from "./helpers/f5-screens";
import { openPlanCardMenu } from "./helpers/plan-card";
import { openF8State, type F8State } from "./helpers/f8-screens";
import { LEGACY_GOOGLE_SUB, loginPageButton, loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";
import { REVIEW_SHOP_MIXED } from "./helpers/reviews";

/** 画面の幅（FR-017・SC-001。スマホ 390×844、パソコン 1280×800） */
const DEVICES = [
  { name: "スマホ", viewport: { width: 390, height: 844 } },
  { name: "パソコン", viewport: { width: 1280, height: 800 } },
] as const;
/** OS の配色の設定（どちらでも暗い地で出る） */
const COLOR_SCHEMES = ["light", "dark"] as const;
const LOCALES = ["ja", "en"] as const;

/** axe の color-contrast の違反が無いこと */
async function expectNoContrastViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
  const summary = results.violations.flatMap((violation) =>
    violation.nodes.map((node) => `${node.target.join(" ")}: ${node.failureSummary ?? ""}`),
  );
  expect(summary).toEqual([]);
}

/** F1 の画面（トップ・問い合わせ・規約・プライバシー・404・500） */
function defineF1Tests(colorScheme: ColorScheme, locale: Locale): void {
  for (const target of F1_PAGES) {
    test(`${target.name}（${target.path}）: ${colorScheme}・${locale}`, async ({ page }) => {
      const response = await open(page, target.path, { locale, colorScheme });
      expect(response?.status()).toBe(target.status);
      await expectNoContrastViolations(page);
    });
  }
}

const F3_SCREENS: readonly { name: string; state: F3State }[] = [
  { name: "ログインの画面（/login）", state: "login" },
  { name: "ログイン中のトップ（ナビ）", state: "header-logged-in" },
  { name: "マイページ（表示）", state: "profile" },
  { name: "マイページ（その場の編集中）", state: "profile-inline-editing" },
  { name: "名前の編集の画面（/profile/edit）", state: "profile-edit" },
];

function defineF3Tests(colorScheme: ColorScheme, locale: Locale): void {
  for (const target of F3_SCREENS) {
    test(`F3 ${target.name}: ${colorScheme}・${locale}`, async ({ page }, testInfo) => {
      await openF3State(page, target.state, { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo) });
      await expectNoContrastViolations(page);
    });
  }
}

const F4_SCREENS: readonly { name: string; state: F4State; photoFallback?: boolean }[] = [
  { name: "一覧（初めの状態）", state: "list" },
  { name: "一覧（店名検索・タグの欄を開き、タグを選んだ状態）", state: "list-search" },
  { name: "一覧（ログイン中。店名検索・タグの欄を開き、タグを選び、ハートの塗りと白抜き）", state: "list-search-logged-in" },
  { name: "一覧（ログイン中。ハートの塗りと白抜き）", state: "list-logged-in" },
  { name: "一覧（地図を開いた状態）", state: "list-map" },
  { name: "一覧（近い10件）", state: "nearby" },
  { name: "一覧（位置情報の失敗の知らせ）", state: "nearby-failed" },
  { name: "一覧（写真の代替の画像）", state: "list", photoFallback: true },
  { name: "一覧（ログイン中。写真の代替の画像）", state: "list-search-logged-in", photoFallback: true },
  { name: "詳細（紹介文あり）", state: "detail" },
  { name: "詳細（紹介文なし）", state: "detail-no-description" },
  { name: "詳細（写真の代替の画像）", state: "detail", photoFallback: true },
  { name: "マイページのお気に入り", state: "profile-favorites" },
  { name: "マイページのお気に入り（写真の代替の画像）", state: "profile-favorites", photoFallback: true },
];

function defineF4Tests(colorScheme: ColorScheme, locale: Locale): void {
  for (const target of F4_SCREENS) {
    test(`F4 ${target.name}: ${colorScheme}・${locale}`, async ({ page }, testInfo) => {
      await openF4State(page, target.state, { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo), photoFallback: target.photoFallback });
      await expectNoContrastViolations(page);
    });
  }
}

const F5_SCREENS: readonly { name: string; state: F5State; openMenus?: boolean }[] = [
  { name: "旅程表一覧（未ログイン）", state: "plans-list" },
  // F22: 「編集」「削除」は「…」の中。閉じたままでは axe が見ないので、持ち主のカードの「…」を開いた形も確かめる
  { name: "旅程表一覧（ログイン中。「…」を閉じたカード）", state: "plans-list-logged-in" },
  { name: "旅程表一覧（ログイン中。「…」を開いて編集・削除）", state: "plans-list-logged-in", openMenus: true },
  { name: "作成（初め）", state: "plan-new" },
  { name: "作成（失敗の知らせ）", state: "plan-new-invalid" },
  { name: "編集", state: "plan-edit" },
  { name: "詳細（持ち主・公開中・Xに投稿）", state: "plan-show-owner" },
  { name: "詳細（他人の公開中の旅程表）", state: "plan-show-other" },
  { name: "詳細（載せていない店の印）", state: "plan-show-unlisted" },
  { name: "詳細（並べ替えの保存の失敗の知らせ）", state: "plan-reorder-failed" },
  // F23 から「旅程表に追加」は、丸いボタンの「旅程表追加」で開くシート（状態はシートを開いて選んだところ。specs/023-izakaya-reviews の tasks.md T047）
  { name: "居酒屋の詳細の「旅程表に追加」（F15。F23 からシート）", state: "izakayas-select" },
];

function defineF5Tests(colorScheme: ColorScheme, locale: Locale): void {
  for (const target of F5_SCREENS) {
    test(`F5 ${target.name}: ${colorScheme}・${locale}`, async ({ page }, testInfo) => {
      await openF5State(page, target.state, { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo) });
      if (target.openMenus) {
        const owned = page.getByRole("main").getByRole("article").filter({ has: page.locator("summary") });
        expect(await owned.count()).toBeGreaterThan(0);
        for (const card of await owned.all()) await openPlanCardMenu(card);
      }
      await expectNoContrastViolations(page);
    });
  }
}

const F8_SCREENS: readonly { name: string; state: F8State }[] = [
  { name: "居酒屋一覧（最初の10件。件数の文と「次の10件を表示」）", state: "more" },
  { name: "居酒屋一覧（1回押した後。件数の文と「残りの5件を表示」）", state: "remaining" },
];

function defineF8Tests(colorScheme: ColorScheme, locale: Locale): void {
  for (const target of F8_SCREENS) {
    test(`F8 ${target.name}: ${colorScheme}・${locale}`, async ({ page }) => {
      await openF8State(page, target.state, { locale, colorScheme });
      // 件数の文とボタンが、axe の測る範囲（画面の要素）に入っていることを先に確かめる
      await expect(page.getByRole("main").getByRole("status")).toBeVisible();
      await expect(page.getByTestId("izakaya-list-more")).toBeVisible();
      await expectNoContrastViolations(page);
    });
  }
}

// ---- F7 の帯と欄の下の理由（specs/007-error-notices の tasks.md T041） -----------------------------
// 画面の下の帯の色（種類ごと: 失敗〈danger〉・ログインが切れた／現在地〈alert〉・注意〈notice〉）と、欄の下の理由・残りの文字数の超過の色を、
// 幅 × OS の配色の設定 × 日本語と英語で確かめる。写真の上の面（マイページなど）は axe が判定できないので、ここでは写真の無い画面（作成の画面）で見る

type F7State = "bar-danger" | "bar-alert" | "bar-notice" | "field-errors";

const F7_TEXTS = {
  ja: { login: "Googleログイン", mypage: "マイページ", favorite: "お気に入り", nearby: "近くの10件", planName: "旅程タイトル", planDescription: "旅程の説明", create: "作成", down: "下へ" },
  en: { login: "Google Login", mypage: "My Page", favorite: "Favorite", nearby: "10 nearby", planName: "Plan Title", planDescription: "Plan Description", create: "Create", down: "Move down" },
} as const;

async function openF7State(page: Page, state: F7State, options: { locale: Locale; colorScheme: ColorScheme; googleSub: string; baseURL: string }): Promise<void> {
  const { locale, colorScheme } = options;
  const t = F7_TEXTS[locale];
  const main = page.getByRole("main");
  const login = async () => {
    await setE2eLogin(page, { result: "success", googleSub: options.googleSub, name: "合成のコントラストの確かめ" });
    await open(page, "/", { locale, colorScheme });
    await loginViaNav(page, locale);
  };
  switch (state) {
    case "bar-danger": {
      // ハートの送信を 500 にする → 帯にサーバーの失敗（danger）
      await login();
      await open(page, "/izakayas", { locale, colorScheme });
      await waitForHydration(page);
      // 種の書き込み（F13。帯は画面の移動で消える）を待ってから操作する
      await waitForSeedIfList(page);
      await page.route(
        (url) => url.pathname === "/favorites.data",
        (route) => route.fulfill({ status: 500, contentType: "text/plain", body: "server error" }),
      );
      await main.getByRole("article").first().getByRole("button", { name: t.favorite, exact: true }).click();
      await expect(actionNotice(page).getByRole("alert")).toBeVisible();
      break;
    }
    case "bar-alert": {
      // 位置情報の権限が無い → 帯に現在地の失敗（alert。D-030 のまま）
      await open(page, "/izakayas", { locale, colorScheme });
      await waitForHydration(page);
      // 種の書き込み（F13。帯は画面の移動で消える）を待ってから操作する
      await waitForSeedIfList(page);
      await main.getByRole("button", { name: t.nearby, exact: true }).click();
      await expect(actionNotice(page).getByRole("alert")).toBeVisible();
      break;
    }
    case "bar-notice": {
      // 別の要求で店を1つ外した後に並べ替える → 409 → 帯に注意（notice。役割は status）
      await login();
      await open(page, "/plans/new", { locale, colorScheme });
      await waitForHydration(page);
      await main.getByLabel(t.planName, { exact: true }).fill("合成のコントラストの旅程表");
      await main.getByRole("button", { name: t.create, exact: true }).click();
      await expect(page).toHaveURL(/\/plans\/[1-9][0-9]*\?locale=/);
      const planId = Number(new URL(page.url()).pathname.split("/").at(-1));
      for (const shop of [1, 2, 4]) {
        const added = await page.request.post("/izakaya_plans?locale=ja", {
          form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": String(shop) },
          headers: { Origin: options.baseURL },
          maxRedirects: 0,
        });
        expect(added.status()).toBe(303);
      }
      await open(page, `/plans/${planId}`, { locale, colorScheme });
      await waitForHydration(page);
      const itemId = await main
        .locator("form[action^='/izakaya_plans/']")
        .last()
        .evaluate((form) => Number(new URL((form as HTMLFormElement).action).pathname.split("/").at(-1)));
      const removed = await page.request.delete(`/izakaya_plans/${itemId}?locale=ja`, { headers: { Origin: options.baseURL }, maxRedirects: 0 });
      expect(removed.status()).toBe(303);
      await main.getByRole("button", { name: new RegExp(`^${t.down} `) }).first().click();
      await expect(actionNotice(page).getByRole("status")).toBeVisible();
      break;
    }
    case "field-errors": {
      // 作成の画面で 51 文字・501 文字を送る → 欄の下の理由と、残りの文字数の超過の文
      await login();
      await open(page, "/plans/new", { locale, colorScheme });
      await waitForHydration(page);
      await main.getByLabel(t.planName, { exact: true }).fill("あ".repeat(51));
      await main.getByLabel(t.planDescription, { exact: true }).fill("い".repeat(501));
      await main.getByRole("button", { name: t.create, exact: true }).click();
      await expect(main.getByLabel(t.planName, { exact: true })).toHaveAttribute("aria-invalid", "true");
      await expect(main.getByLabel(t.planDescription, { exact: true })).toHaveAttribute("aria-invalid", "true");
      break;
    }
  }
}

const F7_SCREENS: readonly { name: string; state: F7State }[] = [
  { name: "帯（失敗。danger）", state: "bar-danger" },
  { name: "帯（現在地の失敗。alert）", state: "bar-alert" },
  { name: "帯（並べ替えの組が合わない。notice）", state: "bar-notice" },
  { name: "欄の下の理由と残りの文字数の超過（作成の画面）", state: "field-errors" },
];

function defineF7Tests(colorScheme: ColorScheme, locale: Locale): void {
  for (const target of F7_SCREENS) {
    test(`F7 ${target.name}: ${colorScheme}・${locale}`, async ({ page, baseURL }, testInfo) => {
      await openF7State(page, target.state, { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo), baseURL: baseURL! });
      await expectNoContrastViolations(page);
    });
  }
}


// ---- フォーカスの輪（F9。docs/design.md の 1・5、research.md R-07、FR-003） -----------------------------
// Tab で移した部品（リンク・ボタン・入力欄）の輪の色（outline か、広がりのある box-shadow。半透明なら地に重ねた色）と、
// 輪のすぐ外の地の色（親から上へ、背景の色を重ねた色）の比を測る。輪のどれか1つが 3:1 以上であること。
// Google の部品（名前に - を含む要素）は Google の見た目なので測らない。写真の背景のある画面は地の色が決まらないので、写真の無い居酒屋の一覧で測る。
// ただし写真の上の半透明の枠の中の部品は、/login の Google のログインのボタンを1つ測る（地の色は枠と、その下の <body> の地を重ねた色。T039 のレビュー）

type FocusKind = "link" | "button" | "input";
interface FocusMeasure {
  kind: FocusKind | null;
  /** 測った要素の短い名前（失敗の文に出す。タグ・役割・文字の初め） */
  label: string;
  /** 輪の候補ごとの比（輪が無ければ空） */
  ratios: number[];
}

/** 今フォーカスのある要素の輪を測る（ページの中で計算する） */
async function measureFocusRing(page: Page): Promise<FocusMeasure | null> {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (element === null || element === document.body || element === document.documentElement) return null;
    if (element.tagName.includes("-")) return null;

    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    /** CSS の色（rgb・oklch・color-mix なども）を、sRGB の 0〜255 と不透明度 0〜1 にする */
    const toRgba = (css: string): [number, number, number, number] => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = "rgba(0, 0, 0, 0)";
      context.fillStyle = css;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [r!, g!, b!, a! / 255];
    };
    const over = (top: [number, number, number, number], bottom: [number, number, number]): [number, number, number] => [
      top[0] * top[3] + bottom[0] * (1 - top[3]),
      top[1] * top[3] + bottom[1] * (1 - top[3]),
      top[2] * top[3] + bottom[2] * (1 - top[3]),
    ];
    const luminance = ([r, g, b]: [number, number, number]) => {
      const channel = (v: number) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const ratio = (a: [number, number, number], b: [number, number, number]) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
      return (hi + 0.05) / (lo + 0.05);
    };

    // 輪のすぐ外の地: 親から上へ、背景の色を集め、上の層から重ねる（不透明になったところで止める。どこにも無ければ白）
    const layers: [number, number, number, number][] = [];
    for (let node = element.parentElement; node !== null; node = node.parentElement) {
      const color = toRgba(getComputedStyle(node).backgroundColor);
      if (color[3] > 0) layers.push(color);
      if (color[3] >= 1) break;
    }
    let background: [number, number, number] = [255, 255, 255];
    for (const layer of layers.reverse()) background = over(layer, background);

    // 輪の候補: 見える outline と、外側に広がる box-shadow（inset でなく、広がり > 0）
    const style = getComputedStyle(element);
    const candidates: string[] = [];
    if (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 1) candidates.push(style.outlineColor);
    const shadows: string[] = [];
    let depth = 0;
    let current = "";
    for (const ch of style.boxShadow === "none" ? "" : style.boxShadow) {
      if (ch === "(") depth += 1;
      if (ch === ")") depth -= 1;
      if (ch === "," && depth === 0) {
        shadows.push(current.trim());
        current = "";
      } else current += ch;
    }
    if (current.trim() !== "") shadows.push(current.trim());
    for (const shadow of shadows) {
      if (/\binset\b/.test(shadow)) continue;
      const color = shadow.match(/(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*(?:\([^()]*\)[^()]*)*\)|#[0-9a-fA-F]{3,8}/)?.[0];
      if (color === undefined) continue;
      const lengths = shadow.replace(color, "").match(/-?[\d.]+px/g)?.map(parseFloat) ?? [];
      const spread = lengths[3] ?? 0;
      if (spread > 0) candidates.push(color);
    }
    const ratios = candidates
      .map(toRgba)
      .filter((color) => color[3] > 0)
      .map((color) => ratio(over(color, background), background));

    const tag = element.tagName.toLowerCase();
    const type = (element.getAttribute("type") ?? "").toLowerCase();
    let kind: "link" | "button" | "input" | null = null;
    if (tag === "a" && element.hasAttribute("href")) kind = "link";
    else if (tag === "button" || tag === "summary" || (tag === "input" && ["submit", "button", "reset"].includes(type))) kind = "button";
    else if (tag === "textarea" || tag === "select" || (tag === "input" && !["hidden", "checkbox", "radio", "submit", "button", "reset"].includes(type))) kind = "input";
    const text = (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 20);
    return { kind, label: `${tag}${type === "" ? "" : `[${type}]`} ${text}`, ratios };
  });
}

/** 居酒屋の一覧で、Tab で部品を移りながら輪を測る。リンク・ボタン・入力欄をそれぞれ1つ以上測り、どれも 3:1 以上 */
function defineFocusRingTests(colorScheme: ColorScheme, locale: Locale): void {
  test(`フォーカスの輪（居酒屋の一覧。Tab で移したリンク・ボタン・入力欄）が 3:1 以上: ${colorScheme}・${locale}`, async ({ page }) => {
    await open(page, "/izakayas", { locale, colorScheme });
    await waitForHydration(page);
    await waitForSeedIfList(page);
    // 店名の入力欄はいつも出ている（F20）ので、ページの頭から Tab で移る

    const measured: FocusMeasure[] = [];
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press("Tab");
      const result = await measureFocusRing(page);
      if (result !== null && result.kind !== null) measured.push(result);
      const kinds = new Set(measured.map((m) => m.kind));
      if (kinds.size === 3 && measured.length >= 8) break;
    }

    for (const kind of ["link", "button", "input"] as const) {
      expect(measured.filter((m) => m.kind === kind).length, `Tab で移った ${kind} が無い`).toBeGreaterThan(0);
    }
    const failures = measured
      .filter((m) => m.ratios.length === 0 || Math.max(...m.ratios) < 3)
      .map((m) => `${m.label}: ${m.ratios.length === 0 ? "輪が無い" : `比 ${Math.max(...m.ratios).toFixed(2)}`}`);
    expect(failures).toEqual([]);
  });

  test(`フォーカスの輪（/login の Google のログインのボタン。写真の上の枠の中。Tab で移す）が 3:1 以上: ${colorScheme}・${locale}`, async ({ page }) => {
    await open(page, "/login", { locale, colorScheme });
    await waitForHydration(page);
    const button = loginPageButton(page, locale);
    await expect(button).toBeVisible();
    // Tab でボタンまで進む（ヘッダー・紹介のスライドの後）
    for (let i = 0; i < 40 && !(await button.evaluate((el) => el === document.activeElement)); i += 1) {
      await page.keyboard.press("Tab");
    }
    await expect(button).toBeFocused();
    const result = await measureFocusRing(page);
    expect(result, "フォーカスのある要素を測れない").not.toBeNull();
    expect(result!.kind, result!.label).toBe("button");
    expect(result!.ratios.length, `${result!.label}: 輪が無い`).toBeGreaterThan(0);
    expect(Math.max(...result!.ratios), result!.label).toBeGreaterThanOrEqual(3);
  });
}

// ---- F23 のクチコミの節と書くシート（specs/023-izakaya-reviews の contracts/screens.md の 4〜6・9、tasks.md T047） -----------------
// 旅程表追加のシートは、上の F5 の「izakayas-select」（シートを開いて選んだところ）で確かめる。
// クチコミの節（名前・匿名・自分の印と「…」を開いた）は、合成の旧ユーザー（LEGACY_GOOGLE_SUB。読むだけ）で REVIEW_SHOP_MIXED を開いて確かめる。
// 書くシート（匿名を選んだ状態）は、新しい人で同じ店を開いて「書く」でシートを開くだけ（送らない）

const F23_TEXTS = {
  ja: { write: "書く", sheetTitle: "クチコミを書く", mine: "自分" },
  en: { write: "Write", sheetTitle: "Write a review", mine: "You" },
} as const;

function defineF23Tests(colorScheme: ColorScheme, locale: Locale): void {
  const t = F23_TEXTS[locale];
  const section = (page: Page) => page.getByRole("main").locator('section[aria-labelledby="reviews"]');

  test(`F23 クチコミの節（名前・匿名・自分の印と「…」を開いた）: ${colorScheme}・${locale}`, async ({ page }) => {
    await setE2eLogin(page, { result: "success", googleSub: LEGACY_GOOGLE_SUB });
    await open(page, "/", { locale, colorScheme });
    await loginViaNav(page, locale);
    await open(page, `/izakayas/${REVIEW_SHOP_MIXED}`, { locale, colorScheme });
    await waitForHydration(page);
    const own = section(page).getByRole("article").filter({ has: page.locator("summary") });
    expect(await own.count()).toBeGreaterThan(0);
    await expect(own.first().getByText(t.mine, { exact: true })).toBeVisible();
    for (const article of await own.all()) {
      await article.locator("summary").click();
      await expect(article.locator("details")).toHaveAttribute("open", "");
    }
    await expectNoContrastViolations(page);
  });

  test(`F23 書くシート（匿名を選んだ状態）: ${colorScheme}・${locale}`, async ({ page }, testInfo) => {
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のコントラストの書く人" });
    await open(page, "/", { locale, colorScheme });
    await loginViaNav(page, locale);
    await open(page, `/izakayas/${REVIEW_SHOP_MIXED}`, { locale, colorScheme });
    await waitForHydration(page);
    await section(page).getByRole("button", { name: t.write, exact: true }).click();
    await expect(page.getByRole("dialog", { name: t.sheetTitle, exact: true })).toBeVisible();
    await expectNoContrastViolations(page);
  });
}

// 幅 × OS の配色の設定 × 言語の組で、全部の検査を回す（FR-017、SC-001）
for (const device of DEVICES) {
  test.describe(`${device.name}（${device.viewport.width}×${device.viewport.height}）`, () => {
    test.use({ viewport: device.viewport });
    for (const colorScheme of COLOR_SCHEMES) {
      for (const locale of LOCALES) {
        defineF1Tests(colorScheme, locale);
        defineF3Tests(colorScheme, locale);
        defineF4Tests(colorScheme, locale);
        defineF5Tests(colorScheme, locale);
        defineF8Tests(colorScheme, locale);
        defineF7Tests(colorScheme, locale);
        defineF23Tests(colorScheme, locale);
        defineFocusRingTests(colorScheme, locale);
      }
    }
  });
}
