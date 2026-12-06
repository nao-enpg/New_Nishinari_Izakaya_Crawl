// 店の確認のテーブル（.migration/izakaya-places.csv）の列と、取り込みに渡す形（specs/002-data-migration の
// contracts/izakaya-places-table.md、research.md S-05・R-05）。
//
// 何も読み込まない（workerd のテストと、取り込みの SQL を作る関数〈import-sql.ts〉・突き合わせ〈import-verify.ts〉からも読むため）。
// ファイルの読み書きは places-table.ts、照合は places-match.ts。

/** テーブルの列（新しく作るときの順。読むときは名前で探すので、Nao が順を変えてもよい） */
export const PLACES_COLUMNS = [
  "番号",
  "店名",
  "照合",
  "place_id",
  "候補1",
  "候補2",
  "候補3",
  "旧の店のリンク",
  "候補1のリンク",
  "候補2のリンク",
  "候補3のリンク",
  "非表示",
  "店のリンク",
  "紹介文",
  "タグ",
] as const;

export type PlacesColumn = (typeof PLACES_COLUMNS)[number];

/** 取り込みが読む列（ほかの列は Nao が確かめるための参考） */
export const PLACES_IMPORT_COLUMNS = ["番号", "店名", "place_id", "非表示", "紹介文", "タグ"] as const satisfies readonly PlacesColumn[];

/** place_id の欄に書く「付けない」の印 */
export const PLACE_ID_NONE = "なし";

/** 候補の数（テーブルに並べる place_id とリンク） */
export const CANDIDATE_COUNT = 3;

export const CANDIDATE_COLUMNS = ["候補1", "候補2", "候補3"] as const satisfies readonly PlacesColumn[];
export const CANDIDATE_LINK_COLUMNS = ["候補1のリンク", "候補2のリンク", "候補3のリンク"] as const satisfies readonly PlacesColumn[];

/** 要確認の理由 */
export type ReviewReason =
  | "候補なし"
  | "CID が一致しない"
  | "一致が複数"
  | "取得の失敗"
  | "CID が無い"
  | "リンクから CID を取れない";

export const REVIEW_REASONS: readonly ReviewReason[] = [
  "候補なし",
  "CID が一致しない",
  "一致が複数",
  "取得の失敗",
  "CID が無い",
  "リンクから CID を取れない",
];

export const MATCH_CONFIRMED = "確定";

/** 照合の欄に書く文字 */
export function matchText(outcome: { kind: "confirmed" } | { kind: "review"; reason: ReviewReason }): string {
  return outcome.kind === "confirmed" ? MATCH_CONFIRMED : `要確認: ${outcome.reason}`;
}

/** 旧の店のリンク（CID から作る。Google の店名や座標は入らない） */
export function oldShopLink(cid: string): string {
  return `https://maps.google.com/?cid=${cid}`;
}

/** 候補を確かめるリンク（Google の Maps URLs の形。店名は自前のデータ、place_id は候補） */
export function candidateLink(name: string, placeId: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&query_place_id=${encodeURIComponent(placeId)}`;
}

/**
 * 取り込みに渡すテーブルの中身（書く前の確かめ〈import-validate.ts〉を通ったもの）。
 * - shops: 旧番号の店の行。decided が false なら place_id は「未定」（取り込みで変えない）。decided が true で placeId が null なら「なし」
 * - newShops: 新しい店の行（番号が空）。place_id がキー（DB の sheet_place_id）
 * - line はテーブルの行の番号（見出しが 1 行目。Excel の行の番号と同じ）
 */
export type PlacesSheet = {
  shops: { id: number; line: number; decided: boolean; placeId: string | null; hidden: boolean }[];
  newShops: { line: number; placeId: string; name: string; description: string | null; hidden: boolean; tags: string[] }[];
};

/** 画面に出す件数（値は出さない） */
export function sheetCounts(sheet: PlacesSheet): string {
  const set = sheet.shops.filter((s) => s.decided && s.placeId !== null).length;
  const none = sheet.shops.filter((s) => s.decided && s.placeId === null).length;
  const undecided = sheet.shops.filter((s) => !s.decided).length;
  const hidden = sheet.shops.filter((s) => s.hidden).length + sheet.newShops.filter((s) => s.hidden).length;
  return `place_id ${set}・なし ${none}・未定 ${undecided}・非表示 ${hidden}・新しい店 ${sheet.newShops.length}`;
}
