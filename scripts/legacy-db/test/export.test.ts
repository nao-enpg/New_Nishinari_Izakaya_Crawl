// 旧 DB の書き出し（scripts/legacy-db/lib/export.ts）のうち、DB に接続しない部分のテスト。
// DB に流したときの出力は scripts/legacy-db/test-export.sh（CI の legacy-sql）で確かめる。

import { readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { EXPORT_SQL, assertReadOnlyScript, parseConnectionUrl, parseExportScript } from "../lib/export.ts";
import { isInside } from "../../migrate/lib/output-path.ts";

const script = await readFile(EXPORT_SQL, "utf8");

const FILES = [
  "izakayas.csv",
  "tags.csv",
  "izakaya_tags.csv",
  "users.csv",
  "authentications.csv",
  "plans.csv",
  "izakaya_plans.csv",
  "favorites.csv",
  "sequences.csv",
];

function wrap(body: string): string {
  return `BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;\n${body}\n\\o\nROLLBACK;\n`;
}

describe("export.sql", () => {
  it("9つの CSV を、読み取り専用の形で書き出す", () => {
    const steps = parseExportScript(script);
    expect(() => assertReadOnlyScript(steps)).not.toThrow();
    expect(steps.filter((s) => s.kind === "output" && s.file !== null).map((s) => s.kind === "output" && s.file)).toEqual(
      FILES,
    );
    const sql = steps.flatMap((s) => (s.kind === "sql" ? [s.text] : []));
    expect(sql[0]).toMatch(/^BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY$/);
    expect(sql.at(-1)).toBe("ROLLBACK");
    expect(sql.filter((t) => t.startsWith("COPY"))).toHaveLength(FILES.length);
  });

  it("改行が CRLF（Windows で clone したとき）でも同じに読む", () => {
    expect(parseExportScript(script.replace(/\n/g, "\r\n"))).toEqual(parseExportScript(script));
  });

  it("コメントは文に入れず、引用符の中の記号はそのまま残す", () => {
    const steps = parseExportScript(
      wrap(`-- コメント; ここは文ではない\n\\o a.csv\nCOPY (SELECT ';' AS "x;y", '--' AS z, 'it''s') TO STDOUT WITH (FORMAT csv, NULL '\\N'); -- 行末のコメント`),
    );
    expect(steps).toContainEqual({
      kind: "sql",
      text: `COPY (SELECT ';' AS "x;y", '--' AS z, 'it''s') TO STDOUT WITH (FORMAT csv, NULL '\\N')`,
    });
    expect(() => assertReadOnlyScript(steps)).not.toThrow();
  });
});

describe("parseExportScript が止めるもの", () => {
  it.each([
    ["\\o 以外の psql のコマンド", "\\! echo hi"],
    ["\\copy", "\\copy izakayas TO 'x.csv'"],
    ["ディレクトリの外へのファイル名", "\\o ../x.csv"],
    ["絶対パスのファイル名", "\\o /tmp/x.csv"],
    ["CSV 以外のファイル名", "\\o x.txt"],
  ])("%s", (_label, line) => {
    expect(() => parseExportScript(wrap(line))).toThrow();
  });

  it("閉じていない引用符と、; で終わらない文", () => {
    expect(() => parseExportScript("SELECT 'a;")).toThrow(/引用符/);
    expect(() => parseExportScript("SELECT 1")).toThrow(/; で終わって/);
  });
});

describe("assertReadOnlyScript が止めるもの", () => {
  it.each([
    ["書き込みの文", "\\o a.csv\nCOPY (SELECT 1) TO STDOUT;\nDELETE FROM users;"],
    ["UPDATE", "UPDATE users SET name = 'x';"],
    ["COPY でサーバーのファイルに書く", "\\o a.csv\nCOPY (SELECT 1) TO '/tmp/a.csv';"],
    ["COPY でテーブルに読み込む", "\\o a.csv\nCOPY users FROM STDIN;"],
    ["\\o の無い COPY", "COPY (SELECT 1) TO STDOUT;"],
    ["同じファイルへの2回目の COPY", "\\o a.csv\nCOPY (SELECT 1) TO STDOUT;\nCOPY (SELECT 2) TO STDOUT;"],
    ["SET LOCAL で時間切れ以外を変える", "SET LOCAL transaction_read_only = off;"],
    ["SET（LOCAL なし）", "SET statement_timeout = '0';"],
    ["COMMIT", "COMMIT;"],
  ])("%s", (_label, body) => {
    expect(() => assertReadOnlyScript(parseExportScript(wrap(body)))).toThrow();
  });

  it("READ ONLY で始まらない・ROLLBACK で終わらない・COPY が無い", () => {
    const copy = "\\o a.csv\nCOPY (SELECT 1) TO STDOUT;\n";
    expect(() => assertReadOnlyScript(parseExportScript(`BEGIN;\n${copy}ROLLBACK;`))).toThrow(/READ ONLY/);
    expect(() => assertReadOnlyScript(parseExportScript(`BEGIN READ ONLY;\n${copy}COMMIT;`))).toThrow(/ROLLBACK/);
    expect(() => assertReadOnlyScript(parseExportScript("BEGIN READ ONLY;\nROLLBACK;"))).toThrow(/COPY がありません/);
  });
});

describe("parseConnectionUrl", () => {
  it("各部分を取り出し、既定では TLS の証明書も確かめる", () => {
    const { config, ignored } = parseConnectionUrl(" postgres://koyeb-adm:p%40ss%2Fw@ep-x.pg.koyeb.app:6543/koyebdb ");
    expect(config).toEqual({
      host: "ep-x.pg.koyeb.app",
      port: 6543,
      user: "koyeb-adm",
      password: "p@ss/w",
      database: "koyebdb",
      ssl: { rejectUnauthorized: true },
    });
    expect(ignored).toEqual([]);
  });

  it("sslmode=disable のときだけ TLS を使わず、no-verify のときだけ証明書を確かめない。ほかの指定は名前だけを返す", () => {
    expect(parseConnectionUrl("postgresql://u@localhost/db?sslmode=disable").config.ssl).toBe(false);
    expect(parseConnectionUrl("postgres://u@h/db?sslmode=no-verify").config.ssl).toEqual({ rejectUnauthorized: false });
    expect(parseConnectionUrl("postgres://u@h/db?sslmode=require&sslmode=no-verify").config.ssl).toEqual({
      rejectUnauthorized: false,
    });
    const r = parseConnectionUrl("postgres://u:p@h/db?sslmode=require&channel_binding=require&options=x");
    expect(r.config.ssl).toEqual({ rejectUnauthorized: true });
    expect(r.config.port).toBe(5432);
    expect(r.ignored).toEqual(["channel_binding", "options"]);
  });

  it("形が違うときのメッセージに、接続文字列そのものを入れない", () => {
    for (const bad of ["secret-value-123", "mysql://u:secret-value-123@h/db", "postgres://u:secret%zz@h/db", "postgres:///db"]) {
      expect(() => parseConnectionUrl(bad)).toThrow();
      try {
        parseConnectionUrl(bad);
      } catch (e) {
        expect((e as Error).message).not.toContain("secret");
      }
    }
  });
});

describe("isInside（書き出し先がリポジトリの中かどうか）", () => {
  it("Mac・Linux", () => {
    expect(isInside("/repo", "/repo/.migration/x.csv", path.posix)).toBe(true);
    expect(isInside("/repo", "/repo", path.posix)).toBe(true);
    expect(isInside("/repo", "/repo2/x.csv", path.posix)).toBe(false);
    expect(isInside("/repo", "/tmp/x.csv", path.posix)).toBe(false);
  });

  it("Windows（git が返す C:/… の形と、大文字・小文字の違い）", () => {
    expect(isInside("C:/Users/Nao/repo", "c:\\users\\nao\\repo\\.migration\\x.csv", path.win32)).toBe(true);
    expect(isInside("C:/Users/Nao/repo", "C:\\Users\\Nao\\repo2\\x.csv", path.win32)).toBe(false);
    expect(isInside("C:/Users/Nao/repo", "D:\\repo\\x.csv", path.win32)).toBe(false);
  });
});
