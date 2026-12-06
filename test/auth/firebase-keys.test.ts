// Google の公開鍵の持ち方（app/lib/auth/firebase-keys.server.ts。specs/003-auth-mypage の contracts/session.md の「公開鍵の置き場」、
// research.md R-07・R-23）。`fetch` と時刻を差し替える。D1 は使わない。
// 資料: 2026-11-14 に取った Google の公開の証明書（公開の値）。鍵の組はこのテストでは作らない（verify-id-token.test.ts が作る）。
import { importX509 } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_MAX_AGE_SECONDS,
  FIREBASE_CERTS_URL,
  KEYS_FETCH_TIMEOUT_MS,
  KeysUnavailableError,
  MIN_REFETCH_INTERVAL_MS,
  createKeyStore,
  parseMaxAge,
} from "../../app/lib/auth/firebase-keys.server";
import realCerts from "../fixtures/firebase/google-securetoken-certs-2026-11-14.json";

const certs = realCerts as Record<string, string>;
const [KID_A, KID_B] = Object.keys(certs) as [string, string];
const T0 = Date.UTC(2026, 11, 6, 3, 0, 0);

function certsResponse(body: unknown, cacheControl: string | null = "public, max-age=3600, must-revalidate, no-transform"): Response {
  const headers = new Headers({ "content-type": "application/json" });
  if (cacheControl !== null) headers.set("cache-control", cacheControl);
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { headers });
}

/** 時刻を手で進められる置き場と、呼び出しの数えられる fetch */
function setup(respond: (call: number) => Promise<Response> | Response = () => certsResponse({ [KID_A]: certs[KID_A] })) {
  let nowMs = T0;
  const fetcher = vi.fn(async (_url: string, _init?: { signal?: AbortSignal }) => respond(fetcher.mock.calls.length));
  const store = createKeyStore({ fetcher, now: () => nowMs });
  return {
    store,
    fetcher,
    advance(ms: number) {
      nowMs += ms;
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("定数", () => {
  it("取得元は Google の X.509 の URL、時間切れは 5 秒、max-age が無ければ 1 時間、取り直しは 60 秒に1回", () => {
    expect(FIREBASE_CERTS_URL).toBe("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com");
    expect(KEYS_FETCH_TIMEOUT_MS).toBe(5000);
    expect(DEFAULT_MAX_AGE_SECONDS).toBe(3600);
    expect(MIN_REFETCH_INTERVAL_MS).toBe(60_000);
  });
});

describe("資料の本物の証明書", () => {
  it("jose の importX509（RS256）で読める", async () => {
    expect(Object.keys(certs).length).toBeGreaterThanOrEqual(1);
    for (const pem of Object.values(certs)) {
      const key = await importX509(pem, "RS256");
      expect(key.type).toBe("public");
    }
  });

  it("置き場が、取得元の URL から取って、kid の鍵を返す", async () => {
    const { store, fetcher } = setup(() => certsResponse(certs));
    const a = await store.get(KID_A);
    const b = await store.get(KID_B);
    expect(a?.type).toBe("public");
    expect(b?.type).toBe("public");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[0]).toBe(FIREBASE_CERTS_URL);
  });
});

describe("parseMaxAge", () => {
  it("max-age の秒を読む。無ければ null", () => {
    expect(parseMaxAge("public, max-age=19345, must-revalidate, no-transform")).toBe(19345);
    expect(parseMaxAge("max-age=0")).toBe(0);
    expect(parseMaxAge("no-store")).toBeNull();
    expect(parseMaxAge(null)).toBeNull();
  });
});

describe("max-age", () => {
  it("max-age の間は取り直さない。切れたら取り直す", async () => {
    const { store, fetcher, advance } = setup(() => certsResponse(certs, "public, max-age=600"));
    await store.get(KID_A);
    advance(599_999);
    await store.get(KID_A);
    expect(fetcher).toHaveBeenCalledTimes(1);
    advance(1);
    await store.get(KID_A);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("max-age が無ければ 1 時間", async () => {
    const { store, fetcher, advance } = setup(() => certsResponse(certs, null));
    await store.get(KID_A);
    advance(3_599_999);
    await store.get(KID_A);
    expect(fetcher).toHaveBeenCalledTimes(1);
    advance(1);
    await store.get(KID_A);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("同時の取得", () => {
  it("同時に来た要求は、取得を1回にまとめる", async () => {
    const { store, fetcher } = setup(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return certsResponse(certs);
    });
    const results = await Promise.all([KID_A, KID_B, KID_A, KID_B, KID_A].map((kid) => store.get(kid)));
    expect(results.every((key) => key?.type === "public")).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("知らない kid", () => {
  it("取り直しは 60 秒に1回まで。鍵が増えていれば、取り直した後に見つかる", async () => {
    const { store, fetcher, advance } = setup((call) =>
      certsResponse(call === 1 ? { [KID_A]: certs[KID_A] } : certs),
    );
    expect(await store.get(KID_A)).not.toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);

    // 取得の直後は、知らない kid でも取り直さない
    expect(await store.get(KID_B)).toBeNull();
    advance(59_999);
    expect(await store.get("unknown-kid")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);

    // 60 秒たったら1回取り直す（max-age の 3600 秒はまだ切れていない）
    advance(1);
    expect((await store.get(KID_B))?.type).toBe("public");
    expect(fetcher).toHaveBeenCalledTimes(2);

    // でたらめな kid を送り続けても、60 秒に1回まで
    expect(await store.get("unknown-kid")).toBeNull();
    advance(59_999);
    expect(await store.get("unknown-kid-2")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
    advance(1);
    expect(await store.get("unknown-kid-3")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("取り直しに失敗したら keys_unavailable。持っている鍵は消さない", async () => {
    const { store, advance } = setup((call) =>
      call === 1 ? certsResponse({ [KID_A]: certs[KID_A] }) : new Response("down", { status: 503 }),
    );
    await store.get(KID_A);
    advance(MIN_REFETCH_INTERVAL_MS);
    await expect(store.get("unknown-kid")).rejects.toBeInstanceOf(KeysUnavailableError);
    expect((await store.get(KID_A))?.type).toBe("public");
  });
});

describe("keys_unavailable", () => {
  it("取得が 5 秒で時間切れになる（応答が来ない）", async () => {
    vi.useFakeTimers();
    let aborted = false;
    const fetcher = vi.fn(
      (_url: string, init?: { signal?: AbortSignal }) =>
        new Promise<Response>(() => {
          init?.signal?.addEventListener("abort", () => {
            aborted = true;
          });
        }),
    );
    const store = createKeyStore({ fetcher, now: () => T0 });
    const result = store.get(KID_A).then(
      () => "resolved",
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(KEYS_FETCH_TIMEOUT_MS - 1);
    expect(aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toBeInstanceOf(KeysUnavailableError);
    expect(aborted).toBe(true);
  });

  it("時間切れの後は、次の要求で取り直す", async () => {
    let call = 0;
    const store = createKeyStore({
      fetcher: async () => {
        call += 1;
        if (call === 1) return new Promise<Response>(() => {});
        return certsResponse(certs);
      },
      now: () => T0,
      timeoutMs: 20,
    });
    await expect(store.get(KID_A)).rejects.toBeInstanceOf(KeysUnavailableError);
    expect((await store.get(KID_A))?.type).toBe("public");
    expect(call).toBe(2);
  });

  it.each([
    ["HTTP の失敗", () => new Response("down", { status: 503 })],
    ["壊れた JSON", () => certsResponse("{not json")],
    ["空の鍵（{}）", () => certsResponse({})],
    ["配列", () => certsResponse([])],
    ["JSON の値が連想配列でない（null）", () => certsResponse("null")],
    ["証明書として読めない値", () => certsResponse({ [KID_A]: "not a certificate" })],
    ["証明書が文字列でない値", () => certsResponse({ [KID_A]: 123 })],
  ])("%s は keys_unavailable。次の要求で取り直す", async (_name, bad) => {
    const { store, fetcher } = setup((call) => (call === 1 ? bad() : certsResponse(certs)));
    const error = await store.get(KID_A).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KeysUnavailableError);
    // 失敗を覚えない
    expect((await store.get(KID_A))?.type).toBe("public");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("fetch が投げても keys_unavailable。元のエラーを持ち回らない", async () => {
    const secret = "synthetic-secret-detail";
    const store = createKeyStore({
      fetcher: async () => {
        throw new Error(secret);
      },
      now: () => T0,
    });
    const error = await store.get(KID_A).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KeysUnavailableError);
    const e = error as KeysUnavailableError;
    expect(e.cause).toBeUndefined();
    expect(JSON.stringify(e)).not.toContain(secret);
    expect(String(e)).not.toContain(secret);
    expect(e.message).not.toContain(secret);
  });

  it("証明書の一部が読めなくても、読めるものがあれば使える", async () => {
    const { store } = setup(() => certsResponse({ [KID_A]: certs[KID_A], broken: "not a certificate" }));
    expect((await store.get(KID_A))?.type).toBe("public");
    expect(await store.get("broken")).toBeNull();
  });
});
