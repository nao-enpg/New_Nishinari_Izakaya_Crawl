// 取り込みの SQL を作る関数（scripts/migrate/lib/import-sql.ts）のテスト（specs/002-data-migration の research.md R-05、
// contracts/migrate-import.md の「テスト」）。文を D1 に当てた結果は workerd のテスト（test/db/import.test.ts）で確かめる。

import { describe, expect, it } from "vitest";

import { SYNTHETIC_DATASET } from "../../seed/synthetic.ts";
import type { Dataset } from "../lib/dataset.ts";
import { DATA_GUARDS, buildImportStatements, sqlInt, sqlString, toSqlFile } from "../lib/import-sql.ts";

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
