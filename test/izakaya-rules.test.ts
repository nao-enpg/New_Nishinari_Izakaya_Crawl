// 店の表示と座標の有効の決まり（app/lib/izakaya-rules.ts。specs/002-data-migration の FR-004・FR-030、research.md R-10、
// data-model.md の「決まり」）。1行の判定の関数と、Prisma の where の形が、同じ行で同じ結果になることを、ローカルの D1 で確かめる。
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import type { Prisma } from "../app/generated/prisma/client";
import { createDb } from "../app/lib/db.server";
import { toDbDateTime } from "../app/lib/db-datetime";
import {
  LOCATION_RECHECK_DAYS,
  LOCATION_REFRESH_DAYS,
  LOCATION_REFRESH_LIMIT,
  LOCATION_VALID_DAYS,
  isListed,
  isLocationValid,
  listedWhere,
  locationRefreshWhere,
  locationValidWhere,
  needsLocationRefresh,
} from "../app/lib/izakaya-rules";

const DAY = 86_400_000;
const NOW = new Date("2026-12-06T03:00:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

type Row = {
  id: number;
  hidden: boolean;
  placeId: string | null;
  locationFetchedAt: Date | null;
  locationCheckedAt: Date | null;
};

async function insert(rows: Row[]): Promise<void> {
  const stmt = env.DB.prepare(
    `INSERT INTO "izakayas" ("id", "name", "sort_order", "hidden", "place_id", "lat", "lng", "location_fetched_at", "location_checked_at", "created_at", "updated_at")
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const created = toDbDateTime(ago(400 * DAY));
  await env.DB.batch(
    rows.map((r) =>
      stmt.bind(
        r.id,
        `合成の店 ${r.id}`,
        r.id,
        r.hidden ? 1 : 0,
        r.placeId,
        r.locationFetchedAt ? 34.65 : null,
        r.locationFetchedAt ? 135.5 : null,
        r.locationFetchedAt ? toDbDateTime(r.locationFetchedAt) : null,
        r.locationCheckedAt ? toDbDateTime(r.locationCheckedAt) : null,
        created,
        created,
      ),
    ),
  );
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM "izakayas"').run();
});

/** DB から全部の行を読み、関数で選んだ番号と、where で選んだ番号を返す */
async function compare(
  fn: (row: Row) => boolean,
  where: Prisma.IzakayaWhereInput,
): Promise<{ byFunction: number[]; byWhere: number[] }> {
  const db = createDb(env.DB);
  const all = await db.izakaya.findMany({
    select: { id: true, hidden: true, placeId: true, locationFetchedAt: true, locationCheckedAt: true },
    orderBy: { id: "asc" },
  });
  const selected = await db.izakaya.findMany({ where, select: { id: true }, orderBy: { id: "asc" } });
  return { byFunction: all.filter(fn).map((r) => r.id), byWhere: selected.map((r) => r.id) };
}

describe("定数（1か所にだけ置く）", () => {
  it("有効 30 日・取り直し 20 日・問い合わせの間隔 1 日・1回 10 店", () => {
    expect(LOCATION_VALID_DAYS).toBe(30);
    expect(LOCATION_REFRESH_DAYS).toBe(20);
    expect(LOCATION_RECHECK_DAYS).toBe(1);
    expect(LOCATION_REFRESH_LIMIT).toBe(10);
  });
});

describe("一覧などに出す店（FR-004、C-019）", () => {
  const base = { locationFetchedAt: null, locationCheckedAt: null };

  it("非表示でなく、place_id がある店だけ", () => {
    expect(isListed({ hidden: false, placeId: "synthetic-place-0001" })).toBe(true);
    expect(isListed({ hidden: true, placeId: "synthetic-place-0001" })).toBe(false);
    expect(isListed({ hidden: false, placeId: null })).toBe(false);
    expect(isListed({ hidden: true, placeId: null })).toBe(false);
  });

  it("Prisma の where の形と、1行の判定の関数が同じ店を選ぶ", async () => {
    await insert([
      { id: 1, hidden: false, placeId: "synthetic-place-0001", ...base },
      { id: 2, hidden: true, placeId: "synthetic-place-0002", ...base },
      { id: 3, hidden: false, placeId: null, ...base },
      { id: 4, hidden: true, placeId: null, ...base },
    ]);
    const r = await compare(isListed, listedWhere());
    expect(r.byFunction).toEqual([1]);
    expect(r.byWhere).toEqual(r.byFunction);
  });
});

describe("座標が有効（取得から 30 日まで。FR-030、C-007）", () => {
  const row = (id: number, fetchedAt: Date | null): Row => ({
    id,
    hidden: false,
    placeId: `synthetic-place-${String(id).padStart(4, "0")}`,
    locationFetchedAt: fetchedAt,
    locationCheckedAt: fetchedAt,
  });

  it("取得日時が、今から 30 日前より新しいときだけ有効", () => {
    expect(isLocationValid(row(1, NOW), NOW)).toBe(true);
    expect(isLocationValid(row(2, ago(30 * DAY - 1)), NOW)).toBe(true);
    expect(isLocationValid(row(3, ago(30 * DAY)), NOW)).toBe(false);
    expect(isLocationValid(row(4, ago(30 * DAY + 1)), NOW)).toBe(false);
    expect(isLocationValid(row(5, null), NOW)).toBe(false);
  });

  it("Prisma の where の形と、1行の判定の関数が同じ店を選ぶ", async () => {
    await insert([
      row(1, NOW),
      row(2, ago(30 * DAY - 1)),
      row(3, ago(30 * DAY)),
      row(4, ago(30 * DAY + 1)),
      row(5, null),
    ]);
    const r = await compare((x) => isLocationValid(x, NOW), locationValidWhere(NOW));
    expect(r.byFunction).toEqual([1, 2]);
    expect(r.byWhere).toEqual(r.byFunction);
  });
});

describe("座標を取り直す店（取得から 20 日、前の問い合わせから 1 日。FR-028・FR-032）", () => {
  const p = (id: number) => `synthetic-place-${String(id).padStart(4, "0")}`;
  const rows: Row[] = [
    // 座標が無く、問い合わせたことも無い → 選ぶ
    { id: 1, hidden: false, placeId: p(1), locationFetchedAt: null, locationCheckedAt: null },
    // ちょうど 20 日 → 選ぶ（20 日「以前」）
    { id: 2, hidden: false, placeId: p(2), locationFetchedAt: ago(20 * DAY), locationCheckedAt: ago(20 * DAY) },
    // 20 日まで 1ms → 選ばない
    { id: 3, hidden: false, placeId: p(3), locationFetchedAt: ago(20 * DAY - 1), locationCheckedAt: ago(20 * DAY - 1) },
    // 座標は古いが、前の問い合わせから 1 日たっていない → 選ばない
    { id: 4, hidden: false, placeId: p(4), locationFetchedAt: ago(25 * DAY), locationCheckedAt: ago(DAY - 1) },
    // 座標が無く、前の問い合わせからちょうど 1 日 → 選ぶ
    { id: 5, hidden: false, placeId: p(5), locationFetchedAt: null, locationCheckedAt: ago(DAY) },
    // place_id が無い → 選ばない
    { id: 6, hidden: false, placeId: null, locationFetchedAt: null, locationCheckedAt: null },
    // 非表示でも place_id があれば選ぶ（data-model.md の「決まり」は place_id だけを条件にする）
    { id: 7, hidden: true, placeId: p(7), locationFetchedAt: null, locationCheckedAt: null },
  ];

  it("1行の判定", () => {
    expect(rows.filter((r) => needsLocationRefresh(r, NOW)).map((r) => r.id)).toEqual([1, 2, 5, 7]);
  });

  it("Prisma の where の形と、1行の判定の関数が同じ店を選ぶ", async () => {
    await insert(rows);
    const r = await compare((x) => needsLocationRefresh(x, NOW), locationRefreshWhere(NOW));
    expect(r.byFunction).toEqual([1, 2, 5, 7]);
    expect(r.byWhere).toEqual(r.byFunction);
  });
});
