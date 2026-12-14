// E2E の共通の部品（specs/001-foundation/research.md R-12）。
// - 外部（Google Fonts・GA・Google フォームなど）への通信は止める。テストは手元の vite preview だけを相手にする
// - 言語（?locale=）と配色（colorScheme）を切り替えて開く
// - Google の地図と写真の部品の通信先（GOOGLE_MAPS_HOSTS）への要求は、止めたうえで記録し、テストの終わりに0件であることを確かめる（起きたらそのテストを失敗にする）
// - GA の page_view を数える（dataLayer に積まれた記録を数える。Google には送らない）
// - CSP の違反（securitypolicyviolation）を、すべてのテストで集め、テストの終わりに0件であることを確かめる（差分台帳 A-003）。
//   違反をわざと起こすテストは、cspViolations を読んで確かめた後に空にする。browser.newContext() で作った別の文脈は集めない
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

/** Google の地図と写真の部品の通信先。E2E は偽の読み込み口を使うので、ここへの要求が起きたらそのテストを失敗にする（specs/004-izakaya の contracts/google.md） */
const GOOGLE_MAPS_HOSTS = new Set(["maps.googleapis.com", "maps.gstatic.com", "places.googleapis.com"]);

/** Google Fonts の CSS の代わりに返す、中身の無い CSS */
export const EMPTY_CSS = "/* blocked in e2e */";

/** CSP の違反の記録（指令と、止められた先のオリジンか種類だけ。パスとクエリは残さない） */
export interface CspViolation {
  directive: string;
  blocked: string;
}

export const test = base.extend<{ blockExternal: void; cspViolations: CspViolation[] }>({
  // すべてのテストで自動で効く。手元のサーバー以外への要求は止める。
  // Google Fonts の CSS だけは、中身の無い CSS を返す（止めると読み込みの失敗の扱いが入り、速さの測定がぶれるため）。
  // 個々のテストで page.route を足せば、そちらが先に効く。
  blockExternal: [
    async ({ context }, use) => {
      // 個々のテストの page.route が先に引き受けた要求は、ここに来ない。ホスト名だけを記録する（パスとクエリのキーを残さない）
      const googleMapsRequests: string[] = [];
      await context.route(
        (url) => !LOCAL_HOSTS.has(url.hostname),
        (route) => {
          const url = new URL(route.request().url());
          if (url.hostname === "fonts.googleapis.com") {
            return route.fulfill({ status: 200, contentType: "text/css", body: EMPTY_CSS });
          }
          if (GOOGLE_MAPS_HOSTS.has(url.hostname)) googleMapsRequests.push(url.hostname);
          return route.abort("blockedbyclient");
        },
      );
      await use();
      expect(googleMapsRequests, "E2E で Google の地図・写真の部品の通信先に要求が出た（偽の読み込み口を通っていない）").toEqual([]);
    },
    { auto: true },
  ],
  // すべてのテストで自動で効く。ページが開く前に聞き手を置き、違反を Playwright の側へ送る（画面を移っても続く）
  cspViolations: [
    async ({ context }, use) => {
      const violations: CspViolation[] = [];
      await context.exposeBinding("__e2eReportCspViolation", (_source, violation: CspViolation) => {
        violations.push(violation);
      });
      await context.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (event) => {
          let blocked = event.blockedURI;
          try {
            blocked = new URL(event.blockedURI).origin;
          } catch {
            // inline・eval・data などの種類はそのまま
          }
          const report = (window as unknown as { __e2eReportCspViolation?: (v: unknown) => void }).__e2eReportCspViolation;
          report?.({ directive: event.effectiveDirective, blocked });
        });
      });
      await use(violations);
      expect(violations, "CSP の違反が起きた（nonce の付け漏れか、許可の足りない通信先）").toEqual([]);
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
