// 言語を保つリンクと JP / EN の切り替え（specs/001-foundation/contracts/locale.md、research.md R-05、D-008）。
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { LocaleLink, LocaleSwitcher } from "../app/components/locale-link";

function render(currentUrl: string, element: React.ReactNode): string {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[currentUrl]}>{element}</MemoryRouter>);
}

/** 描いた HTML から、hreflang の値ごとの href を取り出す */
function hrefsByHreflang(html: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of html.matchAll(/<a\b[^>]*>/g)) {
    const tag = match[0];
    const lang = tag.match(/\bhrefLang="([^"]*)"/i)?.[1];
    const href = tag.match(/\bhref="([^"]*)"/)?.[1];
    if (lang && href) result[lang] = href.replaceAll("&amp;", "&");
  }
  return result;
}

function firstHref(html: string): string | undefined {
  return html.match(/<a\b[^>]*\bhref="([^"]*)"/)?.[1]?.replaceAll("&amp;", "&");
}

describe("LocaleLink（contracts/locale.md「サイト内のリンク」）", () => {
  it.each([
    ["/", "/", "/?locale=ja"],
    ["/?locale=en", "/contact", "/contact?locale=en"],
    ["/?locale=en", "/izakayas?tag=1", "/izakayas?tag=1&locale=en"],
    ["/contact?locale=ja", "/terms", "/terms?locale=ja"],
    ["/?locale=fr", "/", "/?locale=ja"],
    ["/?locale=ja&locale=en", "/plans", "/plans?locale=en"],
  ] as const)("今の URL が %s のとき、%s へのリンクは %s", (current, to, expected) => {
    const html = render(current, <LocaleLink to={to}>link</LocaleLink>);
    expect(firstHref(html)).toBe(expected);
  });

  it("リンクの中身と、ほかの属性をそのまま渡す", () => {
    const html = render("/?locale=en", <LocaleLink to="/contact" className="x" aria-label="label">本文</LocaleLink>);
    expect(html).toContain('class="x"');
    expect(html).toContain('aria-label="label"');
    expect(html).toContain(">本文</a>");
  });
});

describe("LocaleSwitcher（contracts/locale.md「言語の切り替え」）", () => {
  it.each([
    ["/", { ja: "/?locale=ja", en: "/?locale=en" }],
    ["/contact?locale=ja", { ja: "/contact?locale=ja", en: "/contact?locale=en" }],
    ["/izakayas?tag=1&tag=2&locale=ja", { ja: "/izakayas?tag=1&tag=2&locale=ja", en: "/izakayas?tag=1&tag=2&locale=en" }],
    ["/izakayas?locale=en&locale=fr", { ja: "/izakayas?locale=ja", en: "/izakayas?locale=en" }],
    ["/?foo=1", { ja: "/?foo=1&locale=ja", en: "/?foo=1&locale=en" }],
  ] as const)("今の URL が %s のとき、JP と EN のリンク先はほかのクエリを残す", (current, expected) => {
    expect(hrefsByHreflang(render(current, <LocaleSwitcher />))).toEqual(expected);
  });

  it("JP と EN の文字を出す（header.locale_ja・header.locale_en）", () => {
    const html = render("/?locale=en", <LocaleSwitcher />);
    expect(html).toMatch(/>JP<\/a>/);
    expect(html).toMatch(/>EN<\/a>/);
  });
});

describe("LocaleSwitcher の種（F13。spec の FR-004、research.md R-04）", () => {
  /** href のクエリを、キーごとの値の並びにする（キーの順は問わない） */
  function params(href: string | undefined): Record<string, string[]> {
    const search = new URL(href!, "http://localhost").searchParams;
    return Object.fromEntries([...new Set(search.keys())].map((key) => [key, search.getAll(key)]));
  }

  /** 一覧の経路（id は routes/izakayas）の loader の値を持たせて描く（JavaScript が無いときのサーバーの描画） */
  function renderInList(url: string, seed: number | undefined): string {
    const router = createMemoryRouter(
      [{ id: "routes/izakayas", path: "/izakayas", loader: () => ({ seed }), Component: () => <LocaleSwitcher /> }],
      { initialEntries: [url], hydrationData: { loaderData: { "routes/izakayas": { seed } } } },
    );
    return renderToStaticMarkup(<RouterProvider router={router} />);
  }

  it("一覧で URL に種が無いときは、JP / EN の href に loader の種を付ける", () => {
    const hrefs = hrefsByHreflang(renderInList("/izakayas?locale=ja&shown=20", 777));
    expect(params(hrefs.ja)).toEqual({ locale: ["ja"], shown: ["20"], random: ["777"] });
    expect(params(hrefs.en)).toEqual({ locale: ["en"], shown: ["20"], random: ["777"] });
  });

  it("URL の種が loader の種と同じなら、そのまま", () => {
    const hrefs = hrefsByHreflang(renderInList("/izakayas?random=777&locale=ja", 777));
    expect(params(hrefs.en)).toEqual({ random: ["777"], locale: ["en"] });
  });

  it("URL の種が形に合わないときは、loader の種に置き換える", () => {
    const hrefs = hrefsByHreflang(renderInList("/izakayas?random=abc&locale=ja", 777));
    expect(params(hrefs.en)).toEqual({ locale: ["en"], random: ["777"] });
  });

  it("一覧でない画面（データの経路の外を含む）では種を付けない", () => {
    const hrefs = hrefsByHreflang(render("/contact?locale=ja", <LocaleSwitcher />));
    expect(hrefs.en).toBe("/contact?locale=en");
  });
});
