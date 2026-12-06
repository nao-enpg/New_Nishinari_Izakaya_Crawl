// wrangler を起こす部分（scripts/migrate/lib/wrangler.ts）のテスト（specs/002-data-migration の research.md R-07、
// contracts/migrate-import.md）。Windows の PowerShell でも同じに動くように、shell を使わず Node 自身で wrangler の JS を起こす。

import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  childEnv,
  d1ExecuteArgs,
  failureReason,
  parseJsonResults,
  runWrangler,
  targetArgs,
  wranglerCommand,
  wranglerEntry,
} from "../lib/wrangler.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("起こし方", () => {
  it("Node 自身で、wrangler の package.json の bin.wrangler を起こす。shell は使わない", () => {
    expect(wranglerEntry().replaceAll("\\", "/")).toMatch(/\/wrangler\/bin\/wrangler\.js$/);
    const cmd = wranglerCommand(["--version"], { cwd: "/somewhere" });
    expect(cmd.command).toBe(process.execPath);
    expect(cmd.args).toEqual([wranglerEntry(), "--version"]);
    expect(cmd.options.shell).toBe(false);
    expect(cmd.options.cwd).toBe("/somewhere");
  });
});

describe("引数", () => {
  it("local は --local --persist-to .migration/local-d1、staging と production は --env <対象> --remote", () => {
    expect(targetArgs("local")).toEqual(["--local", "--persist-to", ".migration/local-d1"]);
    expect(targetArgs("staging")).toEqual(["--env", "staging", "--remote"]);
    expect(targetArgs("production")).toEqual(["--env", "production", "--remote"]);
  });

  it("d1 execute は、設定のファイルと DB のバインディングを決めて、問いに yes で答える", () => {
    expect(d1ExecuteArgs("staging", ["--file", ".migration/import-staging.sql"])).toEqual([
      "d1",
      "execute",
      "DB",
      "--config",
      "wrangler.jsonc",
      "--env",
      "staging",
      "--remote",
      "--yes",
      "--file",
      ".migration/import-staging.sql",
    ]);
  });
});

describe("子のプロセスにだけ渡す環境変数", () => {
  it("wrangler のログの場所・使用状況の送信の停止・トークンとアカウント ID。旧 DB の接続文字列は渡さない", () => {
    const base = { PATH: "/bin", LEGACY_DATABASE_URL: "postgres://secret" };
    const env = childEnv(base, { apiToken: "TOKEN", accountId: "ACCOUNT" });
    expect(env.WRANGLER_LOG_PATH).toBe(".migration/logs");
    expect(env.WRANGLER_SEND_METRICS).toBe("false");
    expect(env.CLOUDFLARE_API_TOKEN).toBe("TOKEN");
    expect(env.CLOUDFLARE_ACCOUNT_ID).toBe("ACCOUNT");
    expect(env.PATH).toBe("/bin");
    expect(env.LEGACY_DATABASE_URL).toBeUndefined();
    // 元の環境変数は変えない
    expect(base).toEqual({ PATH: "/bin", LEGACY_DATABASE_URL: "postgres://secret" });
  });

  it("local ではトークンを渡さない", () => {
    const env = childEnv({ PATH: "/bin" });
    expect(env.CLOUDFLARE_API_TOKEN).toBeUndefined();
    expect(env.CLOUDFLARE_ACCOUNT_ID).toBeUndefined();
  });
});

describe("出力の扱い", () => {
  it("本物の wrangler を起こし、出力をログのファイルに残し、画面には出さない", async () => {
    const logDir = mkdtempSync(join(tmpdir(), "wrangler-test-"));
    dirs.push(logDir);
    const log = vi.spyOn(console, "log");
    const error = vi.spyOn(console, "error");
    // wrangler 自身のデバッグのログも、リポジトリの .migration/logs/ ではなくテスト用の場所に書かせる
    const env = { ...childEnv(process.env), WRANGLER_LOG_PATH: logDir };
    const r = await runWrangler(["--version"], { env, logDir, logName: "version" });
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/\d+\.\d+\.\d+/);
    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    const files = readdirSync(logDir);
    expect(files.some((f) => f.startsWith("version"))).toBe(true);
    const saved = readFileSync(join(logDir, files.find((f) => f.startsWith("version"))!), "utf8");
    expect(saved).toMatch(/\d+\.\d+\.\d+/);
  }, 60_000);

  it("--json の出力から、文ごとの結果の行を取り出す（前に知らせの行があってもよい）", () => {
    const stdout = `▲ 何かの知らせ\n${JSON.stringify([
      { results: [{ n: 3 }], success: true, meta: {} },
      { results: [], success: true, meta: {} },
    ])}\n`;
    expect(parseJsonResults(stdout)).toEqual([[{ n: 3 }], []]);
    expect(() => parseJsonResults("not json")).toThrow(/^wrangler の出力を読めない$/);
  });
});

describe("失敗の理由を出力から取り出す（値は取り出さない）", () => {
  it.each([
    ["CHECK constraint failed: ids_collide_with_new_rows: SQLITE_CONSTRAINT", { kind: "guard", name: "ids_collide_with_new_rows" }],
    ['✘ [ERROR] CHECK constraint failed: "rehearse_failure" = 0', { kind: "guard", name: "rehearse_failure" }],
    ["UNIQUE constraint failed: users.google_sub: SQLITE_CONSTRAINT", { kind: "unique", target: "users.google_sub" }],
    ["FOREIGN KEY constraint failed: SQLITE_CONSTRAINT", { kind: "foreign_key" }],
    ["NOT NULL constraint failed: izakayas.name", { kind: "not_null", target: "izakayas.name" }],
    ["Authentication error [code: 10000]", { kind: "not_authorized" }],
    ["not authorized: SQLITE_AUTH", { kind: "not_authorized" }],
    ["fetch failed: getaddrinfo ENOTFOUND api.cloudflare.com", { kind: "network" }],
    ["何か別のこと 'O''Brien' 架空酒場", { kind: "unknown" }],
  ] as const)("%s", (output, expected) => {
    const reason = failureReason(output);
    expect(reason).toEqual(expected);
    expect(JSON.stringify(reason)).not.toContain("架空酒場");
  });
});
