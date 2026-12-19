// おぢのきまぐれの口の経路のテスト（app/routes/oji-pick.ts。specs/011-oji-variety の contracts/http.md の 3、data-model.md の 3.3、
// research.md R-10、FR-018・FR-019・FR-021、tasks.md T034）。
// ローカルの D1（合成データ）で確かめる。action を直接呼ぶ。共通の部品は test/helpers/oji-route.ts（Gemini の差し替え・時計・キーの上書き・ログ・乱数）。
// 相談の準備は、相談とやりとりの行を直接入れる（1問目まで進んだ、ふつうの相談）。
// - 使える時: その人の進行中のふつうの相談で、1問目に答える前 → Gemini（recommend・pick）を1回 → 200 の recommended（1店）。相談は recommended
// - 回数に数えない（FR-021）: きまぐれの口は相談の行を作らず、日の上限に当たっていても、始めた相談なら使える
// - 404（無い・ほかの人）・409（二重送信・1問目に答えた後・終わった相談。Gemini を呼ばない）・401（未ログイン）・400（本文の誤り）
// - Gemini の失敗・時間切れ・休み・検査に合わない → 502・504・503（相談は failed）
// - きまぐれにした相談に答える口は、書き換えた答え（選択肢に無い番号）でも 409 を返し、相談を rejected にしない（FR-018・FR-019、R-10）
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SessionUser } from "../app/lib/auth/user-context";
import { OJI_USER_DAILY_LIMIT } from "../app/lib/oji/limits";
import type { OjiVariety } from "../app/lib/oji/variety";
import { ojiVoiceConfig } from "../app/lib/oji/voice-config";
import { ownPlanOptionsStatement } from "../app/lib/plans.server";
import * as answersRoute from "../app/routes/oji-answers";
import * as route from "../app/routes/oji-pick";
import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import {
  clearOjiTables,
  consultationRows,
  dataSectionOf,
  expectNoUserValuesSent,
  expectOneOjiLine,
  fixRandom,
  geminiResponse,
  insertConsultation,
  insertTurn,
  jsonRequest,
  MARKED_USER,
  MARKED_USER_ID,
  recommendationRows,
  resetOjiRouteTest,
  restoreOjiRouteTest,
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
} from "./helpers/oji-route";

const PATH = "/oji/pick";

const FIRST_CHOICES = ["ひとり", "ふたり", "大勢"];
/** きまぐれの答え（1店）。店 4 は載せている店 */
const PICK_OUTPUT = { intro: "今日は、おぢのきまぐれだヨ", picks: [{ id: 4, reason: "なんとなく、ここだヨ" }] };

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
/** 載せている店（place_id が付き、非表示でない店）の番号 */
async function listedIds(): Promise<number[]> {
  return (await env.DB.prepare(`SELECT id FROM izakayas WHERE hidden = 0 AND place_id IS NOT NULL ORDER BY id`).all<{ id: number }>()).results.map((r) => r.id);
}

/** Gemini の答えの後の記録の失敗を起こすトリガー */
const RECOMMEND_INSERT_TRIGGER = `CREATE TRIGGER oji_pick_recommend_insert_test BEFORE INSERT ON oji_recommendations BEGIN SELECT RAISE(ABORT, 'synthetic_oji_pick_failure'); END`;
const CONSULTATION_UPDATE_TRIGGER = `CREATE TRIGGER oji_pick_consultation_update_test BEFORE UPDATE ON oji_consultations BEGIN SELECT RAISE(ABORT, 'synthetic_oji_pick_claim_failure'); END`;
const TEST_TRIGGERS = ["oji_pick_recommend_insert_test", "oji_pick_consultation_update_test"];

beforeEach(resetOjiRouteTest);

afterEach(async () => {
  restoreOjiRouteTest();
  for (const name of TEST_TRIGGERS) await env.DB.prepare(`DROP TRIGGER IF EXISTS ${name}`).run();
});

afterAll(clearOjiTables);

const pick = (consultationId: number) => jsonRequest(PATH, { consultationId });
const call = (request: Request, user: SessionUser | null = MARKED_USER) => runRouteAction(route.action, request, user);

/** 1問目まで進んだ、ふつうの相談（行を直接入れる。Gemini の回数 1）。選択肢は3つ */
async function consultationAtTurn1(userId = MARKED_USER_ID, locale: "ja" | "en" = "ja"): Promise<number> {
  const id = await insertConsultation(userId, { status: "in_progress", geminiCalls: 1, locale });
  await insertTurn(id, 1, { question: "何人で、呑むのカナ？", choices: FIRST_CHOICES });
  return id;
}

/** 相談の行の種類（kind） */
async function kindOf(consultationId: number): Promise<string | null> {
  const row = await env.DB.prepare(`SELECT kind FROM oji_consultations WHERE id = ?1`).bind(consultationId).first<{ kind: string }>();
  return row?.kind ?? null;
}

/** 記録の選んだ値（つまみの確かめに使う） */
function recordedVariety(): OjiVariety {
  const config = ojiVoiceConfig();
  return {
    topics: ["エリア", "呑み方", "料理"],
    choiceCounts: [3, 4, 2],
    omakase: [false, true, false],
    knobs: Object.fromEntries(config.knobs.map((knob) => [knob.name, knob.values[1]!])),
    greetingTopic: config.greetingTopics[0]!,
    time: { day: "土曜", band: "深夜", season: "夏" },
  };
}

const knobsText = (variety: OjiVariety): string =>
  `この相談の口調: ${Object.entries(variety.knobs).map(([name, value]) => `${name}=${value}`).join("、")}`;

/** 要求の資料の欄の店の行の番号（出た順） */
const shopIdsOf = (text: string): number[] =>
  dataSectionOf(text)
    .split("\n")
    .filter((line) => line.startsWith("- 番号 "))
    .map((line) => Number(line.slice("- 番号 ".length).split("｜")[0]));

describe("loader と方法", () => {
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

  it.each(["GET", "PUT"])("%s は 404（ログインの確かめより前）。kind を変えず Gemini を呼ばない", async (method) => {
    const id = await consultationAtTurn1();
    const fetchSpy = stubNoFetch();
    for (const user of [null, MARKED_USER]) {
      expect((await call(jsonRequest(PATH, { consultationId: id }, { method }), user)).response.status).toBe(404);
    }
    expect(fetchSpy.calls()).toBe(0);
    expect(await kindOf(id)).toBe("normal");
  });
});

describe("ログインと本文（Gemini を呼ばない・kind を変えない）", () => {
  it("未ログイン: 401 の unauthenticated。type: oji の行を出さない", async () => {
    const id = await consultationAtTurn1();
    const fetchSpy = stubNoFetch();
    const outcome = await call(pick(id), null);
    expect(outcome.response.status).toBe(401);
    expect(outcome.json).toEqual({ ok: false, error: "unauthenticated" });
    expect(outcome.ojiLines).toEqual([]);
    expect(fetchSpy.calls()).toBe(0);
    expect(await kindOf(id)).toBe("normal");
  });

  it.each([
    ["JSON でない", "これは JSON ではない", "application/json"],
    ["Content-Type が JSON でない", JSON.stringify({ consultationId: 1 }), "text/plain"],
    ["consultationId が無い", JSON.stringify({}), "application/json"],
    ["consultationId が 0", JSON.stringify({ consultationId: 0 }), "application/json"],
    ["consultationId が整数でない", JSON.stringify({ consultationId: 1.5 }), "application/json"],
    ["consultationId が大きすぎる", JSON.stringify({ consultationId: 1_000_000_000 }), "application/json"],
    ["ほかの項目（turn）がある", JSON.stringify({ consultationId: 1, turn: 1 }), "application/json"],
    ["ほかの項目（userId）がある", JSON.stringify({ consultationId: 1, userId: 1 }), "application/json"],
  ])("本文の誤り（%s）は 400 の invalid", async (_name, body, contentType) => {
    const id = await consultationAtTurn1();
    const fetchSpy = stubNoFetch();
    const outcome = await call(jsonRequest(PATH, body, { contentType }));
    expect(outcome.response.status).toBe(400);
    expect(outcome.json).toEqual({ ok: false, error: "invalid" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ type: "oji", step: "pick", result: "invalid" });
    expect(fetchSpy.calls()).toBe(0);
    expect(await kindOf(id)).toBe("normal");
  });
});

describe("使える時（200 の recommended。1店）", () => {
  it("1問目に答える前のふつうの相談: Gemini（recommend・pick）を1回呼び、1店と旅程表と othersLeft 2 を返す。相談は recommended・kind は pick", async () => {
    const id = await consultationAtTurn1();
    const planIds = (await ownPlanOptionsStatement(env.DB, MARKED_USER_ID).all<{ id: number; name: string | null }>()).results;
    const captured = stubGemini(() => geminiResponse(PICK_OUTPUT));
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toEqual({
      ok: true,
      kind: "recommended",
      reaction: null,
      intro: PICK_OUTPUT.intro,
      izakayas: [{ id: 4, name: nameOf(4), reason: PICK_OUTPUT.picks[0]!.reason }],
      plans: planIds.map((plan) => ({ id: plan.id, name: plan.name })),
      othersLeft: 2,
    });
    expect(captured).toHaveLength(1);
    expect((await consultationRows())[0]).toMatchObject({
      status: "recommended",
      counted: 1,
      gemini_calls: 2,
      input_tokens: USAGE.inputTokens,
      output_tokens: USAGE.outputTokens,
    });
    expect(await kindOf(id)).toBe("pick");
    // 1問目の答えは空のまま。すすめた店は round 0・position 0
    expect((await turnRows()).map((t) => [t.turn_no, t.answer_index])).toEqual([[1, null]]);
    expect(await recommendationRows()).toEqual([{ consultation_id: id, izakaya_id: 4, position: 0, reason: PICK_OUTPUT.picks[0]!.reason }]);
    expect((await env.DB.prepare(`SELECT round FROM oji_recommendations`).all<{ round: number }>()).results).toEqual([{ round: 0 }]);
    const log = expectOneOjiLine(outcome, [PICK_OUTPUT.intro, PICK_OUTPUT.picks[0]!.reason, nameOf(4)]);
    expect(log).toMatchObject({ step: "pick", result: "ok", geminiStatus: 200, inputTokens: USAGE.inputTokens, outputTokens: USAGE.outputTokens });
  });

  it("旅程表のある人には、その人の旅程表だけを返す（ほかの人の旅程表は入れない）", async () => {
    const id = await consultationAtTurn1(USER_1.id);
    const own = (await ownPlanOptionsStatement(env.DB, USER_1.id).all<{ id: number; name: string | null }>()).results;
    expect(own.length).toBeGreaterThan(0);
    stubGemini(() => geminiResponse(PICK_OUTPUT));
    const outcome = await call(pick(id), USER_1);
    expect(outcome.response.status).toBe(200);
    expect((outcome.json as { plans: unknown }).plans).toEqual(own.map((plan) => ({ id: plan.id, name: plan.name })));
  });

  it("要求は recommend の pick: 店は1店の形、やりとりは渡さない、載せている店が全部、時の情報とつまみを入れる。ユーザーの値を送らない", async () => {
    const id = await consultationAtTurn1();
    const variety = recordedVariety();
    await setVarietyJson(id, JSON.stringify(variety));
    const captured = stubGemini(() => geminiResponse(PICK_OUTPUT));
    expect((await call(pick(id))).response.status).toBe(200);
    const { text, schema } = sentPrompt(captured[0]!);
    // 店は1店だけ（contracts/gemini.md の 4）
    expect((schema as { properties: { picks: { minItems: number; maxItems: number } } }).properties.picks).toMatchObject({ minItems: 1, maxItems: 1 });
    // 反応は求めない
    expect((schema as { properties: Record<string, unknown> }).properties.reaction).toBeUndefined();
    expect(text).toContain("質問をせずに");
    // やりとり（1問目の質問と選択肢）は渡さない
    const data = dataSectionOf(text);
    expect(data).toContain("（まだ無い）");
    expect(data.includes("何人で、呑むのカナ？")).toBe(false);
    for (const choice of FIRST_CHOICES) expect(data.includes(choice), choice).toBe(false);
    // 載せている店が全部、1回ずつ
    expect([...shopIdsOf(text)].sort((a, b) => a - b)).toEqual(await listedIds());
    // 時の情報は、その要求を受けた時の日本時間（記録の time ではない）。つまみは記録のもの
    expect(text).toContain("今は 平日・昼・冬（日本時間）");
    expect(text.includes("土曜・深夜・夏")).toBe(false);
    expect(text).toContain(knobsText(variety));
    expectNoUserValuesSent(captured);
  });

  it("記録の選んだ値が読めない相談（F10 の相談・形が合わない）でも、つまみなしの要求で使える", async () => {
    const id = await consultationAtTurn1();
    await setVarietyJson(id, "{壊れた");
    const captured = stubGemini(() => geminiResponse(PICK_OUTPUT));
    expect((await call(pick(id))).response.status).toBe(200);
    expect(sentPrompt(captured[0]!).text.includes("この相談の口調:")).toBe(false);
  });

  it("店の並びを乱数で混ぜる（乱数で並びが変わり、どの並びでも載せている店が全部）", async () => {
    const orders: number[][] = [];
    const listed = await listedIds();
    for (const value of [0, 0.99]) {
      await clearOjiTables();
      const id = await consultationAtTurn1();
      fixRandom(() => value);
      const captured = stubGemini(() => geminiResponse(PICK_OUTPUT));
      expect((await call(pick(id))).response.status).toBe(200);
      const ids = shopIdsOf(sentPrompt(captured[0]!).text);
      expect([...ids].sort((a, b) => a - b)).toEqual(listed);
      orders.push(ids);
    }
    expect(orders[0]).not.toEqual(orders[1]);
  });

  it.each(["ja", "en"] as const)("%s: 要求の言語は、相談の言語", async (locale) => {
    const id = await consultationAtTurn1(MARKED_USER_ID, locale);
    const captured = stubGemini(() => geminiResponse(PICK_OUTPUT));
    expect((await call(pick(id))).response.status).toBe(200);
    expect(sentPrompt(captured[0]!).text.includes("利用者は英語の画面で相談している")).toBe(locale === "en");
  });

  it("載せていない店を返したら捨てる。載せている店が残らなければ 502 の failed（相談は failed）", async () => {
    const id = await consultationAtTurn1();
    stubGemini(() => geminiResponse({ intro: "それなら、ここだヨ", picks: [{ id: 8, reason: "非表示の店" }] }));
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed" });
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 2 });
    expect(await recommendationRows()).toEqual([]);
  });
});

describe("回数に数えない（FR-021）", () => {
  it("きまぐれの口は相談の行を作らず、その日の数え（counted = 1 の行の数）を変えない", async () => {
    const id = await consultationAtTurn1();
    const count = async () =>
      (await env.DB.prepare(`SELECT COUNT(*) AS n FROM oji_consultations WHERE user_id = ?1 AND counted = 1`).bind(MARKED_USER_ID).first<{ n: number }>())!.n;
    const before = await count();
    stubGemini(() => geminiResponse(PICK_OUTPUT));
    expect((await call(pick(id))).response.status).toBe(200);
    expect(await count()).toBe(before);
    expect(await consultationRows()).toHaveLength(1);
  });

  it("その日の上限（1人）に当たっていても、始めた相談なら使える", async () => {
    // 上限ぶんの数えた行（そのうちの1つが、1問目まで進んだ相談）
    for (let i = 0; i < OJI_USER_DAILY_LIMIT - 1; i += 1) await insertConsultation(MARKED_USER_ID, { status: "recommended", geminiCalls: 4 });
    const id = await consultationAtTurn1();
    stubGemini(() => geminiResponse(PICK_OUTPUT));
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toMatchObject({ ok: true, kind: "recommended" });
    const rows = await consultationRows();
    expect(rows).toHaveLength(OJI_USER_DAILY_LIMIT);
    expect(rows.filter((row) => row.counted === 1)).toHaveLength(OJI_USER_DAILY_LIMIT);
  });
});

describe("無い・ほかの人の相談（404。Gemini を呼ばない）", () => {
  it("ほかの人の相談は 404 の not_found。kind を変えない", async () => {
    const id = await consultationAtTurn1(USER_1.id);
    const fetchSpy = stubNoFetch();
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(404);
    expect(outcome.json).toEqual({ ok: false, error: "not_found" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ step: "pick", result: "not_found" });
    expect(fetchSpy.calls()).toBe(0);
    expect(await kindOf(id)).toBe("normal");
    expect((await consultationRows())[0]).toMatchObject({ status: "in_progress", gemini_calls: 1 });
  });

  it("無い相談は 404 の not_found", async () => {
    const id = await consultationAtTurn1();
    const fetchSpy = stubNoFetch();
    const outcome = await call(pick(id + 100));
    expect(outcome.response.status).toBe(404);
    expect(outcome.json).toEqual({ ok: false, error: "not_found" });
    expect(fetchSpy.calls()).toBe(0);
  });
});

describe("使えない相談（409 の conflict。Gemini を呼ばない）", () => {
  it("二重送信: 1回目の後の2回目は 409。Gemini は1回だけ", async () => {
    const id = await consultationAtTurn1();
    const captured = stubGemini(() => geminiResponse(PICK_OUTPUT));
    expect((await call(pick(id))).response.status).toBe(200);
    const second = await call(pick(id));
    expect(second.response.status).toBe(409);
    expect(second.json).toEqual({ ok: false, error: "conflict" });
    expect(expectOneOjiLine(second)).toMatchObject({ step: "pick", result: "conflict" });
    expect(captured).toHaveLength(1);
    expect(await recommendationRows()).toHaveLength(1);
  });

  it("同時の2回: 1回だけが Gemini を呼び、もう1回は 409", async () => {
    const id = await consultationAtTurn1();
    const captured = stubGemini(() => geminiResponse(PICK_OUTPUT));
    const outcomes = await Promise.all([call(pick(id)), call(pick(id))]);
    expect(outcomes.map((o) => o.response.status).sort()).toEqual([200, 409]);
    expect(captured).toHaveLength(1);
    expect(await recommendationRows()).toHaveLength(1);
  });

  it("1問目に答えた後（2問目がある）は 409。kind を変えない", async () => {
    const id = await insertConsultation(MARKED_USER_ID, { status: "in_progress", geminiCalls: 2 });
    await insertTurn(id, 1, { choices: FIRST_CHOICES, answerIndex: 0 });
    await insertTurn(id, 2);
    const fetchSpy = stubNoFetch();
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    expect(fetchSpy.calls()).toBe(0);
    expect(await kindOf(id)).toBe("normal");
  });

  it("1問目に答えた（まだ2問目が無い）相談も 409", async () => {
    const id = await insertConsultation(MARKED_USER_ID, { status: "in_progress", geminiCalls: 1 });
    await insertTurn(id, 1, { choices: FIRST_CHOICES, answerIndex: 1 });
    const fetchSpy = stubNoFetch();
    expect((await call(pick(id))).response.status).toBe(409);
    expect(fetchSpy.calls()).toBe(0);
  });

  it("1問目がまだ無い相談は 409", async () => {
    const id = await insertConsultation(MARKED_USER_ID, { status: "in_progress", geminiCalls: 0 });
    const fetchSpy = stubNoFetch();
    expect((await call(pick(id))).response.status).toBe(409);
    expect(fetchSpy.calls()).toBe(0);
  });

  it.each(["recommended", "failed", "rejected", "limited"])("終わった相談（%s）は 409", async (status) => {
    const id = await insertConsultation(MARKED_USER_ID, { status, geminiCalls: 1 });
    await insertTurn(id, 1, { choices: FIRST_CHOICES });
    const fetchSpy = stubNoFetch();
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    expect(fetchSpy.calls()).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status, gemini_calls: 1 });
    expect(await kindOf(id)).toBe("normal");
  });
});

describe("Gemini の結果（R-07。相談は failed）", () => {
  it("打ち切り → 504 の timeout。Gemini の回数は足す", async () => {
    const id = await consultationAtTurn1();
    stubGemini(() => Promise.reject(timeoutError()));
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(504);
    expect(outcome.json).toEqual({ ok: false, error: "timeout" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ step: "pick", result: "timeout" });
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 2 });
    expect(await kindOf(id)).toBe("pick");
  });

  it("429 → 503 の resting", async () => {
    const id = await consultationAtTurn1();
    stubGemini(() => new Response("{}", { status: 429 }));
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(503);
    expect(outcome.json).toEqual({ ok: false, error: "resting" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ step: "pick", result: "resting", geminiStatus: 429 });
    expect((await consultationRows())[0]).toMatchObject({ status: "failed" });
  });

  it("キーが無い → 呼ばずに 503 の resting。Gemini の回数は足さない", async () => {
    const id = await consultationAtTurn1();
    setGeminiKey(undefined);
    const fetchSpy = stubNoFetch();
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(503);
    expect(outcome.json).toEqual({ ok: false, error: "resting" });
    expect(fetchSpy.calls()).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 1 });
  });

  it("ほかの失敗（500）→ 502 の failed", async () => {
    const id = await consultationAtTurn1();
    stubGemini(() => new Response("synthetic", { status: 500 }));
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed" });
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 2 });
  });

  it("検査に合わない答え（店が2つ）→ 502 の failed", async () => {
    const id = await consultationAtTurn1();
    stubGemini(() =>
      geminiResponse({
        intro: "それなら、ここだヨ",
        picks: [
          { id: 4, reason: "合成の理由" },
          { id: 1, reason: "合成の理由" },
        ],
      }),
    );
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed" });
    expect((await consultationRows())[0]).toMatchObject({ status: "failed" });
    expect(await recommendationRows()).toEqual([]);
  });
});

describe("載せている店が 0 件", () => {
  it("Gemini を呼ばずに 502 の failed（相談は failed）", async () => {
    const id = await consultationAtTurn1();
    await env.DB.prepare(`UPDATE izakayas SET hidden = 1`).run();
    const fetchSpy = stubNoFetch();
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed" });
    expect(fetchSpy.calls()).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 1 });
  });
});

describe("D1 の失敗と、Gemini の答えの後の記録の失敗", () => {
  it("持ち分を取る文が投げる → 500 の server。エラーの1行に D1 のエラーの文が無い。Gemini を呼ばない", async () => {
    const id = await consultationAtTurn1();
    await env.DB.prepare(CONSULTATION_UPDATE_TRIGGER).run();
    const fetchSpy = stubNoFetch();
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(500);
    expect(outcome.json).toEqual({ ok: false, error: "server" });
    expect(expectOneOjiLine(outcome, ["synthetic_oji_pick_claim_failure"])).toMatchObject({ step: "pick", result: "server" });
    expect(fetchSpy.calls()).toBe(0);
    expect(outcome.errorLines.length).toBeGreaterThanOrEqual(1);
    for (const line of outcome.errorLines) {
      for (const forbidden of ["synthetic_oji_pick_claim_failure", "ABORT", String(MARKED_USER_ID)]) expect(line.includes(forbidden), forbidden).toBe(false);
    }
  });

  it("Gemini ok → 記録できない（ほかの要求が相談を終えた）→ 409 の conflict。回数とトークンは足す（状態はほかの要求のまま）", async () => {
    const id = await consultationAtTurn1();
    stubGemini(async () => {
      await env.DB.prepare(`UPDATE oji_consultations SET status = 'failed' WHERE id = ?1`).bind(id).run();
      return geminiResponse(PICK_OUTPUT);
    });
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ step: "pick", result: "conflict", geminiStatus: 200 });
    expect((await consultationRows())[0]).toMatchObject({
      status: "failed",
      gemini_calls: 2,
      input_tokens: USAGE.inputTokens,
      output_tokens: USAGE.outputTokens,
    });
    expect(await recommendationRows()).toEqual([]);
  });

  it("Gemini ok → D1 が投げる → 500 の server。相談は failed で、回数とトークンを足す。失敗の行に D1 のエラーの文が無い", async () => {
    const id = await consultationAtTurn1();
    await env.DB.prepare(RECOMMEND_INSERT_TRIGGER).run();
    stubGemini(() => geminiResponse(PICK_OUTPUT));
    const outcome = await call(pick(id));
    expect(outcome.response.status).toBe(500);
    expect(outcome.json).toEqual({ ok: false, error: "server" });
    expect(expectOneOjiLine(outcome, ["synthetic_oji_pick_failure"])).toMatchObject({ step: "pick", result: "server" });
    expect((await consultationRows())[0]).toMatchObject({
      status: "failed",
      gemini_calls: 2,
      input_tokens: USAGE.inputTokens,
      output_tokens: USAGE.outputTokens,
    });
    for (const line of outcome.errorLines) {
      for (const forbidden of ["synthetic_oji_pick_failure", "ABORT", String(MARKED_USER_ID)]) expect(line.includes(forbidden), forbidden).toBe(false);
    }
  });
});

describe("きまぐれにした相談に答える口（FR-018・FR-019、R-10）", () => {
  const answer = (consultationId: number, choice: number) => jsonRequest("/oji/answers", { consultationId, turn: 1, choice });
  const callAnswer = (request: Request) => runRouteAction(answersRoute.action, request, MARKED_USER);

  it("きまぐれの後に、書き換えた答え（選択肢に無い番号）でも、ふつうの答えでも 409。相談を rejected にせず、答えを書かない", async () => {
    const id = await consultationAtTurn1();
    const captured = stubGemini(() => geminiResponse(PICK_OUTPUT));
    expect((await call(pick(id))).response.status).toBe(200);
    for (const choice of [FIRST_CHOICES.length + 1, 0]) {
      const outcome = await callAnswer(answer(id, choice));
      expect(outcome.response.status, String(choice)).toBe(409);
      expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    }
    // 答える口は Gemini を呼ばない（呼んだのは、きまぐれの1回だけ）
    expect(captured).toHaveLength(1);
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 2 });
    expect((await turnRows())[0]!.answer_index).toBeNull();
  });

  it("きまぐれの Gemini を待っている間に届いた書き換えた答えも 409（進行中のきまぐれの相談を rejected にしない）。きまぐれはそのまま通る", async () => {
    const id = await consultationAtTurn1();
    const during: { status: number; json: unknown }[] = [];
    stubGemini(async () => {
      const outcome = await callAnswer(answer(id, FIRST_CHOICES.length + 1));
      during.push({ status: outcome.response.status, json: outcome.json });
      return geminiResponse(PICK_OUTPUT);
    });
    const outcome = await call(pick(id));
    expect(during).toEqual([{ status: 409, json: { ok: false, error: "conflict" } }]);
    expect(outcome.response.status).toBe(200);
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended" });
  });
});
