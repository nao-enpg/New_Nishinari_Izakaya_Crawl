// F12 の前の取り込みの SQL の基準（import-sql-baseline.json）を作った入力（specs/012-place-sheet-tags の tasks.md の T001、
// research.md R-03・R-12、SC-004）。値はすべて合成のもの。
//
// import-sql-baseline.json は、F12 のコードを変える前（1dbfbe5）の buildImportStatements に、この入力を渡した出力を、
// 次の1行で書いたもの（リポジトリの根で。作り直さない。作り直すと基準の意味が無くなる）:
//   node --input-type=module -e "import { BASELINE_INPUTS } from './scripts/migrate/test/fixtures/import-sql-baseline-input.ts'; import { buildImportStatements } from './scripts/migrate/lib/import-sql.ts'; import { writeFileSync } from 'node:fs'; writeFileSync('scripts/migrate/test/fixtures/import-sql-baseline.json', JSON.stringify(Object.fromEntries(Object.entries(BASELINE_INPUTS).map(([k, v]) => [k, buildImportStatements(v)])), null, 2) + '\n');"
// テスト（import-sql.test.ts の「F12 の前と同じ文」）は、旧番号の行の欄が全部「変えない」で tags.csv の名前が無いとき、
// 今の buildImportStatements の出力がこの基準と文字どおり同じことを確かめる。

import { SYNTHETIC_DATASET } from "../../../seed/synthetic.ts";
import type { ImportInput } from "../../lib/import-sql.ts";
import type { PlacesSheet } from "../../lib/places-sheet.ts";

const NOW = new Date("2026-12-06T03:04:05.678Z");
const NEXT_IDS = { users: 4, izakayas: 9, tags: 6, plans: 5, planItems: 7, favorites: 3 };

/** 旧番号の行（place_id を決めた・なし・未定・非表示）と、新しい店の行（紹介文に改行と '、タグ 2つ・タグ無し）を含む合成のテーブル */
function sheet(): PlacesSheet {
  return {
    shops: [
      { id: 1, line: 2, decided: true, placeId: "synthetic-place-0001", hidden: false },
      { id: 2, line: 3, decided: true, placeId: null, hidden: true },
      { id: 4, line: 4, decided: false, placeId: null, hidden: false },
      { id: 5, line: 5, decided: true, placeId: "synthetic-place-0005", hidden: false },
      { id: 6, line: 6, decided: true, placeId: "synthetic-place-0006", hidden: false },
      { id: 7, line: 7, decided: false, placeId: null, hidden: false },
      { id: 8, line: 8, decided: true, placeId: "synthetic-place-0008", hidden: true },
    ],
    newShops: [
      { line: 9, placeId: "synthetic-place-0100", name: "架空酒場 O'Brien", description: "1行目\n2行目", hidden: false, tags: ["立ち飲み", "安い"] },
      { line: 10, placeId: "synthetic-place-0101", name: "架空酒場 新店2", description: null, hidden: true, tags: [] },
    ],
  };
}

/** 基準の入力（--places だけと、--data --places） */
export const BASELINE_INPUTS: Record<"places" | "dataPlaces", ImportInput> = {
  places: { marker: "migration", places: { sheet: sheet(), now: NOW } },
  dataPlaces: {
    marker: "migration",
    data: { dataset: structuredClone(SYNTHETIC_DATASET), report: { nextIds: NEXT_IDS } },
    places: { sheet: sheet(), now: NOW },
  },
};
