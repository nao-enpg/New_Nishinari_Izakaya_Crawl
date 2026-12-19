// 取り込みの後の突き合わせ（scripts/migrate/lib/import-verify.ts）のテスト（specs/002-data-migration の research.md R-06、
// spec の FR-021、contracts/migrate-import.md の「流れ」の 5 と「画面に出すもの」）。
// 読むだけの問い合わせ（番号と数だけを返す）の結果と、移行データ・レポートを比べ、テーブルごとに「一致・不一致」を出す。
// 問い合わせを D1 に当てた結果は、workerd のテスト（test/db/import.test.ts）で確かめる。
// F12（specs/012-place-sheet-tags の research.md R-04〜R-07、contracts/migrate-import.md の 3・5・7）の突き合わせ・止まった後の行・見込みも確かめる。

import { describe, expect, it } from "vitest";

import { fromLegacyTimestamp } from "../../../app/lib/db-datetime.ts";
import { SYNTHETIC_DATASET } from "../../seed/synthetic.ts";
import type { Dataset, DatasetReport } from "../lib/dataset.ts";
import {
  PLACES_DIAGNOSE_QUERIES,
  PLACES_VERIFY_QUERIES,
  VERIFY_QUERIES,
  formatPreview,
  formatVerifyAll,
  formatVerify,
  parsePlacesRows,
  parseVerifyRows,
  placesGuardHits,
  placesVerifyQueries,
  previewBaseFromDataset,
  previewPlaces,
  verifyImport,
  verifyPlaces,
  type PlacesSnapshot,
  type VerifySnapshot,
} from "../lib/import-verify.ts";
import type { PlacesSheet } from "../lib/places-sheet.ts";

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

// ---- F12: 旧番号の店のタグ・紹介文と tags.csv（specs/012-place-sheet-tags） ----

/** 合成のテーブル（移行データの旧番号の店すべて。place_id は決めずに、非表示なし） */
function f12Sheet(extra: Record<number, Partial<PlacesSheet["shops"][number]>> = {}): PlacesSheet {
  return {
    shops: SYNTHETIC_DATASET.izakayas.map((s, i) => ({ id: s.id, line: i + 2, decided: false, placeId: null, hidden: false, ...extra[s.id] })),
    newShops: [],
  };
}

/** 移行データのとおりの DB（タグ・組・紹介文。place_id は無い） */
function f12Snapshot(d: Dataset = dataset()): PlacesSnapshot {
  return {
    shops: d.izakayas.map((s) => ({ id: s.id, hidden: false, sheetPlaceId: null, hasPlaceId: false, problem: false, description: s.description })),
    tags: d.tags.map((t) => ({ id: t.id, name: t.name })),
    izakayaTags: d.izakayaTags.map((t) => ({ ...t })),
  };
}

describe("F12 US1: 突き合わせの旧番号の店のタグ（research.md R-05、contracts/migrate-import.md の 7）", () => {
  it("タグを書いた店の組の名前の集まりが欄と同じなら一致。違えば行の番号と店の番号で不一致", () => {
    const sheet = f12Sheet({ 1: { tags: { kind: "set", names: ["安い", "立ち飲み"] } }, 2: { tags: { kind: "set", names: [] } } });
    const snapshot = f12Snapshot();
    snapshot.izakayaTags = snapshot.izakayaTags!.filter((t) => t.izakayaId !== 2);
    const ok = verifyPlaces({ sheet, snapshot });
    expect(ok.ok).toBe(true);
    expect(ok.items.find((i) => i.label === "旧番号の店のタグ")).toMatchObject({ expected: 2, found: 2, ok: true });

    snapshot.izakayaTags.push({ izakayaId: 2, tagId: 3 });
    const ng = verifyPlaces({ sheet, snapshot });
    expect(ng.ok).toBe(false);
    expect(ng.items.find((i) => i.label === "旧番号の店のタグ")).toMatchObject({ ok: false, mismatch: ["3 行目（番号 2）"] });
    const text = formatVerifyAll({ places: ng }).join("\n");
    expect(text).toMatch(/旧番号の店のタグ +テーブル 2 +DB 1 +不一致（3 行目（番号 2））/);
    expect(text).not.toMatch(/安い|立ち飲み/);
  });

  it("タグを書いた行が無ければ、タグの行を出さず、タグと組を読まない（F12 の前と同じ問い合わせ）", () => {
    expect(placesVerifyQueries(f12Sheet()).map((q) => q.key)).toEqual(["izakaya_places"]);
    expect(placesVerifyQueries(f12Sheet({ 1: { tags: { kind: "set", names: [] } } })).map((q) => q.key)).toEqual([
      "izakaya_places",
      "tags",
      "izakaya_tags",
    ]);
    expect(PLACES_VERIFY_QUERIES.map((q) => q.key)).toEqual(["izakaya_places", "tags", "izakaya_tags"]);
    const r = verifyPlaces({ sheet: f12Sheet(), snapshot: { shops: f12Snapshot().shops } });
    expect(r.items.map((i) => i.label)).toEqual(["旧番号の店（place_id・非表示）", "新しい店（非表示）"]);
  });

  it("D1 の行を読む（紹介文・タグ・組）。読んだ問い合わせだけを渡せる", () => {
    const raw = [
      [{ id: 1, hidden: 0, sheet_place_id: null, no_place_id: 1, problem: 0, description: "合成の紹介文" }],
      [{ id: 1, name: "立ち飲み" }],
      [{ izakaya_id: 1, tag_id: 1 }],
    ];
    expect(parsePlacesRows(raw)).toEqual({
      shops: [{ id: 1, hidden: false, sheetPlaceId: null, hasPlaceId: false, problem: false, description: "合成の紹介文" }],
      tags: [{ id: 1, name: "立ち飲み" }],
      izakayaTags: [{ izakayaId: 1, tagId: 1 }],
    });
    expect(parsePlacesRows(raw.slice(0, 1), placesVerifyQueries(f12Sheet()))).toEqual({
      shops: [{ id: 1, hidden: false, sheetPlaceId: null, hasPlaceId: false, problem: false, description: "合成の紹介文" }],
    });
    expect(() => parsePlacesRows([[{ id: 1, hidden: 0, sheet_place_id: null, no_place_id: 1, problem: 0, description: 5 }]], placesVerifyQueries(f12Sheet()))).toThrow(
      /^突き合わせの結果の形が違う$/,
    );
  });
});

describe("F12 US1: --data --places の「店とタグの組（移行データ）」（research.md R-04）", () => {
  it("欄のタグの集まりが移行データと違う旧番号の店の組だけを比べず、数を出す。欄が移行データと同じ店（写しただけの店）は今までどおり比べる", () => {
    const d = dataset();
    const s = snapshotOf(d);
    // 店 1 は欄で「ホルモン」だけにした（DB もそのとおり）。店 4 は移行データと同じ名前の集まり（順は違う）で、DB の組が1つ足りない
    s.izakayaTags = [
      ...s.izakayaTags.filter((t) => t.izakayaId !== 1 && !(t.izakayaId === 4 && t.tagId === 5)),
      { izakayaId: 1, tagId: 5 },
    ];
    const sheet = f12Sheet({
      1: { tags: { kind: "set", names: ["ホルモン"] } },
      4: { tags: { kind: "set", names: ["ホルモン", "朝から", "カラオケ"] } },
    });
    const r = verifyImport({ data: { dataset: d, report: reportFor(d) }, snapshot: s, sheet });
    const item = r.items.find((i) => i.label === "店とタグの組")!;
    expect(item).toMatchObject({ ok: false, mismatch: ["店 4・タグ 5"], extra: 0 });
    const text = formatVerify(r).join("\n");
    expect(text).toContain("（テーブルで変えた店 1 の組は、店の確認のテーブルの行で見る）");
  });

  it("--data だけ（テーブルを渡さない）は今のまま", () => {
    const d = dataset();
    const s = snapshotOf(d);
    s.izakayaTags = s.izakayaTags.filter((t) => t.izakayaId !== 1);
    const item = verify(d, s).items.find((i) => i.label === "店とタグの組")!;
    expect(item).toMatchObject({ ok: false, mismatchCount: 2 });
    expect(formatVerify(verify(d, s)).join("\n")).not.toContain("テーブルで変えた店");
  });
});

describe("F12 US1: 止まった後に当たった行（placesGuardHits。research.md R-07）", () => {
  const tagNames = (names: [string, number][]) => {
    const results: unknown[][] = PLACES_DIAGNOSE_QUERIES.map(() => []);
    results[PLACES_DIAGNOSE_QUERIES.findIndex((q) => q.key === "tag_names")] = names.map(([name, n]) => ({ name, n }));
    return results;
  };

  it("unknown_tag_names と tag_name_not_unique で、旧番号の行の行番号も出す（新しい店の行と、テーブルの行の順に）", () => {
    const sheet: PlacesSheet = {
      ...f12Sheet({ 2: { tags: { kind: "set", names: ["存在しないタグ"] } }, 4: { tags: { kind: "set", names: ["安い"] } } }),
      newShops: [{ line: 5, placeId: "synthetic-place-0100", name: "架空酒場 新店", description: null, hidden: false, tags: ["存在しないタグ"] }],
    };
    expect(placesGuardHits("unknown_tag_names", tagNames([["安い", 1]]), sheet)).toEqual([
      "店の確認のテーブルの 3 行目（番号 2）",
      "店の確認のテーブルの 5 行目",
    ]);
    expect(placesGuardHits("tag_name_not_unique", tagNames([["安い", 2], ["存在しないタグ", 1]]), sheet)).toEqual([
      "店の確認のテーブルの 4 行目（番号 4）",
    ]);
  });

  it("unknown_tag_names では tags.csv の名前も「ある」と数え、DB に無い tags.csv の名前だけを書いた行（旧番号も新しい店も）を出さない", () => {
    const sheet: PlacesSheet = {
      ...f12Sheet({ 1: { tags: { kind: "set", names: ["合成の新タグ"] } }, 2: { tags: { kind: "set", names: ["打ち間違い"] } } }),
      newShops: [{ line: 5, placeId: "synthetic-place-0100", name: "架空酒場 新店", description: null, hidden: false, tags: ["合成の新タグ"] }],
      tagsToAdd: [{ line: 2, name: "合成の新タグ" }],
    };
    expect(placesGuardHits("unknown_tag_names", tagNames([["安い", 1]]), sheet)).toEqual(["店の確認のテーブルの 3 行目（番号 2）"]);
  });
});

describe("F12 US2: 突き合わせの tags.csv（contracts/migrate-import.md の 7、research.md R-05）", () => {
  const withAdded = (names: string[]): PlacesSheet => ({ ...f12Sheet(), tagsToAdd: names.map((name, i) => ({ line: i + 2, name })) });

  it("名前がすべて DB にあれば一致（足したタグの数は数えない）", () => {
    const snapshot = f12Snapshot();
    snapshot.tags!.push({ id: 6, name: "合成の新タグ" });
    const r = verifyPlaces({ sheet: withAdded(["合成の新タグ", "ホルモン"]), snapshot });
    expect(r.ok).toBe(true);
    expect(r.tagsFile).toEqual({ names: 2, found: 2, mismatch: [], ok: true });
    const text = formatVerifyAll({ places: r }).join("\n");
    expect(text).toMatch(/tags\.csv +名前 2 +DB にある 2 +一致/);
    expect(text).not.toContain("合成の新タグ");
  });

  it("1つでも DB に無ければ、行の番号で不一致", () => {
    const r = verifyPlaces({ sheet: withAdded(["ホルモン", "合成の新タグ"]), snapshot: f12Snapshot() });
    expect(r.ok).toBe(false);
    expect(r.tagsFile).toEqual({ names: 2, found: 1, mismatch: ["tags.csv の 3 行目"], ok: false });
    expect(formatVerifyAll({ places: r }).join("\n")).toMatch(/tags\.csv +名前 2 +DB にある 1 +不一致（tags\.csv の 3 行目）/);
  });

  it("tags.csv の名前が無ければ、行を出さない", () => {
    const r = verifyPlaces({ sheet: f12Sheet(), snapshot: { shops: f12Snapshot().shops } });
    expect(r.tagsFile).toBeUndefined();
    expect(formatVerifyAll({ places: r }).join("\n")).not.toContain("tags.csv");
  });
});

describe("F12 US3: 突き合わせの旧番号の店の紹介文（research.md R-02・R-05）", () => {
  it("DB の紹介文をそろえた値が欄と同じなら一致（CRLF・前後の全角の空白・空と NULL を同じに扱う）。違えば行の番号で不一致", () => {
    const sheet = f12Sheet({
      1: { description: { kind: "set", value: "合成の紹介文\n2行目" } },
      2: { description: { kind: "set", value: null } },
      4: { description: { kind: "set", value: null } },
    });
    const snapshot = f12Snapshot();
    snapshot.shops.find((s) => s.id === 1)!.description = "\u3000合成の紹介文\r\n2行目 ";
    snapshot.shops.find((s) => s.id === 4)!.description = " \r\n";
    const ok = verifyPlaces({ sheet, snapshot });
    expect(ok.ok).toBe(true);
    expect(ok.items.find((i) => i.label === "旧番号の店の紹介文")).toMatchObject({ expected: 3, found: 3, ok: true });

    snapshot.shops.find((s) => s.id === 2)!.description = "合成の残った紹介文";
    const ng = verifyPlaces({ sheet, snapshot });
    expect(ng.ok).toBe(false);
    expect(ng.items.find((i) => i.label === "旧番号の店の紹介文")).toMatchObject({ ok: false, mismatch: ["3 行目（番号 2）"] });
    const text = formatVerifyAll({ places: ng }).join("\n");
    expect(text).toMatch(/旧番号の店の紹介文 +テーブル 3 +DB 2 +不一致（3 行目（番号 2））/);
    expect(text).not.toContain("合成の");
  });

  it("紹介文を書いた行が無ければ、紹介文の行を出さない", () => {
    const r = verifyPlaces({ sheet: f12Sheet(), snapshot: { shops: f12Snapshot().shops } });
    expect(r.items.some((i) => i.label === "旧番号の店の紹介文")).toBe(false);
  });
});

describe("F12 US5: 取り込みの見込み（previewPlaces。research.md R-06、contracts/migrate-import.md の 3、S-03）", () => {
  const base = () => previewBaseFromDataset(dataset());

  it("タグが変わる旧番号の店（うち全部外す）と足す組・外す組、紹介文が変わる店（うち消す）、tags.csv の名前と足す数、変わる行の番号をテーブルの行の順に出す", () => {
    const sheet: PlacesSheet = {
      ...f12Sheet({
        1: { tags: { kind: "set", names: ["安い", "立ち飲み"] }, description: { kind: "set", value: "合成の直した紹介文" } }, // タグは同じ・紹介文が変わる
        2: { tags: { kind: "set", names: ["ホルモン", "合成の新タグ"] }, description: { kind: "set", value: null } }, // 2つ足して1つ外す・紹介文は元から NULL
        4: { tags: { kind: "set", names: [] } }, // 全部外す（3つ）
        8: { description: { kind: "set", value: null } }, // 消す
      }),
      tagsToAdd: [
        { line: 2, name: "合成の新タグ" },
        { line: 3, name: "ホルモン" },
      ],
    };
    expect(previewPlaces({ sheet, base: base() })).toEqual({
      tagsFile: { names: 2, add: 1 },
      tags: { changed: 2, cleared: 1, addPairs: 2, removePairs: 4, rows: [{ line: 3, id: 2 }, { line: 4, id: 4 }] },
      descriptions: { changed: 2, cleared: 1, rows: [{ line: 2, id: 1 }, { line: 8, id: 8 }] },
    });
  });

  it("「変わる」の決まりは取り込みと同じ（名前の集まり・そろえた紹介文・空と NULL を同じに扱う）", () => {
    const b = base();
    b.shops.find((s) => s.id === 1)!.description = `\u3000${dataset().izakayas[0]!.description}\r\n`;
    b.shops.find((s) => s.id === 4)!.description = " \r\n";
    const sheet = f12Sheet({
      1: { description: { kind: "set", value: dataset().izakayas[0]!.description } },
      4: { description: { kind: "set", value: null }, tags: { kind: "set", names: ["ホルモン", "朝から", "カラオケ", "朝から"] } },
    });
    const p = previewPlaces({ sheet, base: b });
    expect(p.tags).toMatchObject({ changed: 0, rows: [] });
    expect(p.descriptions).toMatchObject({ changed: 0, rows: [] });
  });

  it("知らない名前を書いた店も「変わる」に入るが、知らない名前・DB に無い店は検査としては数えない（取り込みが止める）", () => {
    const sheet: PlacesSheet = {
      shops: [
        { id: 1, line: 2, decided: false, placeId: null, hidden: false, tags: { kind: "set", names: ["存在しないタグ"] } },
        { id: 99, line: 3, decided: false, placeId: null, hidden: false, tags: { kind: "set", names: [] }, description: { kind: "set", value: null } },
      ],
      newShops: [],
    };
    const p = previewPlaces({ sheet, base: base() });
    expect(p.tags).toEqual({ changed: 1, cleared: 0, addPairs: 1, removePairs: 2, rows: [{ line: 2, id: 1 }] });
    expect(p.descriptions).toEqual({ changed: 0, cleared: 0, rows: [] });
  });

  it("比べる先は DB の値でも移行データでも渡せる（同じ形）", () => {
    const fromDb = { tags: [{ id: 1, name: "立ち飲み" }], izakayaTags: [{ izakayaId: 1, tagId: 1 }], shops: [{ id: 1, description: null }] };
    const sheet = f12Sheet({ 1: { tags: { kind: "set", names: ["立ち飲み"] }, description: { kind: "set", value: "合成の紹介文" } } });
    expect(previewPlaces({ sheet, base: fromDb })).toMatchObject({
      tags: { changed: 0 },
      descriptions: { changed: 1, rows: [{ line: 2, id: 1 }] },
    });
  });

  it("画面の行: 数・行の番号（店の番号）・見ていない検査の行。「このまま取り込める」とは出さず、値も出さない", () => {
    const sheet: PlacesSheet = {
      ...f12Sheet({ 2: { tags: { kind: "set", names: ["ホルモン"] } }, 4: { tags: { kind: "set", names: [] } } }),
      tagsToAdd: [{ line: 2, name: "合成の新タグ" }],
    };
    const lines = formatPreview(previewPlaces({ sheet, base: base() }), "== 取り込みの見込み（--places。タグと紹介文だけ。何も書かない）");
    expect(lines).toEqual([
      "== 取り込みの見込み（--places。タグと紹介文だけ。何も書かない）",
      "   tags.csv: 名前 1・足す 1",
      "   旧番号の店のタグ: 変わる 2（全部外す 1）・足す組 1・外す組 4",
      "     変わる行（テーブルの行の番号（店の番号））: 3（2）・4（4）",
      "   旧番号の店の紹介文: 変わる 0（消す 0）",
      "     変わる行: 無し",
      "   この見込みは、タグと紹介文の変わる数と行だけ。取り込みのときの検査（知らないタグの名前・表記だけ違う名前・同じ名前のタグが2つ・place_id のぶつかり・表示中の店がテーブルに無い・移行データの検査）は見ていない",
    ]);
    const text = lines.join("\n");
    expect(text).not.toContain("このまま取り込める");
    for (const v of ["ホルモン", "合成の新タグ", "合成の紹介文"]) expect(text).not.toContain(v);
  });
});
