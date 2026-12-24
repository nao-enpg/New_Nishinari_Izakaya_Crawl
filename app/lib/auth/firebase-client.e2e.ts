// firebase-client.ts の E2E のビルドだけの代わり（specs/003-auth-mypage の contracts/test-login.md の「ブラウザ側の差し替え」、research.md R-21、tasks.md T046）。
// vite.config.ts が、CLOUDFLARE_ENV が e2e のときだけ、~/lib/auth/firebase-client をこのファイルに替える。staging・本番・手元のビルドには入らない。
// - Firebase の SDK を読み込まない。Google にも Firebase にも届かない。
// - 本物と同じ名前の3つの関数（start・getResult・signOut）と型を持つ。ボタン・二重押し・login.pending・戻り先・移動・知らせは、共有の流れ（login-flow.client.ts）が本物と同じに行う。
// - 動きは、localStorage の e2e.login の指示に従う（Playwright が page.addInitScript で入れる）。
//     { result: "success", googleSub, name?, delayMs? } → 結果は credential（endpoint /__e2e/login、本文 { googleSub, name?, marker }）。
//                                                delayMs があれば、その時間だけ待ってから返す（Google から戻った後の待ちの間に画面を移るテスト）
//     { result: "bad_token" }                  → 結果は credential（endpoint /auth/session、本文 { idToken: JWT の形をしない値 }。malformed の 401）
//     { result: "cancel" }                     → 結果は none（何もしない）
//     { result: "sdk_error" }                  → 結果は error（network は偽。サーバーの失敗の知らせ）
//     { result: "network_error" }              → 結果は error（network は真。本物の auth/network-request-failed にあたる。通信の失敗の知らせ。
//                                                specs/007-error-notices の research.md R-10、tasks.md T045）
//     読めない・無い指示                        → 結果は error（network は偽）
// - 目印の値は、実行時に使う（本文の marker に入れる。使わない値は、ビルドで縮めるときに消えうるため）。
//   scripts/check-build-artifacts.ts と app/routes/e2e-login.ts の同じ値と、文字のまま合わせる（共有のモジュールにしない）。
// - POST は共有の流れが行い、ここは fetch しない。ID・名前を console に出さない。
import type { FirebaseBrowserConfig } from "~/lib/auth/firebase-config.server";

export type { FirebaseBrowserConfig };

const E2E_TEST_LOGIN_MARKER = "e2e-test-login-marker-f479742e20e8901a";

const INSTRUCTION_KEY = "e2e.login";

/** 通信の失敗でない error（sdk_error・読めない指示） */
const SERVER_ERROR: LoginResult = { kind: "error", network: false };

/** getResult の戻り値（本物の LoginResult と同じ形。本文だけが、テスト用ログインの形も取れる） */
export type LoginResult =
  | { kind: "credential"; endpoint: string; body: Record<string, unknown> }
  | { kind: "none" }
  | { kind: "cancelled" }
  | { kind: "error"; network: boolean };

/** 共有の流れが使う、この部品の4つの関数 */
export interface FirebaseClientApi {
  start(config: FirebaseBrowserConfig): Promise<void>;
  getResult(config: FirebaseBrowserConfig): Promise<LoginResult>;
  signOut(): Promise<void>;
  preload(): void;
}

/** Google へ移る代わりに、画面を読み直す（login.pending は共有の流れが書いてから呼ぶ） */
export async function start(_config: FirebaseBrowserConfig): Promise<void> {
  location.reload();
}

/** 指示に従って、戻ったときの結果を返す */
export async function getResult(_config: FirebaseBrowserConfig): Promise<LoginResult> {
  let value: unknown;
  try {
    const raw = window.localStorage.getItem(INSTRUCTION_KEY);
    if (raw === null) return SERVER_ERROR;
    value = JSON.parse(raw);
  } catch {
    return SERVER_ERROR;
  }
  if (typeof value !== "object" || value === null) return SERVER_ERROR;
  const { result, googleSub, name } = value as Record<string, unknown>;
  switch (result) {
    case "success": {
      if (typeof googleSub !== "string") return SERVER_ERROR;
      const { delayMs } = value as Record<string, unknown>;
      if (typeof delayMs === "number" && Number.isFinite(delayMs) && delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(delayMs, 30_000)));
      }
      const body: Record<string, unknown> = { googleSub, marker: E2E_TEST_LOGIN_MARKER };
      if (typeof name === "string") body.name = name;
      return { kind: "credential", endpoint: "/__e2e/login", body };
    }
    case "bad_token":
      // JWT の形（ピリオドで区切った3つの部分）をしない値。公開鍵を取りに行く前に malformed の 401 になる
      return { kind: "credential", endpoint: "/auth/session", body: { idToken: "e2e-not-a-jwt" } };
    case "cancel":
      return { kind: "none" };
    case "network_error":
      return { kind: "error", network: true };
    default:
      // sdk_error と、知らない指示
      return SERVER_ERROR;
  }
}

/** SDK 側のログイン状態は無いので、何もしない */
export async function signOut(): Promise<void> {}

/** 読み込む SDK が無いので、何もしない */
export function preload(): void {}
