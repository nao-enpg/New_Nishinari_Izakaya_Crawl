// 店の確認のテーブル（.migration/izakaya-places.csv）を作る・探し直す（specs/002-data-migration の contracts/izakaya-places-table.md）。
// Nao の PC（Windows の PowerShell・Mac・Linux）で、Node だけで動く。
//
//   pnpm migrate:places
//
// - 移行データ（.migration/dataset.json）の店ごとに、Google で place_id を探し、「確定」と「要確認」（理由つき）に振り分ける。
//   place_id が書いてある行・「なし」の行は探さない。もう一度動かすと、place_id が空の行だけを探し直す。
// - 新しい店の行（番号が空）は、店名と「店のリンク」（Google マップの共有のリンク）を書いておくと、同じように探す。
// - サーバー用の Places API キーを画面で聞く（表示しない・保存しない）。環境変数 PLACES_SERVER_KEY があれば、それを使う。
// - 画面に出るのは件数だけ。この画面の内容と、できたテーブル（個人データを含まない）は Claude に渡してよい。
// - テーブルを Excel で開いたままだと書けない。閉じてから動かす。
// 中身は scripts/migrate/lib/places-main.ts。

import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));

if (!existsSync(join(root, "node_modules", "zod"))) {
  console.error("先に pnpm install を実行してください");
  process.exit(1);
}

const { runPlaces } = await import("./lib/places-main.ts");
const { readSecret } = await import("../legacy-db/lib/secret-prompt.ts");

const code = await runPlaces(process.argv.slice(2), {
  cwd: root,
  env: process.env,
  print: (line) => console.log(line),
  askSecret: (question) => readSecret(question),
});
process.exit(code);
