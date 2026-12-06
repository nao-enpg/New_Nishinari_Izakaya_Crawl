// 取り込みの後の突き合わせ（scripts/migrate/lib/import-verify.ts）のテスト（specs/002-data-migration の research.md R-06、
// spec の FR-021、contracts/migrate-import.md の「流れ」の 5 と「画面に出すもの」）。
// 読むだけの問い合わせ（番号と数だけを返す）の結果と、移行データ・レポートを比べ、テーブルごとに「一致・不一致」を出す。
// 問い合わせを D1 に当てた結果は、workerd のテスト（test/db/import.test.ts）で確かめる。

import { describe, expect, it } from "vitest";

import { fromLegacyTimestamp } from "../../../app/lib/db-datetime.ts";
import { SYNTHETIC_DATASET } from "../../seed/synthetic.ts";
import type { Dataset, DatasetReport } from "../lib/dataset.ts";
import { VERIFY_QUERIES, formatVerify, parseVerifyRows, verifyImport, type VerifySnapshot } from "../lib/import-verify.ts";

function dataset(): Dataset {
  return structuredClone(SYNTHETIC_DATASET);
}

function reportFor(d: Dataset): DatasetReport {
  return {
    source: {
      izakayas: d.izakayas.length,
      tags: d.tags.length,
      izakaya_tags: d.izakayaTags.length + 1,
      users: d.users.length,
      authentications: d.users.filter((u) => u.googleSub !== null).length + 2,
      plans: d.plans.length,
      izakaya_plans: d.planItems.length,
      favorites: d.favorites.length + 3,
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
    dropped: {
      "izakaya_tags: 同じ店とタグの組の重複": 1,
      "authentications: ユーザーが存在しない": 1,
      "authentications: Google 以外": 1,
      "favorites: ユーザーか店が存在しない": 1,
      "favorites: 同じユーザーと店の組の重複（最初の1件を残した）": 2,
    },
    adjusted: {},
    nextIds: { users: 4, izakayas: 9, tags: 6, plans: 5, planItems: 7, favorites: 3 },
    warnings: [],
  };
}

/** 移行データをそのまま取り込んだときの DB の形 */
function snapshotOf(d: Dataset): VerifySnapshot {
  return {
    tags: d.tags.map((t) => t.id),
    izakayas: d.izakayas.map((s) => s.id),
    users: d.users.map((u) => u.id),
    plans: d.plans.map((p) => ({ id: p.id, userId: p.userId, isPublic: p.isPublic, updatedAt: fromLegacyTimestamp(p.updatedAt) })),
    izakayaTags: d.izakayaTags.map((t) => ({ izakayaId: t.izakayaId, tagId: t.tagId })),
    planItems: d.planItems.map((i) => ({
      id: i.id,
      planId: i.planId,
      izakayaId: i.izakayaId,
      position: i.position,
      updatedAt: fromLegacyTimestamp(i.updatedAt),
    })),
    favorites: d.favorites.map((f) => ({ id: f.id, userId: f.userId, izakayaId: f.izakayaId })),
    marker: "migration",
  };
}

/** D1 が返す行の形（列の名前は DB のまま。真偽は 0・1） */
function rawRowsOf(s: VerifySnapshot): unknown[][] {
  const byKey: Record<string, unknown[]> = {
    tags: s.tags.map((id) => ({ id })),
    izakayas: s.izakayas.map((id) => ({ id })),
    users: s.users.map((id) => ({ id })),
    plans: s.plans.map((p) => ({ id: p.id, user_id: p.userId, is_public: p.isPublic ? 1 : 0, updated_at: p.updatedAt })),
    izakaya_tags: s.izakayaTags.map((t) => ({ izakaya_id: t.izakayaId, tag_id: t.tagId })),
    plan_items: s.planItems.map((i) => ({ id: i.id, plan_id: i.planId, izakaya_id: i.izakayaId, position: i.position, updated_at: i.updatedAt })),
    favorites: s.favorites.map((f) => ({ id: f.id, user_id: f.userId, izakaya_id: f.izakayaId })),
    db_meta: s.marker === null ? [] : [{ value: s.marker }],
  };
  return VERIFY_QUERIES.map((q) => byKey[q.key]!);
}

function verify(d: Dataset, snapshot: VerifySnapshot, report = reportFor(d)) {
  return verifyImport({ data: { dataset: d, report }, snapshot });
}

describe("問い合わせ", () => {
  it("読むだけで、番号と数と DB の印だけを返す（名前・紹介文・メールアドレス・Google アカウントの ID を SELECT しない）", () => {
    expect(VERIFY_QUERIES.map((q) => q.key)).toEqual([
      "tags",
      "izakayas",
      "users",
      "plans",
      "izakaya_tags",
      "plan_items",
      "favorites",
      "db_meta",
    ]);
    for (const q of VERIFY_QUERIES) {
      expect(q.sql).toMatch(/^SELECT /);
      expect(q.sql).not.toMatch(/;/);
      const selected = q.sql.slice("SELECT ".length, q.sql.indexOf(" FROM "));
      expect(selected).not.toMatch(/name|description|email|google_sub|place_id|lat|lng|\*/);
    }
  });

  it("D1 の結果の行を読む。形が違えば止まる（値は出さない）", () => {
    const d = dataset();
    expect(parseVerifyRows(rawRowsOf(snapshotOf(d)))).toEqual(snapshotOf(d));
    const broken = rawRowsOf(snapshotOf(d));
    broken[0] = [{ id: "架空酒場" }];
    expect(() => parseVerifyRows(broken)).toThrow(/^突き合わせの結果の形が違う$/);
    expect(() => parseVerifyRows(broken.slice(1))).toThrow(/^突き合わせの結果の形が違う$/);
  });
});

describe("一致", () => {
  it("移行データのとおりの DB なら、すべて一致", () => {
    const d = dataset();
    const r = verify(d, snapshotOf(d));
    expect(r.ok).toBe(true);
    expect(r.items.every((i) => i.ok)).toBe(true);
    expect(r.items.map((i) => i.label)).toEqual([
      "タグ",
      "店",
      "ユーザー",
      "旅程表（持ち主・公開設定）",
      "店とタグの組",
      "旅程表の店（旅程表・店・並び順）",
      "お気に入り（ユーザー・店）",
    ]);
  });

  it("移行データに無い行（取り込みの後に新しいサイトで作った行）は、数を出すが不一致にしない", () => {
    const d = dataset();
    const s = snapshotOf(d);
    s.plans.push({ id: 5, userId: 1, isPublic: false, updatedAt: "2026-12-06T00:00:00.000+00:00" });
    s.favorites.push({ id: 3, userId: 2, izakayaId: 1 });
    const r = verify(d, s);
    expect(r.ok).toBe(true);
    expect(r.items.find((i) => i.label.startsWith("旅程表（"))!.extra).toBe(1);
    expect(r.items.find((i) => i.label.startsWith("お気に入り"))!.extra).toBe(1);
  });
});

describe("不一致", () => {
  it("移行データの行が DB に無い", () => {
    const d = dataset();
    const s = snapshotOf(d);
    s.izakayas = s.izakayas.filter((id) => id !== 4);
    const r = verify(d, s);
    expect(r.ok).toBe(false);
    const item = r.items.find((i) => i.label === "店")!;
    expect(item).toMatchObject({ ok: false, expected: 7, found: 6, mismatch: ["4"] });
  });

  it("旅程表の店の並び順・旅程表の持ち主と公開設定・お気に入りの店が違う", () => {
    const d = dataset();
    const s = snapshotOf(d);
    s.planItems[1]!.position = 9;
    s.plans[0]!.isPublic = false;
    s.favorites[0]!.izakayaId = 2;
    const r = verify(d, s);
    expect(r.items.find((i) => i.label.startsWith("旅程表の店"))!.mismatch).toEqual([String(d.planItems[1]!.id)]);
    expect(r.items.find((i) => i.label.startsWith("旅程表（"))!.mismatch).toEqual([String(d.plans[0]!.id)]);
    expect(r.items.find((i) => i.label.startsWith("お気に入り"))!.mismatch).toEqual([String(d.favorites[0]!.id)]);
  });

  it("店とタグの組が無い", () => {
    const d = dataset();
    const s = snapshotOf(d);
    const [first] = s.izakayaTags.splice(0, 1);
    const item = verify(d, s).items.find((i) => i.label === "店とタグの組")!;
    expect(item.ok).toBe(false);
    expect(item.mismatch).toEqual([`店 ${first!.izakayaId}・タグ ${first!.tagId}`]);
  });

  it("DB の印が migration でない", () => {
    const d = dataset();
    const s = snapshotOf(d);
    s.marker = null;
    const r = verify(d, s);
    expect(r.ok).toBe(false);
    expect(r.marker).toEqual({ expected: "migration", actual: null, ok: false });
  });

  it("合わない番号は 20 件まで出し、残りは数にする", () => {
    const d = dataset();
    for (let id = 100; id < 130; id++) d.tags.push({ ...d.tags[0]!, id });
    const r = verify(d, snapshotOf(dataset()));
    const item = r.items.find((i) => i.label === "タグ")!;
    expect(item.mismatch).toHaveLength(20);
    expect(item.found).toBe(5);
    expect(formatVerify(r).join("\n")).toContain("ほか 10 件");
  });
});

describe("新しいサイトで変えた行（レビューの LOW-3）", () => {
  const LATER = "2026-12-06T00:00:00.000+00:00";

  it("DB の更新日時が移行データより新しい旅程表・旅程表の店は、値が違っても不一致にせず、数を出す（取り込みは上書きしない。S-04）", () => {
    const d = dataset();
    const s = snapshotOf(d);
    s.plans[0]!.isPublic = !s.plans[0]!.isPublic;
    s.plans[0]!.updatedAt = LATER;
    s.planItems[1]!.position = 9;
    s.planItems[1]!.updatedAt = LATER;
    const r = verify(d, s);
    expect(r.ok).toBe(true);
    expect(r.items.find((i) => i.label.startsWith("旅程表（"))).toMatchObject({ ok: true, changed: 1, found: 3, mismatchCount: 0 });
    expect(r.items.find((i) => i.label.startsWith("旅程表の店"))).toMatchObject({ ok: true, changed: 1, mismatchCount: 0 });
    const text = formatVerify(r).join("\n");
    expect(text).toMatch(/旅程表（持ち主・公開設定） +移行データ 3 +DB 3 +一致（新しいサイトで変えた行 1。上書きしていない）/);
  });

  it("更新日時が移行データと同じか古ければ、値の違いは不一致のまま", () => {
    const d = dataset();
    const s = snapshotOf(d);
    s.plans[0]!.isPublic = !s.plans[0]!.isPublic;
    const r = verify(d, s);
    expect(r.ok).toBe(false);
    expect(r.items.find((i) => i.label.startsWith("旅程表（"))).toMatchObject({ ok: false, changed: 0, mismatch: [String(d.plans[0]!.id)] });
  });
});

describe("旧 DB の件数との差（FR-021、spec の Edge Cases）", () => {
  it("テーブルごとに、旧 DB の件数 − 移さなかった行 = 移行データの件数 を示す", () => {
    const d = dataset();
    const r = verify(d, snapshotOf(d));
    const fav = r.source.find((x) => x.table === "favorites")!;
    expect(fav).toEqual({ table: "favorites", source: d.favorites.length + 3, dropped: 3, output: d.favorites.length, ok: true });
    const auth = r.source.find((x) => x.table === "authentications")!;
    expect(auth.ok).toBe(true);
    expect(auth.output).toBe(d.users.filter((u) => u.googleSub !== null).length);
    expect(r.source.map((x) => x.table)).toEqual([
      "tags",
      "izakayas",
      "users",
      "authentications",
      "plans",
      "izakaya_tags",
      "izakaya_plans",
      "favorites",
    ]);
  });

  it("差が移さなかった行の数と合わなければ不一致", () => {
    const d = dataset();
    const report = reportFor(d);
    report.source.izakaya_plans += 2;
    const r = verify(d, snapshotOf(d), report);
    expect(r.ok).toBe(false);
    expect(r.source.find((x) => x.table === "izakaya_plans")!.ok).toBe(false);
  });
});

describe("画面の出力（FR-022）", () => {
  it("件数・番号・合否だけで、名前・紹介文・メールアドレス・Google アカウントの ID を含まない", () => {
    const d = dataset();
    const s = snapshotOf(d);
    s.izakayas = s.izakayas.filter((id) => id !== 1);
    s.plans.push({ id: 9, userId: 1, isPublic: false, updatedAt: "2026-12-06T00:00:00.000+00:00" });
    const lines = formatVerify(verify(d, s));
    const text = lines.join("\n");
    expect(lines[0]).toBe("== 突き合わせ");
    expect(text).toMatch(/店 +移行データ 7 +DB 6 +不一致（番号: 1）/);
    expect(text).toMatch(/旅程表（持ち主・公開設定） +移行データ 3 +DB 3 +一致（移行データに無い行 1）/);
    expect(text).toMatch(/DB の印: migration +一致/);
    expect(text).toMatch(/favorites +旧 DB 5 − 移さなかった 3 = 移行データ 2 +一致/);
    for (const secret of ["架空酒場", "合成ユーザー", "example.invalid", "synthetic-user-", "synthetic-place-"]) {
      expect(text).not.toContain(secret);
    }
  });
});
