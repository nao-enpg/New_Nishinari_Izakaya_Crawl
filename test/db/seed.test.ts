// 合成データの結合テスト（specs/002-data-migration の spec の US4 の受け入れシナリオ 1〜3、SC-008、FR-005・FR-040〜FR-042・FR-046、
// research.md S-07・R-13、contracts/checks-and-seed.md の「テスト」）。
// pnpm db:seed が .wrangler/tmp/seed.sql に書くのと同じ文（scripts/seed/seed-sql.ts）を、ローカルの D1 に batch() で当てる
// （1つのまとまり。途中の失敗で何も残らない）。時刻は差し替える。

import { env } from "cloudflare:workers";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { toDbDateTime } from "../../app/lib/db-datetime";
import { locationExpiryCutoff, locationRefreshCutoff } from "../../app/lib/izakaya-rules";
import { isReviewRequestId, normalizeReviewBody, validateReviewForm } from "../../app/lib/reviews/rules";
import { buildSeedStatements, syntheticCheckinStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_CHECKINS, SYNTHETIC_REVIEWS, SYNTHETIC_SEED_DATASET, locationFetchedAt } from "../../scripts/seed/synthetic.ts";

const NOW = new Date("2026-12-06T03:00:00.000Z");
const HOUR = 3_600_000;
const DAY = 86_400_000;
const at = (ms: number) => new Date(NOW.getTime() + ms);

const DATA_TABLES = ["tags", "izakayas", "users", "plans", "izakaya_tags", "plan_items", "favorites", "izakaya_reviews", "izakaya_checkins"] as const;
const ALL_TABLES = [...DATA_TABLES, "db_meta", "sqlite_sequence"];
const TEMP_TABLES = ["_import_guard", "_data_keys", "_sheet", "_sheet_new", "_sheet_tags"];

type Shop = {
  id: number;
  name: string;
  description: string | null;
  sort_order: number;
  hidden: number;
  place_id: string | null;
  sheet_place_id: string | null;
  place_id_status: string | null;
  lat: number | null;
  lng: number | null;
  location_fetched_at: string | null;
  location_checked_at: string | null;
};

/** pnpm db:seed と同じく、合成のクチコミ（F23）とチェックイン（F24）も同じまとまりで当てる（scripts/seed/lib/run.ts の seedLocal） */
async function seed(now: Date = NOW): Promise<void> {
  await env.DB.batch([...buildSeedStatements(now), ...syntheticReviewStatements(), ...syntheticCheckinStatements()].map((s) => env.DB.prepare(s)));
}

async function rows<T>(sql: string): Promise<T[]> {
  return (await env.DB.prepare(sql).all<T>()).results;
}

/** すべてのテーブルの行（並びを決めて） */
async function dump(): Promise<Record<string, unknown[]>> {
  const results = await env.DB.batch(ALL_TABLES.map((t) => env.DB.prepare(`SELECT * FROM "${t}" ORDER BY 1, 2`)));
  return Object.fromEntries(ALL_TABLES.map((t, i) => [t, results[i]!.results]));
}

async function shops(): Promise<Shop[]> {
  return rows<Shop>(`SELECT * FROM "izakayas" ORDER BY "id"`);
}

async function shop(id: number): Promise<Shop> {
  const found = (await shops()).find((s) => s.id === id);
  if (!found) throw new Error(`店 ${id} が無い`);
  return found;
}

beforeEach(async () => {
  // 子から親の順に消し、番号の記録も消す（テストのファイルの中で D1 を共有するため）
  await env.DB.batch(
    ["izakaya_checkins", "izakaya_reviews", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
});

afterAll(async () => {
  // ほかのファイルのテストが users・izakayas を消せるように、合成のクチコミとチェックインの行を残さない
  await env.DB.batch([env.DB.prepare(`DELETE FROM izakaya_checkins`), env.DB.prepare(`DELETE FROM izakaya_reviews`)]);
});

describe("空の DB に入れる（シナリオ 1、SC-008）", () => {
  it("8つのテーブルに合成データの行が入り、DB の印は synthetic で、一時のテーブルは残らない（クチコミは F23）", async () => {
    await seed();
    const d = SYNTHETIC_SEED_DATASET;
    const expected: Record<(typeof DATA_TABLES)[number], number> = {
      tags: d.tags.length,
      izakayas: d.izakayas.length,
      users: d.users.length,
      plans: d.plans.length,
      izakaya_tags: d.izakayaTags.length,
      plan_items: d.planItems.length,
      favorites: d.favorites.length,
      izakaya_reviews: SYNTHETIC_REVIEWS.length,
      izakaya_checkins: SYNTHETIC_CHECKINS.length,
    };
    for (const table of DATA_TABLES) {
      const [row] = await rows<{ n: number }>(`SELECT count(*) AS "n" FROM "${table}"`);
      expect(row!.n, table).toBe(expected[table]);
    }
    expect(await rows(`SELECT "key", "value" FROM "db_meta"`)).toEqual([{ key: "dataset", value: "synthetic" }]);
    const names = (await rows<{ name: string }>(`SELECT "name" FROM "sqlite_master" WHERE "type" = 'table'`)).map((r) => r.name);
    for (const temp of TEMP_TABLES) expect(names).not.toContain(temp);
  });

  it("FR-040 の特徴をすべて含む", async () => {
    await seed();
    const all = await shops();
    const ids = (table: string) => rows<{ id: number }>(`SELECT "id" FROM "${table}" ORDER BY "id"`).then((r) => r.map((x) => x.id));

    // 欠番のある店と旅程表
    const shopIds = await ids("izakayas");
    const planIds = await ids("plans");
    expect(shopIds.at(-1)!).toBeGreaterThan(shopIds.length);
    expect(planIds.at(-1)!).toBeGreaterThan(planIds.length);
    // 紹介文が空の店・タグが複数の店（タグは 5 つ）
    expect(all.some((s) => s.description === null)).toBe(true);
    const tagCounts = await rows<{ n: number }>(`SELECT count(*) AS "n" FROM "izakaya_tags" GROUP BY "izakaya_id"`);
    expect(tagCounts.some((r) => r.n >= 2)).toBe(true);
    expect(await ids("tags")).toHaveLength(5);
    // 名前が空で店の無い旅程表・公開と非公開の旅程表
    const empty = await rows(
      `SELECT "id" FROM "plans" AS "p" WHERE "name" IS NULL AND NOT EXISTS (SELECT 1 FROM "plan_items" AS "i" WHERE "i"."plan_id" = "p"."id")`,
    );
    expect(empty.length).toBeGreaterThanOrEqual(1);
    const publics = await rows<{ is_public: number }>(`SELECT DISTINCT "is_public" FROM "plans" ORDER BY 1`);
    expect(publics.map((r) => r.is_public)).toEqual([0, 1]);
    // 旅程表とお気に入りを持つユーザー・どちらも持たないユーザー
    const owners = await rows<{ id: number; plans: number; favorites: number }>(
      `SELECT "u"."id", (SELECT count(*) FROM "plans" WHERE "user_id" = "u"."id") AS "plans",` +
        ` (SELECT count(*) FROM "favorites" WHERE "user_id" = "u"."id") AS "favorites" FROM "users" AS "u"`,
    );
    expect(owners.some((u) => u.plans > 0 && u.favorites > 0)).toBe(true);
    expect(owners.some((u) => u.plans === 0 && u.favorites === 0)).toBe(true);
    // place_id の無い店・座標の無い店（place_id あり）・非表示の店
    expect(all.some((s) => s.place_id === null)).toBe(true);
    expect(all.some((s) => s.place_id !== null && s.lat === null)).toBe(true);
    expect(all.some((s) => s.hidden === 1)).toBe(true);
    // 取得から 20 日を過ぎた座標の店・30 日を過ぎた座標の店（入れた時刻から見て）
    const refresh = toDbDateTime(locationRefreshCutoff(NOW));
    const expiry = toDbDateTime(locationExpiryCutoff(NOW));
    const fetched = all.map((s) => s.location_fetched_at).filter((t): t is string => t !== null);
    expect(fetched.some((t) => t > refresh)).toBe(true);
    expect(fetched.some((t) => t <= refresh && t > expiry)).toBe(true);
    expect(fetched.some((t) => t <= expiry)).toBe(true);
    // 同じ店を同じ旅程表に2回入れた行（D-014 の確かめ用。F5）
    const twice = await rows(`SELECT "plan_id", "izakaya_id" FROM "plan_items" GROUP BY "plan_id", "izakaya_id" HAVING count(*) >= 2`);
    expect(twice.length).toBeGreaterThanOrEqual(1);
  });

  it("F4 の確かめに使う値が入る（有効な座標のある載せている店 11 以上・タグの偏り・LIKE の店名・お気に入り）", async () => {
    await seed();
    const valid = toDbDateTime(locationExpiryCutoff(NOW));
    const listed = await rows<{ id: number }>(
      `SELECT "id" FROM "izakayas" WHERE "hidden" = 0 AND "place_id" IS NOT NULL AND "location_fetched_at" > '${valid}'`,
    );
    expect(listed.length).toBeGreaterThanOrEqual(11);
    const [tag] = await rows<{ n: number }>(
      `SELECT count(*) AS "n" FROM "izakaya_tags" WHERE "tag_id" = (SELECT min("id") FROM "tags") AND "izakaya_id" IN (` +
        `SELECT "id" FROM "izakayas" WHERE "hidden" = 0 AND "place_id" IS NOT NULL AND "location_fetched_at" > '${valid}')`,
    );
    expect(tag!.n).toBeGreaterThanOrEqual(2);
    expect(tag!.n).toBeLessThanOrEqual(9);
    const names = (await shops()).map((s) => s.name);
    for (const word of ["100%", "a_b", "c\\d", "Bar ABC", "ＡＢＣ"]) expect(names.some((n) => n.includes(word)), word).toBe(true);
    // 合成のユーザー1のお気に入りに、非表示の店と place_id の無い店が入る。作成日時はどれも違う
    const favorites = await rows<{ izakaya_id: number; created_at: string }>(`SELECT "izakaya_id", "created_at" FROM "favorites" WHERE "user_id" = 1`);
    expect(favorites.map((f) => f.izakaya_id)).toEqual(expect.arrayContaining([7, 8]));
    expect(new Set(favorites.map((f) => f.created_at)).size).toBe(favorites.length);
  });

  it("F5 の確かめに使う旅程表が入る（他人の公開の旅程表・載せていない店の入った旅程表・店が 6 件以上の旅程表）", async () => {
    await seed();
    const listedSql = `"i"."hidden" = 0 AND "i"."place_id" IS NOT NULL`;
    // 合成のユーザー2の公開中の旅程表（店 1 件以上）
    const others = await rows<{ id: number }>(
      `SELECT "p"."id" FROM "plans" AS "p" WHERE "p"."user_id" = 2 AND "p"."is_public" = 1 AND EXISTS (SELECT 1 FROM "plan_items" WHERE "plan_id" = "p"."id")`,
    );
    expect(others.length).toBeGreaterThanOrEqual(1);
    // 合成のユーザー1の、先頭が載せていない店で、載せている店も入った旅程表
    const withUnlisted = await rows<{ id: number }>(
      `SELECT "p"."id" FROM "plans" AS "p" WHERE "p"."user_id" = 1` +
        ` AND (SELECT NOT (${listedSql}) FROM "plan_items" AS "x" JOIN "izakayas" AS "i" ON "i"."id" = "x"."izakaya_id" WHERE "x"."plan_id" = "p"."id" ORDER BY "x"."position" LIMIT 1)` +
        ` AND EXISTS (SELECT 1 FROM "plan_items" AS "x" JOIN "izakayas" AS "i" ON "i"."id" = "x"."izakaya_id" WHERE "x"."plan_id" = "p"."id" AND ${listedSql})`,
    );
    expect(withUnlisted.length).toBeGreaterThanOrEqual(1);
    // 合成のユーザー1の、店が 6 件以上の旅程表
    const many = await rows<{ id: number }>(
      `SELECT "plan_id" AS "id" FROM "plan_items" WHERE "plan_id" IN (SELECT "id" FROM "plans" WHERE "user_id" = 1) GROUP BY "plan_id" HAVING count(*) >= 6`,
    );
    expect(many.length).toBeGreaterThanOrEqual(1);
    // 作成日時の新しい順に並べて、番号の大きい順と同じになる（一覧の並びが分かる）
    const byDate = await rows<{ id: number }>(`SELECT "id" FROM "plans" ORDER BY "created_at" DESC, "id" DESC`);
    expect(byDate.map((r) => r.id)).toEqual(byDate.map((r) => r.id).sort((a, b) => b - a));
  });

  it("どの店も、緯度・経度・取得日時が3つとも有るか3つとも無い（FR-005）", async () => {
    await seed();
    for (const s of await shops()) {
      const present = [s.lat, s.lng, s.location_fetched_at].filter((v) => v !== null).length;
      expect([0, 3], `店 ${s.id}`).toContain(present);
    }
  });

  it("place_id は店の確認のテーブルで選んだものと同じで、確認の結果と問い合わせの記録は無い", async () => {
    await seed();
    for (const s of await shops()) {
      expect(s.sheet_place_id, `店 ${s.id}`).toBe(s.place_id);
      expect(s.place_id_status, `店 ${s.id}`).toBeNull();
      expect(s.location_checked_at, `店 ${s.id}`).toBeNull();
    }
  });

  it("参照の壊れが無い（すべてのマイグレーションを当てた DB。FR-046）", async () => {
    await seed();
    expect(await rows(`PRAGMA foreign_key_check`)).toEqual([]);
  });
});

describe("もう一度入れる（シナリオ 2、SC-008）", () => {
  it("1時間後にもう一度入れても、行の数も値も変わらない（座標の取得日時も）", async () => {
    await seed();
    const before = await dump();
    await seed(at(HOUR));
    expect(await dump()).toEqual(before);
  });

  it("15 日後に入れると、古さの区分が変わった店の座標の取得日時だけを入れ直す（ほかの店は変えない）", async () => {
    /** 取得日時の古さの区分（新しい・20 日を過ぎた・30 日を過ぎた） */
    const age = (t: string, now: Date) =>
      t > toDbDateTime(locationRefreshCutoff(now)) ? "fresh" : t > toDbDateTime(locationExpiryCutoff(now)) ? "over20" : "over30";
    await seed();
    const first = await shops();
    const later = at(15 * DAY);
    await seed(later);
    const second = new Map((await shops()).map((s) => [s.id, s]));
    const rewritten: number[] = [];
    for (const old of first) {
      const s = second.get(old.id)!;
      const t = old.location_fetched_at;
      if (t === null) {
        expect(s, `店 ${old.id}`).toEqual(old);
      } else if (age(t, later) === age(t, NOW)) {
        // 15 日後から見ても同じ区分なら、変えない
        expect(s, `店 ${old.id}`).toEqual(old);
      } else {
        // 区分が変わった店は、入れた時刻から見て元の区分になるように、取得日時だけを入れ直す（緯度・経度は同じ）
        rewritten.push(old.id);
        expect(age(s.location_fetched_at!, later), `店 ${old.id}`).toBe(age(t, NOW));
        expect({ ...s, location_fetched_at: t }, `店 ${old.id}`).toEqual(old);
      }
    }
    // 20 日を過ぎた店（入れた時刻の 21 日前）は、15 日後には 30 日を過ぎるので、入れ直す。新しい店（1 日前）と 30 日を過ぎた店は変えない
    expect(rewritten).toHaveLength(1);
  });
});

describe("合成の行を消したり変えたりしても、元に戻る（S-07）", () => {
  it("消した行・変えた行・place_id・非表示・座標が戻り、新しいサイトで作った行は残る", async () => {
    await seed();
    const before = await dump();
    const t = toDbDateTime(at(HOUR));
    await env.DB.batch(
      [
        // 消す（子から親の順）
        `DELETE FROM "favorites" WHERE "id" = 1`,
        `DELETE FROM "plan_items" WHERE "plan_id" = 4`,
        `DELETE FROM "plans" WHERE "id" = 4`,
        `DELETE FROM "izakaya_tags" WHERE "izakaya_id" = 1 AND "tag_id" = 1`,
        // 変える
        `UPDATE "izakayas" SET "name" = '変えた店名', "sort_order" = 99, "updated_at" = '${t}' WHERE "id" = 1`,
        `UPDATE "plans" SET "is_public" = 0, "updated_at" = '${t}' WHERE "id" = 1`,
        `UPDATE "plan_items" SET "position" = 5 WHERE "id" = 2`,
        // 2つの店の place_id を入れ替え、非表示・座標・確認の記録を変える
        `UPDATE "izakayas" SET "place_id" = NULL, "sheet_place_id" = NULL WHERE "id" IN (1, 2)`,
        `UPDATE "izakayas" SET "place_id" = 'synthetic-place-0002', "sheet_place_id" = 'synthetic-place-0002', "hidden" = 1 WHERE "id" = 1`,
        `UPDATE "izakayas" SET "place_id" = 'synthetic-place-0001', "sheet_place_id" = 'synthetic-place-0001' WHERE "id" = 2`,
        `UPDATE "izakayas" SET "lat" = 35.0, "lng" = 136.0, "location_fetched_at" = '${t}' WHERE "id" = 2`,
        `UPDATE "izakayas" SET "lat" = NULL, "lng" = NULL, "location_fetched_at" = NULL WHERE "id" = 4`,
        `UPDATE "izakayas" SET "location_checked_at" = '${t}', "place_id_status" = 'not_found' WHERE "id" = 5`,
        // 新しいサイトで作った行（合成データに無い番号）
        `INSERT INTO "plans" ("user_id", "name", "is_public", "description", "created_at", "updated_at") VALUES (3, '新しいサイトの旅程表', 0, NULL, '${t}', '${t}')`,
        `INSERT INTO "favorites" ("user_id", "izakaya_id", "created_at") VALUES (3, 2, '${t}')`,
      ].map((s) => env.DB.prepare(s)),
    );
    const [newPlan] = await rows<{ id: number }>(`SELECT "id" FROM "plans" WHERE "name" = '新しいサイトの旅程表'`);
    const [newFavorite] = await rows<{ id: number }>(`SELECT "id" FROM "favorites" WHERE "user_id" = 3`);

    const again = at(2 * HOUR);
    await seed(again);

    const after = await dump();
    // 合成データの行は元のとおり（新しいサイトで作った行を除いて比べる。座標の取得日時は下で比べる）
    const withoutFetchedAt = (rows: unknown[]) => rows.map((r) => ({ ...(r as Shop), location_fetched_at: undefined }));
    for (const table of [...DATA_TABLES, "db_meta"]) {
      const kept = after[table]!.filter((r) => {
        const row = r as { id?: number };
        if (table === "plans") return row.id !== newPlan!.id;
        if (table === "favorites") return row.id !== newFavorite!.id;
        return true;
      });
      if (table === "izakayas") expect(withoutFetchedAt(kept), table).toEqual(withoutFetchedAt(before[table]!));
      else expect(kept, table).toEqual(before[table]);
    }
    // 座標を変えた店（2・4）は、入れ直した時刻から取得日時を決め直す。座標を変えていない店は、取得日時も変えない
    const fetchedAt = (rows: unknown[], id: number) => (rows as Shop[]).find((r) => r.id === id)!.location_fetched_at;
    expect(fetchedAt(after.izakayas!, 2)).toBe(toDbDateTime(locationFetchedAt("fresh", again)));
    expect(fetchedAt(after.izakayas!, 4)).toBe(toDbDateTime(locationFetchedAt("over20", again)));
    for (const id of [1, 5, 6, 7, 8]) expect(fetchedAt(after.izakayas!, id), `店 ${id}`).toBe(fetchedAt(before.izakayas!, id));
    // 新しいサイトで作った行は残る（番号も変わらない）
    expect(after.plans!.some((r) => (r as { id: number }).id === newPlan!.id)).toBe(true);
    expect(after.favorites!.some((r) => (r as { id: number }).id === newFavorite!.id)).toBe(true);
    // 消した合成の行は、同じ番号で戻る
    expect((await rows(`SELECT "id" FROM "plans" WHERE "id" = 4`)).length).toBe(1);
    expect(await rows(`PRAGMA foreign_key_check`)).toEqual([]);
  });
});

describe("止まる（FR-042、S-07）", () => {
  it("移行データの印の DB には、何も書かずに止まる", async () => {
    const t = toDbDateTime(NOW);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO "db_meta" ("key", "value") VALUES ('dataset', 'migration')`),
      env.DB.prepare(`INSERT INTO "tags" ("name", "sort_order", "created_at", "updated_at") VALUES ('移行のタグ', 1, '${t}', '${t}')`),
    ]);
    const before = await dump();
    await expect(seed()).rejects.toThrow(/CHECK constraint failed: .*db_is_migration/);
    expect(await dump()).toEqual(before);
  });

  it("印が無く行がある DB には、何も書かずに止まる", async () => {
    const t = toDbDateTime(NOW);
    await env.DB.prepare(`INSERT INTO "tags" ("name", "sort_order", "created_at", "updated_at") VALUES ('印の無いタグ', 1, '${t}', '${t}')`).run();
    const before = await dump();
    await expect(seed()).rejects.toThrow(/CHECK constraint failed: .*db_has_rows_without_marker/);
    expect(await dump()).toEqual(before);
  });
});

describe("実データの値が無い（シナリオ 3、FR-041）", () => {
  it("Google アカウントの ID と place_id は合成の形で、メールアドレスは DB にも文にも無い", async () => {
    await seed();
    for (const u of await rows<{ google_sub: string }>(`SELECT "google_sub" FROM "users"`)) {
      expect(u.google_sub).toMatch(/^synthetic-user-\d{4}$/);
    }
    for (const s of await shops()) {
      if (s.place_id !== null) expect(s.place_id).toMatch(/^synthetic-place-\d{4}$/);
      expect(s.name).toMatch(/^架空酒場 /);
    }
    expect(JSON.stringify(await dump())).not.toContain("@");
    expect([...buildSeedStatements(NOW), ...syntheticReviewStatements(), ...syntheticCheckinStatements()].join("\n")).not.toContain("example.invalid");
  });
});

describe("合成のクチコミ（F23。specs/023-izakaya-reviews の tasks.md T006）", () => {
  type ReviewRow = { id: number; izakaya_id: number; user_id: number; display: string; display_name: string | null; body: string; day_jst: string };
  const reviewRows = () =>
    rows<ReviewRow>(`SELECT "id", "izakaya_id", "user_id", "display", "display_name", "body", "day_jst" FROM "izakaya_reviews" ORDER BY "id"`);

  it("合成のクチコミの行が、合成データと同じ値で入る（番号は 700001 から、書く人は合成データにすでにいるユーザー）", async () => {
    await seed();
    expect(await reviewRows()).toEqual(
      SYNTHETIC_REVIEWS.map((r) => ({
        id: r.id,
        izakaya_id: r.izakayaId,
        user_id: r.userId,
        display: r.display,
        display_name: r.displayName,
        body: r.body,
        day_jst: r.dayJst,
      })),
    );
    // ユーザーは合成データの人だけ（クチコミのために足さない。ユーザーの番号の記録も変わらない）
    expect(await rows(`SELECT "id" FROM "users" ORDER BY "id"`)).toEqual(SYNTHETIC_SEED_DATASET.users.map((u) => ({ id: u.id })));
    expect(await rows(`SELECT "seq" FROM "sqlite_sequence" WHERE "name" = 'users'`)).toEqual([{ seq: Math.max(...SYNTHETIC_SEED_DATASET.users.map((u) => u.id)) }]);
    expect(await rows(`PRAGMA foreign_key_check`)).toEqual([]);
  });

  it("合成のクチコミの本文は整えた後の形で検証を通り（200 書記素まで）、request_id は小文字の UUID", () => {
    for (const r of SYNTHETIC_REVIEWS) {
      expect(normalizeReviewBody(r.body)).toBe(r.body);
      expect(validateReviewForm({ body: r.body, display: r.display }).ok).toBe(true);
      expect(isReviewRequestId(r.requestId)).toBe(true);
    }
  });

  it("2回入れても同じ結果（クチコミの行の数・番号・値が変わらない。upsert）", async () => {
    await seed();
    const first = await reviewRows();
    const firstUsers = await rows(`SELECT * FROM "users" ORDER BY "id"`);
    await seed(at(HOUR));
    expect(await reviewRows()).toEqual(first);
    expect(await rows(`SELECT * FROM "users" ORDER BY "id"`)).toEqual(firstUsers);
  });

  it("消したり変えたりした合成のクチコミは戻り、新しいサイトで書いたクチコミは残る", async () => {
    await seed();
    const before = await reviewRows();
    const first = SYNTHETIC_REVIEWS[0]!;
    const t = toDbDateTime(at(HOUR));
    await env.DB.batch(
      [
        `DELETE FROM "izakaya_reviews" WHERE "id" = ${first.id}`,
        `UPDATE "izakaya_reviews" SET "body" = '変えた本文' WHERE "id" = ${SYNTHETIC_REVIEWS[1]!.id}`,
        `INSERT INTO "izakaya_reviews" ("izakaya_id", "user_id", "request_id", "display", "display_name", "body", "day_jst", "created_at", "updated_at") ` +
          `VALUES (1, 3, '00000000-0000-4000-8000-0000000b0001', 'anonymous', NULL, '新しいサイトのクチコミ', '2026-12-06', '${t}', '${t}')`,
      ].map((s) => env.DB.prepare(s)),
    );
    await seed(at(2 * HOUR));
    const after = await reviewRows();
    expect(after.filter((r) => r.body !== "新しいサイトのクチコミ")).toEqual(before);
    const added = after.find((r) => r.body === "新しいサイトのクチコミ")!;
    // 新しいサイトで書いた行の番号は、合成のクチコミの番号の後
    expect(added.id).toBeGreaterThan(SYNTHETIC_REVIEWS.at(-1)!.id);
  });

  it("移行データの印の DB には、クチコミも書かずに止まる", async () => {
    const t = toDbDateTime(NOW);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO "db_meta" ("key", "value") VALUES ('dataset', 'migration')`),
      env.DB.prepare(`INSERT INTO "tags" ("name", "sort_order", "created_at", "updated_at") VALUES ('移行のタグ', 1, '${t}', '${t}')`),
    ]);
    await expect(seed()).rejects.toThrow(/CHECK constraint failed/);
    expect(await reviewRows()).toEqual([]);
    expect(await rows(`SELECT "id" FROM "users"`)).toEqual([]);
  });
});

describe("合成のチェックイン（F24。specs/024-izakaya-checkins の tasks.md T006）", () => {
  type CheckinRow = { id: number; izakaya_id: number; user_id: number; visit_day: string; created_at: string };
  const checkinRows = () => rows<CheckinRow>(`SELECT * FROM "izakaya_checkins" ORDER BY "id"`);

  it("合成のチェックインの行が、合成データと同じ値で入る（ユーザーは足さない）", async () => {
    await seed();
    expect(await checkinRows()).toEqual(
      SYNTHETIC_CHECKINS.map((c) => ({ id: c.id, izakaya_id: c.izakayaId, user_id: c.userId, visit_day: c.visitDay, created_at: c.createdAt })),
    );
    expect(await rows(`SELECT "id" FROM "users" ORDER BY "id"`)).toEqual(SYNTHETIC_SEED_DATASET.users.map((u) => ({ id: u.id })));
    expect(await rows(`PRAGMA foreign_key_check`)).toEqual([]);
  });

  it("2回入れても同じ結果（行の数・番号・値が変わらない。upsert）", async () => {
    await seed();
    const first = await checkinRows();
    await seed(at(HOUR));
    expect(await checkinRows()).toEqual(first);
  });

  it("消した合成のチェックインは戻り、新しいサイトでした行は残る", async () => {
    await seed();
    const before = await checkinRows();
    const first = SYNTHETIC_CHECKINS[0]!;
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM "izakaya_checkins" WHERE "id" = ?1`).bind(first.id),
      env.DB.prepare(`INSERT INTO "izakaya_checkins" ("izakaya_id", "user_id", "visit_day", "created_at") VALUES (10, 3, '2026-12-06', ?1)`).bind(
        toDbDateTime(NOW),
      ),
    ]);
    await seed(at(2 * HOUR));
    const after = await checkinRows();
    expect(after.filter((r) => r.visit_day !== "2026-12-06" || r.user_id !== 3)).toEqual(before);
    const added = after.find((r) => r.user_id === 3 && r.visit_day === "2026-12-06")!;
    expect(added.id).toBeGreaterThan(SYNTHETIC_CHECKINS.at(-1)!.id);
  });
});
