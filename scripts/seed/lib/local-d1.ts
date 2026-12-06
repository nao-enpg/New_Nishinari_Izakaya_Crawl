// 合成データのコマンド（pnpm db:seed・pnpm db:reset）が、手元の D1 だけに触るための部品
// （specs/002-data-migration の research.md S-07、contracts/checks-and-seed.md の「合成データ」、spec の US4 の 4）。
//
// - wrangler には --local だけを付ける（遠隔を指す引数を作らない）。子のプロセスから CLOUDFLARE_ENV を外し、いつも
//   wrangler.jsonc の最上位（nishinari-next-local）の手元の D1 に書く（e2e も同じ D1 を使う）。
// - CLOUDFLARE_ENV が staging・production なら、何もせずに止まる（ビルドや手での試しで残った値に気づけるように）。
// - db:reset が消すのは、.wrangler/state の下の、最上位の D1 のファイル（と -wal・-shm）だけ。ファイルの名前は、
//   miniflare と同じ計算で database_id から決める（2026-12-06 に wrangler 4.171・miniflare 5 で確かめた）。

import { createHash, createHmac } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { parse, type ParseError } from "jsonc-parser";

/** 合成データの SQL のファイル（.wrangler は git が無視する） */
export const SEED_SQL_PATH = ".wrangler/tmp/seed.sql";

/** pnpm dev・wrangler --local の D1 の置き場所（取り込みの道具の .migration/local-d1 とは別） */
export const LOCAL_D1_DIR = ".wrangler/state/v3/d1/miniflare-D1DatabaseObject";

const CONFIG_ARGS = ["--config", "wrangler.jsonc"];

/** 手元の D1 だけに当たらないときのエラー */
export class LocalOnlyError extends Error {
  override name = "LocalOnlyError";
}

/** CLOUDFLARE_ENV が staging・production なら止める */
export function assertLocalOnly(env: NodeJS.ProcessEnv): void {
  const target = (env.CLOUDFLARE_ENV ?? "").trim().toLowerCase();
  if (target === "staging" || target === "production") {
    throw new LocalOnlyError(
      `CLOUDFLARE_ENV が ${target} になっています。合成データは手元の D1 だけに入れるので、何もせずに止めました。` +
        "CLOUDFLARE_ENV を外してから流し直してください。",
    );
  }
}

/** 子のプロセスの環境変数（CLOUDFLARE_ENV・Cloudflare のトークン・旧 DB の接続文字列を外す。元の環境変数は変えない） */
export function localChildEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  delete env.CLOUDFLARE_ENV;
  delete env.CLOUDFLARE_API_TOKEN;
  delete env.CLOUDFLARE_ACCOUNT_ID;
  delete env.LEGACY_DATABASE_URL;
  env.WRANGLER_SEND_METRICS = "false";
  return env;
}

/** 合成データの SQL のファイルを、手元の D1 に当てる引数 */
export function seedExecuteArgs(file: string): string[] {
  return ["d1", "execute", "DB", ...CONFIG_ARGS, "--local", "--yes", "--file", file];
}

/** 手元の D1 にマイグレーションを当てる引数 */
export function migrationsApplyArgs(): string[] {
  return ["d1", "migrations", "apply", "DB", ...CONFIG_ARGS, "--local"];
}

/** wrangler.jsonc の最上位の DB のバインディングの database_id */
export function topLevelDatabaseId(configText: string): string {
  const errors: ParseError[] = [];
  const config = parse(configText, errors, { allowTrailingComma: true }) as
    | { d1_databases?: { binding?: unknown; database_id?: unknown }[] }
    | undefined;
  if (errors.length > 0 || typeof config !== "object" || config === null) throw new Error("wrangler.jsonc を読めない");
  const db = config.d1_databases?.find((d) => d.binding === "DB");
  if (typeof db?.database_id !== "string" || db.database_id === "") {
    throw new Error("wrangler.jsonc の最上位に DB のバインディングの database_id が無い");
  }
  return db.database_id;
}

/**
 * 手元の D1 の Durable Object の ID（.wrangler/state/v3/d1/miniflare-D1DatabaseObject/<ID>.sqlite）。
 * workerd の idFromName と同じ計算: 鍵は「miniflare-D1DatabaseObject」の SHA-256、前半は名前（database_id）の HMAC の 16 バイト、
 * 後半は前半の HMAC の 16 バイト
 */
export function localD1ObjectId(databaseId: string): string {
  const key = createHash("sha256").update("miniflare-D1DatabaseObject").digest();
  const base = createHmac("sha256", key).update(databaseId).digest().subarray(0, 16);
  const mac = createHmac("sha256", key).update(base).digest().subarray(0, 16);
  return Buffer.concat([base, mac]).toString("hex");
}

/** dir の中の、database_id の D1 のファイル（と -wal・-shm）だけを消す。消したファイルの名前を返す */
export function removeLocalD1(dir: string, databaseId: string): string[] {
  const id = localD1ObjectId(databaseId);
  const removed: string[] = [];
  for (const name of [`${id}.sqlite`, `${id}.sqlite-wal`, `${id}.sqlite-shm`]) {
    const path = join(dir, name);
    if (!existsSync(path)) continue;
    rmSync(path);
    removed.push(name);
  }
  return removed;
}
