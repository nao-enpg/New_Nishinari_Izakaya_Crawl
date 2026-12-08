// マイグレーションの検査（specs/002-data-migration の research.md R-03・R-04、contracts/checks-and-seed.md の項目 1〜6、
// FR-015・FR-016）。CI の check のジョブと手元で、prisma generate の後に流す。
//
//   node scripts/check-migrations.ts                                      # prisma/schema.prisma と migrations/
//   node scripts/check-migrations.ts --schema <ファイル> --migrations <ディレクトリ>   # テスト（scripts/test/check-migrations.test.ts）
//
// 1. 道具が動くか   --from-empty --to-schema の出力に CREATE TABLE がある
// 2. 一時の DB      migrations/*.sql が番号の順に node:sqlite で当たる（外部キーの強制あり、ファイルごとに1つのまとまり。D1 と同じ）
// 3. DB を読めるか  --from-config-datasource --to-empty の出力に DROP TABLE がある
// 4. 食い違い       --from-config-datasource --to-schema --exit-code が 0 で、出力に「-- This is an empty migration.」がある
// 5. 参照の動作     REFERENCES の後がすべて ON DELETE NO ACTION ON UPDATE NO ACTION
// 6. 作り直しの決まった文  DROP TABLE を含むファイルの最初の文と最後の 6 文が、scripts/lib/redefine-guard.ts の文
//
// prisma migrate diff は、道具が動かないときに空の出力で正常終了することがある（CLAUDE.md、T27）。1・3・4 のどれでも見つかる。
// 一時の DB は OS の一時のディレクトリに作り、終わったら消す。prisma.config.ts の datasource.url は、
// 環境変数 PRISMA_DIFF_DATABASE_URL でその DB を指す（接続はこの DB にだけ。staging・本番には触れない）。

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { REDEFINE_GUARD_HEAD, REDEFINE_GUARD_TAIL_FK, REDEFINE_GUARD_TAIL_SEQ } from "./lib/redefine-guard.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const USAGE = "使い方: node scripts/check-migrations.ts [--schema <ファイル>] [--migrations <ディレクトリ>]";
const EMPTY_MARK = "-- This is an empty migration.";
const SAFE_ACTIONS = /ON DELETE NO ACTION ON UPDATE NO ACTION/;

let args: { schema: string; migrations: string };
try {
  const { values } = parseArgs({
    options: { schema: { type: "string" }, migrations: { type: "string" } },
    allowPositionals: false,
    strict: true,
  });
  args = {
    schema: resolve(values.schema ?? join(ROOT, "prisma/schema.prisma")),
    migrations: resolve(values.migrations ?? join(ROOT, "migrations")),
  };
} catch {
  console.error(USAGE);
  process.exit(2);
}

const PRISMA = join(dirname(createRequire(import.meta.url).resolve("prisma/package.json")), "build/index.js");

type Result = { ok: boolean; detail: string[] };
const results: { n: number; title: string; result: Result }[] = [];
function record(n: number, title: string, result: Result): void {
  results.push({ n, title, result });
  console.log(`${result.ok ? "OK" : "NG"} ${n}. ${title}`);
  for (const line of result.detail) console.log(`   ${line}`);
}

function prisma(cliArgs: string[], databaseUrl: string): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [PRISMA, ...cliArgs], {
    cwd: ROOT,
    env: { ...process.env, PRISMA_DIFF_DATABASE_URL: databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: "1" },
    encoding: "utf8",
    shell: false,
    maxBuffer: 64 * 1024 * 1024,
  });
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

/** 道具の出力の最後の数行（設定を読んだ知らせなどを除く） */
function tail(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l && !l.startsWith("Loaded Prisma config"))
    .slice(-5);
}

const files = readdirSync(args.migrations)
  .filter((f) => f.endsWith(".sql"))
  .sort();
const sqlOf = new Map(files.map((f) => [f, readFileSync(join(args.migrations, f), "utf8")]));

const workDir = mkdtempSync(join(tmpdir(), "check-migrations-"));
const dbPath = join(workDir, "check.db");
const databaseUrl = `file:${dbPath.replaceAll("\\", "/")}`;

try {
  // 1. 道具が動くか
  {
    const r = prisma(["migrate", "diff", "--from-empty", "--to-schema", args.schema, "--script"], databaseUrl);
    const ok = r.status === 0 && /CREATE TABLE/.test(r.stdout);
    record(1, "道具が動くか（--from-empty の SQL に CREATE TABLE がある）", {
      ok,
      detail: ok
        ? []
        : [
            "SQL を作る道具が動いていない（T27）。prisma generate の後か、PRISMA_SCHEMA_ENGINE_BINARY を付けていないかを確かめる",
            ...tail(r.stderr),
          ],
    });
  }

  // 2. 一時の DB にマイグレーションを当てる
  let applied = false;
  {
    const db = new DatabaseSync(dbPath);
    const detail: string[] = [];
    try {
      db.exec("PRAGMA foreign_keys = ON");
      for (const f of files) {
        try {
          db.exec("BEGIN");
          db.exec(sqlOf.get(f) ?? "");
          db.exec("COMMIT");
        } catch (error) {
          if (db.isTransaction) db.exec("ROLLBACK");
          detail.push(`${f} が当たらない: ${error instanceof Error ? error.message : String(error)}`);
          break;
        }
      }
    } finally {
      db.close();
    }
    applied = detail.length === 0;
    record(2, `一時の DB にマイグレーションを当てる（${files.length} 個）`, { ok: applied, detail });
  }

  // 3. DB を読めるか
  {
    if (!applied) {
      record(3, "一時の DB を読めるか", { ok: false, detail: ["項目 2 が通らないので確かめられない"] });
    } else {
      const r = prisma(["migrate", "diff", "--from-config-datasource", "--to-empty", "--script"], databaseUrl);
      const ok = r.status === 0 && /DROP TABLE/.test(r.stdout);
      record(3, "一時の DB を読めるか（--to-empty の SQL に DROP TABLE がある）", {
        ok,
        detail: ok ? [] : ["一時の DB を読めていない（prisma.config.ts の datasource.url と PRISMA_DIFF_DATABASE_URL）", ...tail(r.stderr)],
      });
    }
  }

  // 4. スキーマとマイグレーションの食い違い
  {
    if (!applied) {
      record(4, "スキーマとマイグレーションの食い違い", { ok: false, detail: ["項目 2 が通らないので確かめられない"] });
    } else {
      const r = prisma(
        ["migrate", "diff", "--from-config-datasource", "--to-schema", args.schema, "--script", "--exit-code"],
        databaseUrl,
      );
      let detail: string[] = [];
      const ok = r.status === 0 && r.stdout.includes(EMPTY_MARK);
      if (r.status === 2) {
        detail = [
          "スキーマに、マイグレーションに無い変更がある。prisma migrate diff で SQL を作り、マイグレーションを足す（CLAUDE.md）。足りない SQL:",
          ...r.stdout.split("\n").filter((l) => l.trim() !== ""),
        ];
      } else if (r.status === 0 && !ok) {
        detail = ["空の出力で正常終了した。SQL を作る道具が動いていない（T27）"];
      } else if (!ok) {
        detail = [`道具が失敗した（終了コード ${r.status ?? "なし"}）`, ...tail(r.stderr)];
      }
      record(4, "スキーマとマイグレーションの食い違いが無い", { ok, detail });
    }
  }

  // 5. 参照の動作
  {
    const detail: string[] = [];
    for (const [f, sql] of sqlOf) {
      sql.split("\n").forEach((line, i) => {
        const at = line.search(/\bREFERENCES\b/i);
        if (at >= 0 && !SAFE_ACTIONS.test(line.slice(at))) detail.push(`${f}:${i + 1} の参照が ON DELETE NO ACTION ON UPDATE NO ACTION でない`);
      });
    }
    if (detail.length > 0) detail.push("連鎖削除などは使わない（憲法 II、research.md S-01）。スキーマの関係を onDelete: NoAction, onUpdate: NoAction にする");
    record(5, "参照の動作がすべて NO ACTION", { ok: detail.length === 0, detail });
  }

  // 6. 作り直しの決まった文
  {
    const tailGuard = [...REDEFINE_GUARD_TAIL_SEQ, ...REDEFINE_GUARD_TAIL_FK];
    const detail: string[] = [];
    for (const [f, sql] of sqlOf) {
      const lines = sql.split("\n");
      const dropAt = lines.findIndex((l) => /\bDROP\s+TABLE\b/i.test(l));
      if (dropAt < 0) continue;
      const statements = lines.map((l) => l.trim()).filter((l) => l !== "" && !l.startsWith("--"));
      const headOk = REDEFINE_GUARD_HEAD.every((s, i) => statements[i] === s);
      const last = statements.slice(-tailGuard.length);
      const tailOk = last.length === tailGuard.length && tailGuard.every((s, i) => last[i] === s);
      if (!headOk || !tailOk) {
        detail.push(
          `${f}:${dropAt + 1} に DROP TABLE があるが、${!headOk ? "最初の文" : ""}${!headOk && !tailOk ? "と" : ""}${!tailOk ? "最後の 6 文" : ""}が決まった文でない`,
        );
      }
    }
    if (detail.length > 0) {
      detail.push(
        "テーブルを作り直すマイグレーションには、scripts/lib/redefine-guard.ts の決まった文を前と後ろに写す（specs/002-data-migration/research.md R-04）",
      );
    }
    record(6, "テーブルの作り直しに決まった文がある", { ok: detail.length === 0, detail });
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.result.ok).map((r) => r.n);
if (failed.length > 0) {
  console.log(`\nマイグレーションの検査: 外れた項目 ${failed.join("・")}（直し方は上の各行と specs/002-data-migration/research.md R-03・R-04）`);
  process.exit(1);
}
console.log("\nマイグレーションの検査: 6 項目とも通った");
