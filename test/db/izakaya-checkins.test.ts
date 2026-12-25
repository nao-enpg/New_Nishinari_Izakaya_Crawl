// チェックインの文の結合テスト（app/lib/checkins.server.ts。specs/024-izakaya-checkins の data-model.md の 1・3・7、research.md R-04・R-05・R-09、
// FR-004・FR-006・FR-019、tasks.md T003）。ローカルの D1（マイグレーション 0007 まで。合成データ。モックにしない）で確かめる。
// 合成データは scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET（ユーザー 1〜3、載せている店・非表示の店・place_id の無い店・座標の無い店）。
// チェックインの行は、このファイルの中で createCheckin か直接の INSERT で作る（合成データのチェックインには頼らない）。
import { env } from "cloudflare:workers";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  checkinCountsStatement,
  checkinVisitStatement,
  createCheckin,
  toVisitCounts,
  toVisitSummary,
} from "../../app/lib/checkins.server";
import { CHECKIN_DAILY_LIMIT } from "../../app/lib/checkins/rules";
import { toDbDateTime } from "../../app/lib/db-datetime";
import { locationExpiryCutoff } from "../../app/lib/izakaya-rules";
import { buildSeedStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
/** 日本時間 2026-12-16 の昼（朝5時区切りの日付も 2026-12-16） */
const NOW = new Date("2026-12-16T03:00:00.000Z");
const DAY = "2026-12-16";
const PREVIOUS_DAY = "2026-12-15";
/** 日本時間 2026-12-17 の 4:59（朝5時区切りでは 2026-12-16）と 5:00（2026-12-17） */
const BEFORE_FIVE = new Date("2026-12-16T19:59:00.000Z");
const AFTER_FIVE = new Date("2026-12-16T20:00:00.000Z");

const TABLES = [
  "izakaya_checkins",
  "izakaya_reviews",
  "sessions",
  "favorites",
  "plan_items",
  "izakaya_tags",
  "plans",
  "users",
  "izakayas",
  "tags",
  "db_meta",
  "sqlite_sequence",
];

/** 座標が新しい載せている店（合成データの fresh） */
const LOCATED = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null && e.location?.age === "fresh").map((e) => e.izakayaId);
const SHOP = LOCATED[0]!;
const OTHER_SHOP = LOCATED[1]!;
const NO_LOCATION_SHOP = SYNTHETIC_SEED_EXTRAS.find((e) => !e.hidden && e.placeId !== null && e.location === null)!.izakayaId;
const HIDDEN_SHOP = SYNTHETIC_SEED_EXTRAS.find((e) => e.hidden && e.placeId !== null)!.izakayaId;
const NO_PLACE_SHOP = SYNTHETIC_SEED_EXTRAS.find((e) => e.placeId === null)!.izakayaId;
const MISSING_SHOP = 999_999;

/** 合成のユーザー（合成データの 1〜3） */
const USER = 1;
const OTHER_USER = 2;

beforeEach(async () => {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  await env.DB.batch(buildSeedStatements(SEED_TIME).map((s) => env.DB.prepare(s)));
});

afterAll(async () => {
  // ほかのファイルのテストが users・izakayas を消せるように、チェックインの行を残さない
  await env.DB.prepare(`DELETE FROM izakaya_checkins`).run();
});

type CheckinRow = { id: number; izakaya_id: number; user_id: number; visit_day: string; created_at: string };

async function checkinRows(): Promise<CheckinRow[]> {
  return (await env.DB.prepare(`SELECT * FROM izakaya_checkins ORDER BY id`).all<CheckinRow>()).results;
}

/** 行を直接入れる（上限・回数の準備） */
async function insertCheckins(rows: { izakayaId: number; userId?: number; day?: string }[]): Promise<void> {
  if (rows.length === 0) return;
  const statements = rows.map((r) =>
    env.DB.prepare(`INSERT INTO izakaya_checkins (izakaya_id, user_id, visit_day, created_at) VALUES (?1, ?2, ?3, ?4)`).bind(
      r.izakayaId,
      r.userId ?? USER,
      r.day ?? DAY,
      toDbDateTime(NOW),
    ),
  );
  for (let i = 0; i < statements.length; i += 50) await env.DB.batch(statements.slice(i, i + 50));
}

/**
 * 上限の準備に使う店（合成データは 27 店で 30 店に足りないので、このファイルの中で非表示の店を足す。番号は 900001 から）。
 * チェックインの数え上げは店の状態を見ない（その日の本人の行の数だけ）ので、非表示の店の行も数に入る
 */
async function fillerShops(n: number): Promise<number[]> {
  const ids = Array.from({ length: n }, (_, i) => 900_001 + i);
  const at = toDbDateTime(SEED_TIME);
  await env.DB.batch(
    ids.map((id) =>
      env.DB.prepare(
        `INSERT INTO izakayas (id, name, sort_order, hidden, created_at, updated_at) VALUES (?1, ?2, ?1, 1, ?3, ?3) ON CONFLICT (id) DO NOTHING`,
      ).bind(id, `合成の上限用の店${id}`, at),
    ),
  );
  return ids;
}

function checkin(overrides: Partial<Parameters<typeof createCheckin>[1]> = {}) {
  return createCheckin(env.DB, { userId: USER, izakayaId: SHOP, now: NOW, ...overrides });
}

async function readCounts(userId: number): Promise<Record<number, number>> {
  return toVisitCounts(await checkinCountsStatement(env.DB, userId).all());
}

async function readVisit(userId: number, izakayaId: number, today: string) {
  return toVisitSummary(await checkinVisitStatement(env.DB, userId, izakayaId, today).all());
}

/** prepare() に渡った文を記録する D1 の包み（中身は本物のローカルの D1） */
function recordingDb() {
  const queries: string[] = [];
  const db = {
    prepare: (query: string) => {
      queries.push(query);
      return env.DB.prepare(query);
    },
    batch: <T>(statements: D1PreparedStatement[]) => env.DB.batch<T>(statements),
  };
  return { db, queries };
}

describe("合成データの前提", () => {
  it("座標の新しい店が 2 店以上、座標の無い載せている店・非表示の店・place_id の無い店がある", () => {
    expect(LOCATED.length).toBeGreaterThanOrEqual(2);
    expect([NO_LOCATION_SHOP, HIDDEN_SHOP, NO_PLACE_SHOP].every((id) => Number.isInteger(id))).toBe(true);
  });
});

describe("書く（data-model.md の 3.2。createCheckin）", () => {
  it("行の値は店・本人・朝5時区切りの日付・渡した時刻。応答の回数は 1 回で最後の日はその日", async () => {
    expect(await checkin()).toStrictEqual({ outcome: "created", visits: { count: 1, lastDay: DAY } });
    expect(await checkinRows()).toStrictEqual([
      { id: expect.any(Number), izakaya_id: SHOP, user_id: USER, visit_day: DAY, created_at: toDbDateTime(NOW) },
    ]);
  });

  it("同じ人・店・日の2回目は行を作らず already。回数は1回目と同じ", async () => {
    await checkin();
    expect(await checkin({ now: new Date(NOW.getTime() + 60_000) })).toStrictEqual({ outcome: "already", visits: { count: 1, lastDay: DAY } });
    expect(await checkinRows()).toHaveLength(1);
  });

  it("同じ人・店・日を同時に2回送っても、行は1行だけで、片方が created・もう片方が already（二重に記録しない）", async () => {
    const results = await Promise.all([checkin(), checkin({ now: new Date(NOW.getTime() + 1) })]);
    expect(results.map((r) => r.outcome).sort()).toEqual(["already", "created"]);
    for (const result of results) expect(result).toMatchObject({ visits: { count: 1, lastDay: DAY } });
    expect(await checkinRows()).toHaveLength(1);
  });

  it("同時に5回送っても1行だけ", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, (_, i) => checkin({ now: new Date(NOW.getTime() + i) })));
    expect(results.filter((r) => r.outcome === "created")).toHaveLength(1);
    expect(await checkinRows()).toHaveLength(1);
  });

  it("朝5時の前と後は別の日で2行", async () => {
    expect(await checkin({ now: BEFORE_FIVE })).toStrictEqual({ outcome: "created", visits: { count: 1, lastDay: DAY } });
    expect(await checkin({ now: AFTER_FIVE })).toStrictEqual({ outcome: "created", visits: { count: 2, lastDay: "2026-12-17" } });
    expect((await checkinRows()).map((r) => r.visit_day)).toEqual([DAY, "2026-12-17"]);
  });

  it("前の日の回数も数え、最後の日は新しい日", async () => {
    await insertCheckins([
      { izakayaId: SHOP, day: "2026-11-01" },
      { izakayaId: SHOP, day: PREVIOUS_DAY },
    ]);
    expect(await checkin()).toStrictEqual({ outcome: "created", visits: { count: 3, lastDay: DAY } });
  });

  it("その日に 29 店なら 30 店目を作れ、30 店あれば limited（行を作らない）", async () => {
    const shops = await fillerShops(CHECKIN_DAILY_LIMIT);
    await insertCheckins(shops.slice(0, CHECKIN_DAILY_LIMIT - 1).map((izakayaId) => ({ izakayaId })));
    expect((await checkin()).outcome).toBe("created");
    expect(await checkin({ izakayaId: OTHER_SHOP })).toStrictEqual({ outcome: "limited" });
    expect(await checkinRows()).toHaveLength(CHECKIN_DAILY_LIMIT);
  });

  it("上限の日でも、済んだ店には already（上限より先）", async () => {
    const shops = await fillerShops(CHECKIN_DAILY_LIMIT);
    await insertCheckins([{ izakayaId: SHOP }, ...shops.slice(0, CHECKIN_DAILY_LIMIT - 1).map((izakayaId) => ({ izakayaId }))]);
    expect(await checkin()).toStrictEqual({ outcome: "already", visits: { count: 1, lastDay: DAY } });
  });

  it("前の日の行とほかの人の行は、上限に数えない", async () => {
    const shops = await fillerShops(CHECKIN_DAILY_LIMIT);
    await insertCheckins([
      ...shops.slice(0, CHECKIN_DAILY_LIMIT).map((izakayaId) => ({ izakayaId, day: PREVIOUS_DAY })),
      ...shops.slice(0, CHECKIN_DAILY_LIMIT).map((izakayaId) => ({ izakayaId, userId: OTHER_USER })),
    ]);
    expect((await checkin()).outcome).toBe("created");
  });

  it.each([
    ["非表示の店", () => HIDDEN_SHOP],
    ["place_id の無い店", () => NO_PLACE_SHOP],
    ["無い店", () => MISSING_SHOP],
  ])("%s は not_found（行を作らない）", async (_name, shop) => {
    expect(await checkin({ izakayaId: shop() })).toStrictEqual({ outcome: "not_found" });
    expect(await checkinRows()).toHaveLength(0);
  });

  it("座標の無い店は no_location（行を作らない）", async () => {
    expect(await checkin({ izakayaId: NO_LOCATION_SHOP })).toStrictEqual({ outcome: "no_location" });
    expect(await checkinRows()).toHaveLength(0);
  });

  it("緯度経度があっても取得日時が無い店は no_location", async () => {
    await env.DB.prepare(`UPDATE izakayas SET location_fetched_at = NULL WHERE id = ?1`).bind(SHOP).run();
    expect(await checkin()).toStrictEqual({ outcome: "no_location" });
  });

  it("取得から 30 日ちょうど（isLocationValid が偽になる境）は no_location、1 秒新しければ作れる", async () => {
    const cutoff = locationExpiryCutoff(NOW);
    await env.DB.prepare(`UPDATE izakayas SET location_fetched_at = ?2 WHERE id = ?1`).bind(SHOP, toDbDateTime(cutoff)).run();
    expect(await checkin()).toStrictEqual({ outcome: "no_location" });
    await env.DB.prepare(`UPDATE izakayas SET location_fetched_at = ?2 WHERE id = ?1`)
      .bind(SHOP, toDbDateTime(new Date(cutoff.getTime() + 1000)))
      .run();
    expect((await checkin()).outcome).toBe("created");
  });

  it("済んだ店は、座標が切れても already（済みが先）", async () => {
    await checkin();
    await env.DB.prepare(`UPDATE izakayas SET lat = NULL, lng = NULL, location_fetched_at = NULL WHERE id = ?1`).bind(SHOP).run();
    expect(await checkin()).toStrictEqual({ outcome: "already", visits: { count: 1, lastDay: DAY } });
  });

  it("値は文に埋め込まない（prepare に渡る文に番号が入らない）", async () => {
    const { db, queries } = recordingDb();
    await createCheckin(db, { userId: 654321, izakayaId: 123456, now: NOW });
    expect(queries.length).toBeGreaterThan(0);
    for (const query of queries) {
      expect(query).not.toContain("123456");
      expect(query).not.toContain("654321");
      expect(query).not.toContain(DAY);
    }
  });
});

describe("回数（data-model.md の 3.1）", () => {
  it("一覧・マイページの文は本人の店ごとの回数だけ（0回の店は無い、ほかの人の行は入らない）", async () => {
    await insertCheckins([
      { izakayaId: SHOP, day: "2026-12-01" },
      { izakayaId: SHOP, day: "2026-12-02" },
      { izakayaId: SHOP, day: "2026-12-03" },
      { izakayaId: OTHER_SHOP, day: "2026-12-01" },
      { izakayaId: LOCATED[2]!, userId: OTHER_USER },
    ]);
    expect(await readCounts(USER)).toStrictEqual({ [SHOP]: 3, [OTHER_SHOP]: 1 });
    expect(await readCounts(OTHER_USER)).toStrictEqual({ [LOCATED[2]!]: 1 });
    expect(await readCounts(3)).toStrictEqual({});
  });

  it("詳細の文は本人のその店の回数・最後の日・今日の有無", async () => {
    await insertCheckins([
      { izakayaId: SHOP, day: "2026-12-01" },
      { izakayaId: SHOP, day: PREVIOUS_DAY },
      { izakayaId: SHOP, userId: OTHER_USER },
    ]);
    expect(await readVisit(USER, SHOP, DAY)).toStrictEqual({ count: 2, lastDay: PREVIOUS_DAY, today: false });
    expect(await readVisit(USER, SHOP, PREVIOUS_DAY)).toStrictEqual({ count: 2, lastDay: PREVIOUS_DAY, today: true });
    expect(await readVisit(OTHER_USER, SHOP, DAY)).toStrictEqual({ count: 1, lastDay: DAY, today: true });
  });

  it("0回なら回数 0・最後の日 null・今日は偽", async () => {
    expect(await readVisit(USER, SHOP, DAY)).toStrictEqual({ count: 0, lastDay: null, today: false });
  });
});

describe("列と索引（FR-004・FR-019）", () => {
  it("列は番号・店・ユーザー・日付・作った日時だけ（座標・距離・粗さ・IP・メール・Google の ID が無い）", async () => {
    const columns = (await env.DB.prepare(`PRAGMA table_info('izakaya_checkins')`).all<{ name: string }>()).results.map((c) => c.name);
    expect(columns.sort()).toEqual(["created_at", "id", "izakaya_id", "user_id", "visit_day"]);
  });

  it("書く文の数え上げは izakaya_checkins_user_id_visit_day_idx を、一覧の文は一意の索引を使う（EXPLAIN QUERY PLAN）", async () => {
    const countPlan = await env.DB.prepare(
      `EXPLAIN QUERY PLAN SELECT COUNT(*) FROM izakaya_checkins WHERE user_id = ?1 AND visit_day = ?2`,
    )
      .bind(USER, DAY)
      .all<{ detail: string }>();
    expect(countPlan.results.map((r) => r.detail).join("\n")).toContain("izakaya_checkins_user_id_visit_day_idx");

    const { db, queries } = recordingDb();
    checkinCountsStatement(db, USER);
    checkinVisitStatement(db, USER, SHOP, DAY);
    const binds = [[USER], [USER, SHOP, DAY]] as const;
    for (const [index, query] of queries.entries()) {
      const plan = await env.DB.prepare(`EXPLAIN QUERY PLAN ${query}`)
        .bind(...binds[index]!)
        .all<{ detail: string }>();
      expect(plan.results.map((r) => r.detail).join("\n")).toContain("izakaya_checkins_user_id_izakaya_id_visit_day_key");
    }
  });
});
