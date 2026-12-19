// 「ほかの店も」の口の経路のテスト（app/routes/oji-others.ts。specs/011-oji-variety の contracts/http.md の 4、data-model.md の 3.4・3.5、
// research.md S-01・R-11、FR-018・FR-020・FR-021、SC-005、tasks.md T037）。
// ローカルの D1（合成データ）で確かめる。action を直接呼ぶ。共通の部品は test/helpers/oji-route.ts（Gemini の差し替え・時計・キーの上書き・ログ・乱数）。
// 相談の準備は、相談・やりとり・すすめた店の行を直接入れる（3問に答えておすすめまで進んだ、ふつうの相談と、きまぐれの相談）。
// - 使える時: その人の recommended の相談で、round がまだ使っていない次の回 → Gemini（recommend。ふつうは others、きまぐれは pick）を1回 →
//   200 の recommended（ふつうは1〜3店、きまぐれは1店）か、0 店なら none。回を使い（others_count を進める）、状態は recommended のまま
// - すすめた店は要求の店の一覧に入れない（サーバーが除く。SC-005）。応答に出すのは、本当に記録できた店だけ
// - 残りの店（載せている店 − すすめた店）が 0 → Gemini を呼ばず、回を使わずに 200 の exhausted。確かめるのは持ち主・状態・回の後
// - 404（無い・ほかの人）・409（recommended でない・二重送信・すでに使った回・前の回を飛ばした回。Gemini を呼ばない）・401（未ログイン）・400（本文の誤り）
// - Gemini の失敗・時間切れ・休み・検査に合わない → 502・504・503。本文に othersLeft。回は使ったものとして数え、状態は recommended のまま（R-11）
// - 回数に数えない（FR-021）
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SessionUser } from "../app/lib/auth/user-context";
import { toDbDateTime } from "../app/lib/db-datetime";
import type { OjiVariety } from "../app/lib/oji/variety";
import { ojiVoiceConfig } from "../app/lib/oji/voice-config";
import * as route from "../app/routes/oji-others";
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
  NOW,
  resetOjiRouteTest,
  restoreOjiRouteTest,
  runRouteAction,
  sentPrompt,
  setGeminiKey,
  setVarietyJson,
  stubGemini,
  stubNoFetch,
  timeoutError,
  USAGE,
  USER_1,
} from "./helpers/oji-route";

const PATH = "/oji/others";

/** 最初のおすすめ（round 0）で、すでにすすめた店。どれも載せている店 */
const FIRST_PICKS = [1, 2];
/** 3問のやりとり（質問・選択肢・選んだ番号）。合成の文 */
const TURNS = [
  { question: "合成の質問いちだヨ", choices: ["合成の答えいち", "合成の答えに", "合成の答えさん"], answerIndex: 0 },
  { question: "合成の質問にだヨ", choices: ["合成の答えよん", "合成の答えご"], answerIndex: 1 },
  { question: "合成の質問さんだヨ", choices: ["合成の答えろく", "合成の答えなな", "合成の答えはち"], answerIndex: 2 },
];
/** ほかの店もの答え（店 4・5 は載せている店で、まだすすめていない） */
const OTHERS_OUTPUT = {
  intro: "ほかにも、このお店があるヨ",
  picks: [
    { id: 4, reason: "ほかの理由その1だヨ" },
    { id: 5, reason: "ほかの理由その2だヨ" },
  ],
};
const NONE_OUTPUT = { intro: "ほかには、合う店が無いヨ", picks: [] };

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;

/** 載せている店（place_id が付き、非表示でない店）の番号 */
async function listedIds(): Promise<number[]> {
  return (await env.DB.prepare(`SELECT id FROM izakayas WHERE hidden = 0 AND place_id IS NOT NULL ORDER BY id`).all<{ id: number }>()).results.map((r) => r.id);
}

/** すすめた店の行を直接入れる */
async function insertRecommendation(consultationId: number, izakayaId: number, position: number, round = 0): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO oji_recommendations (consultation_id, izakaya_id, position, reason, created_at, round) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
  )
    .bind(consultationId, izakayaId, position, `合成の最初の理由${izakayaId}`, toDbDateTime(NOW), round)
    .run();
}

/** 3問に答えておすすめまで進んだ、ふつうの相談（Gemini の回数 4。すすめた店は FIRST_PICKS） */
async function recommendedConsultation(
  options: { userId?: number; locale?: "ja" | "en"; status?: string; othersCount?: number; picks?: number[] } = {},
): Promise<number> {
  const id = await insertConsultation(options.userId ?? MARKED_USER_ID, { status: options.status ?? "recommended", geminiCalls: 4, locale: options.locale });
  for (const [index, turn] of TURNS.entries()) {
    await insertTurn(id, index + 1, { greeting: index === 0 ? "やあ、おぢだヨ" : null, question: turn.question, choices: turn.choices, answerIndex: turn.answerIndex });
  }
  for (const [position, izakayaId] of (options.picks ?? FIRST_PICKS).entries()) await insertRecommendation(id, izakayaId, position);
  if (options.othersCount !== undefined) await setOthersCount(id, options.othersCount);
  return id;
}

/** きまぐれにした相談（1問目は答えていない。Gemini の回数 2。すすめた店は店 1 の1店） */
async function pickConsultation(userId = MARKED_USER_ID): Promise<number> {
  const id = await insertConsultation(userId, { status: "recommended", geminiCalls: 2 });
  await insertTurn(id, 1, { question: TURNS[0]!.question, choices: TURNS[0]!.choices });
  await env.DB.prepare(`UPDATE oji_consultations SET kind = 'pick' WHERE id = ?1`).bind(id).run();
  await insertRecommendation(id, 1, 0);
  return id;
}

async function setOthersCount(consultationId: number, count: number): Promise<void> {
  await env.DB.prepare(`UPDATE oji_consultations SET others_count = ?1 WHERE id = ?2`).bind(count, consultationId).run();
}

async function othersCountOf(consultationId: number): Promise<number> {
  return (await env.DB.prepare(`SELECT others_count FROM oji_consultations WHERE id = ?1`).bind(consultationId).first<{ others_count: number }>())!.others_count;
}

/** すすめた店の行（番号・回・位置・理由。位置の順） */
async function recommendationsOf(consultationId: number): Promise<{ izakaya_id: number; round: number; position: number; reason: string }[]> {
  return (
    await env.DB.prepare(`SELECT izakaya_id, round, position, reason FROM oji_recommendations WHERE consultation_id = ?1 ORDER BY position`)
      .bind(consultationId)
      .all<{ izakaya_id: number; round: number; position: number; reason: string }>()
  ).results;
}

/** 記録の選んだ値（つまみの確かめに使う） */
function recordedVariety(): OjiVariety {
  const config = ojiVoiceConfig();
  return {
    topics: ["エリア", "呑み方", "料理"],
    choiceCounts: [3, 2, 3],
    omakase: [false, false, false],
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

/** Gemini の答えの後の記録の失敗・持ち分の文の失敗を起こすトリガー */
const RECOMMEND_INSERT_TRIGGER = `CREATE TRIGGER oji_others_recommend_insert_test BEFORE INSERT ON oji_recommendations BEGIN SELECT RAISE(ABORT, 'synthetic_oji_others_failure'); END`;
const CONSULTATION_UPDATE_TRIGGER = `CREATE TRIGGER oji_others_consultation_update_test BEFORE UPDATE ON oji_consultations BEGIN SELECT RAISE(ABORT, 'synthetic_oji_others_claim_failure'); END`;
const TEST_TRIGGERS = ["oji_others_recommend_insert_test", "oji_others_consultation_update_test"];

beforeEach(resetOjiRouteTest);

afterEach(async () => {
  restoreOjiRouteTest();
  for (const name of TEST_TRIGGERS) await env.DB.prepare(`DROP TRIGGER IF EXISTS ${name}`).run();
});

afterAll(clearOjiTables);

const others = (consultationId: number, round: number) => jsonRequest(PATH, { consultationId, round });
const call = (request: Request, user: SessionUser | null = MARKED_USER) => runRouteAction(route.action, request, user);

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

  it.each(["GET", "PUT"])("%s は 404（ログインの確かめより前）。回を使わず Gemini を呼ばない", async (method) => {
    const id = await recommendedConsultation();
    const fetchSpy = stubNoFetch();
    for (const user of [null, MARKED_USER]) {
      expect((await call(jsonRequest(PATH, { consultationId: id, round: 1 }, { method }), user)).response.status).toBe(404);
    }
    expect(fetchSpy.calls()).toBe(0);
    expect(await othersCountOf(id)).toBe(0);
  });
});

describe("ログインと本文（Gemini を呼ばない・回を使わない）", () => {
  it("未ログイン: 401 の unauthenticated。type: oji の行を出さない", async () => {
    const id = await recommendedConsultation();
    const fetchSpy = stubNoFetch();
    const outcome = await call(others(id, 1), null);
    expect(outcome.response.status).toBe(401);
    expect(outcome.json).toEqual({ ok: false, error: "unauthenticated" });
    expect(outcome.ojiLines).toEqual([]);
    expect(fetchSpy.calls()).toBe(0);
    expect(await othersCountOf(id)).toBe(0);
  });

  it.each([
    ["JSON でない", "これは JSON ではない", "application/json"],
    ["Content-Type が JSON でない", JSON.stringify({ consultationId: 1, round: 1 }), "text/plain"],
    ["round が無い", JSON.stringify({ consultationId: 1 }), "application/json"],
    ["round が 0", JSON.stringify({ consultationId: 1, round: 0 }), "application/json"],
    ["round が 3（3回目）", JSON.stringify({ consultationId: 1, round: 3 }), "application/json"],
    ["round が文字", JSON.stringify({ consultationId: 1, round: "1" }), "application/json"],
    ["consultationId が無い", JSON.stringify({ round: 1 }), "application/json"],
    ["consultationId が整数でない", JSON.stringify({ consultationId: 1.5, round: 1 }), "application/json"],
    ["ほかの項目（userId）がある", JSON.stringify({ consultationId: 1, round: 1, userId: 1 }), "application/json"],
  ])("本文の誤り（%s）は 400 の invalid", async (_name, body, contentType) => {
    const id = await recommendedConsultation();
    const fetchSpy = stubNoFetch();
    const outcome = await call(jsonRequest(PATH, body, { contentType }));
    expect(outcome.response.status).toBe(400);
    expect(outcome.json).toEqual({ ok: false, error: "invalid" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ type: "oji", step: "others", result: "invalid" });
    expect(fetchSpy.calls()).toBe(0);
    expect(await othersCountOf(id)).toBe(0);
  });
});

describe("ふつうの相談（200 の recommended。1〜3店）", () => {
  it("1回目: Gemini（recommend・others）を1回呼び、店と round と othersLeft 1 を返す。回を使い、状態は recommended のまま、店の行は続きの位置に round 1 で足す", async () => {
    const id = await recommendedConsultation();
    const captured = stubGemini(() => geminiResponse(OTHERS_OUTPUT));
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toEqual({
      ok: true,
      kind: "recommended",
      round: 1,
      intro: OTHERS_OUTPUT.intro,
      izakayas: OTHERS_OUTPUT.picks.map((pick) => ({ id: pick.id, name: nameOf(pick.id), reason: pick.reason })),
      othersLeft: 1,
    });
    expect(captured).toHaveLength(1);
    expect((await consultationRows())[0]).toMatchObject({
      status: "recommended",
      counted: 1,
      gemini_calls: 5,
      input_tokens: USAGE.inputTokens,
      output_tokens: USAGE.outputTokens,
    });
    expect(await othersCountOf(id)).toBe(1);
    expect(await recommendationsOf(id)).toEqual([
      { izakaya_id: 1, round: 0, position: 0, reason: "合成の最初の理由1" },
      { izakaya_id: 2, round: 0, position: 1, reason: "合成の最初の理由2" },
      { izakaya_id: 4, round: 1, position: 2, reason: OTHERS_OUTPUT.picks[0]!.reason },
      { izakaya_id: 5, round: 1, position: 3, reason: OTHERS_OUTPUT.picks[1]!.reason },
    ]);
    const log = expectOneOjiLine(outcome, [OTHERS_OUTPUT.intro, OTHERS_OUTPUT.picks[0]!.reason, nameOf(4)]);
    expect(log).toMatchObject({ step: "others", result: "ok", geminiStatus: 200, inputTokens: USAGE.inputTokens, outputTokens: USAGE.outputTokens });
  });

  it("要求は recommend の others: 店は0〜3店の形、反応は求めない、3問のやりとり、すすめた店を除いた載せている店が全部、時の情報とつまみ。ユーザーの値を送らない（SC-005）", async () => {
    const id = await recommendedConsultation();
    const variety = recordedVariety();
    await setVarietyJson(id, JSON.stringify(variety));
    const captured = stubGemini(() => geminiResponse(OTHERS_OUTPUT));
    expect((await call(others(id, 1))).response.status).toBe(200);
    const { text, schema } = sentPrompt(captured[0]!);
    expect((schema as { properties: { picks: { minItems: number; maxItems: number } } }).properties.picks).toMatchObject({ minItems: 0, maxItems: 3 });
    expect((schema as { properties: Record<string, unknown> }).properties.reaction).toBeUndefined();
    expect(text).toContain("すでにすすめた店は一覧から除いてある");
    // 3問のやりとり（記録した選択肢の文）
    const data = dataSectionOf(text);
    for (const [index, turn] of TURNS.entries()) {
      expect(data).toContain(`${index + 1}問目の質問: ${turn.question}`);
      expect(data).toContain(`${index + 1}問目の答え: ${turn.choices[turn.answerIndex]}`);
    }
    // すすめた店は一覧に無く、残りの載せている店が1回ずつ
    const sent = shopIdsOf(text);
    for (const izakayaId of FIRST_PICKS) expect(sent.includes(izakayaId), `店 ${izakayaId}`).toBe(false);
    expect([...sent].sort((a, b) => a - b)).toEqual((await listedIds()).filter((izakayaId) => !FIRST_PICKS.includes(izakayaId)));
    expect(text).toContain("今は 平日・昼・冬（日本時間）");
    expect(text).toContain(knobsText(variety));
    expectNoUserValuesSent(captured);
  });

  it("2回目: 1回目までにすすめた店も除き、othersLeft 0 を返す。店の行は round 2 で続きの位置に足す", async () => {
    const id = await recommendedConsultation();
    const second = { intro: "まだあるヨ", picks: [{ id: 6, reason: "ほかの理由その3だヨ" }] };
    const captured = stubGemini((index) => geminiResponse(index === 0 ? OTHERS_OUTPUT : second));
    expect((await call(others(id, 1))).response.status).toBe(200);
    const outcome = await call(others(id, 2));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toEqual({
      ok: true,
      kind: "recommended",
      round: 2,
      intro: second.intro,
      izakayas: [{ id: 6, name: nameOf(6), reason: second.picks[0]!.reason }],
      othersLeft: 0,
    });
    const sent = shopIdsOf(sentPrompt(captured[1]!).text);
    for (const izakayaId of [...FIRST_PICKS, 4, 5]) expect(sent.includes(izakayaId), `店 ${izakayaId}`).toBe(false);
    expect(await othersCountOf(id)).toBe(2);
    expect((await recommendationsOf(id)).slice(4)).toEqual([{ izakaya_id: 6, round: 2, position: 4, reason: second.picks[0]!.reason }]);
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 6 });
  });

  it("Gemini がすすめた店（一覧に無い店）を返したら捨て、残った店だけを返して記録する", async () => {
    const id = await recommendedConsultation();
    stubGemini(() =>
      geminiResponse({
        intro: OTHERS_OUTPUT.intro,
        picks: [
          { id: 1, reason: "すすめた店" },
          { id: 4, reason: "ほかの理由その1だヨ" },
          { id: 8, reason: "非表示の店" },
        ],
      }),
    );
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(200);
    expect((outcome.json as { izakayas: unknown }).izakayas).toEqual([{ id: 4, name: nameOf(4), reason: "ほかの理由その1だヨ" }]);
    expect((await recommendationsOf(id)).map((row) => row.izakaya_id)).toEqual([...FIRST_PICKS, 4]);
  });

  it("すすめた店か載せていない店だけを返したら 502 の failed。回は使い、状態は recommended のまま、本文に othersLeft", async () => {
    const id = await recommendedConsultation();
    stubGemini(() => geminiResponse({ intro: OTHERS_OUTPUT.intro, picks: [{ id: 2, reason: "すすめた店" }] }));
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed", othersLeft: 1 });
    expect(await othersCountOf(id)).toBe(1);
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 5 });
    expect((await recommendationsOf(id)).map((row) => row.izakaya_id)).toEqual(FIRST_PICKS);
  });

  it("店の並びを乱数で混ぜる（乱数で並びが変わり、どの並びでも残りの店が全部）", async () => {
    const orders: number[][] = [];
    for (const value of [0, 0.99]) {
      await clearOjiTables();
      const id = await recommendedConsultation();
      fixRandom(() => value);
      const captured = stubGemini(() => geminiResponse(OTHERS_OUTPUT));
      expect((await call(others(id, 1))).response.status).toBe(200);
      orders.push(shopIdsOf(sentPrompt(captured[0]!).text));
    }
    expect([...orders[0]!].sort((a, b) => a - b)).toEqual([...orders[1]!].sort((a, b) => a - b));
    expect(orders[0]).not.toEqual(orders[1]);
  });

  it.each(["ja", "en"] as const)("%s: 要求の言語は、相談の言語", async (locale) => {
    const id = await recommendedConsultation({ locale });
    const captured = stubGemini(() => geminiResponse(OTHERS_OUTPUT));
    expect((await call(others(id, 1))).response.status).toBe(200);
    expect(sentPrompt(captured[0]!).text.includes("利用者は英語の画面で相談している")).toBe(locale === "en");
  });
});

describe("0 店（200 の none）", () => {
  it("Gemini が 0 店を返したら、前置きだけの none。回を使い、店の行は足さず、Gemini の回数とトークンは足す。ログの result は none", async () => {
    const id = await recommendedConsultation();
    stubGemini(() => geminiResponse(NONE_OUTPUT));
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toEqual({ ok: true, kind: "none", round: 1, intro: NONE_OUTPUT.intro, othersLeft: 1 });
    expect(await othersCountOf(id)).toBe(1);
    expect((await recommendationsOf(id)).map((row) => row.izakaya_id)).toEqual(FIRST_PICKS);
    expect((await consultationRows())[0]).toMatchObject({
      status: "recommended",
      gemini_calls: 5,
      input_tokens: USAGE.inputTokens,
      output_tokens: USAGE.outputTokens,
    });
    expect(expectOneOjiLine(outcome, [NONE_OUTPUT.intro])).toMatchObject({ step: "others", result: "none", geminiStatus: 200 });
  });
});

describe("きまぐれの相談（S-01。1店ずつ）", () => {
  it("Gemini（recommend・pick）を呼び、1店を返す。やりとりは渡さず、すすめた店は一覧から除く", async () => {
    const id = await pickConsultation();
    const output = { intro: "またまた、おぢのきまぐれだヨ", picks: [{ id: 4, reason: "なんとなく、ここだヨ" }] };
    const captured = stubGemini(() => geminiResponse(output));
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toEqual({
      ok: true,
      kind: "recommended",
      round: 1,
      intro: output.intro,
      izakayas: [{ id: 4, name: nameOf(4), reason: output.picks[0]!.reason }],
      othersLeft: 1,
    });
    const { text, schema } = sentPrompt(captured[0]!);
    expect((schema as { properties: { picks: { minItems: number; maxItems: number } } }).properties.picks).toMatchObject({ minItems: 1, maxItems: 1 });
    expect(text).toContain("質問をせずに");
    const data = dataSectionOf(text);
    expect(data).toContain("（まだ無い）");
    expect(data.includes(TURNS[0]!.question)).toBe(false);
    const sent = shopIdsOf(text);
    expect(sent.includes(1)).toBe(false);
    expect([...sent].sort((a, b) => a - b)).toEqual((await listedIds()).filter((izakayaId) => izakayaId !== 1));
    expect(await recommendationsOf(id)).toEqual([
      { izakaya_id: 1, round: 0, position: 0, reason: "合成の最初の理由1" },
      { izakaya_id: 4, round: 1, position: 1, reason: output.picks[0]!.reason },
    ]);
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 3 });
  });

  it("2店を返したら検査に合わず 502 の failed（きまぐれは1店ずつ）。回は使う", async () => {
    const id = await pickConsultation();
    stubGemini(() => geminiResponse(OTHERS_OUTPUT));
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed", othersLeft: 1 });
    expect(await othersCountOf(id)).toBe(1);
  });
});

describe("残りの店が無い（200 の exhausted。Gemini を呼ばない・回を使わない）", () => {
  it("載せている店をすべてすすめた相談: exhausted と othersLeft を返す。ログの result は exhausted", async () => {
    const id = await recommendedConsultation({ picks: await listedIds() });
    const fetchSpy = stubNoFetch();
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toEqual({ ok: true, kind: "exhausted", othersLeft: 2 });
    expect(expectOneOjiLine(outcome)).toMatchObject({ step: "others", result: "exhausted" });
    expect(fetchSpy.calls()).toBe(0);
    expect(await othersCountOf(id)).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 4 });
  });

  it("2回目の前でも、残りが無ければ exhausted（othersLeft 1）", async () => {
    const id = await recommendedConsultation({ picks: await listedIds(), othersCount: 1 });
    const fetchSpy = stubNoFetch();
    const outcome = await call(others(id, 2));
    expect(outcome.json).toEqual({ ok: true, kind: "exhausted", othersLeft: 1 });
    expect(fetchSpy.calls()).toBe(0);
    expect(await othersCountOf(id)).toBe(1);
  });

  it("載せている店が非表示になって残りが無くなった相談も exhausted", async () => {
    const id = await recommendedConsultation();
    await env.DB.prepare(`UPDATE izakayas SET hidden = 1 WHERE id NOT IN (1, 2)`).run();
    const fetchSpy = stubNoFetch();
    expect((await call(others(id, 1))).json).toEqual({ ok: true, kind: "exhausted", othersLeft: 2 });
    expect(fetchSpy.calls()).toBe(0);
  });

  it("確かめの順: ほかの人の相談は 404、recommended でない相談・回が合わない相談は 409（残りが無くても exhausted にしない）", async () => {
    const all = await listedIds();
    const fetchSpy = stubNoFetch();
    const otherPerson = await recommendedConsultation({ userId: USER_1.id, picks: all });
    expect((await call(others(otherPerson, 1))).response.status).toBe(404);
    const inProgress = await recommendedConsultation({ status: "in_progress", picks: all });
    expect((await call(others(inProgress, 1))).response.status).toBe(409);
    const skipped = await recommendedConsultation({ picks: all });
    expect((await call(others(skipped, 2))).response.status).toBe(409);
    const used = await recommendedConsultation({ picks: all, othersCount: 1 });
    expect((await call(others(used, 1))).response.status).toBe(409);
    expect(fetchSpy.calls()).toBe(0);
  });
});

describe("無い・ほかの人の相談（404。Gemini を呼ばない）", () => {
  it("ほかの人の相談は 404 の not_found。回を使わない", async () => {
    const id = await recommendedConsultation({ userId: USER_1.id });
    const fetchSpy = stubNoFetch();
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(404);
    expect(outcome.json).toEqual({ ok: false, error: "not_found" });
    expect(expectOneOjiLine(outcome)).toMatchObject({ step: "others", result: "not_found" });
    expect(fetchSpy.calls()).toBe(0);
    expect(await othersCountOf(id)).toBe(0);
  });

  it("無い相談は 404 の not_found", async () => {
    const id = await recommendedConsultation();
    const fetchSpy = stubNoFetch();
    const outcome = await call(others(id + 100, 1));
    expect(outcome.response.status).toBe(404);
    expect(outcome.json).toEqual({ ok: false, error: "not_found" });
    expect(fetchSpy.calls()).toBe(0);
  });
});

describe("使えない相談・回（409 の conflict。Gemini を呼ばない）", () => {
  it.each(["in_progress", "failed", "rejected", "limited"])("recommended でない相談（%s）は 409。本文に othersLeft", async (status) => {
    const id = await recommendedConsultation({ status });
    const fetchSpy = stubNoFetch();
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict", othersLeft: 2 });
    expect(expectOneOjiLine(outcome)).toMatchObject({ step: "others", result: "conflict" });
    expect(fetchSpy.calls()).toBe(0);
    expect(await othersCountOf(id)).toBe(0);
  });

  it("前の回を飛ばした回（1回目の前に round 2）は 409（othersLeft 2）", async () => {
    const id = await recommendedConsultation();
    const fetchSpy = stubNoFetch();
    const outcome = await call(others(id, 2));
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "conflict", othersLeft: 2 });
    expect(fetchSpy.calls()).toBe(0);
    expect(await othersCountOf(id)).toBe(0);
  });

  it("すでに使った回は 409。2回使った後の round 2 も 409（othersLeft 0）", async () => {
    const id = await recommendedConsultation({ othersCount: 2 });
    const fetchSpy = stubNoFetch();
    for (const round of [1, 2]) {
      const outcome = await call(others(id, round));
      expect(outcome.response.status, String(round)).toBe(409);
      expect(outcome.json).toEqual({ ok: false, error: "conflict", othersLeft: 0 });
    }
    expect(fetchSpy.calls()).toBe(0);
    expect(await othersCountOf(id)).toBe(2);
  });

  it("二重送信: 1回目の後の同じ回は 409（othersLeft 1）。Gemini は1回だけ", async () => {
    const id = await recommendedConsultation();
    const captured = stubGemini(() => geminiResponse(OTHERS_OUTPUT));
    expect((await call(others(id, 1))).response.status).toBe(200);
    const second = await call(others(id, 1));
    expect(second.response.status).toBe(409);
    expect(second.json).toEqual({ ok: false, error: "conflict", othersLeft: 1 });
    expect(captured).toHaveLength(1);
    expect(await othersCountOf(id)).toBe(1);
  });

  it("同時の同じ回の2回: 1回だけが Gemini を呼び、もう1回は 409（othersLeft 1）", async () => {
    const id = await recommendedConsultation();
    const captured = stubGemini(() => geminiResponse(OTHERS_OUTPUT));
    const outcomes = await Promise.all([call(others(id, 1)), call(others(id, 1))]);
    expect(outcomes.map((o) => o.response.status).sort()).toEqual([200, 409]);
    expect(outcomes.find((o) => o.response.status === 409)!.json).toEqual({ ok: false, error: "conflict", othersLeft: 1 });
    expect(captured).toHaveLength(1);
    expect(await othersCountOf(id)).toBe(1);
  });
});

describe("2つの回が重なったとき、記録できた店だけを返す（data-model.md の 3.5）", () => {
  it("1回目の Gemini を待つ間に2回目が通り、同じ店を先に記録した: 1回目は残りの店だけを返す。位置はぶつからず、同じ店は2度記録しない", async () => {
    const id = await recommendedConsultation();
    const during: { status: number; json: unknown }[] = [];
    const second = { intro: "まだあるヨ", picks: [{ id: 5, reason: "重なった理由だヨ" }, { id: 6, reason: "ほかの理由その3だヨ" }] };
    stubGemini(async (index) => {
      if (index === 0) {
        // 1回目の Gemini を待っている間に、2回目が届く（1回目の店はまだ記録されていない）
        const outcome = await call(others(id, 2));
        during.push({ status: outcome.response.status, json: outcome.json });
        return geminiResponse(OTHERS_OUTPUT);
      }
      return geminiResponse(second);
    });
    const outcome = await call(others(id, 1));
    expect(during).toEqual([
      {
        status: 200,
        json: {
          ok: true,
          kind: "recommended",
          round: 2,
          intro: second.intro,
          izakayas: second.picks.map((pick) => ({ id: pick.id, name: nameOf(pick.id), reason: pick.reason })),
          othersLeft: 0,
        },
      },
    ]);
    expect(outcome.response.status).toBe(200);
    // 店 5 は2回目が先に記録したので、1回目は店 4 だけ
    expect((outcome.json as { izakayas: unknown }).izakayas).toEqual([{ id: 4, name: nameOf(4), reason: OTHERS_OUTPUT.picks[0]!.reason }]);
    const rows = await recommendationsOf(id);
    expect(rows.map((row) => [row.izakaya_id, row.round, row.position])).toEqual([
      [1, 0, 0],
      [2, 0, 1],
      [5, 2, 2],
      [6, 2, 3],
      [4, 1, 4],
    ]);
    // 回数とトークンは、重なった回の分も残す
    expect((await consultationRows())[0]).toMatchObject({ gemini_calls: 6, input_tokens: USAGE.inputTokens * 2, output_tokens: USAGE.outputTokens * 2 });
    expect(await othersCountOf(id)).toBe(2);
  });

  it("重なった回がすべての店を先に記録していたら、1回目は none（前置きだけ）を返す", async () => {
    const id = await recommendedConsultation();
    stubGemini(async (index) => {
      if (index === 0) await call(others(id, 2));
      return geminiResponse(OTHERS_OUTPUT);
    });
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toEqual({ ok: true, kind: "none", round: 1, intro: OTHERS_OUTPUT.intro, othersLeft: 1 });
    // ログの行は確かめない（中で呼んだ2回目の runRouteAction が console の差し替えを戻すため。none の行は「0 店」で確かめる）
    expect((await recommendationsOf(id)).map((row) => row.izakaya_id)).toEqual([...FIRST_PICKS, 4, 5]);
  });
});

describe("回数に数えない（FR-021）", () => {
  it("ほかの店もの口は相談の行を作らず、その日の数えを変えない", async () => {
    const id = await recommendedConsultation();
    stubGemini(() => geminiResponse(OTHERS_OUTPUT));
    expect((await call(others(id, 1))).response.status).toBe(200);
    const rows = await consultationRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ counted: 1 });
  });
});

describe("Gemini の結果（R-11。回は使い、状態は recommended のまま。本文に othersLeft）", () => {
  it("打ち切り → 504 の timeout。Gemini の回数は足す。続けて次の回（round 2）を使える", async () => {
    const id = await recommendedConsultation();
    stubGemini((index) => (index === 0 ? Promise.reject(timeoutError()) : geminiResponse(OTHERS_OUTPUT)));
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(504);
    expect(outcome.json).toEqual({ ok: false, error: "timeout", othersLeft: 1 });
    expect(expectOneOjiLine(outcome)).toMatchObject({ step: "others", result: "timeout" });
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 5 });
    expect(await othersCountOf(id)).toBe(1);
    // 失敗した回はもう使えない。次の回は使える
    expect((await call(others(id, 1))).response.status).toBe(409);
    const next = await call(others(id, 2));
    expect(next.response.status).toBe(200);
    expect(next.json).toMatchObject({ ok: true, kind: "recommended", round: 2, othersLeft: 0 });
  });

  it("429 → 503 の resting", async () => {
    const id = await recommendedConsultation();
    stubGemini(() => new Response("{}", { status: 429 }));
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(503);
    expect(outcome.json).toEqual({ ok: false, error: "resting", othersLeft: 1 });
    expect(expectOneOjiLine(outcome)).toMatchObject({ step: "others", result: "resting", geminiStatus: 429 });
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 5 });
  });

  it("キーが無い → 呼ばずに 503 の resting。Gemini の回数は足さない。回は使う", async () => {
    const id = await recommendedConsultation();
    setGeminiKey(undefined);
    const fetchSpy = stubNoFetch();
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(503);
    expect(outcome.json).toEqual({ ok: false, error: "resting", othersLeft: 1 });
    expect(fetchSpy.calls()).toBe(0);
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 4 });
    expect(await othersCountOf(id)).toBe(1);
  });

  it("ほかの失敗（500）→ 502 の failed", async () => {
    const id = await recommendedConsultation();
    stubGemini(() => new Response("synthetic", { status: 500 }));
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed", othersLeft: 1 });
    expect((await consultationRows())[0]).toMatchObject({ status: "recommended", gemini_calls: 5 });
  });

  it("検査に合わない答え（店が4つ）→ 502 の failed。店の行は足さない", async () => {
    const id = await recommendedConsultation();
    stubGemini(() =>
      geminiResponse({
        intro: OTHERS_OUTPUT.intro,
        picks: [4, 5, 6, 9].map((izakayaId) => ({ id: izakayaId, reason: "合成の理由" })),
      }),
    );
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed", othersLeft: 1 });
    expect((await recommendationsOf(id)).map((row) => row.izakaya_id)).toEqual(FIRST_PICKS);
  });
});

describe("D1 の失敗", () => {
  it("持ち分を取る文が投げる → 500 の server。エラーの1行に D1 のエラーの文が無い。Gemini を呼ばない", async () => {
    const id = await recommendedConsultation();
    await env.DB.prepare(CONSULTATION_UPDATE_TRIGGER).run();
    const fetchSpy = stubNoFetch();
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(500);
    expect(outcome.json).toEqual({ ok: false, error: "server" });
    expect(expectOneOjiLine(outcome, ["synthetic_oji_others_claim_failure"])).toMatchObject({ step: "others", result: "server" });
    expect(fetchSpy.calls()).toBe(0);
    expect(outcome.errorLines.length).toBeGreaterThanOrEqual(1);
    for (const line of outcome.errorLines) {
      for (const forbidden of ["synthetic_oji_others_claim_failure", "ABORT", String(MARKED_USER_ID)]) expect(line.includes(forbidden), forbidden).toBe(false);
    }
  });

  it("Gemini ok → 店の行を書く文が投げる → 500 の server（本文に othersLeft）。回数とトークンは足し、状態は recommended のまま", async () => {
    const id = await recommendedConsultation();
    await env.DB.prepare(RECOMMEND_INSERT_TRIGGER).run();
    stubGemini(() => geminiResponse(OTHERS_OUTPUT));
    const outcome = await call(others(id, 1));
    expect(outcome.response.status).toBe(500);
    expect(outcome.json).toEqual({ ok: false, error: "server", othersLeft: 1 });
    expect(expectOneOjiLine(outcome, ["synthetic_oji_others_failure"])).toMatchObject({ step: "others", result: "server" });
    expect((await consultationRows())[0]).toMatchObject({
      status: "recommended",
      gemini_calls: 5,
      input_tokens: USAGE.inputTokens,
      output_tokens: USAGE.outputTokens,
    });
    expect(await othersCountOf(id)).toBe(1);
    for (const line of outcome.errorLines) {
      for (const forbidden of ["synthetic_oji_others_failure", "ABORT", String(MARKED_USER_ID)]) expect(line.includes(forbidden), forbidden).toBe(false);
    }
  });
});
