// 店の確認のテーブルの読み書き（scripts/migrate/lib/places-table.ts）のテスト（specs/002-data-migration の
// contracts/izakaya-places-table.md の「テーブルの形」と「テスト」、research.md R-13）。値はすべて合成のもの。
// タグを足すファイル（.migration/tags.csv）の読みも確かめる（specs/012-place-sheet-tags の research.md R-09、data-model.md の 1.2）。

import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { PLACES_COLUMNS } from "../lib/places-sheet.ts";
import {
  PlacesTableError,
  checkPlacesTableWritable,
  emptyPlacesTable,
  formatPlacesTable,
  parseCsvTable,
  parsePlacesTable,
  parseTagsFile,
  readPlacesTable,
  readTagsFile,
  writePlacesTable,
  type FileOps,
  type PlacesTable,
} from "../lib/places-table.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);

function row(line: number, cells: Record<string, string>): PlacesTable["rows"][number] {
  return { line, cells: Object.fromEntries(PLACES_COLUMNS.map((c) => [c, cells[c] ?? ""])) };
}

function sampleTable(): PlacesTable {
  return {
    header: [...PLACES_COLUMNS],
    rows: [
      row(2, { 番号: "1", 店名: "架空酒場 いろは", 照合: "確定", place_id: "synthetic-place-0001", 旧の店のリンク: "https://maps.google.com/?cid=123" }),
      row(3, { 番号: "2", 店名: "架空酒場 にほへ", 照合: "要確認: 候補なし", 非表示: "1" }),
      row(4, { 店名: "架空酒場 新店", place_id: "synthetic-place-0100", 紹介文: "1行目\n2行目, \"引用\"", タグ: "立ち飲み、安い" }),
    ],
  };
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "places-table-test-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("書き出しの形", () => {
  it("BOM 付きの UTF-8、改行は CRLF、1行目は見出し（新しく作るときは決まった順）", () => {
    const text = formatPlacesTable(sampleTable());
    expect(text.startsWith("﻿")).toBe(true);
    expect(text.endsWith("\r\n")).toBe(true);
    // 引用符の中の改行（紹介文）を除けば、行の区切りはすべて CRLF
    const outsideQuotes = text.replace(/"[^"]*(?:""[^"]*)*"/g, "");
    expect(outsideQuotes).toContain("\r\n");
    expect(/(?<!\r)\n/.test(outsideQuotes)).toBe(false);
    expect(text.slice(1).split("\r\n")[0]).toBe(PLACES_COLUMNS.join(","));
    expect(emptyPlacesTable()).toEqual({ header: [...PLACES_COLUMNS], rows: [] });
  });

  it("書き出したものを読むと、同じ中身に戻る（カンマ・引用符・改行を含む欄も）", () => {
    const table = sampleTable();
    expect(parsePlacesTable(utf8(formatPlacesTable(table)))).toEqual(table);
  });
});

describe("読み方", () => {
  it("列の順が変わっても名前で読む。知らない列（Nao のメモ）も残し、書き出しでも同じ位置に置く。無い列は後ろに足す", () => {
    const text = "﻿メモ,place_id,番号,店名,非表示\r\nあとで行く,synthetic-place-0001,1,架空酒場 いろは,\r\n";
    const table = parsePlacesTable(utf8(text));
    expect(table.header).toEqual(["メモ", "place_id", "番号", "店名", "非表示"]);
    expect(table.rows).toEqual([
      { line: 2, cells: { メモ: "あとで行く", place_id: "synthetic-place-0001", 番号: "1", 店名: "架空酒場 いろは", 非表示: "" } },
    ]);
    const header = formatPlacesTable(table).slice(1).split("\r\n")[0]!.split(",");
    expect(header.slice(0, 5)).toEqual(["メモ", "place_id", "番号", "店名", "非表示"]);
    expect(new Set(header)).toEqual(new Set(["メモ", ...PLACES_COLUMNS]));
    // Nao の書いたところ（メモ）が残る
    expect(parsePlacesTable(utf8(formatPlacesTable(table))).rows[0]!.cells["メモ"]).toBe("あとで行く");
  });

  it("BOM が無くても、改行が LF でも読める", () => {
    const table = parsePlacesTable(utf8("番号,place_id\n1,なし\n"));
    expect(table.rows).toEqual([{ line: 2, cells: { 番号: "1", place_id: "なし" } }]);
  });

  it("空の行は読み飛ばす。行の番号は Excel の行の番号のまま。欄の足りない行は空で補う", () => {
    const table = parsePlacesTable(utf8("番号,店名,place_id\r\n1,架空酒場 いろは,\r\n,,\r\n\r\n2\r\n"));
    expect(table.rows).toEqual([
      { line: 2, cells: { 番号: "1", 店名: "架空酒場 いろは", place_id: "" } },
      { line: 5, cells: { 番号: "2", 店名: "", place_id: "" } },
    ]);
  });

  it("Excel が崩した数字の欄（1.23457E+19 など）があっても止まらず、値はそのまま残す（道具も取り込みも読まない）", () => {
    const table = parsePlacesTable(utf8("番号,CID,place_id\r\n1,1.23457E+19,\r\n"));
    expect(table.rows[0]!.cells).toEqual({ 番号: "1", CID: "1.23457E+19", place_id: "" });
  });

  it("UTF-8 でなければ止まり、「CSV UTF-8 で保存し直す」と出す（Shift_JIS で保存したとき）", () => {
    // 「番号」の Shift_JIS
    const sjis = new Uint8Array([0x94, 0xd4, 0x8d, 0x86, 0x0d, 0x0a, 0x31, 0x0d, 0x0a]);
    const error = (() => {
      try {
        parsePlacesTable(sjis);
      } catch (e) {
        return e;
      }
      return undefined;
    })();
    expect(error).toBeInstanceOf(PlacesTableError);
    expect((error as PlacesTableError).kind).toBe("not_utf8");
    expect((error as PlacesTableError).message).toContain("CSV UTF-8 で保存し直す");
  });

  it.each([
    ["見出しに同じ名前の列が2つある", "番号,番号\r\n1,2\r\n"],
    ["見出しの無い列に値がある", "番号,\r\n1,x\r\n"],
    ["欄の数が見出しより多い", "番号,place_id\r\n1,,x\r\n"],
    ["引用符が閉じていない", '番号,店名\r\n1,"架空\r\n'],
    ["見出しが無い", ""],
  ])("形が崩れていれば止まる（%s）。値はメッセージに出さない", (_label, text) => {
    expect(() => parsePlacesTable(utf8(text))).toThrow(PlacesTableError);
    try {
      parsePlacesTable(utf8(text));
    } catch (e) {
      expect((e as PlacesTableError).kind).toBe("broken");
      expect((e as Error).message).not.toContain("架空");
    }
  });

  it("見出しの無い空の列（Excel が足すことがある）は読み飛ばす", () => {
    const table = parsePlacesTable(utf8("番号,,place_id\r\n1,,なし\r\n"));
    expect(table.header).toEqual(["番号", "place_id"]);
    expect(table.rows[0]!.cells).toEqual({ 番号: "1", place_id: "なし" });
  });

  it("ファイルが無ければ null", () => {
    expect(readPlacesTable(join(dir, "izakaya-places.csv"))).toBeNull();
  });
});

describe("書き込み", () => {
  it("前のファイルを .bak に残してから書く。前のファイルが無ければ .bak は作らない", () => {
    const path = join(dir, "izakaya-places.csv");
    writePlacesTable(path, sampleTable());
    expect(existsSync(`${path}.bak`)).toBe(false);
    const first = readFileSync(path);

    const next = sampleTable();
    next.rows[1]!.cells["非表示"] = "";
    writePlacesTable(path, next);
    expect(readFileSync(`${path}.bak`)).toEqual(first);
    expect(readPlacesTable(path)).toEqual(next);
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  const busy = (code: string) => {
    const error = new Error(`${code}: resource busy or locked`) as NodeJS.ErrnoException;
    error.code = code;
    return error;
  };

  it.each(["EBUSY", "EPERM", "EACCES"])(
    "Excel で開いたまま（%s で書けない）なら、テーブルも .bak も変えずに「閉じてください」と出して止まる",
    (code) => {
      const path = join(dir, "izakaya-places.csv");
      writeFileSync(path, "前のテーブル");
      writeFileSync(`${path}.bak`, "前の .bak");
      const ops: FileOps = {
        checkWritable: (p) => {
          if (p === path) throw busy(code);
        },
      };
      for (const action of [() => checkPlacesTableWritable(path, ops), () => writePlacesTable(path, sampleTable(), ops)]) {
        try {
          action();
          expect.unreachable();
        } catch (e) {
          expect(e).toBeInstanceOf(PlacesTableError);
          expect((e as PlacesTableError).kind).toBe("locked");
          expect((e as Error).message).toBe("Excel でテーブルを閉じてから、もう一度動かしてください");
        }
      }
      expect(readFileSync(path, "utf8")).toBe("前のテーブル");
      expect(readFileSync(`${path}.bak`, "utf8")).toBe("前の .bak");
    },
  );

  it(".bak が開いたままでも、何も変えずに止まる", () => {
    const path = join(dir, "izakaya-places.csv");
    writeFileSync(path, "前のテーブル");
    writeFileSync(`${path}.bak`, "前の .bak");
    const ops: FileOps = {
      checkWritable: (p) => {
        if (p === `${path}.bak`) throw busy("EBUSY");
      },
    };
    expect(() => writePlacesTable(path, sampleTable(), ops)).toThrow("Excel でテーブルを閉じてから、もう一度動かしてください");
    expect(readFileSync(path, "utf8")).toBe("前のテーブル");
    expect(readFileSync(`${path}.bak`, "utf8")).toBe("前の .bak");
  });
});

describe("タグを足すファイル（.migration/tags.csv。F12 の research.md R-09）", () => {
  const brokenMessage = (text: string | Uint8Array) => {
    try {
      parseTagsFile(typeof text === "string" ? utf8(text) : text);
    } catch (e) {
      expect(e).toBeInstanceOf(PlacesTableError);
      return { kind: (e as PlacesTableError).kind, message: (e as Error).message };
    }
    return undefined;
  };

  it("BOM 付き・CRLF で読み、名前の列だけを返す（メモの列は読まない）。行の番号は Excel の行の番号", () => {
    const rows = parseTagsFile(utf8("\uFEFFメモ,名前\r\nあとで決める,合成タグA\r\n,合成タグB\r\n"));
    expect(rows).toEqual([
      { line: 2, name: "合成タグA" },
      { line: 3, name: "合成タグB" },
    ]);
  });

  it("すべての欄が空の行（Excel が最後に残す ,, の行など）は読み飛ばす", () => {
    expect(parseTagsFile(utf8("名前,メモ\r\n合成タグA,\r\n,\r\n\r\n合成タグB,\r\n"))).toEqual([
      { line: 2, name: "合成タグA" },
      { line: 5, name: "合成タグB" },
    ]);
  });

  it("名前が空（空白だけを含む）でメモの列に何か書いてある行は、行の番号で止まる（値は出さない）", () => {
    expect(brokenMessage("名前,メモ\r\n合成タグA,\r\n  ,合成のメモ\r\n")).toEqual({ kind: "broken", message: "tags.csv の 3 行目: 名前が空" });
  });

  it("UTF-8 でなければ止まり、「CSV UTF-8 で保存し直す」と出す", () => {
    // 「名前」の Shift_JIS
    const error = brokenMessage(new Uint8Array([0x96, 0xbc, 0x91, 0x4f, 0x0d, 0x0a]));
    expect(error?.kind).toBe("not_utf8");
    expect(error?.message).toContain("tags.csv が UTF-8 ではない");
    expect(error?.message).toContain("CSV UTF-8 で保存し直す");
  });

  it("見出しに「名前」が無ければ止まる", () => {
    expect(brokenMessage("タグ,メモ\r\n合成タグA,\r\n")).toEqual({ kind: "broken", message: "tags.csv の見出しに「名前」が無い" });
  });

  it("ファイルが無ければ null", () => {
    expect(readTagsFile(join(dir, "tags.csv"))).toBeNull();
    writeFileSync(join(dir, "tags.csv"), "\uFEFF名前\r\n合成タグA\r\n");
    expect(readTagsFile(join(dir, "tags.csv"))).toEqual([{ line: 2, name: "合成タグA" }]);
  });

  it("共通の読みは、見出しの一覧とファイルの名前を受け取る（店の確認のテーブルの読みは今までと同じ）", () => {
    const text = "番号,店名\r\n1,架空酒場 いろは\r\n";
    expect(parseCsvTable(utf8(text), { label: "テーブル", required: [] })).toEqual(parsePlacesTable(utf8(text)));
    expect(() => parseCsvTable(utf8(text), { label: "tags.csv", required: ["名前"] })).toThrow("tags.csv の見出しに「名前」が無い");
    expect(() => parseCsvTable(utf8("番号,番号\r\n1,2\r\n"), { label: "tags.csv", required: [] })).toThrow(
      "tags.csv の見出しに同じ名前の列が2つある（2 列目）",
    );
  });
});
