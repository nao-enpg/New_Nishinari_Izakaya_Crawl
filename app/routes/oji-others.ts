// 「ほかの店も」の口（`POST /oji/others`。specs/011-oji-variety の contracts/http.md の 4、data-model.md の 3.4・3.5、research.md S-01・R-11、
// FR-018・FR-020・FR-021、SC-005、tasks.md T039）。
// - 画面を持たない経路（resource route）。loader は、いつも 404 を投げる。action は Response.json() で返す（投げない。方法の 404 だけは投げる）
// - F10 の共通の決まり（POST だけ、JSON の本文 1,024 バイトまで〈parseOthersBody〉、userContext で 401、ユーザーの値を受けない、相談の番号は本文、
//   Cache-Control: no-store、1つの要求で Gemini は多くて1回、type: "oji" のログの1行〈step は others〉）は app/routes/oji-pick.ts と同じ
// - 流れ（確かめの順は data-model.md の 3.4）: 方法（POST 以外は 404）→ ログイン（null なら 401）→ 本文（parseOthersBody。round は 1・2）→
//   材料を1回の batch で読む（readOthersSources。相談・やりとり・すすめた店・載せている店。どの文も持ち主が条件）→ 無い・ほかの人なら 404 →
//   recommended でない・others_count が round - 1 でないなら 409 → 残りの店（載せている店 − すすめた店）が 0 なら、Gemini を呼ばず回も使わずに
//   200 の exhausted → 回の持ち分を取る（claimOthersRound。1つの文。取れなければ 409）→ Gemini（recommend。ふつうの相談は others で3問の
//   やりとりと残りの店、きまぐれの相談は pick でやりとりなしの残りの店。S-01）→ 記録（recordOthers）
// - すすめた店は、要求の店の一覧から外す（Gemini に頼むだけにしない。SC-005）。Gemini がすすめた店・載せていない店を返したら、検査（R-06）で捨てる
// - 応答の店は、本当に記録できた店だけ（recordOthers の RETURNING。2つの回が重なって、同じ店を先に記録されたら出さない）。記録した店が 0 なら none
// - Gemini が 0 店を返したら（ふつうの相談だけ）200 の none（おぢの前置きの文だけ）。店の行は足さず、回数とトークンだけを足す
// - 失敗（R-11）: Gemini の失敗・時間切れ・休み・検査に合わない → 502・504・503。本文に othersLeft。相談は recommended のまま（前のおすすめを
//   消さない。settleConsultation は使わない）、回は使ったものとして数え、使った Gemini の回数とトークンは recordOthers（店なし）で足す
// - 409 の本文にも、相談を読めたときは othersLeft を入れる（画面がボタンを直すため。contracts/http.md の 4）。持ち分を取れなかったとき
//   （重なった要求が先にその回を使った）は、その回を使った後の残り（OJI_OTHERS_MAX − round）にする
// - 回数に数えない（FR-021）。日の上限の文を通らない
// - 要求の材料: 時の情報はその要求を受けた時の日本時間、つまみは記録の選んだ値（形が合わないならつまみなし）、店の並びは相談ごとに混ぜる（R-07）。
//   反応は求めない。おまかせの答えは、記録した答えの文が辞書のおまかせの文（相談の言語）と同じかで決める（答える口と同じ）
// - D1 が投げたとき: 持ち分を取った後なら、使った Gemini の回数とトークンをできるだけ足す（recordOthers を店なしで。失敗しても応答の状態の番号は
//   変えず、名前だけの1行を足す）
// - 時計は new Date() を1回だけ取る。前置き・理由・店名はログに出さない
import { env } from "cloudflare:workers";

import type { Route } from "./+types/oji-others";
import { messages } from "~/i18n";
import { userContext } from "~/lib/auth/user-context";
import { claimOthersRound, readOthersSources, recordOthers } from "~/lib/oji/consultations.server";
import { callGemini, type GeminiCallResult, type GeminiUsage } from "~/lib/oji/gemini-client.server";
import { OJI_OTHERS_MAX } from "~/lib/oji/limits";
import { ojiLogLine, type OjiLogResult } from "~/lib/oji/oji-log.server";
import type { OjiPromptInput } from "~/lib/oji/prompt.server";
import { cryptoRandom, shuffle } from "~/lib/oji/random";
import { parseOthersBody } from "~/lib/oji/request.server";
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

/** 応答の本文（contracts/http.md の 4） */
type OthersResponseBody =
  | { ok: true; kind: "recommended"; round: 1 | 2; intro: string; izakayas: { id: number; name: string; reason: string }[]; othersLeft: number }
  | { ok: true; kind: "none"; round: 1 | 2; intro: string; othersLeft: number }
  | { ok: true; kind: "exhausted"; othersLeft: number }
  | {
      ok: false;
      error: "invalid" | "unauthenticated" | "not_found" | "conflict" | "server" | "failed" | "resting" | "timeout";
      /** 残りの回数（読めたときだけ） */
      othersLeft?: number;
    };

/** Gemini の失敗の理由ごとの状態の番号（F10 の R-07） */
const FAILURE_STATUS = { resting: 503, timeout: 504, failed: 502 } as const;

/** Gemini の回数に足すか（キーが無くて呼ばなかったときだけ 0） */
function geminiCallsOf(result: GeminiCallResult | null): 0 | 1 {
  if (result === null) return 0;
  return result.ok || result.status !== null || result.reason !== "resting" ? 1 : 0;
}

/** 使った回数から、残りの回数（0〜OJI_OTHERS_MAX） */
const othersLeftOf = (othersCount: number): number => Math.max(0, Math.min(OJI_OTHERS_MAX, OJI_OTHERS_MAX - othersCount));

export async function action({ request, context }: Route.ActionArgs): Promise<Response> {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "POST") throw new Response(null, { status: 404, headers: NO_STORE });

  const startedAt = Date.now();
  const respond = (body: OthersResponseBody, status: number, log?: { result: OjiLogResult; geminiStatus?: number | null; usage?: GeminiUsage }) => {
    if (log !== undefined) {
      const usage = log.usage ?? NO_USAGE;
      console.log(
        ojiLogLine({
          step: "others",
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

  const parsed = await parseOthersBody(request);
  if (!parsed.ok) return respond({ ok: false, error: "invalid" }, 400, { result: "invalid" });
  const { consultationId, round } = parsed.body;

  const now = new Date();
  // この回を使った後の残りの回数（持ち分を取った後の応答に入れる）
  const othersLeft = othersLeftOf(round);
  let gemini: GeminiCallResult | null = null;
  // 持ち分を取ったか、この要求の Gemini の回数とトークンを記録に入れたか（後始末が要るかの見分け）
  let claimed = false;
  let settled = false;

  try {
    const sources = await readOthersSources(env.DB, { consultationId, userId: user.id });
    if (sources === null) return respond({ ok: false, error: "not_found" }, 404, { result: "not_found" });
    const conflict = (left: number) => respond({ ok: false, error: "conflict", othersLeft: left }, 409, { result: "conflict" });
    // recommended でない相談・すでに使った回・前の回を飛ばした回（Gemini を呼ばない）
    if (sources.status !== "recommended" || sources.othersCount !== round - 1) return conflict(othersLeftOf(sources.othersCount));

    // 残りの店（載せている店 − すすめた店）。0 なら Gemini を呼ばず、回も使わない（持ち主・状態・回を確かめた後にだけ返す）
    const recommended = new Set(sources.recommendedIds);
    const remaining = sources.izakayas.filter((shop) => !recommended.has(shop.id));
    if (remaining.length === 0) {
      return respond({ ok: true, kind: "exhausted", othersLeft: othersLeftOf(sources.othersCount) }, 200, { result: "exhausted" });
    }

    // 回の持ち分を取る（1つの文。持ち主の確かめは文の条件の中。data-model.md の 3.4）。取れなければ、重なった要求が先にその回を使った
    if (!(await claimOthersRound(env.DB, { consultationId, userId: user.id, round, now }))) return conflict(othersLeft);
    claimed = true;

    // 失敗で終える（状態は recommended のまま。回は使ったものとし、使った Gemini の回数とトークンだけを足す。R-11）
    const fail = async (reason: "failed" | "resting" | "timeout", result: GeminiCallResult | null) => {
      const usage = result?.usage ?? NO_USAGE;
      await recordOthers(env.DB, { consultationId, userId: user.id, round, picks: [], geminiCalls: geminiCallsOf(result), usage, now });
      settled = true;
      return respond({ ok: false, error: reason, othersLeft }, FAILURE_STATUS[reason], { result: reason, geminiStatus: result?.status ?? null, usage });
    };

    // ふつうの相談は3問のやりとり（答えはサーバーが記録した選択肢の文）、きまぐれの相談は質問に答えていないので、やりとりを渡さない（S-01）
    const mode = sources.kind === "pick" ? "pick" : "others";
    const turns: OjiPromptInput["turns"] = [];
    if (mode === "others") {
      const omakaseText = messages[sources.locale].oji.omakaseChoice;
      for (const row of sources.turns) {
        const answer = row.answerIndex === null ? undefined : row.choices[row.answerIndex];
        // 答えていない・記録の選択肢に無い（本来は起きない）なら失敗にする
        if (answer === undefined) return await fail("failed", null);
        turns.push({ question: row.question, choices: row.choices, answer, omakase: answer === omakaseText });
      }
    }

    // つまみは記録の選んだ値（形が合わない・文書に無い題材なら null で、つまみなし）
    const variety = parseVariety(sources.varietyJson, ojiVoiceConfig().topics);
    gemini = await callGemini(
      {
        locale: sources.locale,
        step: "recommend",
        mode,
        turns,
        // すすめた店を除いた残りの店だけを、相談ごとに混ぜて渡す（SC-005、R-07）
        izakayas: shuffle(remaining, cryptoRandom()),
        time: timeOfDayJst(now),
        knobs: variety?.knobs ?? {},
      },
      { model: env.GEMINI_MODEL, apiKey: (env as Env & GeminiSecretEnv).GEMINI_API_KEY },
    );
    if (!gemini.ok || gemini.output.kind !== "recommend") return await fail(gemini.ok ? "failed" : gemini.reason, gemini);

    // 検査（R-06）で残りの店に絞ってある。店名は D1 の今の店名
    const names = new Map(remaining.map((shop) => [shop.id, shop.name]));
    const picks = gemini.output.picks.filter((pick) => names.has(pick.id));
    const recorded = await recordOthers(env.DB, {
      consultationId,
      userId: user.id,
      round,
      picks: picks.map((pick) => ({ izakayaId: pick.id, reason: pick.reason })),
      geminiCalls: 1,
      usage: gemini.usage,
      now,
    });
    settled = true;
    const log = { geminiStatus: gemini.status, usage: gemini.usage };
    // 記録できた店が無い（Gemini が 0 店を返した、または重なった回が先に全部の店を記録した）: none
    if (recorded.length === 0) {
      return respond({ ok: true, kind: "none", round, intro: gemini.output.intro, othersLeft }, 200, { result: "none", ...log });
    }
    return respond(
      {
        ok: true,
        kind: "recommended",
        round,
        intro: gemini.output.intro,
        izakayas: recorded.map((shop) => ({ id: shop.izakayaId, name: names.get(shop.izakayaId)!, reason: shop.reason })),
        othersLeft,
      },
      200,
      { result: "ok", ...log },
    );
  } catch (error) {
    // D1 のエラーの文は値を含みうるので出さない。名前だけの1行
    console.error(formatErrorLog(buildDetaillessErrorLog(request, error)));
    // 持ち分を取った後なら、使った Gemini の回数とトークンをできるだけ足す（状態は変えない）
    if (claimed && !settled) {
      try {
        await recordOthers(env.DB, {
          consultationId,
          userId: user.id,
          round,
          picks: [],
          geminiCalls: geminiCallsOf(gemini),
          usage: gemini?.usage ?? NO_USAGE,
          now,
        });
      } catch (settleError) {
        console.error(formatErrorLog(buildDetaillessErrorLog(request, settleError, 500)));
      }
    }
    return respond({ ok: false, error: "server", ...(claimed ? { othersLeft } : {}) }, 500, {
      result: "server",
      geminiStatus: gemini?.status ?? null,
      usage: gemini?.usage,
    });
  }
}
