// 取り込みの結合テスト（specs/002-data-migration の spec の US1 の受け入れシナリオ 1〜8、SC-001〜SC-003・SC-009、FR-045、
// research.md R-05・R-13 の「取り込み」）。合成データ（scripts/seed/synthetic.ts）から作った取り込みの文を、
// ローカルの D1 に batch() で当てる（1つのまとまり。遠隔の D1 の --file の取り込みと同じく、途中の失敗で何も残らない）。

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { fromLegacyTimestamp, toDbDateTime } from "../../app/lib/db-datetime";
import type { Dataset, DatasetReport } from "../../scripts/migrate/lib/dataset-types.ts";
import { buildImportStatements } from "../../scripts/migrate/lib/import-sql.ts";
import { VERIFY_QUERIES, parseVerifyRows, verifyImport } from "../../scripts/migrate/lib/import-verify.ts";
import { SYNTHETIC_DATASET } from "../../scripts/seed/synthetic.ts";

type NextIds = DatasetReport["nextIds"];
const NEXT_IDS: NextIds = { users: 4, izakayas: 9, tags: 6, plans: 5, planItems: 7, favorites: 3 };
const ALL_TABLES = ["tags", "izakayas", "users", "plans", "izakaya_tags", "plan_items", "favorites", "db_meta", "sqlite_sequence"];

function dataset(): Dataset {
  return structuredClone(SYNTHETIC_DATASET);
}

function statementsFor(d: Dataset, nextIds: NextIds = NEXT_IDS, rehearseFailure = false): string[] {
  return buildImportStatements({ marker: "migration", data: { dataset: d, report: { nextIds } }, rehearseFailure });
}

async function apply(statements: string[]): Promise<void> {
  await env.DB.batch(statements.map((s) => env.DB.prepare(s)));
}

async function importData(d: Dataset = dataset(), nextIds: NextIds = NEXT_IDS): Promise<void> {
  await apply(statementsFor(d, nextIds));
}

/** すべてのテーブルの行（並びを決めて） */
async function dump(): Promise<Record<string, unknown[]>> {
  const results = await env.DB.batch(ALL_TABLES.map((t) => env.DB.prepare(`SELECT * FROM "${t}" ORDER BY 1, 2`)));
  return Object.fromEntries(ALL_TABLES.map((t, i) => [t, results[i]!.results]));
}

async function rows<T>(sql: string): Promise<T[]> {
  return (await env.DB.prepare(sql).all<T>()).results;
}

async function insertId(sql: string): Promise<number> {
  const row = await env.DB.prepare(`${sql} RETURNING "id"`).first<{ id: number }>();
  return row!.id;
}

const now = () => toDbDateTime(new Date());

beforeEach(async () => {
  // 子から親の順に消し、番号の記録も消す（テストのファイルの中で D1 を共有するため）
  await env.DB.batch(
    ["izakaya_reviews", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
});

describe("空の DB に取り込む（シナリオ 1、SC-001）", () => {
  it("番号・名前・日時・並び順・公開設定・組・お気に入りが移行データのとおりで、欠番は欠番のまま", async () => {
    const d = dataset();
    await importData(d);

    expect(await rows('SELECT "id", "name", "sort_order", "created_at", "updated_at" FROM "tags" ORDER BY "id"')).toEqual(
      d.tags.map((t) => ({
        id: t.id,
        name: t.name,
        sort_order: t.sortOrder,
        created_at: fromLegacyTimestamp(t.createdAt),
        updated_at: fromLegacyTimestamp(t.updatedAt),
      })),
    );
    expect(
      await rows(
        'SELECT "id", "name", "description", "sort_order", "hidden", "place_id", "sheet_place_id", "place_id_status", "lat", "lng", "location_fetched_at", "location_checked_at", "created_at", "updated_at" FROM "izakayas" ORDER BY "id"',
      ),
    ).toEqual(
      d.izakayas.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        sort_order: s.id,
        hidden: 0,
        place_id: null,
        sheet_place_id: null,
        place_id_status: null,
        lat: null,
        lng: null,
        location_fetched_at: null,
        location_checked_at: null,
        created_at: fromLegacyTimestamp(s.createdAt),
        updated_at: fromLegacyTimestamp(s.updatedAt),
      })),
    );
    expect(await rows('SELECT * FROM "users" ORDER BY "id"')).toEqual(
      d.users.map((u) => ({
        id: u.id,
        name: u.name,
        google_sub: u.googleSub,
        created_at: fromLegacyTimestamp(u.createdAt),
        updated_at: fromLegacyTimestamp(u.updatedAt),
      })),
    );
    expect(await rows('SELECT * FROM "plans" ORDER BY "id"')).toEqual(
      d.plans.map((p) => ({
        id: p.id,
        user_id: p.userId,
        name: p.name,
        is_public: p.isPublic ? 1 : 0,
        description: p.description,
        created_at: fromLegacyTimestamp(p.createdAt),
        updated_at: fromLegacyTimestamp(p.updatedAt),
      })),
    );
    expect(await rows('SELECT * FROM "plan_items" ORDER BY "id"')).toEqual(
      d.planItems.map((i) => ({
        id: i.id,
        plan_id: i.planId,
        izakaya_id: i.izakayaId,
        position: i.position,
        created_at: fromLegacyTimestamp(i.createdAt),
        updated_at: fromLegacyTimestamp(i.updatedAt),
      })),
    );
    expect(await rows('SELECT * FROM "favorites" ORDER BY "id"')).toEqual(
      d.favorites.map((f) => ({ id: f.id, user_id: f.userId, izakaya_id: f.izakayaId, created_at: fromLegacyTimestamp(f.createdAt) })),
    );
    expect(await rows('SELECT "izakaya_id", "tag_id" FROM "izakaya_tags" ORDER BY 1, 2')).toEqual(
      d.izakayaTags.map((t) => ({ izakaya_id: t.izakayaId, tag_id: t.tagId })),
    );
    expect(await rows('SELECT "key", "value" FROM "db_meta"')).toEqual([{ key: "dataset", value: "migration" }]);
    // 欠番（店 3・旅程表 2・旅程表の店 4）
    expect(await rows('SELECT "id" FROM "izakayas" WHERE "id" = 3')).toEqual([]);
    expect(await rows('SELECT "id" FROM "plans" WHERE "id" = 2')).toEqual([]);
    expect(await rows('SELECT "id" FROM "plan_items" WHERE "id" = 4')).toEqual([]);
  });

  it("旧 DB のマイクロ秒は、ミリ秒に切り捨てる", async () => {
    const d = dataset();
    d.tags[0]!.createdAt = "2024-06-01T09:00:00.123999Z";
    await importData(d);
    expect(await rows('SELECT "created_at" FROM "tags" WHERE "id" = 1')).toEqual([{ created_at: "2024-06-01T09:00:00.123+00:00" }]);
  });

  it("突き合わせの問い合わせ（T031）を同じ D1 に流すと、すべて一致", async () => {
    const d = dataset();
    await importData(d);
    const r = await verifyNow(d);
    expect(r.items.filter((i) => !i.ok)).toEqual([]);
    expect(r.ok).toBe(true);
  });
});

/** 突き合わせの問い合わせを D1 に流し、移行データと比べる */
async function verifyNow(d: Dataset) {
  const results = await env.DB.batch(VERIFY_QUERIES.map((q) => env.DB.prepare(q.sql)));
  const snapshot = parseVerifyRows(results.map((r) => r.results));
  const report: DatasetReport = {
    source: {
      izakayas: d.izakayas.length,
      tags: d.tags.length,
      izakaya_tags: d.izakayaTags.length,
      users: d.users.length,
      authentications: d.users.length,
      plans: d.plans.length,
      izakaya_plans: d.planItems.length,
      favorites: d.favorites.length,
    },
    output: {
      users: d.users.length,
      tags: d.tags.length,
      izakayas: d.izakayas.length,
      izakayaTags: d.izakayaTags.length,
      plans: d.plans.length,
      planItems: d.planItems.length,
      favorites: d.favorites.length,
    },
    dropped: {},
    adjusted: {},
    nextIds: NEXT_IDS,
    warnings: [],
  };
  return verifyImport({ data: { dataset: d, report }, snapshot });
}

describe("何度流しても同じ（シナリオ 2〜4、SC-002）", () => {
  it("同じ移行データでもう一度取り込むと、行の数も値も変わらない", async () => {
    await importData();
    const before = await dump();
    await importData();
    expect(await dump()).toEqual(before);
  });

  it("一部の値を変えた移行データでは、その行だけが変わる", async () => {
    await importData();
    const before = await dump();
    const d = dataset();
    d.izakayas[2]!.description = "合成の紹介文です。直した。";
    d.izakayas[2]!.updatedAt = "2024-11-01T00:00:00.000000Z";
    await importData(d);
    const after = await dump();
    expect(after.izakayas).not.toEqual(before.izakayas);
    expect(await rows('SELECT "description", "updated_at" FROM "izakayas" WHERE "id" = 4')).toEqual([
      { description: "合成の紹介文です。直した。", updated_at: "2024-11-01T00:00:00.000+00:00" },
    ]);
    const unchanged = (table: Record<string, unknown[]>) =>
      table.izakayas!.filter((r) => (r as { id: number }).id !== 4);
    expect(unchanged(after)).toEqual(unchanged(before));
    for (const t of ALL_TABLES.filter((t) => t !== "izakayas")) expect(after[t]).toEqual(before[t]);
  });

  it("取り込みの後で作った行・付けた座標と place_id・非表示・表示順・新しいサイトで変えた行は、取り込み直しても変わらない", async () => {
    await importData();
    const later = now();
    await env.DB.batch([
      // 新しいサイトで作った旅程表とお気に入り
      env.DB.prepare(
        `INSERT INTO "plans" ("user_id", "name", "is_public", "created_at", "updated_at") VALUES (3, '合成の新しい旅程表', 0, '${later}', '${later}')`,
      ),
      env.DB.prepare(`INSERT INTO "favorites" ("user_id", "izakaya_id", "created_at") VALUES (2, 1, '${later}')`),
      // 店の確認のテーブルの取り込みと、定期の処理が書いた値
      env.DB.prepare(
        `UPDATE "izakayas" SET "place_id" = 'synthetic-place-0001', "sheet_place_id" = 'synthetic-place-0001', "lat" = 34.65, "lng" = 135.5, "location_fetched_at" = '${later}', "location_checked_at" = '${later}', "hidden" = 1, "sort_order" = 99 WHERE "id" = 1`,
      ),
      // 新しいサイトで変えた紹介文（更新日時が移行データより新しい）
      env.DB.prepare(`UPDATE "izakayas" SET "description" = '合成の紹介文です。新しいサイトで直した。', "updated_at" = '${later}' WHERE "id" = 2`),
    ]);
    const before = await dump();
    await importData();
    expect(await dump()).toEqual(before);
  });

  it("新しいサイトで変えた旅程表と旅程表の店は、取り込み直しの突き合わせで不一致にせず、数を出す（レビューの LOW-3）", async () => {
    const d = dataset();
    await importData(d);
    const later = now();
    await env.DB.batch([
      env.DB.prepare(`UPDATE "plans" SET "is_public" = 1 - "is_public", "updated_at" = '${later}' WHERE "id" = ${d.plans[0]!.id}`),
      env.DB.prepare(`UPDATE "plan_items" SET "position" = 99, "updated_at" = '${later}' WHERE "id" = ${d.planItems[1]!.id}`),
    ]);
    await importData(d);
    const r = await verifyNow(d);
    expect(r.ok).toBe(true);
    expect(r.items.find((i) => i.label.startsWith("旅程表（"))).toMatchObject({ ok: true, changed: 1, mismatchCount: 0 });
    expect(r.items.find((i) => i.label.startsWith("旅程表の店"))).toMatchObject({ ok: true, changed: 1, mismatchCount: 0 });
  });
});

describe("途中の失敗で何も残らない（シナリオ 5、SC-003）", () => {
  it("空の DB で、最後の文が失敗すると、番号の記録も含めて1件も残らない。流し直すと揃う", async () => {
    const before = await dump();
    await expect(apply(statementsFor(dataset(), { ...NEXT_IDS, tags: 21 }, true))).rejects.toThrow(/rehearse_failure/);
    expect(await dump()).toEqual(before);

    await importData(dataset(), { ...NEXT_IDS, tags: 21 });
    expect((await dump()).tags).toHaveLength(SYNTHETIC_DATASET.tags.length);
  });

  it("取り込み済みの DB で、値を変えた移行データの取り込みが最後に失敗すると、何も変わらない", async () => {
    await importData();
    const before = await dump();
    const d = dataset();
    d.izakayas[0]!.description = "合成の紹介文です。失敗する取り込み。";
    d.izakayas[0]!.updatedAt = "2025-01-01T00:00:00.000000Z";
    await expect(apply(statementsFor(d, NEXT_IDS, true))).rejects.toThrow(/rehearse_failure/);
    expect(await dump()).toEqual(before);
  });
});

describe("DB の状態で止まる（R-05 の 2。止まっても何も書かない）", () => {
  it("同じ番号で作成日時が違う行がある（ids_collide_with_new_rows）", async () => {
    await importData();
    const before = await dump();
    const d = dataset();
    d.tags[1]!.createdAt = "2024-06-01T09:30:00.000000Z";
    await expect(importData(d)).rejects.toThrow(/CHECK constraint failed: .*ids_collide_with_new_rows/);
    expect(await dump()).toEqual(before);
  });

  it("新しいサイトで消した行を生き返らせる（deleted_rows_would_revive）", async () => {
    await importData();
    await env.DB.prepare('DELETE FROM "favorites" WHERE "id" = 2').run();
    const before = await dump();
    await expect(importData()).rejects.toThrow(/CHECK constraint failed: .*deleted_rows_would_revive/);
    expect(await dump()).toEqual(before);
  });

  it("印の無い DB に行がある（db_has_rows_without_marker）", async () => {
    const later = now();
    await env.DB.prepare(
      `INSERT INTO "users" ("name", "google_sub", "created_at", "updated_at") VALUES ('合成ユーザー', 'synthetic-user-0099', '${later}', '${later}')`,
    ).run();
    const before = await dump();
    await expect(importData()).rejects.toThrow(/CHECK constraint failed: .*db_has_rows_without_marker/);
    expect(await dump()).toEqual(before);
  });

  it("合成データの DB（db_is_synthetic）", async () => {
    await env.DB.prepare(`INSERT INTO "db_meta" ("key", "value") VALUES ('dataset', 'synthetic')`).run();
    await expect(importData()).rejects.toThrow(/CHECK constraint failed: .*db_is_synthetic/);
    expect(await rows('SELECT "id" FROM "tags"')).toEqual([]);
  });
});

describe("番号を再利用しない（シナリオ 7、FR-045、SC-009）", () => {
  const BIG: NextIds = { users: 10, izakayas: 30, tags: 21, plans: 15, planItems: 40, favorites: 12 };

  it("番号の記録の行が無いテーブルでも、新しい行の番号はレポートの振り始めから", async () => {
    await importData(dataset(), BIG);
    const t = now();
    expect(await insertId(`INSERT INTO "tags" ("name", "sort_order", "created_at", "updated_at") VALUES ('合成のタグ', 9, '${t}', '${t}')`)).toBe(21);
    expect(await insertId(`INSERT INTO "izakayas" ("name", "sort_order", "created_at", "updated_at") VALUES ('架空酒場 新', 9, '${t}', '${t}')`)).toBe(30);
    expect(
      await insertId(`INSERT INTO "users" ("name", "google_sub", "created_at", "updated_at") VALUES ('合成ユーザー', 'synthetic-user-0100', '${t}', '${t}')`),
    ).toBe(10);
    expect(await insertId(`INSERT INTO "plans" ("user_id", "is_public", "created_at", "updated_at") VALUES (1, 0, '${t}', '${t}')`)).toBe(15);
    expect(
      await insertId(`INSERT INTO "plan_items" ("plan_id", "izakaya_id", "position", "created_at", "updated_at") VALUES (1, 1, 9, '${t}', '${t}')`),
    ).toBe(40);
    expect(await insertId(`INSERT INTO "favorites" ("user_id", "izakaya_id", "created_at") VALUES (2, 2, '${t}')`)).toBe(12);
  });

  it("振り始めが旧番号の最大値の次なら、番号の記録を上げる文は無く、最大値の次から振る", async () => {
    const s = statementsFor(dataset());
    expect(s.some((x) => /^(UPDATE|INSERT INTO) "sqlite_sequence"/.test(x))).toBe(false);
    await apply(s);
    const t = now();
    expect(await insertId(`INSERT INTO "tags" ("name", "sort_order", "created_at", "updated_at") VALUES ('合成のタグ', 9, '${t}', '${t}')`)).toBe(6);
  });

  it("行を消した後に作っても、消した番号を使わない。取り込み直しても番号の記録は下がらない", async () => {
    await importData(dataset(), BIG);
    const t = now();
    const add = () => insertId(`INSERT INTO "tags" ("name", "sort_order", "created_at", "updated_at") VALUES ('合成のタグ', 9, '${t}', '${t}')`);
    const first = await add();
    await env.DB.prepare(`DELETE FROM "tags" WHERE "id" = ${first}`).run();
    const second = await add();
    expect(second).toBe(first + 1);
    // 旧番号の最大の行（タグ 5）を消しても、5 は使わない
    await env.DB.batch([env.DB.prepare('DELETE FROM "izakaya_tags" WHERE "tag_id" = 5'), env.DB.prepare('DELETE FROM "tags" WHERE "id" = 5')]);
    expect(await add()).toBe(second + 1);
    // 取り込み直し（生き返りの検査に当たらないよう、消したタグ 5 を除いた移行データ）でも下がらない
    const d = dataset();
    d.tags = d.tags.filter((x) => x.id !== 5);
    d.izakayaTags = d.izakayaTags.filter((x) => x.tagId !== 5);
    await importData(d, BIG);
    expect(await add()).toBe(second + 2);
  });
});

describe("入れない値（シナリオ 8、FR-006・FR-011、C-004・C-018）", () => {
  it("メールアドレス・旧の店のリンク・CID は、どの文にも DB にも無い", async () => {
    const d = dataset();
    d.izakayas[0]!.legacyUrl = "https://maps.app.goo.gl/syntheticLegacyLink";
    d.izakayas[0]!.cid = "98765432109876543210";
    const statements = statementsFor(d);
    const text = statements.join("\n");
    for (const value of ["example.invalid", "syntheticLegacyLink", "98765432109876543210", '"email"']) {
      expect(text).not.toContain(value);
    }
    await apply(statements);
    const all = JSON.stringify(await dump());
    for (const value of ["example.invalid", "syntheticLegacyLink", "98765432109876543210"]) expect(all).not.toContain(value);
  });
});
