// 取り込みの道具から wrangler を起こす（specs/002-data-migration の research.md R-07、contracts/migrate-import.md）。
//
// - Windows の PowerShell・Mac・Linux で同じに動くように、shell を使わず、Node 自身（process.execPath）で
//   wrangler の JS の入口（wrangler/package.json の bin.wrangler）を起こす。spawn("wrangler") や pnpm exec は、
//   Windows では .cmd を通すため shell が要り、引数の扱いも変わる。
// - wrangler の出力は .migration/logs/ のファイルに残し、画面には出さない（エラーの文に SQL の一部が入ることがあり、
//   店名やユーザーの名前を含みうるため）。画面に出すのは、出力から取り出した理由（制約の名前など）だけ。
// - 子のプロセスにだけ、wrangler 自身のログの場所（.migration/ の外に書かせない）、使用状況の送信の停止、
//   トークンとアカウント ID を渡す。旧 DB の接続文字列は渡さない。

import { spawn, type SpawnOptions } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

export type ImportTarget = "local" | "staging" | "production";

export const IMPORT_TARGETS: readonly ImportTarget[] = ["local", "staging", "production"];

/** local の D1 の置き場所（pnpm dev の D1〈.wrangler/state〉とは別。Nao の PC の実データを .migration/ の外に残さない） */
export const LOCAL_PERSIST_DIR = ".migration/local-d1";

/** wrangler の出力と、wrangler 自身のデバッグのログの置き場所 */
export const WRANGLER_LOG_DIR = ".migration/logs";

export type Credentials = { apiToken: string; accountId: string };

export type WranglerResult = { code: number; stdout: string; stderr: string };

/** wrangler の JS の入口（4.171 では node_modules/wrangler/bin/wrangler.js） */
export function wranglerEntry(): string {
  const require = createRequire(import.meta.url);
  const pkgPath = require.resolve("wrangler/package.json");
  const pkg = require(pkgPath) as { bin?: string | Record<string, string> };
  const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.wrangler;
  if (!bin) throw new Error("wrangler の入口が見つからない（pnpm install を流し直す）");
  return join(dirname(pkgPath), bin);
}

/** 起こすコマンド（Node 自身・wrangler の入口・引数。shell は使わない） */
export function wranglerCommand(
  args: readonly string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): { command: string; args: string[]; options: SpawnOptions & { shell: false } } {
  return {
    command: process.execPath,
    args: [wranglerEntry(), ...args],
    options: { cwd: options.cwd, env: options.env, shell: false, stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  };
}

/** 書く先を決める引数 */
export function targetArgs(target: ImportTarget): string[] {
  return target === "local" ? ["--local", "--persist-to", LOCAL_PERSIST_DIR] : ["--env", target, "--remote"];
}

const CONFIG_ARGS = ["--config", "wrangler.jsonc"];

/** wrangler d1 execute の引数（設定のファイルと DB のバインディングを決め、問いに yes で答える） */
export function d1ExecuteArgs(target: ImportTarget, extra: readonly string[]): string[] {
  return ["d1", "execute", "DB", ...CONFIG_ARGS, ...targetArgs(target), "--yes", ...extra];
}

/** wrangler d1 migrations apply の引数（local の D1 に当てるときに使う） */
export function d1MigrationsApplyArgs(target: ImportTarget): string[] {
  return ["d1", "migrations", "apply", "DB", ...CONFIG_ARGS, ...targetArgs(target), "-y"];
}

/** 子のプロセスの環境変数（元の環境変数は変えない） */
export function childEnv(base: NodeJS.ProcessEnv, credentials?: Credentials): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  delete env.LEGACY_DATABASE_URL;
  delete env.CLOUDFLARE_API_TOKEN;
  delete env.CLOUDFLARE_ACCOUNT_ID;
  env.WRANGLER_LOG_PATH = WRANGLER_LOG_DIR;
  env.WRANGLER_SEND_METRICS = "false";
  if (credentials) {
    env.CLOUDFLARE_API_TOKEN = credentials.apiToken;
    env.CLOUDFLARE_ACCOUNT_ID = credentials.accountId;
  }
  return env;
}

let logSeq = 0;

/** wrangler を起こし、終わるのを待つ。出力はログのファイルに残し、画面には出さない */
export async function runWrangler(
  args: readonly string[],
  options: { env: NodeJS.ProcessEnv; logDir: string; logName: string; cwd?: string },
): Promise<WranglerResult> {
  const cmd = wranglerCommand(args, { cwd: options.cwd, env: options.env });
  const result = await new Promise<WranglerResult>((resolve) => {
    const child = spawn(cmd.command, cmd.args, cmd.options);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout?.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr?.on("data", (chunk: Buffer) => err.push(chunk));
    child.on("error", (error) => {
      // 起こせなかった（Node の場所が変わったなど）。理由だけを返す
      resolve({ code: 1, stdout: "", stderr: `wrangler を起こせない: ${error.message}` });
    });
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8") });
    });
  });
  mkdirSync(options.logDir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  logSeq += 1;
  writeFileSync(
    join(options.logDir, `${options.logName}-${stamp}-${logSeq}.log`),
    [`引数: ${args.join(" ")}`, `終了コード: ${result.code}`, "--- stdout ---", result.stdout, "--- stderr ---", result.stderr, ""].join("\n"),
    { mode: 0o600 },
  );
  return result;
}

/** --json の出力から、文ごとの結果の行を取り出す（前に知らせの行があってもよい） */
export function parseJsonResults(stdout: string): unknown[][] {
  const lines = stdout.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trimStart().startsWith("["));
  if (start < 0) throw new Error("wrangler の出力を読めない");
  let parsed: unknown;
  try {
    parsed = JSON.parse(lines.slice(start).join("\n"));
  } catch {
    throw new Error("wrangler の出力を読めない");
  }
  if (!Array.isArray(parsed)) throw new Error("wrangler の出力を読めない");
  return parsed.map((entry: unknown) => {
    const results = (entry as { results?: unknown } | null)?.results;
    if (!Array.isArray(results)) throw new Error("wrangler の出力を読めない");
    return results as unknown[];
  });
}

export type FailureReason =
  | { kind: "guard"; name: string }
  | { kind: "unique"; target: string }
  | { kind: "not_null"; target: string }
  | { kind: "foreign_key" }
  | { kind: "not_authorized" }
  | { kind: "network" }
  | { kind: "unknown" };

/** wrangler の出力から、失敗の理由を取り出す（制約の名前とテーブル・列の名前だけ。値は取り出さない） */
export function failureReason(output: string): FailureReason {
  const check = /CHECK constraint failed: "?([A-Za-z_][A-Za-z0-9_]*)"?/.exec(output);
  if (check) return { kind: "guard", name: check[1]! };
  const unique = /UNIQUE constraint failed: ([A-Za-z_][\w]*\.[A-Za-z_][\w]*(?:, [A-Za-z_][\w]*\.[A-Za-z_][\w]*)*)/.exec(output);
  if (unique) return { kind: "unique", target: unique[1]! };
  const notNull = /NOT NULL constraint failed: ([A-Za-z_][\w]*\.[A-Za-z_][\w]*)/.exec(output);
  if (notNull) return { kind: "not_null", target: notNull[1]! };
  if (/FOREIGN KEY constraint failed/.test(output)) return { kind: "foreign_key" };
  if (/Authentication error|not authorized|SQLITE_AUTH|Unauthorized|\[code: (?:10000|7403|9109)\]/i.test(output)) {
    return { kind: "not_authorized" };
  }
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|getaddrinfo|network/i.test(output)) {
    return { kind: "network" };
  }
  return { kind: "unknown" };
}
