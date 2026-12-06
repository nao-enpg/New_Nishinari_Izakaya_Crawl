// ログインの戻り先の確かめ（specs/003-auth-mypage の research.md R-10、contracts/session.md の「戻り先の確かめ」、FR-004）。
// サーバー（/login の loader・/auth/session・/__e2e/login）とブラウザ（ヘッダーのボタン）の両方で使う純粋な関数。外の部品と Node の部品を読み込まない。
// 受け付けたら「正規化した後のパスとクエリ」を返し、受け付けなければ null（呼ぶ側がトップの /?locale=<言語> にする）。最後に確かめるのはサーバー。
import type { Locale } from "~/i18n";

/** 戻り先の長さの上限（文字数） */
export const RETURN_TO_MAX_LENGTH = 2048;

// 制御文字（U+0000〜U+001F、U+007F）。URL の解釈は、タブと改行を黙って消す
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
// ログインの繰り返しと内部の口へ移さない。パスの先頭がこれらで始まるものを受け付けない
const BLOCKED_PREFIXES = ["/login", "/logout", "/auth/", "/__/", "/__e2e/"];

/** トップ（`/?locale=<言語>`）。戻り先が無いか、受け付けなかったときの移り先 */
export function topPath(locale: Locale): string {
  return `/?locale=${locale}`;
}

// `/` で始まり、`//` と `/\` で始まらず、`\` と制御文字を含まない
function hasSafeShape(value: string): boolean {
  return (
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.startsWith("/\\") &&
    !value.includes("\\") &&
    !CONTROL_CHARS.test(value)
  );
}

function pathOf(value: string): string {
  const end = value.search(/[?#]/);
  return end === -1 ? value : value.slice(0, end);
}

function isBlockedPath(path: string): boolean {
  return path.endsWith(".data") || BLOCKED_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

/**
 * 戻り先を確かめる。受け付けたら正規化した後のパスとクエリ（`#` から後ろは捨てる）、受け付けなければ null。
 * origin はサイトのオリジン（サーバーは要求の URL から、ブラウザは location.origin）。
 */
export function sanitizeReturnTo(value: string | null | undefined, origin: string): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > RETURN_TO_MAX_LENGTH) return null;

  // 入力どおりの値と、デコードした値の両方に形の決まりを当てる（%2F%2F や %5C で形を隠せないように）
  const decoded = safeDecode(value);
  if (decoded === null) return null;
  if (!hasSafeShape(value)) return null;
  if (!hasSafeShape(decoded)) return null;

  let url: URL;
  try {
    url = new URL(value, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;

  // 正規化した後（ドット区間を除いた後）のパスにも、形の決まりと拒むパスを当てる
  const normalized = url.pathname + url.search;
  if (!hasSafeShape(normalized)) return null;
  const decodedPath = safeDecode(url.pathname);
  if (decodedPath === null || !hasSafeShape(decodedPath)) return null;

  for (const path of [pathOf(decoded), url.pathname, decodedPath]) {
    if (isBlockedPath(path)) return null;
  }
  return normalized;
}

/** 戻り先を確かめ、受け付けなければ、その言語のトップを返す */
export function resolveReturnTo(value: string | null | undefined, origin: string, locale: Locale): string {
  return sanitizeReturnTo(value, origin) ?? topPath(locale);
}
