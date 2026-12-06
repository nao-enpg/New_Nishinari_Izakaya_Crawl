// 移行データ（と店の確認のテーブル）を D1 に取り込む（specs/002-data-migration の contracts/migrate-import.md）。
// Nao の PC（Windows の PowerShell・Mac・Linux）で、Node だけで動く。
//
//   pnpm migrate:import local --data                 手元で試す D1（.migration/local-d1）に取り込む
//   pnpm migrate:import staging --data               staging の D1 に取り込む（対象の名前を打ち直す）
//   pnpm migrate:import staging --check              何も書かずに確かめる
//   pnpm migrate:import staging --data --rehearse-failure   失敗の練習（T17 の最初に1回）
//
// - staging・production では、Cloudflare の API トークン（D1 の編集だけ）とアカウント ID を画面で聞く（表示しない・保存しない）。
//   環境変数 CLOUDFLARE_API_TOKEN・CLOUDFLARE_ACCOUNT_ID があれば、それを使う。どちらも wrangler にだけ渡す。
// - 画面に出るのは件数・番号・合否・理由だけ。この画面の内容は Claude に貼ってよい。
// - wrangler の出力は .migration/logs/ に残す（名前などの値が入りうるので、人に渡さない）。
// 中身は scripts/migrate/lib/import-main.ts。

import { existsSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));

for (const pkg of ["wrangler", "zod"]) {
  if (!existsSync(join(root, "node_modules", pkg))) {
    console.error("先に pnpm install を実行してください");
    process.exit(1);
  }
}

const { runImport } = await import("./lib/import-main.ts");
const { WRANGLER_LOG_DIR, runWrangler } = await import("./lib/wrangler.ts");
const { readSecret } = await import("../legacy-db/lib/secret-prompt.ts");

const code = await runImport(process.argv.slice(2), {
  cwd: root,
  env: process.env,
  print: (line) => console.log(line),
  ask: async (question) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return await rl.question(question);
    } finally {
      rl.close();
    }
  },
  askSecret: (question) => readSecret(question),
  runWrangler: (args, { env, logName }) => runWrangler(args, { env, logName, logDir: join(root, WRANGLER_LOG_DIR), cwd: root }),
});
process.exit(code);
