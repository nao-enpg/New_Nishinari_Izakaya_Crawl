// Google テイクアウトの「保存済み」（Saved）の CSV を読む。リスト1つにつき CSV が1つ。
//
// 形式（Google の Data Portability の「Saved Schema Reference」による）
// - 列はタイトル・メモ・URL・タグ・コメント（見出しは Title, Note, URL, Tags, Comment）。
//   書き出しによっては一部の列が無い（古い書き出しには Tags が無いなど）ので、見出しの名前で列を探す。
// - リストに説明があると、1行目が説明で、その後に空行が入る。
// - タグはセミコロン区切り。
// - 見出しの直後などに、全部の列が空の行が入ることがある。

import { parseCsv } from "./csv.ts";
import { extractCid, isShortLink } from "./google-maps-url.ts";

export type TakeoutEntry = {
  /** 見出しの次を 1 とした、データの何件目か（空の行は数えない） */
  index: number;
  title: string;
  note: string;
  url: string;
  tags: string[];
  comment: string;
  /** URL から取り出した CID。取り出せなければ null */
  cid: string | null;
};

export type TakeoutList = {
  /** リストの説明（無ければ null） */
  description: string | null;
  /** 見出し行の列名（書き出しの形の確認用） */
  columns: string[];
  entries: TakeoutEntry[];
  /** 確認が要る行の説明。メモ・コメントの中身は入れない */
  warnings: string[];
};

export function parseTakeoutSavedList(text: string): TakeoutList {
  const records = parseCsv(text);
  const headerIndex = records.findIndex((r) => {
    const names = r.map(normalizeHeader);
    return names.includes("title") && names.includes("url");
  });
  if (headerIndex < 0) {
    throw new Error(
      "見出し行（Title と URL の列）が見つかりません。Google テイクアウトの「保存済み」の CSV か確かめてください",
    );
  }

  const before = records.slice(0, headerIndex).filter((r) => !isBlank(r));
  const description = before.length > 0 ? before.map((r) => r.join(",")).join("\n").trim() : null;

  const header = records[headerIndex]!.map(normalizeHeader);
  const column = (name: string) => header.indexOf(name);
  const iTitle = column("title");
  const iNote = column("note");
  const iUrl = column("url");
  const iTags = column("tags");
  const iComment = column("comment");

  const entries: TakeoutEntry[] = [];
  const warnings: string[] = [];
  for (const record of records.slice(headerIndex + 1)) {
    if (isBlank(record)) continue;
    const get = (i: number) => (i >= 0 ? (record[i] ?? "").trim() : "");
    const index = entries.length + 1;
    const title = get(iTitle);
    const url = get(iUrl);
    const cid = url ? extractCid(url) : null;
    if (!url) {
      warnings.push(`${index}件目「${title}」: URL がありません`);
    } else if (!cid) {
      const kind = isShortLink(url) ? "短縮 URL" : "店の URL ではない（地図上の地点や検索など）";
      warnings.push(`${index}件目「${title}」: URL から CID を取り出せません（${kind}）`);
    }
    entries.push({
      index,
      title,
      note: get(iNote),
      url,
      tags: get(iTags)
        .split(";")
        .map((t) => t.trim())
        .filter((t) => t !== ""),
      comment: get(iComment),
      cid,
    });
  }

  const seen = new Map<string, number>();
  for (const e of entries) {
    if (!e.cid) continue;
    const first = seen.get(e.cid);
    if (first === undefined) seen.set(e.cid, e.index);
    else warnings.push(`${e.index}件目「${e.title}」: ${first}件目と同じ店（CID が同じ）です`);
  }

  return { description, columns: records[headerIndex]!.map((c) => c.trim()), entries, warnings };
}

function normalizeHeader(cell: string): string {
  return cell.trim().toLowerCase();
}

function isBlank(record: readonly string[]): boolean {
  return record.every((c) => c.trim() === "");
}
