// 旧 DB の店と、テイクアウトの保存済みリストを突き合わせ、Nao が確認する表（CSV）を作る（工程計画 P2-2）。
//
//   node scripts/migrate/match-takeout.ts \
//     --legacy .migration/legacy-export \
//     --takeout "<テイクアウトの 保存済み/リスト名.csv>" \
//     --out .migration/izakaya-match.csv
//
// 表の列と見方は scripts/migrate/README.md。表に個人データは入らないが、リストのメモは出さない。

import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";

import { toCsv } from "./lib/csv.ts";
import { readLegacyTable } from "./lib/legacy-export.ts";
import { matchShops } from "./lib/match.ts";
import { parseTakeoutSavedList } from "./lib/takeout.ts";

const { values } = parseArgs({
  options: { legacy: { type: "string" }, takeout: { type: "string" }, out: { type: "string" } },
});
if (!values.legacy || !values.takeout || !values.out) {
  console.error(
    "使い方: node scripts/migrate/match-takeout.ts --legacy <書き出しのディレクトリ> --takeout <保存済みリストの CSV> --out <表の CSV>",
  );
  process.exit(2);
}

const izakayas = await readLegacyTable(values.legacy, "izakayas");
const list = parseTakeoutSavedList(await readFile(values.takeout, "utf8"));
const result = matchShops(
  izakayas.map((z) => ({ id: z.id, name: (z.name ?? "").trim(), url: z.url })),
  list.entries,
);

const header = ["status", "legacy_id", "legacy_name", "saved_index", "saved_title", "cid", "name_differs", "remarks"];
const rows = result.rows.map((r) => [
  r.status,
  r.legacyId,
  r.legacyName,
  r.savedIndex,
  r.savedTitle,
  r.cid,
  r.nameDiffers ? "yes" : "",
  r.remarks.join("; "),
]);
await mkdir(dirname(values.out), { recursive: true });
await writeFile(values.out, toCsv([header, ...rows], { bom: true }));

console.log(`保存済みリスト: ${list.entries.length} 件（列: ${list.columns.join(", ")}）`);
for (const w of list.warnings) console.log(`  ${w}`);
console.log(`旧 DB の店: ${izakayas.length} 件`);
console.log("突き合わせ");
const labels: Record<keyof typeof result.summary, string> = {
  cid: "CID で一致",
  name: "店名で一致（要確認）",
  ambiguous: "店名の候補が複数（要選択）",
  legacy_only: "旧 DB にだけある（リストから外れた店）",
  saved_only: "リストにだけある（新しい店の候補）",
};
for (const [status, n] of Object.entries(result.summary)) {
  console.log(`  ${labels[status as keyof typeof labels]}: ${n}`);
}
console.log(`  うち店名が違う（CID で一致）: ${result.rows.filter((r) => r.nameDiffers).length}`);
console.log(`\n書き出した: ${values.out}`);
