// 暗い地だけの配色（specs/009-design-refresh の FR-001・FR-005、SC-002、research.md R-01・R-06、contracts/screens.md の 1、tasks.md T007）。
// - OS の配色の設定がライト（colorScheme: "light"）でもダーク（"dark"）でも、範囲に入る全部の画面（plan.md の Scale/Scope:
//   トップ・居酒屋の一覧と詳細・旅程表の一覧・詳細・作成・編集・公開・マイページ・名前の編集・ログイン・問い合わせ・規約・プライバシー・エラーページ・404）の
//   <html> の地の色（<html> の背景が透明なら、画面の地になる <body> の背景）が同じ暗い色（docs/design.md の 1 の `--background` #07091a）で、
//   <html> の計算後の `color-scheme` が `dark`
//   - 「公開」は、他人の公開中の旅程表の詳細（合成データの旅程表 5。ログインしていない人が見る画面）
//   - 「エラーページ」は 500 のエラーページ（E2E の環境だけの /__e2e/server-error）
// - 入力欄（input・textarea・select と shadcn/ui の Input・Textarea）と outline のボタン（shadcn/ui の Button の variant="outline"）の
//   計算後のスタイル（地・枠・文字の色）が、ライトとダークの設定で同じ（`dark:` の class の取り残しを見つける。R-01）
// - 動きを減らす設定（reducedMotion: "reduce"）のとき、光の動き（animation・transition の長さ）が 0（FR-005、R-06）
// 合成データ（pnpm db:reset の後）だけを使う。ログインはテスト用ログイン（一意の googleSub と合成の名前）
import type { Page } from "@playwright/test";

import { waitForSeedIfList } from "./helpers/list-seed";
import { expect, open, test, type ColorScheme } from "./fixtures";
import { ERROR_NOTICE_TEXTS, planFields } from "./helpers/error-notices";
import { gotoAndHydrate, loginAtTop, waitForAnimations, WITH_DESCRIPTION_ID } from "./helpers/f4-screens";
import { uniqueGoogleSub, waitForHydration } from "./helpers/login";

/** 地の色（docs/design.md の 1 の `--background` #07091a）。sRGB の 0〜255 */
const DARK_BACKGROUND: readonly [number, number, number] = [0x07, 0x09, 0x1a];

const COLOR_SCHEMES: readonly ColorScheme[] = ["light", "dark"];

/** 合成の名前（ログインする新しい人） */
const SYNTHETIC_USER_NAME = "合成の暗い地の確かめ";
/** 合成の旅程表の名前（旅程表の詳細・編集の画面のために作る） */
const SYNTHETIC_PLAN_NAME = "合成の暗い地の旅程表";
/** 他人の公開中の旅程表（scripts/seed/synthetic.ts の旅程表 5。合成のユーザー2） */
const PUBLIC_PLAN_ID = 5;

interface ScreenContext {
  page: Page;
  colorScheme: ColorScheme;
  /** このテスト専用の Google アカウントの ID（ログインが要る画面だけが使う） */
  googleSub: string;
  /** 同じテストの中で、もうログインしている（ログインが要る画面は、ログインし直さずに開く） */
  alreadyLoggedIn?: boolean;
}

interface Screen {
  name: string;
  /** 画面を開き、動き出すのを待つ（配色は open() の emulateMedia で決まり、以降の移動でも続く） */
  open: (context: ScreenContext) => Promise<void>;
}

/** ログインしていない人が見る画面を開く（状態コードも確かめる） */
async function openPublic(page: Page, path: string, colorScheme: ColorScheme, status = 200): Promise<void> {
  const response = await open(page, path, { locale: "ja", colorScheme });
  expect(response?.status()).toBe(status);
  await waitForHydration(page);
  // 一覧では、種の書き込み（F13）を待つ
  await waitForSeedIfList(page);
}

/** ナビの「ログイン」と /login でログインしてから、画面を開く（もうログインしていれば、配色を決めて開き直すだけ） */
async function openLoggedIn(context: ScreenContext, path: string): Promise<void> {
  if (context.alreadyLoggedIn === true) {
    await open(context.page, path, { locale: "ja", colorScheme: context.colorScheme });
    await waitForHydration(context.page);
    return;
  }
  await loginAtTop(context.page, "ja", context.colorScheme, context.googleSub, SYNTHETIC_USER_NAME);
  await gotoAndHydrate(context.page, path, "ja");
}

/** ログインしてから、作成の画面で合成の旅程表を作り、その番号を返す（詳細の画面に移った状態） */
async function loginAndCreatePlan(context: ScreenContext): Promise<number> {
  const { page } = context;
  await openLoggedIn(context, "/plans/new");
  await planFields(page, "ja").name.fill(SYNTHETIC_PLAN_NAME);
  await page.getByRole("main").getByRole("button", { name: ERROR_NOTICE_TEXTS.ja.create, exact: true }).click();
  await expect(page).toHaveURL(/\/plans\/[1-9][0-9]*\?locale=ja$/);
  await waitForHydration(page);
  return Number(new URL(page.url()).pathname.split("/").at(-1));
}

/** 範囲に入る全部の画面（plan.md の Scale/Scope） */
const SCREENS: readonly Screen[] = [
  { name: "トップ（/）", open: ({ page, colorScheme }) => openPublic(page, "/", colorScheme) },
  { name: "居酒屋の一覧（/izakayas）", open: ({ page, colorScheme }) => openPublic(page, "/izakayas", colorScheme) },
  { name: "居酒屋の詳細（/izakayas/:id）", open: ({ page, colorScheme }) => openPublic(page, `/izakayas/${WITH_DESCRIPTION_ID}`, colorScheme) },
  { name: "旅程表の一覧（/plans）", open: ({ page, colorScheme }) => openPublic(page, "/plans", colorScheme) },
  { name: "旅程表の公開（他人の公開中の旅程表の詳細）", open: ({ page, colorScheme }) => openPublic(page, `/plans/${PUBLIC_PLAN_ID}`, colorScheme) },
  { name: "旅程表の作成（/plans/new）", open: (context) => openLoggedIn(context, "/plans/new") },
  {
    name: "旅程表の詳細（持ち主）",
    open: async (context) => {
      await loginAndCreatePlan(context);
    },
  },
  {
    name: "旅程表の編集（/plans/:id/edit）",
    open: async (context) => {
      const id = await loginAndCreatePlan(context);
      await gotoAndHydrate(context.page, `/plans/${id}/edit`, "ja");
    },
  },
  { name: "マイページ（/profile）", open: (context) => openLoggedIn(context, "/profile") },
  { name: "名前の編集（/profile/edit）", open: (context) => openLoggedIn(context, "/profile/edit") },
  { name: "ログイン（/login）", open: ({ page, colorScheme }) => openPublic(page, "/login", colorScheme) },
  { name: "問い合わせ（/contact）", open: ({ page, colorScheme }) => openPublic(page, "/contact", colorScheme) },
  { name: "利用規約（/terms）", open: ({ page, colorScheme }) => openPublic(page, "/terms", colorScheme) },
  { name: "プライバシーポリシー（/privacy_policy）", open: ({ page, colorScheme }) => openPublic(page, "/privacy_policy", colorScheme) },
  { name: "エラーページ（500）", open: ({ page, colorScheme }) => openPublic(page, "/__e2e/server-error", colorScheme, 500) },
  { name: "404", open: ({ page, colorScheme }) => openPublic(page, "/no-such-page", colorScheme, 404) },
];

/** 画面の地の色と <html> の color-scheme。地の色は <html> の背景（透明なら <body> の背景）を、sRGB の 0〜255 と不透明度 0〜1 にしたもの */
async function readCanvas(page: Page): Promise<{ background: [number, number, number, number]; colorScheme: string }> {
  return page.evaluate(() => {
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
    const html = toRgba(getComputedStyle(document.documentElement).backgroundColor);
    const background = html[3] > 0 ? html : toRgba(getComputedStyle(document.body).backgroundColor);
    return { background, colorScheme: getComputedStyle(document.documentElement).colorScheme };
  });
}

// ---- 地の色と color-scheme（ライトとダークの両方の設定。FR-001、SC-002） ----------------------------

for (const colorScheme of COLOR_SCHEMES) {
  test.describe(`OS の配色の設定が ${colorScheme}`, () => {
    for (const screen of SCREENS) {
      test(`${screen.name}: 地が暗い色（#07091a）で、<html> の color-scheme が dark`, async ({ page }, testInfo) => {
        await screen.open({ page, colorScheme, googleSub: uniqueGoogleSub(testInfo) });
        const { background, colorScheme: computed } = await readCanvas(page);
        // 不透明で、#07091a（設定によらず同じ色）
        expect(background[3]).toBe(1);
        expect(background.slice(0, 3)).toEqual([...DARK_BACKGROUND]);
        expect(computed).toBe("dark");
      });
    }
  });
}

test("<head> の color-scheme と theme-color は暗い側の1つだけ（contracts/screens.md の 1）", async ({ page }) => {
  await openPublic(page, "/", "light");
  const colorSchemeMeta = page.locator('meta[name="color-scheme"]');
  await expect(colorSchemeMeta).toHaveCount(1);
  await expect(colorSchemeMeta).toHaveAttribute("content", "dark");
  // ライトとダークの2つの theme-color（media つき）は1つにする
  const themeColor = page.locator('meta[name="theme-color"]');
  await expect(themeColor).toHaveCount(1);
  await expect(themeColor).toHaveAttribute("content", "#07091a");
  await expect(themeColor).not.toHaveAttribute("media", /.+/);
});

// ---- 入力欄と outline のボタンの計算後のスタイル（ライトとダークで同じ。R-01） -----------------------------

/** 測った部品の計算後のスタイル */
interface ControlStyle {
  /** 部品の短い名前（失敗の文に出す。タグ・data-slot・data-variant・並びの番号） */
  key: string;
  kind: "input" | "outline-button";
  background: string;
  borderColors: string;
  color: string;
}

/** 画面の中の、見えている入力欄と outline のボタンの、計算後の地・枠・文字の色（並びは文書の順） */
async function measureControls(page: Page): Promise<ControlStyle[]> {
  return page.evaluate(() => {
    const selector = [
      '[data-slot="input"]',
      '[data-slot="textarea"]',
      '[data-slot="button"][data-variant="outline"]',
      'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="reset"])',
      "textarea",
      "select",
    ].join(", ");
    const elements = [...new Set(document.querySelectorAll<HTMLElement>(selector))];
    return elements
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
      })
      .map((element, index) => {
        const style = getComputedStyle(element);
        const isOutline = element.getAttribute("data-slot") === "button" && element.getAttribute("data-variant") === "outline";
        const slot = element.getAttribute("data-slot");
        return {
          key: `${index}: ${element.tagName.toLowerCase()}${slot === null ? "" : `[data-slot=${slot}]`}${isOutline ? "[data-variant=outline]" : ""}`,
          kind: isOutline ? ("outline-button" as const) : ("input" as const),
          background: style.backgroundColor,
          borderColors: [style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor].join(" "),
          color: style.color,
        };
      });
  });
}

interface ControlScreen {
  name: string;
  /** この画面に、入力欄と outline のボタンのどちらが少なくとも1つあるか */
  expects: readonly ControlStyle["kind"][];
  open: (context: ScreenContext) => Promise<void>;
}

/** 入力欄と outline のボタンが出る画面（ログインしていない画面と、ログイン中の作成・名前の編集の画面） */
const CONTROL_SCREENS: readonly ControlScreen[] = [
  {
    name: "居酒屋の一覧（店名検索の欄とタグの欄を開いた状態。現在地のボタン・地図のボタン）",
    expects: ["input", "outline-button"],
    open: async ({ page, colorScheme }) => {
      await openPublic(page, "/izakayas", colorScheme);
      const nameSearch = page.getByTestId("name-search");
      await nameSearch.locator("summary").click();
      await expect(nameSearch).toHaveAttribute("open", "");
      const tagSearch = page.getByTestId("tag-search");
      await tagSearch.locator("summary").click();
      await expect(tagSearch).toHaveAttribute("open", "");
    },
  },
  { name: "問い合わせ（/contact）", expects: ["input"], open: ({ page, colorScheme }) => openPublic(page, "/contact", colorScheme) },
  { name: "ログイン（/login。Google のログインのボタン）", expects: ["outline-button"], open: ({ page, colorScheme }) => openPublic(page, "/login", colorScheme) },
  { name: "旅程表の作成（/plans/new）", expects: ["input"], open: (context) => openLoggedIn(context, "/plans/new") },
  { name: "名前の編集（/profile/edit）", expects: ["input"], open: (context) => openLoggedIn(context, "/profile/edit") },
];

for (const screen of CONTROL_SCREENS) {
  test(`${screen.name}: 入力欄と outline のボタンの地・枠・文字の色が、ライトとダークの設定で同じ`, async ({ page }, testInfo) => {
    const googleSub = uniqueGoogleSub(testInfo);
    const measured: Record<ColorScheme, ControlStyle[]> = { light: [], dark: [] };
    for (const [index, colorScheme] of COLOR_SCHEMES.entries()) {
      // 設定ごとに開き直す（設定を途中で替えると、色の移り変わり〈transition〉の途中の値を読むため）。2回目はログインし直さない
      await screen.open({ page, colorScheme, googleSub, alreadyLoggedIn: index > 0 });
      await waitForAnimations(page);
      measured[colorScheme] = await measureControls(page);
    }
    for (const kind of screen.expects) {
      expect(measured.light.filter((control) => control.kind === kind).length, `${kind} が見つからない`).toBeGreaterThan(0);
    }
    expect(measured.dark).toEqual(measured.light);
  });
}

// ---- 動きを減らす設定（FR-005、R-06） --------------------------------------------------------------

/** 長さが 0 とみなす上限（秒）。`0.01ms` のような打ち消しの値も 0 とみなす */
const ZERO_DURATION_SECONDS = 0.001;

/** 動きの長さ（animation・transition）が 0 でない要素（と ::before・::after）。Google の部品（名前に - を含む要素）とその中は見ない */
async function movingElements(page: Page, limit: number): Promise<string[]> {
  return page.evaluate(
    ({ limit, zero }) => {
      /** "0s, 0.2s" や "150ms" を秒の並びにする */
      const seconds = (value: string): number[] =>
        value
          .split(",")
          .map((part) => part.trim())
          .filter((part) => part !== "")
          .map((part) => (part.endsWith("ms") ? parseFloat(part) / 1000 : parseFloat(part)));
      const describe = (element: Element, pseudo: string) => {
        const id = element.id === "" ? "" : `#${element.id}`;
        const classes = typeof element.className === "string" && element.className !== "" ? `.${element.className.trim().split(/\s+/).slice(0, 3).join(".")}` : "";
        return `${element.tagName.toLowerCase()}${id}${classes}${pseudo}`;
      };
      const found: string[] = [];
      const elements = [document.documentElement, ...document.querySelectorAll("*")];
      for (const element of elements) {
        if (found.length >= limit) break;
        // Google の部品（カスタム要素）とその中は、Google の見た目なので見ない
        let inCustom = false;
        for (let node: Element | null = element; node !== null; node = node.parentElement) {
          if (node.tagName.includes("-")) {
            inCustom = true;
            break;
          }
        }
        if (inCustom) continue;
        for (const pseudo of [null, "::before", "::after"] as const) {
          const style = getComputedStyle(element, pseudo);
          if (pseudo !== null && (style.content === "none" || style.content === "normal")) continue;
          const animation = style.animationName !== "none" ? Math.max(0, ...seconds(style.animationDuration)) : 0;
          const transition = Math.max(0, ...seconds(style.transitionDuration));
          if (animation >= zero || transition >= zero) {
            found.push(`${describe(element, pseudo ?? "")}: animation ${style.animationName} ${style.animationDuration}, transition ${style.transitionProperty} ${style.transitionDuration}`);
          }
        }
      }
      return found;
    },
    { limit, zero: ZERO_DURATION_SECONDS },
  );
}

test.describe("動きを減らす設定（reducedMotion: reduce）", () => {
  test.use({ reducedMotion: "reduce" });
  for (const screen of SCREENS) {
    test(`${screen.name}: 光の動き（animation・transition の長さ）が 0`, async ({ page }, testInfo) => {
      await screen.open({ page, colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
      expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
      expect(await movingElements(page, 20)).toEqual([]);
    });
  }
});
