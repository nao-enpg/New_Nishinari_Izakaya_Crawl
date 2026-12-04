import { describe, expect, it } from "vitest";

import { csvToRecords, parseCsv, toCsv } from "../lib/csv.ts";
import { extractCid, isShortLink } from "../lib/google-maps-url.ts";
import { normalizeName } from "../lib/names.ts";

describe("parseCsv", () => {
  it("引用符の中のカンマ・改行・引用符を読む", () => {
    const text = 'a,b,c\r\n"x,1","line1\nline2","say ""hi"""\r\n';
    expect(parseCsv(text)).toEqual([
      ["a", "b", "c"],
      ["x,1", "line1\nline2", 'say "hi"'],
    ]);
  });

  it("BOM を除き、LF だけの改行と最後の改行なしにも対応する", () => {
    expect(parseCsv("﻿a,b\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("空の行は空のセル1つの行になる", () => {
    expect(parseCsv("a\n\nb\n")).toEqual([["a"], [""], ["b"]]);
  });

  it("引用符が閉じていなければ失敗する", () => {
    expect(() => parseCsv('a,"b\n')).toThrow("引用符が閉じていません");
  });
});

describe("toCsv", () => {
  it("必要なセルだけを引用符で囲み、読み直すと元に戻る", () => {
    const rows = [
      ["id", "name", "memo"],
      [1, " 前後に空白 ", 'カンマ,と"引用符"と\n改行'],
      [2, null, undefined],
    ];
    const text = toCsv(rows);
    expect(text).toBe('id,name,memo\r\n1," 前後に空白 ","カンマ,と""引用符""と\n改行"\r\n2,,\r\n');
    expect(parseCsv(text)).toEqual([
      ["id", "name", "memo"],
      ["1", " 前後に空白 ", 'カンマ,と"引用符"と\n改行'],
      ["2", "", ""],
    ]);
  });

  it("bom を付けられる", () => {
    expect(toCsv([["a"]], { bom: true })).toBe("﻿a\r\n");
  });
});

describe("csvToRecords", () => {
  it("見出しをキーにする", () => {
    expect(csvToRecords("id,name\n1,a\n2,b\n")).toEqual([
      { id: "1", name: "a" },
      { id: "2", name: "b" },
    ]);
  });

  it("列の数が見出しと違えば失敗する", () => {
    expect(() => csvToRecords("id,name\n1\n")).toThrow("列の数");
  });
});

describe("extractCid", () => {
  it("cid= の形", () => {
    expect(extractCid("https://www.google.com/maps?cid=1234567890")).toBe("1234567890");
    expect(extractCid("https://maps.google.com/?q=x&ludocid=0042")).toBe("42");
  });

  it("フィーチャー ID の形（後ろの 16 進が CID）", () => {
    const url = "https://www.google.com/maps/place/B/data=!4m2!3m1!1s0x6000e0b2:0x1234abcd";
    expect(extractCid(url)).toBe(String(0x1234abcd));
  });

  it("64 ビットいっぱいの CID も正確に変換する", () => {
    const url = "https://www.google.com/maps/place/x/data=!4m2!3m1!1s0x6000e7a1b2c3d4e5:0xffffffffffffffff";
    expect(extractCid(url)).toBe("18446744073709551615");
  });

  it("URL エンコードされた : にも対応する", () => {
    expect(extractCid("https://www.google.com/maps/place/x/data=!1s0x1%3A0x10")).toBe("16");
  });

  it("CID の無い URL と短縮 URL は null", () => {
    expect(extractCid("https://www.google.com/maps/search/34.65,135.50")).toBeNull();
    expect(extractCid("https://maps.app.goo.gl/abc")).toBeNull();
    expect(isShortLink("https://maps.app.goo.gl/abc")).toBe(true);
    expect(isShortLink("https://www.google.com/maps?cid=1")).toBe(false);
  });
});

describe("normalizeName", () => {
  it("全角英数・半角カナ・大文字小文字・空白の違いを無視する", () => {
    expect(normalizeName("大衆酒場 Ａ")).toBe(normalizeName("大衆酒場a"));
    expect(normalizeName("ﾎﾙﾓﾝ　まるよし")).toBe(normalizeName("ホルモンまるよし"));
    expect(normalizeName(" 立ち飲み B ")).toBe("立ち飲みb");
  });
});
