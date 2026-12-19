// 一覧の検索のパラメータと URL（app/lib/izakaya-search.ts。specs/004-izakaya の research.md R-01・S-09、data-model.md の 2、contracts/http.md「一覧の画面の中の移動」）。
// 読むのは locale・q[name_cont]（最後の値）・q[tags_id_all][] だけ。合成の値だけを使う。
// F8（specs/008-izakaya-list-more の data-model.md の 1・2、research.md R-01・R-05、spec の FR-005・FR-008・FR-015 と Edge Cases）の
// 出す件数 shown の読み方と、shown だけを置き換える URL の作りも、ここで確かめる。
// F13（specs/013-izakaya-list-random の research.md R-02・R-04、tasks.md T003）の種 random の読み方と、random を置き換える・除く URL の作りも、ここで確かめる。
import { describe, expect, it } from "vitest";

import {
  izakayasHref,
  izakayasMoreHref,
  type IzakayaQuery,
  likePattern,
  parseId,
  parseIzakayaSearch,
  parseRandom,
  parseShown,
  searchToWriteSeed,
  toggleTag,
  withoutListParams,
  withoutRandom,
  withoutShown,
  withRandom,
  withShown,
} from "../app/lib/izakaya-search";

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

// ---- F8: 出す件数 shown（data-model.md の 1・2、research.md R-01） ----

describe("parseShown（F8。FR-005、spec の Edge Cases）", () => {
  function shown(query: string): number {
    return parseShown(new URLSearchParams(query));
  }

  it("無いときは 10", () => {
    expect(shown("")).toBe(10);
    expect(shown("locale=ja&q%5Bname_cont%5D=abc")).toBe(10);
  });

  it.each(["abc", "0", "-1", "-10", "1e3", "1e2", "010", "1234567890", "", " 10", "10 ", "+10", "1.0", "１０", "10abc"])(
    "形に合わない %j は 10",
    (value) => {
      expect(parseShown(params([["shown", value]]))).toBe(10);
    },
  );

  it.each([
    ["1", 10],
    ["5", 10],
    ["9", 10],
    ["10", 10],
    ["11", 20],
    ["15", 20],
    ["20", 20],
    ["25", 30],
    ["200", 200],
    ["123456789", 123456790],
  ])("%s は %d（10 未満は 10、10 の倍数でなければ切り上げ）", (value, expected) => {
    expect(parseShown(params([["shown", value]]))).toBe(expected);
  });

  it("9 桁までは通す（全件より多くてよい。表示で全件に切る）", () => {
    expect(shown("shown=999999990")).toBe(999999990);
  });

  it("複数あれば最後の値", () => {
    expect(shown("shown=30&shown=20")).toBe(20);
    expect(shown("shown=abc&shown=30")).toBe(30);
    // 最後の値が形に合わなければ、前の値があっても 10
    expect(shown("shown=30&shown=abc")).toBe(10);
  });

  it("%-エンコードした値とキーも、読み戻した値で読む", () => {
    expect(shown("shown=%31%30")).toBe(10);
    expect(shown("shown=%32%35")).toBe(30);
    expect(shown("sh%6Fwn=20")).toBe(20);
  });

  it("ほかのキー（shownx・q[shown]）は読まない", () => {
    expect(shown("shownx=30&q%5Bshown%5D=30")).toBe(10);
  });
});

// ---- F8: shown だけを置き換える URL（data-model.md の 2、research.md R-05、FR-004・FR-008） ----

/** 旧サイトの検索のフォームが作っていた形の URL（utf8 と commit が付く） */
const LEGACY_SEARCH = "?utf8=%E2%9C%93&q%5Bname_cont%5D=abc&commit=%E6%A4%9C%E7%B4%A2&locale=ja";

describe("withoutShown（F8）", () => {
  it("shown だけを除き、ほかは元の文字と順のまま", () => {
    expect(withoutShown("?a=1&shown=20&b=2")).toBe("?a=1&b=2");
    expect(withoutShown("?shown=20&locale=ja")).toBe("?locale=ja");
    expect(withoutShown("?locale=ja&shown=20")).toBe("?locale=ja");
  });

  it("残りが無ければ空の文字", () => {
    expect(withoutShown("?shown=20")).toBe("");
    expect(withoutShown("")).toBe("");
    expect(withoutShown("?")).toBe("");
  });

  it("shown が無ければ元のまま", () => {
    expect(withoutShown("?locale=en")).toBe("?locale=en");
    expect(withoutShown(LEGACY_SEARCH)).toBe(LEGACY_SEARCH);
  });

  it("shown が2つあれば、どちらも除く", () => {
    expect(withoutShown("?shown=10&locale=ja&shown=20")).toBe("?locale=ja");
  });

  it("キーを %-エンコードした shown（sh%6Fwn）も除く", () => {
    expect(withoutShown("?sh%6Fwn=20&locale=ja")).toBe("?locale=ja");
  });

  it("値の無い shown も除く", () => {
    expect(withoutShown("?shown&locale=ja")).toBe("?locale=ja");
    expect(withoutShown("?shown=&locale=ja")).toBe("?locale=ja");
  });

  it("ほかのキー（shownx・xshown・q[shown]）と、値が shown のものは残す", () => {
    expect(withoutShown("?shownx=1&xshown=2&q%5Bshown%5D=3&a=shown")).toBe("?shownx=1&xshown=2&q%5Bshown%5D=3&a=shown");
  });

  it("前後に空白のある店名（+）・空のタグの値・旧サイトの utf8 と commit を、作り直さずに残す", () => {
    expect(withoutShown("?q%5Bname_cont%5D=+a+&shown=20&locale=ja")).toBe("?q%5Bname_cont%5D=+a+&locale=ja");
    expect(withoutShown("?q%5Btags_id_all%5D%5B%5D=&shown=20&q%5Btags_id_all%5D%5B%5D=2")).toBe(
      "?q%5Btags_id_all%5D%5B%5D=&q%5Btags_id_all%5D%5B%5D=2",
    );
    expect(withoutShown(`${LEGACY_SEARCH}&shown=30`)).toBe(LEGACY_SEARCH);
  });

  it("壊れた %-エンコードのキーがあっても例外にせず、そのまま残す", () => {
    expect(withoutShown("?%E0=1&shown=20")).toBe("?%E0=1");
  });
});

describe("withShown（F8）", () => {
  it("shown を置き換え、ほかは元の文字と順のまま", () => {
    expect(withShown("?locale=ja&shown=10", 20)).toBe("?locale=ja&shown=20");
    expect(withShown("?shown=10&locale=ja", 20)).toBe("?locale=ja&shown=20");
  });

  it("言語の指定が無ければ足さない", () => {
    expect(withShown("", 20)).toBe("?shown=20");
    expect(withShown("?shown=20", 30)).toBe("?shown=30");
  });

  it("旧サイトの utf8 と commit を残す", () => {
    expect(withShown(LEGACY_SEARCH, 20)).toBe(`${LEGACY_SEARCH}&shown=20`);
    expect(withShown(`${LEGACY_SEARCH}&shown=20`, 30)).toBe(`${LEGACY_SEARCH}&shown=30`);
  });

  it("前後に空白のある店名と空のタグの値を、作り直さずに残す", () => {
    expect(withShown("?q%5Bname_cont%5D=+a+&locale=ja", 20)).toBe("?q%5Bname_cont%5D=+a+&locale=ja&shown=20");
    expect(withShown("?q%5Btags_id_all%5D%5B%5D=&locale=en&shown=10", 20)).toBe("?q%5Btags_id_all%5D%5B%5D=&locale=en&shown=20");
  });

  it("shown が2つ・キーを %-エンコードした shown は、1つの shown にまとめる", () => {
    expect(withShown("?shown=10&locale=ja&shown=20", 30)).toBe("?locale=ja&shown=30");
    expect(withShown("?sh%6Fwn=10&locale=ja", 20)).toBe("?locale=ja&shown=20");
  });

  it("作った URL を読み戻すと、shown が渡した数で、検索の条件は元のまま", () => {
    for (const search of ["", "?locale=en", LEGACY_SEARCH, "?q%5Bname_cont%5D=+a+&q%5Btags_id_all%5D%5B%5D=&q%5Btags_id_all%5D%5B%5D=3"]) {
      const next = new URLSearchParams(withShown(search, 20));
      expect(parseShown(next), search).toBe(20);
      expect(parseIzakayaSearch(next), search).toEqual(parseIzakayaSearch(new URLSearchParams(search)));
    }
  });
});

describe("izakayasMoreHref（F8）", () => {
  it("パスと、shown だけを置き換えたクエリと、#<anchorId>", () => {
    expect(izakayasMoreHref("/izakayas", "?locale=ja", 20, "izakaya-14")).toBe("/izakayas?locale=ja&shown=20#izakaya-14");
    expect(izakayasMoreHref("/izakayas", "?locale=ja&shown=20", 30, "izakaya-24")).toBe("/izakayas?locale=ja&shown=30#izakaya-24");
  });

  it("言語の指定が無い一覧でも、shown だけを足す", () => {
    expect(izakayasMoreHref("/izakayas", "", 20, "izakaya-14")).toBe("/izakayas?shown=20#izakaya-14");
  });

  it("旧サイトの utf8 と commit、前後に空白のある店名、空のタグの値を残す", () => {
    expect(izakayasMoreHref("/izakayas", LEGACY_SEARCH, 20, "izakaya-14")).toBe(`/izakayas${LEGACY_SEARCH}&shown=20#izakaya-14`);
    expect(izakayasMoreHref("/izakayas", "?q%5Bname_cont%5D=+a+&q%5Btags_id_all%5D%5B%5D=&shown=10", 20, "izakaya-9")).toBe(
      "/izakayas?q%5Bname_cont%5D=+a+&q%5Btags_id_all%5D%5B%5D=&shown=20#izakaya-9",
    );
  });
});

describe("izakayasHref は shown を付けない（F8。FR-008・FR-015）", () => {
  // 今の URL に shown があっても、検索・検索解除・タグ・絞り込み解除の移る先は 10 件に戻る
  const current = new URLSearchParams("q%5Bname_cont%5D=abc&q%5Btags_id_all%5D%5B%5D=1&q%5Btags_id_all%5D%5B%5D=3&locale=ja&shown=30");
  const query = parseIzakayaSearch(current);
  const order = [1, 2, 3];

  it("検索の条件は shown を読まない", () => {
    expect(query).toEqual({ name: "abc", tagIds: [1, 3], none: false });
  });

  it.each<[string, IzakayaQuery]>([
    ["検索", { name: "xyz", tagIds: query.tagIds }],
    ["検索解除", { name: "", tagIds: query.tagIds }],
    ["タグ", { name: query.name, tagIds: toggleTag(query.tagIds, 2, order) }],
    ["絞り込み解除", { name: query.name, tagIds: [] }],
  ])("%s の移る先に shown が無い", (_label, next) => {
    for (const locale of ["ja", "en"] as const) {
      const href = izakayasHref(next, locale);
      const search = new URL(href, "http://localhost").searchParams;
      expect(search.has("shown"), href).toBe(false);
      expect(href).not.toContain("shown");
    }
  });
});

describe("parseRandom（F13。FR-002、spec の Edge Cases）", () => {
  it("番号の形の値を数で読む", () => {
    expect(parseRandom(new URLSearchParams("random=12345"))).toBe(12345);
    expect(parseRandom(new URLSearchParams("random=1"))).toBe(1);
    expect(parseRandom(new URLSearchParams("random=999999999"))).toBe(999_999_999);
  });

  it.each(["abc", "0", "-1", "012", "", "1e3", "1.5", " 12", "1234567890"])("形に合わない値（%j）は null", (value) => {
    expect(parseRandom(new URLSearchParams([["random", value]]))).toBeNull();
  });

  it("無いときは null", () => {
    expect(parseRandom(new URLSearchParams("locale=ja"))).toBeNull();
  });

  it("複数あれば最後の値", () => {
    expect(parseRandom(new URLSearchParams("random=1&random=22"))).toBe(22);
    expect(parseRandom(new URLSearchParams("random=1&random=abc"))).toBeNull();
  });
});

describe("withRandom・withoutRandom・withoutListParams（F13。R-04）", () => {
  it("random だけを置き換え、ほかは元の文字と順のまま（後ろに足す）", () => {
    expect(withRandom("?locale=ja&shown=20", 777)).toBe("?locale=ja&shown=20&random=777");
    expect(withRandom("?random=1&locale=ja", 777)).toBe("?locale=ja&random=777");
    expect(withRandom("", 777)).toBe("?random=777");
    expect(withRandom("?q%5Bname_cont%5D=+a+&random=abc&random=2", 5)).toBe("?q%5Bname_cont%5D=+a+&random=5");
  });

  it("withoutRandom は random だけを除く（%-エンコードのキーも）", () => {
    expect(withoutRandom("?random=1&locale=ja&shown=20")).toBe("?locale=ja&shown=20");
    expect(withoutRandom("?r%61ndom=1&locale=ja")).toBe("?locale=ja");
    expect(withoutRandom("?random=1")).toBe("");
    expect(withoutRandom("?randomx=1&xrandom=2")).toBe("?randomx=1&xrandom=2");
  });

  it("withoutListParams は shown と random の両方を除く", () => {
    expect(withoutListParams("?random=1&locale=ja&shown=20")).toBe("?locale=ja");
    expect(withoutListParams("?shown=20&random=3")).toBe("");
    expect(withoutListParams(LEGACY_SEARCH)).toBe(LEGACY_SEARCH);
  });

  it("withShown は random を残す（次の10件で種が残る）", () => {
    expect(withShown("?locale=ja&random=777", 20)).toBe("?locale=ja&random=777&shown=20");
  });
});

describe("izakayasHref の種（F13。FR-005、R-04）", () => {
  it("種を渡すと random を locale の前に付け、shown は付けない", () => {
    expect(izakayasHref({ name: "", tagIds: [] }, "ja", 777)).toBe("/izakayas?random=777&locale=ja");
    expect(izakayasHref({ name: "a", tagIds: [2] }, "en", 5)).toBe(
      "/izakayas?q%5Bname_cont%5D=a&q%5Btags_id_all%5D%5B%5D=2&random=5&locale=en",
    );
  });

  it("種を渡さなければ今までどおり付けない", () => {
    expect(izakayasHref({ name: "", tagIds: [] }, "ja")).toBe("/izakayas?locale=ja");
  });
});

describe("searchToWriteSeed（F13。動き出した後に URL へ書き込む種。R-03）", () => {
  it("URL に種が無い・形に合わない・違うときは、種を書き込んだクエリ", () => {
    expect(searchToWriteSeed("?locale=ja", 777)).toBe("?locale=ja&random=777");
    expect(searchToWriteSeed("", 777)).toBe("?random=777");
    expect(searchToWriteSeed("?random=abc&shown=20", 777)).toBe("?shown=20&random=777");
  });

  it("URL の種が loader の種と同じなら null（移らない）", () => {
    expect(searchToWriteSeed("?locale=ja&random=777", 777)).toBeNull();
    expect(searchToWriteSeed("?random=1&random=777", 777)).toBeNull();
  });
});
