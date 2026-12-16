// 答える口（`POST /oji/answers`。specs/010-oji-consult の contracts/http.md の 1・3、data-model.md の 2・3.3〜3.7、
// research.md R-02・R-04・R-05・R-06・R-07・R-09・R-10、FR-006・FR-007・FR-011・FR-017・FR-017a・FR-017b、tasks.md T022）。
// - 画面を持たない経路（resource route）。loader は、いつも 404 を投げる。action は Response.json() で返す（投げない。方法の 404 だけは投げる）
// - 流れ（data-model.md の 3.3〜3.6）: 方法（POST 以外は 404）→ ログイン（null なら 401）→ 本文（parseAnswerBody）→ その人の相談のやりとりを読む
//   （無ければ 404、進行中でない・turn が違う・答え済みなら 409、選択肢の数以上の choice なら rejected で 400）→ 答えを記録（変わった行が 0 なら 409）
//   → 1・2問目の後は次の質問、3問目の後は店と旅程表を batch で読んでおすすめ（R-02。次に何をするかは問の番号だけで決める）→ Gemini（1回だけ）→ 記録
// - Gemini に渡す答えは、サーバーが記録した選択肢の文（要求の本文の値ではない。FR-017a）。店の情報はおすすめのときだけ（FR-007）
// - Gemini の回数がすでに 4 の相談で、さらに呼ぶ必要が出たら（本来は起きない）、呼ばずに失敗にする（data-model.md の 2）
// - おすすめの店は、検査（R-06）で載っている店に絞ったもの。店名は D1 の今の店名（FR-006）。旅程表はその人のもの（F5 の ownPlanOptionsStatement）
// - 時計は new Date() を1回だけ取る。応答はどれも Cache-Control: no-store。ログは app/routes/oji-consultations.ts と同じ決まり
import { env } from "cloudflare:workers";

import type { Route } from "./+types/oji-answers";
import { userContext } from "~/lib/auth/user-context";
import {
  endConsultation,
  readConsultationTurns,
  readRecommendSources,
  recordAnswer,
  recordRecommendations,
  recordTurn,
} from "~/lib/oji/consultations.server";
import { callGemini, type GeminiCallResult, type GeminiUsage } from "~/lib/oji/gemini-client.server";
import { OJI_QUESTION_COUNT } from "~/lib/oji/limits";
import { ojiLogLine, type OjiLogResult } from "~/lib/oji/oji-log.server";
import type { OjiPromptInput } from "~/lib/oji/prompt.server";
import { parseAnswerBody } from "~/lib/oji/request.server";
import { buildDetaillessErrorLog, formatErrorLog } from "../../workers/request-log";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const NO_USAGE: GeminiUsage = { inputTokens: 0, outputTokens: 0 };
/** 1相談で Gemini を呼ぶ回数の上限（1問目・2問目・3問目・おすすめ。FR-017） */
const MAX_GEMINI_CALLS = OJI_QUESTION_COUNT + 1;

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404, headers: NO_STORE });
}

/** 応答の本文（contracts/http.md の 1・3） */
type AnswerResponseBody =
  | { ok: true; kind: "question"; turn: 2 | 3; question: string; choices: string[] }
  | {
      ok: true;
      kind: "recommended";
      intro: string;
      izakayas: { id: number; name: string; reason: string }[];
      plans: { id: number; name: string | null }[];
    }
  | {
      ok: false;
      error: "invalid" | "rejected" | "unauthenticated" | "not_found" | "conflict" | "server" | "failed" | "resting" | "timeout";
    };

/** Gemini の失敗の理由ごとの状態の番号（R-07） */
const FAILURE_STATUS = { resting: 503, timeout: 504, failed: 502 } as const;

export async function action({ request, context }: Route.ActionArgs): Promise<Response> {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "POST") throw new Response(null, { status: 404, headers: NO_STORE });

  const startedAt = Date.now();
  const respond = (body: AnswerResponseBody, status: number, log?: { result: OjiLogResult; geminiStatus?: number | null; usage?: GeminiUsage }) => {
    if (log !== undefined) {
      const usage = log.usage ?? NO_USAGE;
      console.log(
        ojiLogLine({
          step: "answer",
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

  const parsed = await parseAnswerBody(request);
  if (!parsed.ok) return respond({ ok: false, error: "invalid" }, 400, { result: "invalid" });
  const { consultationId, turn, choice } = parsed.body;

  const now = new Date();
  let gemini: GeminiCallResult | null = null;
  try {
    const consultation = await readConsultationTurns(env.DB, consultationId, user.id);
    if (consultation === null) return respond({ ok: false, error: "not_found" }, 404, { result: "not_found" });
    const conflict = () => respond({ ok: false, error: "conflict" }, 409, { result: "conflict" });
    if (consultation.status !== "in_progress") return conflict();
    const last = consultation.turns.at(-1);
    if (last === undefined || last.turnNo !== turn || last.answerIndex !== null) return conflict();

    // 選択肢の数以上の答え: 断って相談を rejected にする（Gemini を呼ばない。FR-017a）
    if (choice >= last.choices.length) {
      await endConsultation(env.DB, { consultationId, userId: user.id, status: "rejected", geminiCalls: 0, usage: NO_USAGE, now });
      return respond({ ok: false, error: "rejected" }, 400, { result: "rejected" });
    }

    if (!(await recordAnswer(env.DB, { consultationId, userId: user.id, turnNo: turn, choice, now }))) return conflict();

    const fail = async (reason: "failed" | "resting" | "timeout", called: boolean, result: GeminiCallResult | null) => {
      const usage = result?.usage ?? NO_USAGE;
      await endConsultation(env.DB, { consultationId, userId: user.id, status: "failed", geminiCalls: called ? 1 : 0, usage, now });
      return respond({ ok: false, error: reason }, FAILURE_STATUS[reason], { result: reason, geminiStatus: result?.status ?? null, usage });
    };

    // 本来は起きない（1・2・3問目とおすすめで4回）。上限に達していたら呼ばずに失敗にする
    if (consultation.geminiCalls >= MAX_GEMINI_CALLS) return await fail("failed", false, null);

    // これまでのやりとり（答えはサーバーが記録した選択肢の文）。今答えた問は、今の choice の文
    const turns: OjiPromptInput["turns"] = [];
    for (const row of consultation.turns) {
      const answerIndex = row.turnNo === turn ? choice : row.answerIndex;
      const answer = answerIndex === null ? undefined : row.choices[answerIndex];
      // 前の問が答えていない・記録の選択肢に無い（本来は起きない）なら失敗にする
      if (answer === undefined) return await fail("failed", false, null);
      turns.push({ question: row.question, choices: row.choices, answer });
    }

    const config = { model: env.GEMINI_MODEL, apiKey: (env as Env & GeminiSecretEnv).GEMINI_API_KEY };
    const failFromGemini = (result: GeminiCallResult) => {
      const reason = result.ok ? "failed" : result.reason;
      // キーが無くて呼ばなかったときだけ、Gemini の回数を足さない
      const called = result.ok || result.status !== null || result.reason !== "resting";
      return fail(reason, called, result);
    };

    if (turn < OJI_QUESTION_COUNT) {
      // 1・2問目の後: 次の質問
      const nextTurn = (turn + 1) as 2 | 3;
      gemini = await callGemini({ locale: consultation.locale, step: "next", questionNo: nextTurn, turns }, config);
      if (!gemini.ok || gemini.output.kind !== "question") return await failFromGemini(gemini);
      const { question, choices } = gemini.output;
      const recorded = await recordTurn(env.DB, {
        consultationId,
        userId: user.id,
        turnNo: nextTurn,
        greeting: null,
        question,
        choices,
        usage: gemini.usage,
        now,
      });
      if (!recorded) return respond({ ok: false, error: "conflict" }, 409, { result: "conflict", geminiStatus: gemini.status, usage: gemini.usage });
      return respond({ ok: true, kind: "question", turn: nextTurn, question, choices }, 200, {
        result: "ok",
        geminiStatus: gemini.status,
        usage: gemini.usage,
      });
    }

    // 3問目の後: 店の一覧と旅程表を1回の batch で読み、おすすめ
    const sources = await readRecommendSources(env.DB, user.id);
    gemini = await callGemini({ locale: consultation.locale, step: "recommend", turns, izakayas: sources.izakayas }, config);
    if (!gemini.ok || gemini.output.kind !== "recommend") return await failFromGemini(gemini);

    // 検査（R-06）で載っている店に絞ってある。店名は D1 の今の店名
    const names = new Map(sources.izakayas.map((shop) => [shop.id, shop.name]));
    const picks = gemini.output.picks.filter((pick) => names.has(pick.id));
    if (picks.length === 0) return await fail("failed", true, gemini);
    const recorded = await recordRecommendations(env.DB, {
      consultationId,
      userId: user.id,
      picks: picks.map((pick) => ({ izakayaId: pick.id, reason: pick.reason })),
      usage: gemini.usage,
      now,
    });
    if (!recorded) return respond({ ok: false, error: "conflict" }, 409, { result: "conflict", geminiStatus: gemini.status, usage: gemini.usage });
    return respond(
      {
        ok: true,
        kind: "recommended",
        intro: gemini.output.intro,
        izakayas: picks.map((pick) => ({ id: pick.id, name: names.get(pick.id)!, reason: pick.reason })),
        plans: sources.plans.map((plan) => ({ id: plan.id, name: plan.name })),
      },
      200,
      { result: "ok", geminiStatus: gemini.status, usage: gemini.usage },
    );
  } catch (error) {
    // D1 のエラーの文は値を含みうるので出さない。名前だけの1行
    console.error(formatErrorLog(buildDetaillessErrorLog(request, error)));
    return respond({ ok: false, error: "server" }, 500, { result: "server", geminiStatus: gemini?.status ?? null, usage: gemini?.usage });
  }
}
