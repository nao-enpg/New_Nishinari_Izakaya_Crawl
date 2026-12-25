// タグの見出し（分類。差分台帳 C-054）。居酒屋一覧の「タグ」の欄で、タグを見出しごとにまとめて出すのに使う。
//
// - 見出しは tags.category に持つ（NULL は「その他」）。見出しの名前は辞書（app/i18n の izakayas.index.tag_categories）。
// - 分け方の元は、西成おぢの題材の軸（app/lib/oji/oji-topics.md。2026-12-17 に staging で読んだ 30 種）。
//   2026-12-24 Nao「今あるタグで分類をマイグレーションで投入しておけ」。
//   題材の「店の雰囲気」と「呑んだ後のお楽しみ」は、1つの見出し「店の特徴」（mood）にまとめた（2026-12-25 Nao「飲んだ後のおたのしみは、
//   店の雰囲気　にまぜる」「店の雰囲気　は　店の特徴　に変える」）。「公衆トイレ」は見出しを付けない（「その他」）。
//   後から足したタグ「ロッカー」は「店の特徴」（2026-12-25 Nao。tags.csv で足すタグ。マイグレーション 0008）。
// - 今あるタグの見出しは、マイグレーション（migrations/0006_tag_categories.sql。分け方を変えたときは 0008 のように新しいマイグレーション）と取り込み（scripts/migrate/lib/import-sql.ts）で
//   同じ文（TAG_CATEGORY_SEED_SQL）を流して入れる。本番（P7）は、マイグレーションを当ててからタグを取り込むので、取り込みの側でも流す。
//   見出しが空（NULL）の行だけを書くので、後から DB で見出しを変えた行は上書きしない。
// - 新しく足したタグは「その他」に出る。見出しを付けるには、D1 で tags.category を書く（値は TAG_CATEGORY_KEYS のどれか）。

/** 見出しの並び（この順に出す）。「その他」は最後 */
export const TAG_CATEGORY_KEYS = ["area", "style", "time", "food", "mood"] as const;
export type TagCategoryKey = (typeof TAG_CATEGORY_KEYS)[number];
/** 見出しが無い・知らない値のタグをまとめる見出し */
export const OTHER_TAG_CATEGORY = "other";
export type TagGroupKey = TagCategoryKey | typeof OTHER_TAG_CATEGORY;

/** 今あるタグの見出し（マイグレーションと取り込みで入れる。見出しごとに、表示順は tags.sort_order のまま） */
export const TAG_CATEGORY_SEED: Readonly<Record<TagCategoryKey, readonly string[]>> = {
  area: ["西成エリア", "新世界エリア"],
  style: ["立ち呑み", "座り呑み"],
  time: ["朝呑み", "昼呑み"],
  food: [
    "串カツ",
    "ホルモン",
    "たこ焼き",
    "お好み焼き",
    "焼き鳥",
    "寿司",
    "刺身",
    "焼肉",
    "おでん",
    "うどんそば",
    "ラーメン",
    "中華料理",
    "韓国料理",
    "カレー",
    "お鍋",
  ],
  mood: ["レトロ", "酒が濃い", "食堂", "バー", "喫茶店", "カラオケ", "ライブ演奏", "銭湯", "ロッカー"],
};

function sqlText(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/**
 * 今あるタグに見出しを入れる1文。名前の前後の空白は無視して比べ、見出しが空（NULL）の行だけを書く（何度流しても同じ結果）。
 * マイグレーションの文と同じであることを test/node/tag-categories-migration.test.ts で確かめる。
 */
export const TAG_CATEGORY_SEED_SQL: string = (() => {
  const pairs = TAG_CATEGORY_KEYS.flatMap((key) => TAG_CATEGORY_SEED[key].map((name) => [name, key] as const));
  const cases = pairs.map(([name, key]) => `WHEN ${sqlText(name)} THEN ${sqlText(key)}`).join(" ");
  const names = pairs.map(([name]) => sqlText(name)).join(", ");
  return `UPDATE "tags" SET "category" = CASE trim("name") ${cases} END WHERE "category" IS NULL AND trim("name") IN (${names})`;
})();

function isCategoryKey(value: string | null | undefined): value is TagCategoryKey {
  return (TAG_CATEGORY_KEYS as readonly string[]).includes(value ?? "");
}

export type TagGroup<T> = { key: TagGroupKey; tags: T[] };

/**
 * タグを見出しごとにまとめる。見出しは TAG_CATEGORY_KEYS の順、「その他」は最後。タグの無い見出しは出さない。
 * 見出しの中のタグは、受け取った順（表示順）のまま。
 */
export function groupTagsByCategory<T extends { category: string | null }>(tags: readonly T[]): TagGroup<T>[] {
  const keys: TagGroupKey[] = [...TAG_CATEGORY_KEYS, OTHER_TAG_CATEGORY];
  return keys
    .map((key) => ({ key, tags: tags.filter((tag) => (isCategoryKey(tag.category) ? tag.category : OTHER_TAG_CATEGORY) === key) }))
    .filter((group) => group.tags.length > 0);
}
