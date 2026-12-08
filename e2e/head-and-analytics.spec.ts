// <head> の中身と計測（specs/001-foundation/spec.md の US4 シナリオ1〜3、contracts/head.md、research.md R-10・S-01・S-03、
// FR-019〜FR-025・FR-028、D-021・D-022）。
// - HTTP の応答の HTML を読み、要素が <head> の中に1つずつあり、<body> に無いことを確かめる
// - e2e の環境には偽の測定 ID があり、gtag.js への通信は止まる（e2e/fixtures.ts）。dataLayer に積まれた page_view を数える
import type { Page, Request } from "@playwright/test";

import { countPageViews, expect, F1_PAGES, open, test, withLocaleParam, type Locale } from "./fixtures";

const SITE_NAME: Record<Locale, string> = { ja: "西成泥酔旅行", en: "Nishinari Izakaya Crawl" };
const GA_ID = "G-E2ETEST000"; // wrangler.jsonc の env.e2e

type Attributes = Record<string, string>;

function decode(value: string): string {
  return value.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
}

function tags(html: string, name: string): Attributes[] {
  return [...html.matchAll(new RegExp(`<${name}\\b([^>]*)>`, "gi"))].map((match) =>
    // 属性の名前は大文字と小文字を区別しない（React は charSet と書く）
    Object.fromEntries([...match[1]!.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map((a) => [a[1]!.toLowerCase(), decode(a[2] ?? "")])),
  );
}

function splitHtml(html: string): { head: string; body: string } {
  const end = html.indexOf("</head>");
  expect(end, "</head> がある").toBeGreaterThan(0);
  return { head: html.slice(0, end), body: html.slice(end) };
}

test.describe("<head>（HTTP の応答の HTML）", () => {
  for (const target of F1_PAGES) {
    for (const locale of ["ja", "en"] as const) {
      test(`${target.name}（${target.path}）・${locale}`, async ({ request, baseURL }) => {
        const path = withLocaleParam(target.path, locale);
        const response = await request.get(path);
        expect(response.status()).toBe(target.status);
        const { head, body } = splitHtml(await response.text());
        const url = new URL(path, baseURL).toString();

        const metas = tags(head, "meta");
        const one = (key: string, attr: "name" | "property") => {
          const found = metas.filter((m) => m[attr] === key);
          expect(found, `${key} は1つ`).toHaveLength(1);
          return found[0]!.content;
        };
        expect(metas.filter((m) => "charset" in m).map((m) => m.charset?.toLowerCase())).toEqual(["utf-8"]);
        expect(one("viewport", "name")).toBe("width=device-width, initial-scale=1");
        const description = one("description", "name");
        expect(description).toMatch(/\S/);
        expect(one("og:site_name", "property")).toBe(SITE_NAME[locale]);
        expect(one("og:title", "property")).toBe(SITE_NAME[locale]);
        expect(one("og:description", "property")).toBe(description);
        expect(one("og:type", "property")).toBe("website");
        expect(one("og:url", "property")).toBe(url);
        expect(one("og:image", "property")).toBe(new URL("/images/ogp.png", baseURL).toString());
        expect(one("og:locale", "property")).toBe("ja_JP");
        expect(one("twitter:card", "name")).toBe("summary_large_image");
        expect(one("twitter:image", "name")).toBe(new URL("/images/ogp.png", baseURL).toString());
        expect(metas.filter((m) => m.name === "keywords")).toHaveLength(0);

        const titles = [...head.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => decode(m[1]!));
        expect(titles).toEqual([SITE_NAME[locale]]);

        const linksIn = (html: string, rel: string) => tags(html, "link").filter((l) => l.rel === rel).map((l) => l.href);
        expect(linksIn(head, "canonical")).toEqual([url]);
        expect(linksIn(head, "icon")).toEqual(["/favicon.ico"]);
        expect(linksIn(head, "apple-touch-icon")).toEqual(["/apple-touch-icon.png"]);

        // 本文の側に混ざらない（現行は <head> の中の Turbo Frame のせいで、本文に入っていた。D-021）
        expect(body).not.toMatch(/<title[\s>]/);
        expect(tags(body, "meta")).toEqual([]);
        expect(linksIn(body, "canonical")).toEqual([]);
        expect(linksIn(body, "icon")).toEqual([]);
      });
    }
  }
});

/** ページが gtag.js を読もうとした要求を集める */
function collectGtagRequests(page: Page): Request[] {
  const requests: Request[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).hostname === "www.googletagmanager.com") requests.push(request);
  });
  return requests;
}

test.describe("計測（GA4。e2e の環境）", () => {
  test("最初の表示・サイト内の移動・言語の切り替えのたびに page_view が1つずつ増え、同じ URL への移動では増えない", async ({ page }) => {
    const gtagRequests = collectGtagRequests(page);
    await open(page, "/");
    await expect.poll(() => countPageViews(page)).toBe(1);
    expect(gtagRequests.map((r) => r.url())).toEqual([`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`]);

    // 自動の page_view は切ってある（自前で送る）
    const config = await page.evaluate(() =>
      Array.from((window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer)
        .filter((entry) => entry[0] === "config")
        .map((entry) => [entry[1], entry[2]]),
    );
    expect(config).toEqual([[GA_ID, { send_page_view: false }]]);

    await page.getByRole("contentinfo").getByRole("link", { name: "お問い合わせ", exact: true }).click();
    await expect(page).toHaveURL(/\/contact\?locale=ja$/);
    await expect.poll(() => countPageViews(page)).toBe(2);

    await page.getByRole("banner").getByRole("link", { name: "EN", exact: true }).click();
    await expect(page).toHaveURL(/\/contact\?locale=en$/);
    await expect.poll(() => countPageViews(page)).toBe(3);

    // 同じ URL への移動
    await page.getByRole("banner").getByRole("link", { name: "EN", exact: true }).click();
    await expect(page).toHaveURL(/\/contact\?locale=en$/);
    await page.waitForTimeout(300);
    expect(await countPageViews(page)).toBe(3);

    await page.getByRole("banner").getByRole("link", { name: "Nishinari Izakaya Crawl", exact: true }).click();
    await expect(page).toHaveURL(/\/\?locale=en$/);
    await expect.poll(() => countPageViews(page)).toBe(4);
    expect(gtagRequests, "gtag.js は最初の1回だけ読む").toHaveLength(1);
  });

  test("送る page_view には、開いた URL と題名が入る", async ({ page, baseURL }) => {
    await open(page, "/contact", { locale: "en" });
    await expect.poll(() => countPageViews(page)).toBe(1);
    const event = await page.evaluate(() =>
      Array.from((window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer).find(
        (entry) => entry[0] === "event" && entry[1] === "page_view",
      )?.[2],
    );
    expect(event).toEqual({ page_location: new URL("/contact?locale=en", baseURL).toString(), page_title: SITE_NAME.en });
  });

  test("page_view の前に、gtag(\"set\", { page_location }) で絞った URL を送る（gtag.js が自動で送るイベントも、許可していないクエリを送らない。T061 のレビュー）", async ({
    page,
    baseURL,
  }) => {
    // 許可していないクエリ（合成の値）が付いた URL で開く
    await open(page, "/contact", { locale: "en" });
    await page.goto("/contact?locale=en&utm_source=synthetic&lat=1.23&q[name_cont]=a");
    await expect.poll(() => countPageViews(page)).toBeGreaterThanOrEqual(1);
    const entries = await page.evaluate(() =>
      Array.from((window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer).map((entry) => [entry[0], entry[1], entry[2]]),
    );
    const allowed = new URL("/contact?locale=en&q[name_cont]=a", baseURL).toString();
    const setIndex = entries.findIndex((entry) => entry[0] === "set" && (entry[1] as { page_location?: string }).page_location !== undefined);
    const viewIndex = entries.findIndex((entry) => entry[0] === "event" && entry[1] === "page_view");
    expect(setIndex).toBeGreaterThanOrEqual(0);
    expect(setIndex).toBeLessThan(viewIndex);
    expect((entries[setIndex]![1] as { page_location: string }).page_location).toBe(allowed);
    expect((entries[viewIndex]![2] as { page_location: string }).page_location).toBe(allowed);
    // 許可していないクエリは、どの記録にも無い
    expect(JSON.stringify(entries)).not.toContain("utm_source");
    expect(JSON.stringify(entries)).not.toContain("lat=1.23");
  });

  for (const path of ["/no-such-page", "/__e2e/server-error"]) {
    test(`エラーページ（${path}）では gtag.js を読み込まず、送らない`, async ({ page }) => {
      const gtagRequests = collectGtagRequests(page);
      await open(page, path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForTimeout(300);
      expect(gtagRequests).toHaveLength(0);
      expect(await countPageViews(page)).toBe(0);
    });
  }

  test("エラーページからトップへ戻ると、そこから送る", async ({ page }) => {
    await open(page, "/no-such-page");
    await page.getByRole("main").getByRole("link", { name: "トップへ戻る", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome to DEEP OSAKA");
    await expect.poll(() => countPageViews(page)).toBe(1);
    // gtag.js の <script> は1つだけ（React が足すものと、analytics.tsx が足すものが重ならない）
    await expect(page.locator('script[src^="https://www.googletagmanager.com/gtag/js"]')).toHaveCount(1);
  });

  test("gtag.js が読み込めなくても、画面の表示と移動は止まらない", async ({ page }) => {
    // e2e/fixtures.ts が、gtag.js への要求を止めている
    await open(page, "/");
    await page.getByRole("contentinfo").getByRole("link", { name: "利用規約", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("利用規約");
  });
});

test("Google Fonts の CSS が返ってこないときも、見出しが出る（FR-028、S-01）", async ({ page }) => {
  // 応答を返さずに保留する（route.* を呼ばない）
  await page.route("https://fonts.googleapis.com/**", () => {});
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 5_000 });
  await expect(page.getByRole("link", { name: "呑みに行く", exact: true })).toBeVisible();
});
