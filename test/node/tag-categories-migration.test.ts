// タグの見出しのマイグレーション（差分台帳 C-054）。マイグレーションの見出しを入れる文が、取り込みで流す文
// （app/lib/tag-categories.ts の TAG_CATEGORY_SEED_SQL）と同じであること、おぢの題材の 30 種がもれなく見出しを持つことを確かめる。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { TAG_CATEGORY_KEYS, TAG_CATEGORY_SEED, TAG_CATEGORY_SEED_SQL } from "../../app/lib/tag-categories.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const migration = readFileSync(join(ROOT, "migrations", "0006_tag_categories.sql"), "utf8");

describe("0006_tag_categories.sql", () => {
  it("列を足すだけで、テーブルを作り直さない", () => {
    expect(migration).toContain('ALTER TABLE "tags" ADD COLUMN "category" TEXT;');
    expect(migration).not.toMatch(/DROP TABLE/);
  });

  it("見出しを入れる文が、取り込みで流す文と同じ", () => {
    expect(migration).toContain(`${TAG_CATEGORY_SEED_SQL};`);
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
    expect(seeded.size).toBe(29);
  });
});
