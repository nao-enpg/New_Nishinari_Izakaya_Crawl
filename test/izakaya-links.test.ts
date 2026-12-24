// 店の詳細の3つのボタンの URL（app/lib/izakaya-links.ts。specs/004-izakaya の research.md R-08、data-model.md の 2、tasks.md T032）。
// 純粋な関数。店名と place_id は合成の値。値はエンコードされ、座標は使わない。
import { describe, expect, it } from "vitest";

import { izakayaLinks } from "../app/lib/izakaya-links";
import { planItemWalkingUrl } from "../app/lib/plans/rules";

const SHOP = { name: "架空酒場 いろは", placeId: "synthetic-place-0001" };

describe("izakayaLinks: URL の形（R-08）", () => {
  it("Google マップは search の形で、店名と place_id を渡す（C-004）", () => {
    const { googleMap } = izakayaLinks(SHOP);
    expect(googleMap).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(SHOP.name)}&query_place_id=synthetic-place-0001`,
    );
  });

  it("行き方は dir の形で、行き先に店名と place_id を渡し、移動の手段は徒歩。出発は指定しない（C-005・C-052）", () => {
    const { directions } = izakayaLinks(SHOP);
    expect(directions).toBe(
      `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(SHOP.name)}&destination_place_id=synthetic-place-0001&travelmode=walking`,
    );
    expect(directions).not.toContain("origin");
  });

  it("行き方の URL は、旅程表の店の「ここへ行く」と同じ作り方（1つにまとめた。C-052）", () => {
    for (const shop of [SHOP, { name: "a b&c#d", placeId: "p&q" }]) {
      expect(izakayaLinks(shop).directions).toBe(planItemWalkingUrl(shop));
    }
  });

  it("YouTube の語は「西成 」+ 店名（現行と同じ形）", () => {
    const { youtube } = izakayaLinks(SHOP);
    expect(youtube).toBe(`https://www.youtube.com/results?search_query=${encodeURIComponent(`西成 ${SHOP.name}`)}`);
    expect(new URL(youtube).searchParams.get("search_query")).toBe("西成 架空酒場 いろは");
  });

  it("3つとも https で、座標（lat・lng）を含まない", () => {
    const links = izakayaLinks(SHOP);
    for (const url of Object.values(links)) {
      expect(url.startsWith("https://")).toBe(true);
      expect(url).not.toMatch(/lat|lng/);
    }
  });

  it("返す値は googleMap・directions・youtube だけ", () => {
    expect(Object.keys(izakayaLinks(SHOP)).sort()).toEqual(["directions", "googleMap", "youtube"]);
  });
});

describe("izakayaLinks: 値のエンコード", () => {
  /** 区切りの文字（空白・&・#・=・? など）を含む店名 */
  const TRICKY = [
    "A B",
    "a&b=c",
    "x#y",
    "100% ほへと",
    "q?r/s",
    "a+b",
    "c\\d",
    "ＡＢＣ 架空",
    "日本語 の 店",
  ];

  it.each(TRICKY)("店名 %j は値の中に閉じ込められ、読み戻すと元の店名になる", (name) => {
    const { googleMap, directions, youtube } = izakayaLinks({ name, placeId: "synthetic-place-0002" });

    const map = new URL(googleMap);
    expect(map.origin + map.pathname).toBe("https://www.google.com/maps/search/");
    expect([...map.searchParams.keys()]).toEqual(["api", "query", "query_place_id"]);
    expect(map.searchParams.get("query")).toBe(name);
    expect(map.searchParams.get("query_place_id")).toBe("synthetic-place-0002");
    expect(map.hash).toBe("");

    const dir = new URL(directions);
    expect(dir.origin + dir.pathname).toBe("https://www.google.com/maps/dir/");
    expect([...dir.searchParams.keys()]).toEqual(["api", "destination", "destination_place_id", "travelmode"]);
    expect(dir.searchParams.get("travelmode")).toBe("walking");
    expect(dir.searchParams.get("destination")).toBe(name);
    expect(dir.hash).toBe("");

    const yt = new URL(youtube);
    expect(yt.origin + yt.pathname).toBe("https://www.youtube.com/results");
    expect([...yt.searchParams.keys()]).toEqual(["search_query"]);
    expect(yt.searchParams.get("search_query")).toBe(`西成 ${name}`);
    expect(yt.hash).toBe("");
  });

  it("空白は %20（+ ではない）、& は %26、# は %23 になる", () => {
    const { googleMap } = izakayaLinks({ name: "A B&C#D", placeId: "synthetic-place-0003" });
    expect(googleMap).toContain("query=A%20B%26C%23D");
    expect(googleMap).not.toMatch(/query=[^&]*[ #]/);
  });

  it("place_id もエンコードする（区切りの文字を含んでも、ほかの引数に漏れない）", () => {
    const { googleMap, directions } = izakayaLinks({ name: "店", placeId: "a&b#c d" });
    expect(new URL(googleMap).searchParams.get("query_place_id")).toBe("a&b#c d");
    expect(new URL(directions).searchParams.get("destination_place_id")).toBe("a&b#c d");
    expect(new URL(googleMap).hash).toBe("");
  });
});
