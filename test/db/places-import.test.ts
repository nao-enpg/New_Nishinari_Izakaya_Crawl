// 店の確認のテーブルの取り込みの結合テスト（specs/002-data-migration の spec の US2 の受け入れシナリオ 3・4・7・8、SC-002、
// FR-025・FR-050、research.md R-05 の 5・R-13 の「店の確認のテーブルの取り込み」）。
// 合成データを取り込んだ D1 に、テーブル（取り込みに渡す形 PlacesSheet）から作った文を batch() で当てる。
// place_id はすべて合成の値（synthetic-place-…）。
// F12（specs/012-place-sheet-tags の spec の US1〜US3・US5、SC-001・SC-004・SC-005、research.md R-12）の旧番号の行のタグ・紹介文と
// tags.csv の取り込みも、同じ形で確かめる。

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { fromLegacyTimestamp, toDbDateTime } from "../../app/lib/db-datetime";
import type { Dataset, DatasetReport } from "../../scripts/migrate/lib/dataset-types.ts";
import { buildImportStatements } from "../../scripts/migrate/lib/import-sql.ts";
import {
  PLACES_VERIFY_QUERIES,
  PREVIEW_QUERIES,
  parsePlacesRows,
  parsePreviewRows,
  placesVerifyQueries,
  previewBaseFromDataset,
  previewPlaces,
  verifyPlaces,
  type PreviewBase,
} from "../../scripts/migrate/lib/import-verify.ts";
import type { PlacesSheet } from "../../scripts/migrate/lib/places-sheet.ts";
import { SYNTHETIC_DATASET } from "../../scripts/seed/synthetic.ts";

const NEXT_IDS: DatasetReport["nextIds"] = { users: 4, izakayas: 9, tags: 6, plans: 5, planItems: 7, favorites: 3 };
const ALL_TABLES = ["tags", "izakayas", "users", "plans", "izakaya_tags", "plan_items", "favorites", "db_meta", "sqlite_sequence"];
const SHOP_IDS = SYNTHETIC_DATASET.izakayas.map((s) => s.id);

const T1 = new Date("2026-12-06T01:00:00.000Z");
const T2 = new Date("2026-12-07T01:00:00.000Z");
const T3 = new Date("2026-12-08T01:00:00.000Z");

const pid = (n: number) => `synthetic-place-${String(n).padStart(4, "0")}`;

function dataset(): Dataset {
  return structuredClone(SYNTHETIC_DATASET);
}

type Shop = PlacesSheet["shops"][number];
type NewShop = PlacesSheet["newShops"][number];

/** 全部の旧番号の店の行（既定は place_id を店の番号から決め、非表示なし） */
function shops(overrides: Record<number, Partial<Shop>> = {}): Shop[] {
  return SHOP_IDS.map((id, i) => ({ id, line: i + 2, decided: true, placeId: pid(id), hidden: false, ...overrides[id] }));
}

function newShop(overrides: Partial<NewShop> = {}): NewShop {
  return { line: 20, placeId: pid(100), name: "架空酒場 新店", description: "合成の紹介文です。", hidden: false, tags: ["立ち飲み", "安い"], ...overrides };
}

async function apply(statements: string[]): Promise<void> {
  await env.DB.batch(statements.map((s) => env.DB.prepare(s)));
}

async function importData(): Promise<void> {
  await apply(buildImportStatements({ marker: "migration", data: { dataset: dataset(), report: { nextIds: NEXT_IDS } } }));
}

async function importPlaces(sheet: PlacesSheet, now = T1, options: { hideMissing?: boolean } = {}): Promise<void> {
  await apply(buildImportStatements({ marker: "migration", places: { sheet, now, ...(options.hideMissing ? { hideMissing: true } : {}) } }));
}

async function dump(): Promise<Record<string, unknown[]>> {
  const results = await env.DB.batch(ALL_TABLES.map((t) => env.DB.prepare(`SELECT * FROM "${t}" ORDER BY 1, 2`)));
  return Object.fromEntries(ALL_TABLES.map((t, i) => [t, results[i]!.results]));
}

async function rows<T>(sql: string): Promise<T[]> {
  return (await env.DB.prepare(sql).all<T>()).results;
}

type ShopRow = { id: number; place_id: string | null; sheet_place_id: string | null; hidden: number };

async function shopRows(): Promise<ShopRow[]> {
  return rows('SELECT "id", "place_id", "sheet_place_id", "hidden" FROM "izakayas" ORDER BY "id"');
}

async function shop(id: number): Promise<Record<string, unknown>> {
  return (await rows<Record<string, unknown>>(`SELECT * FROM "izakayas" WHERE "id" = ${id}`))[0]!;
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
});

describe("旧番号の店の place_id と非表示（シナリオ 3・7）", () => {
  it("決めた店に place_id が付き、「なし」の店と未定の店は付かない。非表示の印が付く。更新日時は変えない", async () => {
    await importData();
    await importPlaces({
      shops: shops({ 2: { placeId: null }, 4: { decided: false, placeId: null }, 5: { hidden: true } }),
      newShops: [],
    });
    expect(await shopRows()).toEqual(
      SHOP_IDS.map((id) => ({
        id,
        place_id: id === 2 || id === 4 ? null : pid(id),
        sheet_place_id: id === 2 || id === 4 ? null : pid(id),
        hidden: id === 5 ? 1 : 0,
      })),
    );
    expect(await rows('SELECT "id", "updated_at" FROM "izakayas" ORDER BY "id"')).toEqual(
      SYNTHETIC_DATASET.izakayas.map((s) => ({ id: s.id, updated_at: fromLegacyTimestamp(s.updatedAt) })),
    );
  });

  it("非表示の印を外すと、印が消える。未定にした店の place_id は変わらない", async () => {
    await importData();
    await importPlaces({ shops: shops({ 5: { hidden: true } }), newShops: [] });
    await importPlaces({ shops: shops({ 1: { decided: false, placeId: null } }), newShops: [] });
    expect((await shop(5)).hidden).toBe(0);
    expect(await shop(1)).toMatchObject({ place_id: pid(1), sheet_place_id: pid(1) });
  });

  it("place_id を選び直すと、座標・取得日時・問い合わせ日時・確認の結果が消える（前の店の座標を残さない）。選び直さなければ残る", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [] });
    // 定期の処理が座標と確認の結果を書いた
    const fetched = toDbDateTime(T1);
    await env.DB.prepare(
      `UPDATE "izakayas" SET "lat" = 34.6461, "lng" = 135.4987, "location_fetched_at" = '${fetched}', "location_checked_at" = '${fetched}', "place_id_status" = 'not_found' WHERE "id" IN (1, 2)`,
    ).run();
    await importPlaces({ shops: shops({ 1: { placeId: pid(91) } }), newShops: [] });
    expect(await shop(1)).toMatchObject({
      place_id: pid(91),
      sheet_place_id: pid(91),
      lat: null,
      lng: null,
      location_fetched_at: null,
      location_checked_at: null,
      place_id_status: null,
    });
    expect(await shop(2)).toMatchObject({ place_id: pid(2), lat: 34.6461, lng: 135.4987, location_fetched_at: fetched, place_id_status: "not_found" });
  });

  it("「なし」に選び直すと、place_id と座標が消える", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [] });
    await env.DB.prepare(`UPDATE "izakayas" SET "lat" = 34.6, "lng" = 135.5, "location_fetched_at" = '${toDbDateTime(T1)}' WHERE "id" = 1`).run();
    await importPlaces({ shops: shops({ 1: { placeId: null } }), newShops: [] });
    expect(await shop(1)).toMatchObject({ place_id: null, sheet_place_id: null, lat: null, lng: null, location_fetched_at: null });
  });

  it("2つの店の place_id の入れ替えが通る", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [] });
    await importPlaces({ shops: shops({ 1: { placeId: pid(2) }, 2: { placeId: pid(1) } }), newShops: [] });
    expect(await shop(1)).toMatchObject({ place_id: pid(2), sheet_place_id: pid(2) });
    expect(await shop(2)).toMatchObject({ place_id: pid(1), sheet_place_id: pid(1) });
  });
});

describe("新しい店（シナリオ 8、FR-050）", () => {
  it("旧番号の続きの番号と、表示順の続きで載る。紹介文とタグも入る。作成日時と更新日時は取り込みの時刻", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [newShop()] });
    const created = await shop(NEXT_IDS.izakayas);
    expect(created).toMatchObject({
      name: "架空酒場 新店",
      description: "合成の紹介文です。",
      sort_order: 9,
      hidden: 0,
      place_id: pid(100),
      sheet_place_id: pid(100),
      lat: null,
      location_fetched_at: null,
      place_id_status: null,
      created_at: toDbDateTime(T1),
      updated_at: toDbDateTime(T1),
    });
    expect(await rows(`SELECT "tag_id" FROM "izakaya_tags" WHERE "izakaya_id" = ${NEXT_IDS.izakayas} ORDER BY "tag_id"`)).toEqual([
      { tag_id: 1 },
      { tag_id: 2 },
    ]);
  });

  it("同じテーブルで2回続けて取り込むと、店は増えず、2回目で値が変わる行が 0 件（新しい店の更新日時も変わらない。SC-002）", async () => {
    await importData();
    const sheet: PlacesSheet = { shops: shops({ 4: { hidden: true }, 7: { placeId: null } }), newShops: [newShop(), newShop({ line: 21, placeId: pid(101), name: "架空酒場 新店2", description: null, tags: [] })] };
    await importPlaces(sheet, T1);
    const first = await dump();
    await importPlaces(sheet, T2);
    expect(await dump()).toEqual(first);
    expect((await rows<{ n: number }>('SELECT count(*) AS "n" FROM "izakayas"'))[0]!.n).toBe(SHOP_IDS.length + 2);
  });

  it("店名・紹介文・非表示が変わったときだけ、更新日時を取り込みの時刻にする。タグの組はテーブルのとおりにそろえる", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [newShop()] }, T1);
    await importPlaces({ shops: shops(), newShops: [newShop({ description: "合成の紹介文を直した。", tags: ["ホルモン", "安い"] })] }, T2);
    const id = NEXT_IDS.izakayas;
    expect(await shop(id)).toMatchObject({ description: "合成の紹介文を直した。", created_at: toDbDateTime(T1), updated_at: toDbDateTime(T2) });
    expect(await rows(`SELECT "tag_id" FROM "izakaya_tags" WHERE "izakaya_id" = ${id} ORDER BY "tag_id"`)).toEqual([{ tag_id: 2 }, { tag_id: 5 }]);
    // 旧 DB の店の組は消さない
    expect(await rows('SELECT count(*) AS "n" FROM "izakaya_tags" WHERE "izakaya_id" <> 9')).toEqual([{ n: SYNTHETIC_DATASET.izakayaTags.length }]);
    await importPlaces({ shops: shops(), newShops: [newShop({ description: "合成の紹介文を直した。", tags: ["ホルモン", "安い"], hidden: true })] }, T3);
    expect(await shop(id)).toMatchObject({ hidden: 1, updated_at: toDbDateTime(T3) });
  });

  it("新しい店の place_id を直すと、--hide-missing のときだけ、直した ID の店が新しく載り、前の店は消さずに非表示になる", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [newShop()] }, T1);
    // 旅程表に入っていても壊れない
    await env.DB.prepare(`INSERT INTO "plan_items" ("plan_id", "izakaya_id", "position", "created_at", "updated_at") VALUES (1, 9, 3, '${toDbDateTime(T1)}', '${toDbDateTime(T1)}')`).run();
    // --hide-missing が無ければ、前の店（表示中）がテーブルに無いので止まり、何も書かれない
    const before = await dump();
    await expect(importPlaces({ shops: shops(), newShops: [newShop({ placeId: pid(102) })] }, T2)).rejects.toThrow(
      /CHECK constraint failed: .*visible_shops_not_in_table/,
    );
    expect(await dump()).toEqual(before);
    await importPlaces({ shops: shops(), newShops: [newShop({ placeId: pid(102) })] }, T2, { hideMissing: true });
    expect((await shopRows()).filter((r) => r.id >= 9)).toEqual([
      { id: 9, place_id: pid(100), sheet_place_id: pid(100), hidden: 1 },
      { id: 10, place_id: pid(102), sheet_place_id: pid(102), hidden: 0 },
    ]);
  });
});

describe("定期の処理が place_id を置き換えた後の取り込み直し（research.md S-05）", () => {
  it("同じテーブルを取り込んでも古い ID に戻らず、新しい店も増えない", async () => {
    await importData();
    const sheet: PlacesSheet = { shops: shops(), newShops: [newShop()] };
    await importPlaces(sheet, T1);
    // 定期の処理が place_id だけを新しい ID に置き換えた
    await env.DB.prepare(`UPDATE "izakayas" SET "place_id" = '${pid(201)}' WHERE "id" = 1`).run();
    await env.DB.prepare(`UPDATE "izakayas" SET "place_id" = '${pid(300)}' WHERE "id" = 9`).run();
    const before = await dump();
    await importPlaces(sheet, T2);
    expect(await dump()).toEqual(before);
    expect(await shop(1)).toMatchObject({ place_id: pid(201), sheet_place_id: pid(1) });
    expect(await shop(9)).toMatchObject({ place_id: pid(300), sheet_place_id: pid(100) });
  });
});

describe("テーブルに無くなった店（レビューの MEDIUM-1）", () => {
  it("表示中の店がテーブルに無いと止まり、何も書かれない（一部だけのテーブルで、店がまとめて非表示にならない）", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [] });
    const before = await dump();
    await expect(importPlaces({ shops: shops().filter((s) => s.id <= 3), newShops: [] }, T2)).rejects.toThrow(
      /CHECK constraint failed: .*visible_shops_not_in_table/,
    );
    expect(await dump()).toEqual(before);
  });

  it("--hide-missing のときは、テーブルに番号が無い旧番号の店も非表示にする（消さない。更新日時は変えない）", async () => {
    await importData();
    await importPlaces({ shops: shops().filter((s) => s.id !== 8), newShops: [] }, T1, { hideMissing: true });
    expect(await shop(8)).toMatchObject({ hidden: 1, updated_at: fromLegacyTimestamp(SYNTHETIC_DATASET.izakayas.at(-1)!.updatedAt) });
  });

  it("テーブルに無い店が既に非表示なら、--hide-missing が無くても止まらない（同じテーブルの取り込み直し）", async () => {
    await importData();
    const sheet: PlacesSheet = { shops: shops().filter((s) => s.id !== 8), newShops: [] };
    await importPlaces(sheet, T1, { hideMissing: true });
    const before = await dump();
    await importPlaces(sheet, T2);
    expect(await dump()).toEqual(before);
  });

  it("--data --places でも、移行データの店がテーブルに無いと止まる（何も書かれない）", async () => {
    const before = await dump();
    await expect(
      apply(
        buildImportStatements({
          marker: "migration",
          data: { dataset: dataset(), report: { nextIds: NEXT_IDS } },
          places: { sheet: { shops: shops().filter((s) => s.id !== 8), newShops: [] }, now: T1 },
        }),
      ),
    ).rejects.toThrow(/CHECK constraint failed: .*visible_shops_not_in_table/);
    expect(await dump()).toEqual(before);
  });
});

describe("止まるとき（何も書かれない）", () => {
  async function expectStops(sheet: PlacesSheet, guard: string, options: { hideMissing?: boolean } = {}): Promise<void> {
    const before = await dump();
    await expect(importPlaces(sheet, T2, options)).rejects.toThrow(new RegExp(`CHECK constraint failed: .*${guard}`));
    expect(await dump()).toEqual(before);
  }

  it("選び直した place_id を、ほかの店がもう持っている（定期の処理が置き換えた ID を含む）", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [newShop()] });
    // 定期の処理が店 2 の place_id を置き換えた
    await env.DB.prepare(`UPDATE "izakayas" SET "place_id" = '${pid(202)}' WHERE "id" = 2`).run();
    await expectStops({ shops: shops({ 1: { placeId: pid(202) } }), newShops: [newShop()] }, "place_id_taken_by_other_shop");
    // テーブルから消した新しい店（非表示になる店）の ID も
    await expectStops({ shops: shops({ 1: { placeId: pid(100) } }), newShops: [] }, "place_id_taken_by_other_shop", { hideMissing: true });
  });

  it("新しい店の place_id が、既にある店の ID と同じ", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [] });
    await env.DB.prepare(`UPDATE "izakayas" SET "place_id" = '${pid(201)}' WHERE "id" = 1`).run();
    await expectStops({ shops: shops(), newShops: [newShop({ placeId: pid(201) })] }, "new_shop_place_id_taken");
  });

  it("テーブルの旧番号の店が DB に無い", async () => {
    await importData();
    await expectStops({ shops: [...shops(), { id: 99, line: 30, decided: false, placeId: null, hidden: false }], newShops: [] }, "shops_missing_for_table");
  });

  it("移行データを取り込む前の DB（印が無い）と、合成データの DB", async () => {
    // タグの検査に先に当たらないように、タグの無い新しい店にする
    await expectStops({ shops: [], newShops: [newShop({ tags: [] })] }, "db_not_migrated");
    await env.DB.prepare(`INSERT INTO "db_meta" ("key", "value") VALUES ('dataset', 'synthetic')`).run();
    await expectStops({ shops: [], newShops: [newShop({ tags: [] })] }, "db_not_migrated");
  });

  it("知らないタグの名前と、同じ名前のタグが2つ（移行データが無くても DB のタグと比べる）", async () => {
    await importData();
    await expectStops({ shops: shops(), newShops: [newShop({ tags: ["存在しないタグ"] })] }, "unknown_tag_names");
    await env.DB.prepare(`INSERT INTO "tags" ("name", "sort_order", "created_at", "updated_at") VALUES ('安い', 6, '${toDbDateTime(T1)}', '${toDbDateTime(T1)}')`).run();
    await expectStops({ shops: shops(), newShops: [newShop({ tags: ["安い"] })] }, "tag_name_not_unique");
  });
});

describe("--data --places（T17 と P7）", () => {
  it("空の DB に、移行データとテーブルを1つのまとまりで当てられる", async () => {
    await apply(
      buildImportStatements({
        marker: "migration",
        data: { dataset: dataset(), report: { nextIds: NEXT_IDS } },
        places: { sheet: { shops: shops({ 8: { hidden: true } }), newShops: [newShop()] }, now: T1 },
      }),
    );
    expect(await shopRows()).toEqual([
      ...SHOP_IDS.map((id) => ({ id, place_id: pid(id), sheet_place_id: pid(id), hidden: id === 8 ? 1 : 0 })),
      { id: 9, place_id: pid(100), sheet_place_id: pid(100), hidden: 0 },
    ]);
    expect(await rows(`SELECT "value" FROM "db_meta" WHERE "key" = 'dataset'`)).toEqual([{ value: "migration" }]);
    for (const t of ["_import_guard", "_data_keys", "_sheet", "_sheet_new", "_sheet_tags"]) {
      expect(await rows(`SELECT "name" FROM "sqlite_master" WHERE "name" = '${t}'`)).toEqual([]);
    }
  });
});

describe("突き合わせ（T052）", () => {
  it("取り込んだ後の DB に突き合わせの問い合わせを流すと、すべて一致。テーブルに無くなった店と、確認で問題のある店の番号が出る", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [newShop()] }, T1);
    const sheet: PlacesSheet = { shops: shops({ 2: { placeId: null }, 4: { decided: false, placeId: null } }).filter((s) => s.id !== 8), newShops: [newShop({ placeId: pid(102) })] };
    await importPlaces(sheet, T2, { hideMissing: true });
    await env.DB.prepare(`UPDATE "izakayas" SET "place_id_status" = 'not_found' WHERE "id" = 5`).run();
    const results = await env.DB.batch(PLACES_VERIFY_QUERIES.map((q) => env.DB.prepare(q.sql)));
    const r = verifyPlaces({ sheet, snapshot: parsePlacesRows(results.map((x) => x.results)) });
    expect(r.ok).toBe(true);
    expect(r.disappeared).toEqual([8, 9]);
    expect(r.problemShops).toEqual([5]);
  });
});

// ---- F12: 旧番号の行のタグ・紹介文と tags.csv（specs/012-place-sheet-tags） ----

type Pair = { izakaya_id: number; tag_id: number };

async function pairsOf(id: number): Promise<number[]> {
  return (await rows<Pair>(`SELECT "tag_id" FROM "izakaya_tags" WHERE "izakaya_id" = ${id} ORDER BY "tag_id"`)).map((r) => r.tag_id);
}

async function updatedAts(): Promise<unknown[]> {
  return rows('SELECT "id", "updated_at" FROM "izakayas" ORDER BY "id"');
}

describe("F12 US1: 旧番号の店のタグをテーブルで直す（spec の US1 の受け入れシナリオ）", () => {
  async function expectStopsF12(sheet: PlacesSheet, guard: string): Promise<void> {
    const before = await dump();
    await expect(importPlaces(sheet, T2)).rejects.toThrow(new RegExp(`CHECK constraint failed: .*${guard}`));
    expect(await dump()).toEqual(before);
  }

  it("1・2・3: 書いた店はそのとおりにそろえ（足りない組を足し、無い組を外す）、空の店は変えず、「なし」の店は全部外す。店の更新日時は変えない", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [] }, T1);
    const before = await updatedAts();
    await importPlaces(
      {
        shops: shops({ 1: { tags: { kind: "set", names: ["安い", "朝から"] } }, 6: { tags: { kind: "set", names: [] } } }),
        newShops: [],
      },
      T2,
    );
    expect(await pairsOf(1)).toEqual([2, 3]);
    expect(await pairsOf(4)).toEqual([3, 4, 5]);
    expect(await pairsOf(2)).toEqual([2]);
    expect(await pairsOf(6)).toEqual([]);
    expect(await updatedAts()).toEqual(before);
  });

  it("4: 知らないタグの名前を書いた旧番号の行があると止まり、タグも組も変わらない", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [] }, T1);
    await expectStopsF12({ shops: shops({ 1: { tags: { kind: "set", names: ["安い", "存在しないタグ"] } } }), newShops: [] }, "unknown_tag_names");
  });

  it("同じ名前のタグが DB に2つあると、旧番号の行でも止まる", async () => {
    await importData();
    await env.DB.prepare(`INSERT INTO "tags" ("name", "sort_order", "created_at", "updated_at") VALUES ('安い', 6, '${toDbDateTime(T1)}', '${toDbDateTime(T1)}')`).run();
    await expectStopsF12({ shops: shops({ 4: { tags: { kind: "set", names: ["安い"] } } }), newShops: [] }, "tag_name_not_unique");
  });

  it("5: 同じテーブルで2回流すと、2回目で変わる組が 0 件（SC-001）", async () => {
    await importData();
    const sheet: PlacesSheet = {
      shops: shops({ 1: { tags: { kind: "set", names: ["ホルモン"] } }, 4: { tags: { kind: "set", names: [] } } }),
      newShops: [newShop()],
    };
    await importPlaces(sheet, T1);
    const first = await dump();
    await importPlaces(sheet, T2);
    expect(await dump()).toEqual(first);
  });

  it("6: 新しい店の行のタグは今のまま（テーブルのとおり）", async () => {
    await importData();
    await importPlaces({ shops: shops({ 1: { tags: { kind: "set", names: ["カラオケ"] } } }), newShops: [newShop({ tags: ["ホルモン"] })] }, T1);
    expect(await pairsOf(NEXT_IDS.izakayas)).toEqual([5]);
    expect(await pairsOf(1)).toEqual([4]);
  });

  it("旧番号の行の欄が全部「変えない」のテーブルの結果は、F12 の前（欄の無い形）と同じ（SC-004）", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [newShop()] }, T1);
    const legacy = await dump();
    await env.DB.batch(
      ["izakaya_reviews", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) => env.DB.prepare(`DELETE FROM "${t}"`)),
    );
    await importData();
    const keep = shops().map((s) => ({ ...s, tags: { kind: "keep" as const }, description: { kind: "keep" as const } }));
    await importPlaces({ shops: keep, newShops: [newShop()], tagsToAdd: [] }, T1);
    expect(await dump()).toEqual(legacy);
  });
});

describe("F12 US2: tags.csv のタグを足す（spec の US2 の受け入れシナリオ）", () => {
  type TagRow = { id: number; name: string; sort_order: number; created_at: string; updated_at: string };
  const tagRows = () => rows<TagRow>('SELECT "id", "name", "sort_order", "created_at", "updated_at" FROM "tags" ORDER BY "id"');
  const added = (...names: string[]) => names.map((name, i) => ({ line: i + 2, name }));

  it("1・2・5: 無い名前だけを、ファイルの順に表示順の最後へ足し、同じ取り込みで旧番号の行と新しい店の行に付く。ある名前の名前と表示順は変わらない", async () => {
    await importData();
    const before = await tagRows();
    await importPlaces(
      {
        shops: shops({ 1: { tags: { kind: "set", names: ["安い", "合成の新タグ2"] } } }),
        newShops: [newShop({ tags: ["合成の新タグ1"] })],
        tagsToAdd: added("合成の新タグ1", "安い", "合成の新タグ2"),
      },
      T1,
    );
    const after = await tagRows();
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.slice(before.length)).toEqual([
      { id: 6, name: "合成の新タグ1", sort_order: 6, created_at: toDbDateTime(T1), updated_at: toDbDateTime(T1) },
      { id: 7, name: "合成の新タグ2", sort_order: 7, created_at: toDbDateTime(T1), updated_at: toDbDateTime(T1) },
    ]);
    expect(await pairsOf(1)).toEqual([2, 7]);
    expect(await pairsOf(NEXT_IDS.izakayas)).toEqual([6]);
  });

  it("5・6: 2回目で足されるタグが 0 件。ファイルから名前を消しても DB のタグは消えない", async () => {
    await importData();
    const sheet: PlacesSheet = { shops: shops(), newShops: [], tagsToAdd: added("合成の新タグ1") };
    await importPlaces(sheet, T1);
    const first = await dump();
    await importPlaces(sheet, T2);
    expect(await dump()).toEqual(first);
    await importPlaces({ shops: shops(), newShops: [] }, T3);
    expect((await tagRows()).map((t) => t.name)).toContain("合成の新タグ1");
  });

  it("足したタグの番号は今の番号の続き（消した番号を使わない）", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [], tagsToAdd: added("合成の新タグ1") }, T1);
    await env.DB.prepare(`DELETE FROM "tags" WHERE "id" = 6`).run();
    await importPlaces({ shops: shops(), newShops: [], tagsToAdd: added("合成の新タグ2") }, T2);
    expect((await tagRows()).at(-1)).toMatchObject({ id: 7, name: "合成の新タグ2", sort_order: 6 });
  });

  it("店の行のどれかで止まるとき、足したタグも残らない（巻き戻し）", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [] }, T1);
    const before = await dump();
    await expect(
      importPlaces(
        {
          shops: shops({ 1: { tags: { kind: "set", names: ["合成の新タグ1", "存在しないタグ"] } } }),
          newShops: [],
          tagsToAdd: added("合成の新タグ1"),
        },
        T2,
      ),
    ).rejects.toThrow(/CHECK constraint failed: .*unknown_tag_names/);
    expect(await dump()).toEqual(before);
  });

  it("--data --places を空の DB に当てると、移行データのタグの後に足される", async () => {
    await apply(
      buildImportStatements({
        marker: "migration",
        data: { dataset: dataset(), report: { nextIds: NEXT_IDS } },
        places: {
          sheet: { shops: shops({ 4: { tags: { kind: "set", names: ["合成の新タグ1", "カラオケ"] } } }), newShops: [], tagsToAdd: added("合成の新タグ1") },
          now: T1,
        },
      }),
    );
    expect((await tagRows()).map((t) => [t.id, t.name, t.sort_order])).toEqual([
      ...SYNTHETIC_DATASET.tags.map((t) => [t.id, t.name, t.sortOrder]),
      [NEXT_IDS.tags, "合成の新タグ1", 6],
    ]);
    expect(await pairsOf(4)).toEqual([4, NEXT_IDS.tags]);
    for (const t of ["_tags_new", "_sheet_old_tags"]) {
      expect(await rows(`SELECT "name" FROM "sqlite_master" WHERE "name" = '${t}'`)).toEqual([]);
    }
  });
});

describe("F12 US3: 旧番号の店の紹介文をテーブルで直す（spec の US3 の受け入れシナリオ）", () => {
  const desc = (value: string | null) => ({ description: { kind: "set" as const, value } });

  it("1・2: 書き換えた店は紹介文と更新日時（取り込みの時刻）が変わり、空の店は変わらない", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [] }, T1);
    const before = await shop(4);
    await importPlaces({ shops: shops({ 1: desc("合成の直した紹介文\n2行目") }), newShops: [] }, T2);
    expect(await shop(1)).toMatchObject({ description: "合成の直した紹介文\n2行目", updated_at: toDbDateTime(T2) });
    expect(await shop(4)).toEqual(before);
  });

  it("3: DB が CRLF でテーブルが LF・前後に全角の空白があっても、そろえた値が同じなら紹介文も更新日時も変わらない", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [] }, T1);
    await env.DB.prepare(`UPDATE "izakayas" SET "description" = '\u3000合成の紹介文' || char(13) || char(10) || '2行目 ' WHERE "id" = 1`).run();
    const before = await shop(1);
    await importPlaces({ shops: shops({ 1: desc("合成の紹介文\n2行目") }), newShops: [] }, T2);
    expect(await shop(1)).toEqual(before);
  });

  it("4: 「なし」は紹介文を消し（NULL）、更新日時を取り込みの時刻にする（S-01）", async () => {
    await importData();
    await importPlaces({ shops: shops({ 1: desc(null) }), newShops: [] }, T2);
    expect(await shop(1)).toMatchObject({ description: null, updated_at: toDbDateTime(T2) });
  });

  it("DB の紹介文が空文字・空白だけの店に「なし」を書いても、紹介文も更新日時も変わらない（空と NULL を同じに扱う）", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [] }, T1);
    await env.DB.prepare(`UPDATE "izakayas" SET "description" = '' WHERE "id" = 1`).run();
    await env.DB.prepare(`UPDATE "izakayas" SET "description" = ' ' || char(13) || char(10) || '\u3000' WHERE "id" = 4`).run();
    const [a, b, c] = [await shop(1), await shop(4), await shop(2)];
    await importPlaces({ shops: shops({ 1: desc(null), 2: desc(null), 4: desc(null) }), newShops: [] }, T2);
    expect([await shop(1), await shop(4), await shop(2)]).toEqual([a, b, c]);
  });

  it("2回目で変わる紹介文と更新日時が 0 件（SC-001）", async () => {
    await importData();
    const sheet: PlacesSheet = { shops: shops({ 1: desc("合成の直した紹介文"), 4: desc(null) }), newShops: [] };
    await importPlaces(sheet, T1);
    const first = await dump();
    await importPlaces(sheet, T2);
    expect(await dump()).toEqual(first);
  });

  it("紹介文を書いた後に、同じ移行データで --data を流しても上書きされない（F2 の S-04）", async () => {
    await importData();
    await importPlaces({ shops: shops({ 1: desc("合成の直した紹介文") }), newShops: [] }, T2);
    await importData();
    expect(await shop(1)).toMatchObject({ description: "合成の直した紹介文", updated_at: toDbDateTime(T2) });
  });
});

describe("F12 US5: 見込みの数と行の番号が、実際の変化と一致する（SC-005）", () => {
  const read = async () => parsePreviewRows((await env.DB.batch(PREVIEW_QUERIES.map((q) => env.DB.prepare(q.sql)))).map((x) => x.results));

  /** 取り込みの前と後の、実際の変化（足した組・外した組・タグの変わった店・紹介文の変わった店） */
  function changesBetween(before: PreviewBase, after: PreviewBase) {
    const key = (p: { izakayaId: number; tagId: number }) => `${p.izakayaId}:${p.tagId}`;
    const beforePairs = new Set(before.izakayaTags.map(key));
    const afterPairs = new Set(after.izakayaTags.map(key));
    const addedPairs = [...afterPairs].filter((p) => !beforePairs.has(p));
    const removedPairs = [...beforePairs].filter((p) => !afterPairs.has(p));
    const changedTagShops = [...new Set([...addedPairs, ...removedPairs].map((p) => Number(p.split(":")[0])))].sort((a, b) => a - b);
    const changedDescriptions = after.shops.filter((s) => s.description !== before.shops.find((b) => b.id === s.id)!.description).map((s) => s.id);
    return { addedPairs, removedPairs, changedTagShops, changedDescriptions };
  }

  /** 突き合わせの問い合わせを、取り込んだ後の DB に流して比べる */
  async function verifyAfter(sheet: PlacesSheet) {
    const queries = placesVerifyQueries(sheet);
    const results = await env.DB.batch(queries.map((q) => env.DB.prepare(q.sql)));
    return verifyPlaces({ sheet, snapshot: parsePlacesRows(results.map((x) => x.results), queries) });
  }

  it("同じ DB とテーブルと tags.csv で、見込みの問い合わせから出した数と行の番号が、その後に取り込んだときの変化と同じ", async () => {
    await importData();
    await importPlaces({ shops: shops(), newShops: [] }, T1);
    await env.DB.prepare(`UPDATE "izakayas" SET "description" = '' WHERE "id" = 7`).run();
    const sheet: PlacesSheet = {
      shops: shops({
        1: { tags: { kind: "set", names: ["安い", "立ち飲み"] }, description: { kind: "set", value: "合成の直した紹介文" } },
        2: { tags: { kind: "set", names: ["ホルモン", "合成の新タグ"] } },
        4: { tags: { kind: "set", names: [] }, description: { kind: "set", value: null } },
        6: { description: { kind: "set", value: SYNTHETIC_DATASET.izakayas.find((s) => s.id === 6)!.description } },
        7: { description: { kind: "set", value: null } },
      }),
      newShops: [],
      tagsToAdd: [
        { line: 2, name: "合成の新タグ" },
        { line: 3, name: "ホルモン" },
      ],
    };
    const before = await read();
    const preview = previewPlaces({ sheet, base: before });

    await importPlaces(sheet, T2);
    const after = await read();
    const { addedPairs, removedPairs, changedTagShops, changedDescriptions } = changesBetween(before, after);
    const updated = (await rows<{ id: number }>(`SELECT "id" FROM "izakayas" WHERE "updated_at" = '${toDbDateTime(T2)}' ORDER BY "id"`)).map((r) => r.id);

    expect(preview.tagsFile).toEqual({ names: 2, add: after.tags.length - before.tags.length });
    expect(preview.tags.addPairs).toBe(addedPairs.length);
    expect(preview.tags.removePairs).toBe(removedPairs.length);
    expect(preview.tags.rows.map((r) => r.id)).toEqual(changedTagShops);
    expect(preview.tags.changed).toBe(changedTagShops.length);
    expect(preview.descriptions.rows.map((r) => r.id)).toEqual(changedDescriptions);
    expect(preview.descriptions.rows.map((r) => r.id)).toEqual(updated);
    expect(preview).toMatchObject({ tags: { changed: 2, cleared: 1 }, descriptions: { changed: 2, cleared: 1 } });

    // 取り込みの後の突き合わせも、旧番号の店のタグ・紹介文と tags.csv がすべて一致する（レビューの軽微）
    const verified = await verifyAfter(sheet);
    expect(verified.ok).toBe(true);
    expect(verified.items.map((i) => [i.label, i.expected, i.found, i.ok])).toEqual([
      ["旧番号の店（place_id・非表示）", SHOP_IDS.length, SHOP_IDS.length, true],
      ["新しい店（非表示）", 0, 0, true],
      ["旧番号の店のタグ", 3, 3, true],
      ["旧番号の店の紹介文", 4, 4, true],
    ]);
    expect(verified.tagsFile).toEqual({ names: 2, found: 2, mismatch: [], ok: true });
  });

  it("--data --places を空の DB に当てるとき、移行データと比べた見込み（previewBaseFromDataset）の数と行の番号が、実際の変化と同じ（レビューの軽微）", async () => {
    const d = dataset();
    const sheet: PlacesSheet = {
      shops: shops({
        1: { tags: { kind: "set", names: ["安い", "立ち飲み"] }, description: { kind: "set", value: "合成の直した紹介文" } },
        2: { tags: { kind: "set", names: ["ホルモン", "合成の新タグ"] }, description: { kind: "set", value: null } },
        4: { tags: { kind: "set", names: [] }, description: { kind: "set", value: null } },
        6: { description: { kind: "set", value: d.izakayas.find((s) => s.id === 6)!.description } },
        7: { tags: { kind: "set", names: ["カラオケ"] } },
      }),
      newShops: [],
      tagsToAdd: [
        { line: 2, name: "合成の新タグ" },
        { line: 3, name: "ホルモン" },
      ],
    };
    const base = previewBaseFromDataset(d);
    const preview = previewPlaces({ sheet, base });

    await apply(buildImportStatements({ marker: "migration", data: { dataset: d, report: { nextIds: NEXT_IDS } }, places: { sheet, now: T1 } }));
    const after = await read();
    const { addedPairs, removedPairs, changedTagShops, changedDescriptions } = changesBetween(base, after);
    const updated = (await rows<{ id: number }>(`SELECT "id" FROM "izakayas" WHERE "updated_at" = '${toDbDateTime(T1)}' ORDER BY "id"`)).map((r) => r.id);

    expect(preview.tagsFile).toEqual({ names: 2, add: after.tags.length - base.tags.length });
    expect(preview.tags.addPairs).toBe(addedPairs.length);
    expect(preview.tags.removePairs).toBe(removedPairs.length);
    expect(preview.tags.rows.map((r) => r.id)).toEqual(changedTagShops);
    expect(preview.tags.changed).toBe(changedTagShops.length);
    expect(preview.descriptions.rows.map((r) => r.id)).toEqual(changedDescriptions);
    expect(preview.descriptions.rows.map((r) => r.id)).toEqual(updated);
    expect(preview).toMatchObject({
      tagsFile: { names: 2, add: 1 },
      tags: { changed: 3, cleared: 1, addPairs: 3, removePairs: 4 },
      descriptions: { changed: 2, cleared: 1 },
    });
    expect((await verifyAfter(sheet)).ok).toBe(true);
  });
});
