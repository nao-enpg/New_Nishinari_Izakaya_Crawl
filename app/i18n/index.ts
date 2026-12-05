// 自前の型付き辞書（T1 で決定、specs/001-foundation/research.md R-04、contracts/locale.md）。
// 表示言語は要求の URL の ?locale= だけで決める（Cookie や Accept-Language には頼らない。D-023）。
import { useLocation } from "react-router";

import { en } from "./en";
import { ja } from "./ja";

/** ja と同じ形（キー）を強制する型。en にキーが欠けると型エラーになる（現行の訳抜けを防ぐ） */
type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
export type Messages = Shape<typeof ja>;

export const LOCALES = ["ja", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "ja";

export const messages: Record<Locale, Messages> = { ja, en };
export { en, ja };

// 相対の URL を解くための仮のオリジン（結果にはパス・クエリ・# だけを使う）
const BASE = "http://localhost";

export function isLocale(value: unknown): value is Locale {
  return (LOCALES as readonly unknown[]).includes(value);
}

/**
 * 表示言語を決める。?locale= が2つ以上あるときは最後の値（現行の Rails と同じ）。
 * 有効なのは小文字の ja と en だけで、それ以外（無し・空・大文字・未知の値）は ja（S-05、D-009）。
 */
export function getLocale(url: URL): Locale {
  const last = url.searchParams.getAll("locale").at(-1);
  return isLocale(last) ? last : DEFAULT_LOCALE;
}

/** クエリ文字列（`?locale=en` など。空でもよい）から表示言語を決める */
export function getLocaleFromSearch(search: string): Locale {
  return getLocale(new URL(search, BASE));
}

/**
 * href の ?locale= だけを置き換える（無ければ足す。重複は1つにまとめる）。
 * ほかのクエリと # は残す（D-008）。サイト内のリンクと、言語の切り替えに使う。
 */
export function withLocale(href: string, locale: Locale): string {
  const url = new URL(href, BASE);
  url.searchParams.set("locale", locale);
  return url.pathname + url.search + url.hash;
}

/** 表示中の言語（今の URL から決める） */
export function useLocale(): Locale {
  return getLocaleFromSearch(useLocation().search);
}

/** 表示中の言語の辞書。`t.header.login` のように、道筋を省略せずに読む（test/i18n.test.ts がこの書き方を探す） */
export function useT(): Messages {
  return messages[useLocale()];
}
