// 検索用のベクトルの縮め方と元の文（specs/025-oji-rag の research.md S-04・R-05、contracts/gemini.md の 1、data-model の 1・5）。
// 純粋な関数だけ（ハッシュは Web Crypto の SHA-256）。Worker と Node（取り込みの scripts）の両方で使う。外の部品を読み込まない。
// - 768 個の値を、1行の最大の絶対値で −127〜127 の整数に縮め、倍率（元の値 = 縮めた値 × scale）と一緒に保存する
// - 保存の形は 8 ビットの値の並びの base64（768 バイト → 1,024 文字）
// - 元の文の形は Gemini の埋め込みの文書の書き方（質問は task の前置き、店とクチコミは title と text）。空の項目は入れない

/** 埋め込みのモデル（S-04） */
export const OJI_EMBEDDING_MODEL = "gemini-embedding-2";
/** 埋め込みの次元（S-04。outputDimensionality） */
export const OJI_EMBEDDING_DIMENSIONS = 768;

/** 縮めた1行 */
export type QuantizedVector = { values: Int8Array; scale: number };

/** 768 個の値を 8 ビットに縮める。全部が 0（か数でない）なら、値は全部 0・倍率 0 */
export function quantize(values: ArrayLike<number>): QuantizedVector {
  let maxAbs = 0;
  for (let i = 0; i < values.length; i += 1) {
    const value = values[i] ?? 0;
    if (Number.isFinite(value)) maxAbs = Math.max(maxAbs, Math.abs(value));
  }
  const out = new Int8Array(values.length);
  if (maxAbs === 0) return { values: out, scale: 0 };
  const scale = maxAbs / 127;
  for (let i = 0; i < values.length; i += 1) {
    const value = values[i] ?? 0;
    const q = Number.isFinite(value) ? Math.round(value / scale) : 0;
    out[i] = Math.max(-127, Math.min(127, q));
  }
  return { values: out, scale };
}

/** 縮めた値を base64 の文字にする（保存の形） */
export function encodeVector(values: Int8Array): string {
  let binary = "";
  for (let i = 0; i < values.length; i += 1) binary += String.fromCharCode((values[i] ?? 0) & 0xff);
  return btoa(binary);
}

/** base64 の文字を、縮めた値に戻す。形が合わない（base64 でない・次元が違う）ときは null */
export function decodeVector(text: string, dimensions: number = OJI_EMBEDDING_DIMENSIONS): Int8Array | null {
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    return null;
  }
  if (binary.length !== dimensions) return null;
  const out = new Int8Array(dimensions);
  for (let i = 0; i < dimensions; i += 1) {
    const byte = binary.charCodeAt(i);
    out[i] = byte > 127 ? byte - 256 : byte;
  }
  return out;
}

/** 縮めた行と、縮めていない質問のベクトルの内積（元の値に戻した近さ。gemini-embedding-2 の値は長さ 1 にそろっている前提） */
export function dotQuantized(row: Int8Array, scale: number, query: ArrayLike<number>): number {
  let sum = 0;
  const length = Math.min(row.length, query.length);
  for (let i = 0; i < length; i += 1) sum += (row[i] ?? 0) * (query[i] ?? 0);
  return sum * scale;
}

// ---- 元の文（contracts/gemini.md の 1） ----

/** 店の元の文（店名・紹介・タグ。空の項目は入れない） */
export function shopSourceText(shop: { name: string; description: string | null; tags: readonly string[] }): string {
  const name = shop.name.trim();
  const description = (shop.description ?? "").trim();
  const tags = shop.tags.map((tag) => tag.trim()).filter((tag) => tag !== "");
  const parts: string[] = [];
  if (description !== "") parts.push(description);
  if (tags.length > 0) parts.push(`タグ: ${tags.join("、")}`);
  return parts.length > 0 ? `title: ${name} | text: ${parts.join(" ")}` : `title: ${name} | text: ${name}`;
}

/** クチコミの元の文（店名・本文。書いた人の名前・日付・ユーザーの番号は入れない） */
export function reviewSourceText(shopName: string, body: string): string {
  return `title: ${shopName.trim()} | text: ${body.trim()}`;
}

/** 質問の元の文（今の質問＋同じ相談の前の質問〈新しい順〉。R-04） */
export function queryText(question: string, previousNewestFirst: readonly string[] = []): string {
  const parts = [question, ...previousNewestFirst].map((part) => part.trim()).filter((part) => part !== "");
  return `task: search result | query: ${parts.join(" ")}`;
}

/** 元の文とモデル名と次元から作る SHA-256（16進）。変わったら作り直す印 */
export async function sourceHash(
  text: string,
  model: string = OJI_EMBEDDING_MODEL,
  dimensions: number = OJI_EMBEDDING_DIMENSIONS,
): Promise<string> {
  const data = new TextEncoder().encode(`${model}\u0000${dimensions}\u0000${text}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
