// 一覧の検索のパラメータと URL（specs/004-izakaya の research.md R-01・S-09、data-model.md の 2）。
// 純粋な関数だけ。サーバー（loader）とブラウザ（一覧の画面の移動）の両方で使うので、外の部品は型以外を読み込まない。
// 読むのは q[name_cont]（最後の値）と q[tags_id_all][] だけ。ほかのパラメータ（q[s]・ほかの q[…]・lat・lng）は読まない（現行の ransack の全列検索のバグを再現しない）。
// F8（specs/008-izakaya-list-more の data-model.md の 1・2、research.md R-01・R-05）: 一覧の部品が、出す件数 shown（最後の値）を parseShown で読む。
// 検索の条件（parseIzakayaSearch）と izakayasHref は shown を読まず、付けない（検索・タグ・解除で 10 件に戻る。FR-008）。
// 「次の10件を表示」の移る先は、今の URL の shown だけを置き換えて作る（withShown。ほかのクエリは元の文字と順のまま）。
// F13（specs/013-izakaya-list-random の research.md R-02・R-04）: 並びの種 random を parseRandom で読む（形に合わない・無いときは null。
// 種を決めるのは loader）。種は IzakayaQuery に入れない（リンクに付けるのは、いつも loader の種。izakayasHref の3つ目の引数）。
// random を置き換える・除くのは shown と同じやり方（withRandom・withoutRandom。ほかのクエリは元の文字と順のまま）。
import type { Locale } from "~/i18n";

/** 店名の語の長さの上限（コードポイント）。これを超える語は、どの店名にも含まれえないので、D1 に問い合わせずに 0 件とする */
const NAME_MAX_LENGTH = 200;
/** 違う番号のタグの数の上限。超える選び方はどの店にも当たらない（D1 の 1 文の引数の上限 100 の内に収める） */
const TAG_MAX_COUNT = 50;

/** 店とお気に入りとタグの番号の形（先頭に 0 を付けない 1〜9 桁） */
const ID_PATTERN = /^[1-9][0-9]{0,8}$/;

/** 一覧に出す件数の最小（shown が無い・形に合わない・小さいとき）と、刻み（10 の倍数に切り上げる） */
const SHOWN_STEP = 10;
const SHOWN_KEY = "shown";
/** 並びの種のキー（F13） */
const RANDOM_KEY = "random";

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

/**
 * 一覧の URL。クエリのキーは現行のまま。店名が空なら q[name_cont] を付けない。locale はいつも付ける（F1 の決まり）。タグは渡した順。
 * seed（F13。loader の種）を渡したときは、random を locale の前に付ける（検索・タグ・解除で種を引き継ぐ。shown は付けない）
 */
export function izakayasHref(query: IzakayaQuery, locale: Locale, seed?: number): string {
  const params = new URLSearchParams();
  if (query.name !== "") params.append(NAME_KEY, query.name);
  for (const id of query.tagIds) params.append(TAG_KEY, String(id));
  if (seed !== undefined) params.append(RANDOM_KEY, String(seed));
  params.append("locale", locale);
  return `/izakayas?${params.toString()}`;
}

// ---- F8: 一覧に出す件数 shown（data-model.md の 1・2） ----

/**
 * 出す件数を読む（R-01、FR-005）。shown の最後の値を番号と同じ形（`^[1-9][0-9]{0,8}$`）で読み、合わない・無いときは 10。
 * 10 未満は 10、10 の倍数でなければ 10 の倍数に切り上げる。全件の数は見ない（表示で min(shown, 全件) に切る）
 */
export function parseShown(params: URLSearchParams): number {
  const value = parseId(params.getAll(SHOWN_KEY).at(-1));
  if (value === null) return SHOWN_STEP;
  return Math.max(SHOWN_STEP, Math.ceil(value / SHOWN_STEP) * SHOWN_STEP);
}

/** クエリの1つ（`key=value` か `key`）のキーが keys のどれかか。キーは decodeURIComponent で戻して比べる。戻せないキーは当たらない */
function hasKey(part: string, keys: readonly string[]): boolean {
  const rawKey = part.split("=", 1)[0]!;
  try {
    return keys.includes(decodeURIComponent(rawKey));
  } catch {
    return false;
  }
}

/** クエリの文字（`?` は無くてもよい）から、keys のキーをすべて除く。ほかは元の文字と順のまま。残りが無ければ ""、あれば `?` で始まる文字 */
function withoutKeys(search: string, keys: readonly string[]): string {
  const query = search.startsWith("?") ? search.slice(1) : search;
  if (query === "") return "";
  const rest = query
    .split("&")
    .filter((part) => !hasKey(part, keys))
    .join("&");
  return rest === "" ? "" : `?${rest}`;
}

/**
 * クエリの文字（location.search の形。`?` は無くてもよい）から shown をすべて除く。ほかは元の文字と順のまま（作り直さない）。
 * 残りが無ければ ""、あれば `?` で始まる文字
 */
export function withoutShown(search: string): string {
  return withoutKeys(search, [SHOWN_KEY]);
}

/** クエリの文字の shown だけを n に置き換える（withoutShown の後ろに shown=<n>）。言語の指定などは足さない */
export function withShown(search: string, n: number): string {
  const rest = withoutShown(search);
  return rest === "" ? `?${SHOWN_KEY}=${n}` : `${rest}&${SHOWN_KEY}=${n}`;
}

/** 「次の10件を表示」のリンク。今の URL の shown だけを置き換え、足す最初の店のカードの id を # に付ける（R-05） */
export function izakayasMoreHref(pathname: string, search: string, nextShown: number, anchorId: string): string {
  return `${pathname}${withShown(search, nextShown)}#${anchorId}`;
}

// ---- F13: 並びの種 random（specs/013-izakaya-list-random の research.md R-02・R-04・R-05） ----

/** 種を読む（FR-002）。random の最後の値を番号と同じ形（`^[1-9][0-9]{0,8}$`）で読み、合わない・無いときは null（種は loader が決める） */
export function parseRandom(params: URLSearchParams): number | null {
  return parseId(params.getAll(RANDOM_KEY).at(-1));
}

/** クエリの文字から random をすべて除く。ほかは元の文字と順のまま */
export function withoutRandom(search: string): string {
  return withoutKeys(search, [RANDOM_KEY]);
}

/** クエリの文字の random だけを seed に置き換える（withoutRandom の後ろに random=<seed>） */
export function withRandom(search: string, seed: number): string {
  const rest = withoutRandom(search);
  return rest === "" ? `?${RANDOM_KEY}=${seed}` : `${rest}&${RANDOM_KEY}=${seed}`;
}

/** 一覧の出し方だけのクエリ（shown と random）を除く。canonical・og:url に使う（FR-008） */
export function withoutListParams(search: string): string {
  return withoutKeys(search, [SHOWN_KEY, RANDOM_KEY]);
}

/**
 * 動き出した後に URL へ書き込む種（R-03）。URL の種が loader の種と違う（無い・形に合わない）ときは、種を書き込んだクエリ。
 * 同じなら null（移らない）
 */
export function searchToWriteSeed(search: string, seed: number): string | null {
  return parseRandom(new URLSearchParams(search)) === seed ? null : withRandom(search, seed);
}
