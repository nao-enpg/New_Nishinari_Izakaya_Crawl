// E2E の共通の部品（specs/001-foundation/research.md R-12）。
// - 外部（Google Fonts・GA・Google フォームなど）への通信は止める。テストは手元の vite preview だけを相手にする
// - 言語（?locale=）と配色（colorScheme）を切り替えて開く
// - GA の page_view を数える（dataLayer に積まれた記録を数える。Google には送らない）
import { test as base, expect, type Page } from "@playwright/test";

export type Locale = "ja" | "en";
export type ColorScheme = "light" | "dark";

/** F1 の画面の一覧。ヘッダーとコントラストの E2E が使う。各ユーザーストーリーで足す。 */
export const F1_PAGES: readonly { name: string; path: string; status: number }[] = [
  { name: "トップ", path: "/", status: 200 },
  { name: "問い合わせ", path: "/contact", status: 200 },
  { name: "利用規約", path: "/terms", status: 200 },
  { name: "プライバシーポリシー", path: "/privacy_policy", status: 200 },
  { name: "404", path: "/no-such-page", status: 404 },
  { name: "500", path: "/__e2e/server-error", status: 500 },
];

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** Google Fonts の CSS の代わりに返す、中身の無い CSS */
export const EMPTY_CSS = "/* blocked in e2e */";

export const test = base.extend<{ blockExternal: void }>({
  // すべてのテストで自動で効く。手元のサーバー以外への要求は止める。
  // Google Fonts の CSS だけは、中身の無い CSS を返す（止めると読み込みの失敗の扱いが入り、速さの測定がぶれるため）。
  // 個々のテストで page.route を足せば、そちらが先に効く。
  blockExternal: [
    async ({ context }, use) => {
      await context.route(
        (url) => !LOCAL_HOSTS.has(url.hostname),
        (route) => {
          const url = new URL(route.request().url());
          if (url.hostname === "fonts.googleapis.com") {
            return route.fulfill({ status: 200, contentType: "text/css", body: EMPTY_CSS });
          }
          return route.abort("blockedbyclient");
        },
      );
      await use();
    },
    { auto: true },
  ],
});

export { expect };

/** パスに ?locale= を付ける（ほかのクエリは残す）。locale を省くと付けない。 */
export function withLocaleParam(path: string, locale?: Locale): string {
  if (!locale) return path;
  const url = new URL(path, "http://e2e.invalid");
  url.searchParams.set("locale", locale);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** 言語と配色を決めて画面を開く */
export async function open(
  page: Page,
  path: string,
  options: { locale?: Locale; colorScheme?: ColorScheme } = {},
) {
  await page.emulateMedia({ colorScheme: options.colorScheme ?? "light" });
  return page.goto(withLocaleParam(path, options.locale));
}

/** dataLayer に積まれた page_view の数（gtag("event", "page_view", …) の呼び出しの数） */
export async function countPageViews(page: Page): Promise<number> {
  return page.evaluate(() => {
    const layer = (window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [];
    return Array.from(layer).filter((entry) => entry?.[0] === "event" && entry?.[1] === "page_view").length;
  });
}
