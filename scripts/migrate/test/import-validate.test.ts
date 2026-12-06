// 書く前の確かめ（scripts/migrate/lib/import-validate.ts）のテスト（specs/002-data-migration の research.md R-06、spec の US1 の 6、FR-020）。
// DB に触らずに、移行データとレポートの形・必須の値・親の無い行・組の重複・旧番号の重複を確かめ、
// 外れたらテーブルの名前・行の番号・理由だけを出す（値は出さない。FR-022）。

import { describe, expect, it } from "vitest";

import { SYNTHETIC_DATASET } from "../../seed/synthetic.ts";
import type { Dataset, DatasetReport } from "../lib/dataset.ts";
import { formatProblems, validateDataInput } from "../lib/import-validate.ts";

function dataset(): Dataset {
  return structuredClone(SYNTHETIC_DATASET);
}

function reportFor(d: Dataset): DatasetReport {
  return {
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
    nextIds: { users: 4, izakayas: 9, tags: 6, plans: 5, planItems: 7, favorites: 3 },
    warnings: [],
  };
}

function problemsOf(d: Dataset, r: unknown = reportFor(d)): string[] {
  const result = validateDataInput(d, r);
  return result.ok ? [] : formatProblems(result.problems);
}

describe("問題が無いとき", () => {
  it("合成データとそのレポートは通り、型の付いた値を返す", () => {
    const d = dataset();
    const result = validateDataInput(d, reportFor(d));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.dataset.izakayas).toHaveLength(SYNTHETIC_DATASET.izakayas.length);
      expect(result.report.nextIds.izakayas).toBe(9);
    }
  });
});

describe("形", () => {
  it("項目が無い・型が違う行は、テーブルの名前と何件目かと項目の名前だけを出す", () => {
    const d = dataset() as unknown as { izakayas: Record<string, unknown>[]; users: Record<string, unknown>[] };
    delete d.izakayas[1]!.name;
    d.users[0]!.createdAt = 12345;
    const lines = problemsOf(d as unknown as Dataset);
    expect(lines).toContain("izakayas の 2 件目: name の形が違う");
    expect(lines).toContain("users の 1 件目: createdAt の形が違う");
  });

  it("日時は旧 DB の書き出しの形（マイクロ秒まで、Z 付き）だけ", () => {
    const d = dataset();
    d.plans[0]!.updatedAt = "2024-07-02 10:00:00";
    expect(problemsOf(d)).toContain("plans の 1 件目: updatedAt の形が違う");
  });

  it("レポートの形が違えば止まる", () => {
    const d = dataset();
    expect(problemsOf(d, { nextIds: {} })).toContainEqual(expect.stringMatching(/^dataset-report: .+ の形が違う$/));
  });
});

describe("必須の値", () => {
  it("店名が空（空白だけを含む）", () => {
    const d = dataset();
    d.izakayas[1]!.name = "   ";
    expect(problemsOf(d)).toContain("izakayas の 2: 店名が空");
  });

  it("ユーザーの Google アカウントの ID が無い", () => {
    const d = dataset();
    d.users[2]!.googleSub = null;
    expect(problemsOf(d)).toContain("users の 3: Google アカウントの ID が無い");
  });
});

describe("親の無い行", () => {
  it("店とタグの組・旅程表・旅程表の店・お気に入りの親が無い", () => {
    const d = dataset();
    d.izakayaTags.push({ izakayaId: 99, tagId: 1 });
    d.plans[0]!.userId = 77;
    d.planItems[0]!.izakayaId = 3; // 欠番の店
    d.favorites[0]!.userId = 88;
    const lines = problemsOf(d);
    expect(lines).toContain("izakaya_tags の 店 99・タグ 1: 店が無い");
    expect(lines).toContain("plans の 1: ユーザーが無い");
    expect(lines).toContain("plan_items の 1: 店が無い");
    expect(lines).toContain("favorites の 1: ユーザーが無い");
  });
});

describe("重複", () => {
  it("旧番号の重複", () => {
    const d = dataset();
    d.tags.push({ ...d.tags[0]! });
    expect(problemsOf(d)).toContain("tags の 1: 番号の重複");
  });

  it("店とタグの組・お気に入りの組・Google アカウントの ID の重複", () => {
    const d = dataset();
    d.izakayaTags.push({ ...d.izakayaTags[0]! });
    d.favorites.push({ ...d.favorites[0]!, id: 50 });
    d.users[1]!.googleSub = d.users[0]!.googleSub;
    const lines = problemsOf(d);
    expect(lines).toContain("izakaya_tags の 店 1・タグ 1: 組の重複");
    expect(lines).toContain("favorites の 50: 同じユーザーと店の組の重複");
    expect(lines).toContain("users の 2: Google アカウントの ID の重複");
  });
});

describe("移行データとレポートの食い違い", () => {
  it("件数が違う", () => {
    const d = dataset();
    const r = reportFor(d);
    r.output.izakayas += 1;
    expect(problemsOf(d, r)).toContain("dataset-report: 店の件数が移行データと違う");
  });

  it("新しい番号の振り始めが、旧番号の最大値以下", () => {
    const d = dataset();
    const r = reportFor(d);
    r.nextIds.plans = 4;
    expect(problemsOf(d, r)).toContain("dataset-report: 旅程表の新しい番号の振り始めが、旧番号の最大値以下");
  });
});

describe("値を出さない（FR-022・FR-048）", () => {
  it("外れたときの出力に、名前・紹介文・メールアドレス・Google アカウントの ID が無い", () => {
    const d = dataset();
    d.izakayas[0]!.name = "";
    d.users[1]!.googleSub = d.users[0]!.googleSub;
    delete (d.plans[0] as unknown as Record<string, unknown>).name;
    d.tags[0]!.createdAt = "不正な日時 架空酒場";
    const text = problemsOf(d).join("\n");
    expect(text).not.toBe("");
    for (const secret of ["架空酒場", "合成ユーザー", "example.invalid", "synthetic-user-", "合成の紹介文", "不正な日時"]) {
      expect(text).not.toContain(secret);
    }
  });
});
