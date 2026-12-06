// ビルドの出力の検査（scripts/check-build-artifacts.ts）のテスト（specs/003-auth-mypage の contracts/test-login.md の「ビルドの出力の検査」と「テスト」、
// research.md R-21、FR-028・FR-029、tasks.md T040）。一時のディレクトリにビルドの出力の見本を置き、検査を本当に流す。

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRIPT = join(ROOT, "scripts/check-build-artifacts.ts");

/** 目印の値を置く3つのファイル（共有のモジュールにしない。共有のコードに置くと staging・本番のビルドに入るため） */
const MARKER_FILES = ["scripts/check-build-artifacts.ts", "app/routes/e2e-login.ts", "app/lib/auth/firebase-client.e2e.ts"];
const MARKER_PATTERN = /const E2E_TEST_LOGIN_MARKER = "([^"]+)";/;

function markerIn(path: string): string | undefined {
  return MARKER_PATTERN.exec(readFileSync(join(ROOT, path), "utf8"))?.[1];
}

const MARKER = markerIn("scripts/check-build-artifacts.ts") ?? "e2e-test-login-marker-missing";
const ROUTE = "__e2e/login";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** ファイルの一覧（出力のディレクトリからの相対パス → 中身）で出力のディレクトリを作る */
function makeBuild(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "check-build-artifacts-test-"));
  dirs.push(dir);
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(dir, dirname(path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  return dir;
}

function run(args: string[]): { status: number | null; output: string } {
  const r = spawnSync("node", [SCRIPT, ...args], { cwd: ROOT, encoding: "utf8" });
  return { status: r.status, output: `${r.stdout}\n${r.stderr}` };
}

const CLEAN = {
  "client/assets/app-abc.js": "export const a = 1;\n",
  "client/index.html": "<html></html>\n",
  "server/index.js": "export default {};\n",
};

describe("既定（staging・本番・手元のビルドの向き）", () => {
  it("目印の値も __e2e/login も無ければ 0", () => {
    const r = run([makeBuild(CLEAN)]);
    expect(r.status).toBe(0);
  });

  it.each([".js", ".mjs", ".html", ".json", ".map", ".css", ".txt"])("%s のファイルに目印の値があれば 1（ファイルの名前と文字列の種類を出す）", (ext) => {
    const name = `client/assets/x${ext}`;
    const r = run([makeBuild({ ...CLEAN, [name]: `前${MARKER}後` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain(name);
    expect(r.output).toContain("目印の値");
  });

  it("目印の値は、.map にあっても 1", () => {
    const r = run([makeBuild({ ...CLEAN, "server/index.js.map": `{"sourcesContent":["${MARKER}"]}` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("server/index.js.map");
  });

  it(".map 以外のファイルに __e2e/login があれば 1", () => {
    const r = run([makeBuild({ ...CLEAN, "server/index.js": `route("${ROUTE}")` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("server/index.js");
    expect(r.output).toContain(ROUTE);
  });

  it(".map にだけ __e2e/login があれば 0（サーバーのソースマップにはコメントごとソースが入るため）", () => {
    const r = run([makeBuild({ ...CLEAN, "server/index.js.map": `{"sourcesContent":["// ${ROUTE}"]}` })]);
    expect(r.status).toBe(0);
  });

  it("文字のファイルの拡張子でないもの（.png など）は読まない", () => {
    const r = run([makeBuild({ ...CLEAN, "client/images/a.png": `${MARKER} ${ROUTE}` })]);
    expect(r.status).toBe(0);
  });

  it("入れ子のディレクトリの中も探す", () => {
    const r = run([makeBuild({ ...CLEAN, "client/assets/deep/er/x.css": MARKER })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("client/assets/deep/er/x.css");
  });
});

describe("--expect-present（E2E のビルドの向き）", () => {
  it("目印の値と __e2e/login（.map 以外）の両方があれば 0", () => {
    const r = run(["--expect-present", makeBuild({ ...CLEAN, "client/assets/e2e.js": MARKER, "server/index.js": `route("${ROUTE}")` })]);
    expect(r.status).toBe(0);
  });

  it("目印の値だけで __e2e/login が無ければ 1（何が無いかを出す）", () => {
    const r = run(["--expect-present", makeBuild({ ...CLEAN, "client/assets/e2e.js": MARKER })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain(ROUTE);
  });

  it("__e2e/login が .map にだけあっても、無いものとして 1", () => {
    const r = run(["--expect-present", makeBuild({ ...CLEAN, "client/assets/e2e.js": MARKER, "server/index.js.map": ROUTE })]);
    expect(r.status).toBe(1);
  });

  it("__e2e/login だけで目印の値が無ければ 1（何が無いかを出す）", () => {
    const r = run(["--expect-present", makeBuild({ ...CLEAN, "server/index.js": ROUTE })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("目印の値");
  });

  it("どちらも無ければ 1", () => {
    const r = run(["--expect-present", makeBuild(CLEAN)]);
    expect(r.status).toBe(1);
  });
});

describe("出力のディレクトリ", () => {
  it("無ければ 2（ビルドを忘れて素通りしない）", () => {
    expect(run([join(tmpdir(), "check-build-artifacts-no-such-dir")]).status).toBe(2);
    expect(run(["--expect-present", join(tmpdir(), "check-build-artifacts-no-such-dir")]).status).toBe(2);
  });

  it("空なら 2", () => {
    expect(run([makeBuild({})]).status).toBe(2);
  });
});

describe("出力", () => {
  it("ファイルの名前とどの文字列かだけを出し、ファイルの中身を出さない", () => {
    const secret = "合成の秘密の文字列-9d3f";
    const r = run([makeBuild({ ...CLEAN, "server/index.js": `${secret} ${MARKER} ${ROUTE} ${secret}` })]);
    expect(r.status).toBe(1);
    expect(r.output).toContain("server/index.js");
    expect(r.output).not.toContain(secret);
    // 目印の値そのものも出さない（どの文字列かは、名前で言う）
    expect(r.output).not.toContain(MARKER);
  });
});

describe("目印の値", () => {
  it("形は e2e-test-login-marker- と 16 桁の16進", () => {
    expect(MARKER).toMatch(/^e2e-test-login-marker-[0-9a-f]{16}$/);
  });

  it.each(MARKER_FILES)("%s に、同じ値が文字のまま書いてある", (path) => {
    expect(markerIn(path)).toBe(MARKER);
  });
});
