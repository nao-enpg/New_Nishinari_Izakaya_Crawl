// Firebase の SDK を扱う部品（specs/003-auth-mypage の contracts/session.md の「firebase-client の形」、research.md R-09、tasks.md T038）。
// 共有の流れ（login-flow.client.ts）が使うのは、始める（start）・結果を得る（getResult）・終える（signOut）と、先読み（preload）の4つだけ。
// - SDK（firebase/app・firebase/auth）は、使うときに import() する（ふつうの画面の最初の JavaScript に入れない）。
// - アプリと auth は、同じページの中で1回だけ作る（initializeAuth を2回呼ぶと投げるため）。
// - 本物の credential は endpoint が "/auth/session"、body が { idToken }。POST は共有の流れが行い、ここは fetch しない。
// - error に、SDK のエラーの中身（メールアドレスを含みうる）を入れない。console にも出さない。
// - preload: Google から戻ったかもしれないとき（login.pending がある）に、画面が動き出す前に SDK の取得を始め、apis.google.com へ先に接続する
//   （getRedirectResult が apis.google.com/js/api.js を読むため）。作る（initializeAuth）のは設定が要るので load のまま。
// E2E のビルドでは、このファイルが firebase-client.e2e.ts に替わる（T046）。同じ名前の4つの関数と型を持つこと。
import type { Auth } from "firebase/auth";

import type { FirebaseBrowserConfig } from "~/lib/auth/firebase-config.server";

export type { FirebaseBrowserConfig };

/** getResult の戻り値 */
export type LoginResult =
  | { kind: "credential"; endpoint: string; body: { idToken: string } }
  | { kind: "none" }
  | { kind: "cancelled" }
  /** network: SDK のエラーのコードが auth/network-request-failed（通信の失敗。specs/007-error-notices の research.md R-10） */
  | { kind: "error"; network: boolean };

/** 共有の流れが使う、この部品の4つの関数 */
export interface FirebaseClientApi {
  start(config: FirebaseBrowserConfig): Promise<void>;
  getResult(config: FirebaseBrowserConfig): Promise<LoginResult>;
  signOut(): Promise<void>;
  preload(): void;
}

type AuthModule = typeof import("firebase/auth");

interface Loaded {
  auth: Auth;
  sdk: AuthModule;
}

/** 取り消しとして扱う SDK のエラーのコード（結果を得るとき） */
const CANCELLED_CODES: readonly string[] = ["auth/user-cancelled", "auth/redirect-cancelled-by-user"];
/** 通信の失敗として扱う SDK のエラーのコード（結果を得るとき。R-10） */
const NETWORK_CODE = "auth/network-request-failed";

// 同じページの中で1回だけ作る
let loading: Promise<Loaded> | null = null;
let loaded: Loaded | null = null;

function load(config: FirebaseBrowserConfig): Promise<Loaded> {
  loading ??= (async () => {
    const [{ initializeApp }, sdk] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
    const app = initializeApp({ apiKey: config.apiKey, projectId: config.projectId, authDomain: location.host });
    const auth = sdk.initializeAuth(app, {
      persistence: sdk.browserSessionPersistence,
      popupRedirectResolver: sdk.browserPopupRedirectResolver,
    });
    loaded = { auth, sdk };
    return loaded;
  })();
  // 読み込みに失敗したときは、次の呼び出しでやり直せるようにする
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

function errorCode(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string") return error.code;
  return null;
}

/** getRedirectResult が読むスクリプトの置き場（先に接続しておく） */
const GAPI_ORIGIN = "https://apis.google.com";

/** SDK の取得を先に始め、apis.google.com へ先に接続する。何度呼んでも1回だけ。投げない */
let preloaded = false;
export function preload(): void {
  if (preloaded) return;
  preloaded = true;
  // 取得だけ（モジュールは import() の結果を共有するので、load がそのまま使う）。失敗は load がもう一度試す
  void import("firebase/app").catch(() => {});
  void import("firebase/auth").catch(() => {});
  try {
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = GAPI_ORIGIN;
    document.head.appendChild(link);
  } catch {
    // 先に接続できなくても、SDK がふつうに読む
  }
}

/** Google のアカウントの選択へ移る（prompt: select_account）。移った後は戻らない */
export async function start(config: FirebaseBrowserConfig): Promise<void> {
  const { auth, sdk } = await load(config);
  const provider = new sdk.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await sdk.signInWithRedirect(auth, provider);
}

/** Google から戻ったときの結果を得る */
export async function getResult(config: FirebaseBrowserConfig): Promise<LoginResult> {
  try {
    const { auth, sdk } = await load(config);
    const result = await sdk.getRedirectResult(auth);
    if (result === null) return { kind: "none" };
    return { kind: "credential", endpoint: "/auth/session", body: { idToken: await result.user.getIdToken() } };
  } catch (error) {
    const code = errorCode(error);
    if (code !== null && CANCELLED_CODES.includes(code)) return { kind: "cancelled" };
    // コードだけを見て、真偽だけを返す（エラーの中身は返さない）
    return { kind: "error", network: code === NETWORK_CODE };
  }
}

/** SDK 側のログイン状態を消す（セッションは自前の Cookie が持つので、SDK のログインは残さない）。失敗しても投げない */
export async function signOut(): Promise<void> {
  if (loaded === null) return;
  try {
    await loaded.sdk.signOut(loaded.auth);
  } catch {
    // 消せなくても、ログインの結果には関わらない（SDK の保存先はタブのセッションだけ）
  }
}
