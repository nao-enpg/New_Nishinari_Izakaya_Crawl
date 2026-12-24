// ブラウザ側のログインの流れ（app/lib/auth/login-flow.client.ts。specs/003-auth-mypage の contracts/session.md の
// 「ブラウザ側のログインの流れ」、research.md R-09、tasks.md T032）。
// SDK（firebase-client の3つの関数）・sessionStorage・fetch・移動・時計を偽物に替えて、`createLoginFlow` に渡す。DOM は使わない。
// 失敗の種類（通信・サーバー）の分け方は、末尾の「失敗の種類」（specs/007-error-notices の research.md R-10、tasks.md T043）。
import { describe, expect, it, vi, type Mock } from "vitest";

import { createLoginFlow, type LoginFlow } from "../../app/lib/auth/login-flow.client";
import type { FirebaseBrowserConfig, LoginResult } from "../../app/lib/auth/firebase-client";
import { LOGIN_PENDING_MAX_AGE_MS } from "../../app/lib/auth/session-rules";

/** ログインの失敗の種類（onFailure の引数） */
type LoginFailureKind = "network" | "server";

const ORIGIN = "https://nishinari.example";
const CONFIG: FirebaseBrowserConfig = { projectId: "synthetic-project", apiKey: "synthetic-api-key" };
const PENDING_KEY = "login.pending";
const NOW = 1_800_000_000_000;
// 合成の利用者エージェント（ふつうのブラウザと、X のアプリ内ブラウザ）
const NORMAL_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const X_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/10.0";

interface Setup {
  flow: LoginFlow;
  /** 呼ばれた順の記録（"client.start" など） */
  events: string[];
  store: Map<string, string>;
  client: {
    start: Mock<(config: FirebaseBrowserConfig) => Promise<void>>;
    getResult: Mock<(config: FirebaseBrowserConfig) => Promise<LoginResult>>;
    signOut: Mock<() => Promise<void>>;
    preload: Mock<() => void>;
  };
  fetch: Mock<(url: string, init: RequestInit) => Promise<Response>>;
  replace: Mock<(url: string) => void>;
  /** 失敗の知らせを出す（引数は失敗の種類。network・server） */
  onFailure: Mock<(failure: LoginFailureKind) => void>;
  /** start の onInAppBrowser（案内を出す） */
  onInAppBrowser: Mock<() => void>;
  clock: { now: number };
}

function setup(
  options: {
    result?: LoginResult | Error;
    response?: Response | Error;
    pending?: unknown;
    userAgent?: string;
    /** sessionStorage に最初から入っている、ほかの値（SDK の状態など） */
    others?: Record<string, string>;
  } = {},
): Setup {
  const events: string[] = [];
  const store = new Map<string, string>();
  if (options.pending !== undefined) {
    store.set(PENDING_KEY, typeof options.pending === "string" ? options.pending : JSON.stringify(options.pending));
  }
  for (const [key, value] of Object.entries(options.others ?? {})) store.set(key, value);
  const clock = { now: NOW };
  const client = {
    start: vi.fn<(config: FirebaseBrowserConfig) => Promise<void>>(async () => {
      events.push("client.start");
    }),
    getResult: vi.fn<(config: FirebaseBrowserConfig) => Promise<LoginResult>>(async () => {
      events.push("client.getResult");
      const result = options.result ?? { kind: "none" };
      if (result instanceof Error) throw result;
      return result;
    }),
    signOut: vi.fn<() => Promise<void>>(async () => {
      events.push("client.signOut");
    }),
    preload: vi.fn<() => void>(() => {
      events.push("client.preload");
    }),
  };
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => {
    events.push("fetch");
    const response = options.response ?? new Response(JSON.stringify({ redirectTo: "/profile?locale=ja" }), { status: 200 });
    if (response instanceof Error) throw response;
    return response;
  });
  const replace = vi.fn<(url: string) => void>((url) => {
    events.push(`replace ${url}`);
  });
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      events.push(`setItem ${key}`);
      store.set(key, value);
    },
    removeItem: (key: string) => {
      events.push(`removeItem ${key}`);
      store.delete(key);
    },
    key: (index: number) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };
  const flow = createLoginFlow({
    client,
    storage,
    fetch: fetchMock,
    replace,
    now: () => clock.now,
    origin: ORIGIN,
    userAgent: options.userAgent ?? NORMAL_UA,
  });
  return { flow, events, store, client, fetch: fetchMock, replace, onFailure: vi.fn<(failure: LoginFailureKind) => void>(), onInAppBrowser: vi.fn<() => void>(), clock };
}

const credential: LoginResult = { kind: "credential", endpoint: "/auth/session", body: { idToken: "synthetic.id.token" } };

function pendingOf(s: Setup): { returnTo: string; startedAt: number } {
  return JSON.parse(s.store.get(PENDING_KEY)!);
}

describe("始める（start）: アプリ内ブラウザ", () => {
  it("アプリ内ブラウザなら、onInAppBrowser を呼んで終わる（印を立てず、login.pending を書かず、SDK を呼ばず、busy にもしない）", async () => {
    const s = setup({ userAgent: X_UA });
    const onInAppBrowser = vi.fn<() => void>();
    await s.flow.start({ config: CONFIG, returnTo: "/izakayas", locale: "ja", onFailure: s.onFailure, onInAppBrowser });
    expect(onInAppBrowser).toHaveBeenCalledTimes(1);
    expect(s.events).toEqual([]);
    expect(s.client.start).not.toHaveBeenCalled();
    expect(s.store.has(PENDING_KEY)).toBe(false);
    expect(s.flow.getSnapshot()).toBe("idle");
    expect(s.onFailure).not.toHaveBeenCalled();
  });

  it("設定が無くても、アプリ内ブラウザなら失敗の知らせでなく案内になる（判定が先）", async () => {
    const s = setup({ userAgent: X_UA });
    const onInAppBrowser = vi.fn<() => void>();
    await s.flow.start({ config: null, returnTo: "/", locale: "ja", onFailure: s.onFailure, onInAppBrowser });
    expect(onInAppBrowser).toHaveBeenCalledTimes(1);
    expect(s.onFailure).not.toHaveBeenCalled();
  });

  it("押すたびに案内を出す（印を立てないので、何度でも）", async () => {
    const s = setup({ userAgent: X_UA });
    const onInAppBrowser = vi.fn<() => void>();
    for (let i = 0; i < 3; i += 1) {
      await s.flow.start({ config: CONFIG, returnTo: "/", locale: "ja", onFailure: s.onFailure, onInAppBrowser });
    }
    expect(onInAppBrowser).toHaveBeenCalledTimes(3);
    expect(s.client.start).not.toHaveBeenCalled();
  });

  it("ふつうのブラウザなら、onInAppBrowser を呼ばずに始まる", async () => {
    const s = setup();
    const onInAppBrowser = vi.fn<() => void>();
    await s.flow.start({ config: CONFIG, returnTo: "/", locale: "ja", onFailure: s.onFailure, onInAppBrowser });
    expect(onInAppBrowser).not.toHaveBeenCalled();
    expect(s.client.start).toHaveBeenCalledTimes(1);
  });
});

describe("始める（start）", () => {
  it("設定が無ければ、失敗の知らせを出して終わる（印を立てず、login.pending も書かず、SDK も呼ばない）", async () => {
    const s = setup();
    await s.flow.start({ config: null, returnTo: "/izakayas", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    expect(s.onFailure).toHaveBeenCalledTimes(1);
    expect(s.client.start).not.toHaveBeenCalled();
    expect(s.store.has(PENDING_KEY)).toBe(false);
    expect(s.flow.getSnapshot()).toBe("idle");
    // 印を立てていないので、設定がそろった後の呼び出しは進む
    await s.flow.start({ config: CONFIG, returnTo: "/izakayas", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    expect(s.client.start).toHaveBeenCalledTimes(1);
  });

  it("login.pending を書いてから SDK の start を呼ぶ。処理中（busy）にする", async () => {
    const s = setup();
    const seen: string[] = [];
    s.flow.subscribe(() => seen.push(s.flow.getSnapshot()));
    await s.flow.start({ config: CONFIG, returnTo: "/izakayas?tag=1", locale: "en", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    expect(s.events).toEqual([`setItem ${PENDING_KEY}`, "client.start"]);
    expect(s.client.start).toHaveBeenCalledWith(CONFIG);
    expect(pendingOf(s)).toEqual({ returnTo: "/izakayas?tag=1", startedAt: NOW });
    expect(s.flow.getSnapshot()).toBe("busy");
    expect(seen).toEqual(["busy"]);
    expect(s.onFailure).not.toHaveBeenCalled();
  });

  it("メモリの中の印で、2回目の呼び出しを無視する（二重押し）", async () => {
    const s = setup();
    await s.flow.start({ config: CONFIG, returnTo: "/a", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    await s.flow.start({ config: CONFIG, returnTo: "/b", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    expect(s.client.start).toHaveBeenCalledTimes(1);
    expect(pendingOf(s).returnTo).toBe("/a");
  });

  it("SDK を呼んでいる間の2回目も無視する", async () => {
    const s = setup();
    const first = s.flow.start({ config: CONFIG, returnTo: "/a", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    const second = s.flow.start({ config: CONFIG, returnTo: "/a", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    await Promise.all([first, second]);
    expect(s.client.start).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["外のサイト", "https://evil.example/"],
    ["// で始まる値", "//evil.example/x"],
    ["/login へ", "/login?return_to=/profile"],
    ["空", ""],
  ])("戻り先が確かめを通らなければ、言語のトップにする: %s", async (_name, returnTo) => {
    const s = setup();
    await s.flow.start({ config: CONFIG, returnTo, locale: "en", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    expect(pendingOf(s).returnTo).toBe("/?locale=en");
  });

  it("戻り先は正規化した後のパスとクエリ（# から後ろを捨てる）", async () => {
    const s = setup();
    await s.flow.start({ config: CONFIG, returnTo: "/a/../profile?locale=en#x", locale: "en", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    expect(pendingOf(s).returnTo).toBe("/profile?locale=en");
  });

  it("SDK の start が投げたら、印と login.pending を消し、idle に戻し、失敗の知らせを出す。もう一度始められる", async () => {
    const s = setup();
    s.client.start.mockRejectedValueOnce(new Error("synthetic failure"));
    await s.flow.start({ config: CONFIG, returnTo: "/a", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    expect(s.onFailure).toHaveBeenCalledTimes(1);
    expect(s.store.has(PENDING_KEY)).toBe(false);
    expect(s.flow.getSnapshot()).toBe("idle");
    await s.flow.start({ config: CONFIG, returnTo: "/a", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    expect(s.client.start).toHaveBeenCalledTimes(2);
    expect(s.store.has(PENDING_KEY)).toBe(true);
  });

  it("login.pending を書けないとき（sessionStorage が使えない）も、失敗の知らせを出して SDK を呼ばない", async () => {
    const s = setup();
    const flow = createLoginFlow({
      client: s.client,
      storage: {
        getItem: () => null,
        setItem: () => {
          throw new Error("SecurityError");
        },
        removeItem: () => {},
        key: () => null,
        length: 0,
      },
      fetch: s.fetch,
      replace: s.replace,
      now: () => NOW,
      origin: ORIGIN,
      userAgent: NORMAL_UA,
    });
    await flow.start({ config: CONFIG, returnTo: "/a", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    expect(s.onFailure).toHaveBeenCalledTimes(1);
    expect(s.client.start).not.toHaveBeenCalled();
    expect(flow.getSnapshot()).toBe("idle");
  });

  it("subscribe の解除ができる", async () => {
    const s = setup();
    const listener = vi.fn<() => void>();
    const unsubscribe = s.flow.subscribe(listener);
    unsubscribe();
    await s.flow.start({ config: CONFIG, returnTo: "/a", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("戻ったとき（resume）: 何もしない場合", () => {
  it("login.pending が無ければ、SDK を呼ばず、何もしない", async () => {
    const s = setup();
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    expect(s.client.getResult).not.toHaveBeenCalled();
    expect(s.client.signOut).not.toHaveBeenCalled();
    expect(s.fetch).not.toHaveBeenCalled();
    expect(s.onFailure).not.toHaveBeenCalled();
    expect(s.flow.getSnapshot()).toBe("idle");
  });

  it("10 分より古い login.pending は、消すだけで SDK を呼ばない", async () => {
    const s = setup({ pending: { returnTo: "/a", startedAt: NOW - LOGIN_PENDING_MAX_AGE_MS - 1 } });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    expect(s.store.has(PENDING_KEY)).toBe(false);
    expect(s.client.getResult).not.toHaveBeenCalled();
    expect(s.onFailure).not.toHaveBeenCalled();
  });

  it("ちょうど 10 分の login.pending は有効", async () => {
    const s = setup({ pending: { returnTo: "/a", startedAt: NOW - LOGIN_PENDING_MAX_AGE_MS } });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    expect(s.client.getResult).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["JSON でない値", "{not json"],
    ["オブジェクトでない値", "42"],
    ["null", "null"],
    ["returnTo が無い値", JSON.stringify({ startedAt: NOW })],
    ["startedAt が数でない値", JSON.stringify({ returnTo: "/a", startedAt: "x" })],
    ["未来の時刻", JSON.stringify({ returnTo: "/a", startedAt: NOW + 60_000 })],
  ])("読めない値は、消すだけで SDK を呼ばない: %s", async (_name, pending) => {
    const s = setup({ pending });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    expect(s.store.has(PENDING_KEY)).toBe(false);
    expect(s.client.getResult).not.toHaveBeenCalled();
    expect(s.onFailure).not.toHaveBeenCalled();
  });

  it("設定が無いときは、消すだけで SDK を呼ばない", async () => {
    const s = setup({ pending: { returnTo: "/a", startedAt: NOW } });
    await s.flow.resume({ config: null, locale: "ja", onFailure: s.onFailure });
    expect(s.store.has(PENDING_KEY)).toBe(false);
    expect(s.client.getResult).not.toHaveBeenCalled();
    expect(s.onFailure).not.toHaveBeenCalled();
  });

  it("設定が無いときは、SDK の状態（sessionStorage の firebase: で始まる値）も消す。ほかの値は消さない。login.pending は、その後に消す", async () => {
    const s = setup({
      pending: { returnTo: "/a", startedAt: NOW },
      others: {
        "firebase:authUser:synthetic-key:[DEFAULT]": "{}",
        "firebase:redirectUser:synthetic-key:[DEFAULT]": "{}",
        "firebase:pendingRedirect:synthetic-key:[DEFAULT]": "true",
        "other.key": "keep",
        "my-firebase:x": "keep",
      },
    });
    await s.flow.resume({ config: null, locale: "ja", onFailure: s.onFailure });
    expect([...s.store.keys()].sort()).toEqual(["my-firebase:x", "other.key"]);
    expect(s.client.getResult).not.toHaveBeenCalled();
    expect(s.onFailure).not.toHaveBeenCalled();
    // login.pending を消すのは、SDK の状態を消した後
    const removed = s.events.filter((e) => e.startsWith("removeItem "));
    expect(removed.at(-1)).toBe(`removeItem ${PENDING_KEY}`);
    expect(removed).toHaveLength(4);
  });

  it("設定があるときは、SDK の状態を自分では消さない（SDK の signOut に任せる）", async () => {
    const s = setup({
      result: { kind: "none" },
      pending: { returnTo: "/a", startedAt: NOW },
      others: { "firebase:authUser:synthetic-key:[DEFAULT]": "{}" },
    });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    expect(s.store.has("firebase:authUser:synthetic-key:[DEFAULT]")).toBe(true);
  });

  it("結果が無い（none。取り消して戻った）・取り消し（cancelled）は、何も出さず、signOut して印を消し、idle に戻る", async () => {
    for (const kind of ["none", "cancelled"] as const) {
      const s = setup({ result: { kind }, pending: { returnTo: "/a", startedAt: NOW } });
      await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
      expect(s.fetch, kind).not.toHaveBeenCalled();
      expect(s.replace, kind).not.toHaveBeenCalled();
      expect(s.onFailure, kind).not.toHaveBeenCalled();
      expect(s.client.signOut, kind).toHaveBeenCalledTimes(1);
      expect(s.store.has(PENDING_KEY), kind).toBe(false);
      expect(s.flow.getSnapshot(), kind).toBe("idle");
    }
  });
});

describe("戻ったとき（resume）: credential", () => {
  const pending = { returnTo: "/izakayas?tag=1", startedAt: NOW };

  it("endpoint に ?locale=<表示中の言語> を付け、本文に returnTo を足して POST する", async () => {
    const s = setup({ result: credential, pending });
    await s.flow.resume({ config: CONFIG, locale: "en", onFailure: s.onFailure });
    expect(s.client.getResult).toHaveBeenCalledWith(CONFIG);
    expect(s.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = s.fetch.mock.calls[0]!;
    expect(url).toBe("/auth/session?locale=en");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body as string)).toEqual({ idToken: "synthetic.id.token", returnTo: "/izakayas?tag=1" });
  });

  it("200 なら、signOut と login.pending の消去のあとに、redirectTo へ replace する（移るまで busy のまま）", async () => {
    const s = setup({
      result: credential,
      pending,
      response: new Response(JSON.stringify({ redirectTo: "/izakayas?tag=1" }), { status: 200 }),
    });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    expect(s.replace).toHaveBeenCalledWith("/izakayas?tag=1");
    expect(s.onFailure).not.toHaveBeenCalled();
    const index = (name: string) => s.events.indexOf(name);
    expect(index("client.signOut")).toBeGreaterThan(index("fetch"));
    expect(index(`removeItem ${PENDING_KEY}`)).toBeGreaterThan(index("client.signOut"));
    expect(index("replace /izakayas?tag=1")).toBeGreaterThan(index(`removeItem ${PENDING_KEY}`));
    expect(s.flow.getSnapshot()).toBe("busy");
  });

  it.each([
    ["外のサイト", "https://evil.example/"],
    ["// で始まる値", "//evil.example"],
    ["/auth/ へ", "/auth/session"],
    ["文字列でない値", 42],
  ])("本文の redirectTo を確かめ直し、だめなら言語のトップへ移る: %s", async (_name, redirectTo) => {
    const s = setup({ result: credential, pending, response: new Response(JSON.stringify({ redirectTo }), { status: 200 }) });
    await s.flow.resume({ config: CONFIG, locale: "en", onFailure: s.onFailure });
    if (typeof redirectTo === "string") {
      expect(s.replace).toHaveBeenCalledWith("/?locale=en");
      expect(s.onFailure).not.toHaveBeenCalled();
    } else {
      // redirectTo が文字列でない本文は、読めない本文として失敗にする
      expect(s.replace).not.toHaveBeenCalled();
      expect(s.onFailure).toHaveBeenCalledTimes(1);
    }
  });

  it.each([
    ["401", new Response("{}", { status: 401 })],
    ["403", new Response("Forbidden", { status: 403 })],
    ["500", new Response("{}", { status: 500 })],
    ["200 で本文が JSON でない", new Response("<html>", { status: 200 })],
    ["200 で本文に redirectTo が無い", new Response("{}", { status: 200 })],
    ["通信の失敗", new TypeError("Failed to fetch")],
  ])("失敗: %s は、移動せず、signOut して印を消し、idle に戻して失敗の知らせを出す", async (_name, response) => {
    const s = setup({ result: credential, pending, response });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    expect(s.replace).not.toHaveBeenCalled();
    expect(s.client.signOut).toHaveBeenCalledTimes(1);
    expect(s.store.has(PENDING_KEY)).toBe(false);
    expect(s.onFailure).toHaveBeenCalledTimes(1);
    expect(s.flow.getSnapshot()).toBe("idle");
  });
});

describe("戻ったとき（resume）: error・例外・二重の呼び出し", () => {
  const pending = { returnTo: "/a", startedAt: NOW };

  it("error は、失敗の知らせを出す（signOut と印の消去のあと）", async () => {
    const s = setup({ result: { kind: "error", network: false }, pending });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    expect(s.fetch).not.toHaveBeenCalled();
    expect(s.onFailure).toHaveBeenCalledTimes(1);
    expect(s.client.signOut).toHaveBeenCalledTimes(1);
    expect(s.store.has(PENDING_KEY)).toBe(false);
    expect(s.flow.getSnapshot()).toBe("idle");
  });

  it("SDK の getResult が投げても、失敗の知らせを出し、signOut して印を消す", async () => {
    const s = setup({ result: new Error("synthetic"), pending });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    expect(s.onFailure).toHaveBeenCalledTimes(1);
    expect(s.client.signOut).toHaveBeenCalledTimes(1);
    expect(s.store.has(PENDING_KEY)).toBe(false);
  });

  it("signOut が投げても、印は消え、移動する", async () => {
    const s = setup({ result: credential, pending });
    s.client.signOut.mockRejectedValueOnce(new Error("synthetic"));
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    expect(s.store.has(PENDING_KEY)).toBe(false);
    expect(s.replace).toHaveBeenCalledWith("/profile?locale=ja");
  });

  it("同じページの中で、resume が走っている間の2回目は何もしない", async () => {
    const s = setup({ result: credential, pending });
    const first = s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    const second = s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    await Promise.all([first, second]);
    expect(s.client.getResult).toHaveBeenCalledTimes(1);
    expect(s.fetch).toHaveBeenCalledTimes(1);
    expect(s.replace).toHaveBeenCalledTimes(1);
  });

  it("処理中は busy で、終わったら idle に戻る（購読者に知らせる）", async () => {
    const s = setup({ result: { kind: "none" }, pending });
    const seen: string[] = [];
    s.flow.subscribe(() => seen.push(s.flow.getSnapshot()));
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    expect(seen).toEqual(["busy", "idle"]);
  });
});

describe("bfcache で戻ったとき（onPageShow）", () => {
  it("persisted が偽なら、何もしない", async () => {
    const s = setup();
    await s.flow.start({ config: CONFIG, returnTo: "/a", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    await s.flow.onPageShow(false);
    expect(s.flow.getSnapshot()).toBe("busy");
    expect(s.client.getResult).not.toHaveBeenCalled();
  });

  it("persisted が真なら、メモリの印を消して idle に戻し、login.pending があれば戻ったときの処理を動かす（結果が無いので消して終わる）", async () => {
    const s = setup({ result: { kind: "none" } });
    await s.flow.start({ config: CONFIG, returnTo: "/a", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    expect(s.flow.getSnapshot()).toBe("busy");
    await s.flow.onPageShow(true);
    expect(s.client.getResult).toHaveBeenCalledTimes(1);
    expect(s.store.has(PENDING_KEY)).toBe(false);
    expect(s.flow.getSnapshot()).toBe("idle");
    expect(s.onFailure).not.toHaveBeenCalled();
    // 印が消えているので、もう一度押せる
    await s.flow.start({ config: CONFIG, returnTo: "/a", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
    expect(s.client.start).toHaveBeenCalledTimes(2);
  });

  it("persisted が真で login.pending が無ければ、idle に戻すだけで SDK は呼ばない", async () => {
    const s = setup();
    await s.flow.onPageShow(true);
    expect(s.client.getResult).not.toHaveBeenCalled();
    expect(s.flow.getSnapshot()).toBe("idle");
  });

  it("移動する直前（replace の後）に bfcache へ入って戻ったときも、押せる状態に戻る", async () => {
    const s = setup({ result: credential, pending: { returnTo: "/a", startedAt: NOW } });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
    expect(s.flow.getSnapshot()).toBe("busy");
    await s.flow.onPageShow(true);
    expect(s.flow.getSnapshot()).toBe("idle");
  });
});

// specs/007-error-notices の research.md R-10 のテーブル、tasks.md T043。
// 通信の失敗とサーバーの失敗を分けて onFailure に渡す。取り消し（cancelled・none）は何も出さない。
describe("失敗の種類（F7）", () => {
  const pending = { returnTo: "/a", startedAt: NOW };

  describe("結果を送る（/auth/session への POST）", () => {
    it("fetch が投げた（届かない）は network", async () => {
      const s = setup({ result: credential, pending, response: new TypeError("Failed to fetch") });
      await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
      expect(s.onFailure).toHaveBeenCalledTimes(1);
      expect(s.onFailure).toHaveBeenCalledWith("network");
      expect(s.replace).not.toHaveBeenCalled();
    });

    it.each([
      ["401（ID トークンの確かめの失敗）", 401],
      ["403", 403],
      ["500", 500],
      ["503", 503],
    ])("200 以外は server: %s", async (_name, status) => {
      const s = setup({ result: credential, pending, response: new Response("{}", { status }) });
      await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
      expect(s.onFailure).toHaveBeenCalledTimes(1);
      expect(s.onFailure).toHaveBeenCalledWith("server");
      expect(s.replace).not.toHaveBeenCalled();
    });

    it.each([
      ["本文が JSON でない", "<html>"],
      ["本文に redirectTo が無い", "{}"],
      ["redirectTo が文字列でない", JSON.stringify({ redirectTo: 42 })],
    ])("200 で本文が読めないときは server（届いた応答の中身の問題）: %s", async (_name, body) => {
      const s = setup({ result: credential, pending, response: new Response(body, { status: 200 }) });
      await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
      expect(s.onFailure).toHaveBeenCalledTimes(1);
      expect(s.onFailure).toHaveBeenCalledWith("server");
    });

    it("200 は ok で、知らせを出さずに移る", async () => {
      const s = setup({ result: credential, pending });
      await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
      expect(s.onFailure).not.toHaveBeenCalled();
      expect(s.replace).toHaveBeenCalledWith("/profile?locale=ja");
    });
  });

  describe("始める（start）", () => {
    it("SDK の読み込み・開始が投げたら network", async () => {
      const s = setup();
      s.client.start.mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module"));
      await s.flow.start({ config: CONFIG, returnTo: "/a", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
      expect(s.onFailure).toHaveBeenCalledTimes(1);
      expect(s.onFailure).toHaveBeenCalledWith("network");
    });

    it("設定が無ければ server", async () => {
      const s = setup();
      await s.flow.start({ config: null, returnTo: "/a", locale: "ja", onFailure: s.onFailure, onInAppBrowser: s.onInAppBrowser });
      expect(s.onFailure).toHaveBeenCalledTimes(1);
      expect(s.onFailure).toHaveBeenCalledWith("server");
    });
  });

  describe("Google から戻った結果（getResult）", () => {
    it("error で network が真（auth/network-request-failed）なら network", async () => {
      const s = setup({ result: { kind: "error", network: true }, pending });
      await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
      expect(s.onFailure).toHaveBeenCalledTimes(1);
      expect(s.onFailure).toHaveBeenCalledWith("network");
      expect(s.fetch).not.toHaveBeenCalled();
    });

    it("error で network が偽なら server", async () => {
      const s = setup({ result: { kind: "error", network: false }, pending });
      await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
      expect(s.onFailure).toHaveBeenCalledTimes(1);
      expect(s.onFailure).toHaveBeenCalledWith("server");
    });

    it("getResult が投げた（ふつうは起きない）ときは server", async () => {
      const s = setup({ result: new Error("synthetic"), pending });
      await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
      expect(s.onFailure).toHaveBeenCalledTimes(1);
      expect(s.onFailure).toHaveBeenCalledWith("server");
    });

    it.each(["cancelled", "none"] as const)("%s は何も出さない", async (kind) => {
      const s = setup({ result: { kind }, pending });
      await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure });
      expect(s.onFailure).not.toHaveBeenCalled();
    });
  });
});

// 待ちの間に別の画面へ移ったとき（Google から戻って結果を待つ間に、利用者が別の画面を開いた）。
// 移っていたら、時間差で元の画面へ飛ばさず、その画面に留まって onSignedInHere で知らせる（画面の読み直しと成功の知らせは呼ぶ側）
describe("戻ったとき（resume）: 待ちの間に別の画面へ移ったとき", () => {
  const pending = { returnTo: "/contact?locale=ja", startedAt: NOW };
  const ok = () => new Response(JSON.stringify({ redirectTo: "/contact?locale=ja" }), { status: 200 });

  /** 今の画面を返す関数（place を書き換えると、次の呼び出しから変わる） */
  function placeOf(initial: string) {
    const holder = { place: initial };
    return { holder, currentPlace: () => holder.place };
  }

  it("結果を待つ間に画面が変わっていたら、replace せず、onSignedInHere を1回呼び、idle に戻る（失敗の知らせは出さない）", async () => {
    const { holder, currentPlace } = placeOf("/login?locale=ja");
    const onSignedInHere = vi.fn<() => void>();
    const s = setup({ result: credential, pending, response: ok() });
    s.client.getResult.mockImplementationOnce(async () => {
      // SDK を待っている間に、利用者がナビで別の画面へ移った
      holder.place = "/izakayas?locale=ja";
      return credential;
    });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure, currentPlace, onSignedInHere });
    expect(s.fetch).toHaveBeenCalledTimes(1);
    expect(s.replace).not.toHaveBeenCalled();
    expect(onSignedInHere).toHaveBeenCalledTimes(1);
    expect(s.onFailure).not.toHaveBeenCalled();
    expect(s.client.signOut).toHaveBeenCalledTimes(1);
    expect(s.store.has(PENDING_KEY)).toBe(false);
    expect(s.flow.getSnapshot()).toBe("idle");
  });

  it("POST の応答を待つ間に画面が変わったときも、移らない", async () => {
    const { holder, currentPlace } = placeOf("/login?locale=ja");
    const onSignedInHere = vi.fn<() => void>();
    const s = setup({ result: credential, pending });
    s.fetch.mockImplementationOnce(async () => {
      holder.place = "/?locale=ja";
      return ok();
    });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure, currentPlace, onSignedInHere });
    expect(s.replace).not.toHaveBeenCalled();
    expect(onSignedInHere).toHaveBeenCalledTimes(1);
  });

  it("onSignedInHere は、signOut と login.pending の消去の後に呼ぶ", async () => {
    const { holder, currentPlace } = placeOf("/login?locale=ja");
    const s = setup({ result: credential, pending, response: ok() });
    const onSignedInHere = vi.fn<() => void>(() => {
      s.events.push("onSignedInHere");
    });
    s.client.getResult.mockImplementationOnce(async () => {
      holder.place = "/izakayas?locale=ja";
      return credential;
    });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure, currentPlace, onSignedInHere });
    const index = (name: string) => s.events.indexOf(name);
    expect(index("onSignedInHere")).toBeGreaterThan(index("client.signOut"));
    expect(index("onSignedInHere")).toBeGreaterThan(index(`removeItem ${PENDING_KEY}`));
  });

  it("画面が変わっていなければ、今までどおり redirectTo へ replace し、onSignedInHere は呼ばない", async () => {
    const { currentPlace } = placeOf("/login?locale=ja");
    const onSignedInHere = vi.fn<() => void>();
    const s = setup({ result: credential, pending, response: ok() });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure, currentPlace, onSignedInHere });
    expect(s.replace).toHaveBeenCalledWith("/contact?locale=ja");
    expect(onSignedInHere).not.toHaveBeenCalled();
    expect(s.flow.getSnapshot()).toBe("busy");
  });

  it("画面が変わっていても、失敗なら今までどおり失敗の知らせを出す（onSignedInHere は呼ばない）", async () => {
    const { holder, currentPlace } = placeOf("/login?locale=ja");
    const onSignedInHere = vi.fn<() => void>();
    const s = setup({ result: credential, pending, response: new Response("{}", { status: 500 }) });
    s.client.getResult.mockImplementationOnce(async () => {
      holder.place = "/izakayas?locale=ja";
      return credential;
    });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure, currentPlace, onSignedInHere });
    expect(s.replace).not.toHaveBeenCalled();
    expect(onSignedInHere).not.toHaveBeenCalled();
    expect(s.onFailure).toHaveBeenCalledWith("server");
  });

  it("画面が変わっていても、結果が無い（none）なら何もしない", async () => {
    const { holder, currentPlace } = placeOf("/login?locale=ja");
    const onSignedInHere = vi.fn<() => void>();
    const s = setup({ result: { kind: "none" }, pending });
    s.client.getResult.mockImplementationOnce(async () => {
      holder.place = "/izakayas?locale=ja";
      return { kind: "none" };
    });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure, currentPlace, onSignedInHere });
    expect(onSignedInHere).not.toHaveBeenCalled();
    expect(s.onFailure).not.toHaveBeenCalled();
  });

  it("移った後に、もう一度 resume を呼べる（login.pending が無いので何もしない）", async () => {
    const { holder, currentPlace } = placeOf("/login?locale=ja");
    const onSignedInHere = vi.fn<() => void>();
    const s = setup({ result: credential, pending, response: ok() });
    s.client.getResult.mockImplementationOnce(async () => {
      holder.place = "/izakayas?locale=ja";
      return credential;
    });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure, currentPlace, onSignedInHere });
    await s.flow.resume({ config: CONFIG, locale: "ja", onFailure: s.onFailure, currentPlace, onSignedInHere });
    expect(s.client.getResult).toHaveBeenCalledTimes(1);
    expect(onSignedInHere).toHaveBeenCalledTimes(1);
  });
});

// 先読み（warmUp）: Google から戻ったかもしれない（login.pending がある）ときだけ、画面が動き出す前に SDK の読み込みを始める
describe("先読み（warmUp）", () => {
  it("login.pending があれば、SDK の preload を1回呼ぶ", () => {
    const s = setup({ pending: { returnTo: "/", startedAt: NOW } });
    s.flow.warmUp();
    expect(s.client.preload).toHaveBeenCalledTimes(1);
  });

  it("login.pending が無ければ、preload を呼ばない（ふつうの画面で SDK を読まない）", () => {
    const s = setup();
    s.flow.warmUp();
    expect(s.client.preload).not.toHaveBeenCalled();
  });

  it("sessionStorage が使えない（読むと投げる）ときも、投げずに何もしない", () => {
    const s = setup();
    const flow = createLoginFlow({
      client: s.client,
      storage: {
        getItem: () => {
          throw new Error("SecurityError");
        },
        setItem: () => {},
        removeItem: () => {},
        key: () => null,
        length: 0,
      },
      fetch: s.fetch,
      replace: s.replace,
      now: () => NOW,
      origin: ORIGIN,
      userAgent: NORMAL_UA,
    });
    expect(() => flow.warmUp()).not.toThrow();
    expect(s.client.preload).not.toHaveBeenCalled();
  });

  it("preload が投げても、投げない", () => {
    const s = setup({ pending: { returnTo: "/", startedAt: NOW } });
    s.client.preload.mockImplementationOnce(() => {
      throw new Error("synthetic");
    });
    expect(() => s.flow.warmUp()).not.toThrow();
  });
});
