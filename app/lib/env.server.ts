// サーバーだけで読む設定（specs/001-foundation/research.md R-07）。値は wrangler.jsonc の vars（秘密ではない）。
// 秘密の値は VITE_ で始まる変数に入れない（ブラウザ向けのバンドルに入るため。憲法 III）。
import { env } from "cloudflare:workers";

import { readFirebaseConfig, toBrowserFirebaseConfig, type FirebaseBrowserConfig } from "~/lib/auth/firebase-config.server";
import { readMapsConfig, type MapsConfig } from "~/lib/google/maps-config.server";

export type AppEnv = Env["APP_ENV"];

/** local・e2e・staging・production のどれか */
export function getAppEnv(): AppEnv {
  return env.APP_ENV;
}

/** GA4 の測定 ID。本番（と、E2E 用の偽物）だけにある（S-03） */
export function getGaMeasurementId(): string | null {
  return env.GA_MEASUREMENT_ID ?? null;
}

/**
 * ブラウザに渡す Firebase の設定（プロジェクトの ID と API キー。API キーはブラウザ向けの値。specs/003-auth-mypage の data-model.md の 8）。
 * 3つの設定がそろわない環境では null。サーバーだけが使う authDomain は返さない
 */
export function getBrowserFirebaseConfig(): FirebaseBrowserConfig | null {
  const config = readFirebaseConfig(env);
  return config === null ? null : toBrowserFirebaseConfig(config);
}

/**
 * ブラウザに渡す Maps の設定（ブラウザ用キーと Map ID。specs/004-izakaya の contracts/google.md の「設定」）。
 * キーが無い環境では null（写真の部品は代替の画像、地図の場所は出さない）。一覧・詳細・マイページの loader だけが、この結果を返す
 */
export function getMapsConfig(): MapsConfig | null {
  return readMapsConfig(env);
}
