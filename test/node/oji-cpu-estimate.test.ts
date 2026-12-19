// CPU の目安（specs/010-oji-consult の quickstart.md の 4、research.md R-08、tasks.md T007）。
// workerd は要求の途中で時計を進めないので、Node 上で計る。合成の 155 店分のおすすめの要求の組み立て（buildGeminiRequest）と、
// 3 店のおすすめの答えの検査（readGeminiJson・parseRecommendOutput）を 100 回流し、1回あたりの時間をテストの出力に出す。
// 合否にはしない（あくまで目安。値は tasks.md の T043 で、tasks の最後に書く）。本当の CPU 時間はマージの後に staging で見る。
// F11（specs/011-oji-variety の quickstart.md の 4、research.md R-12、FR-024、tasks.md T044）: F11 のおすすめの要求（店の並びを毎回混ぜる・
// 時の情報・口調のつまみ・反応の一言を求める）の組み立てを、F10 の形の要求（今の組み立ての関数に F10 と同じ材料を渡す。並びはそのまま・つまみなし・反応なし）と同じ流れの中で交互に計り、
// 1回あたりの時間と比をテストの出力に出す（合否にしない。値は specs/011-oji-variety/tasks.md の T044 の記録に書く）。
// app/lib/oji/ の .server.ts は Workers 向けの型の設定で検査するので、Node 向けの型の設定（tsconfig.scripts.json）には入れず、型の検査の外にして読み込む。
import { describe, expect, it } from "vitest";

type PromptInput = {
  locale: "ja" | "en";
  step: "recommend";
  turns: { question: string; choices: string[]; answer: string; omakase: boolean }[];
  izakayas: { id: number; name: string; description: string; tags: string[] }[];
  // F11 で足した材料（specs/011-oji-variety の contracts/gemini.md の 2）
  time: { day: string; band: string; season: string };
  knobs: Record<string, string>;
  mode?: "normal" | "pick" | "others";
  wantReaction?: boolean;
};
type PromptModule = { buildGeminiRequest(input: PromptInput): unknown };
type OutputModule = {
  readGeminiJson(body: unknown): { ok: true; value: unknown } | { ok: false };
  parseRecommendOutput(value: unknown, listedIds: ReadonlySet<number>): unknown;
};

type RandomModule = {
  mulberry32(seed: number): () => number;
  shuffle<T>(items: readonly T[], random: () => number): T[];
};

const PROMPT_PATH: string = "../../app/lib/oji/prompt.server.ts";
const RANDOM_PATH: string = "../../app/lib/oji/random.ts";
const OUTPUT_PATH: string = "../../app/lib/oji/output.server.ts";

const SHOP_COUNT = 155;
const ROUNDS = 100;

/** 合成の店（紹介文は 80 字を超える長さにして、切る処理も通す） */
const izakayas = Array.from({ length: SHOP_COUNT }, (_, i) => ({
  id: i + 1,
  name: `架空酒場${i + 1}`,
  description: `合成の紹介文${i + 1}。`.padEnd(120, "あ"),
  tags: ["立ち飲み", "安い", "ホルモン"].slice(0, (i % 3) + 1),
}));

const turns = [
  { question: "何人で、呑むのカナ？", choices: ["ひとり", "2〜3人", "4人以上"], answer: "2〜3人", omakase: false },
  { question: "お腹は、どれくらい、空いてるカナ？", choices: ["がっつり", "つまみ程度", "呑むだけ"], answer: "つまみ程度", omakase: false },
  { question: "雰囲気は、どうカナ？", choices: ["静か", "にぎやか"], answer: "にぎやか", omakase: false },
];

/** Gemini の応答の見本（3 店のおすすめ） */
const responseText = JSON.stringify({
  candidates: [
    {
      finishReason: "STOP",
      content: {
        role: "model",
        parts: [
          {
            text: JSON.stringify({
              intro: "それなら、この3軒が、いいと思うヨ",
              picks: [
                { id: 3, reason: "立ち呑みで、サクッと、いけるヨ" },
                { id: 42, reason: "つまみが、うまいんダ" },
                { id: 150, reason: "にぎやかで、楽しいヨ" },
              ],
            }),
          },
        ],
      },
    },
  ],
  usageMetadata: { promptTokenCount: 12000, candidatesTokenCount: 300, thoughtsTokenCount: 50 },
});

describe("CPU の目安（合否にしない）", () => {
  it(`合成の ${SHOP_COUNT} 店のおすすめの要求の組み立てと答えの検査を ${ROUNDS} 回流し、1回あたりの時間を出す`, async () => {
    const prompt = (await import(/* @vite-ignore */ PROMPT_PATH)) as PromptModule;
    const output = (await import(/* @vite-ignore */ OUTPUT_PATH)) as OutputModule;
    const listed = new Set(izakayas.map((shop) => shop.id));
    const input: PromptInput = { locale: "ja", step: "recommend", turns, izakayas, time: { day: "平日", band: "夜", season: "冬" }, knobs: {} };

    // 1回目（読み込みの直後の準備の分）を外す
    JSON.stringify(prompt.buildGeminiRequest(input));

    let requestBytes = 0;
    const startBuild = performance.now();
    for (let i = 0; i < ROUNDS; i++) requestBytes = JSON.stringify(prompt.buildGeminiRequest(input)).length;
    const buildMs = (performance.now() - startBuild) / ROUNDS;

    let parsed: unknown = null;
    const startParse = performance.now();
    for (let i = 0; i < ROUNDS; i++) {
      const json = output.readGeminiJson(JSON.parse(responseText));
      parsed = json.ok ? output.parseRecommendOutput(json.value, listed) : null;
    }
    const parseMs = (performance.now() - startParse) / ROUNDS;

    console.log(
      `[oji-cpu-estimate] ${SHOP_COUNT} 店のおすすめの要求の組み立て（JSON にするまで）: 1回あたり ${buildMs.toFixed(3)} ms（本文 ${requestBytes} 文字）／` +
        `3 店のおすすめの答えの検査（応答の JSON の読みから）: 1回あたり ${parseMs.toFixed(3)} ms（${ROUNDS} 回の平均、Node ${process.version}）`,
    );
    expect(parsed).not.toBeNull();
    expect(requestBytes).toBeGreaterThan(0);
  });
});

describe("CPU の目安・F11（合否にしない。specs/011-oji-variety の quickstart.md の 4、FR-024）", () => {
  it(`F11 のおすすめの要求（${SHOP_COUNT} 店の並びを毎回混ぜる・時の情報・つまみ・反応）の組み立てを、F10 の形と交互に ${ROUNDS} 回ずつ流し、1回あたりの時間と比を出す`, async () => {
    const prompt = (await import(/* @vite-ignore */ PROMPT_PATH)) as PromptModule;
    const randomModule = (await import(/* @vite-ignore */ RANDOM_PATH)) as RandomModule;
    const time = { day: "平日", band: "夜", season: "冬" };
    // F10 の形: 店の並びはそのまま、つまみなし、反応を求めない
    const f10Input: PromptInput = { locale: "ja", step: "recommend", turns, izakayas, time, knobs: {} };
    // F11 の形: 口調のつまみ（oji-voice.md の「相談ごとに選ぶ値」の列のあるつまみ）と反応の一言。店の並びは、答える口と同じく要求ごとに混ぜる
    const knobs = { 絵文字の量: "少し", 照れ隠しの一言: "ときどき", 一人称: "ボク" };
    const random = randomModule.mulberry32(20261219);
    const f11Input = (): PromptInput => ({
      locale: "ja",
      step: "recommend",
      mode: "normal",
      turns,
      izakayas: randomModule.shuffle(izakayas, random),
      time,
      knobs,
      wantReaction: true,
    });

    // 1回目（読み込みの直後の準備の分）を外す
    JSON.stringify(prompt.buildGeminiRequest(f10Input));
    JSON.stringify(prompt.buildGeminiRequest(f11Input()));

    // 交互に流して、時計や JIT の偏りを両方に同じだけ載せる
    let f10Total = 0;
    let f11Total = 0;
    let f10Bytes = 0;
    let f11Bytes = 0;
    for (let i = 0; i < ROUNDS; i++) {
      const a = performance.now();
      f10Bytes = JSON.stringify(prompt.buildGeminiRequest(f10Input)).length;
      const b = performance.now();
      f11Bytes = JSON.stringify(prompt.buildGeminiRequest(f11Input())).length;
      const c = performance.now();
      f10Total += b - a;
      f11Total += c - b;
    }
    const f10Ms = f10Total / ROUNDS;
    const f11Ms = f11Total / ROUNDS;

    console.log(
      `[oji-cpu-estimate F11] ${SHOP_COUNT} 店のおすすめの要求の組み立て（JSON にするまで）: F10 の形 1回あたり ${f10Ms.toFixed(3)} ms（本文 ${f10Bytes} 文字）／` +
        `F11 の形（並びを混ぜる・時の情報・つまみ・反応） 1回あたり ${f11Ms.toFixed(3)} ms（本文 ${f11Bytes} 文字）／比 ${(f11Ms / f10Ms).toFixed(2)}（${ROUNDS} 回ずつの平均、Node ${process.version}）`,
    );
    expect(f10Bytes).toBeGreaterThan(0);
    expect(f11Bytes).toBeGreaterThan(0);
  });
});
