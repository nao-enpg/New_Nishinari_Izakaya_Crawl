// 合成データを入れる文（specs/002-data-migration の research.md S-07、contracts/checks-and-seed.md の「合成データ」）。
// pnpm db:seed（scripts/seed/seed.ts）が .wrangler/tmp/seed.sql に1行に1文で書き、workerd のテスト（test/db/seed.test.ts）が
// batch() で当てる。取り込みと同じ関数（scripts/migrate/lib/import-sql.ts）で、DB の印は synthetic。
//
// 手元の D1 に入れるのは F4 の分を足した SYNTHETIC_SEED_DATASET（F2 の移行のテストが使う SYNTHETIC_DATASET は変えない）。
//
// 何も読み込まない（Node の部品も外の部品も。workerd のテストからも読むため）。

import { buildImportStatements, type SyntheticShop } from "../migrate/lib/import-sql.ts";
import {
  SYNTHETIC_SEED_DATASET,
  SYNTHETIC_SEED_EXTRAS,
  locationAgeRange,
  locationFetchedAt,
  syntheticDatasetReport,
} from "./synthetic.ts";

/** 合成データ専用の店の値。座標の取得日時は、入れる時刻（now）から決める */
export function syntheticShops(now: Date): SyntheticShop[] {
  return SYNTHETIC_SEED_EXTRAS.map((e) => ({
    izakayaId: e.izakayaId,
    placeId: e.placeId,
    hidden: e.hidden,
    location:
      e.location === null
        ? null
        : {
            lat: e.location.lat,
            lng: e.location.lng,
            fetchedAt: locationFetchedAt(e.location.age, now),
            keep: locationAgeRange(e.location.age, now),
          },
  }));
}

/** 合成データを入れる文（1つのまとまりで当てる） */
export function buildSeedStatements(now: Date): string[] {
  return buildImportStatements({
    marker: "synthetic",
    data: { dataset: SYNTHETIC_SEED_DATASET, report: syntheticDatasetReport(SYNTHETIC_SEED_DATASET) },
    synthetic: syntheticShops(now),
  });
}
