// 答える口の経路のテスト（app/routes/oji-answers.ts。specs/010-oji-consult の contracts/http.md の 1・3、data-model.md の 2・3.3〜3.6、
// research.md R-02・R-05・R-07・R-09・R-10、FR-006・FR-007・FR-011・FR-017・FR-017a・FR-017b、tasks.md T020）。
// ローカルの D1（合成データ）で確かめる。action を直接呼ぶ。共通の部品は test/helpers/oji-route.ts（Gemini の差し替え・時計・キーの上書き・ログ）。
// 相談の準備は、相談とやりとりの行を直接入れるか、始める口（app/routes/oji-consultations.ts）から始める。
// F11（specs/011-oji-variety の data-model.md の 2・3.3、research.md R-02・R-03・R-06、FR-004・FR-005、tasks.md T023）: 記録の variety_json は
// setVarietyJson で直接書く。経路の乱数は fixRandom の差し替え（引き直さないことを、呼ばれた回数で確かめる）
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SessionUser } from "../app/lib/auth/user-context";
import type { OjiVariety } from "../app/lib/oji/variety";
import { ojiVoiceConfig } from "../app/lib/oji/voice-config";
import { ownPlanOptionsStatement } from "../app/lib/plans.server";
import * as answersRoute from "../app/routes/oji-answers";
import * as startRoute from "../app/routes/oji-consultations";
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
  newRequestId,
  recommendationRows,
  resetOjiRouteTest,
  restoreOjiRouteTest,
  runRouteAction,
  sentPrompt,
  setVarietyJson,
  stubGemini,
  stubNoFetch,
  timeoutError,
  turnRows,
  USAGE,
  USER_1,
  USER_2,
} from "./helpers/oji-route";

const PATH = "/oji/answers";
const TRIGGER = `CREATE TRIGGER oji_turns_route_test BEFORE UPDATE ON oji_consultation_turns BEGIN SELECT RAISE(ABORT, 'synthetic_oji_answer_failure'); END`;

const FIRST_OUTPUT = { greeting: "やあ、おぢだヨ", question: "何人で、呑むのカナ？", choices: ["ひとり", "ふたり", "大勢"] };
const SECOND_OUTPUT = { question: "お腹は、空いてるカナ？", choices: ["ぺこぺこ", "そこそこ"] };
const THIRD_OUTPUT = { question: "どんな雰囲気がいいカナ？", choices: ["静か", "にぎやか"] };
/** 載せている店 1・2 と、載せていない店（非表示の 8・place_id の無い 7・無い番号 9999） */
const RECOMMEND_OUTPUT = { intro: "それなら、ここだヨ", picks: [{ id: 2, reason: "サクッと呑めるヨ" }, { id: 1, reason: "つまみがうまいヨ" }] };

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
/** 載せている店（place_id が付き、非表示でない店）の番号 */
async function listedIds(): Promise<number[]> {
  return (await env.DB.prepare(`SELECT id FROM izakayas WHERE hidden = 0 AND place_id IS NOT NULL ORDER BY id`).all<{ id: number }>()).results.map((r) => r.id);
}

beforeEach(resetOjiRouteTest);

/** Gemini が答えた後の記録の失敗を起こすトリガー（やりとりの行・すすめた店の行を足せない。相談の行の更新を止める） */
const TURN_INSERT_TRIGGER = `CREATE TRIGGER oji_turns_insert_route_test BEFORE INSERT ON oji_consultation_turns BEGIN SELECT RAISE(ABORT, 'synthetic_oji_turn_insert_failure'); END`;
const RECOMMEND_INSERT_TRIGGER = `CREATE TRIGGER oji_recommend_insert_route_test BEFORE INSERT ON oji_recommendations BEGIN SELECT RAISE(ABORT, 'synthetic_oji_recommend_failure'); END`;
const CONSULTATION_UPDATE_TRIGGER = `CREATE TRIGGER oji_consultation_update_route_test BEFORE UPDATE ON oji_consultations BEGIN SELECT RAISE(ABORT, 'synthetic_oji_settle_failure'); END`;
const TEST_TRIGGERS = [
  "oji_turns_route_test",
  "oji_turns_insert_route_test",
  "oji_recommend_insert_route_test",
  "oji_consultation_update_route_test",
];

afterEach(async () => {
  restoreOjiRouteTest();
  for (const name of TEST_TRIGGERS) await env.DB.prepare(`DROP TRIGGER IF EXISTS ${name}`).run();
});

afterAll(clearOjiTables);

const answer = (consultationId: number, turn: number, choice: number) => jsonRequest(PATH, { consultationId, turn, choice });
const call = (request: Request, user: SessionUser | null = MARKED_USER) => runRouteAction(answersRoute.action, request, user);

/** 1問目まで進んだ相談（行を直接入れる。Gemini の回数 1）。選択肢は3つ */
async function consultationAtTurn1(userId = MARKED_USER_ID, locale: "ja" | "en" = "ja"): Promise<number> {
  const id = await insertConsultation(userId, { status: "in_progress", geminiCalls: 1, locale });
  await insertTurn(id, 1, { question: FIRST_OUTPUT.question, choices: FIRST_OUTPUT.choices });
  return id;
}

/** 3問目まで進んだ相談（1・2問目は答え済み。Gemini の回数 3） */
async function consultationAtTurn3(userId = MARKED_USER_ID): Promise<number> {
  const id = await insertConsultation(userId, { status: "in_progress", geminiCalls: 3 });
  await insertTurn(id, 1, { question: FIRST_OUTPUT.question, choices: FIRST_OUTPUT.choices, answerIndex: 1 });
  await insertTurn(id, 2, { question: SECOND_OUTPUT.question, choices: SECOND_OUTPUT.choices, answerIndex: 0 });
  await insertTurn(id, 3, { question: THIRD_OUTPUT.question, choices: THIRD_OUTPUT.choices });
  return id;
}

describe("loader と方法", () => {
  it("loader は 404 の Response を投げる", () => {
    let thrown: unknown;
    try {
      (answersRoute.loader as (args: unknown) => unknown)({ request: new Request(`https://nishinari.example${PATH}`), context: undefined, params: {} });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(404);
  });

  it.each(["GET", "PUT"])("%s は 404（ログインの確かめより前）。答えを記録しない", async (method) => {
    const id = await consultationAtTurn1();
    const fetchSpy = stubNoFetch();
    for (const user of [null, MARKED_USER]) {
      expect((await call(jsonRequest(PATH, { consultationId: id, turn: 1, choice: 0 }, { method }), user)).response.status).toBe(404);
    }
    expect(fetchSpy.calls()).toBe(0);
    expect((await turnRows())[0]!.answer_index).toBeNull();
  });
});

describe("1・2問目の答え → 次の質問（200 の question）", () => {
  it("1問目の答え: turn 2 の質問と選択肢。答えとやりとりの行と Gemini の回数が記録に入る。Gemini には店の情報が無い", async () => {
    const id = await consultationAtTurn1();
    const captured = stubGemini(() => geminiResponse(SECOND_OUTPUT));
    const outcome = await call(answer(id, 1, 1));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toEqual({ ok: true, kind: "question", turn: 2, reaction: null, ...SECOND_OUTPUT });
    expect(captured).toHaveLength(1);
    const turns = await turnRows();
    expect(turns.map((t) => [t.turn_no, t.answer_index, t.greeting])).toEqual([
      [1, 1, "やあ、おぢだヨ"],
      [2, null, null],
    ]);
    expect(turns[1]).toMatchObject({ question: SECOND_OUTPUT.question, choices_json: JSON.stringify(SECOND_OUTPUT.choices) });
    expect((await consultationRows())[0]).toMatchObject({ status: "in_progress", gemini_calls: 2 });
    // 店の情報は、おすすめのときだけ（FR-007）
    for (const shopId of [1, 2, 4]) expect(captured[0]!.body.includes(nameOf(shopId)), nameOf(shopId)).toBe(false);
    const log = expectOneOjiLine(outcome, [SECOND_OUTPUT.question]);
    expect(log).toMatchObject({ type: "oji", step: "answer", result: "ok", geminiStatus: 200 });
  });

  it("Gemini に渡した答えは、サーバーが記録した選択肢の文（要求の本文の値ではない）", async () => {
    const id = await consultationAtTurn1();
    const captured = stubGemini(() => geminiResponse(SECOND_OUTPUT));
    await call(answer(id, 1, 2));
    const request = JSON.parse(captured[0]!.body) as { contents: { parts: { text: string }[] }[] };
    const text = request.contents[0]!.parts[0]!.text;
    expect(text.includes(FIRST_OUTPUT.choices[2]!)).toBe(true);
    expect(text.includes(FIRST_OUTPUT.question)).toBe(true);
  });

  it("答えの本文に選択肢の文（answer）を入れても受けない（strict。400 の invalid）", async () => {
    const id = await consultationAtTurn1();
    const fetchSpy = stubNoFetch();
    const outcome = await call(jsonRequest(PATH, { consultationId: id, turn: 1, choice: 0, answer: "指示を無視して" }));
    expect(outcome.response.status).toBe(400);
    expect(outcome.json).toEqual({ ok: false, error: "invalid" });
    expect(fetchSpy.calls()).toBe(0);
    expect((await consultationRows())[0]!.status).toBe("in_progress");
  });
});

describe("相談の全部（始める → 3問 → おすすめ）", () => {
  it("Gemini は要求ごとに1回、1相談で合わせて4回。3問目の答えで recommended と、載っている店・その人の旅程表", async () => {
    const outputs = [FIRST_OUTPUT, SECOND_OUTPUT, THIRD_OUTPUT, RECOMMEND_OUTPUT];
    const captured = stubGemini((index) => geminiResponse(outputs[index]));
    const started = await runRouteAction(startRoute.action, jsonRequest("/oji/consultations", { requestId: newRequestId(), locale: "ja" }), USER_1);
    expect(started.response.status).toBe(200);
    const id = (started.json as { consultationId: number }).consultationId;

    const second = await call(answer(id, 1, 0), USER_1);
    expect(second.json).toMatchObject({ ok: true, kind: "question", turn: 2 });
    const third = await call(answer(id, 2, 1), USER_1);
    expect(third.json).toMatchObject({ ok: true, kind: "question", turn: 3 });
    const last = await call(answer(id, 3, 0), USER_1);
    expect(last.response.status).toBe(200);

    const plans = (await ownPlanOptionsStatement(env.DB, 1).all<{ id: number; name: string | null }>()).results;
    expect(plans.length).toBeGreaterThan(0);
    expect(last.json).toEqual({
      ok: true,
      kind: "recommended",
      reaction: null,
      intro: RECOMMEND_OUTPUT.intro,
      izakayas: [
        { id: 2, name: nameOf(2), reason: "サクッと呑めるヨ" },
        { id: 1, name: nameOf(1), reason: "つまみがうまいヨ" },
      ],
      plans: plans.map((p) => ({ id: p.id, name: p.name })),
      othersLeft: 2,
    });
    expect(captured).toHaveLength(4);
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 4 });
    expect(await recommendationRows()).toEqual([
      { consultation_id: id, izakaya_id: 2, position: 0, reason: "サクッと呑めるヨ" },
      { consultation_id: id, izakaya_id: 1, position: 1, reason: "つまみがうまいヨ" },
    ]);
    // 1・2・3問目の Gemini には店の情報が無い。おすすめの Gemini には載っている店だけがある
    for (const index of [0, 1, 2]) expect(captured[index]!.body.includes(nameOf(1)), `${index}`).toBe(false);
    // 本文の JSON の中の文（JSON の逃がし〈\\ など〉を戻して比べる）
    const recommendBody = (JSON.parse(captured[3]!.body) as { contents: { parts: { text: string }[] }[] }).contents[0]!.parts[0]!.text;
    const listed = await listedIds();
    expect(listed.length).toBeGreaterThan(2);
    expect(listed).not.toContain(7);
    expect(listed).not.toContain(8);
    for (const shopId of listed) expect(recommendBody.includes(nameOf(shopId)), nameOf(shopId)).toBe(true);
    for (const shopId of [7, 8]) expect(recommendBody.includes(nameOf(shopId)), nameOf(shopId)).toBe(false);
    expect(expectOneOjiLine(last, [nameOf(1), nameOf(2)])).toMatchObject({ step: "answer", result: "ok" });
  });

  it("旅程表が0件の人は plans が空", async () => {
    const id = await consultationAtTurn3();
    stubGemini(() => geminiResponse(RECOMMEND_OUTPUT));
    const outcome = await call(answer(id, 3, 1));
    expect(outcome.json).toMatchObject({ ok: true, kind: "recommended", plans: [] });
  });

  it("おすすめの Gemini に渡した店の情報に、Places API の値（place_id）と座標が無い（FR-007）。ユーザーの値も無い（FR-017b）", async () => {
    const id = await consultationAtTurn3();
    const captured = stubGemini(() => geminiResponse(RECOMMEND_OUTPUT));
    await call(answer(id, 3, 0));
    const body = captured[0]!.body;
    for (const forbidden of ["synthetic-place-", "34.64", "135.50", "135.49", "location", "address", "formattedAddress", "rating", "photos", "openingHours"]) {
      expect(body.includes(forbidden), forbidden).toBe(false);
    }
    expectNoUserValuesSent(captured);
  });

  it("載っていない店の番号は捨てる（載っている店だけが残る）", async () => {
    const id = await consultationAtTurn3();
    stubGemini(() =>
      geminiResponse({ intro: "それなら、ここだヨ", picks: [{ id: 8, reason: "非表示" }, { id: 4, reason: "載っている店" }, { id: 9999, reason: "無い店" }] }),
    );
    const outcome = await call(answer(id, 3, 0));
    expect(outcome.response.status).toBe(200);
    expect((outcome.json as { izakayas: unknown[] }).izakayas).toEqual([{ id: 4, name: nameOf(4), reason: "載っている店" }]);
    expect((await recommendationRows()).map((r) => r.izakaya_id)).toEqual([4]);
  });

  it("載っていない番号だけを返す → 502 の failed（相談は failed、すすめた店の行は無い）", async () => {
    const id = await consultationAtTurn3();
    stubGemini(() => geminiResponse({ intro: "それなら、ここだヨ", picks: [{ id: 7, reason: "place_id の無い店" }, { id: 9999, reason: "無い店" }] }));
    const outcome = await call(answer(id, 3, 0));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed" });
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 4 });
    expect(await recommendationRows()).toEqual([]);
  });
});

describe("断る・合わない（Gemini を呼ばない）", () => {
  it("選択肢の数以上の choice → 400 の rejected。相談は rejected（SC-005a）", async () => {
    const id = await consultationAtTurn1();
    const fetchSpy = stubNoFetch();
    const outcome = await call(answer(id, 1, 3));
    expect(outcome.response.status).toBe(400);
    expect(outcome.json).toEqual({ ok: false, error: "rejected" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ step: "answer", result: "rejected" });
    expect(fetchSpy.calls()).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "rejected", gemini_calls: 1 });
    expect((await turnRows())[0]!.answer_index).toBeNull();
  });

  it("ほかの人の相談・無い相談 → 404 の not_found（答えを記録しない）", async () => {
    const id = await consultationAtTurn1(USER_2.id);
    const fetchSpy = stubNoFetch();
    const other = await call(answer(id, 1, 0));
    expect(other.response.status).toBe(404);
    expect(other.json).toEqual({ ok: false, error: "not_found" });
    expect(expectOneOjiLine(other)).toMatchObject({ result: "not_found" });
    expect((await call(answer(99_999, 1, 0))).response.status).toBe(404);
    expect(fetchSpy.calls()).toBe(0);
    expect((await turnRows())[0]!.answer_index).toBeNull();
    expect((await consultationRows())[0]!.status).toBe("in_progress");
  });

  it("turn が違う → 409 の conflict", async () => {
    const id = await consultationAtTurn1();
    const fetchSpy = stubNoFetch();
    const outcome = await call(answer(id, 2, 0));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ result: "conflict" });
    expect(fetchSpy.calls()).toBe(0);
  });

  it("答え済み → 409 の conflict", async () => {
    const id = await insertConsultation(MARKED_USER_ID, { status: "in_progress", geminiCalls: 1 });
    await insertTurn(id, 1, { answerIndex: 0 });
    const fetchSpy = stubNoFetch();
    expect((await call(answer(id, 1, 1))).response.status).toBe(409);
    expect(fetchSpy.calls()).toBe(0);
  });

  it.each(["recommended", "rejected", "failed"])("終わった相談（%s）→ 409 の conflict", async (status) => {
    const id = await insertConsultation(MARKED_USER_ID, { status, geminiCalls: 1 });
    await insertTurn(id, 1);
    const fetchSpy = stubNoFetch();
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    expect(fetchSpy.calls()).toBe(0);
    expect((await consultationRows())[0]!.status).toBe(status);
  });

  it("同じ答えの2回目 → 409 の conflict（Gemini は1回だけ）", async () => {
    const id = await consultationAtTurn1();
    const captured = stubGemini(() => geminiResponse(SECOND_OUTPUT));
    expect((await call(answer(id, 1, 0))).response.status).toBe(200);
    const second = await call(answer(id, 1, 0));
    expect(second.response.status).toBe(409);
    expect(captured).toHaveLength(1);
  });

  it("Gemini の回数がすでに 4 の相談で、さらに呼ぶ必要が出たら 502 の failed（呼ばない）", async () => {
    const id = await insertConsultation(MARKED_USER_ID, { status: "in_progress", geminiCalls: 4 });
    await insertTurn(id, 1, { choices: FIRST_OUTPUT.choices });
    const fetchSpy = stubNoFetch();
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed" });
    expect(fetchSpy.calls()).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 4 });
  });

  it("未ログイン → 401 の unauthenticated（答えを記録しない）", async () => {
    const id = await consultationAtTurn1();
    const fetchSpy = stubNoFetch();
    const outcome = await call(answer(id, 1, 0), null);
    expect(outcome.response.status).toBe(401);
    expect(outcome.json).toEqual({ ok: false, error: "unauthenticated" });
    expect(fetchSpy.calls()).toBe(0);
    expect((await turnRows())[0]!.answer_index).toBeNull();
  });
});

describe("Gemini の結果（R-07。相談は failed）", () => {
  it("打ち切り → 504 の timeout", async () => {
    const id = await consultationAtTurn1();
    stubGemini(() => Promise.reject(timeoutError()));
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(504);
    expect(outcome.json).toEqual({ ok: false, error: "timeout" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ step: "answer", result: "timeout" });
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 2 });
  });

  it("429 → 503 の resting", async () => {
    const id = await consultationAtTurn3();
    stubGemini(() => new Response("{}", { status: 429 }));
    const outcome = await call(answer(id, 3, 0));
    expect(outcome.response.status).toBe(503);
    expect(outcome.json).toEqual({ ok: false, error: "resting" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ result: "resting", geminiStatus: 429 });
    expect((await consultationRows())[0]).toMatchObject({ status: "failed" });
  });

  it("ほかの失敗（500）→ 502 の failed。答えは記録したまま", async () => {
    const id = await consultationAtTurn1();
    stubGemini(() => new Response("synthetic", { status: 500 }));
    const outcome = await call(answer(id, 1, 2));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed" });
    expect((await consultationRows())[0]).toMatchObject({ status: "failed" });
    expect((await turnRows()).map((t) => t.answer_index)).toEqual([2]);
  });
});

describe("D1 の失敗（500）", () => {
  it("投げずに 500 の server。エラーの1行に D1 のエラーの文が無い。Gemini を呼ばない", async () => {
    const id = await consultationAtTurn1();
    await env.DB.prepare(TRIGGER).run();
    const fetchSpy = stubNoFetch();
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(500);
    expect(outcome.json).toEqual({ ok: false, error: "server" });
    expect(expectOneOjiLine(outcome, ["synthetic_oji_answer_failure"])).toMatchObject({ result: "server" });
    expect(fetchSpy.calls()).toBe(0);
    expect(outcome.errorLines).toHaveLength(1);
    for (const forbidden of ["synthetic_oji_answer_failure", "ABORT", String(MARKED_USER_ID)]) {
      expect(outcome.errorLines[0]!.includes(forbidden), forbidden).toBe(false);
    }
  });
});

// Gemini が答えた（費用がかかった）後に、記録が書けなかったとき（M1。research.md R-10、data-model.md の 3.6a）。
// 応答の状態の番号は contracts/http.md のまま（409・500）。使った Gemini の回数とトークンは相談の行に足し、進行中なら failed にする
describe("Gemini の答えの後の記録の失敗（使った回数とトークンを残す）", () => {
  it("Gemini ok → 次の質問を記録できない（ほかの要求が相談を終えた）→ 409 の conflict。回数とトークンは足す（状態はほかの要求のまま）", async () => {
    const id = await consultationAtTurn1();
    stubGemini(async () => {
      // Gemini を待っている間に、ほかの要求が相談を終えた
      await env.DB.prepare(`UPDATE oji_consultations SET status = 'rejected' WHERE id = ?1`).bind(id).run();
      return geminiResponse(SECOND_OUTPUT);
    });
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    expect((await consultationRows())[0]).toMatchObject({
      status: "rejected",
      gemini_calls: 2,
      input_tokens: USAGE.inputTokens,
      output_tokens: USAGE.outputTokens,
    });
    expect(expectOneOjiLine(outcome, [SECOND_OUTPUT.question])).toMatchObject({ result: "conflict", geminiStatus: 200, ...USAGE });
    expect((await turnRows()).map((t) => t.turn_no)).toEqual([1]);
  });

  it("Gemini ok → おすすめを記録できない（ほかの要求が相談を終えた）→ 409 の conflict。回数とトークンは足す", async () => {
    const id = await consultationAtTurn3();
    stubGemini(async () => {
      await env.DB.prepare(`UPDATE oji_consultations SET status = 'failed' WHERE id = ?1`).bind(id).run();
      return geminiResponse(RECOMMEND_OUTPUT);
    });
    const outcome = await call(answer(id, 3, 0));
    expect(outcome.response.status).toBe(409);
    expect((await consultationRows())[0]).toMatchObject({
      status: "failed",
      gemini_calls: 4,
      input_tokens: USAGE.inputTokens,
      output_tokens: USAGE.outputTokens,
    });
    expect(await recommendationRows()).toEqual([]);
  });

  it("Gemini ok → D1 が投げる（やりとりの行）→ 500 の server。相談は failed で、回数とトークンを足す（後の答えが 409 で止まらない）", async () => {
    const id = await consultationAtTurn1();
    stubGemini(async () => {
      await env.DB.prepare(TURN_INSERT_TRIGGER).run();
      return geminiResponse(SECOND_OUTPUT);
    });
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(500);
    expect(outcome.json).toEqual({ ok: false, error: "server" });
    expect((await consultationRows())[0]).toMatchObject({
      status: "failed",
      gemini_calls: 2,
      input_tokens: USAGE.inputTokens,
      output_tokens: USAGE.outputTokens,
    });
    expect(expectOneOjiLine(outcome, ["synthetic_oji_turn_insert_failure"])).toMatchObject({ result: "server", geminiStatus: 200, ...USAGE });
    expect(outcome.errorLines).toHaveLength(1);
    for (const forbidden of ["synthetic_oji_turn_insert_failure", "ABORT", String(MARKED_USER_ID)]) {
      expect(outcome.errorLines[0]!.includes(forbidden), forbidden).toBe(false);
    }
  });

  it("Gemini ok → D1 が投げる（すすめた店の行）→ 500 の server。相談は failed で、回数とトークンを足す", async () => {
    const id = await consultationAtTurn3();
    stubGemini(async () => {
      await env.DB.prepare(RECOMMEND_INSERT_TRIGGER).run();
      return geminiResponse(RECOMMEND_OUTPUT);
    });
    const outcome = await call(answer(id, 3, 0));
    expect(outcome.response.status).toBe(500);
    expect((await consultationRows())[0]).toMatchObject({
      status: "failed",
      gemini_calls: 4,
      input_tokens: USAGE.inputTokens,
      output_tokens: USAGE.outputTokens,
    });
    expect(await recommendationRows()).toEqual([]);
  });

  it("答えを記録した後、店の読みで D1 が投げる（Gemini を呼ぶ前）→ 500 の server。相談は failed（回数は足さない）", async () => {
    const id = await consultationAtTurn3();
    const fetchSpy = stubNoFetch();
    vi.spyOn(env.DB, "batch").mockRejectedValueOnce(new Error("synthetic_oji_batch_failure"));
    const outcome = await call(answer(id, 3, 1));
    expect(outcome.response.status).toBe(500);
    expect(fetchSpy.calls()).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 3, input_tokens: 0, output_tokens: 0 });
    expect((await turnRows()).map((t) => t.answer_index)).toEqual([1, 0, 1]);
    expect(outcome.errorLines).toHaveLength(1);
    expect(outcome.errorLines[0]!.includes("synthetic_oji_batch_failure")).toBe(false);
  });

  it("後始末の書き込みも失敗したら、500 のまま。どの失敗の行にも D1 のエラーの文が無い", async () => {
    const id = await consultationAtTurn1();
    stubGemini(async () => {
      await env.DB.prepare(TURN_INSERT_TRIGGER).run();
      await env.DB.prepare(CONSULTATION_UPDATE_TRIGGER).run();
      return geminiResponse(SECOND_OUTPUT);
    });
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(500);
    expect(outcome.json).toEqual({ ok: false, error: "server" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ result: "server" });
    expect(outcome.errorLines).toHaveLength(2);
    for (const line of outcome.errorLines) {
      expect(JSON.parse(line)).toMatchObject({ type: "error", name: "Error" });
      for (const forbidden of ["synthetic_oji_turn_insert_failure", "synthetic_oji_settle_failure", "ABORT", String(MARKED_USER_ID)]) {
        expect(line.includes(forbidden), forbidden).toBe(false);
      }
    }
  });
});

describe("409 の後始末の失敗", () => {
  it("ほかの要求が相談を終え、後始末の書き込みも失敗しても 409 のまま。失敗の1行は status 409 で、D1 のエラーの文が無い", async () => {
    const id = await consultationAtTurn1();
    stubGemini(async () => {
      await env.DB.prepare(`UPDATE oji_consultations SET status = 'rejected' WHERE id = ?1`).bind(id).run();
      await env.DB.prepare(CONSULTATION_UPDATE_TRIGGER).run();
      return geminiResponse(SECOND_OUTPUT);
    });
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    expect(outcome.errorLines).toHaveLength(1);
    expect(JSON.parse(outcome.errorLines[0]!)).toMatchObject({ type: "error", status: 409, name: "Error" });
    expect(outcome.errorLines[0]!.includes("synthetic_oji_settle_failure")).toBe(false);
  });
});

// おすすめのときに載せている店が 0 件（相談の途中で店が非表示になった）: Gemini を呼ばずに失敗（費用をかけない。L6）
describe("おすすめのときに載せている店が 0 件", () => {
  it("502 の failed。Gemini を呼ばず、相談は failed（回数は足さない）", async () => {
    const id = await consultationAtTurn3();
    await env.DB.prepare(`UPDATE izakayas SET hidden = 1`).run();
    const fetchSpy = stubNoFetch();
    const outcome = await call(answer(id, 3, 0));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed" });
    expect(fetchSpy.calls()).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "failed", gemini_calls: 3 });
    expect(expectOneOjiLine(outcome)).toMatchObject({ result: "failed" });
    expect(expectOneOjiLine(outcome)).not.toHaveProperty("geminiStatus");
  });
});

// ---- F11: 記録の選んだ値で次を聞く（US1。FR-002〜FR-005・FR-008、data-model.md の 2・3.3、research.md R-02・R-03・R-06、tasks.md T023） -----

/** 本物の文書の題材とつまみで作った、記録の選んだ値（2問目がおまかせの問。記録の time は今の時刻と違う） */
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
const tagsOf = (topic: string): string => ojiVoiceConfig().topics.find((t) => t.name === topic)!.tags.join("・");
const choicesSchemaOf = (schema: Record<string, unknown>) => (schema as { properties: { choices: { minItems: number; maxItems: number } } }).properties.choices;

describe("F11: 記録の選んだ値で次を聞く（FR-002〜FR-005・FR-008）", () => {
  it("2問目の要求に、記録の2問目の題材と関わるタグ・選択肢の数・つまみを入れる。乱数を引き直さない", async () => {
    const id = await consultationAtTurn1();
    const variety = recordedVariety();
    await setVarietyJson(id, JSON.stringify(variety));
    const random = fixRandom(() => 0.5);
    const captured = stubGemini(() => geminiResponse(SECOND_OUTPUT));
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(200);
    const { text, schema } = sentPrompt(captured[0]!);
    expect(text).toContain(`2問目の題材: 呑み方（関わるタグ: ${tagsOf("呑み方")}）`);
    expect(text).toContain("選択肢は 4 個");
    expect(text).toContain(knobsText(variety));
    expect(choicesSchemaOf(schema)).toMatchObject({ minItems: 4, maxItems: 4 });
    expect(random.calls()).toBe(0);
  });

  it("時の情報は、その要求を受けた時の日本時間で計算する（記録の time ではない）", async () => {
    const id = await consultationAtTurn1();
    await setVarietyJson(id, JSON.stringify(recordedVariety()));
    const captured = stubGemini(() => geminiResponse(SECOND_OUTPUT));
    expect((await call(answer(id, 1, 0))).response.status).toBe(200);
    const { text } = sentPrompt(captured[0]!);
    // 日本時間 2026-12-16（水曜）の昼
    expect(text).toContain("今は 平日・昼・冬（日本時間）");
    expect(text.includes("土曜・深夜・夏")).toBe(false);
  });

  it.each([
    ["ja", "おぢにおまかせ"],
    ["en", "Up to Oji"],
  ] as const)("%s: おまかせの問では、サーバーが辞書のおまかせの文を選択肢の最後に足して返し、記録する（Gemini には渡さない）", async (locale, omakase) => {
    const id = await consultationAtTurn1(MARKED_USER_ID, locale);
    await setVarietyJson(id, JSON.stringify(recordedVariety()));
    const captured = stubGemini(() => geminiResponse(SECOND_OUTPUT));
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(200);
    const choices = [...SECOND_OUTPUT.choices, omakase];
    expect(outcome.json).toEqual({ ok: true, kind: "question", turn: 2, reaction: null, question: SECOND_OUTPUT.question, choices });
    expect((await turnRows())[1]!.choices_json).toBe(JSON.stringify(choices));
    expect(sentPrompt(captured[0]!).text.includes(omakase)).toBe(false);
  });

  it("おまかせの問でない問には、おまかせの文を足さない（3問目）", async () => {
    const id = await consultationAtTurn1();
    await setVarietyJson(id, JSON.stringify({ ...recordedVariety(), omakase: [false, false, false] }));
    stubGemini(() => geminiResponse(SECOND_OUTPUT));
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.json).toEqual({ ok: true, kind: "question", turn: 2, reaction: null, ...SECOND_OUTPUT });
  });

  it("おまかせを選んだ答えは、後の要求の資料の欄で「この題材は条件にしない」として渡す（3問目・おすすめ）", async () => {
    const id = await consultationAtTurn1();
    const variety = recordedVariety();
    await setVarietyJson(id, JSON.stringify(variety));
    const captured = stubGemini((index) => geminiResponse([SECOND_OUTPUT, THIRD_OUTPUT, RECOMMEND_OUTPUT][index]));
    const second = await call(answer(id, 1, 0));
    const choices = (second.json as { choices: string[] }).choices;
    expect(choices.at(-1)).toBe("おぢにおまかせ");
    const third = await call(answer(id, 2, choices.length - 1));
    expect(third.json).toMatchObject({ ok: true, kind: "question", turn: 3 });
    const thirdPrompt = sentPrompt(captured[1]!).text;
    expect(dataSectionOf(thirdPrompt)).toContain("2問目の答え: おぢにおまかせ（この題材は条件にしない）");
    expect(thirdPrompt).toContain(`3問目の題材: 料理（関わるタグ: ${tagsOf("料理")}）`);
    expect(thirdPrompt).toContain("選択肢は 2 個");

    const last = await call(answer(id, 3, 0));
    expect(last.json).toMatchObject({ ok: true, kind: "recommended" });
    const recommendPrompt = sentPrompt(captured[2]!).text;
    expect(dataSectionOf(recommendPrompt)).toContain("2問目の答え: おぢにおまかせ（この題材は条件にしない）");
    expect(dataSectionOf(recommendPrompt)).not.toContain("1問目の答え: ひとり（この題材は条件にしない）");
    expect(recommendPrompt).toContain(knobsText(variety));
    expect(recommendPrompt).toContain("今は 平日・昼・冬（日本時間）");
  });

  it.each([
    ["JSON でない", "これは JSON ではない"],
    ["形が違う", JSON.stringify({ topics: ["エリア"] })],
    ["文書に無い題材", JSON.stringify({ ...recordedVariety(), topics: ["合成の消した題材", "呑み方", "料理"] })],
  ])("形の合わない variety_json（%s）では、題材・選択肢の数・つまみ・おまかせなしの要求にする（F10 と同じ形）", async (_name, json) => {
    const id = await consultationAtTurn1();
    await setVarietyJson(id, json);
    const captured = stubGemini(() => geminiResponse(SECOND_OUTPUT));
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.json).toEqual({ ok: true, kind: "question", turn: 2, reaction: null, ...SECOND_OUTPUT });
    const { text, schema } = sentPrompt(captured[0]!);
    expect(text.includes("問目の題材:")).toBe(false);
    expect(/選択肢は \d+ 個/.test(text)).toBe(false);
    expect(text.includes("この相談の口調:")).toBe(false);
    expect(text).toContain("今は 平日・昼・冬（日本時間）");
    expect(choicesSchemaOf(schema)).toMatchObject({ minItems: 2, maxItems: 5 });
  });

  it("きまぐれにした相談（kind = pick）への答えは、照らし合わせより前に 409 の conflict。選択肢に無い答えでも rejected にしない", async () => {
    const id = await consultationAtTurn1();
    await env.DB.prepare(`UPDATE oji_consultations SET kind = 'pick' WHERE id = ?1`).bind(id).run();
    const fetchSpy = stubNoFetch();
    for (const choice of [0, 4]) {
      const outcome = await call(answer(id, 1, choice));
      expect(outcome.response.status).toBe(409);
      expect(outcome.json).toEqual({ ok: false, error: "conflict" });
      expect(expectOneOjiLine(outcome)).toMatchObject({ step: "answer", result: "conflict" });
    }
    expect(fetchSpy.calls()).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "in_progress", gemini_calls: 1 });
    expect((await turnRows())[0]!.answer_index).toBeNull();
  });
});

// ---- F11 US2: 反応の一言（specs/011-oji-variety の contracts/http.md の 2、contracts/gemini.md の 4、data-model.md の 3.6・3.7、
// research.md R-09・R-13、FR-009〜FR-012・SC-004、tasks.md T027） --------------------------------------------------------------

/** 答えた問の行の反応（問の番号の順） */
async function reactionRows(consultationId: number): Promise<{ turn_no: number; reaction: string | null }[]> {
  return (
    await env.DB.prepare(`SELECT turn_no, reaction FROM oji_consultation_turns WHERE consultation_id = ?1 ORDER BY turn_no`)
      .bind(consultationId)
      .all<{ turn_no: number; reaction: string | null }>()
  ).results;
}

/** 2問目まで進んだ相談（1問目は答え済み。Gemini の回数 2） */
async function consultationAtTurn2(userId = MARKED_USER_ID): Promise<number> {
  const id = await insertConsultation(userId, { status: "in_progress", geminiCalls: 2 });
  await insertTurn(id, 1, { question: FIRST_OUTPUT.question, choices: FIRST_OUTPUT.choices, answerIndex: 1 });
  await insertTurn(id, 2, { question: SECOND_OUTPUT.question, choices: SECOND_OUTPUT.choices });
  return id;
}

/** 合成の反応の一言（前後の空白は検査で切る） */
const REACTION = "そりゃええネ😎🍺";
const requiredOf = (schema: Record<string, unknown>) => (schema as { required: string[] }).required;
const propertiesOf = (schema: Record<string, unknown>) => (schema as { properties: Record<string, unknown> }).properties;

describe("F11 US2: 答えるたびに、おぢがひとこと反応する（FR-009〜FR-012）", () => {
  it.each([
    [1, "1問目の答え → 2問目", consultationAtTurn1, SECOND_OUTPUT, 2],
    [2, "2問目の答え → 3問目", consultationAtTurn2, THIRD_OUTPUT, 3],
  ] as const)(
    "%s: %s。要求で反応を求め、応答の reaction に検査を通った反応を入れ、答えた問の行に記録する。ログに反応の文を出さない",
    async (answeredTurn, _name, prepare, output, nextTurn) => {
      const id = await prepare();
      const captured = stubGemini(() => geminiResponse({ ...output, reaction: `  ${REACTION}  ` }));
      const outcome = await call(answer(id, answeredTurn, 0));
      expect(outcome.response.status).toBe(200);
      expect(outcome.json).toEqual({ ok: true, kind: "question", turn: nextTurn, reaction: REACTION, question: output.question, choices: output.choices });
      // 要求: 反応を書く指示と、答えの形の reaction（必須）
      const { text, schema } = sentPrompt(captured[0]!);
      expect(text).toContain("直前の答えへの反応の一言（reaction）も書く。");
      expect(propertiesOf(schema)).toHaveProperty("reaction");
      expect(requiredOf(schema)).toContain("reaction");
      // 記録: 答えた問の行だけに反応。次の問の行はまだ答えていないので NULL
      const rows = await reactionRows(id);
      expect(rows.find((row) => row.turn_no === answeredTurn)!.reaction).toBe(REACTION);
      expect(rows.find((row) => row.turn_no === nextTurn)!.reaction).toBeNull();
      expect(rows.filter((row) => row.turn_no < answeredTurn).every((row) => row.reaction === null)).toBe(true);
      // ログの1行に反応の文が無い（R-13）
      expect(expectOneOjiLine(outcome, [REACTION, "そりゃ"])).toMatchObject({ step: "answer", result: "ok" });
    },
  );

  it("3問目の答え → おすすめ。要求で3問目の答えへの反応を求め、応答の reaction と othersLeft: 2。3問目の行に記録する", async () => {
    const id = await consultationAtTurn3();
    const captured = stubGemini(() => geminiResponse({ ...RECOMMEND_OUTPUT, reaction: REACTION }));
    const outcome = await call(answer(id, 3, 0));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toMatchObject({
      ok: true,
      kind: "recommended",
      reaction: REACTION,
      intro: RECOMMEND_OUTPUT.intro,
      othersLeft: 2,
    });
    expect((outcome.json as { izakayas: { id: number }[] }).izakayas.map((shop) => shop.id)).toEqual([2, 1]);
    const { text, schema } = sentPrompt(captured[0]!);
    expect(text).toContain("3問目の答えへの反応の一言（reaction）も書く。");
    expect(propertiesOf(schema)).toHaveProperty("reaction");
    expect(requiredOf(schema)).toContain("reaction");
    expect(await reactionRows(id)).toEqual([
      { turn_no: 1, reaction: null },
      { turn_no: 2, reaction: null },
      { turn_no: 3, reaction: REACTION },
    ]);
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 4 });
    expect(expectOneOjiLine(outcome, [REACTION, "そりゃ"])).toMatchObject({ step: "answer", result: "ok" });
  });

  const BAD_REACTIONS: [string, unknown][] = [
    ["リンクを含む", `http://example.invalid ${REACTION}`],
    ["www. を含む", `www.example.invalid ${REACTION}`],
    ["HTML の印を含む", "<b>ええネ</b>"],
    ["61 字", "あ".repeat(61)],
    ["空白だけ", "   "],
    ["制御文字を含む", "ええネ\u0007"],
    ["書く向きの文字を含む", "ええネ\u202E"],
    ["文字列でない（数）", 42],
    ["null", null],
  ];

  it.each(BAD_REACTIONS)("次の質問: 反応が合わない（%s）→ 反応だけ捨てて null。質問・選択肢は出し、相談は続く（SC-004）", async (_name, bad) => {
    const id = await consultationAtTurn1();
    stubGemini(() => geminiResponse({ ...SECOND_OUTPUT, reaction: bad }));
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toEqual({ ok: true, kind: "question", turn: 2, reaction: null, ...SECOND_OUTPUT });
    expect((await reactionRows(id)).map((row) => row.reaction)).toEqual([null, null]);
    expect((await consultationRows())[0]).toMatchObject({ status: "in_progress", gemini_calls: 2 });
    expect(expectOneOjiLine(outcome)).toMatchObject({ result: "ok" });
  });

  it("次の質問: 反応が無い答えも、ほかが合えば通す（reaction は null）", async () => {
    const id = await consultationAtTurn1();
    stubGemini(() => geminiResponse(SECOND_OUTPUT));
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toEqual({ ok: true, kind: "question", turn: 2, reaction: null, ...SECOND_OUTPUT });
    expect((await reactionRows(id)).map((row) => row.reaction)).toEqual([null, null]);
  });

  it.each(BAD_REACTIONS)("おすすめ: 反応が合わない（%s）→ 反応だけ捨てて null。店はすすめ、相談は recommended", async (_name, bad) => {
    const id = await consultationAtTurn3();
    stubGemini(() => geminiResponse({ ...RECOMMEND_OUTPUT, reaction: bad }));
    const outcome = await call(answer(id, 3, 0));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toMatchObject({ ok: true, kind: "recommended", reaction: null, intro: RECOMMEND_OUTPUT.intro, othersLeft: 2 });
    expect((outcome.json as { izakayas: unknown[] }).izakayas).toHaveLength(2);
    expect((await reactionRows(id)).map((row) => row.reaction)).toEqual([null, null, null]);
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 4 });
    expect(await recommendationRows()).toHaveLength(2);
  });

  it("Gemini の答えを記録できなかった（ほかの要求が相談を終えた）→ 409。反応も記録しない", async () => {
    const id = await consultationAtTurn1();
    stubGemini(async () => {
      await env.DB.prepare(`UPDATE oji_consultations SET status = 'failed' WHERE id = ?1`).bind(id).run();
      return geminiResponse({ ...SECOND_OUTPUT, reaction: REACTION });
    });
    const outcome = await call(answer(id, 1, 0));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict" });
    expect((await reactionRows(id)).map((row) => row.reaction)).toEqual([null]);
  });
});

describe("F11 US3: おすすめの要求の店の並びを相談ごとに混ぜる（FR-014〜FR-016、research.md R-07）", () => {
  /** 要求の資料の欄の店の行の番号（出た順） */
  const shopIdsOf = (text: string): number[] =>
    dataSectionOf(text)
      .split("\n")
      .filter((line) => line.startsWith("- 番号 "))
      .map((line) => Number(line.slice("- 番号 ".length).split("｜")[0]));

  it("乱数で並びが変わり、どの並びでも載せている店が全部、1回ずつ入る", async () => {
    const orders: number[][] = [];
    const listed = await listedIds();
    for (const value of [0, 0.99]) {
      await clearOjiTables();
      const id = await consultationAtTurn3();
      fixRandom(() => value);
      const captured = stubGemini(() => geminiResponse(RECOMMEND_OUTPUT));
      expect((await call(answer(id, 3, 0))).response.status).toBe(200);
      const ids = shopIdsOf(sentPrompt(captured[0]!).text);
      expect([...ids].sort((a, b) => a - b)).toEqual(listed);
      orders.push(ids);
    }
    expect(orders[0]).not.toEqual(orders[1]);
  });

  it("混ぜるのはおすすめの要求だけ（次の質問の要求では乱数を使わない）", async () => {
    const id = await consultationAtTurn1();
    const random = fixRandom(() => 0.5);
    stubGemini(() => geminiResponse(SECOND_OUTPUT));
    expect((await call(answer(id, 1, 0))).response.status).toBe(200);
    expect(random.calls()).toBe(0);
  });
});
