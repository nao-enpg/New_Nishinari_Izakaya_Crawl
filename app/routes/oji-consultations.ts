// 相談を始める口（`POST /oji/consultations`。specs/010-oji-consult の contracts/http.md の 1・2、data-model.md の 2・3.1・3.2、
// research.md R-02・R-04・R-07・R-10、FR-014〜FR-017b、tasks.md T022）。
// - 画面を持たない経路（resource route）。loader は、いつも 404 を投げる。action は Response.json() で返す（投げない。方法の 404 だけは投げる）
// - 流れ: 方法（POST 以外は 404。ログインの確かめより前）→ ログイン（userContext。null なら 401）→ 本文（parseStartBody）→ 載せている店があるか
//   （無ければ 503 no_izakayas。行を作らない）→ 始める（startConsultation。上限なら 429、同じ requestId なら二重送信の応答）→ Gemini（1回だけ）→ 記録
// - 誰の相談かは、セッションのユーザーの番号だけで決める。Gemini への要求は OjiPromptInput（ユーザーの値を持てない型）だけで作る（FR-017b、R-04）
// - 時計は new Date() を1回だけ取り、文と日付に渡す。応答はどれも Cache-Control: no-store
// - ログは type: "oji" の1行（ojiLogLine。ユーザーの番号・相談の番号・本文・質問を出さない）。D1 の失敗は、F5 と同じ buildDetaillessErrorLog の1行
//   （D1 のエラーの文を出さない）。401 と方法の 404 は、R-10 の result の一覧に無いので type: "oji" の行を出さない（ふつうの要求の1行だけ）
import { env } from "cloudflare:workers";

import type { Route } from "./+types/oji-consultations";
import { userContext } from "~/lib/auth/user-context";
import { endConsultation, hasListedIzakayas, recordTurn, startConsultation } from "~/lib/oji/consultations.server";
import { nextDayStartJst } from "~/lib/oji/day-jst";
import { callGemini, type GeminiCallResult, type GeminiUsage } from "~/lib/oji/gemini-client.server";
import { ojiLogLine, type OjiLogResult } from "~/lib/oji/oji-log.server";
import { parseStartBody } from "~/lib/oji/request.server";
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
  try {
    if (!(await hasListedIzakayas(env.DB))) return respond({ ok: false, error: "no_izakayas" }, 503, { result: "no_izakayas" });

    const started = await startConsultation(env.DB, { userId: user.id, requestId, locale, now });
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
    gemini = await callGemini(
      { locale, step: "first", questionNo: 1, turns: [] },
      { model: env.GEMINI_MODEL, apiKey: (env as Env & GeminiSecretEnv).GEMINI_API_KEY },
    );

    if (!gemini.ok || gemini.output.kind !== "question" || gemini.output.greeting === null) {
      const reason = gemini.ok ? "failed" : gemini.reason;
      // キーが無くて呼ばなかったときだけ、Gemini の回数を足さない
      const called = gemini.ok || gemini.status !== null || gemini.reason !== "resting";
      await endConsultation(env.DB, { consultationId, userId: user.id, status: "failed", geminiCalls: called ? 1 : 0, usage: gemini.usage, now });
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
    if (!recorded) return respond({ ok: false, error: "conflict" }, 409, { result: "conflict", geminiStatus: gemini.status, usage: gemini.usage });
    return respond({ ok: true, consultationId, turn: 1, greeting, question, choices }, 200, {
      result: "ok",
      geminiStatus: gemini.status,
      usage: gemini.usage,
    });
  } catch (error) {
    // D1 のエラーの文は値を含みうるので出さない。名前だけの1行
    console.error(formatErrorLog(buildDetaillessErrorLog(request, error)));
    return respond({ ok: false, error: "server" }, 500, { result: "server", geminiStatus: gemini?.status ?? null, usage: gemini?.usage });
  }
}

