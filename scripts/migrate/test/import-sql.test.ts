// 取り込みの SQL を作る関数（scripts/migrate/lib/import-sql.ts）のテスト（specs/002-data-migration の research.md R-05、
// contracts/migrate-import.md の「テスト」）。文を D1 に当てた結果は workerd のテスト（test/db/import.test.ts）で確かめる。
// F12（specs/012-place-sheet-tags の data-model.md の 4、research.md R-03）の旧番号の行のタグ・紹介文と tags.csv の文も確かめる。

import { describe, expect, it } from "vitest";

import { TAG_CATEGORY_SEED_SQL } from "../../../app/lib/tag-categories.ts";
import { SYNTHETIC_DATASET } from "../../seed/synthetic.ts";
import type { Dataset } from "../lib/dataset.ts";
import { DATA_GUARDS, PLACES_GUARDS, SYNTHETIC_GUARDS, buildImportStatements, sqlInt, sqlString, toSqlFile, type SyntheticShop } from "../lib/import-sql.ts";
import type { PlacesSheet } from "../lib/places-sheet.ts";
import baseline from "./fixtures/import-sql-baseline.json" with { type: "json" };
import { BASELINE_INPUTS } from "./fixtures/import-sql-baseline-input.ts";

const NEXT_IDS = { users: 4, izakayas: 9, tags: 6, plans: 5, planItems: 7, favorites: 3 };

function clone(): Dataset {
  return structuredClone(SYNTHETIC_DATASET);
}

function build(dataset: Dataset = clone(), nextIds = NEXT_IDS, extra: { rehearseFailure?: boolean } = {}) {
  return buildImportStatements({ marker: "migration", data: { dataset, report: { nextIds } }, ...extra });
}

const indexOf = (statements: string[], pattern: RegExp) => statements.findIndex((s) => pattern.test(s));

describe("文字列と数の書き方", () => {
  it("' を '' にし、改行は char() でつなぐ（1行に1文のため）", () => {
    expect(sqlString("居酒屋")).toBe("'居酒屋'");
    expect(sqlString("O'Brien")).toBe("'O''Brien'");
    expect(sqlString("1行目\n2行目")).toBe("('1行目' || char(10) || '2行目')");
    expect(sqlString("a\r\nb")).toBe("('a' || char(13) || char(10) || 'b')");
    expect(sqlString("")).toBe("''");
  });

  it("; と -- と絵文字は、そのまま文字列の中に入る", () => {
    expect(sqlString("安い; 旨い -- 🍶")).toBe("'安い; 旨い -- 🍶'");
  });

  it("BEGIN TRANSACTION と COMMIT; の並びは、文字列を分けて書く（wrangler が --local の --file から文字列の中でも消すため。T040 で確かめた）", () => {
    expect(sqlString("BEGIN TRANSACTION; COMMIT; -- END")).toBe("('BEGIN TRANSACTIO' || 'N; COMMIT' || '; -- END')");
    expect(sqlString("begin transaction\ncommit;")).toBe("('begin transactio' || 'n' || char(10) || 'commit' || ';')");
    for (const value of ["BEGIN TRANSACTION;", "x COMMIT; y", "Begin Transaction"]) {
      const sql = sqlString(value);
      expect(sql).not.toMatch(/BEGIN TRANSACTION|COMMIT;/i);
    }
  });

  it("NUL の文字を含む値は、値を出さずに止める", () => {
    expect(() => sqlString("a\u0000b")).toThrow(/^NUL の文字を含む値$/);
  });

  it("数は整数だけ", () => {
    expect(sqlInt(12)).toBe("12");
    expect(sqlInt(0)).toBe("0");
    expect(() => sqlInt(1.5)).toThrow(/^整数でない値$/);
    expect(() => sqlInt(Number.NaN)).toThrow(/^整数でない値$/);
    expect(() => sqlInt(2 ** 60)).toThrow(/^整数でない値$/);
  });
});

describe("文の形", () => {
  it("1行に1文（文の中に改行が無い）。ファイルは文ごとに ; と改行で終わる", () => {
    const dataset = clone();
    dataset.izakayas[0]!.description = "1行目\n2行目; -- '引用'";
    const statements = build(dataset);
    for (const s of statements) expect(s).not.toMatch(/[\r\n]/);
    const file = toSqlFile(statements);
    expect(file.split("\n").filter(Boolean)).toHaveLength(statements.length);
    expect(file.endsWith(";\n")).toBe(true);
  });

  it("文の順: 検査 → 番号の記録を上げる文 → タグ → 店 → ユーザー → 旅程表 → 店とタグの組 → 旅程表の店 → お気に入り → 印 → 片付け", () => {
    const s = build(clone(), { ...NEXT_IDS, tags: 21 });
    const order = [
      indexOf(s, /^CREATE TABLE "_import_guard"/),
      indexOf(s, /^INSERT INTO "_import_guard"/),
      indexOf(s, /^(UPDATE|INSERT INTO) "sqlite_sequence"/),
      indexOf(s, /^INSERT INTO "tags"/),
      indexOf(s, /^INSERT INTO "izakayas"/),
      indexOf(s, /^INSERT INTO "users"/),
      indexOf(s, /^INSERT INTO "plans"/),
      indexOf(s, /^INSERT INTO "izakaya_tags"/),
      indexOf(s, /^INSERT INTO "plan_items"/),
      indexOf(s, /^INSERT INTO "favorites"/),
      indexOf(s, /^INSERT INTO "db_meta"/),
      indexOf(s, /^DROP TABLE "_import_guard"/),
    ];
    for (const i of order) expect(i).toBeGreaterThanOrEqual(0);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(s.at(-1)).toBe('DROP TABLE "_import_guard"');
  });

  it("すべての旧番号の行が、1行に1つの文で入る", () => {
    const s = build();
    expect(s.filter((x) => x.startsWith('INSERT INTO "tags"'))).toHaveLength(SYNTHETIC_DATASET.tags.length);
    expect(s.filter((x) => x.startsWith('INSERT INTO "izakayas"'))).toHaveLength(SYNTHETIC_DATASET.izakayas.length);
    expect(s.filter((x) => x.startsWith('INSERT INTO "users"'))).toHaveLength(SYNTHETIC_DATASET.users.length);
    expect(s.filter((x) => x.startsWith('INSERT INTO "plans"'))).toHaveLength(SYNTHETIC_DATASET.plans.length);
    expect(s.filter((x) => x.startsWith('INSERT INTO "plan_items"'))).toHaveLength(SYNTHETIC_DATASET.planItems.length);
    expect(s.filter((x) => x.startsWith('INSERT INTO "favorites"'))).toHaveLength(SYNTHETIC_DATASET.favorites.length);
  });
});

describe("--data の検査（_import_guard）", () => {
  it("移行データの検査の列は4つ。列ごとに CHECK (列 = 0) で、列の名前が失敗の理由になる", () => {
    expect(DATA_GUARDS).toEqual([
      "ids_collide_with_new_rows",
      "deleted_rows_would_revive",
      "db_has_rows_without_marker",
      "db_is_synthetic",
    ]);
    const create = build().find((x) => x.startsWith('CREATE TABLE "_import_guard"'))!;
    for (const name of DATA_GUARDS) expect(create).toContain(`CONSTRAINT "${name}" CHECK ("${name}" = 0)`);
  });

  it("合成データ（db:seed）は、ぶつかりと生き返りの検査を外し、移行データの DB で止まる", () => {
    const s = buildImportStatements({ marker: "synthetic", data: { dataset: clone(), report: { nextIds: NEXT_IDS } } });
    const create = s.find((x) => x.startsWith('CREATE TABLE "_import_guard"'))!;
    expect(create).not.toContain("ids_collide_with_new_rows");
    expect(create).not.toContain("deleted_rows_would_revive");
    expect(create).toContain('CONSTRAINT "db_has_rows_without_marker"');
    expect(create).toContain('CONSTRAINT "db_is_migration"');
    expect(s.find((x) => x.startsWith('INSERT INTO "db_meta"'))).toContain("'synthetic'");
  });
});

describe("番号の記録を上げる文（research.md S-04）", () => {
  it("レポートの振り始めが旧番号の最大値の次より大きいテーブルだけ、行を入れる文より前で上げる。記録の行が無ければ INSERT", () => {
    const s = build();
    const seq = s.filter((x) => /^(UPDATE|INSERT INTO) "sqlite_sequence"/.test(x));
    // タグ（最大 5、振り始め 6）は上げない。店（最大 8、振り始め 9）も上げない。ユーザー（最大 3、振り始め 4）も上げない
    // 旅程表（最大 4、振り始め 5）も上げない。旅程表の店（最大 6、振り始め 7）・お気に入り（最大 2、振り始め 3）も上げない
    expect(seq).toEqual([]);

    const raised = build(clone(), { ...NEXT_IDS, tags: 21, planItems: 40 });
    const isSeq = (x: string) => /^(UPDATE|INSERT INTO) "sqlite_sequence"/.test(x);
    const tagSeq = raised.filter((x) => isSeq(x) && x.includes("'tags'"));
    expect(tagSeq).toEqual([
      `UPDATE "sqlite_sequence" SET "seq" = 20 WHERE "name" = 'tags' AND "seq" < 20`,
      `INSERT INTO "sqlite_sequence" ("name", "seq") SELECT 'tags', 20 WHERE NOT EXISTS (SELECT 1 FROM "sqlite_sequence" WHERE "name" = 'tags')`,
    ]);
    expect(raised.some((x) => isSeq(x) && x.includes("'plan_items', 39"))).toBe(true);
    const lastSeq = Math.max(...raised.flatMap((x, i) => (isSeq(x) ? [i] : [])));
    expect(lastSeq).toBeLessThan(indexOf(raised, /^INSERT INTO "tags"/));
  });
});

describe("旧番号の行の upsert", () => {
  it("更新は、DB の updated_at が移行データより新しくない行だけ（新しいサイトで変えた行を上書きしない）", () => {
    for (const table of ["tags", "izakayas", "users", "plans", "plan_items"]) {
      const stmt = build().find((x) => x.startsWith(`INSERT INTO "${table}"`))!;
      expect(stmt).toContain('ON CONFLICT ("id") DO UPDATE SET');
      expect(stmt).toMatch(new RegExp(`WHERE "${table}"\\."updated_at" <= excluded\\."updated_at"$`));
    }
  });

  it("店の SET に、座標・place_id・sheet_place_id・非表示・表示順が無い（表示順は最初に入れるときだけ旧番号）", () => {
    const stmt = build().find((x) => x.startsWith('INSERT INTO "izakayas"'))!;
    const set = stmt.slice(stmt.indexOf("DO UPDATE SET"));
    for (const col of ["lat", "lng", "location_fetched_at", "location_checked_at", "place_id", "sheet_place_id", "place_id_status", "hidden", "sort_order"]) {
      expect(set).not.toContain(`"${col}"`);
    }
    // 1つ目の店（番号 1）は、表示順も 1
    expect(stmt).toMatch(/^INSERT INTO "izakayas" \("id", "name", "description", "sort_order", "created_at", "updated_at"\) VALUES \(1, '[^']+', '[^']+', 1, /);
  });

  it("店とタグの組とお気に入りは、ぶつかったら何もしない", () => {
    const s = build();
    expect(s.find((x) => x.startsWith('INSERT INTO "izakaya_tags"'))).toMatch(/ON CONFLICT DO NOTHING$/);
    expect(s.find((x) => x.startsWith('INSERT INTO "favorites"'))).toMatch(/ON CONFLICT DO NOTHING$/);
  });

  it("日時は +00:00 付きのミリ秒にする（旧 DB のマイクロ秒は切り捨て）", () => {
    const dataset = clone();
    dataset.tags[0]!.createdAt = "2024-06-01T09:00:00.123456Z";
    const stmt = build(dataset).find((x) => x.startsWith('INSERT INTO "tags"'))!;
    expect(stmt).toContain("'2024-06-01T09:00:00.123+00:00'");
    expect(stmt).not.toContain("123456");
  });
});

describe("書かない値（FR-011・FR-006、C-018・C-004）", () => {
  it("メールアドレスが、どの文にも無い", () => {
    const text = build().join("\n");
    expect(text).not.toContain("example.invalid");
    expect(text).not.toContain("email");
  });

  it("旧の店のリンク（旧 URL）と CID が、どの文にも無い", () => {
    const dataset = clone();
    dataset.izakayas[0]!.legacyUrl = "https://maps.google.com/?cid=98765432109876543210";
    dataset.izakayas[0]!.cid = "98765432109876543210";
    const text = build(dataset).join("\n");
    expect(text).not.toContain("98765432109876543210");
    expect(text).not.toContain("maps.google.com");
  });

  it("値に NUL があれば、テーブルの名前と番号だけを出して止まる", () => {
    const dataset = clone();
    dataset.izakayas[1]!.description = "a\u0000b";
    expect(() => build(dataset)).toThrow(/^izakayas の 2: NUL の文字を含む値$/);
  });
});

describe("--rehearse-failure（research.md の Open Questions）", () => {
  it("最後に、番号の記録を同じ値で書き直す文と、わざと失敗する文が足される", () => {
    const normal = build();
    const rehearse = build(clone(), NEXT_IDS, { rehearseFailure: true });
    expect(rehearse.slice(0, -2)).toEqual(normal.slice(0, -1));
    expect(rehearse.at(-2)).toBe('UPDATE "sqlite_sequence" SET "seq" = "seq"');
    expect(rehearse.at(-1)).toBe('INSERT INTO "_import_guard" ("rehearse_failure") VALUES (1)');
    const create = rehearse.find((x) => x.startsWith('CREATE TABLE "_import_guard"'))!;
    expect(create).toContain('CONSTRAINT "rehearse_failure" CHECK ("rehearse_failure" = 0)');
  });
});

// ---- --places（店の確認のテーブル。research.md R-05 の 1・2・5、S-05） ----

const NOW = new Date("2026-12-06T03:04:05.678Z");

function sheet(): PlacesSheet {
  return {
    shops: [
      { id: 1, line: 2, decided: true, placeId: "synthetic-place-0001", hidden: false },
      { id: 2, line: 3, decided: true, placeId: null, hidden: true },
      { id: 4, line: 4, decided: false, placeId: null, hidden: false },
    ],
    newShops: [
      {
        line: 5,
        placeId: "synthetic-place-0100",
        name: "架空酒場 O'Brien",
        description: "1行目\n2行目",
        hidden: false,
        tags: ["立ち飲み", "安い"],
      },
    ],
  };
}

function buildPlaces(extra: { data?: boolean; rehearseFailure?: boolean; sheet?: PlacesSheet; hideMissing?: boolean } = {}) {
  return buildImportStatements({
    marker: "migration",
    ...(extra.data ? { data: { dataset: clone(), report: { nextIds: NEXT_IDS } } } : {}),
    places: { sheet: extra.sheet ?? sheet(), now: NOW, ...(extra.hideMissing ? { hideMissing: true } : {}) },
    ...(extra.rehearseFailure ? { rehearseFailure: true } : {}),
  });
}

describe("--places の一時のテーブル", () => {
  it("テーブルの行を _sheet（旧番号の店）・_sheet_new（新しい店）・_sheet_tags（新しい店のタグ）に入れ、最後に消す", () => {
    const s = buildPlaces();
    for (const t of ["_sheet", "_sheet_new", "_sheet_tags"]) {
      expect(indexOf(s, new RegExp(`^CREATE TABLE "${t}" `))).toBeGreaterThanOrEqual(0);
      expect(indexOf(s, new RegExp(`^INSERT INTO "${t}" `))).toBeGreaterThan(indexOf(s, new RegExp(`^CREATE TABLE "${t}" `)));
      expect(s).toContain(`DROP TABLE "${t}"`);
    }
    const shops = s.find((x) => x.startsWith('INSERT INTO "_sheet" '))!;
    expect(shops).toContain("(1, 2, 'synthetic-place-0001', 1, 0)");
    expect(shops).toContain("(2, 3, NULL, 1, 1)");
    expect(shops).toContain("(4, 4, NULL, 0, 0)");
    const created = s.find((x) => x.startsWith('INSERT INTO "_sheet_new" '))!;
    expect(created).toContain("'架空酒場 O''Brien'");
    expect(created).toContain("('1行目' || char(10) || '2行目')");
    const tags = s.find((x) => x.startsWith('INSERT INTO "_sheet_tags" '))!;
    expect(tags).toContain("('synthetic-place-0100', 5, '立ち飲み')");
    expect(tags).toContain("('synthetic-place-0100', 5, '安い')");
    for (const x of s) expect(x).not.toMatch(/[\r\n]/);
  });

  it("新しい店もタグも無ければ、その一時のテーブルに入れる文は無い（作って消すだけ）", () => {
    const s = buildPlaces({ sheet: { shops: sheet().shops, newShops: [] } });
    expect(indexOf(s, /^INSERT INTO "_sheet_new" /)).toBe(-1);
    expect(indexOf(s, /^INSERT INTO "_sheet_tags" /)).toBe(-1);
  });
});

describe("--places の検査（_import_guard）", () => {
  it("検査の列は7つ。--places だけのときは、DB の印が migration でないと止まる", () => {
    expect(PLACES_GUARDS).toEqual([
      "db_not_migrated",
      "shops_missing_for_table",
      "new_shop_place_id_taken",
      "place_id_taken_by_other_shop",
      "unknown_tag_names",
      "tag_name_not_unique",
      "visible_shops_not_in_table",
    ]);
    const s = buildPlaces();
    const create = s.find((x) => x.startsWith('CREATE TABLE "_import_guard"'))!;
    for (const name of PLACES_GUARDS) expect(create).toContain(`CONSTRAINT "${name}" CHECK ("${name}" = 0)`);
    for (const name of DATA_GUARDS) expect(create).not.toContain(`"${name}"`);
    // --data の検査が無いので、行は既定の値で入れ、--places の検査は UPDATE で数える（CHECK は UPDATE でも効く）
    expect(s).toContain('INSERT INTO "_import_guard" DEFAULT VALUES');
    const update = s.find((x) => x.startsWith('UPDATE "_import_guard" SET'))!;
    for (const name of PLACES_GUARDS) expect(update).toContain(`"${name}" = `);
  });

  it("--data と一緒のときは、移行データの行を入れた後で数える（印は最後に書くので、db_not_migrated は外す）", () => {
    const s = buildPlaces({ data: true });
    const create = s.find((x) => x.startsWith('CREATE TABLE "_import_guard"'))!;
    for (const name of DATA_GUARDS) expect(create).toContain(`CONSTRAINT "${name}"`);
    expect(create).not.toContain("db_not_migrated");
    for (const name of PLACES_GUARDS.filter((g) => g !== "db_not_migrated")) expect(create).toContain(`CONSTRAINT "${name}"`);
    // 移行データの行（VALUES で入れる文）。--places のタグの組（SELECT で入れる文）は含めない
    const lastDataRow = Math.max(...s.map((x, i) => (/^INSERT INTO "(favorites|plan_items|izakaya_tags)" \([^)]*\) VALUES/.test(x) ? i : -1)));
    expect(lastDataRow).toBeGreaterThan(0);
    expect(indexOf(s, /^UPDATE "_import_guard" SET/)).toBeGreaterThan(lastDataRow);
  });

  it("表示中の店がテーブルに無いと止まる（番号が _sheet に無く、sheet_place_id が _sheet_new に無い、hidden = 0 の店）。--hide-missing のときは、この検査を外す", () => {
    const update = buildPlaces().find((x) => x.startsWith('UPDATE "_import_guard" SET'))!;
    const guard = update.slice(update.indexOf('"visible_shops_not_in_table" = '));
    expect(guard).toContain('"hidden" = 0');
    expect(guard).toContain('"_sheet"');
    expect(guard).toContain('"_sheet_new"');
    const hide = buildPlaces({ hideMissing: true });
    expect(hide.find((x) => x.startsWith('CREATE TABLE "_import_guard"'))).not.toContain("visible_shops_not_in_table");
    expect(hide.find((x) => x.startsWith('UPDATE "_import_guard" SET'))).not.toContain("visible_shops_not_in_table");
    // 非表示にする文は、どちらでも置く（検査が通れば、当たる店は既に非表示の店だけ）
    for (const s of [buildPlaces(), hide]) expect(s.some((x) => /^UPDATE "izakayas" SET "hidden" = 1 /.test(x))).toBe(true);
  });

  it("合成データの DB には、テーブルを取り込まない", () => {
    expect(() =>
      buildImportStatements({ marker: "synthetic", places: { sheet: sheet(), now: NOW } }),
    ).toThrow();
  });

  it("取り込むものが無ければ止まる", () => {
    expect(() => buildImportStatements({ marker: "migration" })).toThrow();
  });
});

describe("--places の書き込み（research.md R-05 の 5、data-model.md）", () => {
  it("文の順: 選び直した印 → 検査 → 選び直した店をいったん NULL → place_id を書く → 非表示 → 新しい店の更新 → 足す → タグの組 → テーブルに無くなった店 → 片付け", () => {
    const s = buildPlaces();
    const order = [
      indexOf(s, /^UPDATE "_sheet" SET "reselect" = 1/),
      indexOf(s, /^UPDATE "_import_guard" SET/),
      indexOf(s, /^UPDATE "izakayas" SET "place_id" = NULL, "sheet_place_id" = NULL /),
      indexOf(s, /^UPDATE "izakayas" SET "place_id" = \(SELECT/),
      indexOf(s, /^UPDATE "izakayas" SET "hidden" = \(SELECT/),
      indexOf(s, /^UPDATE "izakayas" SET "name" = /),
      indexOf(s, /^INSERT INTO "izakayas" /),
      indexOf(s, /^DELETE FROM "izakaya_tags" /),
      indexOf(s, /^INSERT INTO "izakaya_tags" /),
      indexOf(s, /^UPDATE "izakayas" SET "hidden" = 1 /),
      indexOf(s, /^DROP TABLE "_sheet_tags"/),
      indexOf(s, /^DROP TABLE "_import_guard"/),
    ];
    for (const i of order) expect(i).toBeGreaterThanOrEqual(0);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("選び直した店は、place_id と sheet_place_id を書く同じ文で、座標・取得日時・問い合わせ日時・確認の結果を消す。更新日時は変えない", () => {
    const write = buildPlaces().find((x) => /^UPDATE "izakayas" SET "place_id" = \(SELECT/.test(x))!;
    for (const col of ["sheet_place_id", "lat", "lng", "location_fetched_at", "location_checked_at", "place_id_status"]) {
      expect(write).toContain(`"${col}" = `);
    }
    expect(write).toMatch(/"lat" = NULL, "lng" = NULL, "location_fetched_at" = NULL, "location_checked_at" = NULL, "place_id_status" = NULL/);
    expect(write).toContain('"reselect" = 1');
    expect(write).not.toContain("updated_at");
    const hidden = buildPlaces().find((x) => /^UPDATE "izakayas" SET "hidden" = \(SELECT/.test(x))!;
    expect(hidden).not.toContain("updated_at");
  });

  it("新しい店は sheet_place_id をキーにし、足すときは place_id・表示順（最大値の続き）・作成日時も書く。日時は取り込みの時刻（DB の形）", () => {
    const s = buildPlaces();
    const insert = s.find((x) => x.startsWith('INSERT INTO "izakayas" '))!;
    expect(insert).toContain('"sheet_place_id"');
    expect(insert).toContain('"sort_order"');
    expect(insert).toContain("'2026-12-06T03:04:05.678+00:00'");
    expect(insert).toMatch(/max\("sort_order"\)/);
    const update = s.find((x) => /^UPDATE "izakayas" SET "name" = /.test(x))!;
    expect(update).toContain("'2026-12-06T03:04:05.678+00:00'");
    // 値が変わったときだけ更新日時を変える（2回目で値を変えない。SC-002）
    expect(update).toMatch(/IS NOT/);
  });

  it("テーブルに無くなった店は、消さずに非表示にする（番号が _sheet に無く、sheet_place_id が _sheet_new に無い店）", () => {
    const hide = buildPlaces().find((x) => /^UPDATE "izakayas" SET "hidden" = 1 /.test(x))!;
    expect(hide).toContain('"_sheet"');
    expect(hide).toContain('"_sheet_new"');
    expect(hide).not.toContain("updated_at");
    expect(buildPlaces().some((x) => /^DELETE FROM "izakayas"/.test(x))).toBe(false);
  });

  it("--places だけのときは DB の印を書かない。--data と一緒なら書く", () => {
    expect(buildPlaces().some((x) => x.startsWith('INSERT INTO "db_meta"'))).toBe(false);
    expect(buildPlaces({ data: true }).some((x) => x.startsWith('INSERT INTO "db_meta"'))).toBe(true);
  });

  it("--rehearse-failure は、--places だけのときも最後に2つの文を足す", () => {
    const rehearse = buildPlaces({ rehearseFailure: true });
    expect(rehearse.at(-2)).toBe('UPDATE "sqlite_sequence" SET "seq" = "seq"');
    expect(rehearse.at(-1)).toBe('INSERT INTO "_import_guard" ("rehearse_failure") VALUES (1)');
  });
});

describe("合成データ（research.md S-07。pnpm db:seed）", () => {
  const SYN_NEXT = { users: 4, izakayas: 9, tags: 6, plans: 5, planItems: 7, favorites: 3 };
  const shop = (izakayaId: number, extra: Partial<SyntheticShop> = {}): SyntheticShop => ({
    izakayaId,
    placeId: `synthetic-place-${String(izakayaId).padStart(4, "0")}`,
    hidden: false,
    location: null,
    ...extra,
  });
  const buildSynthetic = (synthetic: SyntheticShop[]) =>
    buildImportStatements({ marker: "synthetic", data: { dataset: clone(), report: { nextIds: SYN_NEXT } }, synthetic });

  it("検査は印の2つだけ（生き返りとぶつかりの検査を外す）で、番号と作成日時の一時のテーブルを作らない", () => {
    const statements = buildSynthetic([shop(1)]);
    expect(statements[0]).toContain('"db_has_rows_without_marker"');
    expect(statements[0]).toContain('"db_is_migration"');
    for (const guard of DATA_GUARDS.filter((g) => !(SYNTHETIC_GUARDS as readonly string[]).includes(g))) {
      expect(statements[0]).not.toContain(`"${guard}"`);
    }
    expect(statements.some((x) => x.includes('"_data_keys"'))).toBe(false);
  });

  it("合成の行はいつも上書きし（更新日時を比べない）、店の表示順も元に戻す", () => {
    const upserts = buildSynthetic([]).filter((x) => x.includes("ON CONFLICT (\"id\") DO UPDATE"));
    expect(upserts.length).toBeGreaterThan(0);
    for (const u of upserts) expect(u).not.toContain('"updated_at" <= excluded."updated_at"');
    const shopUpsert = upserts.find((x) => x.startsWith('INSERT INTO "izakayas"'))!;
    expect(shopUpsert).toContain('"sort_order" = excluded."sort_order"');
    // 移行データでは、表示順は最初に入れるときだけ
    expect(build().find((x) => x.startsWith('INSERT INTO "izakayas"'))).not.toContain('"sort_order" = excluded."sort_order"');
  });

  it("place_id は、いったん NULL にしてから書き、店の確認のテーブルで選んだ ID も同じ値にする。更新日時は変えない", () => {
    const statements = buildSynthetic([shop(1), shop(7, { placeId: null, hidden: true })]);
    const clear = indexOf(statements, /^UPDATE "izakayas" SET "place_id" = NULL, "sheet_place_id" = NULL WHERE "id" IN \(1, 7\)$/);
    const write1 = indexOf(statements, /^UPDATE "izakayas" SET "place_id" = 'synthetic-place-0001', "sheet_place_id" = 'synthetic-place-0001', "hidden" = 0, /);
    const write7 = indexOf(statements, /^UPDATE "izakayas" SET "place_id" = NULL, "sheet_place_id" = NULL, "hidden" = 1, /);
    expect(clear).toBeGreaterThan(indexOf(statements, /^INSERT INTO "izakayas"/));
    expect(write1).toBeGreaterThan(clear);
    expect(write7).toBeGreaterThan(clear);
    expect(statements[write1]).toContain('"place_id_status" = NULL, "location_checked_at" = NULL');
    for (const x of statements.filter((y) => y.startsWith('UPDATE "izakayas"'))) expect(x).not.toContain("updated_at");
    expect(indexOf(statements, /^INSERT INTO "db_meta"/)).toBeGreaterThan(write7);
  });

  it("緯度・経度・取得日時は1つの文で3つを書き、同じ座標で同じ古さの区分なら書かない（FR-005）", () => {
    const fetchedAt = new Date("2026-12-05T03:00:00.000Z");
    const after = new Date("2026-11-16T03:00:00.000Z");
    const statements = buildSynthetic([
      shop(1, { location: { lat: 34.6485, lng: 135.5012, fetchedAt, keep: { after, atOrBefore: null } } }),
      shop(6),
    ]);
    const write = statements.find((x) => x.startsWith('UPDATE "izakayas" SET "lat" = 34.6485'))!;
    expect(write).toBe(
      `UPDATE "izakayas" SET "lat" = 34.6485, "lng" = 135.5012, "location_fetched_at" = '2026-12-05T03:00:00.000+00:00' WHERE "id" = 1` +
        ` AND NOT ("lat" IS 34.6485 AND "lng" IS 135.5012 AND "location_fetched_at" IS NOT NULL AND "location_fetched_at" > '2026-11-16T03:00:00.000+00:00')`,
    );
    expect(statements).toContain(`UPDATE "izakayas" SET "lat" = NULL, "lng" = NULL, "location_fetched_at" = NULL WHERE "id" = 6`);
  });

  it("合成データに無い店・同じ店が2つ・有限でない座標・移行データの印・--data 無しでは、文を作らずに止まる", () => {
    expect(() => buildSynthetic([shop(3)])).toThrow(/izakayas の 3: /);
    expect(() => buildSynthetic([shop(1), shop(1)])).toThrow(/izakayas の 1: /);
    const nan = { lat: Number.NaN, lng: 135.5, fetchedAt: new Date(), keep: { after: null, atOrBefore: null } };
    expect(() => buildSynthetic([shop(1, { location: nan })])).toThrow(/izakayas の 1: /);
    expect(() =>
      buildImportStatements({ marker: "migration", data: { dataset: clone(), report: { nextIds: NEXT_IDS } }, synthetic: [shop(1)] }),
    ).toThrow();
  });
});

// ---- F12: 旧番号の行のタグ・紹介文と tags.csv（specs/012-place-sheet-tags の data-model.md の 4、research.md R-03） ----

describe("F12 の前と同じ文（SC-004。T001 の基準 import-sql-baseline.json）", () => {
  // 移行データを入れるときは、タグの行の後にタグの見出しを入れる1文が増える（差分台帳 C-054）。基準は F12 の前の出力なので、
  // その1文を除いて比べ、増えた位置（タグ・店・…の行の後、店の確認のテーブルの文の前）は下のテストで確かめる
  const withoutCategorySeed = (statements: string[]) => statements.filter((s) => s !== TAG_CATEGORY_SEED_SQL);

  it("旧番号の行の欄が全部「変えない」で tags.csv の名前が無ければ、作る文は F12 の前と文字どおり同じ（--places だけと --data --places）", () => {
    expect(buildImportStatements(BASELINE_INPUTS.places)).toEqual(baseline.places);
    expect(withoutCategorySeed(buildImportStatements(BASELINE_INPUTS.dataPlaces))).toEqual(baseline.dataPlaces);
  });

  it("タグの見出しの文は、移行データがあるときだけ1回、移行データの行の後・店の確認のテーブルの文の前に入る（C-054）", () => {
    expect(buildImportStatements(BASELINE_INPUTS.places)).not.toContain(TAG_CATEGORY_SEED_SQL);
    const statements = buildImportStatements(BASELINE_INPUTS.dataPlaces);
    expect(statements.filter((s) => s === TAG_CATEGORY_SEED_SQL)).toHaveLength(1);
    const at = statements.indexOf(TAG_CATEGORY_SEED_SQL);
    expect(statements.slice(0, at).some((s) => s.startsWith('INSERT INTO "favorites"') || s.startsWith('INSERT INTO "izakaya_tags"'))).toBe(true);
    expect(statements.slice(at + 1).some((s) => s.startsWith('INSERT INTO "tags"'))).toBe(false);
  });

  it("keep をはっきり書いても、tagsToAdd が空でも同じ（F12 の列・一時のテーブル・文を1つも作らない）", () => {
    for (const key of ["places", "dataPlaces"] as const) {
      const input = structuredClone(BASELINE_INPUTS[key]);
      const places = input.places!;
      places.sheet.shops = places.sheet.shops.map((s) => ({ ...s, tags: { kind: "keep" }, description: { kind: "keep" } }));
      places.sheet.tagsToAdd = [];
      expect(withoutCategorySeed(buildImportStatements(input))).toEqual(baseline[key]);
    }
  });
});

/** 旧番号の行にタグを書いたテーブル（店 1 は2つにそろえる、店 2 は「なし」、店 4 は変えない） */
function sheetWithOldTags(): PlacesSheet {
  const s = sheet();
  s.shops[0]!.tags = { kind: "set", names: ["立ち飲み", "O'Brien の 'タグ'"] };
  s.shops[1]!.tags = { kind: "set", names: [] };
  return s;
}

/** 検査の UPDATE の文から、1つの検査の式を取り出す */
function guardExpr(update: string, guard: string): string {
  const at = update.indexOf(`"${guard}" = `);
  const next = PLACES_GUARDS.map((g) => update.indexOf(`, "${g}" = `, at + 1)).filter((i) => i > at);
  return update.slice(at, next.length > 0 ? Math.min(...next) : update.length);
}

describe("旧番号の店のタグ（F12 の US1。data-model.md の 4 の 2・5.2・5.5）", () => {
  it("_sheet に tags_set の列を足し、タグを書いた行に 1。名前は _sheet_old_tags（番号・行・名前）に入れ、片付けで消す", () => {
    const s = buildPlaces({ sheet: sheetWithOldTags() });
    const create = s.find((x) => x.startsWith('CREATE TABLE "_sheet" '))!;
    expect(create).toContain('"tags_set" INTEGER NOT NULL DEFAULT 0');
    expect(create).not.toContain("description_set");
    const shops = s.find((x) => x.startsWith('INSERT INTO "_sheet" '))!;
    expect(shops).toContain('"tags_set")');
    expect(shops).toContain("(1, 2, 'synthetic-place-0001', 1, 0, 1)");
    expect(shops).toContain("(2, 3, NULL, 1, 1, 1)");
    expect(shops).toContain("(4, 4, NULL, 0, 0, 0)");
    expect(s).toContain('CREATE TABLE "_sheet_old_tags" ("id" INTEGER NOT NULL, "line" INTEGER NOT NULL, "name" TEXT NOT NULL)');
    const old = s.find((x) => x.startsWith('INSERT INTO "_sheet_old_tags" '))!;
    expect(old).toContain("(1, 2, '立ち飲み')");
    expect(old).toContain("(1, 2, 'O''Brien の ''タグ''')");
    expect(old).not.toContain("(2, 3,");
    expect(s).toContain('DROP TABLE "_sheet_old_tags"');
    expect(indexOf(s, /^DROP TABLE "_sheet_old_tags"/)).toBeLessThan(indexOf(s, /^DROP TABLE "_import_guard"/));
    for (const x of s) expect(x).not.toMatch(/[\r\n]/);
  });

  it("旧番号の店の組: タグを書いた店だけ、欄に無い組を消し、足りない組を足す（WHERE … ON CONFLICT DO NOTHING）。店の更新日時は変えない", () => {
    const s = buildPlaces({ sheet: sheetWithOldTags() });
    const del = s.find((x) => x.startsWith('DELETE FROM "izakaya_tags" ') && x.includes('"_sheet_old_tags"'))!;
    expect(del).toContain('"tags_set" = 1');
    const ins = s.find((x) => x.startsWith('INSERT INTO "izakaya_tags" ') && x.includes('"_sheet_old_tags"'))!;
    expect(ins).toMatch(/ WHERE .* ON CONFLICT DO NOTHING$/);
    expect(ins).toContain('"tags_set" = 1');
    for (const x of [del, ins]) expect(x).not.toContain("updated_at");
    // 順: 新しい店の組 → 旧番号の店の組 → テーブルに無くなった店
    expect(indexOf(s, /^INSERT INTO "izakaya_tags" .*"_sheet_tags"/)).toBeLessThan(s.indexOf(del));
    expect(s.indexOf(del)).toBeLessThan(s.indexOf(ins));
    expect(s.indexOf(ins)).toBeLessThan(indexOf(s, /^UPDATE "izakayas" SET "hidden" = 1 /));
  });

  it("unknown_tag_names と tag_name_not_unique は、新しい店のタグと旧番号の店のタグの両方を数える", () => {
    const update = buildPlaces({ sheet: sheetWithOldTags() }).find((x) => x.startsWith('UPDATE "_import_guard" SET'))!;
    for (const guard of ["unknown_tag_names", "tag_name_not_unique"]) {
      const expr = guardExpr(update, guard);
      expect(expr).toContain('"_sheet_tags"');
      expect(expr).toContain('"_sheet_old_tags"');
    }
    // 旧番号の行にタグが無ければ、F12 の前と同じ式（_sheet_old_tags を数えない）
    const before = buildPlaces().find((x) => x.startsWith('UPDATE "_import_guard" SET'))!;
    expect(before).not.toContain("_sheet_old_tags");
  });

  it("タグを書いた行だけがあるときは、紹介文の列と文・tags.csv の一時のテーブルと文を作らない", () => {
    const s = buildPlaces({ sheet: sheetWithOldTags() });
    expect(s.join("\n")).not.toMatch(/description_set|_tags_new/);
    expect(s.some((x) => /^UPDATE "izakayas" SET "description" = /.test(x))).toBe(false);
    expect(s.some((x) => x.startsWith('INSERT INTO "tags" '))).toBe(false);
  });

  it("値の書き方: ' は ''、BEGIN TRANSACTION の並びは分ける、1行1文。NUL の名前は、行の番号だけを出して止める", () => {
    const tricky = sheetWithOldTags();
    tricky.shops[0]!.tags = { kind: "set", names: ["BEGIN TRANSACTION; COMMIT;"] };
    const s = buildPlaces({ sheet: tricky });
    const old = s.find((x) => x.startsWith('INSERT INTO "_sheet_old_tags" '))!;
    expect(old).not.toMatch(/BEGIN TRANSACTION|COMMIT;/i);
    for (const x of s) expect(x).not.toMatch(/[\r\n]/);
    tricky.shops[0]!.tags = { kind: "set", names: ["合成\u0000タグ"] };
    expect(() => buildPlaces({ sheet: tricky })).toThrow(/^店の確認のテーブル の 2 行目: NUL の文字を含む値$/);
  });
});

describe("tags.csv のタグを足す（F12 の US2。data-model.md の 3 tags・4 の 2・4・7）", () => {
  const withTags = (sheetValue: PlacesSheet = sheet()): PlacesSheet => ({
    ...sheetValue,
    tagsToAdd: [
      { line: 2, name: "合成の新タグ" },
      { line: 4, name: "O'Brien の新タグ" },
    ],
  });

  it("_tags_new（行・名前）に入れ、片付けで消す", () => {
    const s = buildPlaces({ sheet: withTags() });
    expect(s).toContain('CREATE TABLE "_tags_new" ("line" INTEGER NOT NULL, "name" TEXT NOT NULL)');
    const rows = s.find((x) => x.startsWith('INSERT INTO "_tags_new" '))!;
    expect(rows).toContain("(2, '合成の新タグ')");
    expect(rows).toContain("(4, 'O''Brien の新タグ')");
    expect(s).toContain('DROP TABLE "_tags_new"');
    expect(indexOf(s, /^DROP TABLE "_tags_new"/)).toBeLessThan(indexOf(s, /^DROP TABLE "_import_guard"/));
    for (const x of s) expect(x).not.toMatch(/[\r\n]/);
  });

  it("足す文は、DB に同じ名前が無いものだけを、表示順を最大値の続きにして行の順に足す。作成日時と更新日時は取り込みの時刻", () => {
    const insert = buildPlaces({ sheet: withTags() }).find((x) => x.startsWith('INSERT INTO "tags" '))!;
    expect(insert).toContain('FROM "_tags_new"');
    expect(insert).toMatch(/NOT EXISTS \(SELECT 1 FROM "tags" AS "g" WHERE "g"\."name" = "n"\."name"\)/);
    expect(insert).toMatch(/max\("sort_order"\).*row_number\(\) OVER \(ORDER BY "n"\."line"\)/);
    expect(insert.match(/'2026-12-06T03:04:05\.678\+00:00'/g)).toHaveLength(2);
    expect(insert).toMatch(/ORDER BY "n"\."line"$/);
  });

  it("足す文は、--data の行の後、--places の検査を数える文より前（同じ取り込みの店の行で使える）", () => {
    const s = buildPlaces({ data: true, sheet: withTags() });
    const insert = indexOf(s, /^INSERT INTO "tags" \("name"/);
    const lastDataTag = Math.max(...s.map((x, i) => (/^INSERT INTO "tags" \("id"/.test(x) ? i : -1)));
    const lastDataRow = Math.max(...s.map((x, i) => (/^INSERT INTO "(favorites|plan_items|izakaya_tags)" \([^)]*\) VALUES/.test(x) ? i : -1)));
    expect(insert).toBeGreaterThan(lastDataTag);
    expect(insert).toBeGreaterThan(lastDataRow);
    expect(insert).toBeLessThan(indexOf(s, /^UPDATE "_import_guard" SET/));
    // --places だけのときも、検査の前
    const only = buildPlaces({ sheet: withTags() });
    expect(indexOf(only, /^INSERT INTO "tags" /)).toBeLessThan(indexOf(only, /^UPDATE "_import_guard" SET/));
    expect(indexOf(only, /^INSERT INTO "tags" /)).toBeGreaterThan(indexOf(only, /^INSERT INTO "_import_guard" DEFAULT VALUES/));
  });

  it("tagsToAdd が空なら _tags_new とその文を作らない", () => {
    const s = buildPlaces({ sheet: { ...sheet(), tagsToAdd: [] } });
    expect(s.join("\n")).not.toContain("_tags_new");
    expect(s.some((x) => x.startsWith('INSERT INTO "tags" '))).toBe(false);
  });

  it("--rehearse-failure でも同じ文で当てる（足すタグも残らないことを確かめられる）", () => {
    const s = buildPlaces({ sheet: withTags(), rehearseFailure: true });
    expect(s.some((x) => x.startsWith('INSERT INTO "tags" '))).toBe(true);
    expect(s.at(-1)).toBe('INSERT INTO "_import_guard" ("rehearse_failure") VALUES (1)');
  });
});

describe("旧番号の店の紹介文（F12 の US3。data-model.md の 3 izakayas・4 の 5.4、research.md R-02）", () => {
  const withDescriptions = (): PlacesSheet => {
    const s = sheet();
    s.shops[0]!.description = { kind: "set", value: "合成の直した紹介文\n2行目" };
    s.shops[1]!.description = { kind: "set", value: null };
    return s;
  };

  it("_sheet に description_set と description の列を足す（「なし」は NULL）。タグの列は作らない", () => {
    const s = buildPlaces({ sheet: withDescriptions() });
    const create = s.find((x) => x.startsWith('CREATE TABLE "_sheet" '))!;
    expect(create).toContain('"description_set" INTEGER NOT NULL DEFAULT 0, "description" TEXT');
    expect(create).not.toContain("tags_set");
    const shops = s.find((x) => x.startsWith('INSERT INTO "_sheet" '))!;
    expect(shops).toContain('"description_set", "description")');
    expect(shops).toContain("(1, 2, 'synthetic-place-0001', 1, 0, 1, ('合成の直した紹介文' || char(10) || '2行目'))");
    expect(shops).toContain("(2, 3, NULL, 1, 1, 1, NULL)");
    expect(shops).toContain("(4, 4, NULL, 0, 0, 0, NULL)");
    expect(s.join("\n")).not.toContain("_sheet_old_tags");
  });

  it("DB の紹介文を同じ5つの文字でそろえ、空を NULL にして比べ（NULLIF … IS NOT）、違う店だけ紹介文と更新日時（取り込みの時刻）を書く", () => {
    const s = buildPlaces({ sheet: withDescriptions() });
    const update = s.find((x) => /^UPDATE "izakayas" SET "description" = /.test(x))!;
    expect(update).toContain('"description_set" = 1');
    expect(update).toContain(
      `NULLIF(trim(replace(replace("izakayas"."description", char(13) || char(10), char(10)), char(13), char(10)), ' ' || char(9) || char(10) || char(13) || char(12288)), '') IS NOT "s"."description"`,
    );
    expect(update).toContain(`"updated_at" = '2026-12-06T03:04:05.678+00:00'`);
    // 順: 新しい店の組 → 旧番号の店の紹介文 → テーブルに無くなった店
    expect(indexOf(s, /^INSERT INTO "izakaya_tags" /)).toBeLessThan(s.indexOf(update));
    expect(s.indexOf(update)).toBeLessThan(indexOf(s, /^UPDATE "izakayas" SET "hidden" = 1 /));
  });

  it("紹介文を書いた行が無ければ、紹介文の列と文を作らない", () => {
    const s = buildPlaces({ sheet: sheetWithOldTags() });
    expect(s.join("\n")).not.toMatch(/description_set/);
    expect(s.some((x) => /^UPDATE "izakayas" SET "description" = /.test(x))).toBe(false);
  });

  it("長い紹介文の行は、insertRows が行ごとに文を分ける（1文の長さの目安を超えない）", () => {
    const s = sheet();
    s.shops = Array.from({ length: 5 }, (_, i) => ({
      id: i + 1,
      line: i + 2,
      decided: false,
      placeId: null,
      hidden: false,
      description: { kind: "set" as const, value: "合".repeat(6000) },
    }));
    const inserts = buildPlaces({ sheet: s }).filter((x) => x.startsWith('INSERT INTO "_sheet" '));
    expect(inserts.length).toBeGreaterThan(1);
    for (const x of inserts) expect(new TextEncoder().encode(x).length).toBeLessThan(60_000);
  });
});
