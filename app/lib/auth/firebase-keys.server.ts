// Google の公開鍵の置き場（specs/003-auth-mypage の research.md R-07、contracts/session.md の「公開鍵の置き場」）。
// Firebase の ID トークンの署名を確かめる鍵（X.509 の証明書で配られる）を、Worker の実行単位（isolate）のメモリに持つ。
// 取得は `Cache-Control` の `max-age` に従い（無ければ 1 時間）、同時の取得は1回にまとめ、
// 知らない `kid` での取り直しは 60 秒に1回までにし、取得は 5 秒で時間切れにする。取れないときは `KeysUnavailableError`。
// `fetch` と時刻は引数で差し替えられる（テスト）。ログを出さない。失敗の元のエラー（URL・応答の中身）を持ち回らない。
import { importX509 } from "jose";

/** Firebase の ID トークンの署名を確かめる公開鍵（X.509 の証明書。`{ kid: PEM }`）の取得元 */
export const FIREBASE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

/** 取得の時間切れ（ミリ秒） */
export const KEYS_FETCH_TIMEOUT_MS = 5000;
/** `Cache-Control` に `max-age` が無いときの保持の時間（秒） */
export const DEFAULT_MAX_AGE_SECONDS = 3600;
/** 知らない `kid` で取り直す間隔の下限（ミリ秒）。でたらめな `kid` で Google へ取りに行かせ続けられないため */
export const MIN_REFETCH_INTERVAL_MS = 60_000;

/** 公開鍵を取れなかった（HTTP の失敗・壊れた応答・空の鍵・時間切れ）。理由は固定で、元のエラーを持たない */
export class KeysUnavailableError extends Error {
  constructor() {
    super("keys_unavailable");
    this.name = "KeysUnavailableError";
  }
}

/** 公開鍵の置き場。確かめの関数（verify-id-token.server.ts）には、この形のものを渡す */
export interface KeyStore {
  /** `kid` の公開鍵。無ければ `null`。取れなかったときは `KeysUnavailableError` を投げる */
  get(kid: string): Promise<CryptoKey | null>;
}

export interface KeyStoreOptions {
  /** `fetch` の差し替え。`signal` は時間切れで中止するためのもの */
  fetcher?: (url: string, init: { signal: AbortSignal }) => Promise<Response>;
  /** 今の時刻（ミリ秒）の差し替え */
  now?: () => number;
  /** 取得の時間切れ（ミリ秒）。既定は `KEYS_FETCH_TIMEOUT_MS` */
  timeoutMs?: number;
}

interface CachedKeys {
  keys: Map<string, CryptoKey>;
  expiresAt: number;
}

/** `Cache-Control` の `max-age`（秒）。無ければ `null` */
export function parseMaxAge(cacheControl: string | null): number | null {
  const match = cacheControl?.match(/(?:^|,)\s*max-age=(\d+)/i);
  return match ? Number(match[1]) : null;
}

/** 応答の本文（`{ kid: PEM }`）から鍵を作る。読めない値は飛ばし、1本も無ければ `KeysUnavailableError` */
async function importKeys(body: unknown): Promise<Map<string, CryptoKey>> {
  const keys = new Map<string, CryptoKey>();
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new KeysUnavailableError();
  for (const [kid, pem] of Object.entries(body)) {
    if (typeof pem !== "string") continue;
    try {
      keys.set(kid, await importX509(pem, "RS256"));
    } catch {
      // 読めない証明書は使わない（元のエラーは持ち回らない）
    }
  }
  if (keys.size === 0) throw new KeysUnavailableError();
  return keys;
}

export function createKeyStore(options: KeyStoreOptions = {}): KeyStore {
  const fetcher = options.fetcher ?? ((url: string, init: { signal: AbortSignal }) => fetch(url, init));
  const now = options.now ?? Date.now;
  const timeoutMs = options.timeoutMs ?? KEYS_FETCH_TIMEOUT_MS;

  let cached: CachedKeys | null = null;
  let inflight: Promise<CachedKeys> | null = null;
  // 最後に取得を始めた時刻。知らない kid の取り直しの間隔の基準（失敗した取得も数える）
  let lastFetchStartedAt = Number.NEGATIVE_INFINITY;

  async function download(signal: AbortSignal): Promise<CachedKeys> {
    try {
      const response = await fetcher(FIREBASE_CERTS_URL, { signal });
      if (!response.ok) throw new KeysUnavailableError();
      const keys = await importKeys(await response.json());
      const maxAge = parseMaxAge(response.headers.get("cache-control")) ?? DEFAULT_MAX_AGE_SECONDS;
      return { keys, expiresAt: now() + maxAge * 1000 };
    } catch {
      throw new KeysUnavailableError();
    }
  }

  async function load(): Promise<CachedKeys> {
    lastFetchStartedAt = now();
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new KeysUnavailableError());
      }, timeoutMs);
    });
    try {
      return await Promise.race([download(controller.signal), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  // 同時に来た要求は、同じ取得を待つ（1回にまとめる）
  function refresh(): Promise<CachedKeys> {
    inflight ??= load()
      .then((result) => {
        cached = result;
        return result;
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
  }

  return {
    async get(kid) {
      let current = cached !== null && cached.expiresAt > now() ? cached : await refresh();
      const key = current.keys.get(kid);
      if (key) return key;
      // 知らない kid: 鍵が入れ替わったかもしれないので、間隔を空けて取り直す
      if (now() - lastFetchStartedAt >= MIN_REFETCH_INTERVAL_MS) {
        current = await refresh();
        return current.keys.get(kid) ?? null;
      }
      return null;
    },
  };
}

let sharedStore: KeyStore | undefined;

/** isolate ごとに1つの置き場を使い回す（セッションを作る口が使う） */
export function getSharedKeyStore(): KeyStore {
  sharedStore ??= createKeyStore();
  return sharedStore;
}
