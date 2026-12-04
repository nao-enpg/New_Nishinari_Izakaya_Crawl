// 旧 DB から移行用の CSV を書き出す（工程計画 P2-1）。Node だけで動く（psql は要らない）。
//
// - SQL は export.sql。psql でもそのまま流せる形のまま、`\o <ファイル>`（出力先の切り替え）だけをここで解釈する。
// - 実行の前に、SQL が読み取り専用の形（BEGIN … READ ONLY → SET LOCAL / COPY … TO STDOUT → ROLLBACK）だけで
//   できていることを確かめる。それ以外の文があれば、接続する前に止める。
// - 出力にはメールアドレスが入る。出力先がこのリポジトリの中なら、git が無視する場所（.migration/ の下）に限る。
// - 画面に出すのはファイル名と件数だけ（行の値と接続文字列は出さない）。

import { createWriteStream } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

import pg from "pg";
import { to as copyTo } from "pg-copy-streams";

import { parseCsv } from "../../migrate/lib/csv.ts";
import { assertUntrackedOutput } from "../../migrate/lib/output-path.ts";

export const EXPORT_SQL = new URL("../export.sql", import.meta.url);

export type ExportStep = { kind: "output"; file: string | null } | { kind: "sql"; text: string };

/**
 * export.sql を、文と `\o` の並びにする。
 * - 文は `;` で区切る。引用符（'…' と "…"）の中の `;` と、`--` から行末までのコメントは区切りにしない。
 * - psql のコマンドは、行の先頭の `\o <ファイル名>` と `\o`（出力先を戻す）だけを受け付ける。
 *   ファイル名は出力先のディレクトリの直下の `*.csv` に限る。
 */
export function parseExportScript(script: string): ExportStep[] {
  const steps: ExportStep[] = [];
  let buf = "";
  let quote: "'" | '"' | null = null;

  for (const line of script.split(/\r\n|\n|\r/)) {
    if (quote === null && line.trimStart().startsWith("\\")) {
      if (buf.trim() !== "") throw new Error(`文の途中に psql のコマンドがあります: ${line.trim()}`);
      const m = /^\\o(?:\s+(\S+))?$/.exec(line.trim());
      if (!m) throw new Error(`使えない psql のコマンドです（\\o だけを使える）: ${line.trim()}`);
      const file = m[1] ?? null;
      if (file !== null && !/^[A-Za-z0-9_-]+\.csv$/.test(file)) {
        throw new Error(`出力先のファイル名は、英数字の *.csv に限ります: ${file}`);
      }
      steps.push({ kind: "output", file });
      buf = "";
      continue;
    }
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quote !== null) {
        buf += c;
        if (c === quote) quote = null; // '' は「閉じてすぐ開く」として扱えば、中身はそのまま残る
        continue;
      }
      if (c === "-" && line[i + 1] === "-") break;
      if (c === "'" || c === '"') {
        quote = c;
        buf += c;
      } else if (c === ";") {
        const text = buf.trim();
        if (text !== "") steps.push({ kind: "sql", text });
        buf = "";
      } else {
        buf += c;
      }
    }
    buf += "\n";
  }
  if (quote !== null) throw new Error("SQL の引用符が閉じていません");
  if (buf.trim() !== "") throw new Error("最後の文が ; で終わっていません");
  return steps;
}

const BEGIN_READ_ONLY = /^BEGIN\b[^;]*\bREAD\s+ONLY\b/i;
const SET_LOCAL = /^SET\s+LOCAL\s+(statement_timeout|lock_timeout)\s*=\s*'[0-9a-z ]+'$/i;
const COPY_TO_STDOUT = /^COPY\s*\([\s\S]*\)\s*TO\s+STDOUT\b[^;]*$/i;

/**
 * 書き出しの SQL が読み取り専用の形だけでできていることを確かめる。
 * 最初の文は `BEGIN … READ ONLY`、最後の文は `ROLLBACK`、その間は `SET LOCAL`（時間切れの設定）と
 * `COPY (SELECT …) TO STDOUT` だけ。各 COPY の前には `\o <ファイル名>` があり、同じファイルには1回だけ書く。
 */
export function assertReadOnlyScript(steps: readonly ExportStep[]): void {
  const sql = steps.filter((s): s is Extract<ExportStep, { kind: "sql" }> => s.kind === "sql");
  if (sql.length < 2 || !BEGIN_READ_ONLY.test(sql[0]!.text)) {
    throw new Error("書き出しの SQL は BEGIN … READ ONLY で始めてください");
  }
  if (!/^ROLLBACK$/i.test(sql.at(-1)!.text)) {
    throw new Error("書き出しの SQL は ROLLBACK で終えてください");
  }
  let target: string | null = null;
  const written = new Set<string>();
  for (const step of steps) {
    if (step.kind === "output") {
      target = step.file;
      continue;
    }
    const { text } = step;
    if (step === sql[0] || step === sql.at(-1) || SET_LOCAL.test(text)) continue;
    if (!COPY_TO_STDOUT.test(text)) {
      throw new Error(`書き出しの SQL に使えない文があります（${text.split(/\s+/, 1)[0]} …）`);
    }
    if (target === null) throw new Error("COPY の前に \\o で出力先のファイルを指定してください");
    if (written.has(target)) throw new Error(`同じファイルに2回書こうとしています: ${target}`);
    written.add(target);
  }
  if (written.size === 0) throw new Error("書き出しの SQL に COPY がありません");
}

/**
 * 接続文字列（postgres://ユーザー:パスワード@ホスト:ポート/DB名?sslmode=…）を、pg の設定にする。
 * - TLS は、`sslmode=disable` のときだけ使わない。それ以外は、証明書も確かめる（psql の require より厳しい）。
 *   証明書を確かめられないときの逃げ道として、`sslmode=no-verify`（暗号化はするが証明書は確かめない。psql の require と同じ）を受け付ける。
 * - `sslmode` 以外の指定は使わない（名前だけを ignored に返す。値は返さない）。
 * - 失敗したときのメッセージに、接続文字列そのものは入れない。
 */
export function parseConnectionUrl(raw: string): { config: pg.ClientConfig; ignored: string[] } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("接続文字列の形が正しくありません（postgres://… の形のはずです）");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("接続文字列は postgres:// か postgresql:// で始まるはずです");
  }
  if (url.hostname === "") throw new Error("接続文字列にホスト名がありません");
  const decode = (s: string): string | undefined => {
    try {
      return s === "" ? undefined : decodeURIComponent(s);
    } catch {
      throw new Error("接続文字列の % の書き方が正しくありません");
    }
  };
  // 複数あれば最後のものを使う（末尾に &sslmode=no-verify を足すだけで切り替えられるように）
  const sslmode = url.searchParams.getAll("sslmode").at(-1) ?? null;
  return {
    config: {
      host: url.hostname.replace(/^\[(.*)\]$/, "$1"),
      port: url.port === "" ? 5432 : Number(url.port),
      user: decode(url.username),
      password: decode(url.password),
      database: decode(url.pathname.replace(/^\//, "")),
      ssl: sslmode === "disable" ? false : { rejectUnauthorized: sslmode !== "no-verify" },
    },
    ignored: [...new Set(url.searchParams.keys())].filter((k) => k !== "sslmode"),
  };
}

export type ExportedFile = { file: string; rows: number };

/**
 * 旧 DB に接続して export.sql を実行し、outDir に CSV を書き出す。書き出したファイルと件数（見出しの行を除く）を返す。
 * outDir がこのリポジトリの中で、git が無視しない場所なら、接続する前に止める。
 */
export async function exportLegacyDb(connectionUrl: string, outDir: string): Promise<ExportedFile[]> {
  const steps = parseExportScript(await readFile(EXPORT_SQL, "utf8"));
  assertReadOnlyScript(steps);
  const { config, ignored } = parseConnectionUrl(connectionUrl);
  if (ignored.length > 0) console.log(`（接続文字列の次の指定は使いません: ${ignored.join(", ")}）`);

  assertUntrackedOutput(join(outDir, "users.csv"));
  await mkdir(outDir, { recursive: true, mode: 0o700 });

  const client = new pg.Client({
    ...config,
    application_name: "legacy-db-export",
    client_encoding: "UTF8",
    connectionTimeoutMillis: 30_000,
  });
  // 接続が切れたときの error イベントで落ちないようにする（失敗は query 側の例外で受ける）
  client.on("error", () => {});
  await client.connect();
  const files: string[] = [];
  try {
    let target: string | null = null;
    for (const step of steps) {
      if (step.kind === "output") {
        target = step.file;
      } else if (COPY_TO_STDOUT.test(step.text) && target !== null) {
        await pipeline(client.query(copyTo(step.text)), createWriteStream(join(outDir, target), { mode: 0o600 }));
        files.push(target);
      } else {
        await client.query(step.text);
      }
    }
  } finally {
    // 途中で失敗しても、接続を切ればトランザクションは確定しない（ROLLBACK と同じ）
    await client.end();
  }

  const result: ExportedFile[] = [];
  for (const file of files) {
    // 件数は、引用符の中の改行を数えないように CSV として数える
    const rows = parseCsv(await readFile(join(outDir, file), "utf8")).length - 1;
    result.push({ file, rows });
  }
  return result;
}

/** 書き出しの結果を、画面に出す形にする（ファイル名と件数だけ）。 */
export function formatExportResult(outDirLabel: string, files: readonly ExportedFile[]): string {
  return [`書き出した（${outDirLabel}）:`, ...files.map((f) => `  ${f.file.padEnd(20)} ${f.rows} 件`)].join("\n");
}
