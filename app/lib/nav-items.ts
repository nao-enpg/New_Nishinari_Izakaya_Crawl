// ナビの項目の決まり（specs/009-design-refresh の data-model.md の 2、contracts/screens.md の 2、research.md R-03・R-08、FR-006・FR-007）。
// - 4項目（ホーム・さがす・旅程表・4つ目）。4つ目は、未ログインなら「ログイン」、ログイン中なら「マイページ」
// - 1〜3 と「マイページ」の href は、言語の指定を付ける前の道（LocaleLink が言語を保つ）
// - 「ログイン」の href は `/login?locale=<言語>` に `&return_to=<encodeURIComponent した値>` を続けた完全な URL（withLocale を通さない。F9 で消したヘッダーの LoginButton と同じ並び）。
//   戻り先は今の pathname + search（言語の指定とほかのクエリを含む）。/login にいるときは、今の return_to（無ければ付けない）をそのまま引き継ぐ
// - 戻り先の値の確かめ（sanitizeReturnTo）は /login の loader がするので、ここではしない
// - 規約・プライバシー・問い合わせ・エラーの画面では、どの項目も今いるとしない
import type { Locale } from "~/i18n";

export type NavItemId = "home" | "search" | "plans" | "account";

export interface NavItem {
  id: NavItemId;
  /** 1〜3 と「マイページ」は言語の指定を付ける前の道。「ログイン」は言語の指定まで付けた完全な URL */
  href: string;
  /** 辞書のキー */
  labelKey: string;
  /** lucide のアイコンの名前（R-08） */
  icon: "Home" | "Search" | "Route" | "UserRound" | "LogIn";
  /** 今いる画面か（aria-current="page"） */
  current: boolean;
}

export interface NavItemsInput {
  pathname: string;
  /** `?` から始まるクエリ（無ければ空） */
  search: string;
  locale: Locale;
  signedIn: boolean;
}

/** pathname が base そのものか、base の下の道（`base/…`）か */
function isUnder(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/** 「ログイン」の href（/login にいるときは今の return_to を引き継ぎ、無ければ付けない） */
function loginHref({ pathname, search, locale }: NavItemsInput): string {
  const returnTo = pathname === "/login" ? (new URLSearchParams(search).get("return_to") ?? "") : pathname + search;
  return `/login?locale=${locale}${returnTo === "" ? "" : `&return_to=${encodeURIComponent(returnTo)}`}`;
}

export function navItems(input: NavItemsInput): NavItem[] {
  const { pathname, signedIn } = input;
  const account: NavItem = signedIn
    ? { id: "account", href: "/profile", labelKey: "header.mypage", icon: "UserRound", current: isUnder(pathname, "/profile") }
    : { id: "account", href: loginHref(input), labelKey: "nav.login", icon: "LogIn", current: pathname === "/login" };
  return [
    { id: "home", href: "/", labelKey: "nav.home", icon: "Home", current: pathname === "/" },
    { id: "search", href: "/izakayas", labelKey: "nav.search", icon: "Search", current: isUnder(pathname, "/izakayas") },
    { id: "plans", href: "/plans", labelKey: "nav.plans", icon: "Route", current: isUnder(pathname, "/plans") },
    account,
  ];
}
