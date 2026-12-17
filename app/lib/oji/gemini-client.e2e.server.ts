// gemini-client.server.ts の E2E のビルドだけの代わり（specs/010-oji-consult の contracts/gemini.md の 5、data-model.md の 6、tasks.md T018）。
// vite.config.ts が、CLOUDFLARE_ENV が e2e のときだけ、~/lib/oji/gemini-client.server をこのファイルに替える。staging・本番・手元のビルドには入らない。
// - 外に通信しない（fetch を呼ばない）。キーを確かめない（e2e の vars にキーは無い）。本物と同じ名前の関数（callGemini）と定数を出す
// - 見てよいのは OjiPromptInput の全部（locale・step・questionNo・turns の答えの文・izakayas）だけ。ほかは見ない
// - 決まった答え: 言語に合わせたあいさつ・質問・選択肢。recommend では、渡された店のうち番号の小さい2店。決まったトークンの数
// - 1問目の選択肢に「失敗する」「遅れる」「形が崩れる」を含め、直前の答えがそれなら、それぞれ failed・待たずに timeout・検査に合わない答え（failed）にする
// - 目印の値は、実行時に使う（globalThis に置く。使わない値は、ビルドで縮めるときに消えうるため）。scripts/check-build-artifacts.ts の同じ値と、
//   文字のまま合わせる（共有のモジュールにしない。scripts/test/check-build-artifacts.test.ts が一致を確かめる）
// - 本物のモジュール（gemini-client.server.ts）から値を読み込まない（読み込むと、E2E のビルドに本物の呼び出しが入る）。型だけを読む
import type { GeminiCallResult, GeminiConfig, GeminiUsage } from "./gemini-client.server";
import { parseQuestionOutput } from "./output.server";
import type { OjiPromptInput } from "./prompt.server";

export type { GeminiCallResult, GeminiConfig, GeminiUsage, OjiGeminiOutput } from "./gemini-client.server";

const OJI_GEMINI_E2E_STUB_MARKER = "__oji_gemini_e2e_stub__";

/** 本物と同じ値（打ち切りのミリ秒）。差し替えは待たない */
export const GEMINI_TIMEOUT_MS = 8_000;

/** 決まったトークンの数 */
const STUB_USAGE: GeminiUsage = { inputTokens: 1_000, outputTokens: 100 };

/** 直前の答えで動きを変える選択肢（日本語と英語） */
const FAIL_ANSWERS = new Set(["失敗する", "Fail"]);
const DELAY_ANSWERS = new Set(["遅れる", "Delay"]);
const BROKEN_ANSWERS = new Set(["形が崩れる", "Break the format"]);

const TEXT = {
  ja: {
    greeting: "やあ、おぢだヨ😎🍺 さっき、どて焼き、食べてきたトコ😋",
    questions: { 1: "何人で、呑むのカナ⁉️😃", 2: "お腹は、どれくらい、空いてるカナ？🍢💦", 3: "お店の、雰囲気は、どうするカナ？🤔" },
    firstChoices: ["ひとり", "2〜3人", "失敗する", "遅れる", "形が崩れる"],
    choices: { 2: ["がっつり食べたい", "つまみ程度", "呑むだけ"], 3: ["静かなお店", "にぎやかなお店"] },
    intro: "それなら、この2軒が、いいと思うヨ😎👍",
    reasons: ["立ち呑みで、サクッと、いけるヨ😃", "つまみが、うまいんダ🍺🍺"],
  },
  en: {
    greeting: "Hey, it's Oji 😎🍺 Just had some doteyaki lol",
    questions: { 1: "How many of you are drinking? 😃", 2: "How hungry are you? 🍢", 3: "What kind of vibe do you want? 🤔" },
    firstChoices: ["Just me", "Two or three", "Fail", "Delay", "Break the format"],
    choices: { 2: ["Very hungry", "Just snacks", "Only drinks"], 3: ["Quiet", "Lively"] },
    intro: "Then these two should be good 😎👍",
    reasons: ["Quick standing bar, easy to drop in 😃", "The snacks are great 🍺"],
  },
} as const;

/** E2E の決まった答えを返す（外に通信しない） */
export async function callGemini(input: OjiPromptInput, _config: GeminiConfig): Promise<GeminiCallResult> {
  (globalThis as { __ojiGeminiE2eStub?: string }).__ojiGeminiE2eStub = OJI_GEMINI_E2E_STUB_MARKER;
  const text = TEXT[input.locale === "en" ? "en" : "ja"];
  const lastAnswer = input.turns.at(-1)?.answer ?? "";

  if (FAIL_ANSWERS.has(lastAnswer)) return { ok: false, reason: "failed", status: 500, usage: { inputTokens: 0, outputTokens: 0 } };
  if (DELAY_ANSWERS.has(lastAnswer)) return { ok: false, reason: "timeout", status: null, usage: { inputTokens: 0, outputTokens: 0 } };
  if (BROKEN_ANSWERS.has(lastAnswer)) {
    // 検査に合わない答え（あいさつのある next・選択肢が1つ）を、本物と同じ検査に通して失敗にする
    const broken = parseQuestionOutput({ greeting: text.greeting, question: "", choices: ["a"] }, "next");
    if (broken === null) return { ok: false, reason: "failed", status: 200, usage: STUB_USAGE };
  }

  if (input.step === "first") {
    return {
      ok: true,
      status: 200,
      output: { kind: "question", greeting: text.greeting, question: text.questions[1], choices: [...text.firstChoices] },
      usage: STUB_USAGE,
    };
  }
  if (input.step === "next") {
    const no = input.questionNo === 3 ? 3 : 2;
    return {
      ok: true,
      status: 200,
      output: { kind: "question", greeting: null, question: text.questions[no], choices: [...text.choices[no]] },
      usage: STUB_USAGE,
    };
  }

  const ids = [...new Set((input.izakayas ?? []).map((shop) => shop.id))].sort((a, b) => a - b).slice(0, 2);
  if (ids.length === 0) return { ok: false, reason: "failed", status: 200, usage: STUB_USAGE };
  return {
    ok: true,
    status: 200,
    output: { kind: "recommend", intro: text.intro, picks: ids.map((id, index) => ({ id, reason: text.reasons[index]! })) },
    usage: STUB_USAGE,
  };
}
