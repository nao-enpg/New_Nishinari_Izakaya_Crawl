// 取り込みの SQL のファイルを、本物の wrangler（d1 execute --local --file）に当てるテスト（レビューの LOW-2。
// specs/002-data-migration の research.md S-02・R-05、contracts/migrate-import.md の「テスト」）。
//
// workerd のテスト（test/db/import.test.ts）は文を batch() で当てるので、wrangler がファイルを読んで分ける・消すところ
// （4.171 の trimSqlQuery が BEGIN TRANSACTION と COMMIT; を文字列の中でも消す。T040）は通らない。ここでは、
// 引用符・;・--・/* */・改行（CRLF）・絵文字・BEGIN TRANSACTION・COMMIT; を含む合成の値を、実際の流れと同じに
// ファイルにして当て、読み戻した値が同じことを確かめる。
// 置き場所は一時のディレクトリ（.migration/local-d1 も pnpm dev の D1 も使わない）。wrangler を3回起こすので、時間がかかる。

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { fromLegacyTimestamp } from "../../../app/lib/db-datetime.ts";
import { SYNTHETIC_DATASET } from "../../seed/synthetic.ts";
import type { Dataset } from "../lib/dataset-types.ts";
import { buildImportStatements, toSqlFile } from "../lib/import-sql.ts";
import type { PlacesSheet } from "../lib/places-sheet.ts";
import { childEnv, parseJsonResults, runWrangler } from "../lib/wrangler.ts";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const CONFIG = join(ROOT, "wrangler.jsonc");

/** 文の区切りやコメントに見える並び・wrangler が消す並び・改行・絵文字を含む合成の値 */
const TRICKY = {
  shopName: `架空酒場 O'Brien; DROP TABLE "tags"; --`,
  shopDescription: "1行目\r\n2行目 /* コメント */ -- 終わり\nBEGIN TRANSACTION; COMMIT; 🍺",
  userName: "合成ユーザー 'quote' 😀 COMMIT;",
  planName: "begin transaction\ncommit;",
  // 改行の無い値（改行で分ける書き方を通らない）。wrangler はファイルに BEGIN TRANSACTION（大文字）があると、最初の
  // 「BEGIN TRANSACTION;」と「COMMIT;」を文字列の中でも消し、2つ目の BEGIN TRANSACTION があれば止まる
  planDescription: "BEGIN TRANSACTION; /* 閉じないコメント",
  tagName: `タグ -- ; ' "`,
  newShopName: "架空酒場 新店 ;-- /* BEGIN TRANSACTION; COMMIT;",
  newShopDescription: "Commit;\r\nBegin Transaction 🍶 '' ''",
};

function trickyDataset(): Dataset {
  const d = structuredClone(SYNTHETIC_DATASET);
  d.izakayas[0]!.name = TRICKY.shopName;
  d.izakayas[0]!.description = TRICKY.shopDescription;
  d.users[0]!.name = TRICKY.userName;
  d.plans[0]!.name = TRICKY.planName;
  d.plans[0]!.description = TRICKY.planDescription;
  d.tags[0]!.name = TRICKY.tagName;
  return d;
}

function trickySheet(d: Dataset): PlacesSheet {
  return {
    shops: d.izakayas.map((s, i) => ({ id: s.id, line: i + 2, decided: true, placeId: `synthetic-place-${String(s.id).padStart(4, "0")}`, hidden: false })),
    newShops: [
      {
        line: 30,
        placeId: "synthetic-place-0100",
        name: TRICKY.newShopName,
        description: TRICKY.newShopDescription,
        hidden: false,
        tags: [TRICKY.tagName],
      },
    ],
  };
}

let dir: string;
let env: NodeJS.ProcessEnv;

async function wrangler(args: string[], logName: string) {
  return runWrangler(args, { env, logDir: join(dir, "logs"), logName, cwd: ROOT });
}

function local(): string[] {
  return ["--config", CONFIG, "--local", "--persist-to", join(dir, "d1")];
}

async function query(sql: string): Promise<unknown[]> {
  const r = await wrangler(["d1", "execute", "DB", ...local(), "--yes", "--json", "--command", sql], "query");
  expect(r.code, r.stderr).toBe(0);
  return parseJsonResults(r.stdout)[0]!;
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "wrangler-file-test-"));
  env = { ...childEnv(process.env), WRANGLER_LOG_PATH: join(dir, "wrangler-logs") };
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("本物の wrangler d1 execute --local --file", () => {
  it(
    "文の区切り・コメント・wrangler が消す並びに見える値も、改行・絵文字も、そのまま入る（1つのファイルで --data --places）",
    async () => {
      const migrated = await wrangler(["d1", "migrations", "apply", "DB", ...local(), "-y"], "migrations");
      expect(migrated.code, migrated.stderr).toBe(0);

      const d = trickyDataset();
      const statements = buildImportStatements({
        marker: "migration",
        data: { dataset: d, report: { nextIds: { users: 4, izakayas: 9, tags: 6, plans: 5, planItems: 7, favorites: 3 } } },
        places: { sheet: trickySheet(d), now: new Date("2026-12-06T03:04:05.678Z") },
      });
      const file = join(dir, "import.sql");
      writeFileSync(file, toSqlFile(statements));
      const applied = await wrangler(["d1", "execute", "DB", ...local(), "--yes", "--file", file], "import");
      expect(applied.code, applied.stderr).toBe(0);

      expect(await query(`SELECT "name", "description" FROM "izakayas" WHERE "id" = ${d.izakayas[0]!.id}`)).toEqual([
        { name: TRICKY.shopName, description: TRICKY.shopDescription },
      ]);
      expect(await query(`SELECT "name" FROM "users" WHERE "id" = ${d.users[0]!.id}`)).toEqual([{ name: TRICKY.userName }]);
      expect(await query(`SELECT "name", "description" FROM "plans" WHERE "id" = ${d.plans[0]!.id}`)).toEqual([
        { name: TRICKY.planName, description: TRICKY.planDescription },
      ]);
      expect(await query(`SELECT "name", "created_at" FROM "tags" WHERE "id" = ${d.tags[0]!.id}`)).toEqual([
        { name: TRICKY.tagName, created_at: fromLegacyTimestamp(d.tags[0]!.createdAt) },
      ]);
      // テーブルの新しい店（タグの名前は、変わった名前の DB のタグと比べて組になる）
      expect(await query(`SELECT "id", "name", "description" FROM "izakayas" WHERE "sheet_place_id" = 'synthetic-place-0100'`)).toEqual([
        { id: 9, name: TRICKY.newShopName, description: TRICKY.newShopDescription },
      ]);
      expect(await query(`SELECT "tag_id" FROM "izakaya_tags" WHERE "izakaya_id" = 9`)).toEqual([{ tag_id: d.tags[0]!.id }]);
      // 件数と、一時のテーブルが残っていないこと
      expect(await query(`SELECT count(*) AS "n" FROM "izakayas"`)).toEqual([{ n: d.izakayas.length + 1 }]);
      const temps = ["_import_guard", "_data_keys", "_sheet", "_sheet_new", "_sheet_tags"].map((t) => `'${t}'`).join(", ");
      expect(await query(`SELECT "name" FROM "sqlite_master" WHERE "name" IN (${temps})`)).toEqual([]);
    },
    180_000,
  );
});
