// 配色のコントラスト（specs/009-design-refresh の data-model.md の 1、research.md R-01、FR-003、tasks.md T002。始まりは specs/001-foundation の research.md R-13）。
// 配色は暗い側の1組だけ（C-029）。app/app.css の一番外側の `:root` の CSS 変数（16進か OKLCH）を読んで sRGB に直し、
// docs/design.md の 1 のテーブルの「比」の列にある組を全部確かめる（文字は 4.5:1、操作の部品の枠とフォーカスの輪は 3:1。飾りの線〈--border〉は確かめない）。
// 写真の上の半透明の地は、写真が真っ白と真っ黒の両方の場合で確かめる（axe は写真の上の文字を判定できないため）。
// あわせて、app/ に `dark:` の class と `@custom-variant dark` が無いことを確かめる（R-01。残すと OS がライトの設定のときに色が変わる）。
// 依存を足さないよう、色の変換の式（CSS Color 4 の OKLCH → OKLab → 線形 sRGB）と CSS の読み方はこのファイルに書く。

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CSS = readFileSync(join(ROOT, "app/app.css"), "utf8");

// ---- CSS を読む ----

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "");
}

/**
 * 一番外側（@media などの中ではない）の `:root { … }` の中身を、書いた順に全部返す。
 * `@media (min-width: …) { :root { … } }` のような中の `:root` は読まない（幅で替わる --nav-offset などは配色ではない）。
 */
function topLevelRootBlocks(source: string): string[] {
  const css = withoutComments(source);
  const blocks: string[] = [];
  let depth = 0;
  let preludeStart = 0;
  let bodyStart = -1;
  let capturing = false;
  for (let i = 0; i < css.length; i++) {
    const char = css[i];
    if (char === "{") {
      if (depth === 0) {
        capturing = css.slice(preludeStart, i).trim() === ":root";
        bodyStart = i + 1;
      }
      depth++;
    } else if (char === "}") {
      depth--;
      if (depth === 0) {
        if (capturing) blocks.push(css.slice(bodyStart, i));
        capturing = false;
        preludeStart = i + 1;
      }
    } else if (char === ";" && depth === 0) {
      // `@import "…";` などの文
      preludeStart = i + 1;
    }
  }
  return blocks;
}

function variables(blocks: string[]): Map<string, string> {
  const result = new Map<string, string>();
  for (const block of blocks) {
    for (const match of block.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) result.set(match[1]!, match[2]!.trim());
  }
  return result;
}

// ---- 色の変換（CSS Color 4） ----

interface Rgba {
  /** ガンマ補正済みの sRGB（0〜1。色域の外は切り詰める） */
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseOklch(value: string): Rgba {
  const m = value.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/);
  if (!m) throw new Error(`oklch() として読めない: ${value}`);
  const L = Number(m[1]) / (m[2] ? 100 : 1);
  const C = Number(m[3]);
  const h = (Number(m[4]) * Math.PI) / 180;
  const alpha = m[5] === undefined ? 1 : Number(m[5]) / (m[6] ? 100 : 1);
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
  ].map((c) => Math.min(1, Math.max(0, c)));
  const [r, g, bl] = linear.map(encode) as [number, number, number];
  return { r, g, b: bl, a: alpha };
}

/** 16進（#rgb・#rgba・#rrggbb・#rrggbbaa）。design.md の値はこの形で書く */
function parseHex(value: string): Rgba {
  const m = value.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (!m) throw new Error(`16進の色として読めない: ${value}`);
  const digits = m[1]!.length <= 4 ? [...m[1]!].map((d) => d + d).join("") : m[1]!;
  const channel = (at: number) => parseInt(digits.slice(at, at + 2), 16) / 255;
  return { r: channel(0), g: channel(2), b: channel(4), a: digits.length === 8 ? channel(6) : 1 };
}

function parseColor(value: string): Rgba {
  return value.startsWith("#") ? parseHex(value) : parseOklch(value);
}

const encode = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const decode = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** 半透明の色を、下の不透明な色の上に重ねる（ブラウザと同じく、ガンマ補正済みの sRGB で混ぜる） */
function over(top: Rgba, bottom: Rgba): Rgba {
  const mix = (t: number, u: number) => t * top.a + u * (1 - top.a);
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 };
}

function luminance(c: Rgba): number {
  return 0.2126 * decode(c.r) + 0.7152 * decode(c.g) + 0.0722 * decode(c.b);
}

function contrast(text: Rgba, ground: Rgba): number {
  if (ground.a !== 1) throw new Error("地は不透明であること");
  const t = text.a === 1 ? text : over(text, ground);
  const [hi, lo] = [luminance(t), luminance(ground)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const WHITE: Rgba = { r: 1, g: 1, b: 1, a: 1 };
const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };

// ---- 式そのものの確かめ ----

describe("色の変換の式", () => {
  it("oklch(1 0 0) は白、oklch(0 0 0) は黒", () => {
    expect(luminance(parseOklch("oklch(1 0 0)"))).toBeCloseTo(1, 3);
    expect(luminance(parseOklch("oklch(0 0 0)"))).toBeCloseTo(0, 6);
  });

  it("白と黒のコントラスト比は 21:1", () => {
    expect(contrast(WHITE, BLACK)).toBeCloseTo(21, 5);
  });

  it("oklch(0.6279 0.2577 29.23) はほぼ純粋な赤（#ff0000）", () => {
    const red = parseOklch("oklch(0.6279 0.2577 29.23)");
    expect(red.r).toBeCloseTo(1, 2);
    expect(red.g).toBeCloseTo(0, 2);
    expect(red.b).toBeCloseTo(0, 2);
  });

  it("50% の黒を白に重ねると、sRGB で中間の灰色", () => {
    expect(over({ ...BLACK, a: 0.5 }, WHITE).r).toBeCloseTo(0.5, 6);
  });

  it("16進: #fff・#ffffff は白、#000・#000000 は黒、#ff0000 は赤", () => {
    expect(parseHex("#fff")).toEqual(WHITE);
    expect(parseHex("#FFFFFF")).toEqual(WHITE);
    expect(parseHex("#000")).toEqual(BLACK);
    expect(parseHex("#000000")).toEqual(BLACK);
    expect(parseHex("#ff0000")).toEqual({ r: 1, g: 0, b: 0, a: 1 });
  });

  it("16進: 8桁と4桁は、最後の2桁（1桁）がアルファ", () => {
    expect(parseHex("#00000080").a).toBeCloseTo(128 / 255, 6);
    expect(parseHex("#0008").a).toBeCloseTo(136 / 255, 6);
  });

  it("16進: docs/design.md の 1 の文字（#eef1f8）と地（#07091a）は 17.5:1", () => {
    expect(contrast(parseHex("#eef1f8"), parseHex("#07091a"))).toBeCloseTo(17.5, 1);
  });
});

// ---- 使う文字と地の組（docs/design.md の 1 のテーブルの「比」の列） ----

type Ground = { kind: "var"; name: string } | { kind: "over"; name: string; photo: "white" | "black" };

interface Pair {
  label: string;
  /** 前に置く色（文字・枠・輪） */
  text: string;
  ground: Ground;
  /** 文字は 4.5:1、操作の部品の枠とフォーカスの輪は 3:1（WCAG 1.4.3・1.4.11） */
  minimum: 4.5 | 3;
}

const on = (name: string): Ground => ({ kind: "var", name });

/** 地（--background）・カード（--card）・入力欄の地（--input-surface）の、どれの上に置くか */
const GROUNDS = { 地: "background", カード: "card", 入力欄の地: "input-surface" } as const;
type GroundName = keyof typeof GROUNDS;

function onEach(label: string, text: string, grounds: GroundName[], minimum: 4.5 | 3): Pair[] {
  return grounds.map((ground) => ({ label: `${label}（${ground}）`, text, ground: on(GROUNDS[ground]), minimum }));
}

const PAIRS: Pair[] = [
  // 文字（4.5:1）。地／カードの列と、テーブルの下の「入力欄の地（#11162e）の上」の行
  ...onEach("文字", "foreground", ["地", "カード", "入力欄の地"], 4.5),
  ...onEach("弱い文字", "muted-foreground", ["地", "カード", "入力欄の地"], 4.5),
  // 書くシート（--card の地）のラジオの丸（accent-color: var(--primary)。部品の見分けで 3:1）も、この「差し色（カード）」の組（4.5:1）で確かめる
  // （F23。specs/023-izakaya-reviews の contracts/screens.md の 5、tasks.md T032）
  ...onEach("差し色（シアン）", "primary", ["地", "カード", "入力欄の地"], 4.5),
  ...onEach("差し色の明るい側", "primary-strong", ["地", "カード"], 4.5),
  { label: "主なボタンの文字（シアンの上）", text: "primary-foreground", ground: on("primary"), minimum: 4.5 },
  ...onEach("アクセント（桃）", "accent-neon", ["地", "カード", "入力欄の地"], 4.5),
  ...onEach("失敗", "destructive", ["地", "カード"], 4.5),
  { label: "カードの文字", text: "card-foreground", ground: on("card"), minimum: 4.5 },
  { label: "浮かぶ枠の文字", text: "popover-foreground", ground: on("popover"), minimum: 4.5 },
  { label: "弱い地の上の弱い文字", text: "muted-foreground", ground: on("muted"), minimum: 4.5 },
  // クチコミの「自分」の印（F23。specs/023-izakaya-reviews の contracts/screens.md の 6、tasks.md T041）も、この組（--secondary の地の --secondary-foreground）で確かめる
  { label: "タグの文字（タグの地の上）", text: "secondary-foreground", ground: on("secondary"), minimum: 4.5 },
  { label: "押す前の文字（shadcn の --accent の上）", text: "accent-foreground", ground: on("accent"), minimum: 4.5 },
  // 副と削除のボタンの暗い塗り（F22。specs/022-header-buttons の FR-012、research.md R-03）。押したハートの桃も同じ地の上
  { label: "副のボタンの文字（ボタンの地の上）", text: "foreground", ground: on("button-surface"), minimum: 4.5 },
  { label: "削除のボタンの文字（ボタンの地の上）", text: "destructive", ground: on("button-surface"), minimum: 4.5 },
  { label: "押したハート（ボタンの地の上）", text: "accent-neon", ground: on("button-surface"), minimum: 4.5 },
  // 詳細の丸いボタンの列の丸の中のアイコン（F23。specs/023-izakaya-reviews の contracts/screens.md の 2、tasks.md T012a。X2）。部品の見分けなので 3:1
  { label: "丸いボタンのアイコン（ボタンの地の上）", text: "primary", ground: on("button-surface"), minimum: 3 },
  // 言語の切り替えの今の言語の側（F22。R-02）
  { label: "今の言語（タグの地の上）", text: "primary-strong", ground: on("secondary"), minimum: 4.5 },
  // 操作の部品の枠とフォーカスの輪（3:1）
  ...onEach("操作の部品の枠", "input", ["地", "カード", "入力欄の地"], 3),
  ...onEach("フォーカスの輪", "ring", ["地", "カード", "入力欄の地"], 3),
  // フラッシュと画面の下の帯（F7）の4種類（テーブルの下の決まり。4.5:1 以上）
  { label: "フラッシュ（成功）", text: "flash-success-foreground", ground: on("flash-success"), minimum: 4.5 },
  { label: "フラッシュ（失敗）", text: "flash-danger-foreground", ground: on("flash-danger"), minimum: 4.5 },
  { label: "フラッシュ（通知）", text: "flash-notice-foreground", ground: on("flash-notice"), minimum: 4.5 },
  { label: "フラッシュ（警告）", text: "flash-alert-foreground", ground: on("flash-alert"), minimum: 4.5 },
  // 写真の上の文字（トップの入口の写真のカード〈T049〉、問い合わせ・ログイン・マイページ・名前の編集の枠）: 半透明の地を写真の上に重ねる（今のテストのまま）
  ...(["white", "black"] as const).map(
    (photo): Pair => ({
      label: `写真の上の文字（${photo === "white" ? "白" : "黒"}い写真）`,
      text: "photo-foreground",
      ground: { kind: "over", name: "photo-scrim", photo },
      minimum: 4.5,
    }),
  ),
  // ヘッダー（半透明の地）: トップでは写真の上に重なる（今のテストのまま）
  ...(["white", "black"] as const).map(
    (photo): Pair => ({
      label: `ヘッダー（${photo === "white" ? "白" : "黒"}い写真の上）`,
      text: "foreground",
      ground: { kind: "over", name: "header-background", photo },
      minimum: 4.5,
    }),
  ),
  // ヘッダーの看板（F22。明るい側のシアン）: トップでは写真の上に重なる
  ...(["white", "black"] as const).map(
    (photo): Pair => ({
      label: `ヘッダーの看板（${photo === "white" ? "白" : "黒"}い写真の上）`,
      text: "primary-strong",
      ground: { kind: "over", name: "header-background", photo },
      minimum: 4.5,
    }),
  ),
];

const vars = variables(topLevelRootBlocks(CSS));

/** 変数の値を色にする（`var(--x)` は、その変数の値をたどる） */
function color(name: string, seen: string[] = []): Rgba {
  const value = vars.get(name);
  if (value === undefined) throw new Error(`app.css の :root に --${name} が無い`);
  const reference = value.match(/^var\(\s*--([a-z0-9-]+)\s*\)$/);
  if (reference) {
    if (seen.includes(name)) throw new Error(`--${name} の参照が輪になっている`);
    return color(reference[1]!, [...seen, name]);
  }
  return parseColor(value);
}

describe("暗い配色（app/app.css の :root）", () => {
  it.each(PAIRS)("$label: --$text が地に対して $minimum:1 以上", (pair) => {
    const ground =
      pair.ground.kind === "var"
        ? color(pair.ground.name)
        : over(color(pair.ground.name), pair.ground.photo === "white" ? WHITE : BLACK);
    const ratio = contrast(color(pair.text), ground);
    expect(ratio, `${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(pair.minimum);
  });

  // 写真の上のフォーカスの輪（F1〜F8 のトップのカード。F9 からは base の層の輪を使い、変数だけ残す）: 明るい輪を暗い輪で挟む二色の輪（WCAG 2.1 の 2.4.7・1.4.11、技法 C40）。
  // 2色の間が 9:1 以上なら、写真がどんな色でも、どちらかの輪が写真に対して 3:1 以上になる（今のテストのまま）
  it("写真の上のフォーカスの輪: --photo-focus と --photo-focus-shadow の間が 9:1 以上", () => {
    const ratio = contrast(color("photo-focus"), color("photo-focus-shadow"));
    expect(ratio, `${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(9);
  });
});

// ---- `dark:` の class と `@custom-variant dark` が無い（R-01） ----

/** app/ の下の .tsx・.ts・.css */
function sourceFiles(dir: string): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...sourceFiles(path));
    else if (/\.(tsx|ts|css)$/.test(entry.name)) result.push(path);
  }
  return result;
}

/** 説明の文（ブロックの説明と、行の頭からの `//`）を除く。説明の中に `dark:` と書いても誤りにしない（行の数は変えない） */
function withoutCodeComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, "")).replace(/^\s*\/\/.*$/gm, "");
}

/** 見つかった所（ファイル:行: 行の中身） */
function findInApp(pattern: RegExp): string[] {
  const found: string[] = [];
  for (const file of sourceFiles(join(ROOT, "app"))) {
    const lines = withoutCodeComments(readFileSync(file, "utf8")).split("\n");
    lines.forEach((line, index) => {
      if (pattern.test(line)) found.push(`${relative(ROOT, file)}:${index + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  return found;
}

describe("暗い配色だけ（R-01）: OS の設定で替わる書き方を app/ に残さない", () => {
  it("`dark:` の class（`md:dark:` のような重ねも）が無い", () => {
    // 語の途中（`-dark:` など）は数えない
    expect(findInApp(/(?<![\w-])dark:/)).toEqual([]);
  });

  it("`@custom-variant dark` が無い", () => {
    expect(findInApp(/@custom-variant\s+dark\b/)).toEqual([]);
  });
});
