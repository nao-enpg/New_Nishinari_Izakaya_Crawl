// 店の確認のテーブル（.migration/izakaya-places.csv）の読み書き（specs/002-data-migration の contracts/izakaya-places-table.md の
// 「テーブルの形」、research.md S-05）。
//
// - 文字コードは BOM 付きの UTF-8、改行は CRLF、区切りはカンマ（Excel で開いて「CSV UTF-8」で保存する形）。
//   UTF-8 でなければ止まり、「CSV UTF-8 で保存し直す」と出す。
// - 列は名前で読む（Nao が順を変えてもよい）。知らない列（Nao のメモ）も、Nao の書いたところも、書き出しで残す。
// - どの欄も文字のまま扱う（Excel が崩した数字の欄〈1.23457E+19 など〉も、読まずにそのまま残す）。
// - 書くときは、前のファイルを .bak に残す。Excel で開いたまま（Windows のファイルのロック）なら、何も変えずに止まる。
// - エラーのメッセージに、欄の値は入れない。
// - タグを足すファイル（.migration/tags.csv。F12 の research.md R-09）も、同じ読み（parseCsvTable）で読む。

import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { parseCsv, toCsv } from "./csv.ts";
import { PLACES_COLUMNS } from "./places-sheet.ts";

export const PLACES_TABLE_PATH = ".migration/izakaya-places.csv";

/** テーブルの行。line は Excel の行の番号（見出しが 1 行目） */
export type PlacesTableRow = { line: number; cells: Record<string, string> };

/** header は列の順（読んだときのまま） */
export type PlacesTable = { header: string[]; rows: PlacesTableRow[] };

export type PlacesTableErrorKind = "not_utf8" | "broken" | "locked" | "unreadable";

export class PlacesTableError extends Error {
  override name = "PlacesTableError";
  readonly kind: PlacesTableErrorKind;
  constructor(kind: PlacesTableErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

const LOCKED_MESSAGE = "Excel でテーブルを閉じてから、もう一度動かしてください";

/** 書けるかの確かめ（テストで差し替える）。既定は、ファイルを書き込みで開いて閉じる（中身は変えない） */
export type FileOps = { checkWritable: (path: string) => void };

const defaultOps: FileOps = {
  checkWritable: (path) => {
    closeSync(openSync(path, "r+"));
  },
};

/** 新しく作るときの空のテーブル */
export function emptyPlacesTable(): PlacesTable {
  return { header: [...PLACES_COLUMNS], rows: [] };
}

/** バイト列を読む。UTF-8 でなければ not_utf8、形が崩れていれば broken（値はメッセージに入れない） */
export function parsePlacesTable(bytes: Uint8Array): PlacesTable {
  return parseCsvTable(bytes, { label: "テーブル", required: [] });
}

/**
 * CSV のテーブルの共通の読み（店の確認のテーブルと tags.csv。F12 の research.md R-09）。
 * label はエラーの文に出すファイルの名前、required は無ければ止める見出しの名前。
 * UTF-8 の確かめ・見出し・見出しの無い列・空の行の読み飛ばしは、店の確認のテーブルの今までの読みと同じ。
 */
export function parseCsvTable(bytes: Uint8Array, spec: { label: string; required: readonly string[] }): PlacesTable {
  // 「テーブルが」「tags.csv が」（英数字で終わる名前の後には空白を置く）
  const label = /[A-Za-z0-9]$/.test(spec.label) ? `${spec.label} ` : spec.label;
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    throw new PlacesTableError("not_utf8", `${label}が UTF-8 ではない（Excel で開いて、ファイルの種類を選んで CSV UTF-8 で保存し直す）`);
  }
  let records: string[][];
  try {
    records = parseCsv(text);
  } catch {
    throw new PlacesTableError("broken", `${label}の引用符が閉じていない`);
  }
  const [rawHeader, ...body] = records;
  if (!rawHeader || rawHeader.every((h) => h.trim() === "")) throw new PlacesTableError("broken", `${label}に見出しが無い`);

  // 見出しの無い列は、値が無ければ読み飛ばす（Excel が足すことがある）。値があれば止める
  const names = rawHeader.map((h) => h.trim());
  const kept: number[] = [];
  const seen = new Set<string>();
  for (const [i, name] of names.entries()) {
    if (name === "") {
      if (body.some((r) => (r[i] ?? "").trim() !== "")) throw new PlacesTableError("broken", `${label}の ${i + 1} 列目: 見出しの無い列に値がある`);
      continue;
    }
    if (seen.has(name)) throw new PlacesTableError("broken", `${label}の見出しに同じ名前の列が2つある（${i + 1} 列目）`);
    seen.add(name);
    kept.push(i);
  }
  for (const column of spec.required) {
    if (!seen.has(column)) throw new PlacesTableError("broken", `${label}の見出しに「${column}」が無い`);
  }

  const rows: PlacesTableRow[] = [];
  for (const [index, record] of body.entries()) {
    const line = index + 2;
    if (record.every((c) => c.trim() === "")) continue;
    if (record.slice(names.length).some((c) => c.trim() !== "")) {
      throw new PlacesTableError("broken", `${label}の ${line} 行目: 欄の数が見出しより多い`);
    }
    rows.push({ line, cells: Object.fromEntries(kept.map((i) => [names[i]!, record[i] ?? ""])) });
  }
  return { header: kept.map((i) => names[i]!), rows };
}

// ---- タグを足すファイル（.migration/tags.csv。F12） ----

/** tags.csv の行（名前は読んだまま。前後の空白を除くのと名前の決まりは import-validate.ts の validateTagsFile） */
export type TagsFileRow = { line: number; name: string };

const TAGS_LABEL = "tags.csv";
const TAG_NAME_COLUMN = "名前";

/**
 * tags.csv を読む（F12 の research.md R-09、data-model.md の 1.2）。読むのは「名前」の列だけ（ほかの列は Nao のメモ）。
 * すべての欄が空の行は読み飛ばす。名前が空でメモの列に何か書いてある行は、名前の書き忘れとして止める（黙って捨てない）。
 */
export function parseTagsFile(bytes: Uint8Array): TagsFileRow[] {
  const table = parseCsvTable(bytes, { label: TAGS_LABEL, required: [TAG_NAME_COLUMN] });
  return table.rows.map(({ line, cells }) => {
    const name = cells[TAG_NAME_COLUMN] ?? "";
    if (name.trim() === "") throw new PlacesTableError("broken", `${TAGS_LABEL} の ${line} 行目: 名前が空`);
    return { line, name };
  });
}

/** tags.csv を読む。無ければ null */
export function readTagsFile(path: string): TagsFileRow[] | null {
  if (!existsSync(path)) return null;
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch {
    throw new PlacesTableError("unreadable", `${TAGS_LABEL} を読めない`);
  }
  return parseTagsFile(bytes);
}

/** ファイルを読む。無ければ null */
export function readPlacesTable(path: string): PlacesTable | null {
  if (!existsSync(path)) return null;
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch {
    throw new PlacesTableError("unreadable", "テーブルを読めない");
  }
  return parsePlacesTable(bytes);
}

/** 書き出す文字（BOM 付き、CRLF）。列は読んだときの順で、無い列は後ろに足す */
export function formatPlacesTable(table: PlacesTable): string {
  const header = [...table.header, ...PLACES_COLUMNS.filter((c) => !table.header.includes(c))];
  return toCsv([header, ...table.rows.map((r) => header.map((h) => r.cells[h] ?? ""))], { bom: true });
}

/** テーブルと .bak を書けるか（Excel で開いたままでないか）を、何も変えずに確かめる */
export function checkPlacesTableWritable(path: string, ops: FileOps = defaultOps): void {
  for (const p of [path, `${path}.bak`]) {
    if (!existsSync(p)) continue;
    try {
      ops.checkWritable(p);
    } catch (error) {
      throw asWriteError(error);
    }
  }
}

/** 前のファイルを .bak に残してから書く。Excel で開いたままなら、何も変えずに locked で止まる */
export function writePlacesTable(path: string, table: PlacesTable, ops: FileOps = defaultOps): void {
  checkPlacesTableWritable(path, ops);
  try {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    if (existsSync(path)) copyFileSync(path, `${path}.bak`);
    writeFileSync(path, formatPlacesTable(table), { mode: 0o600 });
  } catch (error) {
    throw asWriteError(error);
  }
}

function asWriteError(error: unknown): PlacesTableError {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  if (code === "EBUSY" || code === "EPERM" || code === "EACCES") return new PlacesTableError("locked", LOCKED_MESSAGE);
  return new PlacesTableError("unreadable", "テーブルを書けない");
}
