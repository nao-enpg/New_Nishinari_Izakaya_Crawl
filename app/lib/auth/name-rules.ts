// 名前の決まり（specs/003-auth-mypage の data-model.md の 7 の users.name、research.md R-01・R-15、FR-002・FR-016、C-020）。
// 文字数は書記素（Intl.Segmenter）で数える。利用者が見る「1文字」と合い、家族の絵文字や結合文字を途中で切らない。
// 書記素の上限のほかに、UTF-16 の長さの上限（NAME_MAX_CODE_UNITS）と、更新の本文の大きさの上限（NAME_FORM_MAX_BYTES）を持つ（R-15）。
// 外の部品と Node の部品を読み込まない。入力欄に maxlength は付けない（ブラウザの maxlength は UTF-16 の数で、書記素と合わないため。上限はここで守る）。

/** 名前の上限（書記素の数） */
export const NAME_MAX_GRAPHEMES = 50;

/**
 * 名前の上限（UTF-16 の長さ）。結合文字を重ねると、50 書記素のまま長さがいくらでも増えるので、書記素の数とは別に止める。
 * ふつうの名前（家族の絵文字 50 個でも 550）より十分に大きい値にしてある（R-15）
 */
export const NAME_MAX_CODE_UNITS = 1000;

/** 名前の更新の本文（フォームの値）の大きさの上限（バイト）。これを超える要求は、本文を読まずに断る（R-15） */
export const NAME_FORM_MAX_BYTES = 8192;

/**
 * 名前の更新の本文を、読む前に断れるか（申告された長さ。Content-Length の値、無ければ null）。
 * 数でない・上限を超える値は、読まずに断る（偽）。無いときは読んでよい（真）が、読むときに上限で止める（app/lib/read-limited-body.ts）。
 * 無いときに断らないのは、本番の経路でヘッダーが落ちても、名前の更新を壊さないため。
 */
export function isNameFormBodySizeAcceptable(contentLength: string | null): boolean {
  if (contentLength === null) return true;
  if (!/^\d+$/.test(contentLength)) return false;
  return Number(contentLength) <= NAME_FORM_MAX_BYTES;
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function graphemes(value: string): string[] {
  return Array.from(segmenter.segment(value), (part) => part.segment);
}

/** 書記素の数 */
export function countGraphemes(value: string): number {
  let count = 0;
  for (const _ of segmenter.segment(value)) count += 1;
  return count;
}

export type NameUpdateResult = { ok: true; name: string } | { ok: false; reason: "blank" | "too_long" };

/**
 * 名前の更新の検証。前後の空白を除いて空なら失敗（blank）。
 * 保存する値は入力どおり（前後の空白も含む。現行と同じ）で、UTF-16 の長さが 1000 を超えるか、書記素の数が 50 を超えたら失敗（too_long）。
 * 長さを先に見る（結合文字を重ねた長い値で、書記素の数え上げに時間を使わない）。
 */
export function validateNameUpdate(input: string): NameUpdateResult {
  if (input.trim() === "") return { ok: false, reason: "blank" };
  if (input.length > NAME_MAX_CODE_UNITS) return { ok: false, reason: "too_long" };
  if (countGraphemes(input) > NAME_MAX_GRAPHEMES) return { ok: false, reason: "too_long" };
  return { ok: true, name: input };
}

/**
 * Google の名前から、新しいユーザーの名前を作る。前後の空白を除き、空（や無い）なら null（名前が無い）。
 * 50 書記素を超えたら先頭の 50 書記素（書記素の途中で切らない）。
 */
export function nameFromGoogle(name: string | null | undefined): string | null {
  const trimmed = name?.trim() ?? "";
  if (trimmed === "") return null;
  const parts = graphemes(trimmed);
  return parts.length > NAME_MAX_GRAPHEMES ? parts.slice(0, NAME_MAX_GRAPHEMES).join("") : trimmed;
}
