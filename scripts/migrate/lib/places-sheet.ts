// 店の確認のテーブル（.migration/izakaya-places.csv）の列と、取り込みに渡す形（specs/002-data-migration の
// contracts/izakaya-places-table.md、research.md S-05・R-05）。
// F12（specs/012-place-sheet-tags の data-model.md の 2、research.md R-01・R-02）で、旧番号の行のタグと紹介文と、
// タグを足すファイル（.migration/tags.csv）の名前を足した。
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

/** タグを足すファイル（F12。Nao が Excel で作る。道具は書かない） */
export const TAGS_PATH = ".migration/tags.csv";

/** タグの名前の長さの上限（書記素の数。F12 の S-06） */
export const TAG_NAME_MAX_GRAPHEMES = 20;

/** 旧番号の行のタグ・紹介文の欄に書く「外す・消す」の印（F12 の R-01・S-01） */
export const CELL_NONE = "なし";

/** 「変えない」か「この値にする」（F12。旧番号の行の欄が空なら変えない） */
export type KeepOr<T> = { kind: "keep" } | ({ kind: "set" } & T);

/**
 * 取り込みに渡すテーブルの中身（書く前の確かめ〈import-validate.ts〉を通ったもの）。
 * - shops: 旧番号の店の行。decided が false なら place_id は「未定」（取り込みで変えない）。decided が true で placeId が null なら「なし」
 *   - tags（F12）: 欄に書いたタグの名前（「なし」は names が空）。無い・keep なら変えない
 *   - description（F12）: 欄に書いた紹介文をそろえた値（「なし」は value が null）。無い・keep なら変えない
 *   （無いときを keep と同じに扱うのは、F2 の呼び手とテストの形をそのまま使えるようにするため）
 * - newShops: 新しい店の行（番号が空）。place_id がキー（DB の sheet_place_id）
 * - tagsToAdd（F12）: tags.csv の名前（ファイルの順）。無ければ空と同じ
 * - line はテーブルの行の番号（見出しが 1 行目。Excel の行の番号と同じ）
 */
export type PlacesSheet = {
  shops: {
    id: number;
    line: number;
    decided: boolean;
    placeId: string | null;
    hidden: boolean;
    tags?: KeepOr<{ names: string[] }>;
    description?: KeepOr<{ value: string | null }>;
  }[];
  newShops: { line: number; placeId: string; name: string; description: string | null; hidden: boolean; tags: string[] }[];
  tagsToAdd?: { line: number; name: string }[];
};

type SheetShop = PlacesSheet["shops"][number];

/** 旧番号の行で、欄に書いたタグの名前（変えないなら null） */
export function shopTagNames(shop: SheetShop): string[] | null {
  return shop.tags?.kind === "set" ? shop.tags.names : null;
}

/** 旧番号の行で、欄に書いた紹介文（「なし」は value が null。変えないなら null） */
export function shopDescription(shop: SheetShop): { value: string | null } | null {
  return shop.description?.kind === "set" ? { value: shop.description.value } : null;
}

/**
 * 紹介文のそろえ方（F12 の research.md R-02）。CRLF と CR を LF にし、前後の空白（半角の空白・タブ・LF・CR・全角の空白）だけを除く。
 * 取り込みの SQL（import-sql.ts の normalizedDescriptionSql）も同じ5つの文字だけを除く。空になれば空（呼び手は NULL と同じに扱う）
 */
export function normalizeDescription(value: string): string {
  return value.replace(/\r\n?/g, "\n").replace(/^[ \t\n\r\u3000]+|[ \t\n\r\u3000]+$/g, "");
}

/** 画面に出す件数（値は出さない）。旧番号の行のタグ・紹介文は、書いた行があるときだけ足す（無ければ F12 の前と同じ文） */
export function sheetCounts(sheet: PlacesSheet): string {
  const set = sheet.shops.filter((s) => s.decided && s.placeId !== null).length;
  const none = sheet.shops.filter((s) => s.decided && s.placeId === null).length;
  const undecided = sheet.shops.filter((s) => !s.decided).length;
  const hidden = sheet.shops.filter((s) => s.hidden).length + sheet.newShops.filter((s) => s.hidden).length;
  let text = `place_id ${set}・なし ${none}・未定 ${undecided}・非表示 ${hidden}・新しい店 ${sheet.newShops.length}`;
  const tags = sheet.shops.map(shopTagNames).filter((t) => t !== null);
  if (tags.length > 0) text += `・旧番号のタグ ${tags.length}（なし ${tags.filter((t) => t.length === 0).length}）`;
  const descriptions = sheet.shops.map(shopDescription).filter((d) => d !== null);
  if (descriptions.length > 0) {
    text += `・旧番号の紹介文 ${descriptions.length}（なし ${descriptions.filter((d) => d.value === null).length}）`;
  }
  return text;
}
