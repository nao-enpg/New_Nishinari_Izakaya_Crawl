// マイグレーションの検査（scripts/check-migrations.ts）のテスト（specs/002-data-migration の FR-047・SC-007、
// contracts/checks-and-seed.md の「テスト」）。一時のディレクトリに置いたスキーマとマイグレーションで、検査を本当に流す。
// Prisma のエンジン（schema engine）が要るので、CI と作業環境で動く。1回の検査で Prisma を3回起こすので時間がかかる。
//
// 決まった文が働くこと（番号の記録が戻らない、参照の壊れで失敗する）は、workerd のテスト（test/db/migrations.test.ts）で確かめる。

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { REDEFINE_GUARD_HEAD, REDEFINE_GUARD_TAIL_FK, REDEFINE_GUARD_TAIL_SEQ } from "../lib/redefine-guard.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TIMEOUT = 120_000;

const DATASOURCE = `datasource db {\n  provider = "sqlite"\n}\n`;

function schema(parentName: string, onDelete = "NoAction"): string {
  return `${DATASOURCE}
model Parent {
  id       Int     @id @default(autoincrement())
  ${parentName}
  children Child[]
}

model Child {
  id       Int    @id @default(autoincrement())
  parentId Int    @map("parent_id")
  parent   Parent @relation(fields: [parentId], references: [id], onDelete: ${onDelete}, onUpdate: NoAction)
}
`;
}

const SCHEMA_V1 = schema("name     String");
// 既定値を足すと、SQLite ではテーブルの作り直しになる
const SCHEMA_V2 = schema(`name     String  @default("x")`);

function initSql(onDelete = "NO ACTION"): string {
  return `-- CreateTable
CREATE TABLE "Parent" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Child" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "parent_id" INTEGER NOT NULL,
    CONSTRAINT "Child_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "Parent" ("id") ON DELETE ${onDelete} ON UPDATE NO ACTION
);
`;
}

// SCHEMA_V1 → SCHEMA_V2 で prisma migrate diff が作る SQL（2026-12-06 に 7.10.1 で確かめた形）
const REDEFINE_SQL = `-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Parent" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL DEFAULT 'x'
);
INSERT INTO "new_Parent" ("id", "name") SELECT "id", "name" FROM "Parent";
DROP TABLE "Parent";
ALTER TABLE "new_Parent" RENAME TO "Parent";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
`;

function lines(statements: readonly string[]): string {
  return statements.map((s) => `${s}\n`).join("");
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function check(
  files: { schema: string; migrations: Record<string, string> },
  env: Record<string, string> = {},
): { status: number | null; output: string } {
  const dir = mkdtempSync(join(tmpdir(), "check-migrations-test-"));
  dirs.push(dir);
  const schemaPath = join(dir, "schema.prisma");
  const migrationsDir = join(dir, "migrations");
  writeFileSync(schemaPath, files.schema);
  mkdirSync(migrationsDir);
  for (const [name, sql] of Object.entries(files.migrations)) writeFileSync(join(migrationsDir, name), sql);

  const r = spawnSync(
    process.execPath,
    [join(ROOT, "scripts/check-migrations.ts"), "--schema", schemaPath, "--migrations", migrationsDir],
    { cwd: ROOT, env: { ...process.env, ...env }, encoding: "utf8", timeout: TIMEOUT },
  );
  return { status: r.status, output: `${r.stdout}\n${r.stderr}` };
}

const NG = (n: number) => new RegExp(`^NG ${n}\\.`, "m");
const OK = (n: number) => new RegExp(`^OK ${n}\\.`, "m");

describe("scripts/check-migrations.ts", () => {
  it(
    "正しいスキーマとマイグレーションなら、6 項目とも通って終了コード 0",
    () => {
      const r = check({ schema: SCHEMA_V1, migrations: { "0001_init.sql": initSql() } });
      for (const n of [1, 2, 3, 4, 5, 6]) expect(r.output).toMatch(OK(n));
      expect(r.status).toBe(0);
    },
    TIMEOUT,
  );

  it(
    "スキーマだけを変えると、項目 4（食い違い）で失敗し、足りない SQL を見せる",
    () => {
      const r = check({ schema: SCHEMA_V2, migrations: { "0001_init.sql": initSql() } });
      expect(r.status).toBe(1);
      expect(r.output).toMatch(NG(4));
      expect(r.output).toContain("new_Parent");
      expect(r.output).toContain("マイグレーションを足す");
      for (const n of [1, 2, 3, 5, 6]) expect(r.output).toMatch(OK(n));
    },
    TIMEOUT,
  );

  it(
    "SQL を作る道具が動かない（空の出力で正常終了する。T27）と、項目 1 と 4 で失敗する",
    () => {
      const r = check(
        { schema: SCHEMA_V1, migrations: { "0001_init.sql": initSql() } },
        { PRISMA_SCHEMA_ENGINE_BINARY: "/bin/true" },
      );
      expect(r.status).toBe(1);
      expect(r.output).toMatch(NG(1));
      expect(r.output).toMatch(NG(4));
      expect(r.output).toContain("SQL を作る道具が動いていない");
    },
    TIMEOUT,
  );

  it(
    "マイグレーションが当たらないと、項目 2 で失敗し、ファイルの名前を出す",
    () => {
      const r = check({
        schema: SCHEMA_V1,
        migrations: { "0001_init.sql": initSql(), "0002_broken.sql": "CREATE TABLE \"Parent\" (\"id\" INTEGER);\n" },
      });
      expect(r.status).toBe(1);
      expect(r.output).toMatch(NG(2));
      expect(r.output).toContain("0002_broken.sql");
    },
    TIMEOUT,
  );

  it(
    "ON DELETE CASCADE があると、項目 5（参照の動作）で失敗し、ファイルと行を出す",
    () => {
      const r = check({ schema: schema("name     String", "Cascade"), migrations: { "0001_init.sql": initSql("CASCADE") } });
      expect(r.status).toBe(1);
      expect(r.output).toMatch(NG(5));
      expect(r.output).toContain("0001_init.sql:11");
      for (const n of [1, 2, 3, 4, 6]) expect(r.output).toMatch(OK(n));
    },
    TIMEOUT,
  );

  describe("テーブルの作り直し（DROP TABLE を含むファイル）", () => {
    const v2 = (sql: string) => ({ schema: SCHEMA_V2, migrations: { "0001_init.sql": initSql(), "0002_default.sql": sql } });

    it(
      "決まった文が無いと、項目 6 で失敗し、research.md R-04 を示す",
      () => {
        const r = check(v2(REDEFINE_SQL));
        expect(r.status).toBe(1);
        expect(r.output).toMatch(NG(6));
        expect(r.output).toContain("0002_default.sql");
        expect(r.output).toContain("R-04");
        for (const n of [1, 2, 3, 4, 5]) expect(r.output).toMatch(OK(n));
      },
      TIMEOUT,
    );

    it(
      "参照の検査の文だけでは、項目 6 で失敗する",
      () => {
        const r = check(v2(REDEFINE_SQL + lines(REDEFINE_GUARD_TAIL_FK)));
        expect(r.status).toBe(1);
        expect(r.output).toMatch(NG(6));
      },
      TIMEOUT,
    );

    it(
      "番号の記録の文だけでは、項目 6 で失敗する",
      () => {
        const r = check(v2(lines(REDEFINE_GUARD_HEAD) + REDEFINE_SQL + lines(REDEFINE_GUARD_TAIL_SEQ)));
        expect(r.status).toBe(1);
        expect(r.output).toMatch(NG(6));
      },
      TIMEOUT,
    );

    it(
      "決まった文の順が違うと（参照の検査が番号の記録の文より前）、項目 6 で失敗する",
      () => {
        const sql = lines(REDEFINE_GUARD_HEAD) + REDEFINE_SQL + lines(REDEFINE_GUARD_TAIL_FK) + lines(REDEFINE_GUARD_TAIL_SEQ);
        const r = check(v2(sql));
        expect(r.status).toBe(1);
        expect(r.output).toMatch(NG(6));
      },
      TIMEOUT,
    );

    it(
      "決まった文がそろえば、6 項目とも通る",
      () => {
        const sql =
          lines(REDEFINE_GUARD_HEAD) + REDEFINE_SQL + lines(REDEFINE_GUARD_TAIL_SEQ) + lines(REDEFINE_GUARD_TAIL_FK);
        const r = check(v2(sql));
        for (const n of [1, 2, 3, 4, 5, 6]) expect(r.output).toMatch(OK(n));
        expect(r.status).toBe(0);
      },
      TIMEOUT,
    );
  });

  it("知らない引数は、使い方を出して終了コード 2", () => {
    const r = spawnSync(process.execPath, [join(ROOT, "scripts/check-migrations.ts"), "--remote"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("使い方");
  });
});
