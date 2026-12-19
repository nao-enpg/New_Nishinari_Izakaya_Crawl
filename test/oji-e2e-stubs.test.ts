// E2E のビルドだけで使う差し替えの単体テスト（app/lib/oji/gemini-client.e2e.server.ts・variety.e2e.server.ts。
// specs/011-oji-variety の data-model.md の 6、contracts/gemini.md の 5、tasks.md T021）。
// 差し替えは外に通信せず、乱数を使わない。答えは本物と同じ検査（output.server.ts）に通す。値は合成のもの。
import { describe, expect, it } from "vitest";

import { callGemini } from "../app/lib/oji/gemini-client.e2e.server";
import type { OjiPromptInput } from "../app/lib/oji/prompt.server";
import { timeOfDayJst } from "../app/lib/oji/time-of-day";
import { parseVariety, planVariety } from "../app/lib/oji/variety.e2e.server";
import { ojiVoiceConfig } from "../app/lib/oji/voice-config";

const CONFIG = { model: "合成のモデル", apiKey: undefined };
const TIME: OjiPromptInput["time"] = { day: "平日", band: "夜", season: "冬" };
/** 日本時間の平日の夜 */
const NOW = new Date("2026-12-17T11:00:00.000Z");
const SHOPS: NonNullable<OjiPromptInput["izakayas"]> = [9, 4, 12, 6].map((id) => ({ id, name: `合成の店${id}`, description: "", tags: [] }));
const TURNS: OjiPromptInput["turns"] = [
  { question: "合成の1問目", choices: ["ひとり", "2〜3人"], answer: "ひとり", omakase: false },
  { question: "合成の2問目", choices: ["つまみ程度", "呑むだけ"], answer: "つまみ程度", omakase: false },
  { question: "合成の3問目", choices: ["静かなお店", "にぎやかなお店"], answer: "静かなお店", omakase: false },
];

const first = (extra: Partial<OjiPromptInput> = {}): OjiPromptInput => ({ locale: "ja", step: "first", questionNo: 1, turns: [], time: TIME, knobs: {}, ...extra });
const next = (extra: Partial<OjiPromptInput> = {}): OjiPromptInput => ({
  locale: "ja",
  step: "next",
  questionNo: 2,
  turns: TURNS.slice(0, 1),
  time: TIME,
  knobs: {},
  ...extra,
});
const recommend = (extra: Partial<OjiPromptInput> = {}): OjiPromptInput => ({
  locale: "ja",
  step: "recommend",
  turns: TURNS,
  izakayas: SHOPS,
  time: TIME,
  knobs: {},
  ...extra,
});

describe("variety.e2e.server.ts（相談の始めに選ぶものの決まった組）", () => {
  const config = ojiVoiceConfig();
  const plan = (previousFirstTopic: string | null = null) =>
    planVariety({
      random: () => {
        throw new Error("差し替えは乱数を使わない");
      },
      now: NOW,
      previousFirstTopic,
      topics: config.topics,
      voice: config,
    });

  it("1問目は5個・おまかせ無し、2問目は3個・おまかせ有り、3問目は4個・おまかせ無し", () => {
    const variety = plan();
    expect(variety.choiceCounts).toEqual([5, 3, 4]);
    expect(variety.omakase).toEqual([false, true, false]);
  });

  it("題材・つまみ・お題は文書の決まった名前（題材は重ならない3つ、時の情報は渡した時刻）", () => {
    const variety = plan();
    expect(new Set(variety.topics).size).toBe(3);
    for (const topic of variety.topics) expect(config.topics.map((t) => t.name)).toContain(topic);
    expect(Object.keys(variety.knobs).sort()).toEqual(config.knobs.map((knob) => knob.name).sort());
    expect(config.greetingTopics).toContain(variety.greetingTopic);
    expect(variety.time).toEqual(timeOfDayJst(NOW));
    expect(plan("合成の前回の題材")).toEqual(variety);
  });

  it("記録の JSON は本物の parseVariety で読める", () => {
    const variety = plan();
    expect(parseVariety(JSON.stringify(variety), config.topics)).toEqual(variety);
  });
});

describe("gemini-client.e2e.server.ts（F11 の差し替えの答え）", () => {
  it("選択肢の数を渡さないときは F10 の答えのまま", async () => {
    const result = await callGemini(first(), CONFIG);
    expect(result).toMatchObject({ ok: true, output: { kind: "question", choices: ["ひとり", "2〜3人", "失敗する", "遅れる", "形が崩れる"] } });
  });

  it("1問目は選択肢の数ちょうどで、試しの答え（失敗する・遅れる・形が崩れる）が先頭", async () => {
    const five = await callGemini(first({ choiceCount: 5, topic: { name: "合成の題材", tags: ["合成タグ"] } }), CONFIG);
    if (!five.ok || five.output.kind !== "question") throw new Error("答えが無い");
    expect(five.output.choices).toHaveLength(5);
    expect(five.output.choices.slice(0, 3)).toEqual(["失敗する", "遅れる", "形が崩れる"]);
    expect(five.output.question).toContain("合成の題材");
  });

  it("2問目は選択肢の数のあと、おまかせの文を最後に足す。反応を求めたら反応がある", async () => {
    const result = await callGemini(next({ choiceCount: 3, wantReaction: true, topic: { name: "合成の題材2", tags: [] } }), CONFIG, { omakaseText: "おぢにおまかせ" });
    if (!result.ok || result.output.kind !== "question") throw new Error("答えが無い");
    expect(result.output.choices).toHaveLength(4);
    expect(result.output.choices.at(-1)).toBe("おぢにおまかせ");
    expect(result.output.choices).toContain("反応を崩す");
    expect(result.output.question).toContain("合成の題材2");
    expect(result.output.reaction).toEqual(expect.any(String));
  });

  it("直前の答えが「反応を崩す」なら、反応だけ検査に合わない（null）で、質問は通る", async () => {
    const turns: OjiPromptInput["turns"] = [{ question: "合成の1問目", choices: ["反応を崩す", "ひとり"], answer: "反応を崩す", omakase: false }];
    const result = await callGemini(next({ turns, choiceCount: 4, wantReaction: true }), CONFIG);
    expect(result).toMatchObject({ ok: true, output: { kind: "question", reaction: null } });
    const recommended = await callGemini(recommend({ turns: [...TURNS.slice(0, 2), { ...TURNS[2]!, answer: "反応を崩す" }], mode: "normal", wantReaction: true }), CONFIG);
    expect(recommended).toMatchObject({ ok: true, output: { kind: "recommend", reaction: null } });
  });

  it("おすすめ（normal）は番号の小さい2店。反応を求めたら反応がある。求めないときは反応の項目が無い", async () => {
    const result = await callGemini(recommend({ mode: "normal", wantReaction: true }), CONFIG);
    if (!result.ok || result.output.kind !== "recommend") throw new Error("答えが無い");
    expect(result.output.picks.map((pick) => pick.id)).toEqual([4, 6]);
    expect(result.output.reaction).toEqual(expect.any(String));
    const f10 = await callGemini(recommend(), CONFIG);
    expect(f10.ok && f10.output).not.toHaveProperty("reaction");
  });

  it("きまぐれ（pick）は、渡された店のうち番号の最も小さい1店", async () => {
    const result = await callGemini(recommend({ mode: "pick", turns: [] }), CONFIG);
    expect(result).toMatchObject({ ok: true, output: { kind: "recommend", picks: [{ id: 4 }] } });
    if (result.ok && result.output.kind === "recommend") expect(result.output.picks).toHaveLength(1);
  });

  it("ほかの店も（others）は、渡された店（すすめた店を除いた一覧）のうち番号の小さい2店", async () => {
    const result = await callGemini(recommend({ mode: "others", izakayas: SHOPS.filter((shop) => shop.id !== 4) }), CONFIG);
    if (!result.ok || result.output.kind !== "recommend") throw new Error("答えが無い");
    expect(result.output.picks.map((pick) => pick.id)).toEqual([6, 9]);
  });

  it("3問目の試しの答え「ほかは無し」なら、ほかの店も（others）は 0 店（none）にする。ふつうのおすすめは変えない", async () => {
    const turns: OjiPromptInput["turns"] = [...TURNS.slice(0, 2), { question: "合成の3問目", choices: ["ほかは無し", "静かなお店"], answer: "ほかは無し", omakase: false }];
    const others = await callGemini(recommend({ mode: "others", turns }), CONFIG);
    if (!others.ok || others.output.kind !== "recommend") throw new Error("答えが無い");
    expect(others.output.picks).toEqual([]);
    const enTurns: OjiPromptInput["turns"] = [...TURNS.slice(0, 2), { question: "synthetic", choices: ["No others", "Quiet"], answer: "No others", omakase: false }];
    const enOthers = await callGemini(recommend({ locale: "en", mode: "others", turns: enTurns }), CONFIG);
    if (!enOthers.ok || enOthers.output.kind !== "recommend") throw new Error("答えが無い");
    expect(enOthers.output.picks).toEqual([]);
    const normal = await callGemini(recommend({ turns }), CONFIG);
    if (!normal.ok || normal.output.kind !== "recommend") throw new Error("答えが無い");
    expect(normal.output.picks.map((pick) => pick.id)).toEqual([4, 6]);
  });

  it("3問目の選択肢は、数の分だけ先頭から「反応を崩す」「ほかは無し」を含む", async () => {
    const result = await callGemini(next({ questionNo: 3, turns: TURNS.slice(0, 2), choiceCount: 4 }), CONFIG);
    if (!result.ok || result.output.kind !== "question") throw new Error("答えが無い");
    expect(result.output.choices.slice(0, 2)).toEqual(["反応を崩す", "ほかは無し"]);
  });

  it("試しの答え（失敗する・遅れる・形が崩れる）は F10 のまま", async () => {
    const turn = (answer: string): OjiPromptInput["turns"] => [{ question: "合成", choices: [answer, "ひとり"], answer, omakase: false }];
    expect(await callGemini(next({ turns: turn("失敗する"), choiceCount: 3 }), CONFIG)).toMatchObject({ ok: false, reason: "failed" });
    expect(await callGemini(next({ turns: turn("遅れる"), choiceCount: 3 }), CONFIG)).toMatchObject({ ok: false, reason: "timeout" });
    expect(await callGemini(next({ turns: turn("形が崩れる"), choiceCount: 3 }), CONFIG)).toMatchObject({ ok: false, reason: "failed" });
  });
});
