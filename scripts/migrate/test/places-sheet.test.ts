// 店の確認のテーブルの取り込みに渡す形（scripts/migrate/lib/places-sheet.ts）のテスト（specs/012-place-sheet-tags の
// research.md R-02・R-11、data-model.md の 2）。値はすべて合成のもの。

import { describe, expect, it } from "vitest";

import { normalizeDescription, sheetCounts, type PlacesSheet } from "../lib/places-sheet.ts";

describe("紹介文のそろえ方（normalizeDescription。research.md R-02）", () => {
  it("CRLF と CR を LF にする", () => {
    expect(normalizeDescription("1行目\r\n2行目\r3行目\n4行目")).toBe("1行目\n2行目\n3行目\n4行目");
  });

  it("前後の半角の空白・タブ・改行・全角の空白（U+3000）だけを除く。中の空白は残す", () => {
    expect(normalizeDescription(" \t\r\n\u3000合成の 紹介文\u3000です。\u3000\n\t ")).toBe("合成の 紹介文\u3000です。");
  });

  it("NBSP などのほかの空白は除かない（SQL の側と同じ5つの文字だけ）", () => {
    expect(normalizeDescription("\u00a0合成の紹介文\u00a0")).toBe("\u00a0合成の紹介文\u00a0");
    expect(normalizeDescription("\u2003合成の紹介文\f")).toBe("\u2003合成の紹介文\f");
  });

  it("空白と改行だけなら空になる（呼び手は空を NULL と同じに扱う）", () => {
    expect(normalizeDescription("")).toBe("");
    expect(normalizeDescription(" \r\n\u3000\t")).toBe("");
  });
});

describe("画面に出す件数（sheetCounts。research.md R-11）", () => {
  const base: PlacesSheet["shops"] = [
    { id: 1, line: 2, decided: true, placeId: "synthetic-place-0001", hidden: false },
    { id: 2, line: 3, decided: true, placeId: null, hidden: false },
  ];

  it("旧番号の行のタグと紹介文が全部「変えない」なら、F12 の前と同じ文", () => {
    expect(sheetCounts({ shops: base, newShops: [] })).toBe("place_id 1・なし 1・未定 0・非表示 0・新しい店 0");
    expect(
      sheetCounts({ shops: base.map((s) => ({ ...s, tags: { kind: "keep" }, description: { kind: "keep" } })), newShops: [], tagsToAdd: [] }),
    ).toBe("place_id 1・なし 1・未定 0・非表示 0・新しい店 0");
  });

  it("旧番号のタグ（うち「なし」）と紹介文（うち「なし」）の数を足し、値は出さない", () => {
    const sheet: PlacesSheet = {
      shops: [
        { ...base[0]!, tags: { kind: "set", names: ["合成タグA", "合成タグB"] }, description: { kind: "set", value: "合成の紹介文" } },
        { ...base[1]!, tags: { kind: "set", names: [] }, description: { kind: "set", value: null } },
        { id: 4, line: 4, decided: false, placeId: null, hidden: false, tags: { kind: "set", names: ["合成タグA"] } },
      ],
      newShops: [],
      tagsToAdd: [{ line: 2, name: "合成タグB" }],
    };
    const text = sheetCounts(sheet);
    expect(text).toBe("place_id 1・なし 1・未定 1・非表示 0・新しい店 0・旧番号のタグ 3（なし 1）・旧番号の紹介文 2（なし 1）");
    for (const v of ["合成タグ", "合成の紹介文", "synthetic-place"]) expect(text).not.toContain(v);
  });

  it("タグだけ・紹介文だけを書いたときは、書いたほうだけを足す", () => {
    expect(sheetCounts({ shops: [{ ...base[0]!, description: { kind: "set", value: "合成の紹介文" } }], newShops: [] })).toBe(
      "place_id 1・なし 0・未定 0・非表示 0・新しい店 0・旧番号の紹介文 1（なし 0）",
    );
    expect(sheetCounts({ shops: [{ ...base[0]!, tags: { kind: "set", names: [] } }], newShops: [] })).toBe(
      "place_id 1・なし 0・未定 0・非表示 0・新しい店 0・旧番号のタグ 1（なし 1）",
    );
  });
});
