// CSV の読み書き（RFC 4180）。移行の下準備（P2）で使う。

/**
 * CSV を行の配列にする。
 * - 引用符の中のカンマ・改行と、`""`（引用符そのもの）に対応する。
 * - 改行は CRLF・LF・CR のどれでもよい。先頭の BOM は除く。
 * - 最後の改行の後ろに空の行は作らない。
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  for (; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (inQuotes) throw new Error("CSV の引用符が閉じていません");
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export type CsvCell = string | number | boolean | null | undefined;

/**
 * 行の配列を CSV にする。カンマ・引用符・改行・前後の空白を含むセルは引用符で囲む。
 * `bom: true` で先頭に BOM を付ける（Excel で開いたときに文字化けしないように）。
 */
export function toCsv(rows: readonly (readonly CsvCell[])[], options: { bom?: boolean } = {}): string {
  const body = rows.map((r) => r.map(formatCell).join(",")).join("\r\n");
  return (options.bom ? "﻿" : "") + body + "\r\n";
}

function formatCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\r\n]|^\s|\s$/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** 見出し行つきの CSV を、見出しをキーにしたオブジェクトの配列にする。 */
export function csvToRecords(text: string): Record<string, string>[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  return rows
    .filter((r) => !(r.length === 1 && r[0] === ""))
    .map((r, index) => {
      if (r.length !== header.length) {
        throw new Error(`CSV の ${index + 2} 件目の列の数（${r.length}）が見出し（${header.length}）と違います`);
      }
      return Object.fromEntries(header.map((name, i) => [name, r[i] ?? ""]));
    });
}
