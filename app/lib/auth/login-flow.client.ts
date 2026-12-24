// ブラウザ側のログインの流れ（specs/003-auth-mypage の contracts/session.md の「ブラウザ側のログインの流れ」、research.md R-09、tasks.md T038）。
// - start: ヘッダーのボタンを押したとき。アプリ内ブラウザなら、案内を出して終わる（R-13）。そうでなければ login.pending を書いてから、Google のアカウントの選択へ移る
// - resume: Google から戻ったとき（root の Layout の中の部品 LoginFlowBridge の副作用）。結果を /auth/session へ POST し、200 なら戻り先へ移る
// - onPageShow: bfcache で戻ったとき。ボタンを押せる状態に戻し、login.pending があれば resume を動かす
// - warmUp: 画面が動き出す前（root の読み込み時）。login.pending があるときだけ、SDK の読み込みを先に始める（client.preload）
// 結果を待つ間に利用者が別の画面へ移っていたら（currentPlace が resume の始めと違えば）、時間差で元の画面へ飛ばさず、
// その画面に留まって onSignedInHere を呼ぶ（画面の読み直しと成功の知らせは呼ぶ側。2026-12-24 Nao の選択）。
// 二重押しはメモリの中の印で防ぐ（login.pending は「Google から戻ったか」の判定にだけ使う。data-model.md の 3）。
// 失敗は、通信の失敗（network）とサーバーの失敗（server）に分けて onFailure に渡す（specs/007-error-notices の research.md R-10、tasks.md T044）。
//   network: /auth/session に届かない（fetch が投げた）、SDK の読み込み・開始が投げた、Google から戻った結果が auth/network-request-failed
//   server: /auth/session が 200 以外（確かめの失敗の 401 を含む）か本文が読めない、Google から戻った結果がほかの error、設定が無い
//   取り消し（cancelled・none）は何も出さない。送る中身・送り先・本文の確かめは変えない（分け方だけ）。
// テストできるよう、外の部品（SDK・sessionStorage・fetch・移動・時計）は createLoginFlow に渡す。アプリでは getLoginFlow() の1つの実体を使う。
// `.client` の名前なので、サーバーの描画には入らない（サーバーでは読み込まれず、画面の描画からは呼ばない）。
import type { ActionFailure } from "~/lib/action-failure";
import { isInAppBrowser } from "~/lib/auth/in-app-browser";
import * as firebaseClient from "~/lib/auth/firebase-client";
import type { FirebaseBrowserConfig, FirebaseClientApi } from "~/lib/auth/firebase-client";
import { sanitizeReturnTo, topPath } from "~/lib/auth/return-to";
import { LOGIN_PENDING_MAX_AGE_MS } from "~/lib/auth/session-rules";
import type { Locale } from "~/i18n";

const PENDING_KEY = "login.pending";
// Firebase の SDK が sessionStorage に残す値の名前の頭（signInWithRedirect の途中の状態など）
const FIREBASE_KEY_PREFIX = "firebase:";

export type LoginFlowStatus = "idle" | "busy";

/** ログインの失敗の種類（帯の文を noticeKeyFor("login", …) で選ぶ） */
type LoginFailure = Extract<ActionFailure, "network" | "server">;

/** /auth/session への POST の結果 */
type PostResult = { ok: true; redirectTo: string } | { ok: false; failure: LoginFailure };

export interface LoginFlowDeps {
  client: FirebaseClientApi;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  /** 画面を移る（location.replace） */
  replace: (url: string) => void;
  now: () => number;
  /** サイトのオリジン（location.origin） */
  origin: string;
  /** 利用者エージェント（navigator.userAgent）。アプリ内ブラウザの判定に使う */
  userAgent: string;
}

export interface LoginFlowOptions {
  /** null は、この環境に Firebase の設定が無いこと */
  config: FirebaseBrowserConfig | null;
  locale: Locale;
  /** 失敗の知らせを出す（引数は失敗の種類。帯に noticeKeyFor("login", failure) を出す） */
  onFailure: (failure: LoginFailure) => void;
  /**
   * 今の画面（パスとクエリ。画面を移っている途中なら、それとわかる別の値）。resume の始めと終わりで比べ、違えば移らない。
   * 無ければ、いつも redirectTo へ移る
   */
  currentPlace?: () => string;
  /** 待ちの間に別の画面へ移っていて、移らずにログインを終えたとき（画面を読み直し、成功の知らせを出す） */
  onSignedInHere?: () => void;
}

export interface LoginFlow {
  getSnapshot(): LoginFlowStatus;
  subscribe(listener: () => void): () => void;
  /** returnTo は、今の画面のパスとクエリ（ここで確かめる） */
  start(options: LoginFlowOptions & { returnTo: string; onInAppBrowser: () => void }): Promise<void>;
  /** login.pending があるか（Google から戻ったかもしれないか） */
  hasPending(): boolean;
  resume(options: LoginFlowOptions): Promise<void>;
  onPageShow(persisted: boolean): Promise<void>;
  /** login.pending があれば、SDK の読み込みを先に始める。投げない */
  warmUp(): void;
}

interface Pending {
  returnTo: string;
  startedAt: number;
}

export function createLoginFlow(deps: LoginFlowDeps): LoginFlow {
  let status: LoginFlowStatus = "idle";
  // メモリの中の印（二重押しを防ぐ）と、resume が走っている間の印
  let started = false;
  let resuming = false;
  // bfcache で戻ったときの resume に使う（最後に渡された値）
  let last: LoginFlowOptions | null = null;
  const listeners = new Set<() => void>();

  function setStatus(next: LoginFlowStatus): void {
    if (status === next) return;
    status = next;
    for (const listener of [...listeners]) listener();
  }

  function removePending(): void {
    try {
      deps.storage.removeItem(PENDING_KEY);
    } catch {
      // sessionStorage が使えないときは、消すものも無い
    }
  }

  /**
   * SDK の状態（sessionStorage の `firebase:` で始まる値だけ）を消す。ほかの値は消さない。
   * 戻ったときに設定が無い（別のタブでログイン済みになった）ときは、SDK を読み込めず signOut できないので、これで状態をタブに残さない
   */
  function removeFirebaseState(): void {
    try {
      // 消すと番号がずれるので、先に名前を集める
      const keys: string[] = [];
      for (let index = 0; index < deps.storage.length; index += 1) {
        const key = deps.storage.key(index);
        if (key !== null && key.startsWith(FIREBASE_KEY_PREFIX)) keys.push(key);
      }
      for (const key of keys) deps.storage.removeItem(key);
    } catch {
      // sessionStorage が使えないときは、消すものも無い
    }
  }

  function readRaw(): string | null {
    try {
      return deps.storage.getItem(PENDING_KEY);
    } catch {
      return null;
    }
  }

  /** 読めて、10 分以内の値なら返す。読めない値・古い値は null（呼ぶ側が消す） */
  function parsePending(raw: string): Pending | null {
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
    if (typeof value !== "object" || value === null) return null;
    const { returnTo, startedAt } = value as Record<string, unknown>;
    if (typeof returnTo !== "string" || typeof startedAt !== "number" || !Number.isFinite(startedAt)) return null;
    const age = deps.now() - startedAt;
    if (age < 0 || age > LOGIN_PENDING_MAX_AGE_MS) return null;
    return { returnTo, startedAt };
  }

  async function start(options: LoginFlowOptions & { returnTo: string; onInAppBrowser: () => void }): Promise<void> {
    // アプリ内ブラウザでは、ログインを始めずに案内を出して終わる（印も login.pending も書かない。R-13）
    if (isInAppBrowser(deps.userAgent)) {
      options.onInAppBrowser();
      return;
    }
    last = { config: options.config, locale: options.locale, onFailure: options.onFailure };
    if (started) return;
    if (options.config === null) {
      // 設定が無いのは、利用者が直せないサーバー側の問題
      options.onFailure("server");
      return;
    }
    started = true;
    setStatus("busy");
    const returnTo = sanitizeReturnTo(options.returnTo, deps.origin) ?? topPath(options.locale);
    try {
      const pending: Pending = { returnTo, startedAt: deps.now() };
      deps.storage.setItem(PENDING_KEY, JSON.stringify(pending));
      await deps.client.start(options.config);
    } catch {
      // SDK の読み込み（import()）か開始が投げた。届かないことによる失敗として扱う（R-10）
      started = false;
      setStatus("idle");
      removePending();
      options.onFailure("network");
    }
  }

  /**
   * 結果を /auth/session へ送る。200 で redirectTo が文字列なら ok とその値（確かめ直した後）。
   * fetch が投げた（届かない）は network、200 以外と、200 で本文が読めないときは server
   */
  async function postCredential(
    endpoint: string,
    body: Record<string, unknown>,
    pending: Pending,
    locale: Locale,
  ): Promise<PostResult> {
    let response: Response;
    try {
      response = await deps.fetch(`${endpoint}?locale=${locale}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, returnTo: pending.returnTo }),
      });
    } catch {
      return { ok: false, failure: "network" };
    }
    if (response.status !== 200) return { ok: false, failure: "server" };
    try {
      const data: unknown = await response.json();
      const redirectTo = typeof data === "object" && data !== null ? (data as { redirectTo?: unknown }).redirectTo : undefined;
      if (typeof redirectTo !== "string") return { ok: false, failure: "server" };
      return { ok: true, redirectTo: sanitizeReturnTo(redirectTo, deps.origin) ?? topPath(locale) };
    } catch {
      return { ok: false, failure: "server" };
    }
  }

  async function resume(options: LoginFlowOptions): Promise<void> {
    last = options;
    if (resuming) return;
    const raw = readRaw();
    if (raw === null) return;
    const pending = parsePending(raw);
    if (pending === null || options.config === null) {
      // 設定が無い（SDK を読み込めない）ときは、SDK の状態を先に消してから login.pending を消す（R-09）
      if (options.config === null) removeFirebaseState();
      removePending();
      return;
    }

    resuming = true;
    setStatus("busy");
    // 結果を待つ間に別の画面へ移ったかを、終わったときに比べる
    const placeAtStart = options.currentPlace?.() ?? null;
    let destination: string | null = null;
    let failure: LoginFailure | null = null;
    try {
      const result = await deps.client.getResult(options.config);
      if (result.kind === "credential") {
        const posted = await postCredential(result.endpoint, result.body, pending, options.locale);
        if (posted.ok) destination = posted.redirectTo;
        else failure = posted.failure;
      } else if (result.kind === "error") {
        failure = result.network ? "network" : "server";
      }
      // none・cancelled は何も出さない
    } catch {
      // getResult はふつう投げない（SDK の失敗は error で返す）。投げたときは、ほかの error と同じ server
      failure = "server";
    } finally {
      try {
        await deps.client.signOut();
      } catch {
        // 消せなくても、ログインの結果には関わらない
      }
      removePending();
      const moved = placeAtStart !== null && options.currentPlace?.() !== placeAtStart;
      if (destination !== null && !moved) {
        // 移るまで busy のまま（移り直す間に押し直させない）。resuming も立てたままにする
        deps.replace(destination);
      } else if (destination !== null) {
        // 待ちの間に利用者が別の画面へ移っていた。時間差で飛ばさず、その画面のままログインを終える
        resuming = false;
        setStatus("idle");
        options.onSignedInHere?.();
      } else {
        resuming = false;
        setStatus("idle");
        if (failure !== null) options.onFailure(failure);
      }
    }
  }

  async function onPageShow(persisted: boolean): Promise<void> {
    if (!persisted) return;
    started = false;
    resuming = false;
    setStatus("idle");
    if (last !== null && readRaw() !== null) await resume(last);
  }

  function warmUp(): void {
    if (readRaw() === null) return;
    try {
      deps.client.preload();
    } catch {
      // 先読みに失敗しても、resume がふつうに読み込む
    }
  }

  return {
    getSnapshot: () => status,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start,
    hasPending: () => readRaw() !== null,
    resume,
    onPageShow,
    warmUp,
  };
}

let instance: LoginFlow | undefined;

/** ブラウザの値で作った1つの実体（最初に使うときに作る。サーバーの描画では呼ばない） */
export function getLoginFlow(): LoginFlow {
  instance ??= createLoginFlow({
    client: firebaseClient,
    storage: {
      // sessionStorage は、使えないとき（アクセスの拒否）に触っただけで投げる。呼ぶたびに読み、呼ぶ側が受ける
      getItem: (key) => window.sessionStorage.getItem(key),
      setItem: (key, value) => window.sessionStorage.setItem(key, value),
      removeItem: (key) => window.sessionStorage.removeItem(key),
      key: (index) => window.sessionStorage.key(index),
      get length() {
        return window.sessionStorage.length;
      },
    },
    fetch: (url, init) => window.fetch(url, init),
    replace: (url) => window.location.replace(url),
    now: () => Date.now(),
    origin: window.location.origin,
    userAgent: window.navigator.userAgent,
  });
  return instance;
}
