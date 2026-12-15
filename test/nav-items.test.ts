// ナビの項目の決まり（app/lib/nav-items.ts の navItems。specs/009-design-refresh の data-model.md の 2、contracts/screens.md の 2、
// research.md R-03・R-08、FR-006・FR-007、tasks.md T003）。
// 4項目（ホーム・さがす・旅程表・4つ目）。4つ目は、未ログインなら「ログイン」（/login への完全な URL）、ログイン中なら「マイページ」（/profile）。
// 今いる項目（aria-current="page" にするもの）と、「ログイン」の戻り先（今の pathname + search。/login では今の return_to を引き継ぐ）を確かめる。
// 戻り先の値の確かめ（自サイトの道だけ）は /login の loader がするので、この関数ではしない（data-model.md の 2）。合成の値だけを使う。
import { describe, expect, it } from "vitest";

import { navItems } from "../app/lib/nav-items";

type Input = Parameters<typeof navItems>[0];

/** 道（pathname）とクエリ（search）を分けて渡す */
function at(url: string, options: { signedIn: boolean; locale?: Input["locale"] }): ReturnType<typeof navItems> {
  const query = url.indexOf("?");
  const pathname = query < 0 ? url : url.slice(0, query);
  const search = query < 0 ? "" : url.slice(query);
  return navItems({ pathname, search, locale: options.locale ?? "ja", signedIn: options.signedIn });
}

/** 今いる項目の id（無ければ null。2つ以上あれば誤り） */
function currentId(items: ReturnType<typeof navItems>): string | null {
  const current = items.filter((item) => item.current);
  expect(current.length).toBeLessThanOrEqual(1);
  return current[0]?.id ?? null;
}

/** 「ログイン」の href の形（data-model.md の 2。`/login?locale=<言語>` に `&return_to=<encodeURIComponent した値>` を続ける） */
function loginHref(locale: Input["locale"], returnTo: string | null): string {
  return `/login?locale=${locale}${returnTo === null ? "" : `&return_to=${encodeURIComponent(returnTo)}`}`;
}

describe("項目の並びと中身（data-model.md の 2 のテーブル）", () => {
  it("未ログイン: ホーム・さがす・旅程表・ログインの4つ。名前は辞書のキー、アイコンは R-08", () => {
    const items = at("/izakayas?locale=ja", { signedIn: false });
    expect(items.map(({ id, labelKey, icon }) => ({ id, labelKey, icon }))).toEqual([
      { id: "home", labelKey: "nav.home", icon: "Home" },
      { id: "search", labelKey: "nav.search", icon: "Search" },
      { id: "plans", labelKey: "nav.plans", icon: "Route" },
      { id: "account", labelKey: "nav.login", icon: "LogIn" },
    ]);
  });

  it("ログイン中: 4つ目が「マイページ」（今の header.mypage）に替わる", () => {
    const items = at("/izakayas?locale=ja", { signedIn: true });
    expect(items.map(({ id, labelKey, icon }) => ({ id, labelKey, icon }))).toEqual([
      { id: "home", labelKey: "nav.home", icon: "Home" },
      { id: "search", labelKey: "nav.search", icon: "Search" },
      { id: "plans", labelKey: "nav.plans", icon: "Route" },
      { id: "account", labelKey: "header.mypage", icon: "UserRound" },
    ]);
  });

  it.each(["ja", "en"] as const)("1〜3 と「マイページ」の href は、言語の指定を付ける前の道（%s。LocaleLink が言語を保つ）", (locale) => {
    const search = `?locale=${locale}`;
    expect(at(`/plans${search}`, { signedIn: true, locale }).map((item) => item.href)).toEqual(["/", "/izakayas", "/plans", "/profile"]);
    expect(at(`/plans${search}`, { signedIn: false, locale }).slice(0, 3).map((item) => item.href)).toEqual(["/", "/izakayas", "/plans"]);
  });
});

describe("「ログイン」の href と戻り先（data-model.md の 2、contracts/screens.md の 2）", () => {
  it("戻り先は今の pathname + search（言語の指定とほかのクエリを含む）", () => {
    const account = at("/izakayas?locale=en&shown=20", { signedIn: false, locale: "en" })[3]!;
    expect(account.href).toBe(loginHref("en", "/izakayas?locale=en&shown=20"));
  });

  it.each([
    ["/", "ja"],
    ["/?locale=en", "en"],
    ["/izakayas/12?locale=ja", "ja"],
    ["/plans/new?locale=en", "en"],
    ["/contact?locale=ja", "ja"],
  ] as const)("%s: /login?locale=<言語>&return_to=<エンコードした今の画面>", (url, locale) => {
    expect(at(url, { signedIn: false, locale })[3]!.href).toBe(loginHref(locale, url));
  });

  it("/login にいるときは、今の return_to をそのまま引き継ぐ（/login そのものを戻り先にしない）", () => {
    const returnTo = "/plans/new?locale=ja";
    const url = `/login?locale=ja&return_to=${encodeURIComponent(returnTo)}`;
    expect(at(url, { signedIn: false })[3]!.href).toBe(loginHref("ja", returnTo));
  });

  it("/login に return_to が無ければ、return_to を付けない", () => {
    expect(at("/login?locale=en", { signedIn: false, locale: "en" })[3]!.href).toBe("/login?locale=en");
    expect(at("/login", { signedIn: false })[3]!.href).toBe("/login?locale=ja");
  });

  it("戻り先の値は確かめない（/login の loader に任せる。ここでは渡されたまま）", () => {
    const returnTo = "https://example.com/somewhere";
    const url = `/login?locale=ja&return_to=${encodeURIComponent(returnTo)}`;
    expect(at(url, { signedIn: false })[3]!.href).toBe(loginHref("ja", returnTo));
  });

  it("言語の指定は渡された locale から付ける（withLocale を通さない並び）", () => {
    const href = at("/izakayas?shown=20&locale=en", { signedIn: false, locale: "en" })[3]!.href;
    expect(href.startsWith("/login?locale=en&return_to=")).toBe(true);
    expect(href).toBe(loginHref("en", "/izakayas?shown=20&locale=en"));
  });
});

describe("今いる項目（data-model.md の 2 のテーブルの「今いるとする画面」）", () => {
  it.each([
    ["/", "home"],
    ["/izakayas", "search"],
    ["/izakayas/12", "search"],
    ["/plans", "plans"],
    ["/plans/new", "plans"],
    ["/plans/3", "plans"],
    ["/plans/3/edit", "plans"],
  ] as const)("%s は %s（ログインの有無によらない）", (pathname, id) => {
    expect(currentId(at(`${pathname}?locale=ja`, { signedIn: false }))).toBe(id);
    expect(currentId(at(`${pathname}?locale=ja`, { signedIn: true }))).toBe(id);
  });

  it.each(["/profile", "/profile/edit"])("ログイン中の %s は「マイページ」", (pathname) => {
    expect(currentId(at(`${pathname}?locale=ja`, { signedIn: true }))).toBe("account");
  });

  it("未ログインの /login は「ログイン」", () => {
    expect(currentId(at("/login?locale=ja", { signedIn: false }))).toBe("account");
    expect(currentId(at(`/login?locale=ja&return_to=${encodeURIComponent("/plans")}`, { signedIn: false }))).toBe("account");
  });

  it.each(["/terms", "/privacy_policy", "/contact", "/no-such-page"])(
    "%s（規約・プライバシー・問い合わせ・エラー）では、どれも今いるとしない",
    (pathname) => {
      expect(currentId(at(`${pathname}?locale=ja`, { signedIn: false }))).toBeNull();
      expect(currentId(at(`${pathname}?locale=ja`, { signedIn: true }))).toBeNull();
    },
  );

  it("言語の指定とほかのクエリは、今いる項目の決め方に関わらない", () => {
    expect(currentId(at("/izakayas?locale=en&shown=20", { signedIn: false, locale: "en" }))).toBe("search");
    expect(currentId(at("/?locale=en", { signedIn: true, locale: "en" }))).toBe("home");
  });
});
