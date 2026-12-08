// 一覧の検索のパラメータと URL（specs/004-izakaya の research.md R-01・S-09、data-model.md の 2）。
// 純粋な関数だけ。サーバー（loader）とブラウザ（一覧の画面の移動）の両方で使うので、外の部品は型以外を読み込まない。
// 読むのは q[name_cont]（最後の値）と q[tags_id_all][] だけ。ほかのパラメータ（q[s]・ほかの q[…]・lat・lng）は読まない（現行の ransack の全列検索のバグを再現しない）。
import type { Locale } from "~/i18n";

/** 店名の語の長さの上限（コードポイント）。これを超える語は、どの店名にも含まれえないので、D1 に問い合わせずに 0 件とする */
const NAME_MAX_LENGTH = 200;
/** 違う番号のタグの数の上限。超える選び方はどの店にも当たらない（D1 の 1 文の引数の上限 100 の内に収める） */
const TAG_MAX_COUNT = 50;

/** 店とお気に入りとタグの番号の形（先頭に 0 を付けない 1〜9 桁） */
const ID_PATTERN = /^[1-9][0-9]{0,8}$/;

const NAME_KEY = "q[name_cont]";
const TAG_KEY = "q[tags_id_all][]";

/** name は前後の空白を除いた語（条件なしは ""）。tagIds は重ねを除いた、読んだ順 */
export type IzakayaQuery = { name: string; tagIds: number[] };
/** none: 「0 件」の印（D1 に問い合わせない。長すぎる語・誤ったタグの値・50 個を超えるタグ） */
export type IzakayaSearch = IzakayaQuery & { none: boolean };

/** 番号を読む。`^[1-9][0-9]{0,8}$` に合う値だけが数になり、ほかは null（S-09） */
export function parseId(value: string | undefined | null): number | null {
  if (value === undefined || value === null || !ID_PATTERN.test(value)) return null;
  return Number(value);
}

/** 検索のパラメータを読む（R-01） */
export function parseIzakayaSearch(params: URLSearchParams): IzakayaSearch {
  const name = (params.getAll(NAME_KEY).at(-1) ?? "").trim();
  let none = [...name].length > NAME_MAX_LENGTH;

  const tagIds: number[] = [];
  for (const raw of params.getAll(TAG_KEY)) {
    const value = raw.trim();
    // 空の値は条件から除く（現行どおり）
    if (value === "") continue;
    // 数字だけの形に合わない値が 1 つでもあれば、どの店も当たらない条件にする（条件を黙って広げない）。前後の空白は除いた後の値で見る
    const id = parseId(value);
    if (id === null) {
      none = true;
      continue;
    }
    if (!tagIds.includes(id)) tagIds.push(id);
  }
  if (tagIds.length > TAG_MAX_COUNT) none = true;

  return { name, tagIds, none };
}

/** LIKE の語。`\`・`%`・`_` を逃がし、`%…%` で囲む（`ESCAPE '\'` と一緒に使う。Prisma の contains は逃がさない） */
export function likePattern(name: string): string {
  return `%${name.replace(/[\\%_]/g, "\\$&")}%`;
}

/**
 * タグを足すか外し、orderedTagIds（タグの表示順）の順に並べる。
 * orderedTagIds に無い番号は、表示順の後ろに、今の順のまま残す。
 */
export function toggleTag(tagIds: number[], tagId: number, orderedTagIds: number[]): number[] {
  const next = tagIds.includes(tagId) ? tagIds.filter((id) => id !== tagId) : [...tagIds, tagId];
  const selected = new Set(next);
  const inOrder = orderedTagIds.filter((id) => selected.has(id));
  const known = new Set(orderedTagIds);
  const rest = next.filter((id) => !known.has(id));
  return [...inOrder, ...rest];
}

/** 一覧の URL。クエリのキーは現行のまま。店名が空なら q[name_cont] を付けない。locale はいつも付ける（F1 の決まり）。タグは渡した順 */
export function izakayasHref(query: IzakayaQuery, locale: Locale): string {
  const params = new URLSearchParams();
  if (query.name !== "") params.append(NAME_KEY, query.name);
  for (const id of query.tagIds) params.append(TAG_KEY, String(id));
  params.append("locale", locale);
  return `/izakayas?${params.toString()}`;
}
