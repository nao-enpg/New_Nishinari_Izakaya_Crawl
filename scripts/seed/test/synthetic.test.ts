// 合成データ（scripts/seed/synthetic.ts）のテスト（specs/002-data-migration の FR-040・FR-041、
// contracts/checks-and-seed.md の「合成データが含むもの」）。D1 に入れることは workerd のテスト（US4）で確かめる。

import { describe, expect, it } from "vitest";

import { isListed, isLocationValid, needsLocationRefresh } from "../../../app/lib/izakaya-rules.ts";
import { validateDataInput } from "../../migrate/lib/import-validate.ts";
import { SYNTHETIC_DATASET, SYNTHETIC_IZAKAYA_EXTRAS, locationFetchedAt, syntheticDatasetReport } from "../synthetic.ts";

const d = SYNTHETIC_DATASET;
const LEGACY_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const NOW = new Date("2026-12-06T03:00:00.000Z");

function extraOf(izakayaId: number) {
  const extra = SYNTHETIC_IZAKAYA_EXTRAS.find((e) => e.izakayaId === izakayaId);
  if (!extra) throw new Error(`店 ${izakayaId} の合成データ専用の値が無い`);
  return extra;
}

describe("移行データと同じ形（scripts/migrate/lib/dataset.ts の Dataset）", () => {
  it("日時は旧 DB の書き出しと同じ形（取り込みと同じ関数で入れるため）", () => {
    const stamps = [
      ...d.users.flatMap((r) => [r.createdAt, r.updatedAt]),
      ...d.tags.flatMap((r) => [r.createdAt, r.updatedAt]),
      ...d.izakayas.flatMap((r) => [r.createdAt, r.updatedAt]),
      ...d.plans.flatMap((r) => [r.createdAt, r.updatedAt]),
      ...d.planItems.flatMap((r) => [r.createdAt, r.updatedAt]),
      ...d.favorites.map((r) => r.createdAt),
    ];
    for (const s of stamps) expect(s).toMatch(LEGACY_TIMESTAMP);
  });

  it("番号はテーブルごとに一意で、参照する行がある", () => {
    for (const rows of [d.users, d.tags, d.izakayas, d.plans, d.planItems, d.favorites]) {
      const ids = rows.map((r) => r.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    const has = (rows: { id: number }[], id: number) => rows.some((r) => r.id === id);
    for (const r of d.izakayaTags) expect(has(d.izakayas, r.izakayaId) && has(d.tags, r.tagId)).toBe(true);
    for (const r of d.plans) expect(has(d.users, r.userId)).toBe(true);
    for (const r of d.planItems) expect(has(d.plans, r.planId) && has(d.izakayas, r.izakayaId)).toBe(true);
    for (const r of d.favorites) expect(has(d.users, r.userId) && has(d.izakayas, r.izakayaId)).toBe(true);
  });

  it("移行データと同じ整い方（店とタグの組・お気に入りは重ならない、並び順は旅程表ごとに 0 からの連番）", () => {
    const tagPairs = d.izakayaTags.map((r) => `${r.izakayaId}-${r.tagId}`);
    expect(new Set(tagPairs).size).toBe(tagPairs.length);
    const favPairs = d.favorites.map((r) => `${r.userId}-${r.izakayaId}`);
    expect(new Set(favPairs).size).toBe(favPairs.length);
    for (const plan of d.plans) {
      const positions = d.planItems.filter((r) => r.planId === plan.id).map((r) => r.position);
      expect([...positions].sort((a, b) => a - b)).toEqual(positions.map((_, i) => i));
    }
  });

  it("合成データ専用の値は、すべての店にちょうど1つずつある", () => {
    expect(SYNTHETIC_IZAKAYA_EXTRAS.map((e) => e.izakayaId).sort((a, b) => a - b)).toEqual(
      d.izakayas.map((r) => r.id).sort((a, b) => a - b),
    );
  });
});

describe("FR-040 の特徴", () => {
  it("欠番のある店と旅程表（店 1・2・4…、旅程表 1・3）", () => {
    const izakayaIds = d.izakayas.map((r) => r.id);
    expect(izakayaIds).toEqual(expect.arrayContaining([1, 2, 4]));
    expect(izakayaIds).not.toContain(3);
    expect(d.plans.map((r) => r.id)).toEqual(expect.arrayContaining([1, 3]));
    expect(d.plans.map((r) => r.id)).not.toContain(2);
  });

  it("紹介文が空の店", () => {
    expect(d.izakayas.some((r) => r.description === null)).toBe(true);
  });

  it("タグは 5 つで、タグが複数の店がある", () => {
    expect(d.tags).toHaveLength(5);
    const counts = new Map<number, number>();
    for (const r of d.izakayaTags) counts.set(r.izakayaId, (counts.get(r.izakayaId) ?? 0) + 1);
    expect([...counts.values()].some((n) => n >= 2)).toBe(true);
  });

  it("名前が空の旅程表と、店の無い旅程表", () => {
    expect(d.plans.some((r) => r.name === null)).toBe(true);
    expect(d.plans.some((p) => !d.planItems.some((i) => i.planId === p.id))).toBe(true);
  });

  it("公開と非公開の旅程表", () => {
    expect(d.plans.some((r) => r.isPublic)).toBe(true);
    expect(d.plans.some((r) => !r.isPublic)).toBe(true);
  });

  it("旅程表とお気に入りを持つユーザーと、どちらも持たないユーザー", () => {
    const hasPlan = (id: number) => d.plans.some((p) => p.userId === id);
    const hasFav = (id: number) => d.favorites.some((f) => f.userId === id);
    expect(d.users.some((u) => hasPlan(u.id) && hasFav(u.id))).toBe(true);
    expect(d.users.some((u) => !hasPlan(u.id) && !hasFav(u.id))).toBe(true);
  });

  it("同じ店を同じ旅程表に2回入れた行（D-014 の確かめ用。F5）", () => {
    const pairs = d.planItems.map((r) => `${r.planId}-${r.izakayaId}`);
    expect(new Set(pairs).size).toBeLessThan(pairs.length);
  });

  it("place_id の無い店、座標の無い店（place_id あり）、非表示の店", () => {
    const extras = SYNTHETIC_IZAKAYA_EXTRAS;
    expect(extras.some((e) => e.placeId === null)).toBe(true);
    expect(extras.some((e) => e.placeId !== null && e.location === null)).toBe(true);
    expect(extras.some((e) => e.hidden)).toBe(true);
    // 一覧などに出る店もある
    expect(extras.some((e) => isListed(e))).toBe(true);
  });

  it("取得から 20 日を過ぎた座標の店と、30 日を過ぎた座標の店（入れる時刻から決める）", () => {
    const ages = SYNTHETIC_IZAKAYA_EXTRAS.flatMap((e) => (e.location ? [e.location.age] : []));
    expect(ages).toEqual(expect.arrayContaining(["fresh", "over20", "over30"]));
  });
});

describe("座標の取得日時の決め方", () => {
  const row = (age: "fresh" | "over20" | "over30") => ({
    placeId: "synthetic-place-0001",
    locationFetchedAt: locationFetchedAt(age, NOW),
    locationCheckedAt: locationFetchedAt(age, NOW),
  });

  it("新しい: 有効で、取り直さない", () => {
    expect(isLocationValid(row("fresh"), NOW)).toBe(true);
    expect(needsLocationRefresh(row("fresh"), NOW)).toBe(false);
  });

  it("20 日を過ぎた: 有効で、取り直す", () => {
    expect(isLocationValid(row("over20"), NOW)).toBe(true);
    expect(needsLocationRefresh(row("over20"), NOW)).toBe(true);
  });

  it("30 日を過ぎた: 有効でない", () => {
    expect(isLocationValid(row("over30"), NOW)).toBe(false);
  });

  it("入れる時刻より前の日時になる", () => {
    for (const age of ["fresh", "over20", "over30"] as const) {
      expect(locationFetchedAt(age, NOW).getTime()).toBeLessThan(NOW.getTime());
    }
  });
});

describe("実在の人や店の値を含まない（FR-041、憲法 III）", () => {
  it("Google アカウントの ID は synthetic-user-0001 の形（数字だけの本物と見分けられる）", () => {
    for (const u of d.users) expect(u.googleSub).toMatch(/^synthetic-user-\d{4}$/);
  });

  it("メールアドレスは example.invalid だけ", () => {
    for (const u of d.users) expect(u.email).toMatch(/^[a-z0-9.-]+@example\.invalid$/);
  });

  it("place_id は synthetic-place-0001 の形で、重ならない", () => {
    const ids = SYNTHETIC_IZAKAYA_EXTRAS.flatMap((e) => (e.placeId ? [e.placeId] : []));
    for (const id of ids) expect(id).toMatch(/^synthetic-place-\d{4}$/);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("店名とユーザー名は架空のもの（「架空」「合成」と分かる名前）", () => {
    for (const r of d.izakayas) expect(r.name).toMatch(/架空/);
    for (const u of d.users) expect(u.name).toMatch(/^合成/);
  });

  it("座標は西成区のあたりの点", () => {
    for (const e of SYNTHETIC_IZAKAYA_EXTRAS) {
      if (!e.location) continue;
      expect(e.location.lat).toBeGreaterThan(34.62);
      expect(e.location.lat).toBeLessThan(34.67);
      expect(e.location.lng).toBeGreaterThan(135.47);
      expect(e.location.lng).toBeLessThan(135.53);
    }
  });

  it("旧 URL と CID は持たない（DB に入れない値。C-004・FR-006）", () => {
    for (const r of d.izakayas) {
      expect(r.legacyUrl).toBeNull();
      expect(r.cid).toBeNull();
    }
  });
});

// 合成の移行データのレポート（取り込みの道具を手元で試すため。scripts/seed/write-synthetic-dataset.ts、T040）
describe("合成データのレポート（dataset-report.json の形）", () => {
  it("件数は合成データのとおりで、移さなかった行は無く、新しい番号の振り始めは旧番号の最大値の次", () => {
    const r = syntheticDatasetReport();
    expect(r.output).toEqual({
      users: d.users.length,
      tags: d.tags.length,
      izakayas: d.izakayas.length,
      izakayaTags: d.izakayaTags.length,
      plans: d.plans.length,
      planItems: d.planItems.length,
      favorites: d.favorites.length,
    });
    expect(r.source.izakaya_plans).toBe(d.planItems.length);
    expect(r.source.authentications).toBe(d.users.length);
    expect(r.dropped).toEqual({});
    expect(r.nextIds).toEqual({ users: 4, izakayas: 9, tags: 6, plans: 5, planItems: 7, favorites: 3 });
  });

  it("取り込みの書く前の確かめを通る", () => {
    expect(validateDataInput(SYNTHETIC_DATASET, syntheticDatasetReport()).ok).toBe(true);
  });
});
