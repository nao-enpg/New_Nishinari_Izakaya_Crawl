// フラッシュ（操作の結果の知らせ）の Cookie（specs/001-foundation/research.md R-08、contracts/http.md の Cookie、data-model.md の Flash）。
// Cookie には「種類:文言のキー」だけを入れ、文言そのものは入れない。表示する言語は、次の画面の言語になる。
// 知らない種類・キー・壊れた値は「なし」にする（書き換えられても、決まった文言しか出ない。署名は付けない）。
import { messages, type Messages } from "~/i18n";

export const FLASH_TYPES = ["success", "danger", "notice", "alert"] as const;
export type FlashType = (typeof FLASH_TYPES)[number];

/** 辞書の flash.messages の下のキー（F1 では空。使う機能（F3 以降）が足す） */
export type FlashKey = keyof Messages["flash"]["messages"] & string;
export const FLASH_MESSAGE_KEYS = Object.keys(messages.ja.flash.messages) as FlashKey[];

export interface Flash<K extends string = FlashKey> {
  type: FlashType;
  key: K;
}

const COOKIE_NAME = "flash";
// 手元（http://localhost）でも Secure を付ける（ブラウザは localhost を安全なものとして扱う）
const ATTRIBUTES = "Path=/; HttpOnly; Secure; SameSite=Lax";

/** 操作の後の応答に付ける Set-Cookie の値 */
export function serializeFlash(flash: Flash<string>): string {
  return `${COOKIE_NAME}=${flash.type}:${flash.key}; ${ATTRIBUTES}; Max-Age=60`;
}

/** 読んだ応答で Cookie を消す Set-Cookie の値 */
export function clearFlashCookie(): string {
  return `${COOKIE_NAME}=; ${ATTRIBUTES}; Max-Age=0`;
}

/** Cookie の見出しから flash の値を取り出す（無ければ undefined） */
function flashCookieValue(cookieHeader: string | null): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === COOKIE_NAME) return rest.join("=");
  }
  return undefined;
}

function isFlashType(value: string): value is FlashType {
  return (FLASH_TYPES as readonly string[]).includes(value);
}

/** Cookie を読む。allowedKeys は許す文言のキーの一覧（本番は FLASH_MESSAGE_KEYS。テストは任意のキーを渡す） */
export function readFlash<K extends string>(cookieHeader: string | null, allowedKeys: readonly K[]): Flash<K> | null {
  const value = flashCookieValue(cookieHeader);
  if (value === undefined) return null;
  const match = /^([a-z]+):([a-z0-9_]+)$/.exec(value);
  if (!match) return null;
  const [, type, key] = match as unknown as [string, string, string];
  if (!isFlashType(type)) return null;
  if (!(allowedKeys as readonly string[]).includes(key)) return null;
  return { type, key: key as K };
}

/** 要求の Cookie を読み、あれば（壊れていても）応答で消すための Set-Cookie の値も返す */
export function consumeFlash<K extends string>(
  request: Request,
  allowedKeys: readonly K[],
): { flash: Flash<K> | null; setCookie: string | null } {
  const header = request.headers.get("cookie");
  if (flashCookieValue(header) === undefined) return { flash: null, setCookie: null };
  return { flash: readFlash(header, allowedKeys), setCookie: clearFlashCookie() };
}
