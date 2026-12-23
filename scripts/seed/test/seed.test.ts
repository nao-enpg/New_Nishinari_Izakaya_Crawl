// 合成データのコマンド（pnpm db:seed・pnpm db:reset）のテスト（specs/002-data-migration の spec の US4 の受け入れシナリオ 4、
// FR-042、research.md S-07、contracts/checks-and-seed.md の「合成データ」と「テスト」）。
// 書く先が手元の D1 だけであることを、wrangler の引数・子のプロセスの環境変数・コマンドの止まり方・消すファイルで確かめる。
// D1 に入れることは workerd のテスト（test/db/seed.test.ts）で確かめる。

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import {
  LOCAL_D1_DIR,
  LocalOnlyError,
  assertLocalOnly,
  localChildEnv,
  localD1ObjectId,
  migrationsApplyArgs,
  removeLocalD1,
  seedExecuteArgs,
  topLevelDatabaseId,
} from "../lib/local-d1.ts";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SEED = join(ROOT, "scripts/seed/seed.ts");
const RESET = join(ROOT, "scripts/seed/reset.ts");
/** 手元用の database_id（wrangler.jsonc の最上位と e2e。実在の DB の ID ではない） */
const LOCAL_ID = "00000000-0000-0000-0000-000000000000";

const temps: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "seed-test-"));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const REMOTE_ARGS = ["--remote", "--env", "--persist-to", "--preview"];

describe("書く先は手元の D1 だけ（シナリオ 4）", () => {
  it("wrangler の引数は --local だけで、遠隔や別の環境を指す引数を作らない", () => {
    const seed = seedExecuteArgs(".wrangler/tmp/seed.sql");
    expect(seed).toEqual(["d1", "execute", "DB", "--config", "wrangler.jsonc", "--local", "--yes", "--file", ".wrangler/tmp/seed.sql"]);
    const migrate = migrationsApplyArgs();
    expect(migrate).toEqual(["d1", "migrations", "apply", "DB", "--config", "wrangler.jsonc", "--local"]);
    for (const args of [seed, migrate]) for (const remote of REMOTE_ARGS) expect(args).not.toContain(remote);
  });

  it("CLOUDFLARE_ENV が staging・production なら止まる（大文字や前後の空白も）", () => {
    for (const value of ["staging", "production", "Production", " staging "]) {
      expect(() => assertLocalOnly({ CLOUDFLARE_ENV: value })).toThrow(LocalOnlyError);
    }
    for (const value of [undefined, "", "e2e"]) expect(() => assertLocalOnly({ CLOUDFLARE_ENV: value })).not.toThrow();
  });

  it("子のプロセスに、CLOUDFLARE_ENV・Cloudflare のトークン・旧 DB の接続文字列を渡さない（いつも最上位の手元の D1）", () => {
    const base = {
      PATH: "/usr/bin",
      CLOUDFLARE_ENV: "e2e",
      CLOUDFLARE_API_TOKEN: "synthetic-token",
      CLOUDFLARE_ACCOUNT_ID: "synthetic-account",
      LEGACY_DATABASE_URL: "postgres://synthetic",
    };
    const env = localChildEnv(base);
    expect(env.PATH).toBe("/usr/bin");
    for (const name of ["CLOUDFLARE_ENV", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "LEGACY_DATABASE_URL"]) {
      expect(env[name], name).toBeUndefined();
    }
    expect(env.WRANGLER_SEND_METRICS).toBe("false");
    expect(base.CLOUDFLARE_ENV).toBe("e2e"); // 元の環境変数は変えない
  });

  for (const [name, script] of [
    ["db:seed", SEED],
    ["db:reset", RESET],
  ] as const) {
    it(`pnpm ${name} は引数を受け付けず（--remote・--env）、wrangler を起こす前に止まる`, () => {
      for (const args of [["--remote"], ["--env", "staging"], ["--persist-to", "x"]]) {
        const cwd = tempDir();
        const r = spawnSync(process.execPath, [script, ...args], { cwd, encoding: "utf8", env: { ...process.env, CLOUDFLARE_ENV: "" } });
        expect(r.status, args.join(" ")).toBe(2);
        expect(r.stderr).toContain("使い方");
        expect(readdirSync(cwd)).toEqual([]); // .wrangler も作らない
      }
    });

    it(`pnpm ${name} は CLOUDFLARE_ENV が staging・production なら、wrangler を起こす前に止まる`, () => {
      for (const value of ["staging", "production"]) {
        const cwd = tempDir();
        const r = spawnSync(process.execPath, [script], { cwd, encoding: "utf8", env: { ...process.env, CLOUDFLARE_ENV: value } });
        expect(r.status, value).toBe(1);
        expect(r.stderr).toContain("手元の D1 だけ");
        expect(readdirSync(cwd)).toEqual([]);
      }
    });
  }
});

describe("db:reset が消すのは、最上位（nishinari-next-local）の手元の D1 だけ", () => {
  it("最上位の database_id は、wrangler.jsonc の最上位の DB のバインディングから読む", () => {
    expect(topLevelDatabaseId(readFileSync(join(ROOT, "wrangler.jsonc"), "utf8"))).toBe(LOCAL_ID);
    const config = `{
      // コメントがあってもよい
      "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "11111111-1111-1111-1111-111111111111" }],
      "env": { "staging": { "d1_databases": [{ "binding": "DB", "database_name": "y", "database_id": "22222222-2222-2222-2222-222222222222" }] } },
    }`;
    expect(topLevelDatabaseId(config)).toBe("11111111-1111-1111-1111-111111111111");
    expect(() => topLevelDatabaseId(`{ "d1_databases": [] }`)).toThrow();
    expect(() => topLevelDatabaseId(`{ "d1_databases": [ `)).toThrow();
  });

  it("手元の D1 のファイルの名前は、miniflare と同じく database_id から決まる", () => {
    // .wrangler/state/v3/d1/miniflare-D1DatabaseObject/<この値>.sqlite（wrangler 4.171・miniflare 5 で確かめた。2026-12-06）
    expect(localD1ObjectId(LOCAL_ID)).toBe("9ba2b04bf514d9facfd57ed57d849e77241a7adc99d1c1545d06688b43d84248");
    expect(localD1ObjectId("11111111-1111-1111-1111-111111111111")).toMatch(/^[0-9a-f]{64}$/);
    expect(localD1ObjectId("11111111-1111-1111-1111-111111111111")).not.toBe(localD1ObjectId(LOCAL_ID));
  });

  it("消すのは、そのファイルと -wal・-shm だけ（ほかの D1・metadata・KV などは残す）", () => {
    const root = tempDir();
    const dir = join(root, LOCAL_D1_DIR);
    mkdirSync(dir, { recursive: true });
    const id = localD1ObjectId(LOCAL_ID);
    const other = localD1ObjectId("11111111-1111-1111-1111-111111111111");
    const files = [`${id}.sqlite`, `${id}.sqlite-wal`, `${id}.sqlite-shm`, `${other}.sqlite`, "metadata.sqlite", "metadata.sqlite-wal"];
    for (const f of files) writeFileSync(join(dir, f), "synthetic");
    const kv = join(root, ".wrangler/state/v3/kv");
    mkdirSync(kv, { recursive: true });
    writeFileSync(join(kv, "x.sqlite"), "synthetic");

    expect(removeLocalD1(dir, LOCAL_ID)).toEqual([`${id}.sqlite`, `${id}.sqlite-wal`, `${id}.sqlite-shm`]);
    expect(readdirSync(dir).sort()).toEqual([`${other}.sqlite`, "metadata.sqlite", "metadata.sqlite-wal"].sort());
    expect(existsSync(join(kv, "x.sqlite"))).toBe(true);
    // 2回目は消すものが無い（無くても失敗しない）
    expect(removeLocalD1(dir, LOCAL_ID)).toEqual([]);
    expect(removeLocalD1(join(root, "無い場所"), LOCAL_ID)).toEqual([]);
  });

  it("消す場所は .wrangler/state の下の D1 だけ（pnpm dev と同じ場所。取り込みの道具の .migration/local-d1 ではない）", () => {
    expect(LOCAL_D1_DIR).toBe(".wrangler/state/v3/d1/miniflare-D1DatabaseObject");
  });
});

// F23（specs/023-izakaya-reviews の tasks.md T011）: 成功のときの件数の1行に、合成のクチコミの件数を足す
describe("入れた合成データの件数の1行（seedSummary）", () => {
  it("ユーザーは合成データの人の数（クチコミのために足さない）で、クチコミの件数が出る", async () => {
    const { seedSummary } = await import("../lib/run.ts");
    const { SYNTHETIC_REVIEWS, SYNTHETIC_SEED_DATASET } = await import("../synthetic.ts");
    const line = seedSummary();
    expect(line).toContain(`ユーザー ${SYNTHETIC_SEED_DATASET.users.length}・`);
    expect(SYNTHETIC_SEED_DATASET.users.length).toBe(3);
    expect(line).toContain(`・クチコミ ${SYNTHETIC_REVIEWS.length}（2回目も同じ結果）`);
    expect(SYNTHETIC_REVIEWS.length).toBe(61);
  });
});
