// 書く前の確かめ（scripts/migrate/lib/import-validate.ts）のテスト（specs/002-data-migration の research.md R-06、spec の US1 の 6、FR-020）。
// DB に触らずに、移行データとレポートの形・必須の値・親の無い行・組の重複・旧番号の重複を確かめ、
// 外れたらテーブルの名前・行の番号・理由だけを出す（値は出さない。FR-022）。

import { describe, expect, it } from "vitest";

import { SYNTHETIC_DATASET } from "../../seed/synthetic.ts";
import type { Dataset, DatasetReport } from "../lib/dataset.ts";
import {
  checkDatasetShopsInTable,
  formatProblems,
  tagSpellingProblems,
  validateDataInput,
  validatePlacesTable,
  validateTagsFile,
} from "../lib/import-validate.ts";
import { PLACES_COLUMNS } from "../lib/places-sheet.ts";
import type { PlacesTable } from "../lib/places-table.ts";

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

// ---- 店の確認のテーブル（research.md R-06、contracts/izakaya-places-table.md の「取り込み」、spec の US2 の 3・4・7・8） ----

const EMPTY_CELLS = Object.fromEntries(PLACES_COLUMNS.map((c) => [c, ""]));

function placesTable(rows: Record<string, string>[], header: string[] = [...PLACES_COLUMNS]): PlacesTable {
  return { header, rows: rows.map((cells, i) => ({ line: i + 2, cells: { ...EMPTY_CELLS, ...cells } })) };
}

const SHOP_IDS = new Set([1, 2, 4, 5, 6, 7, 8]);

describe("店の確認のテーブル: 問題が無いとき", () => {
  it("place_id（決めた・なし・未定）・非表示・新しい店（店名・紹介文・タグ）を、取り込みに渡す形にする", () => {
    const r = validatePlacesTable(
      placesTable([
        { 番号: "1", 店名: "架空酒場 いろは", place_id: "synthetic-place-0001" },
        { 番号: "2", place_id: "なし", 非表示: "1" },
        { 番号: "4", 照合: "要確認: 候補なし" },
        { 番号: " 5 ", place_id: " synthetic-place-0005 " },
        { 店名: " 架空酒場 新店 ", place_id: "synthetic-place-0100", 紹介文: "合成の紹介文", タグ: "立ち飲み、 安い 、、立ち飲み", 非表示: "" },
        { 店名: "架空酒場 新店2", place_id: "synthetic-place-0101", 紹介文: "  ", 非表示: "1" },
        { メモ: "" },
      ]),
      SHOP_IDS,
    );
    expect(r).toEqual({
      ok: true,
      sheet: {
        shops: [
          { id: 1, line: 2, decided: true, placeId: "synthetic-place-0001", hidden: false },
          { id: 2, line: 3, decided: true, placeId: null, hidden: true },
          { id: 4, line: 4, decided: false, placeId: null, hidden: false },
          { id: 5, line: 5, decided: true, placeId: "synthetic-place-0005", hidden: false },
        ],
        newShops: [
          { line: 6, placeId: "synthetic-place-0100", name: "架空酒場 新店", description: "合成の紹介文", hidden: false, tags: ["立ち飲み", "安い"] },
          { line: 7, placeId: "synthetic-place-0101", name: "架空酒場 新店2", description: null, hidden: true, tags: [] },
        ],
      },
    });
  });

  it("移行データが無いとき（--places だけ）は、番号が移行データにあるかを確かめない", () => {
    expect(validatePlacesTable(placesTable([{ 番号: "99", place_id: "synthetic-place-0099" }]), null).ok).toBe(true);
  });

  it("列の順が違っても、知らない列があってもよい。取り込みに使わない列（照合・候補・リンク）は無くてもよい", () => {
    const r = validatePlacesTable(
      placesTable([{ 番号: "1", place_id: "synthetic-place-0001" }], ["メモ", "タグ", "紹介文", "非表示", "place_id", "店名", "番号"]),
      SHOP_IDS,
    );
    expect(r.ok).toBe(true);
  });
});

describe("店の確認のテーブル: 止まるとき", () => {
  const problemsOf = (table: PlacesTable, ids: ReadonlySet<number> | null = SHOP_IDS) => {
    const r = validatePlacesTable(table, ids);
    expect(r.ok).toBe(false);
    return r.ok ? [] : formatProblems(r.problems);
  };

  it("見出しに、取り込みが読む列が無い", () => {
    expect(problemsOf(placesTable([{ 番号: "1" }], ["番号", "店名", "place_id"]))).toEqual([
      "店の確認のテーブル: 見出しに「非表示」が無い",
      "店の確認のテーブル: 見出しに「紹介文」が無い",
      "店の確認のテーブル: 見出しに「タグ」が無い",
    ]);
  });

  it("行が1つも無い（全部の店を非表示にしてしまわないように）", () => {
    expect(problemsOf(placesTable([]))).toEqual(["店の確認のテーブル: 行が無い"]);
  });

  it("番号の形・番号の重複・移行データに無い番号", () => {
    expect(
      problemsOf(
        placesTable([
          { 番号: "1.5" },
          { 番号: "1" },
          { 番号: "1" },
          { 番号: "3" },
          { 番号: "1.23457E+19" },
        ]),
      ),
    ).toEqual([
      "店の確認のテーブルの 2 行目: 番号の形が違う",
      "店の確認のテーブルの 4 行目（番号 1）: 番号の重複（3 行目と同じ）",
      "店の確認のテーブルの 5 行目（番号 3）: 番号が移行データに無い",
      "店の確認のテーブルの 6 行目: 番号の形が違う",
    ]);
  });

  it("非表示は 1 か空だけ", () => {
    expect(problemsOf(placesTable([{ 番号: "1", 非表示: "0" }, { 番号: "2", 非表示: "はい" }]))).toEqual([
      "店の確認のテーブルの 2 行目（番号 1）: 非表示は 1 か空",
      "店の確認のテーブルの 3 行目（番号 2）: 非表示は 1 か空",
    ]);
  });

  it("place_id の形（空・なし・Google の ID の文字だけ）", () => {
    expect(
      problemsOf(placesTable([{ 番号: "1", place_id: "https://maps.app.goo.gl/x" }, { 番号: "2", place_id: "ID あり" }, { 番号: "4", place_id: "無し" }])),
    ).toEqual([
      "店の確認のテーブルの 2 行目（番号 1）: place_id の形が違う",
      "店の確認のテーブルの 3 行目（番号 2）: place_id の形が違う",
      "店の確認のテーブルの 4 行目（番号 4）: place_id の形が違う",
    ]);
  });

  it("同じ place_id が2つの店に書かれている（旧番号の店どうし・新しい店とも。US2 の 4）。2つの行を出す", () => {
    expect(
      problemsOf(
        placesTable([
          { 番号: "1", place_id: "synthetic-place-0001" },
          { 番号: "2", place_id: "synthetic-place-0001" },
          { 番号: "4", place_id: "なし" },
          { 番号: "5", place_id: "なし" },
          { 店名: "架空酒場 新店", place_id: "synthetic-place-0001" },
        ]),
      ),
    ).toEqual([
      "店の確認のテーブルの 3 行目（番号 2）: place_id の重複（2 行目（番号 1）と同じ）",
      "店の確認のテーブルの 6 行目: place_id の重複（2 行目（番号 1）と同じ）",
    ]);
  });

  it("新しい店の店名と place_id（リンクだけでは取り込めない。「なし」も書けない）", () => {
    expect(
      problemsOf(
        placesTable([
          { place_id: "synthetic-place-0100" },
          { 店名: "架空酒場 リンク待ち", 店のリンク: "https://maps.app.goo.gl/x" },
          { 店名: "架空酒場 なし", place_id: "なし" },
        ]),
      ),
    ).toEqual([
      "店の確認のテーブルの 2 行目: 新しい店の店名が無い",
      "店の確認のテーブルの 3 行目: 新しい店の place_id が無い（pnpm migrate:places で探すか、place_id を書く）",
      "店の確認のテーブルの 4 行目: 新しい店の place_id に「なし」は書けない（載せないなら行を消す）",
    ]);
  });

  it("使えない文字（NUL）を含む欄", () => {
    expect(problemsOf(placesTable([{ 店名: "架空\u0000酒場", place_id: "synthetic-place-0100" }]))).toEqual([
      "店の確認のテーブルの 2 行目: 店名に使えない文字がある",
    ]);
  });

  it("外れたときの出力に、店名・紹介文・タグの名前・place_id の値が無い", () => {
    const lines = problemsOf(
      placesTable([
        { 番号: "1", place_id: "synthetic-place-0001", 非表示: "x" },
        { 番号: "2", place_id: "synthetic-place-0001" },
        { 店名: "架空酒場 新店", 紹介文: "合成の紹介文", タグ: "立ち飲み" },
      ]),
    ).join("\n");
    for (const v of ["synthetic-place", "架空酒場", "合成の紹介文", "立ち飲み"]) expect(lines).not.toContain(v);
  });
});

describe("店の確認のテーブル: 移行データの店の行が無い（--data --places。レビューの MEDIUM-1）", () => {
  it("移行データの店がすべてテーブルにあれば、問題なし（非表示の行・番号の形が違う行があっても、番号があれば数える）", () => {
    const rows = [...SHOP_IDS].map((id) => ({ 番号: String(id), 非表示: id === 8 ? "1" : "" }));
    expect(checkDatasetShopsInTable(placesTable(rows), SHOP_IDS)).toEqual([]);
    expect(checkDatasetShopsInTable(placesTable([...rows, { 番号: " 9 " }]), SHOP_IDS)).toEqual([]);
  });

  it("無い店の番号を1行にまとめて出す。行を消さずに非表示に 1 を書くこと・pnpm migrate:places で行が戻ることも出す", () => {
    const rows = [...SHOP_IDS].filter((id) => id !== 6 && id !== 8).map((id) => ({ 番号: String(id) }));
    expect(formatProblems(checkDatasetShopsInTable(placesTable([...rows, { 番号: "6.0" }]), SHOP_IDS))).toEqual([
      "店の確認のテーブル: 移行データの店の行が無い（番号 6, 8）。pnpm migrate:places を流し直すと行が戻る。載せないときも、行は消さずに非表示に 1 を書く",
    ]);
  });

  it("無い店が 20 より多ければ、最初の 20 と残りの数を出す", () => {
    const ids = new Set(Array.from({ length: 25 }, (_, i) => i + 1));
    const [problem] = formatProblems(checkDatasetShopsInTable(placesTable([{ 番号: "1" }]), ids));
    expect(problem).toContain("（番号 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21 ほか 4 件）");
  });
});

// ---- F12（specs/012-place-sheet-tags）: 旧番号の行のタグ・紹介文と tags.csv ----

describe("店の確認のテーブル: 旧番号の行のタグの欄（F12 の US1。research.md R-01、FR-001・FR-002・FR-016）", () => {
  const shopsOf = (rows: Record<string, string>[]) => {
    const r = validatePlacesTable(placesTable(rows), SHOP_IDS);
    expect(r.ok).toBe(true);
    return r.ok ? r.sheet.shops : [];
  };
  const problemsOf = (rows: Record<string, string>[]) => {
    const r = validatePlacesTable(placesTable(rows), SHOP_IDS);
    expect(r.ok).toBe(false);
    return r.ok ? [] : formatProblems(r.problems);
  };

  it("空は「変えない」（タグの項目を付けない）。空白だけも空", () => {
    const [a, b] = shopsOf([{ 番号: "1" }, { 番号: "2", タグ: "  " }]);
    expect(a!.tags).toBeUndefined();
    expect(b!.tags).toBeUndefined();
  });

  it("書いた欄は「、」で割り、前後の空白を除き、空と重なりを捨てて、その名前のとおりにそろえる", () => {
    const [a] = shopsOf([{ 番号: "1", タグ: " 合成タグB 、、合成タグA、合成タグB、 " }]);
    expect(a!.tags).toEqual({ kind: "set", names: ["合成タグB", "合成タグA"] });
  });

  it("「なし」は全部外す（名前が空の set）", () => {
    const [a, b] = shopsOf([{ 番号: "1", タグ: "なし" }, { 番号: "2", タグ: " なし " }]);
    expect(a!.tags).toEqual({ kind: "set", names: [] });
    expect(b!.tags).toEqual({ kind: "set", names: [] });
  });

  it("「なし」と名前を混ぜた欄・区切りだけの欄・NUL を含む欄は、行の番号と理由で止まる（値は出さない）", () => {
    const lines = problemsOf([
      { 番号: "1", タグ: "なし、合成タグA" },
      { 番号: "2", タグ: "、" },
      { 番号: "4", タグ: "合成\u0000タグ" },
      { 番号: "5", タグ: "合成タグA" },
    ]);
    expect(lines).toEqual([
      "店の確認のテーブルの 2 行目（番号 1）: タグの欄で「なし」と名前を混ぜている",
      "店の確認のテーブルの 3 行目（番号 2）: タグの欄に名前が無い（外すなら「なし」）",
      "店の確認のテーブルの 4 行目（番号 4）: タグに使えない文字がある",
    ]);
    expect(lines.join("\n")).not.toContain("合成タグ");
  });

  it("新しい店の行のタグは今のまま（空は全部外す。「なし」も名前として読み、取り込みの検査が止める）", () => {
    const r = validatePlacesTable(
      placesTable([
        { 店名: "架空酒場 新店", place_id: "synthetic-place-0100", タグ: "" },
        { 店名: "架空酒場 新店2", place_id: "synthetic-place-0101", タグ: "なし" },
      ]),
      SHOP_IDS,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.sheet.newShops.map((n) => n.tags)).toEqual([[], ["なし"]]);
  });
});

describe("tags.csv の名前の決まり（F12 の US2。data-model.md の 1.2、research.md R-07・R-10、S-06）", () => {
  const rows = (names: string[]) => names.map((name, i) => ({ line: i + 2, name }));
  const problemsOf = (names: string[], datasetNames: string[] | null = null) => {
    const r = validateTagsFile(rows(names), datasetNames);
    expect(r.ok).toBe(false);
    return r.ok ? [] : formatProblems(r.problems);
  };

  it("通る名前は、前後の空白を除いた名前そのもの（NFKC にしない）をファイルの順に返す。20 書記素（結合文字・絵文字）までは通る", () => {
    const twenty = "合".repeat(18) + "が" + "👨‍👩‍👧‍👦";
    const r = validateTagsFile(rows([" 合成タグＡ ", "ｺﾞｳｾｲ", twenty]), null);
    expect(r).toEqual({
      ok: true,
      tagsToAdd: [
        { line: 2, name: "合成タグＡ" },
        { line: 3, name: "ｺﾞｳｾｲ" },
        { line: 4, name: twenty },
      ],
    });
  });

  it("空のファイルは、足すタグが無いだけで通る", () => {
    expect(validateTagsFile([], null)).toEqual({ ok: true, tagsToAdd: [] });
  });

  it.each([
    ["空白だけ", "  \u3000", "名前が空"],
    ["21 書記素", "合".repeat(20) + "👍🏽", "名前が長すぎる（20 文字まで）"],
    ["改行", "合成\nタグ", "名前に改行・タブなどの制御文字がある"],
    ["タブ", "合成\tタグ", "名前に改行・タブなどの制御文字がある"],
    ["NUL", "合成\u0000タグ", "名前に改行・タブなどの制御文字がある"],
    ["、", "合成、タグ", "名前に「、」がある（店のテーブルのタグの区切り）"],
    ["半角の ､", "合成､タグ", "名前に「、」がある（店のテーブルのタグの区切り）"],
    ["・", "合成・タグ", "名前に「・」がある（おぢの題材の文書の区切り）"],
    ["半角の ･", "合成･タグ", "名前に「・」がある（おぢの題材の文書の区切り）"],
    ["|", "合成|タグ", "名前に「|」がある（おぢの題材の文書のテーブルの区切り）"],
    ["全角の ｜", "合成｜タグ", "名前に「|」がある（おぢの題材の文書のテーブルの区切り）"],
    ["なし", "なし", "名前が「なし」（タグの欄の印）"],
    ["全角の空白で囲んだ なし", "\u3000なし ", "名前が「なし」（タグの欄の印）"],
  ])("%s の名前は「tags.csv の N 行目: 理由」で止まる（値は出さない）", (_label, name, reason) => {
    const lines = problemsOf(["合成タグA", name]);
    expect(lines).toEqual([`tags.csv の 3 行目: ${reason}`]);
    expect(lines.join("\n")).not.toContain("合成タグ");
  });

  it("同じ名前・表記だけ違う名前（全角と半角、大文字と小文字、空白）は、後の行で止まる", () => {
    expect(problemsOf(["合成タグA", "合成タグA", "合成タグａ", "合成 タグ A", "ｺﾞｳｾｲ", "ゴウセイ"])).toEqual([
      "tags.csv の 3 行目: 同じ名前が2つある（2 行目と同じ）",
      "tags.csv の 4 行目: 同じ名前が2つある（2 行目と同じ）",
      "tags.csv の 5 行目: 同じ名前が2つある（2 行目と同じ）",
      "tags.csv の 7 行目: 同じ名前が2つある（6 行目と同じ）",
    ]);
  });

  it("--data と一緒のとき、移行データのタグと表記だけ違う名前で止まる。移行データにある名前と同じ名前は通る", () => {
    expect(problemsOf(["ﾎﾙﾓﾝ", "合成タグA"], ["立ち飲み", "ホルモン"])).toEqual([
      "tags.csv の 2 行目: 移行データのタグと表記だけ違う（同じタグなら移行データの表記に合わせる）",
    ]);
    expect(validateTagsFile(rows(["ホルモン", "合成タグA"]), ["立ち飲み", "ホルモン"]).ok).toBe(true);
  });

  it("DB のタグと表記だけ違う名前（当てる前の読みで使う）", () => {
    const added = [
      { line: 2, name: "ﾎﾙﾓﾝ" },
      { line: 3, name: "立ち飲み" },
      { line: 4, name: "合成タグA" },
    ];
    expect(formatProblems(tagSpellingProblems(added, ["立ち飲み", "ホルモン"], "DB"))).toEqual([
      "tags.csv の 2 行目: DB のタグと表記だけ違う（同じタグなら DB の表記に合わせる）",
    ]);
    expect(tagSpellingProblems(added.slice(1), ["立ち飲み", "ホルモン"], "DB")).toEqual([]);
  });
});

describe("店の確認のテーブル: 旧番号の行の紹介文の欄（F12 の US3。research.md R-02、S-01・S-08）", () => {
  const shopsOf = (rows: Record<string, string>[]) => {
    const r = validatePlacesTable(placesTable(rows), SHOP_IDS);
    expect(r.ok).toBe(true);
    return r.ok ? r.sheet.shops : [];
  };

  it("空・空白と改行だけは「変えない」（紹介文の項目を付けない）", () => {
    const [a, b] = shopsOf([{ 番号: "1" }, { 番号: "2", 紹介文: " \r\n\u3000\t" }]);
    expect(a!.description).toBeUndefined();
    expect(b!.description).toBeUndefined();
  });

  it("書いた欄は、改行を LF に、前後の空白を除いてそろえた値の set", () => {
    const [a] = shopsOf([{ 番号: "1", 紹介文: "\u3000合成の紹介文\r\n2行目 \r\n" }]);
    expect(a!.description).toEqual({ kind: "set", value: "合成の紹介文\n2行目" });
  });

  it("JS の trim() で消える空白だけ（NBSP・全角でない幅の空白など）も「変えない」（契約の「空白だけは変えない」。レビューの軽微）", () => {
    const [a, b] = shopsOf([{ 番号: "1", 紹介文: "\u00A0" }, { 番号: "2", 紹介文: " \u00A0\u2003\r\n\u3000" }]);
    expect(a!.description).toBeUndefined();
    expect(b!.description).toBeUndefined();
  });

  it("「なし」は紹介文を消す（value が null。S-01）", () => {
    const [a] = shopsOf([{ 番号: "1", 紹介文: " なし\r\n" }]);
    expect(a!.description).toEqual({ kind: "set", value: null });
  });

  it("NUL を含む欄は、行の番号と理由で止まる（値は出さない）", () => {
    const r = validatePlacesTable(placesTable([{ 番号: "1", 紹介文: "合成の\u0000紹介文" }]), SHOP_IDS);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(formatProblems(r.problems)).toEqual(["店の確認のテーブルの 2 行目（番号 1）: 紹介文に使えない文字がある"]);
  });

  it("新しい店の行の紹介文は今のまま（trim() で読み、「なし」は「なし」という文。S-08）", () => {
    const r = validatePlacesTable(
      placesTable([
        { 店名: "架空酒場 新店", place_id: "synthetic-place-0100", 紹介文: " なし " },
        { 店名: "架空酒場 新店2", place_id: "synthetic-place-0101", 紹介文: " 合成の紹介文\r\n " },
      ]),
      SHOP_IDS,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.sheet.newShops.map((n) => n.description)).toEqual(["なし", "合成の紹介文"]);
  });
});

describe("店の確認のテーブル: Excel のエラーの値（レビューの軽微。Excel が値を変えた可能性）", () => {
  const EXCEL_ERRORS = ["#NAME?", "#VALUE!", "#REF!", "#DIV/0!", "#N/A", "#NUM!", "#NULL!", "#SPILL!", "#CALC!"];
  const problemsOf = (rows: Record<string, string>[]) => {
    const r = validatePlacesTable(placesTable(rows), SHOP_IDS);
    expect(r.ok).toBe(false);
    return r.ok ? [] : formatProblems(r.problems);
  };

  it("旧番号の行のタグ・紹介文と、新しい店の行の紹介文が、ちょうど Excel のエラーの値なら、行の番号と理由で止まる（値は出さない）", () => {
    for (const value of EXCEL_ERRORS) {
      const lines = problemsOf([
        { 番号: "1", タグ: value },
        { 番号: "2", 紹介文: ` ${value} ` },
        { 店名: "架空酒場 新店", place_id: "synthetic-place-0100", 紹介文: value },
      ]);
      expect(lines).toEqual([
        "店の確認のテーブルの 2 行目（番号 1）: タグが Excel のエラーの値（Excel が値を変えた可能性）",
        "店の確認のテーブルの 3 行目（番号 2）: 紹介文が Excel のエラーの値（Excel が値を変えた可能性）",
        "店の確認のテーブルの 4 行目: 紹介文が Excel のエラーの値（Excel が値を変えた可能性）",
      ]);
      expect(lines.join("\n")).not.toContain(value);
    }
  });

  it("エラーの値を含むだけの文や、ほかの # で始まる文は止めない", () => {
    const r = validatePlacesTable(
      placesTable([
        { 番号: "1", 紹介文: "合成の紹介文 #N/A" },
        { 番号: "2", 紹介文: "#合成" },
        { 店名: "架空酒場 新店", place_id: "synthetic-place-0100", 紹介文: "#REF!は合成" },
      ]),
      SHOP_IDS,
    );
    expect(r.ok).toBe(true);
  });
});
