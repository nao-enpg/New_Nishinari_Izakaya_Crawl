// wrangler.jsonc の約束（specs/001-foundation/research.md の R-07・S-03・S-04・S-07）を確かめる。
// - 計測の測定 ID は本番と e2e だけ（staging と手元の操作を本番の数字に混ぜない）
// - APP_ENV は環境ごとに決まった値
// - Cloudflare の自動の要求のログ（invocation logs）は、すべての環境で切る（憲法 III）
// - e2e は手元の D1 を使い、デプロイの対象にしない

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse, printParseErrorCode, type ParseError } from "jsonc-parser";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

interface D1Binding {
  binding: string;
  database_name: string;
  database_id: string;
  migrations_dir?: string;
}

interface EnvConfig {
  name?: string;
  vars?: Record<string, string>;
  observability?: { enabled?: boolean; logs?: { invocation_logs?: boolean } };
  d1_databases?: D1Binding[];
}

interface WranglerConfig extends EnvConfig {
  env?: Record<string, EnvConfig>;
}

function readWranglerConfig(): WranglerConfig {
  const text = readFileSync(`${ROOT}wrangler.jsonc`, "utf8");
  const errors: ParseError[] = [];
  const config = parse(text, errors, { allowTrailingComma: true }) as WranglerConfig;
  expect(errors.map((e) => printParseErrorCode(e.error))).toEqual([]);
  return config;
}

const config = readWranglerConfig();

function envConfig(name: string): EnvConfig {
  if (name === "local") return config;
  const env = config.env?.[name];
  if (!env) throw new Error(`wrangler.jsonc に env.${name} が無い`);
  return env;
}

const ENVIRONMENTS = ["local", "e2e", "staging", "production"] as const;

describe("wrangler.jsonc の環境ごとの値", () => {
  it("環境は手元（最上位）・e2e・staging・production の4つ", () => {
    expect(Object.keys(config.env ?? {}).sort()).toEqual(["e2e", "production", "staging"]);
  });

  it.each(ENVIRONMENTS)("%s の APP_ENV は環境の名前", (name) => {
    expect(envConfig(name).vars?.APP_ENV).toBe(name);
  });

  it("GA_MEASUREMENT_ID は production（本物）と e2e（偽物）だけにある", () => {
    expect(envConfig("production").vars?.GA_MEASUREMENT_ID).toBe("G-9MPR30BKGN");
    expect(envConfig("e2e").vars?.GA_MEASUREMENT_ID).toBe("G-E2ETEST000");
    expect(envConfig("local").vars).not.toHaveProperty("GA_MEASUREMENT_ID");
    expect(envConfig("staging").vars).not.toHaveProperty("GA_MEASUREMENT_ID");
  });

  it.each(ENVIRONMENTS)("%s では Worker のログを残し、自動の要求のログ（invocation logs）を切る", (name) => {
    const observability = envConfig(name).observability;
    expect(observability?.enabled).toBe(true);
    expect(observability?.logs?.invocation_logs).toBe(false);
  });

  it("e2e は手元（最上位）と同じ D1 を使う（wrangler は d1_databases を引き継がない）", () => {
    expect(envConfig("e2e").d1_databases).toEqual(config.d1_databases);
  });

  it("e2e の Worker の名前は staging・production と違う", () => {
    const e2eName = envConfig("e2e").name;
    expect(e2eName).toBeTruthy();
    expect(e2eName).not.toBe(envConfig("staging").name);
    expect(e2eName).not.toBe(envConfig("production").name);
  });
});

describe("scripts/deploy.sh", () => {
  const script = readFileSync(`${ROOT}scripts/deploy.sh`, "utf8");

  it("受け付けるのは staging と production だけ（e2e は出さない）", () => {
    const accepted = script.match(/^\s*([a-z| ]+)\)\s*;;\s*$/m)?.[1];
    expect(accepted?.split("|").map((s) => s.trim())).toEqual(["staging", "production"]);
    expect(script).toContain("使い方: $0 staging|production");
  });
});
