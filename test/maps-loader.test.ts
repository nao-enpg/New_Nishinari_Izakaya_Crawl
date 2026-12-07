// Maps の読み込み口（app/lib/google/maps-loader.ts。specs/004-izakaya の contracts/google.md の「読み込み口」の「固定する値」、research.md R-07）。
// 読み込みの URL を作る純粋な関数と、ブラウザの外で呼んだときの失敗を確かめる。<script> を足す動きは E2E の偽物（maps-loader.e2e.ts）で確かめる。
// 合成の値だけを使う。
import { describe, expect, it } from "vitest";

import { buildMapsScriptUrl, loadGoogleLibraries } from "../app/lib/google/maps-loader";

describe("buildMapsScriptUrl", () => {
  it("maps.googleapis.com の js に、key・v=weekly・language・region=JP・loading=async・callback を付ける（この順）", () => {
    const url = new URL(buildMapsScriptUrl({ browserKey: "synthetic-maps-key", locale: "ja" }, "synthCallback"));
    expect(`${url.origin}${url.pathname}`).toBe("https://maps.googleapis.com/maps/api/js");
    expect([...url.searchParams.entries()]).toEqual([
      ["key", "synthetic-maps-key"],
      ["v", "weekly"],
      ["language", "ja"],
      ["region", "JP"],
      ["loading", "async"],
      ["callback", "synthCallback"],
    ]);
  });

  it.each(["ja", "en"] as const)("language は表示中の言語（%s）", (locale) => {
    const url = new URL(buildMapsScriptUrl({ browserKey: "synthetic-maps-key", locale }, "synthCallback"));
    expect(url.searchParams.get("language")).toBe(locale);
  });

  it("キーは URL エンコードされる（& や = で別の引数にならない）", () => {
    const text = buildMapsScriptUrl({ browserKey: "a&b=c d/é", locale: "en" }, "synthCallback");
    expect(text).toContain("key=a%26b%3Dc+d%2F%C3%A9&v=weekly");
    const url = new URL(text);
    expect(url.searchParams.get("key")).toBe("a&b=c d/é");
    expect(url.searchParams.get("v")).toBe("weekly");
  });
});

describe("loadGoogleLibraries", () => {
  it("ブラウザの外（document が無い。サーバーの描画）で呼ぶと reject する", async () => {
    // workerd 上のテストには document が無い
    await expect(loadGoogleLibraries({ browserKey: "synthetic-maps-key", locale: "ja" }, ["places"])).rejects.toThrow();
  });
});
