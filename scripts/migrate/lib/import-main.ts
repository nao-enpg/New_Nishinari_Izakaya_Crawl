// 取り込みの道具の中身（specs/002-data-migration の contracts/migrate-import.md、research.md R-05〜R-07）。
// CLI（scripts/migrate/import.ts）は、ここに画面・問い・秘密の入力・wrangler を渡すだけ。テストはそれらを差し替える。
//
//   pnpm migrate:import <local|staging|production> [--data] [--places] [--check | --rehearse-failure]
//
// 画面に出すのは、件数・番号・合否・理由だけ。名前・紹介文・メールアドレス・Google アカウントの ID・place_id の値・
// トークンは出さない（FR-022・FR-048）。wrangler の出力そのものは .migration/logs/ に残す（R-07）。

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import type { Dataset, DatasetReport } from "./dataset-types.ts";
import { ImportSqlError, buildImportStatements, toSqlFile } from "./import-sql.ts";
import { formatProblems, validateDataInput } from "./import-validate.ts";
import {
  CHECK_QUERIES,
  COUNT_QUERIES,
  DIAGNOSE_QUERIES,
  VERIFY_QUERIES,
  formatVerify,
  guardHits,
  parseCheck,
  parseCounts,
  parseVerifyRows,
  verifyImport,
} from "./import-verify.ts";
import {
  IMPORT_TARGETS,
  WRANGLER_LOG_DIR,
  childEnv,
  d1ExecuteArgs,
  d1MigrationsApplyArgs,
  failureReason,
  parseJsonResults,
  type Credentials,
  type FailureReason,
  type ImportTarget,
  type WranglerResult,
} from "./wrangler.ts";

export type { WranglerResult } from "./wrangler.ts";

export type ImportDeps = {
  /** リポジトリの根（.migration/ と wrangler.jsonc のある場所。wrangler もここで起こす） */
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** 画面に1行出す */
  print: (line: string) => void;
  /** 問いを出して1行を読む */
  ask: (question: string) => Promise<string>;
  /** 問いを出して、表示せずに1行を読む */
  askSecret: (question: string) => Promise<string>;
  /** wrangler を起こす（出力はログに残し、画面に出さない） */
  runWrangler: (args: string[], options: { env: NodeJS.ProcessEnv; logName: string }) => Promise<WranglerResult>;
};

export const IMPORT_USAGE =
  "使い方: pnpm migrate:import <local|staging|production> [--data] [--places] [--check | --rehearse-failure]";

const DATASET_PATH = ".migration/dataset.json";
const REPORT_PATH = ".migration/dataset-report.json";

/** 検査の名前と、画面に出す理由 */
const GUARD_TEXT: Record<string, string> = {
  ids_collide_with_new_rows: "新しいサイトの行と番号がぶつかる",
  deleted_rows_would_revive: "消した行を生き返らせる",
  db_has_rows_without_marker: "印の無い DB に行がある",
  db_is_synthetic: "合成データの DB",
  rehearse_failure: "わざと入れた検査",
};

/** 検査ごとの、次にすること */
const GUARD_HINT: Record<string, string> = {
  ids_collide_with_new_rows: "Claude に相談する（この画面のテーブルの名前と番号だけを貼る）",
  deleted_rows_would_revive: "Claude に相談する（この画面のテーブルの名前と番号だけを貼る）",
  db_has_rows_without_marker: "Claude に相談する（その行の扱いを決めてから流し直す）",
  db_is_synthetic: "local なら .migration/local-d1 を消して流し直す",
};

export async function runImport(argv: readonly string[], deps: ImportDeps): Promise<number> {
  const { print } = deps;

  // ---- 引数 ----
  let values: { data?: boolean; places?: boolean; check?: boolean; "rehearse-failure"?: boolean };
  let positionals: string[];
  try {
    ({ values, positionals } = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        data: { type: "boolean" },
        places: { type: "boolean" },
        check: { type: "boolean" },
        "rehearse-failure": { type: "boolean" },
      },
    }));
  } catch {
    return usage(print);
  }
  const [targetArg, ...rest] = positionals;
  if (!targetArg || rest.length > 0 || !(IMPORT_TARGETS as readonly string[]).includes(targetArg)) return usage(print);
  const target = targetArg as ImportTarget;
  const rehearse = values["rehearse-failure"] === true;
  if (values.check && (values.data || values.places || rehearse)) return usage(print);
  if (!values.check && !values.data && !values.places) return usage(print);
  if (values.places) {
    print("--places はまだ使えない（店の確認のテーブルの取り込みは、これから作る。specs/002-data-migration の US2）");
    return 2;
  }

  try {
    return values.check ? await runCheck(target, deps) : await runData(target, rehearse, deps);
  } catch {
    // ここまで来るのは予期しないエラーだけ。メッセージに値が入りうるので出さない
    print("予期しないエラーで止まりました（値を出さないため、詳しい内容は出していません。Claude に相談してください）");
    return 1;
  }
}

function usage(print: (line: string) => void): number {
  print(IMPORT_USAGE);
  return 2;
}

// ---- --data ----

async function runData(target: ImportTarget, rehearse: boolean, deps: ImportDeps): Promise<number> {
  const { print, cwd } = deps;

  // 1. 使うファイルと、書く前の確かめ（DB に触らない）
  const datasetJson = readJson(join(cwd, DATASET_PATH), `移行データ（${DATASET_PATH}）`, print);
  if (datasetJson === undefined) return 1;
  const reportJson = readJson(join(cwd, REPORT_PATH), `移行データのレポート（${REPORT_PATH}）`, print);
  if (reportJson === undefined) return 1;
  print(`== 入力: --data  ${DATASET_PATH}（${datasetCounts(datasetJson)}）`);
  const validated = validateDataInput(datasetJson, reportJson);
  if (!validated.ok) {
    print("== 書く前の確かめ: 問題あり（何も書いていない）");
    for (const line of formatProblems(validated.problems)) print(`   ${line}`);
    return 1;
  }
  print("== 書く前の確かめ: 問題なし");
  const { dataset, report } = validated;

  // 2. 取り込みの SQL を作る
  let statements: string[];
  try {
    statements = buildImportStatements({ marker: "migration", data: { dataset, report }, rehearseFailure: rehearse });
  } catch (error) {
    print(`== 取り込みの SQL を作れない: ${error instanceof ImportSqlError ? error.message : "不明な理由"}`);
    return 1;
  }

  // 3. 書く先の確かめと、トークン
  const env = await prepareTarget(target, "write", deps);
  if (env === undefined) return 1;

  if (target === "local") {
    const migrated = await deps.runWrangler(d1MigrationsApplyArgs(target), { env, logName: "migrations-apply" });
    if (migrated.code !== 0) {
      print(`== local の D1（.migration/local-d1）にマイグレーションを当てられない`);
      print(`   理由: ${reasonText(failureReason(`${migrated.stdout}\n${migrated.stderr}`))}`);
      return 1;
    }
  }

  const sqlPath = `.migration/import-${target}.sql`;
  mkdirSync(join(cwd, ".migration"), { recursive: true, mode: 0o700 });
  writeFileSync(join(cwd, sqlPath), toSqlFile(statements), { mode: 0o600 });

  const query = queryRunner(target, env, deps);

  if (rehearse) return rehearseFailure(target, sqlPath, env, query, deps);

  // 4. 当てる（ファイル全体が1つのまとまり）
  const applied = await deps.runWrangler(d1ExecuteArgs(target, ["--file", sqlPath]), { env, logName: "import" });
  if (applied.code !== 0) {
    const reason = failureReason(`${applied.stdout}\n${applied.stderr}`);
    print(`== ${target} に取り込む: 失敗（何も書かれていない）`);
    print(`   理由: ${reasonText(reason)}`);
    if (reason.kind === "guard") {
      const diagnosed = await query(DIAGNOSE_QUERIES.map((q) => q.sql), "diagnose");
      if ("results" in diagnosed) {
        const hits = guardHits(reason.name, diagnosed.results, dataset);
        if (hits.length > 0) print(`   当たった行: ${hits.join("、")}`);
      } else {
        print("   当たった行: 読めなかった");
      }
      const hint = GUARD_HINT[reason.name];
      if (hint) print(`   すること: ${hint}`);
    }
    print("   原因を直して、同じコマンドを流し直せばよい（失敗した取り込みは何も残していない）");
    return 1;
  }
  print(`== ${target} に取り込む: 成功（1 つのまとまり）`);

  // 5. 突き合わせ
  const verified = await verify(dataset, report, query, print);
  if (!verified) return 1;

  // 6. 片付け
  await offerCleanup(target, deps);
  return 0;
}

async function verify(
  dataset: Dataset,
  report: DatasetReport,
  query: ReturnType<typeof queryRunner>,
  print: (line: string) => void,
): Promise<boolean> {
  const answer = await query(VERIFY_QUERIES.map((q) => q.sql), "verify");
  if (!("results" in answer)) {
    print(`== 突き合わせ: 読めなかった（理由: ${reasonText(answer.failed)}）`);
    return false;
  }
  let snapshot;
  try {
    snapshot = parseVerifyRows(answer.results);
  } catch {
    print("== 突き合わせ: 結果の形が違う（Claude に相談する）");
    return false;
  }
  const result = verifyImport({ data: { dataset, report }, snapshot });
  for (const line of formatVerify(result)) print(line);
  return result.ok;
}

// ---- --rehearse-failure ----

async function rehearseFailure(
  target: ImportTarget,
  sqlPath: string,
  env: NodeJS.ProcessEnv,
  query: ReturnType<typeof queryRunner>,
  deps: ImportDeps,
): Promise<number> {
  const { print } = deps;
  const countsNow = async (logName: string) => {
    const answer = await query(COUNT_QUERIES.map((q) => q.sql), logName);
    if (!("results" in answer)) {
      print(`   件数を読めなかった（理由: ${reasonText(answer.failed)}）`);
      return undefined;
    }
    try {
      return parseCounts(answer.results);
    } catch {
      print("   件数の結果の形が違う");
      return undefined;
    }
  };

  const before = await countsNow("rehearse-before");
  if (before === undefined) return 1;
  const applied = await deps.runWrangler(d1ExecuteArgs(target, ["--file", sqlPath]), { env, logName: "rehearse" });
  if (applied.code === 0) {
    print(`== ${target} で失敗の練習: わざと失敗する文で止まらなかった（取り込みが書かれた。Claude に相談する）`);
    return 1;
  }
  const reason = failureReason(`${applied.stdout}\n${applied.stderr}`);
  const expected = reason.kind === "guard" && reason.name === "rehearse_failure";
  if (expected) {
    print(`== ${target} で失敗の練習: わざと入れた検査で止まった（rehearse_failure）`);
  } else {
    print(`== ${target} で失敗の練習: わざと入れた検査より前に止まった`);
    print(`   理由: ${reasonText(reason)}`);
    if (reason.kind === "not_authorized") {
      print("   番号の記録（sqlite_sequence）を書けない（権限が無い）かもしれない。Claude に相談する（research.md の Open Questions）");
    }
  }

  const after = await countsNow("rehearse-after");
  if (after === undefined) return 1;
  const changed = COUNT_QUERIES.filter((q) => before[q.key] !== after[q.key]).map((q) => `${q.key} ${before[q.key]} → ${after[q.key]}`);
  print(`   件数は当てる前と同じ: ${changed.length === 0 ? "一致" : `不一致（${changed.join("、")}）`}`);
  if (!expected || changed.length > 0) return 1;
  await offerCleanup(target, deps);
  return 0;
}

// ---- --check ----

async function runCheck(target: ImportTarget, deps: ImportDeps): Promise<number> {
  const { print } = deps;
  const env = await prepareTarget(target, "read", deps);
  if (env === undefined) return 1;
  print(`== ${target} を確かめる（何も書かない）`);
  const answer = await queryRunner(target, env, deps)(CHECK_QUERIES.map((q) => q.sql), "check");
  if (!("results" in answer)) {
    print(`   接続: できない（理由: ${reasonText(answer.failed)}）`);
    return 1;
  }
  let check;
  try {
    check = parseCheck(answer.results);
  } catch {
    print("   結果の形が違う（Claude に相談する）");
    return 1;
  }
  const counts = Object.entries(check.counts).map(([t, n]) => `${t} ${n}`);
  print("   接続: できた");
  print(`   テーブルを読める: ${counts.length} テーブル（${counts.join("・")}）`);
  print(`   参照の検査（pragma_foreign_key_check）: 違反 ${check.foreignKeyViolations}`);
  print(`   番号の記録（sqlite_sequence）: 読める（${check.sequenceRows} 行）`);
  print(`   DB の印: ${check.marker ?? "なし"}`);
  print(`   place_id があって座標の無い店: ${check.locatedMissing}`);
  const problems = check.placeIdProblems;
  print(`   place_id の確認で問題のある店: ${problems.length}${problems.length > 0 ? `（番号: ${problems.join(", ")}）` : ""}`);
  return check.foreignKeyViolations === 0 ? 0 : 1;
}

// ---- 共通 ----

/** staging・production では対象の名前を打ち直させ、トークンとアカウント ID を用意する。子のプロセスの環境変数を返す */
async function prepareTarget(
  target: ImportTarget,
  mode: "write" | "read",
  deps: ImportDeps,
): Promise<NodeJS.ProcessEnv | undefined> {
  if (target === "local") return childEnv(deps.env);
  const action = mode === "write" ? `${target} に書きます。` : `${target} を読みます（何も書かない）。`;
  const typed = (await deps.ask(`${action}確かめのため、対象の名前（${target}）を打ってください: `)).trim();
  if (typed !== target) {
    deps.print("対象の名前が違うので、何もしないで止めました");
    return undefined;
  }
  let credentials: Credentials;
  try {
    credentials = {
      apiToken:
        deps.env.CLOUDFLARE_API_TOKEN ||
        (await deps.askSecret("Cloudflare の API トークン（D1 の編集だけ）を貼り付けて Enter（表示されません）: ")).trim(),
      accountId:
        deps.env.CLOUDFLARE_ACCOUNT_ID || (await deps.askSecret("Cloudflare のアカウント ID を貼り付けて Enter（表示されません）: ")).trim(),
    };
  } catch {
    deps.print("トークンを読めなかった。PowerShell などの端末から流すか、環境変数 CLOUDFLARE_API_TOKEN・CLOUDFLARE_ACCOUNT_ID で渡す");
    return undefined;
  }
  if (credentials.apiToken === "" || credentials.accountId === "") {
    deps.print("トークンかアカウント ID が空なので止めました");
    return undefined;
  }
  return childEnv(deps.env, credentials);
}

type QueryAnswer = { results: unknown[][] } | { failed: FailureReason };

/** 読むだけの問い合わせを1回の wrangler で流し、文ごとの結果の行を返す */
function queryRunner(target: ImportTarget, env: NodeJS.ProcessEnv, deps: ImportDeps) {
  return async (sqls: readonly string[], logName: string): Promise<QueryAnswer> => {
    const r = await deps.runWrangler(d1ExecuteArgs(target, ["--json", "--command", sqls.join("; ")]), { env, logName });
    if (r.code !== 0) return { failed: failureReason(`${r.stdout}\n${r.stderr}`) };
    try {
      const results = parseJsonResults(r.stdout);
      if (results.length !== sqls.length) return { failed: { kind: "unknown" } };
      return { results };
    } catch {
      return { failed: { kind: "unknown" } };
    }
  };
}

async function offerCleanup(target: ImportTarget, deps: ImportDeps): Promise<void> {
  const sqlPath = `.migration/import-${target}.sql`;
  const answer = (await deps.ask(`${sqlPath} と ${WRANGLER_LOG_DIR}/ を消しますか？ [Y/n] `)).trim().toLowerCase();
  if (answer === "" || answer === "y" || answer === "yes") {
    rmSync(join(deps.cwd, sqlPath), { force: true });
    rmSync(join(deps.cwd, WRANGLER_LOG_DIR), { recursive: true, force: true });
    deps.print("消しました");
  } else {
    deps.print(`残しました（使い終わったら消す。${sqlPath} には名前などの値が入っている）`);
  }
}

function reasonText(reason: FailureReason): string {
  switch (reason.kind) {
    case "guard":
      return `${GUARD_TEXT[reason.name] ?? "検査に当たった"}（${reason.name}）`;
    case "unique":
      return `一意の索引に当たった（${reason.target}）`;
    case "not_null":
      return `必須の値が無い（${reason.target}）`;
    case "foreign_key":
      return "参照の検査に当たった";
    case "not_authorized":
      return "権限が無い（トークン・アカウント ID を確かめる。quickstart.md の 6）";
    case "network":
      return "届かない（ネットワークを確かめる）";
    case "unknown":
      return `分からない（${WRANGLER_LOG_DIR}/ のログを見る。人に渡すときは画面の内容だけにする）`;
  }
}

/** JSON のファイルを読む。無い・読めないときは、理由だけを出して undefined（JSON の誤りの文には値が入るので出さない） */
function readJson(path: string, label: string, print: (line: string) => void): unknown {
  if (!existsSync(path)) {
    print(`${label}が無い（先に pnpm migrate:local を流す。scripts/migrate/README.md）`);
    return undefined;
  }
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    print(`${label}を JSON として読めない`);
    return undefined;
  }
}

/** 画面に出す件数（形が違っても止まらずに数える） */
function datasetCounts(value: unknown): string {
  const d = (value ?? {}) as Record<string, unknown>;
  const n = (key: keyof Dataset) => (Array.isArray(d[key]) ? String((d[key] as unknown[]).length) : "?");
  return `店 ${n("izakayas")}・タグ ${n("tags")}・ユーザー ${n("users")}・旅程表 ${n("plans")}・旅程表の店 ${n("planItems")}・お気に入り ${n("favorites")}`;
}
