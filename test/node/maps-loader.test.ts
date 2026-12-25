// Maps の読み込み口の動き（app/lib/google/maps-loader.ts。specs/004-izakaya の contracts/google.md の「読み込み口」、research.md R-07、tasks.md T061 のレビュー）。
// workerd には DOM が無く、E2E では偽物（maps-loader.e2e.ts）に替わるので、本物の読み込み口は、最小の偽の window・document で Node 上で確かめる
// （`<script>` を足した記録と、callback の呼び出しだけを持つ）。ページの中の状態（共有の Promise）は、テストごとにモジュールを読み直して空にする。合成の値だけを使う。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type FakeScript = { src: string; async: boolean; onerror: (() => void) | null; removed: boolean; remove(): void };

const OPTIONS = { browserKey: "synthetic-maps-key", locale: "ja" } as const;

let appended: FakeScript[];
let fakeWindow: Record<string, unknown>;
const importLibrary = vi.fn(async (_library: string) => ({}));

/**
 * 本物の maps-loader.ts を、テストごとに読み直す（ページの中の状態を空にする）。
 * maps-loader.ts はブラウザの型（window・document）を使うので、Node 向けの型の設定（tsconfig.scripts.json）には入れず、型の検査の外にして読み込む。
 */
type MapsLoaderModule = { loadGoogleLibraries(options: { browserKey: string; locale: "ja" | "en" }, libraries: string[]): Promise<void> };
const MODULE_PATH: string = "../../app/lib/google/maps-loader.ts";
async function loadModule(): Promise<MapsLoaderModule> {
  vi.resetModules();
  return (await import(/* @vite-ignore */ MODULE_PATH)) as MapsLoaderModule;
}

/** callback の名前（`<script src>` の callback の値） */
function callbackNameOf(script: FakeScript): string {
  return new URL(script.src).searchParams.get("callback")!;
}

/** Google の script が読み終わった（callback を呼ぶ。google.maps ができる） */
function finishLoading(script: FakeScript): void {
  fakeWindow["google"] = { maps: { importLibrary } };
  (fakeWindow[callbackNameOf(script)] as () => void)();
}

beforeEach(() => {
  appended = [];
  fakeWindow = {};
  importLibrary.mockClear();
  vi.stubGlobal("window", fakeWindow);
  // 人のブラウザ（案 A の見分けで、自動で動くブラウザにならない）
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1", webdriver: false });
  vi.stubGlobal("document", {
    createElement: (tag: string): FakeScript => {
      expect(tag).toBe("script");
      return {
        src: "",
        async: false,
        onerror: null,
        removed: false,
        remove() {
          this.removed = true;
        },
      };
    },
    head: { appendChild: (script: FakeScript) => appended.push(script) },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadGoogleLibraries（ブラウザの中）", () => {
  it("<script> を1回だけ足す。同時の呼び出しは1つにまとまり、callback で resolve して、要るライブラリを読む。callback の全体の値は消える", async () => {
    const { loadGoogleLibraries } = await loadModule();
    const first = loadGoogleLibraries(OPTIONS, ["maps", "marker"]);
    const second = loadGoogleLibraries(OPTIONS, ["places"]);
    expect(appended).toHaveLength(1);
    const script = appended[0]!;
    expect(script.async).toBe(true);
    expect(script.src.startsWith("https://maps.googleapis.com/maps/api/js?")).toBe(true);
    expect(typeof fakeWindow[callbackNameOf(script)]).toBe("function");

    finishLoading(script);
    await Promise.all([first, second]);
    expect(importLibrary.mock.calls.map(([name]) => name).sort()).toEqual(["maps", "marker", "places"]);
    expect(callbackNameOf(script) in fakeWindow).toBe(false);

    // 成功の後の呼び出しも、足さない
    await loadGoogleLibraries(OPTIONS, ["maps"]);
    expect(appended).toHaveLength(1);
  });

  it("onerror で reject し、callback の全体の値を消す。その後の呼び出しは <script> を足さずに reject する（ページで1回だけ）", async () => {
    const { loadGoogleLibraries } = await loadModule();
    const first = loadGoogleLibraries(OPTIONS, ["maps"]);
    const script = appended[0]!;
    const name = callbackNameOf(script);
    script.onerror!();
    await expect(first).rejects.toThrow();
    expect(script.removed).toBe(true);
    expect(name in fakeWindow).toBe(false);

    // 画面に入るカードごとの呼び出し（言語が同じでも違っても）で、<script> を足し直さない
    await expect(loadGoogleLibraries(OPTIONS, ["places"])).rejects.toThrow();
    await expect(loadGoogleLibraries({ browserKey: "synthetic-maps-key", locale: "en" }, ["maps"])).rejects.toThrow();
    expect(appended).toHaveLength(1);
    expect(importLibrary).not.toHaveBeenCalled();
  });

  it("エラーの文言に、キーを含めない", async () => {
    const { loadGoogleLibraries } = await loadModule();
    const first = loadGoogleLibraries(OPTIONS, ["maps"]);
    appended[0]!.onerror!();
    const error = (await first.then(
      () => null,
      (reason: unknown) => reason,
    )) as Error;
    expect(error).toBeInstanceOf(Error);
    expect(error.message).not.toContain(OPTIONS.browserKey);
  });
});

describe("loadGoogleLibraries（自動で動くブラウザ。Places UI Kit の回数を減らす案 A）", () => {
  it.each([
    ["navigator.webdriver が true", { userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", webdriver: true }],
    ["Googlebot の User-Agent", { userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/143.0.0.0 Safari/537.36" }],
  ])("%s なら、<script> を足さずに reject する", async (_name, nav) => {
    vi.stubGlobal("navigator", nav);
    const { loadGoogleLibraries } = await loadModule();
    await expect(loadGoogleLibraries(OPTIONS, ["places"])).rejects.toThrow();
    expect(appended).toHaveLength(0);
  });
});
