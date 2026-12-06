// 手元の D1 をまっさらにして、マイグレーションと合成データを入れ直す（pnpm db:reset。specs/002-data-migration の research.md S-07、
// contracts/checks-and-seed.md の「合成データ」）。Node で書く（Windows の PowerShell でも動く）。
//
//   pnpm db:reset
//
// - 消すのは、.wrangler/state の下の、wrangler.jsonc の最上位（nishinari-next-local）の D1 のファイルだけ（pnpm dev・E2E と同じ D1）。
//   ほかの D1・KV などと、取り込みの道具の D1（.migration/local-d1）には触らない。
// - pnpm dev を動かしたままだと、Windows ではファイルを消せないことがある（止めてから流す）。

import { readFileSync } from "node:fs";

import { LOCAL_D1_DIR, removeLocalD1, topLevelDatabaseId } from "./lib/local-d1.ts";
import { checkStart, migrateLocal, seedLocal } from "./lib/run.ts";

checkStart(process.argv.slice(2), "使い方: pnpm db:reset（引数は受け付けません。消すのは手元の D1 だけです）");

const databaseId = topLevelDatabaseId(readFileSync("wrangler.jsonc", "utf8"));
console.log("== 手元の D1 を消す");
try {
  const removed = removeLocalD1(LOCAL_D1_DIR, databaseId);
  console.log(removed.length > 0 ? `消した: ${LOCAL_D1_DIR} の ${removed.length} 個のファイル` : "消すものは無かった（まだ作られていない）");
} catch (error) {
  const code = (error as NodeJS.ErrnoException).code;
  console.error(
    code === "EBUSY" || code === "EPERM"
      ? "手元の D1 のファイルを消せませんでした。pnpm dev や pnpm preview を止めてから、流し直してください。"
      : "手元の D1 のファイルを消せませんでした。",
  );
  process.exit(1);
}

process.exitCode = (await migrateLocal()) || (await seedLocal());
