// 合成データ（scripts/seed/synthetic.ts）を、移行データ（dataset.json）とそのレポート（dataset-report.json）の形で書き出す
// （specs/002-data-migration の T040、quickstart.md の 3）。取り込みの道具（pnpm migrate:import local --data）を、
// 実データなしで試すのに使う。
//
//   node scripts/seed/write-synthetic-dataset.ts [--out .migration] [--force]
//
// - 書き出し先に dataset.json か dataset-report.json が既にある（Nao の PC では実データのことがある）ときは、
//   --force が無ければ何も書かずに止まる。
// - 書き出し先は git が無視する場所だけ（.migration/ の下など）。
// - 合成データの DB の印（synthetic）ではなく、移行データとして取り込まれる（local の D1〈.migration/local-d1〉だけで試す）。

import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { assertUntrackedOutput } from "../migrate/lib/output-path.ts";
import { SYNTHETIC_DATASET, syntheticDatasetReport } from "./synthetic.ts";

const USAGE = "使い方: node scripts/seed/write-synthetic-dataset.ts [--out <ディレクトリ>] [--force]";

let values: { out?: string; force?: boolean };
try {
  ({ values } = parseArgs({ options: { out: { type: "string" }, force: { type: "boolean" } }, strict: true }));
} catch {
  console.error(USAGE);
  process.exit(2);
}

const dir = values.out ?? ".migration";
const datasetPath = join(dir, "dataset.json");
const reportPath = join(dir, "dataset-report.json");

if (!values.force && (existsSync(datasetPath) || existsSync(reportPath))) {
  console.error(`${datasetPath} か ${reportPath} が既にあるので、何も書かずに止めました（実データかもしれない）。`);
  console.error("合成データで上書きしてよいときだけ、--force を付けて流し直してください。");
  process.exit(1);
}

assertUntrackedOutput(datasetPath);
await mkdir(dir, { recursive: true, mode: 0o700 });
await writeFile(datasetPath, `${JSON.stringify(SYNTHETIC_DATASET, null, 2)}\n`, { mode: 0o600 });
await writeFile(reportPath, `${JSON.stringify(syntheticDatasetReport(), null, 2)}\n`, { mode: 0o600 });
console.log(`合成の移行データを書き出した: ${datasetPath}・${reportPath}`);
