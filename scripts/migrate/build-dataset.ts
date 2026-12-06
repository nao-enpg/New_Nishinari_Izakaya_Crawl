// 旧 DB の書き出し（scripts/legacy-db/export.ts）から、移行データ（JSON）を作る（工程計画 P2-3）。
//
//   node scripts/migrate/build-dataset.ts --legacy .migration/legacy-export --out .migration/dataset.json
//
// 出力の JSON にはメールアドレスが入るので、git が無視する場所（.migration/ の下）にだけ書く。
// 画面には件数・番号だけのレポートを出す。同じレポートを、出力の隣の dataset-report.json にも書く
// （取り込み〈pnpm migrate:import〉が、番号の記録を上げる値と突き合わせに使う。specs/002-data-migration の research.md S-04）。

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";

import { buildDataset, formatReport } from "./lib/dataset.ts";
import { readLegacyExport } from "./lib/legacy-export.ts";
import { assertUntrackedOutput } from "./lib/output-path.ts";

const { values } = parseArgs({ options: { legacy: { type: "string" }, out: { type: "string" } } });
if (!values.legacy || !values.out) {
  console.error("使い方: node scripts/migrate/build-dataset.ts --legacy <書き出しのディレクトリ> --out <JSON のパス>");
  process.exit(2);
}

assertUntrackedOutput(values.out);
const { dataset, report } = buildDataset(await readLegacyExport(values.legacy));
await mkdir(dirname(values.out), { recursive: true, mode: 0o700 });
await writeFile(values.out, `${JSON.stringify(dataset, null, 2)}\n`, { mode: 0o600 });
const reportPath = join(dirname(values.out), "dataset-report.json");
await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
console.log(formatReport(report));
console.log(`\n書き出した: ${values.out}`);
console.log(`レポート: ${reportPath}`);
