// タグの見出しのマイグレーション（差分台帳 C-054）。
// - 0006・0008 は当て済みになったら変えない（D1 は同じ名前のマイグレーションを当て直さない）ので、ファイルの中身を、このテストの固定の写しと比べる。
//   見出しの分け方を後で変えるときは、0006 を直さずに新しいマイグレーション（0007 以降）を足し、取り込みの文（TAG_CATEGORY_SEED_SQL）は
//   その新しい分け方に合わせる（下の「今の分け方と同じ」のテストを、その新しいマイグレーションに向け直す）。
// - おぢの題材の 30 種（公衆トイレを除く 29 種）が、もれなく見出しを持つことも確かめる。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { TAG_CATEGORY_KEYS, TAG_CATEGORY_SEED, TAG_CATEGORY_SEED_SQL } from "../../app/lib/tag-categories.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const migration = readFileSync(join(ROOT, "migrations", "0006_tag_categories.sql"), "utf8");
const migration0008 = readFileSync(join(ROOT, "migrations", "0008_tag_category_locker.sql"), "utf8");

/** 0006 の見出しを入れる文の固定の写し（2026-12-25 Nao の決定の分け方。1行に1つの名前） */
const FIXED_0006_UPDATE = [
  "UPDATE \"tags\" SET \"category\" = CASE trim(\"name\")",
  "  WHEN '西成エリア' THEN 'area'",
  "  WHEN '新世界エリア' THEN 'area'",
  "  WHEN '立ち呑み' THEN 'style'",
  "  WHEN '座り呑み' THEN 'style'",
  "  WHEN '朝呑み' THEN 'time'",
  "  WHEN '昼呑み' THEN 'time'",
  "  WHEN '串カツ' THEN 'food'",
  "  WHEN 'ホルモン' THEN 'food'",
  "  WHEN 'たこ焼き' THEN 'food'",
  "  WHEN 'お好み焼き' THEN 'food'",
  "  WHEN '焼き鳥' THEN 'food'",
  "  WHEN '寿司' THEN 'food'",
  "  WHEN '刺身' THEN 'food'",
  "  WHEN '焼肉' THEN 'food'",
  "  WHEN 'おでん' THEN 'food'",
  "  WHEN 'うどんそば' THEN 'food'",
  "  WHEN 'ラーメン' THEN 'food'",
  "  WHEN '中華料理' THEN 'food'",
  "  WHEN '韓国料理' THEN 'food'",
  "  WHEN 'カレー' THEN 'food'",
  "  WHEN 'お鍋' THEN 'food'",
  "  WHEN 'レトロ' THEN 'mood'",
  "  WHEN '酒が濃い' THEN 'mood'",
  "  WHEN '食堂' THEN 'mood'",
  "  WHEN 'バー' THEN 'mood'",
  "  WHEN '喫茶店' THEN 'mood'",
  "  WHEN 'カラオケ' THEN 'mood'",
  "  WHEN 'ライブ演奏' THEN 'mood'",
  "  WHEN '銭湯' THEN 'mood'",
  "  END WHERE \"category\" IS NULL AND trim(\"name\") IN ('西成エリア', '新世界エリア', '立ち呑み', '座り呑み', '朝呑み', '昼呑み', '串カツ', 'ホルモン', 'たこ焼き', 'お好み焼き', '焼き鳥', '寿司', '刺身', '焼肉', 'おでん', 'うどんそば', 'ラーメン', '中華料理', '韓国料理', 'カレー', 'お鍋', 'レトロ', '酒が濃い', '食堂', 'バー', '喫茶店', 'カラオケ', 'ライブ演奏', '銭湯');",
].join(" ");

/** 0006 の中の UPDATE の1文（改行を空白にそろえる） */
function updateOf(sql: string): string {
  const at = sql.indexOf('UPDATE "tags"');
  return sql.slice(at, sql.indexOf(";", at) + 1).replace(/\s+/g, " ");
}

describe("0006_tag_categories.sql", () => {
  it("列を足すだけで、テーブルを作り直さない", () => {
    expect(migration).toContain('ALTER TABLE "tags" ADD COLUMN "category" TEXT;');
    expect(migration).not.toMatch(/DROP TABLE/);
  });

  it("見出しを入れる文が、固定の写しと同じ（当て済みのマイグレーションを書き換えない）", () => {
    expect(updateOf(migration)).toBe(FIXED_0006_UPDATE.replace(/\s+/g, " "));
  });

});

describe("0008_tag_category_locker.sql", () => {
  it("見出しを入れる文だけで、テーブルを変えない", () => {
    expect(migration0008).not.toMatch(/ALTER TABLE|CREATE TABLE|DROP TABLE|INSERT|DELETE/);
  });

  it("0006 の文に「ロッカー」（店の特徴）を足したものと同じ（当て済みのマイグレーションを書き換えない）", () => {
    const expected = FIXED_0006_UPDATE.replace("  WHEN '銭湯' THEN 'mood'", "  WHEN '銭湯' THEN 'mood'  WHEN 'ロッカー' THEN 'mood'").replace(
      "'ライブ演奏', '銭湯');",
      "'ライブ演奏', '銭湯', 'ロッカー');",
    );
    expect(updateOf(migration0008)).toBe(expected.replace(/\s+/g, " "));
  });

  it("今の分け方（取り込みで流す文）と同じ", () => {
    expect(updateOf(migration0008)).toBe(`${TAG_CATEGORY_SEED_SQL};`.replace(/\s+/g, " "));
  });
});

describe("見出しの元（TAG_CATEGORY_SEED）", () => {
  it("同じ名前が2つの見出しに無い", () => {
    const names = TAG_CATEGORY_KEYS.flatMap((key) => TAG_CATEGORY_SEED[key]);
    expect(new Set(names).size).toBe(names.length);
  });

  it("おぢの題材の関わるタグは、どれも見出しを持つ（公衆トイレは題材に無い）", () => {
    const topics = readFileSync(join(ROOT, "app", "lib", "oji", "oji-topics.md"), "utf8");
    const rows = topics.split("\n").filter((line) => line.startsWith("| ") && !line.startsWith("| 題材") && !line.startsWith("| ---"));
    const topicNames = new Set(rows.flatMap((line) => line.split("|")[2]!.trim().split("・")));
    const seeded = new Set(TAG_CATEGORY_KEYS.flatMap((key) => TAG_CATEGORY_SEED[key]));
    expect(topicNames.size).toBe(29);
    expect([...topicNames].filter((name) => !seeded.has(name))).toEqual([]);
    // おぢの題材の 29 種と、後から足した「ロッカー」（題材に無い）
    expect(seeded.size).toBe(30);
  });
});
