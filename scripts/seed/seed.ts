// 手元の D1 に合成データを入れる（pnpm db:seed。specs/002-data-migration の research.md S-07、contracts/checks-and-seed.md の「合成データ」）。
//
//   pnpm db:migrate:local   # 先にマイグレーションを当てる
//   pnpm db:seed
//
// - 書く先は wrangler.jsonc の最上位（nishinari-next-local）の手元の D1 だけ（pnpm dev・E2E と同じ D1）。引数は受け付けない。
// - 2回入れても同じ結果。合成の行を消したり変えたりしていても、元の値に戻す（新しいサイトで作った行は残す）。
// - 移行データの印の DB と、印が無く行がある DB には、何も書かずに止まる。まっさらに戻すときは pnpm db:reset。

import { checkStart, seedLocal } from "./lib/run.ts";

checkStart(process.argv.slice(2), "使い方: pnpm db:seed（引数は受け付けません。書く先は手元の D1 だけです）");
process.exitCode = await seedLocal();
