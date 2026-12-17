// Gemini の答えの検査（specs/010-oji-consult の contracts/gemini.md の 3・4、research.md R-06、FR-017・FR-018）。
// - 応答の本文から答えの文を取り出し（finishReason が STOP のときだけ）、JSON として読む（readGeminiJson）
// - 決めた形（zod の strict）と長さを確かめ、合わないもの・リンクや HTML の印・制御文字を含むもの・載っていない店の番号は捨てる。
//   合わなければ失敗（null）。呼び直さない（費用と時間を守る）
// - 長さはコードポイントの数で数える（絵文字1つで1字。サロゲートの組を2字に数えない）。前後の空白は切ってから数える
import { z } from "zod";

/** 質問（first・next）の答え。next では greeting は null */
export type OjiQuestionOutput = { greeting: string | null; question: string; choices: string[] };
/** おすすめ（recommend）の答え。picks は載っている店の番号だけ（1〜3 店、重ならない） */
export type OjiRecommendOutput = { intro: string; picks: { id: number; reason: string }[] };

/** 文の長さの上限（コードポイント） */
const GREETING_MAX = 120;
const QUESTION_MAX = 80;
const CHOICE_MAX = 30;
const INTRO_MAX = 120;
const REASON_MAX = 60;

/**
 * どの文にも入れてはいけないもの: リンクの印（http・www.）、HTML の印（< >）、制御文字、書く向きの上書き・埋め込み・隔離の文字
 * （U+202A〜U+202E・U+2066〜U+2069。見た目の並びを入れ替えて、読み手を欺けるため）。ゼロ幅接合子（U+200D）は絵文字の組み合わせに使うので止めない
 */
const FORBIDDEN = /http|www\.|[<>]|\p{Cc}|[\u202A-\u202E\u2066-\u2069]/iu;
/** 選択肢に入れてはいけない絵文字（oji-voice.md の「選択肢と店名には絵文字を入れない」） */
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;

const codePoints = (text: string): number => Array.from(text).length;

/** 前後の空白を切り、1〜max 字（コードポイント）で、禁じたものを含まない文 */
function text(max: number) {
  return z
    .string()
    .transform((value) => value.trim())
    .refine((value) => codePoints(value) >= 1 && codePoints(value) <= max && !FORBIDDEN.test(value));
}

const choicesSchema = z
  .array(text(CHOICE_MAX).refine((value) => !PICTOGRAPHIC.test(value)))
  .min(2)
  .max(5)
  .refine((choices) => new Set(choices).size === choices.length);

const firstSchema = z.strictObject({ greeting: text(GREETING_MAX), question: text(QUESTION_MAX), choices: choicesSchema });
const nextSchema = z.strictObject({ question: text(QUESTION_MAX), choices: choicesSchema });

const recommendSchema = z.strictObject({
  intro: text(INTRO_MAX),
  picks: z
    .array(z.strictObject({ id: z.int(), reason: text(REASON_MAX) }))
    .min(1)
    .max(3),
});

/** 応答の本文（JSON を読んだもの）の形のうち、ここで使うところ */
const responseSchema = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.string().optional(),
        content: z
          .object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })).optional() })
          .optional(),
      }),
    )
    .min(1),
});

/**
 * 応答の本文から、答えの JSON を取り出す。1つ目の候補の finishReason が STOP で、考えた分でない部分の文が JSON として読めるときだけ ok。
 * 候補が無い・STOP でない（MAX_TOKENS など）・文が無い・JSON でないときは失敗
 */
export function readGeminiJson(responseBody: unknown): { ok: true; value: unknown } | { ok: false } {
  const parsed = responseSchema.safeParse(responseBody);
  if (!parsed.success) return { ok: false };
  const candidate = parsed.data.candidates[0]!;
  if (candidate.finishReason !== "STOP") return { ok: false };
  const answer = (candidate.content?.parts ?? [])
    .filter((part) => part.thought !== true)
    .map((part) => part.text ?? "")
    .join("");
  if (answer.trim() === "") return { ok: false };
  try {
    return { ok: true, value: JSON.parse(answer) };
  } catch {
    return { ok: false };
  }
}

/** 質問の答えを確かめる。first はあいさつが要り、next はあいさつを受けない（あれば失敗） */
export function parseQuestionOutput(value: unknown, step: "first" | "next"): OjiQuestionOutput | null {
  if (step === "first") {
    const parsed = firstSchema.safeParse(value);
    return parsed.success ? { greeting: parsed.data.greeting, question: parsed.data.question, choices: parsed.data.choices } : null;
  }
  const parsed = nextSchema.safeParse(value);
  return parsed.success ? { greeting: null, question: parsed.data.question, choices: parsed.data.choices } : null;
}

/**
 * おすすめの答えを確かめる。載っていない店の番号と、重なった番号（後のもの）は捨てる。1店も残らなければ失敗。
 * listedIds は、Gemini に渡した載っている店の番号
 */
export function parseRecommendOutput(value: unknown, listedIds: ReadonlySet<number>): OjiRecommendOutput | null {
  const parsed = recommendSchema.safeParse(value);
  if (!parsed.success) return null;
  const seen = new Set<number>();
  const picks: OjiRecommendOutput["picks"] = [];
  for (const pick of parsed.data.picks) {
    if (!listedIds.has(pick.id) || seen.has(pick.id)) continue;
    seen.add(pick.id);
    picks.push({ id: pick.id, reason: pick.reason });
  }
  if (picks.length === 0) return null;
  return { intro: parsed.data.intro, picks };
}
