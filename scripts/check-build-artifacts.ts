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
//
// F10（specs/010-oji-consult の contracts/gemini.md の 5、tasks.md T018）で、次を足す。
// - Gemini の差し替え（app/lib/oji/gemini-client.e2e.server.ts）の目印の値: 既定では、どのファイル（`.map` を含む）にも無ければ 0。--expect-present では、どこかに無ければ 1。
//   値は app/lib/oji/gemini-client.e2e.server.ts の同じ値と、文字のまま合わせる（同じテストが2つの値の一致を確かめる）。
//   F11（specs/011-oji-variety の data-model.md の 6）: 相談の始めに選ぶものの差し替え（app/lib/oji/variety.e2e.server.ts）も同じ値を持つので、
//   staging・本番のビルドに入っていないことも、この検査で確かめる（同じテストが3つの値の一致を確かめる）
// - ブラウザ向けの出力（出力の下の client/）: `generativelanguage.googleapis.com` と `GEMINI_API_KEY` の名前が、どのファイル（`.map` を含む）にも無いこと。両方の向きで確かめる
// - --expect-present では、サーバーの出力（出力の下の server/）の `.map` 以外のファイルに `generativelanguage.googleapis.com` が無いこと
//   （E2E のビルドに本物の呼び出しのモジュールが入っていないことの確かめ。`.map` を除くのは、`__e2e/login` と同じく、コメントを含むソースが入るため）。
//   既定のビルドのサーバーの出力には、本物の呼び出しがあってよい。キーの名前は、差し替えも設定を受けるので、サーバーの出力にあってよい
// - F11（specs/011-oji-variety の data-model.md の 6、tasks.md T021）: --expect-present では、サーバーの出力の `.map` 以外のファイルに、本物の
//   相談の始めに選ぶもの（app/lib/oji/variety.ts の planVariety。乱数で選ぶ）だけにある文が無いこと（E2E のビルドに本物の選び方が入っていないことの確かめ）。
//   文は planVariety が投げる失敗の文で、variety.ts の同じ文と文字のまま合わせる（scripts/test/check-build-artifacts.test.ts が、variety.ts にあり
//   variety.e2e.server.ts に無いことを確かめる）。既定のビルドのサーバーの出力には、本物の選び方があってよい
//
// F13（specs/013-izakaya-list-random の research.md S-01、tasks.md T023）: E2E のビルドだけの一覧の決まった種（wrangler.jsonc の e2e の vars
// `LIST_SEED_FOR_TEST`）が、設定（`.json`）に値として入っていないこと。既定では、どの `.json` にも `"LIST_SEED_FOR_TEST":` が無ければ 0。
// --expect-present では、どこかの `.json` に無ければ 1。コードは名前を読む（APP_ENV が e2e のときだけ使う）ので、名前だけは既定のビルドにもあってよい

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const E2E_TEST_LOGIN_MARKER = "e2e-test-login-marker-f479742e20e8901a";
const FAKE_GOOGLE_MAPS_MARKER = "E2E_FAKE_GOOGLE_MAPS";
const E2E_LOGIN_ROUTE = "__e2e/login";
const OJI_GEMINI_E2E_STUB_MARKER = "__oji_gemini_e2e_stub__";
const GEMINI_HOST = "generativelanguage.googleapis.com";
const GEMINI_KEY_NAME = "GEMINI_API_KEY";
const OJI_REAL_VARIETY_TEXT = "1問目の題材を選べない";
/** 設定の vars に、E2E の決まった種が値として入っている形（F13） */
const LIST_SEED_VAR_PATTERN = /"LIST_SEED_FOR_TEST"\s*:/;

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
const ojiMarkerFiles: string[] = [];
/** ブラウザ向けの出力にある Gemini の参照（ファイルの名前と、どの文字列か） */
const clientGeminiFiles: { file: string; what: string }[] = [];
/** サーバーの出力の .map 以外にある Gemini の宛先（--expect-present だけで使う） */
const serverGeminiHostFiles: string[] = [];
/** サーバーの出力の .map 以外にある、本物の相談の始めに選ぶものの文（--expect-present だけで使う） */
const serverRealVarietyFiles: string[] = [];
/** 設定（.json）に E2E の決まった種の値があるファイル（F13） */
const listSeedFiles: string[] = [];
for (const file of files) {
  if (!TEXT_EXTENSIONS.has(extname(file))) continue;
  const text = readFileSync(join(dir, file), "utf8");
  if (text.includes(E2E_TEST_LOGIN_MARKER)) markerFiles.push(file);
  if (text.includes(FAKE_GOOGLE_MAPS_MARKER)) googleMarkerFiles.push(file);
  if (extname(file) !== ".map" && text.includes(E2E_LOGIN_ROUTE)) routeFiles.push(file);
  if (text.includes(OJI_GEMINI_E2E_STUB_MARKER)) ojiMarkerFiles.push(file);
  if (file.startsWith("client/")) {
    if (text.includes(GEMINI_HOST)) clientGeminiFiles.push({ file, what: "Gemini の宛先" });
    if (text.includes(GEMINI_KEY_NAME)) clientGeminiFiles.push({ file, what: "Gemini のキーの名前" });
  }
  if (file.startsWith("server/") && extname(file) !== ".map" && text.includes(GEMINI_HOST)) serverGeminiHostFiles.push(file);
  if (file.startsWith("server/") && extname(file) !== ".map" && text.includes(OJI_REAL_VARIETY_TEXT)) serverRealVarietyFiles.push(file);
  if (extname(file) === ".json" && LIST_SEED_VAR_PATTERN.test(text)) listSeedFiles.push(file);
}

// ブラウザ向けの出力の Gemini の参照は、どちらの向きでも見る
for (const { file, what } of clientGeminiFiles) console.error(`NG: ${file} に ${what} がある（ブラウザ向けの出力）`);

if (expectPresent) {
  const missing: string[] = [];
  if (markerFiles.length === 0) missing.push("目印の値");
  if (googleMarkerFiles.length === 0) missing.push("Google の偽物の目印の値");
  if (routeFiles.length === 0) missing.push(E2E_LOGIN_ROUTE);
  if (ojiMarkerFiles.length === 0) missing.push("Gemini の差し替えの目印の値");
  if (listSeedFiles.length === 0) missing.push("一覧の決まった種の設定");
  if (missing.length > 0) console.error(`NG: E2E のビルドに、${missing.join(" と ")} が無い（${files.length} 個のファイルを探した）`);
  for (const file of serverGeminiHostFiles) console.error(`NG: ${file} に Gemini の宛先がある（E2E のビルドに本物の呼び出しが入っている）`);
  for (const file of serverRealVarietyFiles) console.error(`NG: ${file} に本物の相談の始めに選ぶものがある（E2E のビルドに乱数の選び方が入っている）`);
  if (missing.length > 0 || serverGeminiHostFiles.length > 0 || serverRealVarietyFiles.length > 0 || clientGeminiFiles.length > 0) process.exit(1);
  console.log(
    `OK: E2E のビルドに目印の値（${markerFiles.length} 個のファイル）・Google の偽物の目印の値（${googleMarkerFiles.length} 個のファイル）・${E2E_LOGIN_ROUTE}（${routeFiles.length} 個のファイル）・Gemini の差し替えの目印の値（${ojiMarkerFiles.length} 個のファイル）・一覧の決まった種の設定（${listSeedFiles.length} 個のファイル）があり、Gemini の宛先と本物の相談の始めに選ぶものが無い`,
  );
} else {
  for (const file of markerFiles) console.error(`NG: ${file} に目印の値がある`);
  for (const file of googleMarkerFiles) console.error(`NG: ${file} に Google の偽物の目印の値がある`);
  for (const file of routeFiles) console.error(`NG: ${file} に ${E2E_LOGIN_ROUTE} がある`);
  for (const file of ojiMarkerFiles) console.error(`NG: ${file} に Gemini の差し替えの目印の値がある`);
  for (const file of listSeedFiles) console.error(`NG: ${file} に一覧の決まった種の設定がある`);
  if (
    markerFiles.length > 0 ||
    googleMarkerFiles.length > 0 ||
    routeFiles.length > 0 ||
    ojiMarkerFiles.length > 0 ||
    listSeedFiles.length > 0 ||
    clientGeminiFiles.length > 0
  ) {
    process.exit(1);
  }
  console.log(
    `OK: 目印の値も Google の偽物の目印の値も ${E2E_LOGIN_ROUTE} も Gemini の差し替えの目印の値も、一覧の決まった種の設定も、ブラウザ向けの出力の Gemini の参照も無い（${files.length} 個のファイルを探した）`,
  );
}
