// 一覧の検索のパラメータと URL（app/lib/izakaya-search.ts。specs/004-izakaya の research.md R-01・S-09、data-model.md の 2、contracts/http.md「一覧の画面の中の移動」）。
// 読むのは locale・q[name_cont]（最後の値）・q[tags_id_all][] だけ。合成の値だけを使う。
import { describe, expect, it } from "vitest";

import { izakayasHref, likePattern, parseId, parseIzakayaSearch, toggleTag } from "../app/lib/izakaya-search";

function parse(query: string) {
  return parseIzakayaSearch(new URLSearchParams(query));
}

const NAME = "q[name_cont]";
const TAG = "q[tags_id_all][]";

function params(entries: [string, string][]): URLSearchParams {
  const result = new URLSearchParams();
  for (const [key, value] of entries) result.append(key, value);
  return result;
}

describe("parseIzakayaSearch: 読むパラメータ", () => {
  it("パラメータが無ければ条件なし", () => {
    expect(parse("")).toEqual({ name: "", tagIds: [], none: false });
  });

  it("店名とタグを読む", () => {
    expect(parseIzakayaSearch(params([[NAME, "abc"], [TAG, "3"], [TAG, "1"]]))).toEqual({
      name: "abc",
      tagIds: [3, 1],
      none: false,
    });
  });

  it("エンコードされたキーも読む", () => {
    expect(parse("q%5Bname_cont%5D=a+b&q%5Btags_id_all%5D%5B%5D=2")).toEqual({
      name: "a b",
      tagIds: [2],
      none: false,
    });
  });

  it("店名が複数あれば最後の値", () => {
    expect(parseIzakayaSearch(params([[NAME, "first"], [NAME, "last"]])).name).toBe("last");
  });

  it("locale・q[s]・ほかの q[…]・lat・lng は読まない（エラーにもしない）", () => {
    const result = parse("locale=en&q%5Bs%5D=name+desc&q%5Bid_eq%5D=1&q%5Bname_eq%5D=x&lat=1&lng=2&other=3");
    expect(result).toEqual({ name: "", tagIds: [], none: false });
  });

  it("q[tags_id_all] の `[]` が無い形は読まない", () => {
    expect(parse("q%5Btags_id_all%5D=1")).toEqual({ name: "", tagIds: [], none: false });
  });
});

describe("parseIzakayaSearch: 店名", () => {
  it("前後の空白（全角を含む）を除く", () => {
    expect(parseIzakayaSearch(params([[NAME, " 　 abc 　 "]])).name).toBe("abc");
  });

  it("途中の空白は残す", () => {
    expect(parseIzakayaSearch(params([[NAME, "a b　c"]])).name).toBe("a b　c");
  });

  it("空白だけなら条件なし", () => {
    expect(parseIzakayaSearch(params([[NAME, " 　 "]]))).toEqual({ name: "", tagIds: [], none: false });
  });

  it("200 文字（コードポイント）ちょうどは通す", () => {
    expect(parseIzakayaSearch(params([[NAME, "あ".repeat(200)]])).none).toBe(false);
  });

  it("200 文字を超えたら 0 件の印", () => {
    expect(parseIzakayaSearch(params([[NAME, "あ".repeat(201)]])).none).toBe(true);
  });

  it("サロゲートペアは 1 文字として数える（200 文字は通り、201 文字は 0 件）", () => {
    const pair = "\u{20BB7}";
    expect(parseIzakayaSearch(params([[NAME, pair.repeat(200)]])).none).toBe(false);
    expect(parseIzakayaSearch(params([[NAME, pair.repeat(201)]])).none).toBe(true);
  });

  it("長さは trim の後で数える", () => {
    expect(parseIzakayaSearch(params([[NAME, ` ${"a".repeat(200)} `]])).none).toBe(false);
  });
});

describe("parseIzakayaSearch: タグ", () => {
  it("空の値（空白だけを含む）は除く", () => {
    expect(parseIzakayaSearch(params([[TAG, ""], [TAG, "  "], [TAG, "4"]]))).toEqual({
      name: "",
      tagIds: [4],
      none: false,
    });
  });

  it("重ねは 1 つにまとめ、読んだ順を保つ", () => {
    expect(parseIzakayaSearch(params([[TAG, "5"], [TAG, "2"], [TAG, "5"], [TAG, "1"], [TAG, "2"]])).tagIds).toEqual([5, 2, 1]);
  });

  it.each(["abc", "0", "-1", "01", "1-x", "1.5", "1234567890", "+1"])("合わない値 %s が 1 つでもあれば 0 件の印", (bad) => {
    expect(parseIzakayaSearch(params([[TAG, "1"], [TAG, bad]])).none).toBe(true);
  });

  it("9 桁までの番号は通す", () => {
    expect(parseIzakayaSearch(params([[TAG, "123456789"]]))).toEqual({ name: "", tagIds: [123456789], none: false });
  });

  it("存在しない番号も残す（0 件になるかは D1 に聞く）", () => {
    expect(parseIzakayaSearch(params([[TAG, "999999"]]))).toEqual({ name: "", tagIds: [999999], none: false });
  });

  it("違う番号が 50 個までは通す", () => {
    const entries = Array.from({ length: 50 }, (_, i): [string, string] => [TAG, String(i + 1)]);
    const result = parseIzakayaSearch(params(entries));
    expect(result.none).toBe(false);
    expect(result.tagIds).toHaveLength(50);
  });

  it("違う番号が 50 個を超えたら 0 件の印", () => {
    const entries = Array.from({ length: 51 }, (_, i): [string, string] => [TAG, String(i + 1)]);
    expect(parseIzakayaSearch(params(entries)).none).toBe(true);
  });

  it("重ねを除いて 50 個以内なら 0 件にしない", () => {
    const entries = Array.from({ length: 60 }, (_, i): [string, string] => [TAG, String((i % 50) + 1)]);
    const result = parseIzakayaSearch(params(entries));
    expect(result.none).toBe(false);
    expect(result.tagIds).toHaveLength(50);
  });
});

describe("likePattern", () => {
  it("%…% で囲む", () => {
    expect(likePattern("abc")).toBe("%abc%");
  });

  it("`\\`・`%`・`_` を逃がす", () => {
    expect(likePattern("100%")).toBe("%100\\%%");
    expect(likePattern("a_b")).toBe("%a\\_b%");
    expect(likePattern("c\\d")).toBe("%c\\\\d%");
    expect(likePattern("%_\\")).toBe("%\\%\\_\\\\%");
  });

  it("全角の文字はそのまま", () => {
    expect(likePattern("ＡＢＣ")).toBe("%ＡＢＣ%");
  });
});

describe("parseId", () => {
  it.each([
    ["1", 1],
    ["123456789", 123456789],
    ["10", 10],
  ])("%s は数 %d", (value, expected) => {
    expect(parseId(value)).toBe(expected);
  });

  it.each(["0", "01", "1-x", "favorites", "1234567890", "", " 1", "1 ", "-1", "1.0", "+1", "１"])("%j は null", (value) => {
    expect(parseId(value)).toBeNull();
  });

  it("undefined・null は null", () => {
    expect(parseId(undefined)).toBeNull();
    expect(parseId(null)).toBeNull();
  });
});

describe("toggleTag", () => {
  const ORDER = [10, 20, 30, 40];

  it("足すと、表示順に並べる", () => {
    expect(toggleTag([30], 10, ORDER)).toEqual([10, 30]);
    expect(toggleTag([10, 40], 30, ORDER)).toEqual([10, 30, 40]);
    expect(toggleTag([], 20, ORDER)).toEqual([20]);
  });

  it("選んでいれば外す", () => {
    expect(toggleTag([10, 20, 30], 20, ORDER)).toEqual([10, 30]);
    expect(toggleTag([20], 20, ORDER)).toEqual([]);
  });

  it("元の配列は変えない", () => {
    const original = [30];
    toggleTag(original, 10, ORDER);
    expect(original).toEqual([30]);
  });

  it("もう一度押すと元に戻る（表示順に並んでいるとき）", () => {
    const added = toggleTag([10, 40], 30, ORDER);
    expect(toggleTag(added, 30, ORDER)).toEqual([10, 40]);
  });

  it("表示順に無い番号は、表示順の後ろに、今の順のまま残す", () => {
    expect(toggleTag([999, 20], 10, ORDER)).toEqual([10, 20, 999]);
    expect(toggleTag([20], 999, ORDER)).toEqual([20, 999]);
    expect(toggleTag([999, 888, 20], 20, ORDER)).toEqual([999, 888]);
  });
});

describe("izakayasHref", () => {
  it("条件なしは locale だけ", () => {
    expect(izakayasHref({ name: "", tagIds: [] }, "ja")).toBe("/izakayas?locale=ja");
    expect(izakayasHref({ name: "", tagIds: [] }, "en")).toBe("/izakayas?locale=en");
  });

  it("店名とタグと locale を、現行のキー名で付ける", () => {
    const href = izakayasHref({ name: "abc", tagIds: [3, 1] }, "en");
    expect(href.startsWith("/izakayas?")).toBe(true);
    const search = new URL(href, "http://localhost").searchParams;
    expect([...search.keys()]).toEqual([NAME, TAG, TAG, "locale"]);
    expect(search.get(NAME)).toBe("abc");
    expect(search.getAll(TAG)).toEqual(["3", "1"]);
    expect(search.get("locale")).toBe("en");
  });

  it("店名が空なら q[name_cont] を付けない", () => {
    const search = new URL(izakayasHref({ name: "", tagIds: [2] }, "ja"), "http://localhost").searchParams;
    expect(search.has(NAME)).toBe(false);
    expect(search.getAll(TAG)).toEqual(["2"]);
  });

  it("タグは渡した順のまま", () => {
    const search = new URL(izakayasHref({ name: "", tagIds: [9, 2, 5] }, "ja"), "http://localhost").searchParams;
    expect(search.getAll(TAG)).toEqual(["9", "2", "5"]);
  });

  it("店名の記号・空白・日本語は、読み戻すと元の値になる", () => {
    for (const name of ["100%", "a_b", "c\\d", "a b&c=d", "ＡＢＣ", "居酒屋 ほげ", "#hash?x"]) {
      const href = izakayasHref({ name, tagIds: [] }, "ja");
      const search = new URL(href, "http://localhost").searchParams;
      expect(search.get(NAME), name).toBe(name);
      expect(parseIzakayaSearch(search).name).toBe(name);
    }
  });

  it("組み立てた URL を読み戻すと、同じ条件になる", () => {
    const query = { name: "abc", tagIds: [4, 2] };
    const search = new URL(izakayasHref(query, "ja"), "http://localhost").searchParams;
    expect(parseIzakayaSearch(search)).toEqual({ ...query, none: false });
  });

  it("検索解除・絞り込み解除・タグの操作は、組み合わせで作れる", () => {
    const order = [1, 2, 3];
    const query = { name: "abc", tagIds: [1, 3] };
    // 検索解除: 店名を外す（タグと言語は残す）
    expect(izakayasHref({ ...query, name: "" }, "en")).toBe(izakayasHref({ name: "", tagIds: [1, 3] }, "en"));
    // 絞り込み解除: タグを外す（店名と言語は残す）
    const cleared = new URL(izakayasHref({ ...query, tagIds: [] }, "en"), "http://localhost").searchParams;
    expect(cleared.get(NAME)).toBe("abc");
    expect(cleared.has(TAG)).toBe(false);
    expect(cleared.get("locale")).toBe("en");
    // タグを押す: 店名と言語を残して、表示順に並べる
    const toggled = new URL(izakayasHref({ ...query, tagIds: toggleTag(query.tagIds, 2, order) }, "en"), "http://localhost").searchParams;
    expect(toggled.get(NAME)).toBe("abc");
    expect(toggled.getAll(TAG)).toEqual(["1", "2", "3"]);
    expect(toggled.get("locale")).toBe("en");
  });
});
