// サーバーだけで読む設定（specs/001-foundation/research.md R-07）。値は wrangler.jsonc の vars（秘密ではない）。
// 秘密の値は VITE_ で始まる変数に入れない（ブラウザ向けのバンドルに入るため。憲法 III）。
import { env } from "cloudflare:workers";

export type AppEnv = Env["APP_ENV"];

/** local・e2e・staging・production のどれか */
export function getAppEnv(): AppEnv {
  return env.APP_ENV;
}

/** GA4 の測定 ID。本番（と、E2E 用の偽物）だけにある（S-03） */
export function getGaMeasurementId(): string | null {
  return env.GA_MEASUREMENT_ID ?? null;
}
