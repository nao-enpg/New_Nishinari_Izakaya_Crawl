// scripts/legacy-db/export.ts が書き出した CSV を読み、型を確かめる。
// 検証に失敗したときのメッセージには、行の値（メールアドレスなど）を入れない。

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

import { csvToRecords } from "./csv.ts";

/** COPY の NULL（\N）を null にしてから検証する */
const nullable = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "\\N" ? null : v), schema.nullable());

const id = z.coerce.number().int().positive();
const text = z.string();
const timestamp = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/, "日時の形式が違う");
const bool = z.enum(["t", "f"]).transform((v) => v === "t");
const times = { created_at: timestamp, updated_at: timestamp };

export const legacySchemas = {
  izakayas: z.object({ id, name: nullable(text), description: nullable(text), url: nullable(text), ...times }),
  tags: z.object({ id, name: text, ...times }),
  izakaya_tags: z.object({ id, izakaya_id: id, tag_id: id, ...times }),
  users: z.object({ id, name: text, email: text, ...times }),
  // user_id は integer で外部キーが無い（schema.rb のとおり）
  authentications: z.object({ id, user_id: z.coerce.number().int(), provider: text, uid: text, ...times }),
  plans: z.object({
    id,
    user_id: id,
    name: nullable(text),
    public: nullable(bool),
    description: nullable(text),
    ...times,
  }),
  izakaya_plans: z.object({ id, plan_id: id, izakaya_id: id, row_order: nullable(z.coerce.number().int()), ...times }),
  favorites: z.object({ id, user_id: id, izakaya_id: id, ...times }),
  // シーケンスの最後の値（一度も使われていなければ \N）
  sequences: z.object({
    table_name: z.enum(["izakayas", "tags", "izakaya_tags", "users", "authentications", "plans", "izakaya_plans", "favorites"]),
    last_value: nullable(z.coerce.number().int()),
  }),
};

export type LegacyTable = keyof typeof legacySchemas;
export type LegacyExport = { [K in LegacyTable]: z.output<(typeof legacySchemas)[K]>[] };
export const LEGACY_TABLES = Object.keys(legacySchemas) as LegacyTable[];

/** CSV の文字列を検証して、行の配列にする */
export function parseLegacyTable<K extends LegacyTable>(table: K, csv: string): LegacyExport[K] {
  const schema = legacySchemas[table];
  return csvToRecords(csv).map((record, index) => {
    const result = schema.safeParse(record);
    if (!result.success) {
      const issues = result.error.issues.map((i) => `${i.path.join(".") || "(行)"}: ${i.message}`).join("、");
      throw new Error(`${table}.csv の ${index + 1} 件目: ${issues}`);
    }
    return result.data;
  }) as LegacyExport[K];
}

/** ディレクトリから1つのテーブルを読む */
export async function readLegacyTable<K extends LegacyTable>(dir: string, table: K): Promise<LegacyExport[K]> {
  return parseLegacyTable(table, await readFile(join(dir, `${table}.csv`), "utf8"));
}

/** ディレクトリから全部のテーブルを読む */
export async function readLegacyExport(dir: string): Promise<LegacyExport> {
  const entries = await Promise.all(LEGACY_TABLES.map(async (t) => [t, await readLegacyTable(dir, t)] as const));
  return Object.fromEntries(entries) as LegacyExport;
}
