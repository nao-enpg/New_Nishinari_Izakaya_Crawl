// Firebase の ID トークンの確かめ（specs/003-auth-mypage の research.md R-06、contracts/session.md の「ID トークンの確かめ」、
// FR-019・FR-020、憲法 III）。jose の `jwtVerify` で署名と主な項目を確かめ、jose が確かめないもの
// （未来の `iat`・`auth_time`、`aud` が文字列、`sub` の長さ、`sign_in_provider`、`identities["google.com"][0]` の形、ログインからの経過）を足す。
// 結果は `{ googleSub, name, authTime }` だけ（`email` は読まない）。失敗は理由のコードだけを持つ `IdTokenError`
// （トークン・本文の値・jose のエラーを持ち回らない。R-19）。ログを出さない。時刻は引数で渡す。
import { decodeProtectedHeader, errors, jwtVerify } from "jose";

import type { KeyStore } from "./firebase-keys.server";

/** 時計のずれの許容（秒） */
export const CLOCK_SKEW_SECONDS = 60;

export type IdTokenErrorCode =
  | "malformed"
  | "unsupported_alg"
  | "unknown_kid"
  | "bad_signature"
  | "expired"
  | "claim_invalid"
  | "not_google"
  | "stale_login"
  | "keys_unavailable";

/** 確かめに失敗した。理由のコードだけを持つ（`message` も同じコード。`cause` を持たない） */
export class IdTokenError extends Error {
  constructor(readonly code: IdTokenErrorCode) {
    super(code);
    this.name = "IdTokenError";
  }
}

/** 確かめた結果（data-model.md の 6 の `GoogleIdentity`） */
export interface GoogleIdentity {
  /** Google アカウントの ID（`firebase.identities["google.com"][0]`） */
  googleSub: string;
  /** Google の名前（前後の空白を除いた値）。無い・空白だけなら `null` */
  name: string | null;
  /** ログインした時刻（UNIX 秒） */
  authTime: number;
}

export interface VerifyIdTokenOptions {
  projectId: string;
  keys: KeyStore;
  /** 今の時刻 */
  now: Date;
  /** `auth_time` が「今 − この秒数」より後でなければ `stale_login`（セッションを作る口は 300） */
  maxAuthAgeSeconds: number;
}

const GOOGLE_SUB_PATTERN = /^[0-9]{1,64}$/;
const SUB_MAX_LENGTH = 128;

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function verifyIdToken(token: string, options: VerifyIdTokenOptions): Promise<GoogleIdentity> {
  const { projectId, keys, now, maxAuthAgeSeconds } = options;
  const nowSec = Math.floor(now.getTime() / 1000);

  // 形: 3つの部分。kid を選ぶためにヘッダーを先に読む
  if (typeof token !== "string" || token.split(".").length !== 3) throw new IdTokenError("malformed");
  let header;
  try {
    header = decodeProtectedHeader(token);
  } catch {
    throw new IdTokenError("malformed");
  }
  if (header.alg !== "RS256") throw new IdTokenError("unsupported_alg");
  if (typeof header.kid !== "string" || header.kid === "") throw new IdTokenError("unknown_kid");

  let key: CryptoKey | null;
  try {
    key = await keys.get(header.kid);
  } catch {
    // 置き場のエラーの中身は持ち回らない
    throw new IdTokenError("keys_unavailable");
  }
  if (key === null) throw new IdTokenError("unknown_kid");

  let payload;
  try {
    ({ payload } = await jwtVerify(token, key, {
      algorithms: ["RS256"],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`,
      requiredClaims: ["exp", "iat", "sub", "auth_time"],
      currentDate: now,
      clockTolerance: CLOCK_SKEW_SECONDS,
    }));
  } catch (e) {
    if (e instanceof errors.JWTExpired) throw new IdTokenError("expired");
    if (e instanceof errors.JWSSignatureVerificationFailed) throw new IdTokenError("bad_signature");
    if (e instanceof errors.JWTClaimValidationFailed) throw new IdTokenError("claim_invalid");
    if (e instanceof errors.JOSEAlgNotAllowed) throw new IdTokenError("unsupported_alg");
    throw new IdTokenError("malformed");
  }

  // jose が確かめないもの（jose 6.2.19 は、未来の iat を通し、aud は配列でもプロジェクトの ID を含めば通し、sub は項目の有無だけを見る）
  if (typeof payload.aud !== "string" || payload.aud !== projectId) throw new IdTokenError("claim_invalid");
  if (!isNumber(payload.iat) || payload.iat > nowSec + CLOCK_SKEW_SECONDS) throw new IdTokenError("claim_invalid");
  const sub = payload.sub;
  if (typeof sub !== "string" || sub.length < 1 || sub.length > SUB_MAX_LENGTH) throw new IdTokenError("claim_invalid");
  const authTime = payload["auth_time"];
  if (!isNumber(authTime) || authTime > nowSec + CLOCK_SKEW_SECONDS) throw new IdTokenError("claim_invalid");

  // ログインから maxAuthAgeSeconds 以内（境目は「より後」）
  if (authTime <= nowSec - maxAuthAgeSeconds) throw new IdTokenError("stale_login");

  // Google ログインだけを受け付ける
  const firebase = payload["firebase"];
  if (!isRecord(firebase) || firebase["sign_in_provider"] !== "google.com") throw new IdTokenError("not_google");
  const identities = firebase["identities"];
  const googleIds = isRecord(identities) ? identities["google.com"] : undefined;
  const googleSub = Array.isArray(googleIds) ? googleIds[0] : undefined;
  if (typeof googleSub !== "string" || !GOOGLE_SUB_PATTERN.test(googleSub)) throw new IdTokenError("not_google");

  const rawName = payload["name"];
  const name = typeof rawName === "string" && rawName.trim() !== "" ? rawName.trim() : null;

  return { googleSub, name, authTime };
}
