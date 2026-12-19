// 手元用の編集のページ（scripts/migrate/sheet-editor.html）のテスト。値はすべて合成のもの。
// ページの id="sheet-core" の script（読み書きと確かめだけの関数）を取り出して node:vm で動かし、
// 道具（scripts/migrate/lib）と同じ形で読み書きし、同じものを止めることを確かめる。
// ページがネットにつながらないこと（CSP と、外の URL が無いこと）も確かめる。

import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

import { toCsv } from "../lib/csv.ts";
import { validatePlacesTable, validateTagsFile } from "../lib/import-validate.ts";
import { PLACES_COLUMNS } from "../lib/places-sheet.ts";
import { formatPlacesTable, parsePlacesTable, parseTagsFile, type PlacesTable } from "../lib/places-table.ts";

const HTML_PATH = new URL("../sheet-editor.html", import.meta.url);
const html = readFileSync(HTML_PATH, "utf8");

type Row = { id: number; cells: string[]; orig: string[] | null; added: boolean };
type Table = { kind: "places" | "tags"; header: string[]; rows: Row[]; hadBom: boolean; initialTagNames: string[] };
type Problem = { line: number; rowId: number | null; reason: string };
type Result = { errors: Problem[]; warnings: Problem[] };
type Core = {
  loadTable(bytes: Uint8Array, kind: "places" | "tags"): Table;
  newTagsTable(): Table;
  serialize(table: Table): string;
  encode(table: Table): Uint8Array;
  getCell(table: Table, row: Row, name: string): string;
  setCell(table: Table, row: Row, name: string, value: string): void;
  addRow(table: Table): Row;
  deleteRow(table: Table, row: Row): void;
  rowChanged(row: Row): boolean;
  knownTagNames(places: Table | null, tags: Table | null): string[];
  validatePlaces(table: Table, opts?: { knownTags: string[] | null }): Result;
  validateTags(table: Table, opts?: { shopTagNames: string[] | null }): Result;
};

function loadCore(): Core {
  const m = /<script id="sheet-core">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error("sheet-core の script が無い");
  const context = vm.createContext({ TextDecoder, TextEncoder });
  vm.runInContext(m[1]!, context, { filename: "sheet-editor.html#sheet-core" });
  return (context as { SheetCore: Core }).SheetCore;
}

const core = loadCore();
const utf8 = (text: string) => new TextEncoder().encode(text);
/** vm の中の配列・オブジェクトを、この realm の値にする（toEqual で比べるため） */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function placesRow(line: number, cells: Partial<Record<string, string>>): PlacesTable["rows"][number] {
  const base = Object.fromEntries(PLACES_COLUMNS.map((c) => [c, ""]));
  return { line, cells: { ...base, ...(cells as Record<string, string>) } };
}

/** 道具の書き出し（formatPlacesTable）で作った、合成の店の確認のテーブル */
function toolWrittenPlaces(): string {
  const table: PlacesTable = {
    header: [...PLACES_COLUMNS, "メモ"],
    rows: [
      placesRow(2, { 番号: "1", 店名: "架空酒場 いろは", 照合: "確定", place_id: "synthetic-place-0001", 旧の店のリンク: "https://maps.google.com/?cid=1001", タグ: "立ち飲み、串カツ", 紹介文: "合成の紹介文。\n2行目, \"引用\"" }),
      placesRow(3, {
        番号: "2",
        店名: "架空酒場 にほへ",
        照合: "要確認: 一致が複数",
        候補1: "synthetic-place-0002",
        候補2: "synthetic-place-0003",
        候補1のリンク: "https://www.google.com/maps/search/?api=1&query=x&query_place_id=synthetic-place-0002",
        非表示: "1",
        タグ: "なし",
        紹介文: "  前後に空白  ",
        メモ: "1.23457E+19",
      }),
      placesRow(4, { 番号: "3", 店名: "架空酒場 とちり", 照合: "要確認: 候補なし", 紹介文: "なし", タグ: "安い" }),
      placesRow(5, { 店名: "架空酒場 新店", place_id: "synthetic-place-0100", 紹介文: "改行\r\nCRLF", タグ: "立ち飲み" }),
    ],
  };
  return formatPlacesTable(table);
}

function toolWrittenTags(): string {
  return toCsv(
    [
      ["名前", "メモ"],
      ["ハイボール", "合成のメモ, カンマ入り"],
      ["深夜営業", ""],
      [" 前後に空白 ", "\"引用\""],
    ],
    { bom: true },
  );
}

describe("読み書き（道具と同じバイト列）", () => {
  it("道具が書いた店の確認のテーブルを読んで、直さずに書くと、同じバイト列になる", () => {
    const text = toolWrittenPlaces();
    const bytes = utf8(text);
    const table = core.loadTable(bytes, "places");
    expect(core.serialize(table)).toBe(text);
    expect(Buffer.from(core.encode(table)).equals(Buffer.from(bytes))).toBe(true);
    expect(text.startsWith("\ufeff")).toBe(true);
  });

  it("tags.csv（BOM・CRLF・引用符・メモの列）も同じバイト列になる", () => {
    const text = toolWrittenTags();
    const table = core.loadTable(utf8(text), "tags");
    expect(Buffer.from(core.encode(table)).equals(Buffer.from(utf8(text)))).toBe(true);
  });

  it("BOM の無い LF のファイルは、道具と同じ形（BOM・CRLF）で書く", () => {
    const table = core.loadTable(utf8("名前\nハイボール\n"), "tags");
    expect(core.serialize(table)).toBe("\ufeff名前\r\nハイボール\r\n");
  });

  it("直した欄だけが変わり、道具がそのまま読める（知らない列・ほかの欄はそのまま）", () => {
    const table = core.loadTable(utf8(toolWrittenPlaces()), "places");
    const [first, second, , fourth] = table.rows;
    core.setCell(table, first!, "タグ", "串カツ、ハイボール");
    core.setCell(table, second!, "非表示", "");
    core.setCell(table, fourth!, "紹介文", "書き直した, 紹介文");
    const added = core.addRow(table);
    core.setCell(table, added, "店名", "架空酒場 足した店");
    core.setCell(table, added, "店のリンク", "https://maps.app.goo.gl/synthetic");
    expect(core.rowChanged(first!)).toBe(true);
    expect(core.rowChanged(table.rows[2]!)).toBe(false);

    const back = parsePlacesTable(core.encode(table));
    expect(back.header).toEqual([...PLACES_COLUMNS, "メモ"]);
    expect(back.rows.map((r) => r.cells["タグ"])).toEqual(["串カツ、ハイボール", "なし", "安い", "立ち飲み", ""]);
    expect(back.rows[1]!.cells["メモ"]).toBe("1.23457E+19");
    expect(back.rows[1]!.cells["非表示"]).toBe("");
    expect(back.rows[3]!.cells["紹介文"]).toBe("書き直した, 紹介文");
    expect(back.rows[4]!.cells["店名"]).toBe("架空酒場 足した店");
  });

  it("旧番号の行は消さない。新しい店の行は消せる", () => {
    const table = core.loadTable(utf8(toolWrittenPlaces()), "places");
    expect(() => core.deleteRow(table, table.rows[0]!)).toThrow(/消さない/);
    core.deleteRow(table, table.rows[3]!);
    expect(table.rows).toHaveLength(3);
  });

  it("UTF-8 でないファイル・見出しの合わないファイルは開かない", () => {
    expect(() => core.loadTable(new Uint8Array([0x94, 0xd4, 0x8d, 0x86]), "places")).toThrow(/UTF-8/);
    expect(() => core.loadTable(utf8("id,name,email\n1,a,b\n"), "places")).toThrow(/店の確認のテーブルではない/);
    expect(() => core.loadTable(utf8("id,name\n1,a\n"), "tags")).toThrow(/名前/);
    expect(() => core.loadTable(utf8(toolWrittenPlaces()), "tags")).toThrow();
    expect(() => core.loadTable(utf8('名前\n"閉じない\n'), "tags")).toThrow(/引用符/);
  });
});

/** 見出しが PLACES_COLUMNS の合成のテーブル（道具の書き出し） */
function placesFile(rows: Partial<Record<string, string>>[]): string {
  return formatPlacesTable({ header: [...PLACES_COLUMNS], rows: rows.map((r, i) => placesRow(i + 2, r)) });
}

function placesResult(rows: Partial<Record<string, string>>[], knownTags: string[] | null = null): { lines: string[]; warnings: string[] } {
  const r = core.validatePlaces(core.loadTable(utf8(placesFile(rows)), "places"), { knownTags });
  return { lines: plain(r.errors).map((p) => `${p.line}: ${p.reason}`), warnings: plain(r.warnings).map((p) => `${p.line}: ${p.reason}`) };
}

function toolRejects(rows: Partial<Record<string, string>>[]): boolean {
  return !validatePlacesTable(parsePlacesTable(utf8(placesFile(rows))), null).ok;
}

describe("店の確認のテーブルの確かめ（道具が止めるもの）", () => {
  const ok = { 番号: "1", place_id: "synthetic-place-0001" };

  it("問題の無いテーブルは通る（道具も通す）", () => {
    const rows = [ok, { 番号: "2", タグ: "なし", 紹介文: "なし" }, { 店名: "架空酒場 新店", place_id: "synthetic-place-0100", タグ: "安い" }];
    expect(placesResult(rows).lines).toEqual([]);
    expect(toolRejects(rows)).toBe(false);
  });

  const cases: [string, Partial<Record<string, string>>[], RegExp][] = [
    ["タグの欄で「なし」と名前を混ぜている", [ok, { 番号: "2", タグ: "なし、串カツ" }], /^3: タグの欄で「なし」と名前を混ぜている/],
    ["タグの欄が区切りだけ", [ok, { 番号: "2", タグ: "、 、" }], /^3: タグの欄に名前が無い/],
    ["タグが Excel のエラーの値", [ok, { 番号: "2", タグ: "#NAME?" }], /^3: タグが Excel のエラーの値/],
    ["紹介文が Excel のエラーの値", [ok, { 番号: "2", 紹介文: "#VALUE!" }], /^3: 紹介文が Excel のエラーの値/],
    ["新しい店の紹介文が Excel のエラーの値", [ok, { 店名: "架空酒場 新店", place_id: "synthetic-place-0100", 紹介文: "#N/A" }], /^3: 紹介文が Excel のエラーの値/],
    ["紹介文に NUL", [ok, { 番号: "2", 紹介文: "合成\u0000" }], /^3: 紹介文に使えない文字がある/],
    ["非表示が 1 でも空でもない", [ok, { 番号: "2", 非表示: "0" }], /^3: 非表示は 1 か空/],
    ["番号の形", [ok, { 番号: "二" }], /^3: 番号の形が違う/],
    ["番号の重複", [ok, { 番号: "1" }], /^3: 番号の重複（2 行目と同じ）/],
    ["place_id の形", [ok, { 番号: "2", place_id: "合成 の ID" }], /^3: place_id の形が違う/],
    ["place_id の重複", [ok, { 番号: "2", place_id: "synthetic-place-0001" }], /^3: place_id の重複（2 行目と同じ）/],
    ["新しい店の店名が無い", [ok, { place_id: "synthetic-place-0100" }], /^3: 新しい店の店名が無い/],
    ["新しい店の place_id が「なし」", [ok, { 店名: "架空酒場 新店", place_id: "なし" }], /^3: 新しい店の place_id に「なし」は書けない/],
  ];
  for (const [name, rows, expected] of cases) {
    it(`${name}は止める（道具も止める）`, () => {
      expect(placesResult(rows).lines.some((l) => expected.test(l))).toBe(true);
      expect(toolRejects(rows)).toBe(true);
    });
  }

  it("新しい店のタグの「なし」は止める（取り込みでは知らないタグの名前で止まる）", () => {
    expect(placesResult([ok, { 店名: "架空酒場 新店", place_id: "synthetic-place-0100", タグ: "なし" }]).lines).toEqual([
      "3: 新しい店のタグに「なし」は書けない（全部外すなら空）",
    ]);
  });

  it("見出しの無い列に値がある・欄が見出しより多い行は止める", () => {
    const bad = core.loadTable(utf8("\ufeff番号,店名,place_id,非表示,紹介文,タグ,\r\n1,,,,,,メモ\r\n2,,,,,,,,あまり\r\n"), "places");
    const lines = plain(core.validatePlaces(bad).errors).map((p) => `${p.line}: ${p.reason}`);
    expect(lines.some((l) => /^1: 7 列目: 見出しの無い列に値がある/.test(l))).toBe(true);
    expect(lines).toContain("3: 欄の数が見出しより多い");
  });

  it("知らないタグ・place_id の無い新しい店・新しい店の紹介文の「なし」・式に見える文は注意（保存は止めない）", () => {
    const r = placesResult(
      [
        { 番号: "1", place_id: "synthetic-place-0001", タグ: "串カツ" },
        { 番号: "2", タグ: "串カツ、合成の新タグ", 紹介文: "=1+1" },
        { 店名: "架空酒場 新店", 店のリンク: "https://maps.app.goo.gl/synthetic", 紹介文: "なし" },
      ],
      ["串カツ"],
    );
    expect(r.lines).toEqual([]);
    expect(r.warnings.some((w) => /^3: 知らないタグ「合成の新タグ」/.test(w))).toBe(true);
    expect(r.warnings.some((w) => /^3: 紹介文かタグが = \+ - @ で始まっている/.test(w))).toBe(true);
    expect(r.warnings.some((w) => /^4: 新しい店の place_id が空/.test(w))).toBe(true);
    expect(r.warnings.some((w) => /^4: 新しい店の紹介文の「なし」/.test(w))).toBe(true);
  });

  it("知っているタグは、読んだときの表のタグと tags.csv の名前", () => {
    const places = core.loadTable(utf8(placesFile([{ 番号: "1", タグ: "串カツ、立ち飲み" }, { 番号: "2", タグ: "なし" }])), "places");
    const tags = core.loadTable(utf8(toolWrittenTags()), "tags");
    expect(plain(core.knownTagNames(places, tags))).toEqual(["串カツ", "立ち飲み", "ハイボール", "深夜営業", "前後に空白"]);
    // 後から欄に書いた名前は、知っているタグにならない（注意が出る）
    core.setCell(places, places.rows[1]!, "タグ", "合成の新タグ");
    expect(plain(core.knownTagNames(places, null))).toEqual(["串カツ", "立ち飲み"]);
  });
});

describe("tags.csv の確かめ（道具が止めるもの）", () => {
  function tagsErrors(names: string[], shopTagNames: string[] | null = null): string[] {
    const table = core.loadTable(utf8(toCsv([["名前", "メモ"], ...names.map((n) => [n, ""])], { bom: true })), "tags");
    return plain(core.validateTags(table, { shopTagNames }).errors).map((p) => `${p.line}: ${p.reason}`);
  }
  function toolRejectsTags(names: string[]): boolean {
    try {
      const rows = parseTagsFile(utf8(toCsv([["名前", "メモ"], ...names.map((n) => [n, ""])], { bom: true })));
      return !validateTagsFile(rows, null).ok;
    } catch {
      return true;
    }
  }

  it("決まりに合う名前は通る（道具も通す）", () => {
    const names = ["ハイボール", "深夜営業", "ＡＢＣ酒"];
    expect(tagsErrors(names)).toEqual([]);
    expect(toolRejectsTags(names)).toBe(false);
  });

  const cases: [string, string, RegExp][] = [
    ["「、」", "串、カツ", /名前に「、」がある/],
    ["半角の「､」（NFKC）", "串､カツ", /名前に「、」がある/],
    ["「・」", "串・カツ", /名前に「・」がある/],
    ["半角の「･」（NFKC）", "串･カツ", /名前に「・」がある/],
    ["「|」", "串|カツ", /名前に「\|」がある/],
    ["全角の「｜」（NFKC）", "串｜カツ", /名前に「\|」がある/],
    ["制御文字", "串\tカツ", /制御文字/],
    ["「なし」", "なし", /「なし」/],
    ["21 文字", "あ".repeat(21), /長すぎる（20 文字まで）/],
  ];
  for (const [name, value, expected] of cases) {
    it(`${name}を含む名前は止める（道具も止める）`, () => {
      const errors = tagsErrors(["ハイボール", value]);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatch(/^3: /);
      expect(errors[0]).toMatch(expected);
      expect(toolRejectsTags(["ハイボール", value])).toBe(true);
    });
  }

  it("20 文字（書記素）までは通る", () => {
    expect(tagsErrors(["あ".repeat(20), "👨‍👩‍👧".repeat(20)])).toEqual([]);
  });

  it("同じ名前と、表記だけ違う名前（全角と半角・大文字と小文字・空白）は止める", () => {
    expect(tagsErrors(["Bar 酒場", "ｂａｒ酒場"])).toEqual(["3: 同じ名前が2つある（2 行目と同じ）"]);
    expect(toolRejectsTags(["Bar 酒場", "ｂａｒ酒場"])).toBe(true);
  });

  it("名前が空でメモだけある行は止め、全部空の行は読み飛ばす", () => {
    const table = core.loadTable(utf8("\ufeff名前,メモ\r\n,メモだけ\r\n,\r\nハイボール,\r\n"), "tags");
    expect(plain(core.validateTags(table).errors).map((p) => `${p.line}: ${p.reason}`)).toEqual(["2: 名前が空"]);
  });

  it("店のテーブルのタグと表記だけ違う名前は止める（同じ名前は注意だけ）", () => {
    expect(tagsErrors(["ﾊｲﾎﾞｰﾙ", "串カツ"], ["ハイボール", "串カツ"])).toEqual([
      "2: 店のテーブルのタグ「ハイボール」と表記だけ違う（同じタグなら表記を合わせる）",
    ]);
  });

  it("新しく作った tags.csv は、見出しの「名前」だけの形で書く", () => {
    const table = core.newTagsTable();
    const row = core.addRow(table);
    core.setCell(table, row, "名前", "ハイボール");
    expect(core.serialize(table)).toBe("\ufeff名前\r\nハイボール\r\n");
    expect(parseTagsFile(core.encode(table))).toEqual([{ line: 2, name: "ハイボール" }]);
  });
});

describe("ネットにつながらないこと", () => {
  it("厳しい Content-Security-Policy がある", () => {
    const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html);
    expect(m).not.toBeNull();
    const policy = m![1]!;
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("script-src 'unsafe-inline'");
    expect(policy).toContain("style-src 'unsafe-inline'");
    expect(policy).not.toMatch(/connect-src|https?:|\*/);
  });

  it("外の URL・外の部品・問い合わせが無い", () => {
    expect(html).not.toMatch(/https?:\/\//i);
    expect(html).not.toMatch(/<script[^>]+src=|<link\b|@import|<iframe|<img\b|<object\b|<embed\b/i);
    expect(html).not.toMatch(/[:\s]url\(/); // CSS の url()（JS の new URL(…) は別）
    expect(html).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\(/);
  });

  it("script は読み書きと画面の2つだけ", () => {
    expect([...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0])).toEqual(['<script id="sheet-core">', '<script id="sheet-ui">']);
  });
});
