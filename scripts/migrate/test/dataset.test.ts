// 合成データ（scripts/legacy-db/fixture.sql を export.sql で書き出したもの）で、移行データへの変換を確かめる。
// 合成データの中身は fixture.sql のコメントを参照。期待値の作り直しは scripts/legacy-db/test-export.sh。

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import { buildDataset, formatReport, type Dataset, type DatasetReport } from "../lib/dataset.ts";
import { parseLegacyTable, readLegacyExport } from "../lib/legacy-export.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/legacy-export", import.meta.url));

let dataset: Dataset;
let report: DatasetReport;
beforeAll(async () => {
  ({ dataset, report } = buildDataset(await readLegacyExport(FIXTURE)));
});

describe("readLegacyExport", () => {
  it("\\N を null、t/f を真偽値、数字を数値にする", () => {
    const plans = parseLegacyTable(
      "plans",
      "id,user_id,name,public,description,created_at,updated_at\n" +
        "2,1,\\N,\\N,,2024-08-01T10:00:00.000000Z,2024-10-01T10:00:00.000000Z\n",
    );
    expect(plans).toEqual([
      {
        id: 2,
        user_id: 1,
        name: null,
        public: null,
        description: "",
        created_at: "2024-08-01T10:00:00.000000Z",
        updated_at: "2024-10-01T10:00:00.000000Z",
      },
    ]);
  });

  it("形式の違う値は、値を出さずに場所だけを知らせる", () => {
    const bad = "id,name,email,created_at,updated_at\n1,user1,secret@example.com,2024-06-10 10:00,x\n";
    expect(() => parseLegacyTable("users", bad)).toThrow(/^users\.csv の 1 件目: created_at: 日時の形式が違う、updated_at: 日時の形式が違う$/);
  });
});

describe("buildDataset（合成データ）", () => {
  it("ユーザーに Google アカウントの ID を付ける", () => {
    expect(dataset.users.map((u) => [u.id, u.googleSub])).toEqual([
      [1, "123456789012345678901"],
      [2, "109876543210987654321"], // 2つ目（1098765）は使わない
      [3, null], // パスワードだけ
      [4, null], // 認証なし
      [5, "abc-not-numeric"],
    ]);
    expect(report.dropped["authentications: ユーザーが存在しない"]).toBe(1);
    expect(report.dropped["authentications: 1人に2つ目以降の Google アカウント"]).toBe(1);
  });

  it("タグは名前の前後の空白を除き、旧番号の順に表示順を付ける", () => {
    expect(dataset.tags.map((t) => [t.id, t.name, t.sortOrder])).toEqual([
      [1, "安い", 0],
      [2, "朝から", 1],
      [3, "安い", 2],
    ]);
    expect(report.warnings).toContain("タグ 3: タグ 1 と同じ名前（前後の空白を除くと）");
  });

  it("店名の前後の空白を除き、空の紹介文を null にし、URL から CID を取り出す", () => {
    expect(dataset.izakayas.map((z) => [z.id, z.name, z.description, z.cid])).toEqual([
      [1, "大衆酒場 A", "紹介文", null], // 短縮 URL
      [2, "立ち飲み B", "紹介文", String(0x1234abcd)],
      [3, "大衆酒場 a", null, null], // 紹介文が空文字、URL が NULL
      [4, "Bar C", null, "1234567890"],
    ]);
    expect(report.adjusted["izakayas: 店名の前後の空白を除いた"]).toBe(2);
    expect(report.adjusted["izakayas: 空の紹介文を NULL にした"]).toBe(1);
  });

  it("店とタグの組の重複を除く", () => {
    expect(dataset.izakayaTags).toEqual([
      { izakayaId: 1, tagId: 1 },
      { izakayaId: 1, tagId: 2 },
      { izakayaId: 2, tagId: 3 },
      { izakayaId: 4, tagId: 1 },
    ]);
    expect(report.dropped["izakaya_tags: 同じ店とタグの組の重複"]).toBe(1);
  });

  it("公開設定の NULL を非公開にし、名前は変えない", () => {
    expect(dataset.plans.map((p) => [p.id, p.name, p.isPublic])).toEqual([
      [1, "旅程A", true],
      [2, null, false],
      [3, "", false],
    ]);
    expect(report.warnings).toEqual(expect.arrayContaining(["旅程表 2: 名前が空（D-015）", "旅程表 3: 名前が空（D-015）"]));
  });

  it("並び順を row_order の順に振り直す（NULL は最後、同じ値と NULL どうしは id 順）", () => {
    const order = (planId: number) =>
      dataset.planItems.filter((i) => i.planId === planId).map((i) => [i.id, i.position]);
    expect(order(1)).toEqual([
      [1, 0],
      [2, 1],
      [3, 2],
    ]);
    expect(order(2)).toEqual([
      [6, 0],
      [4, 1],
      [5, 2],
    ]);
    expect(report.adjusted["izakaya_plans: row_order が NULL（最後に id 順で並べた）"]).toBe(2);
    expect(report.adjusted["izakaya_plans: row_order が同じ値（id 順で並べた）"]).toBe(2);
    expect(report.warnings).toContain("旅程表 2: 店 1 が 2 回入っている（D-014。そのまま移す）");
  });

  it("お気に入りの重複を1件にまとめる（最初の1件を残す）", () => {
    expect(dataset.favorites.map((f) => f.id)).toEqual([1, 3, 4]);
  });

  it("新しい番号は、旧番号の最大値とシーケンスの値の大きい方の続きから振る", () => {
    expect(report.nextIds).toEqual({ users: 6, izakayas: 13, tags: 4, plans: 4, planItems: 7, favorites: 5 });
  });

  it("レポートには名前もメールアドレスも入らない", () => {
    const text = formatReport(report) + JSON.stringify(report);
    for (const secret of ["example.com", "user1", "大衆酒場", "旅程A", "123456789012345678901"]) {
      expect(text).not.toContain(secret);
    }
    expect(formatReport(report)).toContain("izakayas             4 → 4");
  });
});

// レポートを .migration/dataset-report.json にも書き出す（specs/002-data-migration の research.md S-04、T027・T034）。
// 取り込み（pnpm migrate:import）が、番号の記録を上げる値と、突き合わせの「旧 DB の件数」「移さなかった行」に使う。
describe("build-dataset.ts がレポートを書き出す", () => {
  it("移行データの隣に dataset-report.json を書き、中身は件数と番号だけ", () => {
    const dir = mkdtempSync(join(tmpdir(), "build-dataset-test-"));
    try {
      const out = join(dir, "dataset.json");
      const r = spawnSync(
        process.execPath,
        [fileURLToPath(new URL("../build-dataset.ts", import.meta.url)), "--legacy", FIXTURE, "--out", out],
        { encoding: "utf8" },
      );
      expect(r.status).toBe(0);
      const written = JSON.parse(readFileSync(join(dir, "dataset-report.json"), "utf8")) as DatasetReport;
      expect(written).toEqual(report);
      // 旧 DB の件数・移さなかった行（理由ごと）・新しい番号の振り始め
      expect(written.source.izakayas).toBe(4);
      expect(written.dropped["favorites: 同じユーザーと店の組の重複（最初の1件を残した）"]).toBe(1);
      expect(written.nextIds.izakayas).toBe(13);
      const text = readFileSync(join(dir, "dataset-report.json"), "utf8");
      for (const secret of ["example.com", "user1", "大衆酒場", "旅程A", "123456789012345678901"]) {
        expect(text).not.toContain(secret);
      }
      expect(r.stdout).toContain("dataset-report.json");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
