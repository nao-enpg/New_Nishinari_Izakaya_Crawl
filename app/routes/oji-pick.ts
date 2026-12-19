// おぢのきまぐれの口（`POST /oji/pick`。specs/011-oji-variety の contracts/http.md の 3、data-model.md の 3.3、research.md R-10、
// FR-018・FR-019・FR-021、tasks.md T036）。
// - 画面を持たない経路（resource route）。loader は、いつも 404 を投げる。action は Response.json() で返す（投げない。方法の 404 だけは投げる）
// - F10 の共通の決まり（POST だけ、JSON の本文 1,024 バイトまで〈parsePickBody〉、userContext で 401、ユーザーの値を受けない、相談の番号は本文、
//   Cache-Control: no-store、1つの要求で Gemini は多くて1回、type: "oji" のログの1行〈step は pick〉）は app/routes/oji-answers.ts と同じ
// - 流れ: 方法（POST 以外は 404）→ ログイン（null なら 401）→ 本文（parsePickBody）→ 持ち分を取る（claimPick。その人の進行中のふつうの相談で、
//   1問目に答える前なら、1つの文で kind を pick にする。無い・ほかの人なら 404、それ以外は 409。Gemini を呼ばない）→ 相談の言語と選んだ値・
//   店の一覧と旅程表を読む → Gemini（recommend・pick。店は1店。やりとりは渡さない）→ すすめた店を記録して recommended（recordRecommendations。round 0）
// - 回数に数えない（FR-021）。始める口で数えた1回だけ。日の上限に当たっていても、始めた相談なら使える（数えの文を通らない）
// - 要求の材料: 時の情報はその要求を受けた時の日本時間、つまみは記録の選んだ値（形が合わないならつまみなし）、店の並びは相談ごとに混ぜる（R-07）。
//   反応は求めない（きまぐれは答えていないので、応答の reaction はいつも null）
// - 失敗（R-07）: Gemini の失敗・時間切れ・休み・検査に合わない → 502・504・503 で、相談は failed。持ち分を取った後の相談は kind = 'pick' なので、
//   kind で絞る endConsultation ではなく、kind で絞らない settleConsultation で終える（進行中なら failed にし、使った Gemini の回数とトークンを足す。
//   ほかの要求が先に終えていても、使った分を残す。答える口の 3.6a と同じ）
// - 載せている店が 0 件なら、Gemini を呼ばずに failed（費用をかけない。答える口と同じ）
// - 記録の失敗の後始末（3.6a）: Gemini の答えを記録できなかった（409）か D1 が投げた（500）ときは、持ち分を取った後なら settleConsultation を
//   できるだけ行う。失敗しても応答の状態の番号は変えない（失敗の名前だけの1行を足す）
// - おすすめの店は、検査（R-06）で載っている店に絞ったもの。店名は D1 の今の店名。旅程表はその人のもの（F5 の ownPlanOptionsStatement）
// - 時計は new Date() を1回だけ取る。前置き・理由・店名はログに出さない
import { env } from "cloudflare:workers";

import type { Route } from "./+types/oji-pick";
import { userContext } from "~/lib/auth/user-context";
import { claimPick, readConsultationTurns, readRecommendSources, recordRecommendations, settleConsultation } from "~/lib/oji/consultations.server";
import { callGemini, type GeminiCallResult, type GeminiUsage } from "~/lib/oji/gemini-client.server";
import { OJI_OTHERS_MAX } from "~/lib/oji/limits";
import { ojiLogLine, type OjiLogResult } from "~/lib/oji/oji-log.server";
import { cryptoRandom, shuffle } from "~/lib/oji/random";
import { parsePickBody } from "~/lib/oji/request.server";
import { timeOfDayJst } from "~/lib/oji/time-of-day";
import { parseVariety } from "~/lib/oji/variety";
import { ojiVoiceConfig } from "~/lib/oji/voice-config";
import { buildDetaillessErrorLog, formatErrorLog } from "../../workers/request-log";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const NO_USAGE: GeminiUsage = { inputTokens: 0, outputTokens: 0 };

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404, headers: NO_STORE });
}

/** 応答の本文（contracts/http.md の 3） */
type PickResponseBody =
  | {
      ok: true;
      kind: "recommended";
      reaction: null;
      intro: string;
      izakayas: { id: number; name: string; reason: string }[];
      plans: { id: number; name: string | null }[];
      othersLeft: number;
    }
  | { ok: false; error: "invalid" | "unauthenticated" | "not_found" | "conflict" | "server" | "failed" | "resting" | "timeout" };

/** Gemini の失敗の理由ごとの状態の番号（F10 の R-07） */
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
  const respond = (body: PickResponseBody, status: number, log?: { result: OjiLogResult; geminiStatus?: number | null; usage?: GeminiUsage }) => {
    if (log !== undefined) {
      const usage = log.usage ?? NO_USAGE;
      console.log(
        ojiLogLine({
          step: "pick",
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

  const parsed = await parsePickBody(request);
  if (!parsed.ok) return respond({ ok: false, error: "invalid" }, 400, { result: "invalid" });
  const { consultationId } = parsed.body;

  const now = new Date();
  let gemini: GeminiCallResult | null = null;
  // 持ち分を取ったか、この要求の Gemini の回数とトークンを記録に入れたか（後始末が要るかの見分け）
  let claimed = false;
  let settled = false;

  /** 後始末（3.6a）。投げない。失敗したら名前だけの1行（D1 のエラーの文を出さない） */
  const settleBestEffort = async (status: 409 | 500) => {
    try {
      await settleConsultation(env.DB, { consultationId, userId: user.id, geminiCalls: geminiCallsOf(gemini), usage: gemini?.usage ?? NO_USAGE, now });
      settled = true;
    } catch (error) {
      // 失敗の1行の status は、返す応答の状態の番号（409 か 500）
      console.error(formatErrorLog(buildDetaillessErrorLog(request, error, status)));
    }
  };

  try {
    // 持ち分を取る（1つの文。持ち主の確かめは文の条件の中。data-model.md の 3.3）
    const claim = await claimPick(env.DB, { consultationId, userId: user.id, now });
    if (claim === "not_found") return respond({ ok: false, error: "not_found" }, 404, { result: "not_found" });
    if (claim === "conflict") return respond({ ok: false, error: "conflict" }, 409, { result: "conflict" });
    claimed = true;

    // 失敗で終える（kind で絞らない settleConsultation。進行中なら failed にし、使った Gemini の回数とトークンを足す）
    const fail = async (reason: "failed" | "resting" | "timeout", result: GeminiCallResult | null) => {
      const usage = result?.usage ?? NO_USAGE;
      await settleConsultation(env.DB, { consultationId, userId: user.id, geminiCalls: geminiCallsOf(result), usage, now });
      settled = true;
      return respond({ ok: false, error: reason }, FAILURE_STATUS[reason], { result: reason, geminiStatus: result?.status ?? null, usage });
    };

    // 相談の言語と選んだ値（記録のまま）、店の一覧とその人の旅程表を読む
    const [consultation, sources] = await Promise.all([readConsultationTurns(env.DB, consultationId, user.id), readRecommendSources(env.DB, user.id)]);
    // 持ち分を取れた相談は1問目があるので、本来は起きない
    if (consultation === null) return await fail("failed", null);
    // 載せている店が 0 件: すすめられる店が無いので、Gemini を呼ばずに失敗にする
    if (sources.izakayas.length === 0) return await fail("failed", null);

    // つまみは記録の選んだ値（形が合わない・文書に無い題材なら null で、つまみなし）
    const variety = parseVariety(consultation.varietyJson, ojiVoiceConfig().topics);
    gemini = await callGemini(
      {
        locale: consultation.locale,
        step: "recommend",
        mode: "pick",
        // きまぐれは質問に答えていないので、やりとりは渡さない（R-10）
        turns: [],
        // 店の並びを相談ごとに混ぜる（一覧の先頭の店に偏らないように。R-07。全店のまま）
        izakayas: shuffle(sources.izakayas, cryptoRandom()),
        time: timeOfDayJst(now),
        knobs: variety?.knobs ?? {},
      },
      { model: env.GEMINI_MODEL, apiKey: (env as Env & GeminiSecretEnv).GEMINI_API_KEY },
    );
    if (!gemini.ok || gemini.output.kind !== "recommend") return await fail(gemini.ok ? "failed" : gemini.reason, gemini);

    // 検査（R-06）で載っている店に絞ってある。店名は D1 の今の店名
    const names = new Map(sources.izakayas.map((shop) => [shop.id, shop.name]));
    const picks = gemini.output.picks.filter((pick) => names.has(pick.id));
    if (picks.length === 0) return await fail("failed", gemini);
    const recorded = await recordRecommendations(env.DB, {
      consultationId,
      userId: user.id,
      picks: picks.map((pick) => ({ izakayaId: pick.id, reason: pick.reason })),
      round: 0,
      usage: gemini.usage,
      now,
    });
    if (!recorded) {
      // Gemini の答えを記録できなかった（ほかの要求が相談を終えた）: 409 のまま、使った分を足す
      await settleBestEffort(409);
      return respond({ ok: false, error: "conflict" }, 409, { result: "conflict", geminiStatus: gemini.status, usage: gemini.usage });
    }
    settled = true;
    return respond(
      {
        ok: true,
        kind: "recommended",
        reaction: null,
        intro: gemini.output.intro,
        izakayas: picks.map((pick) => ({ id: pick.id, name: names.get(pick.id)!, reason: pick.reason })),
        plans: sources.plans.map((plan) => ({ id: plan.id, name: plan.name })),
        othersLeft: OJI_OTHERS_MAX,
      },
      200,
      { result: "ok", geminiStatus: gemini.status, usage: gemini.usage },
    );
  } catch (error) {
    // D1 のエラーの文は値を含みうるので出さない。名前だけの1行
    console.error(formatErrorLog(buildDetaillessErrorLog(request, error)));
    // 持ち分を取った後なら、後始末（使った Gemini の回数とトークンを足し、進行中なら failed にする。3.6a）
    if (claimed && !settled) await settleBestEffort(500);
    return respond({ ok: false, error: "server" }, 500, { result: "server", geminiStatus: gemini?.status ?? null, usage: gemini?.usage });
  }
}
