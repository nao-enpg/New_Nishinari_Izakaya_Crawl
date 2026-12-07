// ビルドの出力の検査（specs/003-auth-mypage の contracts/test-login.md の「ビルドの出力の検査」、research.md R-21、FR-028・FR-029、tasks.md T044）。
// テスト用ログインと、Google の偽の読み込み口（どちらも E2E のビルドだけ）が、staging・本番・手元のビルドに入っていないことを、デプロイの前と CI で確かめる
// （Google の偽物は specs/004-izakaya の contracts/google.md の「ビルドの検査」、research.md R-15、tasks.md T011）。
//
//   node scripts/check-build-artifacts.ts [--expect-present] [ビルドの出力のディレクトリ（既定 build）]
//
// - 既定（staging・本番・手元のビルド）: 出力の下のすべての文字のファイルに、2つの目印の値（テスト用ログインと Google の偽物）が無く、`.map` 以外のファイルに `__e2e/login` が無ければ 0。あれば 1
// - --expect-present（E2E のビルド）: 2つの目印の値と `__e2e/login`（`.map` 以外）が、どこかに1つ以上あれば 0。無ければ 1（検査が素通りしないことの確かめ）
// - 出力のディレクトリが無い・空なら 2（ビルドを忘れて素通りしないように）
// - 見つけたとき・見つからないときは、ファイルの名前（出力のディレクトリからの相対）と、どの文字列かだけを出す。ファイルの中身は出さない
//
// `__e2e/login` を `.map` で探さないのは、サーバーのソースマップ（`sourcesContent`）にコメントを含むソースが入るため。
// 共有のコードのコメントに書いた文字で、staging と本番のデプロイが止まらないようにする。目印の値は E2E のビルドだけのファイルにしか無いので、`.map` を含めて探す。
// 目印の値は、app/routes/e2e-login.ts と app/lib/auth/firebase-client.e2e.ts の同じ値と、文字のまま合わせる
// （共有のモジュールにしない。共有のコードに置くと staging・本番のビルドに入るため。scripts/test/check-build-artifacts.test.ts が3つの値の一致を確かめる）。
// Google の偽物の目印の値は、app/lib/google/maps-loader.e2e.ts の同じ値と合わせる（同じテストが2つの値の一致を確かめる）。

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const E2E_TEST_LOGIN_MARKER = "e2e-test-login-marker-f479742e20e8901a";
const FAKE_GOOGLE_MAPS_MARKER = "E2E_FAKE_GOOGLE_MAPS";
const E2E_LOGIN_ROUTE = "__e2e/login";

const TEXT_EXTENSIONS = new Set([".js", ".mjs", ".html", ".json", ".map", ".css", ".txt"]);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const USAGE = "使い方: node scripts/check-build-artifacts.ts [--expect-present] [ビルドの出力のディレクトリ（既定 build）]";

let expectPresent: boolean;
let dir: string;
try {
  const { values, positionals } = parseArgs({
    options: { "expect-present": { type: "boolean", default: false } },
    allowPositionals: true,
    strict: true,
  });
  if (positionals.length > 1) throw new Error("too many arguments");
  expectPresent = values["expect-present"] === true;
  dir = resolve(positionals[0] ?? join(ROOT, "build"));
} catch {
  console.error(USAGE);
  process.exit(2);
}

/** 出力の下のファイルを、相対パス（区切りは /）の順に並べて返す */
function listFiles(root: string): string[] {
  const found: string[] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) found.push(relative(root, path).split("\\").join("/"));
    }
  };
  walk(root);
  return found.sort();
}

if (!existsSync(dir) || !statSync(dir).isDirectory()) {
  console.error(`出力のディレクトリが無い: ${dir}（ビルドを先に流す）`);
  process.exit(2);
}
const files = listFiles(dir);
if (files.length === 0) {
  console.error(`出力のディレクトリが空: ${dir}（ビルドを先に流す）`);
  process.exit(2);
}

// 探す。ファイルの中身は出さず、名前だけを集める
const markerFiles: string[] = [];
const googleMarkerFiles: string[] = [];
const routeFiles: string[] = [];
for (const file of files) {
  if (!TEXT_EXTENSIONS.has(extname(file))) continue;
  const text = readFileSync(join(dir, file), "utf8");
  if (text.includes(E2E_TEST_LOGIN_MARKER)) markerFiles.push(file);
  if (text.includes(FAKE_GOOGLE_MAPS_MARKER)) googleMarkerFiles.push(file);
  if (extname(file) !== ".map" && text.includes(E2E_LOGIN_ROUTE)) routeFiles.push(file);
}

if (expectPresent) {
  const missing: string[] = [];
  if (markerFiles.length === 0) missing.push("目印の値");
  if (googleMarkerFiles.length === 0) missing.push("Google の偽物の目印の値");
  if (routeFiles.length === 0) missing.push(E2E_LOGIN_ROUTE);
  if (missing.length > 0) {
    console.error(`NG: E2E のビルドに、${missing.join(" と ")} が無い（${files.length} 個のファイルを探した）`);
    process.exit(1);
  }
  console.log(
    `OK: E2E のビルドに目印の値（${markerFiles.length} 個のファイル）・Google の偽物の目印の値（${googleMarkerFiles.length} 個のファイル）・${E2E_LOGIN_ROUTE}（${routeFiles.length} 個のファイル）がある`,
  );
} else {
  for (const file of markerFiles) console.error(`NG: ${file} に目印の値がある`);
  for (const file of googleMarkerFiles) console.error(`NG: ${file} に Google の偽物の目印の値がある`);
  for (const file of routeFiles) console.error(`NG: ${file} に ${E2E_LOGIN_ROUTE} がある`);
  if (markerFiles.length > 0 || googleMarkerFiles.length > 0 || routeFiles.length > 0) process.exit(1);
  console.log(`OK: 目印の値も Google の偽物の目印の値も ${E2E_LOGIN_ROUTE} も無い（${files.length} 個のファイルを探した）`);
}
