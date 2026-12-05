// 配色のコントラスト（specs/001-foundation/research.md R-13、FR-005・FR-035）。
// app/app.css の CSS 変数（OKLCH）を読んで sRGB に直し、ライトとダークのそれぞれで、使う文字と地の組のコントラスト比を確かめる。
// 写真の上の半透明の地は、写真が真っ白と真っ黒の両方の場合で確かめる（axe は写真の上の文字を判定できないため）。
// 依存を足さないよう、色の変換の式（CSS Color 4 の OKLCH → OKLab → 線形 sRGB）はこのファイルに書く。

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(fileURLToPath(new URL("../../app/app.css", import.meta.url)), "utf8");

// ---- CSS を読む ----

/** `from` の後の最初の { … } の中身と、閉じ括弧の次の位置を返す（入れ子の括弧を数える） */
function blockAfter(source: string, from: number): { body: string; end: number } {
  const open = source.indexOf("{", from);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0) return { body: source.slice(open + 1, i), end: i + 1 };
  }
  throw new Error("括弧が閉じていない");
}

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** 一番外側の `:root { … }`（ライト）と、`@media (prefers-color-scheme: dark)` の中の `:root { … }`（ダーク） */
function paletteBlocks(source: string): { light: string; dark: string } {
  const css = withoutComments(source);
  const media = css.search(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root/);
  if (media < 0) throw new Error("app.css に @media (prefers-color-scheme: dark) { :root { … } } が無い");
  const darkMedia = blockAfter(css, media);
  const dark = blockAfter(darkMedia.body, darkMedia.body.indexOf(":root")).body;
  const outside = css.slice(0, media) + css.slice(darkMedia.end);
  const lightAt = outside.search(/(^|\n)\s*:root\s*\{/);
  if (lightAt < 0) throw new Error("app.css に :root { … } が無い");
  return { light: blockAfter(outside, lightAt).body, dark };
}

function variables(block: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const match of block.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) result.set(match[1]!, match[2]!.trim());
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
});

// ---- 使う文字と地の組（R-13） ----

type Ground = { kind: "var"; name: string } | { kind: "over"; name: string; photo: "white" | "black" };

interface Pair {
  label: string;
  text: string;
  ground: Ground;
  /** 大きな文字（18pt 以上か、太字の 14pt 以上）だけに使う組は 3:1 */
  largeOnly?: boolean;
}

const on = (name: string): Ground => ({ kind: "var", name });

const PAIRS: Pair[] = [
  { label: "本文", text: "foreground", ground: on("background") },
  { label: "カード", text: "card-foreground", ground: on("card") },
  { label: "浮き出る枠", text: "popover-foreground", ground: on("popover") },
  { label: "主なボタン", text: "primary-foreground", ground: on("primary") },
  { label: "副のボタン", text: "secondary-foreground", ground: on("secondary") },
  { label: "強調の地", text: "accent-foreground", ground: on("accent") },
  { label: "補足の文字（地）", text: "muted-foreground", ground: on("background") },
  { label: "補足の文字（薄い地）", text: "muted-foreground", ground: on("muted") },
  { label: "リンクの文字", text: "primary", ground: on("background") },
  { label: "フラッシュ（成功）", text: "flash-success-foreground", ground: on("flash-success") },
  { label: "フラッシュ（失敗）", text: "flash-danger-foreground", ground: on("flash-danger") },
  { label: "フラッシュ（通知）", text: "flash-notice-foreground", ground: on("flash-notice") },
  { label: "フラッシュ（警告）", text: "flash-alert-foreground", ground: on("flash-alert") },
  // 写真の上の文字（トップの見出し・説明・カード、問い合わせの枠）: 半透明の地を写真の上に重ねる
  ...(["white", "black"] as const).map((photo): Pair => ({
    label: `写真の上の文字（${photo === "white" ? "白" : "黒"}い写真）`,
    text: "photo-foreground",
    ground: { kind: "over", name: "photo-scrim", photo },
  })),
  // ヘッダー（背景の 90% の地）: トップでは写真の上に重なる
  ...(["white", "black"] as const).map((photo): Pair => ({
    label: `ヘッダー（${photo === "white" ? "白" : "黒"}い写真の上）`,
    text: "foreground",
    ground: { kind: "over", name: "header-background", photo },
  })),
];

const palettes = paletteBlocks(CSS);

const lightVars = variables(palettes.light);
// ダークの :root は、書き換える変数だけを持つ（ほかはライトの値を引き継ぐ。CSS と同じ）
const darkVars = new Map([...lightVars, ...variables(palettes.dark)]);

describe.each([
  ["ライト", lightVars],
  ["ダーク", darkVars],
] as const)("%s", (_scheme, vars) => {
  const color = (name: string) => {
    const value = vars.get(name);
    if (!value) throw new Error(`--${name} が無い`);
    return parseOklch(value);
  };

  it.each(PAIRS)("$label: --$text が地に対して 4.5:1 以上（大きな文字だけなら 3:1）", (pair) => {
    const ground =
      pair.ground.kind === "var"
        ? color(pair.ground.name)
        : over(color(pair.ground.name), pair.ground.photo === "white" ? WHITE : BLACK);
    const ratio = contrast(color(pair.text), ground);
    expect(ratio, `${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(pair.largeOnly ? 3 : 4.5);
  });

  // 写真の上のフォーカスの輪（トップのカード）: 明るい輪を暗い輪で挟む二色の輪（WCAG 2.1 の 2.4.7・1.4.11、技法 C40）。
  // 2色の間が 9:1 以上なら、写真がどんな色でも、どちらかの輪が写真に対して 3:1 以上になる
  it("写真の上のフォーカスの輪: --photo-focus と --photo-focus-shadow の間が 9:1 以上", () => {
    const ratio = contrast(color("photo-focus"), color("photo-focus-shadow"));
    expect(ratio, `${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(9);
  });
});
