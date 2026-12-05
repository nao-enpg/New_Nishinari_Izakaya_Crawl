import { createKeyStore } from "./firebase-keys.server";

/**
 * PoC（実機検証 T12）: Firebase の設定は wrangler.jsonc の vars から読む（どれも秘密情報ではない）。
 * - FIREBASE_PROJECT_ID: ID トークンの aud と iss の確認に使う
 * - FIREBASE_AUTH_DOMAIN: /__/auth/* の中継先（<プロジェクト>.firebaseapp.com）
 * - FIREBASE_API_KEY: ブラウザの SDK に渡す（Firebase の API キーは秘密として扱わなくてよい。公式 firebase.google.com/docs/projects/api-keys）
 * - SITE_ORIGIN: CSRF の確認に使うこのサイトのオリジン。リクエストの Host からは決めない
 */
export interface AuthEnv {
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_AUTH_DOMAIN?: string;
  FIREBASE_API_KEY?: string;
  SITE_ORIGIN?: string;
}

type EnabledAuthEnv = Required<AuthEnv>;

// isolate の間は公開鍵を使い回す
export const keys = createKeyStore();

export function authEnabled(env: AuthEnv): env is EnabledAuthEnv {
  return Boolean(env.FIREBASE_PROJECT_ID && env.FIREBASE_AUTH_DOMAIN && env.FIREBASE_API_KEY && env.SITE_ORIGIN);
}

/** ブラウザに渡す設定。authDomain は自サイトにして、/__/auth/* を中継する */
export function publicFirebaseConfig(env: EnabledAuthEnv) {
  return {
    apiKey: env.FIREBASE_API_KEY,
    projectId: env.FIREBASE_PROJECT_ID,
    authDomain: new URL(env.SITE_ORIGIN).host,
  };
}
