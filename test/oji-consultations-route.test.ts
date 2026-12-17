// 相談を始める口の経路のテスト（app/routes/oji-consultations.ts。specs/010-oji-consult の contracts/http.md の 1・2、data-model.md の 2・3.1・3.2、
// research.md R-02・R-07・R-10、FR-014〜FR-017b、tasks.md T019）。
// ローカルの D1（合成データ）で確かめる。action を直接呼ぶ（test/izakaya-plan-reorder-route.test.ts に倣う）。共通の部品は test/helpers/oji-route.ts。
// - Gemini は fetch を差し替える（想定の宛先のほかは失敗）。env の GEMINI_API_KEY は偽の値か無しに上書きする
// - 時計は 2026-12-16 12:00（日本時間）に固定する
// - D1 の失敗は、oji_consultations に一時的なトリガー（BEFORE INSERT … RAISE(ABORT)）を置いて起こす
// - F11（specs/011-oji-variety の research.md R-02・R-03・R-08、data-model.md の 2・3.1・3.2、tasks.md T022）: 経路の乱数は fixRandom で
//   決まった列にする（毎回のテストの前は 0.99 の列）。選んだ値の期待は、同じ列を planVariety に渡して作る
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SessionUser } from "../app/lib/auth/user-context";
import { mulberry32, type Random } from "../app/lib/oji/random";
import { parseVariety, planVariety, type OjiVariety } from "../app/lib/oji/variety";
import { ojiVoiceConfig } from "../app/lib/oji/voice-config";
import * as route from "../app/routes/oji-consultations";
import { handleRequest } from "../workers/handler";
import {
  clearOjiTables,
  consultationRows,
  dataSectionOf,
  DAY,
  expectNoUserValuesSent,
  expectOneOjiLine,
  fillSiteLimit,
  fixRandom,
  geminiResponse,
  insertConsultation,
  insertTurn,
  jsonRequest,
  MARKED_USER,
  MARKED_USER_ID,
  newRequestId,
  NOW,
  quantized,
  resetOjiRouteTest,
  restoreOjiRouteTest,
  RETRY_AT,
  runRouteAction,
  sentPrompt,
  setGeminiKey,
  setVarietyJson,
  stubGemini,
  stubNoFetch,
  timeoutError,
  turnRows,
  USAGE,
  USER_1,
  USER_2,
  varietyJsonOf,
} from "./helpers/oji-route";

const PATH = "/oji/consultations";
const FIRST_OUTPUT = { greeting: "やあ、おぢだヨ😎", question: "何人で、呑むのカナ？", choices: ["ひとり", "2〜3人", "4人以上"] };
const TRIGGER = `CREATE TRIGGER oji_consultations_route_test BEFORE INSERT ON oji_consultations BEGIN SELECT RAISE(ABORT, 'synthetic_oji_route_failure'); END`;

beforeEach(resetOjiRouteTest);

/** Gemini が答えた後に、1問目のやりとりの行を足せなくするトリガー */
const TURN_INSERT_TRIGGER = `CREATE TRIGGER oji_start_turns_insert_route_test BEFORE INSERT ON oji_consultation_turns BEGIN SELECT RAISE(ABORT, 'synthetic_oji_start_turn_failure'); END`;

afterEach(async () => {
  restoreOjiRouteTest();
  await env.DB.prepare(`DROP TRIGGER IF EXISTS oji_consultations_route_test`).run();
  await env.DB.prepare(`DROP TRIGGER IF EXISTS oji_start_turns_insert_route_test`).run();
});

afterAll(clearOjiTables);

const start = (requestId = newRequestId(), locale: "ja" | "en" = "ja") => jsonRequest(PATH, { requestId, locale });
const call = (request: Request, user: SessionUser | null = MARKED_USER) => runRouteAction(route.action, request, user);

describe("loader と方法（POST だけ）", () => {
  it("loader は 404 の Response を投げる", () => {
    let thrown: unknown;
    try {
      (route.loader as (args: unknown) => unknown)({ request: new Request(`https://nishinari.example${PATH}`), context: undefined, params: {} });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(404);
  });

  it.each(["GET", "PUT", "PATCH", "DELETE"])("%s は 404（未ログインでもログイン中でも。ログインの確かめより前）。行を作らず Gemini を呼ばない", async (method) => {
    const fetchSpy = stubNoFetch();
    for (const user of [null, MARKED_USER]) {
      const outcome = await call(jsonRequest(PATH, { requestId: newRequestId(), locale: "ja" }, { method }), user);
      expect(outcome.response.status).toBe(404);
    }
    expect(fetchSpy.calls()).toBe(0);
    expect(await consultationRows()).toEqual([]);
  });

  it("よそのオリジンからの POST は、入口の CSRF の確かめで 403（経路に届かない）", async () => {
    let appCalls = 0;
    const request = new Request(`https://nishinari.example${PATH}`, {
      method: "POST",
      headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: newRequestId(), locale: "ja" }),
    });
    const response = await handleRequest(request, {
      appEnv: "production",
      env: { DB: env.DB },
      app: async () => {
        appCalls += 1;
        return new Response("from app");
      },
      log: () => {},
    });
    expect(response.status).toBe(403);
    expect(appCalls).toBe(0);
  });
});

describe("ログインと本文（Gemini を呼ばない・行を作らない）", () => {
  it("未ログイン: 401 の { ok: false, error: \"unauthenticated\" }", async () => {
    const fetchSpy = stubNoFetch();
    const outcome = await call(start(), null);
    expect(outcome.response.status).toBe(401);
    expect(outcome.json).toEqual({ ok: false, error: "unauthenticated" });
    expect(fetchSpy.calls()).toBe(0);
    expect(await consultationRows()).toEqual([]);
  });

  it.each([
    ["JSON でない", "これは JSON ではない", "application/json"],
    ["Content-Type が JSON でない", JSON.stringify({ requestId: "00000000-0000-4000-8000-000000000001", locale: "ja" }), "text/plain"],
    ["requestId が UUID でない", JSON.stringify({ requestId: "abc", locale: "ja" }), "application/json"],
    ["locale が ja・en 以外", JSON.stringify({ requestId: "00000000-0000-4000-8000-000000000001", locale: "fr" }), "application/json"],
    ["ほかの項目（userId）がある", JSON.stringify({ requestId: "00000000-0000-4000-8000-000000000001", locale: "ja", userId: 1 }), "application/json"],
    ["1,024 バイトを超える", JSON.stringify({ requestId: "00000000-0000-4000-8000-000000000001", locale: "ja", pad: "x".repeat(1100) }), "application/json"],
  ])("本文の誤り（%s）は 400 の invalid", async (_name, body, contentType) => {
    const fetchSpy = stubNoFetch();
    const outcome = await call(jsonRequest(PATH, body, { contentType }));
    expect(outcome.response.status).toBe(400);
    expect(outcome.json).toEqual({ ok: false, error: "invalid" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ type: "oji", step: "start", result: "invalid" });
    expect(fetchSpy.calls()).toBe(0);
    expect(await consultationRows()).toEqual([]);
  });

  it("載せている店が0件: 503 の no_izakayas。行を作らず Gemini を呼ばない（数えない）", async () => {
    await env.DB.prepare(`UPDATE izakayas SET hidden = 1`).run();
    const fetchSpy = stubNoFetch();
    const outcome = await call(start());
    expect(outcome.response.status).toBe(503);
    expect(outcome.json).toEqual({ ok: false, error: "no_izakayas" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ step: "start", result: "no_izakayas" });
    expect(fetchSpy.calls()).toBe(0);
    expect(await consultationRows()).toEqual([]);
  });
});

describe("回数の上限（429。Gemini を呼ばない）", () => {
  it("1人 20 回: 429 の limited・scope user・retryAt は次の日本時間 0 時。上限の2回目も 429 で、limited の行は増えない", async () => {
    for (let i = 0; i < 20; i += 1) await insertConsultation(MARKED_USER_ID);
    const fetchSpy = stubNoFetch();
    const first = await call(start());
    expect(first.response.status).toBe(429);
    expect(first.json).toEqual({ ok: false, error: "limited", scope: "user", retryAt: RETRY_AT });
    expect(expectOneOjiLine(first)).toMatchObject({ step: "start", result: "limited" });
    const second = await call(start());
    expect(second.response.status).toBe(429);
    expect(second.json).toEqual({ ok: false, error: "limited", scope: "user", retryAt: RETRY_AT });
    expect(fetchSpy.calls()).toBe(0);
    const limited = (await consultationRows()).filter((r) => r.status === "limited");
    expect(limited).toHaveLength(1);
    expect(limited[0]).toMatchObject({ user_id: MARKED_USER_ID, counted: 0, day_jst: DAY });
  });

  it("サイト 500 回: 429 の limited・scope site（ほかの人の行で数える）", async () => {
    await fillSiteLimit(101, 25, 20);
    const fetchSpy = stubNoFetch();
    const outcome = await call(start());
    expect(outcome.response.status).toBe(429);
    expect(outcome.json).toEqual({ ok: false, error: "limited", scope: "site", retryAt: RETRY_AT });
    expect(fetchSpy.calls()).toBe(0);
  });

  it("前の日の行は数えない", async () => {
    for (let i = 0; i < 20; i += 1) await insertConsultation(MARKED_USER_ID, { day: "2026-12-15" });
    stubGemini(() => geminiResponse(FIRST_OUTPUT));
    expect((await call(start())).response.status).toBe(200);
  });
});

describe("成功（200）", () => {
  it("consultationId・turn 1・あいさつ・質問・選択肢。1問目のやりとりと、Gemini の回数とトークンが記録に入る", async () => {
    const captured = stubGemini(() => geminiResponse(FIRST_OUTPUT));
    const outcome = await call(start(newRequestId(), "en"));
    expect(outcome.response.status).toBe(200);
    const rows = await consultationRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      user_id: MARKED_USER_ID,
      locale: "en",
      status: "in_progress",
      counted: 1,
      day_jst: DAY,
      gemini_calls: 1,
      input_tokens: USAGE.inputTokens,
      output_tokens: USAGE.outputTokens,
    });
    expect(outcome.json).toEqual({ ok: true, consultationId: rows[0]!.id, turn: 1, ...FIRST_OUTPUT });
    expect(await turnRows()).toEqual([
      {
        consultation_id: rows[0]!.id,
        turn_no: 1,
        greeting: FIRST_OUTPUT.greeting,
        question: FIRST_OUTPUT.question,
        choices_json: JSON.stringify(FIRST_OUTPUT.choices),
        answer_index: null,
      },
    ]);
    expect(captured).toHaveLength(1);
    const log = expectOneOjiLine(outcome, [FIRST_OUTPUT.question, FIRST_OUTPUT.greeting]);
    expect(log).toMatchObject({ type: "oji", step: "start", result: "ok", geminiStatus: 200, inputTokens: USAGE.inputTokens, outputTokens: USAGE.outputTokens });
    expect(typeof log.ms).toBe("number");
  });

  it("Gemini に送った要求に、ユーザーの番号・名前・Google の ID・メール・セッションの Cookie・CSRF の値が無い（FR-017b）。ヘッダーは2つだけ", async () => {
    const captured = stubGemini(() => geminiResponse(FIRST_OUTPUT));
    expect((await call(start())).response.status).toBe(200);
    expectNoUserValuesSent(captured);
  });

  it("ほかの人の同じ requestId は、別の相談として始まる", async () => {
    const requestId = newRequestId();
    stubGemini(() => geminiResponse(FIRST_OUTPUT));
    expect((await call(start(requestId), USER_1)).response.status).toBe(200);
    expect((await call(start(requestId), USER_2)).response.status).toBe(200);
    expect((await consultationRows()).map((r) => r.user_id)).toEqual([1, 2]);
  });
});

describe("二重送信（同じ requestId の2回目。数え直さず、Gemini を呼ばない。contracts/http.md の 2）", () => {
  it("in_progress で1問目がまだ答えていない → 200 でその1問目", async () => {
    const requestId = newRequestId();
    const captured = stubGemini(() => geminiResponse(FIRST_OUTPUT));
    const first = await call(start(requestId));
    const second = await call(start(requestId));
    expect(second.response.status).toBe(200);
    expect(second.json).toEqual(first.json);
    expect(captured).toHaveLength(1);
    expect(await consultationRows()).toHaveLength(1);
    expect((await consultationRows())[0]!.gemini_calls).toBe(1);
    expect(expectOneOjiLine(second)).toMatchObject({ step: "start", result: "ok" });
  });

  it("in_progress で1問目がまだ無い → 409 の conflict", async () => {
    const requestId = newRequestId();
    await insertConsultation(MARKED_USER_ID, { requestId, status: "in_progress" });
    const fetchSpy = stubNoFetch();
    const outcome = await call(start(requestId));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ result: "conflict" });
    expect(fetchSpy.calls()).toBe(0);
  });

  it("in_progress で1問目に答え済み → 409 の conflict", async () => {
    const requestId = newRequestId();
    const id = await insertConsultation(MARKED_USER_ID, { requestId, status: "in_progress", geminiCalls: 1 });
    await insertTurn(id, 1, { answerIndex: 0 });
    const fetchSpy = stubNoFetch();
    const outcome = await call(start(requestId));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    expect(fetchSpy.calls()).toBe(0);
  });

  it("limited → 429 の limited（今の時刻で scope と retryAt を出し直す）", async () => {
    const requestId = newRequestId();
    await insertConsultation(MARKED_USER_ID, { requestId, status: "limited", counted: 0 });
    const fetchSpy = stubNoFetch();
    const outcome = await call(start(requestId));
    expect(outcome.response.status).toBe(429);
    expect(outcome.json).toEqual({ ok: false, error: "limited", scope: "site", retryAt: RETRY_AT });
    expect(fetchSpy.calls()).toBe(0);
    expect(await consultationRows()).toHaveLength(1);
  });

  it.each(["failed", "rejected"])("%s → 502 の failed", async (status) => {
    const requestId = newRequestId();
    await insertConsultation(MARKED_USER_ID, { requestId, status });
    const fetchSpy = stubNoFetch();
    const outcome = await call(start(requestId));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ result: "failed" });
    expect(fetchSpy.calls()).toBe(0);
    expect((await consultationRows())[0]!.status).toBe(status);
  });

  it("recommended → 409 の conflict", async () => {
    const requestId = newRequestId();
    await insertConsultation(MARKED_USER_ID, { requestId, status: "recommended", geminiCalls: 4 });
    const fetchSpy = stubNoFetch();
    const outcome = await call(start(requestId));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    expect(fetchSpy.calls()).toBe(0);
  });
});

describe("Gemini の結果（R-07。どれも相談は failed。数えたまま）", () => {
  it("429 → 503 の resting。Gemini の回数は 1", async () => {
    stubGemini(() => new Response("{}", { status: 429 }));
    const outcome = await call(start());
    expect(outcome.response.status).toBe(503);
    expect(outcome.json).toEqual({ ok: false, error: "resting" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ result: "resting", geminiStatus: 429 });
    expect(await consultationRows()).toEqual([expect.objectContaining({ status: "failed", counted: 1, gemini_calls: 1 })]);
    expect(await turnRows()).toEqual([]);
  });

  it("キーが無い → 呼ばずに 503 の resting。Gemini の回数は 0", async () => {
    setGeminiKey(undefined);
    const fetchSpy = stubNoFetch();
    const outcome = await call(start());
    expect(outcome.response.status).toBe(503);
    expect(outcome.json).toEqual({ ok: false, error: "resting" });
    const log = expectOneOjiLine(outcome);
    expect(log).toMatchObject({ result: "resting" });
    expect(log).not.toHaveProperty("geminiStatus");
    expect(fetchSpy.calls()).toBe(0);
    expect(await consultationRows()).toEqual([expect.objectContaining({ status: "failed", counted: 1, gemini_calls: 0 })]);
  });

  it("打ち切り → 504 の timeout", async () => {
    stubGemini(() => Promise.reject(timeoutError()));
    const outcome = await call(start());
    expect(outcome.response.status).toBe(504);
    expect(outcome.json).toEqual({ ok: false, error: "timeout" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ result: "timeout" });
    expect(await consultationRows()).toEqual([expect.objectContaining({ status: "failed", gemini_calls: 1 })]);
  });

  it.each([
    ["500", () => new Response("synthetic gemini error", { status: 500 })],
    ["400", () => new Response("{}", { status: 400 })],
    ["通信の失敗", () => Promise.reject(new TypeError("synthetic network failure"))],
    ["検査に合わない答え（選択肢が1つ）", () => geminiResponse({ ...FIRST_OUTPUT, choices: ["ひとり"] })],
    ["finishReason が MAX_TOKENS", () => geminiResponse(FIRST_OUTPUT, { finishReason: "MAX_TOKENS" })],
  ])("%s → 502 の failed", async (_name, respond) => {
    stubGemini(respond);
    const outcome = await call(start());
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed" });
    expect(expectOneOjiLine(outcome, ["synthetic gemini error", "synthetic network failure"])).toMatchObject({ result: "failed" });
    expect(await consultationRows()).toEqual([expect.objectContaining({ status: "failed", gemini_calls: 1 })]);
    expect(await turnRows()).toEqual([]);
  });
});

describe("D1 の失敗（500）", () => {
  it("投げずに 500 の server。エラーの1行に D1 のエラーの文・ユーザーの番号が無い。Gemini を呼ばない", async () => {
    await env.DB.prepare(TRIGGER).run();
    const fetchSpy = stubNoFetch();
    const outcome = await call(start());
    expect(outcome.response.status).toBe(500);
    expect(outcome.json).toEqual({ ok: false, error: "server" });
    expect(expectOneOjiLine(outcome, ["synthetic_oji_route_failure"])).toMatchObject({ result: "server" });
    expect(fetchSpy.calls()).toBe(0);
    expect(outcome.errorLines).toHaveLength(1);
    for (const forbidden of ["synthetic_oji_route_failure", "ABORT", String(MARKED_USER_ID)]) {
      expect(outcome.errorLines[0]!.includes(forbidden), forbidden).toBe(false);
    }
  });
});

// Gemini が答えた（費用がかかった）後に、記録が書けなかったとき（M1。research.md R-10、data-model.md の 3.6a）。
// 応答の状態の番号は contracts/http.md のまま（409・500）。使った Gemini の回数とトークンは相談の行に足し、進行中なら failed にする
describe("Gemini の答えの後の記録の失敗（使った回数とトークンを残す）", () => {
  it("Gemini ok → 1問目を記録できない（ほかの要求が相談を終えた）→ 409 の conflict。回数とトークンは足す", async () => {
    stubGemini(async () => {
      await env.DB.prepare(`UPDATE oji_consultations SET status = 'failed'`).run();
      return geminiResponse(FIRST_OUTPUT);
    });
    const outcome = await call(start());
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    expect(await consultationRows()).toEqual([
      expect.objectContaining({ status: "failed", gemini_calls: 1, input_tokens: USAGE.inputTokens, output_tokens: USAGE.outputTokens }),
    ]);
    expect(expectOneOjiLine(outcome, [FIRST_OUTPUT.question])).toMatchObject({ result: "conflict", geminiStatus: 200, ...USAGE });
    expect(await turnRows()).toEqual([]);
  });

  it("Gemini ok → D1 が投げる → 500 の server。相談は failed で、回数とトークンを足す。失敗の行に D1 のエラーの文が無い", async () => {
    stubGemini(async () => {
      await env.DB.prepare(TURN_INSERT_TRIGGER).run();
      return geminiResponse(FIRST_OUTPUT);
    });
    const outcome = await call(start());
    expect(outcome.response.status).toBe(500);
    expect(outcome.json).toEqual({ ok: false, error: "server" });
    expect(await consultationRows()).toEqual([
      expect.objectContaining({ status: "failed", gemini_calls: 1, input_tokens: USAGE.inputTokens, output_tokens: USAGE.outputTokens }),
    ]);
    expect(expectOneOjiLine(outcome, ["synthetic_oji_start_turn_failure"])).toMatchObject({ result: "server", geminiStatus: 200, ...USAGE });
    expect(outcome.errorLines).toHaveLength(1);
    for (const forbidden of ["synthetic_oji_start_turn_failure", "ABORT", String(MARKED_USER_ID)]) {
      expect(outcome.errorLines[0]!.includes(forbidden), forbidden).toBe(false);
    }
  });
});

// ---- F11: 前回の質問と、相談の始めに選ぶもの（US1。FR-002〜FR-006・FR-008・FR-008a・FR-013、research.md R-03・R-08、tasks.md T022） -----

/** 本物の文書の題材・つまみ・お題で、決まった列から選んだ値（経路の期待） */
function expectedVariety(random: Random, previousFirstTopic: string | null): OjiVariety {
  const config = ojiVoiceConfig();
  return planVariety({
    random: quantized(random),
    now: NOW,
    previousFirstTopic,
    topics: config.topics,
    voice: { knobs: config.knobs, greetingTopics: config.greetingTopics },
  });
}

/** 題材の関わるタグ（本物の文書） */
const tagsOf = (topic: string): string[] => ojiVoiceConfig().topics.find((t) => t.name === topic)!.tags;

/** 前回の相談（同じ人・日本語・おすすめまで終わった相談。3問の質問と、1問目の題材を記録した variety_json） */
async function insertPreviousConsultation(firstTopic: string, options: { userId?: number; locale?: "ja" | "en" } = {}): Promise<number> {
  const id = await insertConsultation(options.userId ?? MARKED_USER_ID, { status: "recommended", geminiCalls: 4, locale: options.locale ?? "ja" });
  for (const turnNo of [1, 2, 3]) await insertTurn(id, turnNo, { question: `合成の前回の質問${turnNo}`, answerIndex: 0 });
  const others = ojiVoiceConfig().topics.map((t) => t.name).filter((name) => name !== firstTopic);
  const variety = { ...expectedVariety(() => 0.5, null), topics: [firstTopic, others[0]!, others[1]!] };
  await setVarietyJson(id, JSON.stringify(variety));
  return id;
}

/** 種を 1 から順に試し、条件に合う選んだ値になる最初の種（決まった結果） */
function findSeed(condition: (variety: OjiVariety) => boolean): number {
  for (let seed = 1; seed <= 500; seed += 1) {
    if (condition(expectedVariety(mulberry32(seed), null))) return seed;
  }
  throw new Error("条件に合う種が無い");
}

describe("F11: 前回の質問を読む（FR-006、research.md R-08）", () => {
  it("回数の文（相談の行を作る文）より前に1回だけ読み、1問目の要求の資料の欄に、前回の3問の質問を入れる", async () => {
    await insertPreviousConsultation("エリア");
    const prepare = vi.spyOn(env.DB, "prepare");
    const captured = stubGemini(() => geminiResponse(FIRST_OUTPUT));
    expect((await call(start())).response.status).toBe(200);
    const sqls = prepare.mock.calls.map((args) => String(args[0]));
    const previousReads = sqls.map((sql, index) => ({ sql, index })).filter(({ sql }) => sql.includes("c2.status <> 'rejected'"));
    expect(previousReads, "前回の質問の読み").toHaveLength(1);
    const insertIndex = sqls.findIndex((sql) => sql.startsWith("INSERT INTO oji_consultations "));
    expect(insertIndex, "相談の行を作る文").toBeGreaterThanOrEqual(0);
    expect(previousReads[0]!.index).toBeLessThan(insertIndex);

    const data = dataSectionOf(sentPrompt(captured[0]!).text);
    expect(data).toContain("前回の相談で聞いたこと（今回は違うことから聞く）:");
    for (const turnNo of [1, 2, 3]) expect(data).toContain(`- 合成の前回の質問${turnNo}`);
  });

  it("前回の相談が無ければ、前回の質問の欄を入れない", async () => {
    const captured = stubGemini(() => geminiResponse(FIRST_OUTPUT));
    expect((await call(start())).response.status).toBe(200);
    expect(sentPrompt(captured[0]!).text.includes("前回の相談で聞いたこと")).toBe(false);
  });

  it("ほかの人・ほかの言語の相談の質問は入れない", async () => {
    await insertPreviousConsultation("エリア", { userId: 1 });
    await insertPreviousConsultation("エリア", { locale: "en" });
    const captured = stubGemini(() => geminiResponse(FIRST_OUTPUT));
    expect((await call(start())).response.status).toBe(200);
    expect(sentPrompt(captured[0]!).text.includes("合成の前回の質問")).toBe(false);
  });
});

describe("F11: 相談の始めに選ぶもの（FR-002〜FR-005・FR-008・FR-008a・FR-013、research.md R-03）", () => {
  it("選んだ値（planVariety の結果）を variety_json に記録し、1問目の要求に題材と関わるタグ・選択肢の数・近況のお題・つまみ・時の情報を入れる", async () => {
    fixRandom(mulberry32(7));
    const expected = expectedVariety(mulberry32(7), null);
    const captured = stubGemini(() => geminiResponse(FIRST_OUTPUT));
    const outcome = await call(start());
    expect(outcome.response.status).toBe(200);
    const id = (outcome.json as { consultationId: number }).consultationId;
    expect(parseVariety(await varietyJsonOf(id))).toEqual(expected);

    const { text, schema } = sentPrompt(captured[0]!);
    expect(text).toContain(`1問目の題材: ${expected.topics[0]}（関わるタグ: ${tagsOf(expected.topics[0]).join("・")}）`);
    expect(text).toContain(`選択肢は ${expected.choiceCounts[0]} 個`);
    expect(text).toContain(`近況のお題: ${expected.greetingTopic}`);
    expect(text).toContain(`この相談の口調: ${Object.entries(expected.knobs).map(([name, value]) => `${name}=${value}`).join("、")}`);
    // 日本時間 2026-12-16（水曜）の昼
    expect(text).toContain("今は 平日・昼・冬（日本時間）");
    const choices = (schema as { properties: { choices: { minItems: number; maxItems: number } } }).properties.choices;
    expect(choices).toMatchObject({ minItems: expected.choiceCounts[0], maxItems: expected.choiceCounts[0] });
    // 日付と時刻そのものは入れない
    expect(text.includes("2026")).toBe(false);
  });

  it("前回の1問目の題材を除いて、1問目の題材を選ぶ（除かなければ選ばれる題材でも）", async () => {
    // 0.99 の列では、除かなければ最後の題材が1問目になる
    const withoutExclusion = expectedVariety(() => 0.99, null).topics[0];
    await insertPreviousConsultation(withoutExclusion);
    stubGemini(() => geminiResponse(FIRST_OUTPUT));
    const outcome = await call(start());
    expect(outcome.response.status).toBe(200);
    const recorded = parseVariety(await varietyJsonOf((outcome.json as { consultationId: number }).consultationId));
    expect(recorded).toEqual(expectedVariety(() => 0.99, withoutExclusion));
    expect(recorded!.topics[0]).not.toBe(withoutExclusion);
  });

  it.each([
    ["ja", "おぢにおまかせ"],
    ["en", "Up to Oji"],
  ] as const)("%s: 1問目がおまかせの問なら、Gemini の選択肢の最後に、辞書のおまかせの文を足して返し、記録する", async (locale, omakase) => {
    const seed = findSeed((variety) => variety.omakase[0]);
    fixRandom(mulberry32(seed));
    const captured = stubGemini(() => geminiResponse(FIRST_OUTPUT));
    const outcome = await call(start(newRequestId(), locale));
    expect(outcome.response.status).toBe(200);
    const choices = [...FIRST_OUTPUT.choices, omakase];
    expect(outcome.json).toMatchObject({ ok: true, turn: 1, choices });
    expect((await turnRows())[0]!.choices_json).toBe(JSON.stringify(choices));
    // おまかせの文は Gemini に渡さない（サーバーが足す）
    expect(sentPrompt(captured[0]!).text.includes(omakase)).toBe(false);
  });

  it("おまかせの問で、Gemini の選択肢におまかせの文と同じものがあれば、502 の failed", async () => {
    const seed = findSeed((variety) => variety.omakase[0]);
    fixRandom(mulberry32(seed));
    stubGemini(() => geminiResponse({ ...FIRST_OUTPUT, choices: ["ひとり", "おぢにおまかせ"] }));
    const outcome = await call(start());
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed" });
    expect(await turnRows()).toEqual([]);
  });

  it("二重送信（同じ requestId）では、読んだ値と選んだ値を使わない: 記録の variety_json は1回目のまま、Gemini を呼ばない", async () => {
    const requestId = newRequestId();
    fixRandom(mulberry32(11));
    const captured = stubGemini(() => geminiResponse(FIRST_OUTPUT));
    const first = await call(start(requestId));
    expect(first.response.status).toBe(200);
    const id = (first.json as { consultationId: number }).consultationId;
    const recorded = await varietyJsonOf(id);
    expect(recorded).not.toBeNull();

    // 2回目の前に、ほかの前回の相談と、ほかの乱数の列
    await insertPreviousConsultation("料理");
    fixRandom(mulberry32(12));
    const second = await call(start(requestId));
    expect(second.response.status).toBe(200);
    expect(second.json).toEqual(first.json);
    expect(await varietyJsonOf(id)).toBe(recorded);
    expect(captured).toHaveLength(1);
  });
});
