// 相談の始めに選ぶもの（3問の題材・選択肢の数・おまかせ・口調のつまみ・近況のお題・時の情報）と、その記録（variety_json）の読み書き
// （specs/011-oji-variety の research.md R-03・R-04、data-model.md の 2、FR-002〜FR-004・FR-008・FR-008a・FR-013・FR-022）。
// 選ぶ関数は乱数の関数と時刻を受け取る純粋な関数（テストは種を固定し、本番は cryptoRandom を渡す）。

import { z } from "zod";

import { pickUniform, weightedPick, type Random } from "./random";
import { timeOfDayJst, type OjiTimeOfDay } from "./time-of-day";
import type { OjiKnob, OjiTopic, OjiTopicBand } from "./voice-config";

/** 相談の始めに選んだもの（記録の variety_json の形。data-model.md の 2） */
export type OjiVariety = {
  /** 3問の題材の名前（oji-topics.md の「題材」の列の値。重ならない） */
  topics: [string, string, string];
  /** 各問で Gemini に作らせる選択肢の数（おまかせを除く。2〜5。おまかせの問は 2〜4） */
  choiceCounts: [number, number, number];
  /** 各問におまかせの選択肢を足すか */
  omakase: [boolean, boolean, boolean];
  /** 口調のつまみの名前と選んだ値（揺らすつまみだけ） */
  knobs: Record<string, string>;
  /** 近況のお題 */
  greetingTopic: string;
  /** 相談を始めたときの時の情報（言葉だけ） */
  time: OjiTimeOfDay;
};

/** おまかせを入れる割合（各問。FR-004） */
const OMAKASE_RATE = 1 / 3;
/** おまかせでない問の選択肢の数と重み（3・4 を出やすくする。R-03） */
const CHOICE_COUNTS = [
  { count: 2, weight: 1 },
  { count: 3, weight: 2 },
  { count: 4, weight: 2 },
  { count: 5, weight: 1 },
] as const;
/** おまかせの問で Gemini に作らせる数の上限（サーバーが足して 5 個まで） */
const OMAKASE_MAX_COUNT = 4;

export type PlanVarietyInput = {
  random: Random;
  now: Date;
  /** 同じ人の前回の相談の1問目の題材（無ければ null） */
  previousFirstTopic: string | null;
  topics: readonly OjiTopic[];
  voice: { knobs: readonly OjiKnob[]; greetingTopics: readonly string[] };
};

/** 題材の重みに使う時間帯（土曜と日曜祝日は、朝にも昼の重みを使う。R-04） */
function weightBand(time: OjiTimeOfDay): OjiTopicBand {
  return time.band === "朝" && time.day !== "平日" ? "昼" : time.band;
}

/** 選択肢の数を1つ引く */
function drawChoiceCount(random: Random, omakase: boolean): number {
  const candidates = CHOICE_COUNTS.filter((entry) => !omakase || entry.count <= OMAKASE_MAX_COUNT);
  return weightedPick(candidates, (entry) => entry.weight, random)!.count;
}

/** 相談の始めに選ぶ */
export function planVariety(input: PlanVarietyInput): OjiVariety {
  const { random, topics } = input;
  if (topics.length < 3) throw new Error("題材は3つ以上いる");
  const time = timeOfDayJst(input.now);
  const band = weightBand(time);
  const weightOf = (topic: OjiTopic) => topic.weights[band];

  // 1問目: 前回の1問目の題材を除く（候補が1つしか残らないなら除かない）
  const excludePrevious = input.previousFirstTopic !== null && topics.filter((topic) => topic.name !== input.previousFirstTopic).length >= 1;
  const first = weightedPick(topics, weightOf, random, (topic) => excludePrevious && topic.name === input.previousFirstTopic);
  if (first === undefined) throw new Error("1問目の題材を選べない");
  const chosen: OjiTopic[] = [first];
  // 2問目・3問目: 選んだ題材を除いて引く
  for (let i = 0; i < 2; i += 1) {
    const next = weightedPick(topics, weightOf, random, (topic) => chosen.includes(topic));
    if (next === undefined) throw new Error("題材を選べない");
    chosen.push(next);
  }

  const omakase = [0, 1, 2].map(() => random() < OMAKASE_RATE) as [boolean, boolean, boolean];
  const choiceCounts = omakase.map((value) => drawChoiceCount(random, value)) as [number, number, number];

  const knobs: Record<string, string> = {};
  for (const knob of input.voice.knobs) {
    const value = pickUniform(knob.values, random);
    if (value !== undefined) knobs[knob.name] = value;
  }
  const greetingTopic = pickUniform(input.voice.greetingTopics, random);
  if (greetingTopic === undefined) throw new Error("近況のお題を選べない");

  return {
    topics: [chosen[0]!.name, chosen[1]!.name, chosen[2]!.name],
    choiceCounts,
    omakase,
    knobs,
    greetingTopic,
    time,
  };
}

const choiceCountSchema = z.number().int().min(2).max(5);

const varietySchema = z
  .strictObject({
    topics: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]),
    choiceCounts: z.tuple([choiceCountSchema, choiceCountSchema, choiceCountSchema]),
    omakase: z.tuple([z.boolean(), z.boolean(), z.boolean()]),
    knobs: z.record(z.string(), z.string()),
    greetingTopic: z.string().min(1),
    time: z.strictObject({
      day: z.enum(["平日", "土曜", "日曜祝日"]),
      band: z.enum(["朝", "昼", "夕方", "夜", "深夜"]),
      season: z.enum(["春", "夏", "秋", "冬"]),
    }),
  })
  .refine((value) => new Set(value.topics).size === 3)
  .refine((value) => value.omakase.every((omakase, index) => !omakase || value.choiceCounts[index]! <= OMAKASE_MAX_COUNT));

/**
 * 記録の variety_json を読む。NULL（F10 の相談）・JSON でない・形が違うなら null。
 * 題材の候補を渡したときは、候補に無い題材（文書から消した題材）があっても null。
 */
export function parseVariety(json: string | null, topics?: readonly OjiTopic[]): OjiVariety | null {
  if (json === null || json === "") return null;
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  const parsed = varietySchema.safeParse(value);
  if (!parsed.success) return null;
  if (topics !== undefined) {
    const names = new Set(topics.map((topic) => topic.name));
    if (!parsed.data.topics.every((name) => names.has(name))) return null;
  }
  return parsed.data as OjiVariety;
}
