// 名前の決まり（specs/003-auth-mypage の data-model.md の 7 の users.name、research.md R-01・R-15、FR-002・FR-016、C-020）。
// 文字数は書記素（Intl.Segmenter）で数える。利用者が見る「1文字」と合い、家族の絵文字や結合文字を途中で切らない。
// 外の部品と Node の部品を読み込まない。入力欄に maxlength は付けない（ブラウザの maxlength は UTF-16 の数で、書記素と合わないため。上限はここで守る）。

/** 名前の上限（書記素の数） */
export const NAME_MAX_GRAPHEMES = 50;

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
 * 保存する値は入力どおり（前後の空白も含む。現行と同じ）で、その書記素の数が 50 を超えたら失敗（too_long）。
 */
export function validateNameUpdate(input: string): NameUpdateResult {
  if (input.trim() === "") return { ok: false, reason: "blank" };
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
