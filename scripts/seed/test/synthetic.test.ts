// 合成データ（scripts/seed/synthetic.ts）のテスト（specs/002-data-migration の FR-040・FR-041、
// contracts/checks-and-seed.md の「合成データが含むもの」）。D1 に入れることは workerd のテスト（US4）で確かめる。

import { describe, expect, it } from "vitest";

import { isListed, isLocationValid, needsLocationRefresh } from "../../../app/lib/izakaya-rules.ts";
import { validateDataInput } from "../../migrate/lib/import-validate.ts";
import {
  SYNTHETIC_CHECKINS,
  SYNTHETIC_CHECKIN_SHOPS,
  SYNTHETIC_DATASET,
  SYNTHETIC_IZAKAYA_EXTRAS,
  SYNTHETIC_REVIEWS,
  SYNTHETIC_REVIEW_AUTHORS,
  SYNTHETIC_REVIEW_SHOPS,
  SYNTHETIC_SEED_DATASET,
  SYNTHETIC_SEED_EXTRAS,
  locationFetchedAt,
  syntheticDatasetReport,
} from "../synthetic.ts";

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

// 手元の D1 に入れる合成データ（F4。data-model.md の 8、research.md R-16）。F2 の移行のテストが使う SYNTHETIC_DATASET に F4 の分を足したもの
describe("手元の D1 に入れる合成データ（SYNTHETIC_SEED_DATASET・SYNTHETIC_SEED_EXTRAS。F4）", () => {
  const seed = SYNTHETIC_SEED_DATASET;
  const extras = SYNTHETIC_SEED_EXTRAS;

  /** 載せている店（isListed）で、有効な座標のある店（入れる時刻から見て） */
  function listedWithLocation() {
    return extras.filter(
      (e) => isListed(e) && e.location !== null && isLocationValid({ locationFetchedAt: locationFetchedAt(e.location.age, NOW) }, NOW),
    );
  }

  it("F2 の移行のテストが使う SYNTHETIC_DATASET の行は、そのまま含む（店・タグ・お気に入りの先頭）", () => {
    for (const key of ["users", "tags"] as const) expect(seed[key]).toEqual(SYNTHETIC_DATASET[key]);
    // 旅程表と旅程表の店は、F5 が後ろに足す（先頭は SYNTHETIC_DATASET のまま）
    expect(seed.plans.slice(0, SYNTHETIC_DATASET.plans.length)).toEqual(SYNTHETIC_DATASET.plans);
    expect(seed.planItems.slice(0, SYNTHETIC_DATASET.planItems.length)).toEqual(SYNTHETIC_DATASET.planItems);
    expect(seed.izakayas.slice(0, SYNTHETIC_DATASET.izakayas.length)).toEqual(SYNTHETIC_DATASET.izakayas);
    expect(seed.izakayaTags.slice(0, SYNTHETIC_DATASET.izakayaTags.length)).toEqual(SYNTHETIC_DATASET.izakayaTags);
    expect(seed.favorites.slice(0, SYNTHETIC_DATASET.favorites.length)).toEqual(SYNTHETIC_DATASET.favorites);
    expect(SYNTHETIC_IZAKAYA_EXTRAS.length).toBe(SYNTHETIC_DATASET.izakayas.length);
    expect(extras.slice(0, SYNTHETIC_IZAKAYA_EXTRAS.length)).toEqual(SYNTHETIC_IZAKAYA_EXTRAS);
  });

  it("F2 の SYNTHETIC_DATASET は変えていない（次の番号と件数）", () => {
    expect(syntheticDatasetReport().nextIds).toEqual({ users: 4, izakayas: 9, tags: 6, plans: 5, planItems: 7, favorites: 3 });
    expect(SYNTHETIC_DATASET.izakayas).toHaveLength(7);
  });

  it("合成データ専用の値は、すべての店にちょうど1つずつあり、place_id は合成の形で重ならない", () => {
    expect(extras.map((e) => e.izakayaId).sort((a, b) => a - b)).toEqual(seed.izakayas.map((r) => r.id).sort((a, b) => a - b));
    const ids = extras.flatMap((e) => (e.placeId ? [e.placeId] : []));
    for (const id of ids) expect(id).toMatch(/^synthetic-place-\d{4}$/);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("載せている店で有効な座標のある店が 11 以上（条件なしの近い10件を 10 件に切る確かめ）", () => {
    expect(listedWithLocation().length).toBeGreaterThanOrEqual(11);
  });

  it("タグの1つは、有効な座標のある載せている店のうち 2〜9 店にだけ付く（タグで絞った近い10件が 10 件未満）", () => {
    const valid = new Set(listedWithLocation().map((e) => e.izakayaId));
    const counts = seed.tags.map((t) => seed.izakayaTags.filter((r) => r.tagId === t.id && valid.has(r.izakayaId)).length);
    expect(counts.some((n) => n >= 2 && n <= 9)).toBe(true);
    // 最小の番号のタグがそうなっている（E2E が使う）
    expect(counts[0]).toBeGreaterThanOrEqual(2);
    expect(counts[0]).toBeLessThanOrEqual(9);
  });

  it("店名に 100%・a_b・c\\d・Bar ABC・ＡＢＣ（全角）を含む店がある。LIKE を逃がさないと当たってしまう店もある", () => {
    const names = seed.izakayas.map((r) => r.name);
    for (const word of ["100%", "a_b", "c\\d", "Bar ABC", "ＡＢＣ"]) {
      expect(names.some((n) => n.includes(word)), word).toBe(true);
    }
    // ワイルドカードとして扱ったときだけ当たる店（100% → 100円、a_b → axb）
    expect(names.some((n) => n.includes("100円"))).toBe(true);
    expect(names.some((n) => n.includes("axb"))).toBe(true);
    // 店名の違いが前後の空白ではなく、載せている店にある
    for (const word of ["100%", "a_b", "c\\d", "Bar ABC", "ＡＢＣ"]) {
      const shop = seed.izakayas.find((r) => r.name.includes(word))!;
      expect(isListed(extras.find((e) => e.izakayaId === shop.id)!), word).toBe(true);
    }
  });

  it("F4 で足した店（座標のある 9〜18）はどれも新しい座標（fresh）で、座標は西成のあたりの合成の値", () => {
    // F8 で足した 19〜28 は座標を持たない（下の F8 の describe）ので、座標のある F4 の店に絞る
    const added = extras.filter((e) => e.izakayaId >= 9 && e.izakayaId <= 18);
    expect(added).toHaveLength(10);
    for (const e of added) {
      expect(e.location?.age).toBe("fresh");
      expect(e.location!.lat).toBeGreaterThan(34.62);
      expect(e.location!.lat).toBeLessThan(34.67);
      expect(e.location!.lng).toBeGreaterThan(135.47);
      expect(e.location!.lng).toBeLessThan(135.53);
    }
    // 座標が重ならない（近い順の並びが決まる）
    const points = extras.flatMap((e) => (e.location ? [`${e.location.lat},${e.location.lng}`] : []));
    expect(new Set(points).size).toBe(points.length);
  });

  it("合成のユーザー1のお気に入りに、非表示の店（8）と place_id の無い店（7）が入り、作成日時はどれも違う", () => {
    const mine = seed.favorites.filter((f) => f.userId === 1);
    const shops = mine.map((f) => f.izakayaId);
    expect(shops).toEqual(expect.arrayContaining([8, 7]));
    const stamps = mine.map((f) => f.createdAt);
    expect(new Set(stamps).size).toBe(stamps.length);
    for (const s of stamps) expect(s).toMatch(LEGACY_TIMESTAMP);
    // 載せている店のお気に入りも複数ある（マイページの並びの確かめ）
    const listedMine = mine.filter((f) => isListed(extras.find((e) => e.izakayaId === f.izakayaId)!));
    expect(listedMine.length).toBeGreaterThanOrEqual(3);
  });

  it("移行データと同じ整い方で、取り込みの書く前の確かめを通る", () => {
    const has = (rows: { id: number }[], id: number) => rows.some((r) => r.id === id);
    for (const rows of [seed.users, seed.tags, seed.izakayas, seed.plans, seed.planItems, seed.favorites]) {
      const ids = rows.map((r) => r.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    for (const r of seed.izakayaTags) expect(has(seed.izakayas, r.izakayaId) && has(seed.tags, r.tagId)).toBe(true);
    for (const r of seed.favorites) expect(has(seed.users, r.userId) && has(seed.izakayas, r.izakayaId)).toBe(true);
    const tagPairs = seed.izakayaTags.map((r) => `${r.izakayaId}-${r.tagId}`);
    expect(new Set(tagPairs).size).toBe(tagPairs.length);
    const favPairs = seed.favorites.map((r) => `${r.userId}-${r.izakayaId}`);
    expect(new Set(favPairs).size).toBe(favPairs.length);
    expect(validateDataInput(seed, syntheticDatasetReport(seed)).ok).toBe(true);
    for (const r of seed.izakayas) {
      expect(r.name).toMatch(/架空/);
      expect(r.legacyUrl).toBeNull();
      expect(r.cid).toBeNull();
    }
    for (const stamp of [...seed.izakayas.flatMap((r) => [r.createdAt, r.updatedAt]), ...seed.favorites.map((r) => r.createdAt)]) {
      expect(stamp).toMatch(LEGACY_TIMESTAMP);
    }
  });

  it("実データの形（ChIJ・AIza・メールアドレス）が無い", () => {
    const text = JSON.stringify([seed, extras]);
    expect(text).not.toMatch(/ChIJ|AIza/);
    expect(text.match(/@[^"]*/g)?.every((m) => m.startsWith("@example.invalid"))).toBe(true);
  });
});

// 手元の D1 に入れる旅程表の合成データ（F5。specs/005-plans の data-model.md の 7）。SYNTHETIC_DATASET（F2）は変えない
describe("旅程表の合成データ（SYNTHETIC_SEED_DATASET。F5）", () => {
  const seed = SYNTHETIC_SEED_DATASET;
  const extras = SYNTHETIC_SEED_EXTRAS;
  /** F5 が足した旅程表（F2 の SYNTHETIC_DATASET に無い番号） */
  const added = seed.plans.filter((p) => !SYNTHETIC_DATASET.plans.some((q) => q.id === p.id));
  const itemsOf = (planId: number) => seed.planItems.filter((i) => i.planId === planId).sort((a, b) => a.position - b.position);
  const listed = (izakayaId: number) => isListed(extras.find((e) => e.izakayaId === izakayaId)!);

  it("F5 の旅程表を足し、番号は今の最大の続き。作った日時はどれも違い、F2 の旅程表より新しい", () => {
    expect(added.length).toBeGreaterThanOrEqual(3);
    const maxF2 = Math.max(...SYNTHETIC_DATASET.plans.map((p) => p.id));
    for (const p of added) expect(p.id).toBeGreaterThan(maxF2);
    const stamps = seed.plans.map((p) => p.createdAt);
    expect(new Set(stamps).size).toBe(stamps.length);
    const newestF2 = SYNTHETIC_DATASET.plans.map((p) => p.createdAt).sort().at(-1)!;
    for (const p of added) expect(p.createdAt > newestF2, `旅程表 ${p.id}`).toBe(true);
    const maxItemF2 = Math.max(...SYNTHETIC_DATASET.planItems.map((i) => i.id));
    for (const i of seed.planItems.filter((i) => added.some((p) => p.id === i.planId))) expect(i.id).toBeGreaterThan(maxItemF2);
  });

  it("旅程表の店の位置は、旅程表ごとに 0 からの連番", () => {
    for (const p of seed.plans) {
      const positions = itemsOf(p.id).map((i) => i.position);
      expect(positions, `旅程表 ${p.id}`).toEqual(positions.map((_, i) => i));
    }
  });

  it("合成のユーザー2の公開中の旅程表がある（店が 1 件以上）", () => {
    const found = added.filter((p) => p.userId === 2 && p.isPublic && itemsOf(p.id).length >= 1);
    expect(found.length).toBeGreaterThanOrEqual(1);
  });

  it("合成のユーザー1の、載せていない店（非表示の店 8 と place_id の無い店 7）と載せている店が入った旅程表がある。先頭は載せていない店", () => {
    const found = added.filter((p) => {
      if (p.userId !== 1) return false;
      const ids = itemsOf(p.id).map((i) => i.izakayaId);
      return ids.includes(8) && ids.includes(7) && ids.some(listed) && !listed(ids[0]!);
    });
    expect(found.length).toBeGreaterThanOrEqual(1);
    // 店 8 は非表示、店 7 は place_id が無い（載せていない理由が両方ある）
    expect(extras.find((e) => e.izakayaId === 8)!.hidden).toBe(true);
    expect(extras.find((e) => e.izakayaId === 7)!.placeId).toBeNull();
  });

  it("合成のユーザー1の、店が 6 件以上の旅程表がある（載せている店が 6 件以上）", () => {
    const found = added.filter((p) => p.userId === 1 && itemsOf(p.id).filter((i) => listed(i.izakayaId)).length >= 6);
    expect(found.length).toBeGreaterThanOrEqual(1);
  });

  it("F5 の旅程表の名前・説明は「合成の旅程表」の形で、実在の店名・人名が無い", () => {
    for (const p of added) {
      expect(p.name, `旅程表 ${p.id}`).toMatch(/^合成の旅程表/);
      if (p.description !== null) expect(p.description).toMatch(/^合成の/);
    }
    // 載せている店は架空酒場だけ（旅程表の店は、合成の店を指す）
    for (const i of seed.planItems) expect(seed.izakayas.some((z) => z.id === i.izakayaId), `店 ${i.izakayaId}`).toBe(true);
  });

  it("移行データと同じ整い方で、取り込みの書く前の確かめを通る。実データの形が無い", () => {
    expect(validateDataInput(seed, syntheticDatasetReport(seed)).ok).toBe(true);
    for (const stamp of added.flatMap((p) => [p.createdAt, p.updatedAt])) expect(stamp).toMatch(LEGACY_TIMESTAMP);
    expect(JSON.stringify(seed.plans) + JSON.stringify(seed.planItems)).not.toMatch(/ChIJ|AIza|@/);
  });
});

// 一覧の段階表示（F8。specs/008-izakaya-list-more の data-model.md の 6、research.md S-02）の確かめ用に足した店。
// 「次の10件を表示」→「残りの5件を表示」→ ボタンが消える、を確かめられるよう、載せている店を 25 にする。
// 足した店は座標とタグを持たないので、近い10件とタグの件数（F4 の E2E の前提）は変わらない
describe("一覧の段階表示の合成データ（SYNTHETIC_SEED_DATASET・SYNTHETIC_SEED_EXTRAS。F8）", () => {
  const seed = SYNTHETIC_SEED_DATASET;
  const extras = SYNTHETIC_SEED_EXTRAS;
  const F8_IDS = [19, 20, 21, 22, 23, 24, 25, 26, 27, 28];

  /** 載せている店で、有効な座標のある店の番号（入れる時刻から見て） */
  function listedWithLocationIds(): number[] {
    return extras
      .filter((e) => isListed(e) && e.location !== null && isLocationValid({ locationFetchedAt: locationFetchedAt(e.location.age, NOW) }, NOW))
      .map((e) => e.izakayaId);
  }

  it("載せている店は 25 店", () => {
    expect(extras.filter((e) => isListed(e))).toHaveLength(25);
  });

  it("番号 19〜28 の店があり、どれも載せている店（place_id は合成の形、非表示でない）で、座標が無い", () => {
    for (const id of F8_IDS) {
      expect(seed.izakayas.some((r) => r.id === id), `店 ${id}`).toBe(true);
      const extra = extras.find((e) => e.izakayaId === id);
      expect(extra, `店 ${id}`).toBeDefined();
      expect(isListed(extra!), `店 ${id}`).toBe(true);
      expect(extra!.placeId).toMatch(/^synthetic-place-\d{4}$/);
      expect(extra!.location, `店 ${id}`).toBeNull();
    }
  });

  it("番号 19〜28 の店にはタグが無い（店とタグの組を足さない）", () => {
    expect(seed.izakayaTags.filter((r) => F8_IDS.includes(r.izakayaId))).toEqual([]);
  });

  it("番号 19〜28 の店名は、店名検索のテストの語に当たらない", () => {
    // E2E の語（100・a_b・c\d・abc）と、単体（test/db/izakaya-list.test.ts）の語。大文字小文字を区別しない語（abc・bar）は小文字にして比べる
    const words = ["100", "a_b", "c\\d", "abc", "いろは", "にほへ", "とちり", "ぬるを", "たれそ", "つねな", "bar", "%", "_", "\\"];
    for (const id of F8_IDS) {
      const name = seed.izakayas.find((r) => r.id === id)!.name;
      for (const word of words) expect(name.toLowerCase().includes(word), `店 ${id} と「${word}」`).toBe(false);
    }
  });

  it("座標のある載せている店の数と、その店のタグごとの件数は F4 のまま（近い10件とタグの件数の前提）", () => {
    const valid = listedWithLocationIds();
    expect(valid.sort((a, b) => a - b)).toEqual([1, 2, 4, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
    const validSet = new Set(valid);
    const counts = seed.tags.map((t) => seed.izakayaTags.filter((r) => r.tagId === t.id && validSet.has(r.izakayaId)).length);
    expect(counts).toEqual([4, 8, 3, 2, 3]);
  });

  it("載せている店のタグごとの件数も F4 のまま（タグで絞った一覧の件数）", () => {
    const listed = new Set(extras.filter((e) => isListed(e)).map((e) => e.izakayaId));
    const counts = seed.tags.map((t) => seed.izakayaTags.filter((r) => r.tagId === t.id && listed.has(r.izakayaId)).length);
    expect(counts).toEqual([5, 8, 3, 2, 3]);
  });
});

// 合成のクチコミ（F23。specs/023-izakaya-reviews の research.md R-06 の確かめ方・R-14 の「合成データ」、data-model.md の 1、tasks.md T006）
describe("合成のクチコミ（SYNTHETIC_REVIEWS。F23）", () => {
  const seed = SYNTHETIC_SEED_DATASET;
  const reviews = SYNTHETIC_REVIEWS;
  const authors = SYNTHETIC_REVIEW_AUTHORS;
  const listed = (id: number) => isListed(SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!);
  const reviewsOf = (shop: number) => reviews.filter((r) => r.izakayaId === shop);
  const userOf = (id: number) => seed.users.find((u) => u.id === id);

  it("合成のクチコミの番号は 700001 からの連番で、ほかの合成データの番号と重ならない", () => {
    expect(reviews.map((r) => r.id)).toEqual(reviews.map((_, i) => 700_001 + i));
    const others = [seed.users, seed.izakayas, seed.tags, seed.plans, seed.planItems, seed.favorites].flatMap((rows) => rows.map((r) => r.id));
    expect(Math.max(...others)).toBeLessThan(700_000);
  });

  it("書く人は合成データにすでにいるユーザーだけ（高い番号のユーザーを足さない。ログインで作られる人の番号を変えない）", () => {
    for (const r of reviews) expect(userOf(r.userId), `クチコミ ${r.id}`).toBeDefined();
    expect(new Set(reviews.map((r) => r.userId))).toEqual(new Set([authors.legacy.id, authors.named.id, authors.anonymous.id]));
    expect(authors.legacy).toEqual({ id: 1, name: userOf(1)!.name });
    expect(userOf(authors.legacy.id)!.googleSub).toBe("synthetic-user-0001");
  });

  it("匿名だけを書く人は名前で出すクチコミを書かず、その人の名前はどのクチコミの値にも無い", () => {
    const anonymous = reviews.filter((r) => r.userId === authors.anonymous.id);
    expect(anonymous.length).toBeGreaterThanOrEqual(1);
    for (const r of anonymous) expect(r.display).toBe("anonymous");
    expect(JSON.stringify(reviews)).not.toContain(authors.anonymous.name);
    // 名前で出す人は名前だけ
    for (const r of reviews.filter((x) => x.userId === authors.named.id)) expect(r.display).toBe("named");
  });

  it("名前で出したもの・匿名のもの・旧ユーザー（synthetic-user-0001）の名前と匿名・本文に改行と HTML のような文字がある", () => {
    expect(reviews.some((r) => r.display === "named" && r.userId !== authors.legacy.id)).toBe(true);
    expect(reviews.some((r) => r.display === "anonymous" && r.userId !== authors.legacy.id)).toBe(true);
    const legacyReviews = reviews.filter((r) => r.userId === authors.legacy.id);
    expect(legacyReviews.map((r) => r.display).sort()).toEqual(["anonymous", "named"]);
    expect(reviews.some((r) => r.body.includes("\n"))).toBe(true);
    expect(reviews.some((r) => /<[a-z]+>/.test(r.body) && r.body.includes("&"))).toBe(true);
  });

  it("値どうしの決まり: display は named・anonymous だけ。named は書いた人の名前、anonymous は NULL", () => {
    for (const r of reviews) {
      expect(["named", "anonymous"]).toContain(r.display);
      if (r.display === "named") expect(r.displayName).toBe(userOf(r.userId)!.name);
      else expect(r.displayName).toBeNull();
    }
  });

  it("request_id は人ごとに重ならない（本文の整い方と request_id の形は test/db/seed.test.ts で確かめる）", () => {
    const pairs = reviews.map((r) => `${r.userId}-${r.requestId}`);
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it("日付と日時は決まった過去の値（今日の上限に数えられない）", () => {
    for (const r of reviews) {
      expect(r.dayJst).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.dayJst < "2026-12-01").toBe(true);
      expect(r.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+00:00$/);
    }
  });

  it("51 件以上ある店（REVIEW_SHOP_MANY）と、名前・匿名の混ざった店（REVIEW_SHOP_MIXED）がある。どちらも載せている店", () => {
    expect(listed(SYNTHETIC_REVIEW_SHOPS.many)).toBe(true);
    expect(reviewsOf(SYNTHETIC_REVIEW_SHOPS.many).length).toBeGreaterThanOrEqual(51);
    // 旧ユーザーは REVIEW_SHOP_MIXED だけに書く（旧ユーザーとして見たときの「自分」の印を1つの店で確かめる）
    expect(reviewsOf(SYNTHETIC_REVIEW_SHOPS.many).some((r) => r.userId === authors.legacy.id)).toBe(false);
    expect(listed(SYNTHETIC_REVIEW_SHOPS.mixed)).toBe(true);
    const mixed = reviewsOf(SYNTHETIC_REVIEW_SHOPS.mixed);
    expect(mixed.some((r) => r.display === "named")).toBe(true);
    expect(mixed.some((r) => r.display === "anonymous")).toBe(true);
    expect(mixed.some((r) => r.userId === authors.legacy.id)).toBe(true);
  });

  it("クチコミの無い店が 10 店（REVIEW_SHOP_EMPTY と REVIEW_SHOP_W1〜W9）。どれも載せている店で重ならない", () => {
    const empty = [SYNTHETIC_REVIEW_SHOPS.empty, ...SYNTHETIC_REVIEW_SHOPS.writable];
    expect(empty).toHaveLength(10);
    expect(new Set([...empty, SYNTHETIC_REVIEW_SHOPS.mixed, SYNTHETIC_REVIEW_SHOPS.many]).size).toBe(12);
    for (const shop of empty) {
      expect(listed(shop), `店 ${shop}`).toBe(true);
      expect(reviewsOf(shop), `店 ${shop}`).toEqual([]);
    }
  });

  it("クチコミは載せている店を指す", () => {
    for (const r of reviews) expect(listed(r.izakayaId)).toBe(true);
  });

  it("本文は合成の値で、メールや実在の値の形が無い", () => {
    const text = JSON.stringify(reviews);
    expect(text).not.toMatch(/@/);
    expect(text).not.toMatch(/ChIJ|AIza/);
    for (const r of reviews) expect(r.body).toMatch(/合成|<b>/);
  });
});

// 合成のチェックイン（F24。specs/024-izakaya-checkins の research.md R-17 の「合成データ」、tasks.md T006）
describe("合成のチェックイン（SYNTHETIC_CHECKINS。F24）", () => {
  const seed = SYNTHETIC_SEED_DATASET;
  const checkins = SYNTHETIC_CHECKINS;
  /** E2E のユーザー本人（旧ユーザー。Google アカウントの ID が synthetic-user-0001） */
  const e2eUser = seed.users.find((u) => u.googleSub === "synthetic-user-0001")!;
  const extraOf = (id: number) => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!;
  const ofUserShop = (userId: number, shop: number) => checkins.filter((c) => c.userId === userId && c.izakayaId === shop);

  it("番号は 800001 からの連番で、ほかの合成データの番号と重ならない", () => {
    expect(checkins.map((c) => c.id)).toEqual(checkins.map((_, i) => 800_001 + i));
    const others = [seed.users, seed.izakayas, seed.tags, seed.plans, seed.planItems, seed.favorites, SYNTHETIC_REVIEWS].flatMap((rows) => rows.map((r) => r.id));
    expect(Math.max(...others)).toBeLessThan(800_000);
  });

  it("E2E のユーザー本人に、3回の店（日付を3日に分ける）と1回の店がある。どちらも座標の新しい載せている店", () => {
    expect(e2eUser).toBeDefined();
    const three = ofUserShop(e2eUser.id, SYNTHETIC_CHECKIN_SHOPS.threeVisits);
    expect(new Set(three.map((c) => c.visitDay)).size).toBe(3);
    expect(ofUserShop(e2eUser.id, SYNTHETIC_CHECKIN_SHOPS.oneVisit)).toHaveLength(1);
    for (const shop of [SYNTHETIC_CHECKIN_SHOPS.threeVisits, SYNTHETIC_CHECKIN_SHOPS.oneVisit]) {
      expect(isListed(extraOf(shop))).toBe(true);
      expect(extraOf(shop).location?.age).toBe("fresh");
    }
  });

  it("ほかの合成のユーザーのチェックインがあり、本人がまだ来ていない店を含む", () => {
    const others = checkins.filter((c) => c.userId !== e2eUser.id);
    expect(others.length).toBeGreaterThan(0);
    const mine = new Set(checkins.filter((c) => c.userId === e2eUser.id).map((c) => c.izakayaId));
    expect(others.some((c) => !mine.has(c.izakayaId))).toBe(true);
    // E2E が押す店（本人がまだ来ていない、座標の新しい載せている店）
    const target = SYNTHETIC_CHECKIN_SHOPS.notVisited;
    expect(mine.has(target)).toBe(false);
    expect(isListed(extraOf(target))).toBe(true);
    expect(extraOf(target).location?.age).toBe("fresh");
  });

  it("座標の無い載せている店が1つ以上ある", () => {
    expect(SYNTHETIC_SEED_EXTRAS.some((e) => isListed(e) && e.location === null)).toBe(true);
  });

  it("ユーザーと店は合成データにあり、同じ人・店・日は重ならない。日付は合成の固定の値（今日の日付に頼らない）", () => {
    for (const c of checkins) {
      expect(seed.users.some((u) => u.id === c.userId), `チェックイン ${c.id}`).toBe(true);
      expect(seed.izakayas.some((i) => i.id === c.izakayaId), `チェックイン ${c.id}`).toBe(true);
      expect(c.visitDay).toMatch(/^2026-1[12]-\d{2}$/);
      expect(c.createdAt).toBe(`${c.visitDay}T03:00:00.000+00:00`);
    }
    const keys = checkins.map((c) => `${c.userId}-${c.izakayaId}-${c.visitDay}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
