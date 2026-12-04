// Nao の PC で、旧 DB の書き出し → 保存済みリストとの突き合わせ → 移行データの作成を、まとめて行う（工程計画 P2）。
// Windows の PowerShell・Mac・Linux のどれでも、Node だけで動く（psql は要らない）。
//
//   pnpm migrate:local "<テイクアウトの 保存済み/リスト名.csv>"
//
// - 旧 DB の接続文字列は、実行中に聞く（画面にも履歴にも残らない）。
// - 出力はすべて .migration/ の下（git が無視する）。
//     .migration/legacy-export/    旧 DB の書き出し（メールアドレスを含む。人に渡さない）
//     .migration/dataset.json      移行データ（メールアドレスを含む。人に渡さない）
//     .migration/izakaya-match.csv 突き合わせの表（個人データなし。Nao が確認し、Claude に渡してよい）
// - 画面に出るのは件数・番号・店名だけ。この画面の内容は Claude に貼ってよい。

import { spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function runStep(script: string, args: string[]): void {
  // 子のプロセスには接続文字列を渡さない
  const env = { ...process.env };
  delete env.LEGACY_DATABASE_URL;
  const r = spawnSync(process.execPath, [join(root, script), ...args], { cwd: root, env, stdio: "inherit" });
  if (r.status !== 0) fail(`止まりました（${script}）`);
}

const arg = process.argv[2];
if (!arg) {
  console.error('使い方: pnpm migrate:local "<テイクアウトの保存済みリストの CSV>"');
  process.exit(2);
}
const takeout = resolve(arg);
if (!existsSync(takeout) || !statSync(takeout).isFile()) fail(`保存済みリストの CSV が見つかりません: ${arg}`);
for (const pkg of ["pg", "pg-copy-streams", "zod"]) {
  if (!existsSync(join(root, "node_modules", pkg))) fail("先に pnpm install を実行してください");
}

// pnpm install の前でも上のメッセージを出せるように、pg を使うモジュールは確かめてから読み込む
const { exportLegacyDb, formatExportResult } = await import("../legacy-db/lib/export.ts");
const { readSecret } = await import("../legacy-db/lib/secret-prompt.ts");

process.chdir(root);
const exportDir = ".migration/legacy-export";

console.log("== 1. 旧 DB から書き出す（読み取り専用）");
try {
  const url =
    process.env.LEGACY_DATABASE_URL || (await readSecret("旧 DB の接続文字列（Koyeb の postgres://…）を貼り付けて Enter（表示されません）: "));
  delete process.env.LEGACY_DATABASE_URL;
  const files = await exportLegacyDb(url, exportDir);
  console.log(formatExportResult(exportDir, files));
} catch (error) {
  // メッセージだけを出す（エラーの中身に接続文字列が入ることがあるので、オブジェクトごとは出さない）
  fail(`書き出せませんでした: ${error instanceof Error ? error.message : "不明なエラー"}`);
}

console.log("\n== 2. 保存済みリストと突き合わせる");
runStep("scripts/migrate/match-takeout.ts", [
  "--legacy",
  exportDir,
  "--takeout",
  takeout,
  "--out",
  ".migration/izakaya-match.csv",
]);

console.log("\n== 3. 移行データを作る");
runStep("scripts/migrate/build-dataset.ts", ["--legacy", exportDir, "--out", ".migration/dataset.json"]);

console.log("\n終わりました。この画面の内容と、.migration/izakaya-match.csv を Claude に渡してください。");
console.log(".migration/legacy-export/ と .migration/dataset.json にはメールアドレスが入っているので、人に渡さないでください。");
