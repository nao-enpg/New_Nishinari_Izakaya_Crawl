// 旧 DB から移行用の CSV を書き出す（工程計画 P2-1）。読み取り専用（export.sql）。Node だけで動く。
//
//   node scripts/legacy-db/export.ts .migration/legacy-export
//
// - 接続文字列は、環境変数 LEGACY_DATABASE_URL があればそれを使い、無ければ実行中に聞く（画面に出ない）。
// - 出力にはメールアドレスが入る。出力先がこのリポジトリの中なら、git が無視する場所（.migration/ の下）に限る。
// - 画面には、書き出したファイル名と件数だけを出す（行の値は出さない）。
// - ふだんは scripts/migrate/run-local.ts（pnpm migrate:local）から使う。

import { relative, resolve } from "node:path";

import { exportLegacyDb, formatExportResult } from "./lib/export.ts";
import { readSecret } from "./lib/secret-prompt.ts";

const out = process.argv[2];
if (!out) {
  console.error("使い方: node scripts/legacy-db/export.ts <出力先のディレクトリ>");
  process.exit(2);
}

try {
  const url =
    process.env.LEGACY_DATABASE_URL || (await readSecret("旧 DB の接続文字列（postgres://…）を貼り付けて Enter（表示されません）: "));
  delete process.env.LEGACY_DATABASE_URL;
  const files = await exportLegacyDb(url, out);
  console.log(formatExportResult(relative(process.cwd(), resolve(out)) || ".", files));
} catch (error) {
  // メッセージだけを出す（エラーの中身に接続文字列が入ることがあるので、オブジェクトごとは出さない）
  console.error(`書き出せませんでした: ${error instanceof Error ? error.message : "不明なエラー"}`);
  process.exit(1);
}
