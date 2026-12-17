// 相談の始めに選ぶものの単体テスト（app/lib/oji/variety.ts の planVariety・parseVariety。specs/011-oji-variety の research.md R-03・R-04、
// data-model.md の 2、FR-002〜FR-004・FR-008・FR-008a・FR-013・FR-022、tasks.md T005）。
// 乱数は種を固定した mulberry32、時刻は固定の Date。題材・つまみ・お題は合成の設定（文書の言葉は Nao の承認で変わるため）。本物の文書でも動くことを1つ確かめる。
import { describe, expect, it } from "vitest";

import { mulberry32 } from "../app/lib/oji/random";
import { timeOfDayJst } from "../app/lib/oji/time-of-day";
import { parseVariety, planVariety, type OjiVariety } from "../app/lib/oji/variety";
import { ojiVoiceConfig, type OjiKnob, type OjiTopic } from "../app/lib/oji/voice-config";

/** 日本時間の日時から Date を作る */
function jst(y: number, m: number, d: number, hour: number): Date {
  return new Date(Date.UTC(y, m - 1, d, hour - 9));
}

/** 平日（木曜）の朝・夜、土曜の朝 */
const WEEKDAY_MORNING = jst(2026, 12, 17, 7);
const WEEKDAY_NIGHT = jst(2026, 12, 17, 20);
const SATURDAY_MORNING = jst(2026, 12, 19, 7);

const flat = (weight: number) => ({ 朝: weight, 昼: weight, 夕方: weight, 夜: weight, 深夜: weight });

/** 合成の題材（朝向き・夜向き・ふつう3つ） */
const TOPICS: OjiTopic[] = [
  { name: "合成の朝向き", tags: ["合成タグA"], weights: { 朝: 3, 昼: 1, 夕方: 1, 夜: 0.5, 深夜: 0.5 } },
  { name: "合成の昼向き", tags: ["合成タグB"], weights: { 朝: 0.5, 昼: 3, 夕方: 1, 夜: 0.5, 深夜: 0.5 } },
  { name: "合成の夜向き", tags: ["合成タグC"], weights: { 朝: 0.5, 昼: 0.5, 夕方: 1, 夜: 3, 深夜: 3 } },
  { name: "合成のふつう1", tags: ["合成タグD", "合成タグE"], weights: flat(1) },
  { name: "合成のふつう2", tags: ["合成タグF"], weights: flat(1) },
];
const KNOBS: OjiKnob[] = [
  { name: "合成のつまみ甲", values: ["少し", "多め"] },
  { name: "合成のつまみ乙", values: ["なし", "ときどき", "いつも"] },
];
const GREETINGS = ["合成のお題1", "合成のお題2", "合成のお題3"];
const VOICE = { knobs: KNOBS, greetingTopics: GREETINGS };

function plan(seed: number, options: { now?: Date; previousFirstTopic?: string | null; topics?: OjiTopic[] } = {}): OjiVariety {
  return planVariety({
    random: mulberry32(seed),
    now: options.now ?? WEEKDAY_MORNING,
    previousFirstTopic: options.previousFirstTopic ?? null,
    topics: options.topics ?? TOPICS,
    voice: VOICE,
  });
}

/** 種を 1〜n に変えて n 回選ぶ */
function many(n: number, options: Parameters<typeof plan>[1] = {}): OjiVariety[] {
  return Array.from({ length: n }, (_, i) => plan(i + 1, options));
}

describe("planVariety（題材）", () => {
  it("3問の題材は、題材の候補から重ならない3つ", () => {
    const names = new Set(TOPICS.map((topic) => topic.name));
    for (const variety of many(300)) {
      expect(new Set(variety.topics).size).toBe(3);
      for (const topic of variety.topics) expect(names.has(topic)).toBe(true);
    }
  });

  it("前回の1問目の題材は、今回の1問目に選ばない（2問目・3問目には選びうる）", () => {
    const previous = TOPICS[3]!.name;
    const varieties = many(1_000, { previousFirstTopic: previous });
    for (const variety of varieties) expect(variety.topics[0]).not.toBe(previous);
    expect(varieties.some((variety) => variety.topics.slice(1).includes(previous))).toBe(true);
  });

  it("前回の1問目の題材が候補に無い（文書から消した）なら、何も除かない", () => {
    const firsts = new Set(many(500, { previousFirstTopic: "消した合成の題材" }).map((variety) => variety.topics[0]));
    expect(firsts.size).toBe(TOPICS.length);
  });

  it("題材がちょうど3つでも、前回の1問目を除いて3つを選べる", () => {
    const three = TOPICS.slice(0, 3);
    for (const variety of many(200, { topics: three, previousFirstTopic: three[0]!.name })) {
      expect(variety.topics[0]).not.toBe(three[0]!.name);
      expect([...variety.topics].sort()).toEqual(three.map((topic) => topic.name).sort());
    }
  });

  it("どの題材も、どの時間帯でも、1問目に選ばれうる（重みは 0 にしない。1,000 回で 3% 以上）", () => {
    for (const now of [WEEKDAY_MORNING, WEEKDAY_NIGHT]) {
      const counts = new Map<string, number>();
      for (const variety of many(1_000, { now })) counts.set(variety.topics[0], (counts.get(variety.topics[0]) ?? 0) + 1);
      for (const topic of TOPICS) expect(counts.get(topic.name) ?? 0, `${topic.name} ${now.toISOString()}`).toBeGreaterThan(30);
    }
  });

  it("時の重みで選ばれやすくなる（平日の朝は朝向き、夜は夜向きが1問目に多い）", () => {
    const share = (now: Date, name: string) => many(1_000, { now }).filter((variety) => variety.topics[0] === name).length / 1_000;
    expect(share(WEEKDAY_MORNING, "合成の朝向き")).toBeGreaterThan(share(WEEKDAY_NIGHT, "合成の朝向き") * 2);
    expect(share(WEEKDAY_NIGHT, "合成の夜向き")).toBeGreaterThan(share(WEEKDAY_MORNING, "合成の夜向き") * 2);
  });

  it("土曜と日曜祝日の朝は、昼の重みを使う", () => {
    const share = (now: Date, name: string) => many(1_000, { now }).filter((variety) => variety.topics[0] === name).length / 1_000;
    expect(share(SATURDAY_MORNING, "合成の昼向き")).toBeGreaterThan(share(WEEKDAY_MORNING, "合成の昼向き") * 2);
    // 日曜祝日（2026-11-23 勤労感謝の日の朝）も同じ
    expect(share(jst(2026, 11, 23, 7), "合成の昼向き")).toBeGreaterThan(share(WEEKDAY_MORNING, "合成の昼向き") * 2);
  });
});

describe("planVariety（選択肢の数とおまかせ）", () => {
  it("選択肢の数は 2〜5、おまかせの問は 2〜4（足した後も 5 個まで）", () => {
    for (const variety of many(1_000)) {
      variety.choiceCounts.forEach((count, index) => {
        expect(Number.isInteger(count)).toBe(true);
        expect(count).toBeGreaterThanOrEqual(2);
        expect(count).toBeLessThanOrEqual(variety.omakase[index] ? 4 : 5);
      });
    }
  });

  it("おまかせは問ごとにおおよそ 1/3（1,000 回で 28〜39%）", () => {
    const varieties = many(1_000);
    for (const index of [0, 1, 2]) {
      const share = varieties.filter((variety) => variety.omakase[index]).length / varieties.length;
      expect(share, String(index)).toBeGreaterThan(0.28);
      expect(share, String(index)).toBeLessThan(0.39);
    }
  });

  it("おまかせでない問の数は、3・4 が 2・5 より出やすい（重み 1:2:2:1）", () => {
    const counts = new Map<number, number>();
    for (const variety of many(1_000)) {
      variety.choiceCounts.forEach((count, index) => {
        if (!variety.omakase[index]) counts.set(count, (counts.get(count) ?? 0) + 1);
      });
    }
    for (const n of [2, 3, 4, 5]) expect(counts.get(n) ?? 0, String(n)).toBeGreaterThan(0);
    expect(counts.get(3)!).toBeGreaterThan(counts.get(2)! * 1.5);
    expect(counts.get(4)!).toBeGreaterThan(counts.get(5)! * 1.5);
  });
});

describe("planVariety（つまみ・お題・時の情報）", () => {
  it("つまみは、相談ごとに選ぶ値のあるつまみごとに、その値から1つ。どの値も選ばれうる", () => {
    const seen = new Map<string, Set<string>>();
    for (const variety of many(500)) {
      expect(Object.keys(variety.knobs).sort()).toEqual(KNOBS.map((knob) => knob.name).sort());
      for (const knob of KNOBS) {
        expect(knob.values).toContain(variety.knobs[knob.name]);
        const set = seen.get(knob.name) ?? new Set<string>();
        set.add(variety.knobs[knob.name]!);
        seen.set(knob.name, set);
      }
    }
    for (const knob of KNOBS) expect([...seen.get(knob.name)!].sort()).toEqual([...knob.values].sort());
  });

  it("近況のお題は束から1つ。どのお題も選ばれうる", () => {
    const seen = new Set(many(300).map((variety) => variety.greetingTopic));
    expect([...seen].sort()).toEqual([...GREETINGS].sort());
  });

  it("時の情報は、渡した時刻の日本時間の言葉", () => {
    expect(plan(1, { now: WEEKDAY_MORNING }).time).toEqual(timeOfDayJst(WEEKDAY_MORNING));
    expect(plan(1, { now: SATURDAY_MORNING }).time).toEqual({ day: "土曜", band: "朝", season: "冬" });
  });
});

describe("planVariety（乱数と種）", () => {
  it("同じ種なら同じ結果、種を変えると結果が変わる", () => {
    expect(plan(10)).toEqual(plan(10));
    const results = new Set(many(50).map((variety) => JSON.stringify(variety)));
    expect(results.size).toBeGreaterThan(40);
  });

  it("本物の文書（ojiVoiceConfig）でも選べる", () => {
    const config = ojiVoiceConfig();
    const variety = planVariety({ random: mulberry32(1), now: WEEKDAY_MORNING, previousFirstTopic: null, topics: config.topics, voice: config });
    expect(new Set(variety.topics).size).toBe(3);
    expect(config.greetingTopics).toContain(variety.greetingTopic);
    expect(Object.keys(variety.knobs).sort()).toEqual(config.knobs.map((knob) => knob.name).sort());
  });
});

describe("parseVariety（記録の variety_json を読む）", () => {
  const variety = plan(3);
  const json = JSON.stringify(variety);

  it("記録した JSON を読むと、同じ値に戻る", () => {
    expect(parseVariety(json)).toEqual(variety);
    expect(parseVariety(json, TOPICS)).toEqual(variety);
  });

  it("NULL（F10 の相談）・JSON でない・形が違うなら null", () => {
    expect(parseVariety(null)).toBeNull();
    expect(parseVariety("")).toBeNull();
    expect(parseVariety("{")).toBeNull();
    expect(parseVariety("[]")).toBeNull();
    const broken: unknown[] = [
      { ...variety, topics: [variety.topics[0], variety.topics[0], variety.topics[1]] }, // 題材が重なる
      { ...variety, topics: variety.topics.slice(0, 2) },
      { ...variety, choiceCounts: [1, 3, 3] },
      { ...variety, choiceCounts: [6, 3, 3] },
      { ...variety, choiceCounts: [2.5, 3, 3] },
      { ...variety, choiceCounts: [5, 3, 3], omakase: [true, false, false] }, // おまかせの問は 4 まで
      { ...variety, omakase: [true, false] },
      { ...variety, knobs: { 合成: 1 } },
      { ...variety, greetingTopic: 3 },
      { ...variety, time: { ...variety.time, band: "未明" } },
      { ...variety, extra: "x" },
    ];
    for (const value of broken) expect(parseVariety(JSON.stringify(value)), JSON.stringify(value)).toBeNull();
  });

  it("題材の候補を渡したとき、候補に無い題材（文書から消した題材）があれば null", () => {
    const removed = TOPICS.filter((topic) => topic.name !== variety.topics[1]);
    expect(parseVariety(json, removed)).toBeNull();
  });
});
