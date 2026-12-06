// 取り込みの道具の入口（scripts/migrate/lib/import-main.ts。CLI は scripts/migrate/import.ts）のテスト
// （specs/002-data-migration の contracts/migrate-import.md、research.md R-05〜R-07）。
// wrangler・画面の出力・問い・秘密の入力を差し替える。D1 に当てた結果は test/db/import.test.ts で確かめる。

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SYNTHETIC_DATASET } from "../../seed/synthetic.ts";
import type { Dataset, DatasetReport } from "../lib/dataset.ts";
import { runImport, type ImportDeps, type WranglerResult } from "../lib/import-main.ts";
import { CHECK_QUERIES, COUNT_QUERIES, DIAGNOSE_QUERIES, VERIFY_QUERIES } from "../lib/import-verify.ts";

// ---- 合成の移行データとレポート ----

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
      authentications: d.users.filter((u) => u.googleSub !== null).length,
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

/** 移行データのとおりに取り込まれた DB が返す行（VERIFY_QUERIES の順） */
function verifyRows(d: Dataset): Map<string, unknown[]> {
  const byKey: Record<string, unknown[]> = {
    tags: d.tags.map((t) => ({ id: t.id })),
    izakayas: d.izakayas.map((s) => ({ id: s.id })),
    users: d.users.map((u) => ({ id: u.id })),
    plans: d.plans.map((p) => ({ id: p.id, user_id: p.userId, is_public: p.isPublic ? 1 : 0 })),
    izakaya_tags: d.izakayaTags.map((t) => ({ izakaya_id: t.izakayaId, tag_id: t.tagId })),
    plan_items: d.planItems.map((i) => ({ id: i.id, plan_id: i.planId, izakaya_id: i.izakayaId, position: i.position })),
    favorites: d.favorites.map((f) => ({ id: f.id, user_id: f.userId, izakaya_id: f.izakayaId })),
    db_meta: [{ value: "migration" }],
  };
  return new Map(VERIFY_QUERIES.map((q) => [q.sql, byKey[q.key]!]));
}

const SECRETS = ["架空酒場", "合成ユーザー", "合成の紹介文", "example.invalid", "synthetic-user-", "synthetic-place-", "TOKEN-VALUE", "ACCOUNT-VALUE"];

// ---- 差し替え ----

type Call = { args: string[]; env: NodeJS.ProcessEnv; logName: string; sqlFile?: string };

type Fake = {
  deps: ImportDeps;
  calls: Call[];
  out: string[];
  questions: string[];
  secretQuestions: string[];
  /** 画面に出たものすべて */
  text: () => string;
};

type FakeOptions = {
  answers?: string[];
  secrets?: string[];
  env?: NodeJS.ProcessEnv;
  /** --file で当てたときの結果 */
  onFile?: (sql: string, call: Call) => WranglerResult;
  /** --command の1文ごとの結果（ここに無い文は既定の答え） */
  rows?: Map<string, unknown[]>;
  /** COUNT_QUERIES の答え（何回目の問い合わせかで変えられる） */
  counts?: (round: number) => Record<string, number>;
};

let cwd: string;

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "import-test-"));
  mkdirSync(join(cwd, ".migration"));
  writeData(dataset());
});

afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
});

function writeData(d: Dataset, report: unknown = reportFor(d)): void {
  writeFileSync(join(cwd, ".migration", "dataset.json"), JSON.stringify(d));
  writeFileSync(join(cwd, ".migration", "dataset-report.json"), JSON.stringify(report));
}

function fake(options: FakeOptions = {}): Fake {
  const calls: Call[] = [];
  const out: string[] = [];
  const questions: string[] = [];
  const secretQuestions: string[] = [];
  const answers = [...(options.answers ?? [])];
  const secrets = [...(options.secrets ?? [])];
  const rows = options.rows ?? verifyRows(dataset());
  let countRound = 0;

  const answerQuery = (sql: string): unknown[] => {
    if (rows.has(sql)) return rows.get(sql)!;
    const count = COUNT_QUERIES.find((q) => q.sql === sql);
    if (count) return [{ n: (options.counts?.(countRound) ?? {})[count.key] ?? 0 }];
    const check = CHECK_QUERIES.find((q) => q.sql === sql);
    if (check) return check.key === "marker" ? [{ value: "migration" }] : check.key === "place_id_problems" ? [] : [{ n: 0 }];
    if (DIAGNOSE_QUERIES.some((q) => q.sql === sql)) return [];
    throw new Error(`知らない問い合わせ: ${sql}`);
  };

  const deps: ImportDeps = {
    cwd,
    env: options.env ?? { PATH: "/bin" },
    print: (line) => out.push(line),
    ask: async (question) => {
      questions.push(question);
      return answers.shift() ?? "";
    },
    askSecret: async (question) => {
      secretQuestions.push(question);
      return secrets.shift() ?? "";
    },
    runWrangler: async (args, { env, logName }) => {
      const call: Call = { args, env, logName };
      calls.push(call);
      if (args[1] === "migrations") return { code: 0, stdout: "", stderr: "" };
      const fileAt = args.indexOf("--file");
      if (fileAt >= 0) {
        const path = join(cwd, args[fileAt + 1]!);
        call.sqlFile = readFileSync(path, "utf8");
        return options.onFile?.(call.sqlFile, call) ?? { code: 0, stdout: "", stderr: "" };
      }
      const commandAt = args.indexOf("--command");
      if (commandAt >= 0) {
        const statements = args[commandAt + 1]!.split("; ");
        if (statements.every((s) => COUNT_QUERIES.some((q) => q.sql === s))) countRound++;
        const results = statements.map((sql) => ({ results: answerQuery(sql), success: true, meta: {} }));
        return { code: 0, stdout: JSON.stringify(results), stderr: "" };
      }
      throw new Error(`知らない呼び方: ${args.join(" ")}`);
    },
  };
  return { deps, calls, out, questions, secretQuestions, text: () => [...out, ...questions, ...secretQuestions].join("\n") };
}

function expectNoSecrets(text: string): void {
  for (const secret of SECRETS) expect(text).not.toContain(secret);
}

const fileCalls = (f: Fake) => f.calls.filter((c) => c.args.includes("--file"));

// ---- テスト ----

describe("使い方の誤り（終了コード 2）", () => {
  it.each([
    [[]],
    [["dev", "--data"]],
    [["local"]],
    [["local", "--data", "--unknown"]],
    [["local", "--data", "extra"]],
    [["staging", "--check", "--data"]],
    [["staging", "--check", "--rehearse-failure"]],
    [["staging", "--rehearse-failure"]],
  ])("%j", async (argv) => {
    const f = fake();
    expect(await runImport(argv, f.deps)).toBe(2);
    expect(f.text()).toContain("使い方: pnpm migrate:import <local|staging|production> [--data] [--places] [--check | --rehearse-failure]");
    expect(f.calls).toEqual([]);
  });

  it("--places は、店の確認のテーブルの取り込み（US2）を作るまで使えない", async () => {
    for (const argv of [["local", "--places"], ["local", "--data", "--places"]]) {
      const f = fake();
      expect(await runImport(argv, f.deps)).toBe(2);
      expect(f.text()).toContain("--places はまだ使えない");
      expect(f.calls).toEqual([]);
    }
  });
});

describe("local に --data で取り込む", () => {
  it("使うファイル → 書く前の確かめ → マイグレーション → 取り込み → 突き合わせ の順で、すべて一致なら 0", async () => {
    const f = fake();
    expect(await runImport(["local", "--data"], f.deps)).toBe(0);
    const text = f.text();
    expect(text).toContain("== 入力: --data  .migration/dataset.json（店 7・タグ 5・ユーザー 3・旅程表 3・旅程表の店 5・お気に入り 2）");
    expect(text).toContain("== 書く前の確かめ: 問題なし");
    expect(text).toContain("== local に取り込む: 成功（1 つのまとまり）");
    expect(text).toContain("== 突き合わせ");
    expect(text).not.toContain("不一致");
    expectNoSecrets(text);

    const [migrate, apply, verify] = f.calls;
    expect(migrate!.args).toEqual([
      "d1",
      "migrations",
      "apply",
      "DB",
      "--config",
      "wrangler.jsonc",
      "--local",
      "--persist-to",
      ".migration/local-d1",
      "-y",
    ]);
    expect(apply!.args).toEqual([
      "d1",
      "execute",
      "DB",
      "--config",
      "wrangler.jsonc",
      "--local",
      "--persist-to",
      ".migration/local-d1",
      "--yes",
      "--file",
      ".migration/import-local.sql",
    ]);
    expect(verify!.args).toContain("--json");
    expect(verify!.args).toContain("--command");
    expect(f.calls).toHaveLength(3);
  });

  it("local ではトークンを聞かず、対象の名前も打ち直させない。子のプロセスにはログの場所と使用状況の送信の停止を渡す", async () => {
    const f = fake({ env: { PATH: "/bin", LEGACY_DATABASE_URL: "postgres://x" } });
    await runImport(["local", "--data"], f.deps);
    expect(f.secretQuestions).toEqual([]);
    expect(f.questions.filter((q) => q.includes("打って"))).toEqual([]);
    for (const c of f.calls) {
      expect(c.env.WRANGLER_LOG_PATH).toBe(".migration/logs");
      expect(c.env.WRANGLER_SEND_METRICS).toBe("false");
      expect(c.env.CLOUDFLARE_API_TOKEN).toBeUndefined();
      expect(c.env.LEGACY_DATABASE_URL).toBeUndefined();
    }
  });

  it("取り込みの SQL は .migration/import-local.sql に1行1文で書き、メールアドレスを含まない", async () => {
    const f = fake();
    await runImport(["local", "--data"], f.deps);
    const sql = fileCalls(f)[0]!.sqlFile!;
    expect(sql.endsWith(";\n")).toBe(true);
    expect(sql).not.toContain("example.invalid");
    expect(sql).toContain(`INSERT INTO "db_meta"`);
  });

  it("成功の後に、取り込みの SQL と logs/ を消すか聞く（既定は消す）", async () => {
    mkdirSync(join(cwd, ".migration", "logs"));
    const f = fake({ answers: [""] });
    expect(await runImport(["local", "--data"], f.deps)).toBe(0);
    expect(f.questions.at(-1)).toMatch(/import-local\.sql と \.migration\/logs\/ を消しますか？ \[Y\/n\]/);
    expect(existsSync(join(cwd, ".migration", "import-local.sql"))).toBe(false);
    expect(existsSync(join(cwd, ".migration", "logs"))).toBe(false);
    expect(existsSync(join(cwd, ".migration", "dataset.json"))).toBe(true);
  });

  it("n と答えれば消さない", async () => {
    const f = fake({ answers: ["n"] });
    expect(await runImport(["local", "--data"], f.deps)).toBe(0);
    expect(existsSync(join(cwd, ".migration", "import-local.sql"))).toBe(true);
  });
});

describe("staging と production", () => {
  it("対象の名前を打ち直させ、トークンとアカウント ID を表示せずに聞き、子のプロセスにだけ渡す", async () => {
    const f = fake({ answers: ["staging", ""], secrets: ["TOKEN-VALUE", "ACCOUNT-VALUE"] });
    expect(await runImport(["staging", "--data"], f.deps)).toBe(0);
    expect(f.questions[0]).toMatch(/staging に書きます。.*対象の名前（staging）を打ってください/);
    expect(f.secretQuestions).toHaveLength(2);
    expect(f.calls.some((c) => c.args.includes("migrations"))).toBe(false);
    for (const c of f.calls) {
      expect(c.env.CLOUDFLARE_API_TOKEN).toBe("TOKEN-VALUE");
      expect(c.env.CLOUDFLARE_ACCOUNT_ID).toBe("ACCOUNT-VALUE");
      expect(c.args).toEqual(expect.arrayContaining(["--env", "staging", "--remote"]));
    }
    expect(fileCalls(f)[0]!.args).toContain(".migration/import-staging.sql");
    expectNoSecrets(f.text());
  });

  it("環境変数にトークンとアカウント ID があれば聞かない", async () => {
    const f = fake({
      answers: ["production", ""],
      env: { PATH: "/bin", CLOUDFLARE_API_TOKEN: "TOKEN-VALUE", CLOUDFLARE_ACCOUNT_ID: "ACCOUNT-VALUE" },
    });
    expect(await runImport(["production", "--data"], f.deps)).toBe(0);
    expect(f.secretQuestions).toEqual([]);
    expect(f.calls[0]!.env.CLOUDFLARE_API_TOKEN).toBe("TOKEN-VALUE");
    expect(f.calls[0]!.args).toEqual(expect.arrayContaining(["--env", "production", "--remote"]));
  });

  it("打ち直した名前が違えば、何もしないで止まる（終了コード 1）", async () => {
    const f = fake({ answers: ["stagin"] });
    expect(await runImport(["staging", "--data"], f.deps)).toBe(1);
    expect(f.text()).toContain("対象の名前が違うので、何もしないで止めました");
    expect(f.calls).toEqual([]);
    expect(f.secretQuestions).toEqual([]);
  });
});

describe("書く前の確かめで止まる（終了コード 1。DB に触らない）", () => {
  it("移行データの問題を、テーブルの名前・番号・理由だけで出す", async () => {
    const d = dataset();
    d.users[2]!.googleSub = null;
    writeData(d);
    const f = fake();
    expect(await runImport(["local", "--data"], f.deps)).toBe(1);
    expect(f.text()).toContain("== 書く前の確かめ: 問題あり");
    expect(f.text()).toContain("users の 3: Google アカウントの ID が無い");
    expect(f.calls).toEqual([]);
    expectNoSecrets(f.text());
  });

  it("移行データかレポートが無い・読めない", async () => {
    rmSync(join(cwd, ".migration", "dataset-report.json"));
    let f = fake();
    expect(await runImport(["local", "--data"], f.deps)).toBe(1);
    expect(f.text()).toContain("移行データのレポート（.migration/dataset-report.json）が無い");

    writeFileSync(join(cwd, ".migration", "dataset-report.json"), "{");
    writeFileSync(join(cwd, ".migration", "dataset.json"), "{");
    f = fake();
    expect(await runImport(["local", "--data"], f.deps)).toBe(1);
    expect(f.text()).toContain("移行データ（.migration/dataset.json）を JSON として読めない");
    expect(f.calls).toEqual([]);
  });
});

describe("取り込みで止まる（終了コード 1）", () => {
  it("理由と当たった番号を出す。wrangler の出力そのものは画面に出さない", async () => {
    const d = dataset();
    const tagsQuery = DIAGNOSE_QUERIES.find((q) => q.key === "tags")!;
    const rows = verifyRows(d);
    // DB のタグ 2 は、移行データと作成日時が違う（新しいサイトで作った行）
    rows.set(
      tagsQuery.sql,
      d.tags.map((t) => ({ id: t.id, created_at: t.id === 2 ? "2026-12-01T00:00:00.000+00:00" : `${t.createdAt.slice(0, 23)}+00:00` })),
    );
    const f = fake({
      rows,
      onFile: () => ({
        code: 1,
        stdout: "",
        stderr: "✘ [ERROR] CHECK constraint failed: ids_collide_with_new_rows: SQLITE_CONSTRAINT 架空酒場",
      }),
    });
    expect(await runImport(["local", "--data"], f.deps)).toBe(1);
    const text = f.text();
    expect(text).toContain("== local に取り込む: 失敗（何も書かれていない）");
    expect(text).toContain("理由: 新しいサイトの行と番号がぶつかる（ids_collide_with_new_rows）");
    expect(text).toContain("当たった行: tags の 2");
    expect(text).not.toContain("突き合わせ");
    expect(f.questions.some((q) => q.includes("消しますか"))).toBe(false);
    expectNoSecrets(text);
  });

  it.each([
    ["UNIQUE constraint failed: users.google_sub", "理由: 一意の索引に当たった（users.google_sub）"],
    ["FOREIGN KEY constraint failed", "理由: 参照の検査に当たった"],
    ["Authentication error [code: 10000]", "理由: 権限が無い（トークン・アカウント ID を確かめる。quickstart.md の 6）"],
    ["fetch failed", "理由: 届かない（ネットワークを確かめる）"],
    ["何か別のこと 架空酒場", "理由: 分からない（.migration/logs/ のログを見る。人に渡すときは画面の内容だけにする）"],
  ])("%s", async (stderr, expected) => {
    const f = fake({ onFile: () => ({ code: 1, stdout: "", stderr }) });
    expect(await runImport(["local", "--data"], f.deps)).toBe(1);
    expect(f.text()).toContain(expected);
    expectNoSecrets(f.text());
  });
});

describe("突き合わせ", () => {
  it("不一致なら終了コード 1 で、消すかは聞かない", async () => {
    const d = dataset();
    const rows = verifyRows(d);
    const shops = VERIFY_QUERIES.find((q) => q.key === "izakayas")!;
    rows.set(shops.sql, d.izakayas.filter((s) => s.id !== 4).map((s) => ({ id: s.id })));
    const f = fake({ rows });
    expect(await runImport(["local", "--data"], f.deps)).toBe(1);
    expect(f.text()).toMatch(/店 +移行データ 7 +DB 6 +不一致（番号: 4）/);
    expect(f.questions.some((q) => q.includes("消しますか"))).toBe(false);
  });
});

describe("--rehearse-failure（失敗の練習。T17 の最初に1回）", () => {
  it("最後にわざと失敗する文を足して当て、理由がその検査で、件数が当てる前と同じなら 0", async () => {
    const f = fake({
      answers: ["staging", ""],
      secrets: ["TOKEN-VALUE", "ACCOUNT-VALUE"],
      counts: () => ({ tags: 0, izakayas: 0 }),
      onFile: () => ({ code: 1, stdout: "", stderr: 'CHECK constraint failed: "rehearse_failure" = 0' }),
    });
    expect(await runImport(["staging", "--data", "--rehearse-failure"], f.deps)).toBe(0);
    const sql = fileCalls(f)[0]!.sqlFile!;
    expect(sql.trimEnd().split("\n").at(-1)).toBe(`INSERT INTO "_import_guard" ("rehearse_failure") VALUES (1);`);
    const text = f.text();
    expect(text).toContain("== staging で失敗の練習: わざと入れた検査で止まった（rehearse_failure）");
    expect(text).toMatch(/件数は当てる前と同じ: 一致/);
    expect(text).not.toContain("== 突き合わせ");
  });

  it("件数が当てる前と違えば 1（途中の失敗で行が残った）", async () => {
    const f = fake({
      answers: ["staging"],
      secrets: ["T", "A"],
      counts: (round) => ({ tags: round === 1 ? 0 : 5 }),
      onFile: () => ({ code: 1, stdout: "", stderr: "CHECK constraint failed: rehearse_failure" }),
    });
    expect(await runImport(["staging", "--data", "--rehearse-failure"], f.deps)).toBe(1);
    expect(f.text()).toMatch(/件数は当てる前と同じ: 不一致（tags 0 → 5）/);
  });

  it("権限が無いで止まったら 1。番号の記録を書けないと分かる", async () => {
    const f = fake({
      answers: ["staging"],
      secrets: ["T", "A"],
      onFile: () => ({ code: 1, stdout: "", stderr: "not authorized: SQLITE_AUTH" }),
    });
    expect(await runImport(["staging", "--data", "--rehearse-failure"], f.deps)).toBe(1);
    expect(f.text()).toContain("わざと入れた検査より前に止まった");
    expect(f.text()).toContain("番号の記録（sqlite_sequence）を書けない");
  });

  it("失敗せずに通ってしまったら 1（わざと失敗する文が働いていない）", async () => {
    const f = fake({ answers: ["staging"], secrets: ["T", "A"] });
    expect(await runImport(["staging", "--data", "--rehearse-failure"], f.deps)).toBe(1);
    expect(f.text()).toContain("わざと失敗する文で止まらなかった");
  });
});

describe("--check（何も書かずに確かめる）", () => {
  it("読むだけの問い合わせだけを流し、項目ごとの結果を出す", async () => {
    const f = fake({ answers: ["staging"], secrets: ["T", "A"] });
    expect(await runImport(["staging", "--check"], f.deps)).toBe(0);
    expect(fileCalls(f)).toEqual([]);
    expect(f.calls.some((c) => c.args.includes("migrations"))).toBe(false);
    const text = f.text();
    expect(text).toContain("== staging を確かめる（何も書かない）");
    for (const label of [
      "接続: できた",
      "テーブルを読める: 8 テーブル",
      "参照の検査（pragma_foreign_key_check）: 違反 0",
      "番号の記録（sqlite_sequence）: 読める",
      "DB の印: migration",
      "place_id があって座標の無い店: 0",
      "place_id の確認で問題のある店: 0",
    ]) {
      expect(text).toContain(label);
    }
  });

  it("local でもマイグレーションを当てない。移行データが無くてもよい", async () => {
    rmSync(join(cwd, ".migration", "dataset.json"));
    const f = fake();
    expect(await runImport(["local", "--check"], f.deps)).toBe(0);
    expect(f.calls.every((c) => !c.args.includes("migrations") && !c.args.includes("--file"))).toBe(true);
  });

  it("参照の検査に違反があれば 1", async () => {
    const rows = verifyRows(dataset());
    rows.set(CHECK_QUERIES.find((q) => q.key === "foreign_key_check")!.sql, [{ n: 2 }]);
    const f = fake({ rows });
    expect(await runImport(["local", "--check"], f.deps)).toBe(1);
    expect(f.text()).toContain("参照の検査（pragma_foreign_key_check）: 違反 2");
  });
});
