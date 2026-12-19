// 相談を始める口（`POST /oji/consultations`。specs/010-oji-consult の contracts/http.md の 1・2、data-model.md の 2・3.1・3.2、
// research.md R-02・R-04・R-07・R-10、FR-014〜FR-017b、tasks.md T022）。
// - 画面を持たない経路（resource route）。loader は、いつも 404 を投げる。action は Response.json() で返す（投げない。方法の 404 だけは投げる）
// - 流れ: 方法（POST 以外は 404。ログインの確かめより前）→ ログイン（userContext。null なら 401）→ 本文（parseStartBody）→ 載せている店があるか
//   （無ければ 503 no_izakayas。行を作らない）→ 始める（startConsultation。上限なら 429、同じ requestId なら二重送信の応答）→ Gemini（1回だけ）→ 記録
// - 誰の相談かは、セッションのユーザーの番号だけで決める。Gemini への要求は OjiPromptInput（ユーザーの値を持てない型）だけで作る（FR-017b、R-04）
// - 時計は new Date() を1回だけ取り、文と日付に渡す。応答はどれも Cache-Control: no-store
// - 記録の失敗の後始末（research.md R-10、data-model.md の 3.6a）: 相談の行を作った後に、Gemini の答えを記録できなかった（409。ほかの要求が相談を
//   終えた）か D1 が投げた（500）ときは、使った Gemini の回数とトークンを相談の行に足し、まだ進行中なら failed にする（settleConsultation）。
//   後始末はできるだけ行い、失敗しても応答の状態の番号は変えない（失敗の名前だけの1行を足す）
// - ログは type: "oji" の1行（ojiLogLine。ユーザーの番号・相談の番号・本文・質問を出さない）。D1 の失敗は、F5 と同じ buildDetaillessErrorLog の1行
//   （D1 のエラーの文を出さない）。401 と方法の 404 は、R-10 の result の一覧に無いので type: "oji" の行を出さない（ふつうの要求の1行だけ）
// F11（specs/011-oji-variety の data-model.md の 2・3.1・3.2、research.md R-02・R-03・R-06・R-08、FR-002〜FR-006・FR-008・FR-008a・FR-013、tasks.md T025）:
// - 回数の文（startConsultation）より前に、同じ人・同じ言語の前回の相談の質問と1問目の題材を1回だけ読む（readPreviousQuestions）
// - 乱数の関数（cryptoRandom）を要求ごとに1回だけ作り、planVariety で相談の始めに選ぶもの（題材・選択肢の数・おまかせ・つまみ・近況のお題）を
//   決めて、相談の行と一緒に variety_json に記録する。二重送信（同じ requestId）のときは、読んだ値と選んだ値を使わない（記録は1回目のまま）
// - 1問目の要求に、1問目の題材と関わるタグ・選択肢の数・近況のお題・つまみ・前回の質問・時の情報を入れる。1問目がおまかせの問なら、
//   辞書のおまかせの文（oji.omakaseChoice。相談の言語）を検査に渡し、Gemini の選択肢の最後に足す（Gemini には渡さない。R-06）
// - planVariety の読み込みの書き方は `~/lib/oji/variety` の1つだけ（E2E のビルドでは、vite.config.ts の別名で決まった組に替わる）
import { env } from "cloudflare:workers";

import type { Route } from "./+types/oji-consultations";
import { messages } from "~/i18n";
import { userContext } from "~/lib/auth/user-context";
import { hasListedIzakayas, readPreviousQuestions, recordTurn, settleConsultation, startConsultation } from "~/lib/oji/consultations.server";
import { nextDayStartJst } from "~/lib/oji/day-jst";
import { callGemini, type GeminiCallResult, type GeminiUsage } from "~/lib/oji/gemini-client.server";
import { ojiLogLine, type OjiLogResult } from "~/lib/oji/oji-log.server";
import { cryptoRandom } from "~/lib/oji/random";
import { parseStartBody } from "~/lib/oji/request.server";
import { timeOfDayJst } from "~/lib/oji/time-of-day";
import { planVariety } from "~/lib/oji/variety";
import { ojiVoiceConfig } from "~/lib/oji/voice-config";
import { buildDetaillessErrorLog, formatErrorLog } from "../../workers/request-log";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const NO_USAGE: GeminiUsage = { inputTokens: 0, outputTokens: 0 };

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404, headers: NO_STORE });
}

/** 応答の本文（contracts/http.md の 1・2） */
type StartResponseBody =
  | { ok: true; consultationId: number; turn: 1; greeting: string; question: string; choices: string[] }
  | { ok: false; error: "invalid" | "unauthenticated" | "conflict" | "server" | "failed" | "resting" | "no_izakayas" | "timeout" }
  | { ok: false; error: "limited"; scope: "user" | "site"; retryAt: string };

/** Gemini の失敗の理由ごとの状態の番号（R-07） */
const FAILURE_STATUS = { resting: 503, timeout: 504, failed: 502 } as const;

/** Gemini の回数に足すか（キーが無くて呼ばなかったときだけ 0） */
function geminiCallsOf(result: GeminiCallResult | null): 0 | 1 {
  if (result === null) return 0;
  return result.ok || result.status !== null || result.reason !== "resting" ? 1 : 0;
}

export async function action({ request, context }: Route.ActionArgs): Promise<Response> {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "POST") throw new Response(null, { status: 404, headers: NO_STORE });

  const startedAt = Date.now();
  const respond = (body: StartResponseBody, status: number, log?: { result: OjiLogResult; geminiStatus?: number | null; usage?: GeminiUsage }) => {
    if (log !== undefined) {
      const usage = log.usage ?? NO_USAGE;
      console.log(
        ojiLogLine({
          step: "start",
          result: log.result,
          ...(typeof log.geminiStatus === "number" ? { geminiStatus: log.geminiStatus } : {}),
          ms: Date.now() - startedAt,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
        }),
      );
    }
    return Response.json(body, { status, headers: NO_STORE });
  };

  const user = context.get(userContext);
  if (user === null) return respond({ ok: false, error: "unauthenticated" }, 401);

  const parsed = await parseStartBody(request);
  if (!parsed.ok) return respond({ ok: false, error: "invalid" }, 400, { result: "invalid" });
  const { requestId, locale } = parsed.body;

  const now = new Date();
  let gemini: GeminiCallResult | null = null;
  // 作った相談の番号と、この要求の Gemini の回数とトークンを記録に入れたか（後始末が要るかの見分け）
  let createdId: number | null = null;
  let settled = false;

  /** 後始末（3.6a）。投げない。失敗したら名前だけの1行（D1 のエラーの文を出さない） */
  const settleBestEffort = async (consultationId: number, status: 409 | 500) => {
    try {
      await settleConsultation(env.DB, { consultationId, userId: user.id, geminiCalls: geminiCallsOf(gemini), usage: gemini?.usage ?? NO_USAGE, now });
      settled = true;
    } catch (error) {
      // 失敗の1行の status は、返す応答の状態の番号（409 か 500）
      console.error(formatErrorLog(buildDetaillessErrorLog(request, error, status)));
    }
  };

  try {
    if (!(await hasListedIzakayas(env.DB))) return respond({ ok: false, error: "no_izakayas" }, 503, { result: "no_izakayas" });

    // 前回の質問（回数の文より前に1回だけ。今の相談の行はまだ無い）と、相談の始めに選ぶもの（R-03・R-08）
    const previous = await readPreviousQuestions(env.DB, { userId: user.id, locale });
    const config = ojiVoiceConfig();
    const variety = planVariety({
      random: cryptoRandom(),
      now,
      previousFirstTopic: previous.firstTopic,
      topics: config.topics,
      voice: { knobs: config.knobs, greetingTopics: config.greetingTopics },
    });

    const started = await startConsultation(env.DB, { userId: user.id, requestId, locale, now, varietyJson: JSON.stringify(variety) });
    if (started.kind === "limited") {
      return respond(
        { ok: false, error: "limited", scope: started.scope, retryAt: nextDayStartJst(now).toISOString() },
        429,
        { result: "limited" },
      );
    }
    if (started.kind === "existing") {
      // 二重送信（contracts/http.md の 2 のテーブル）。数え直さず、Gemini を呼ばない
      const { status, firstTurn } = started;
      if (status === "in_progress" && firstTurn !== null && !firstTurn.answered) {
        return respond(
          {
            ok: true,
            consultationId: started.consultationId,
            turn: 1,
            greeting: firstTurn.greeting ?? "",
            question: firstTurn.question,
            choices: firstTurn.choices,
          },
          200,
          { result: "ok" },
        );
      }
      if (status === "failed" || status === "rejected") return respond({ ok: false, error: "failed" }, 502, { result: "failed" });
      return respond({ ok: false, error: "conflict" }, 409, { result: "conflict" });
    }

    const consultationId = started.consultationId;
    createdId = consultationId;
    const firstTopic = config.topics.find((topic) => topic.name === variety.topics[0]);
    gemini = await callGemini(
      {
        locale,
        step: "first",
        questionNo: 1,
        turns: [],
        time: timeOfDayJst(now),
        knobs: variety.knobs,
        ...(firstTopic !== undefined ? { topic: { name: firstTopic.name, tags: firstTopic.tags } } : {}),
        choiceCount: variety.choiceCounts[0],
        greetingTopic: variety.greetingTopic,
        previousQuestions: previous.questions,
      },
      { model: env.GEMINI_MODEL, apiKey: (env as Env & GeminiSecretEnv).GEMINI_API_KEY },
      variety.omakase[0] ? { omakaseText: messages[locale].oji.omakaseChoice } : {},
    );

    if (!gemini.ok || gemini.output.kind !== "question" || gemini.output.greeting === null) {
      const reason = gemini.ok ? "failed" : gemini.reason;
      // 失敗で終える（3.6 の failed。キーが無くて呼ばなかったときだけ、Gemini の回数を足さない。ほかの要求が先に終えていても、使った分は足す。3.6a）
      await settleConsultation(env.DB, { consultationId, userId: user.id, geminiCalls: geminiCallsOf(gemini), usage: gemini.usage, now });
      settled = true;
      return respond({ ok: false, error: reason }, FAILURE_STATUS[reason], { result: reason, geminiStatus: gemini.status, usage: gemini.usage });
    }

    const { greeting, question, choices } = gemini.output;
    const recorded = await recordTurn(env.DB, {
      consultationId,
      userId: user.id,
      turnNo: 1,
      greeting,
      question,
      choices,
      usage: gemini.usage,
      now,
    });
    if (!recorded) {
      // 1問目を記録できなかった（ほかの要求が相談を終えた）: 409 のまま、使った分を足す
      await settleBestEffort(consultationId, 409);
      return respond({ ok: false, error: "conflict" }, 409, { result: "conflict", geminiStatus: gemini.status, usage: gemini.usage });
    }
    settled = true;
    return respond({ ok: true, consultationId, turn: 1, greeting, question, choices }, 200, {
      result: "ok",
      geminiStatus: gemini.status,
      usage: gemini.usage,
    });
  } catch (error) {
    // D1 のエラーの文は値を含みうるので出さない。名前だけの1行
    console.error(formatErrorLog(buildDetaillessErrorLog(request, error)));
    // 相談の行を作った後なら、後始末（使った Gemini の回数とトークンを足し、進行中なら failed にする。3.6a）
    if (createdId !== null && !settled) await settleBestEffort(createdId, 500);
    return respond({ ok: false, error: "server" }, 500, { result: "server", geminiStatus: gemini?.status ?? null, usage: gemini?.usage });
  }
}

