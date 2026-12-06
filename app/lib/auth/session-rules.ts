// セッションの決まり（specs/003-auth-mypage の research.md R-03、data-model.md の sessions.id_hash・sessions.expires_at と 3 の __Host-session）。
// セッション ID の作り方・ハッシュ・Cookie の値の形・期限と延長の判定・Cookie の文字列を、ここの1か所に置く。
// 外の部品と Node の部品を読み込まない（Worker で動く WebCrypto だけを使う）。D1 の読み書きはここに置かない（app/lib/auth/session.server.ts と login.server.ts）。

/** セッションの Cookie の名前。__Host- の条件（Path=/、Secure、Domain なし）を満たす */
export const SESSION_COOKIE_NAME = "__Host-session";

/** セッションの有効な日数（最後に使ってから） */
export const SESSION_LIFETIME_DAYS = 30;
/** 期限が「今 + この日数」より前になったら延ばす（書き込みを1日に1回までに抑える。R-03） */
export const SESSION_EXTEND_THRESHOLD_DAYS = 29;
/** Cookie の Max-Age（秒）。期限の 30 日と同じ */
export const SESSION_MAX_AGE_SECONDS = SESSION_LIFETIME_DAYS * 86_400;
/** 期限切れのセッションを定期の処理が1回に消す件数の上限（data-model.md の 1、R-20） */
export const EXPIRED_SESSION_DELETE_LIMIT = 1000;
/** sessionStorage の login.pending を有効とみなす時間（ミリ秒。10 分。data-model.md の 3） */
export const LOGIN_PENDING_MAX_AGE_MS = 10 * 60 * 1000;

const DAY_MS = 86_400_000;
const SESSION_ID_BYTES = 32;
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
// 手元（http://localhost）でも Secure を付ける（F1 のフラッシュの Cookie と同じ。flash.server.ts）
const COOKIE_ATTRIBUTES = "Path=/; HttpOnly; Secure; SameSite=Lax";

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** 新しいセッション ID（32 バイトの乱数の base64url。43 文字） */
export function generateSessionId(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(SESSION_ID_BYTES)));
}

/** D1 に入れる値: セッション ID の SHA-256 の16進（64 文字）。セッション ID そのものは D1 に入れない */
export async function hashSessionId(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sessionId));
  return toHex(new Uint8Array(digest));
}

/** Cookie の値が、セッション ID の形（43 文字の base64url）か。合わなければ D1 に問い合わせない */
export function isSessionIdFormat(value: unknown): value is string {
  return typeof value === "string" && SESSION_ID_PATTERN.test(value);
}

/** 今から作るセッションの期限（今 + 30 日） */
export function sessionExpiresAt(now: Date): Date {
  return new Date(now.getTime() + SESSION_LIFETIME_DAYS * DAY_MS);
}

/** この日時より前の期限なら延ばす（今 + 29 日。SQL の `expires_at < ?` に渡す値） */
export function sessionExtendCutoff(now: Date): Date {
  return new Date(now.getTime() + SESSION_EXTEND_THRESHOLD_DAYS * DAY_MS);
}

/** 期限を延ばすか: expires_at が「今 + 29 日」より前（同じ時刻は延ばさない。SQL の条件と同じ） */
export function needsExtension(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() < sessionExtendCutoff(now).getTime();
}

/** ログイン・延長の応答に付ける Set-Cookie の値 */
export function serializeSessionCookie(sessionId: string): string {
  return `${SESSION_COOKIE_NAME}=${sessionId}; ${COOKIE_ATTRIBUTES}; Max-Age=${SESSION_MAX_AGE_SECONDS}`;
}

/** ログアウト・無効なセッションを読んだ応答で Cookie を消す Set-Cookie の値 */
export function clearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; ${COOKIE_ATTRIBUTES}; Max-Age=0`;
}
