// 禁止の検査（scripts/check-forbidden.sh）のテスト（specs/002-data-migration の contracts/checks-and-seed.md、憲法 II）。
// 一時のディレクトリに app/・prisma/・migrations/ を置き、そこで検査を流す。bash が要るので Windows では流さない（CI は Linux）。

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../check-forbidden.sh", import.meta.url));

const SAFE_SCHEMA = `model Child {
  id       Int    @id @default(autoincrement())
  parentId Int
  parent   Parent @relation(fields: [parentId], references: [id], onDelete: NoAction, onUpdate: NoAction)
}
`;
const SAFE_SQL = `CREATE TABLE "Child" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    CONSTRAINT "Child_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "Parent" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);
`;
const SAFE_CODE = "export const ok = await env.DB.batch([]);\n";
// 禁止の見本。リポジトリの検査に当たらないように、文字列をつないで作る
const TX = "$" + "transaction";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function run(overrides: Record<string, string> = {}): { status: number | null; output: string } {
  const dir = mkdtempSync(join(tmpdir(), "check-forbidden-test-"));
  dirs.push(dir);
  const files: Record<string, string> = {
    "prisma/schema.prisma": SAFE_SCHEMA,
    "migrations/0001_init.sql": SAFE_SQL,
    "app/lib/sample.ts": SAFE_CODE,
    ...overrides,
  };
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(dir, dirname(path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  const r = spawnSync("bash", [SCRIPT], { cwd: dir, encoding: "utf8" });
  return { status: r.status, output: `${r.stdout}\n${r.stderr}` };
}

describe.skipIf(process.platform === "win32")("scripts/check-forbidden.sh", () => {
  it("NoAction だけで、$transaction が無ければ通る", () => {
    const r = run();
    expect(r.status).toBe(0);
    expect(r.output).toContain("forbidden patterns OK");
  });

  it.each([
    ["ON DELETE CASCADE", SAFE_SQL.replace("ON DELETE NO ACTION", "ON DELETE CASCADE")],
    ["ON DELETE SET NULL", SAFE_SQL.replace("ON DELETE NO ACTION", "ON DELETE SET NULL")],
    ["小文字の on delete cascade", SAFE_SQL.replace("ON DELETE NO ACTION", "on delete cascade")],
  ])("migrations/*.sql に %s があると失敗する", (_label, sql) => {
    const r = run({ "migrations/0002_bad.sql": sql });
    expect(r.status).toBe(1);
    expect(r.output).toContain("migrations/0002_bad.sql");
  });

  it.each([
    ["onDelete: Cascade", "onDelete: Cascade, onUpdate: NoAction"],
    ["onDelete: SetNull", "onDelete: SetNull, onUpdate: NoAction"],
    ["onDelete: Restrict", "onDelete: Restrict, onUpdate: NoAction"],
    ["onUpdate: Cascade（同じ行の onDelete は NoAction）", "onDelete: NoAction, onUpdate: Cascade"],
  ])("スキーマに %s があると失敗する", (_label, actions) => {
    const r = run({ "prisma/schema.prisma": SAFE_SCHEMA.replace("onDelete: NoAction, onUpdate: NoAction", actions) });
    expect(r.status).toBe(1);
    expect(r.output).toContain("NoAction");
  });

  it.each([
    ["対話型", `await prisma.${TX}(async (tx) => {});\n`],
    ["配列形式", `await prisma.${TX}([a, b]);\n`],
  ])("$transaction（%s）があると失敗する", (_label, code) => {
    const r = run({ "app/lib/bad.ts": code });
    expect(r.status).toBe(1);
    expect(r.output).toContain("app/lib/bad.ts");
  });
});
