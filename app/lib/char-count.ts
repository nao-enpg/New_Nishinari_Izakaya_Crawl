// 残りの文字数（specs/007-error-notices の data-model.md の 4、research.md R-09）。
// 数え方はサーバーの検証と同じ countGraphemes（書記素の数）。上限は呼ぶ側が今の定数（NAME_MAX_GRAPHEMES など）を渡す。
import { countGraphemes } from "~/lib/auth/name-rules";

/** count: 数、remaining: 上限 − 数（負にもなる）、over: 上限を超えた数（超えていなければ 0） */
export function charCount(value: string, max: number): { count: number; remaining: number; over: number } {
  const count = countGraphemes(value);
  return { count, remaining: max - count, over: Math.max(0, count - max) };
}
