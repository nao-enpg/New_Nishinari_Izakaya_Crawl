// 題材の文書と口調の文書の読み解きの単体テスト（app/lib/oji/voice-config.ts。specs/011-oji-variety の research.md S-05・R-03〜R-05、
// FR-001・FR-002・FR-003・FR-008・FR-008a、tasks.md T004）。
// 文書の文（題材の名前・お題・見本の言葉）は Nao の承認で変わりうるので、テストは具体的な言葉に頼らず、形（テーブルの列・重みの範囲・章があること・
// 質問の見本が無いこと・揺らしてはいけないつまみに値が無いこと）を確かめる。崩した文書は、本物の文書の行を書き換えて作る（合成）。
import { describe, expect, it } from "vitest";

import topicsDocument from "../app/lib/oji/oji-topics.md?raw";
import voiceDocument from "../app/lib/oji/oji-voice.md?raw";
import { ojiVoiceConfig, OJI_TIME_BANDS, parseTopicsDocument, parseVoiceDocument } from "../app/lib/oji/voice-config";

/** テーブルの行（| で始まる行）のうち、1つ目の列が name の行を、cells で置き換える */
function replaceRow(document: string, name: string, cells: (current: string[]) => string[]): string {
  const lines = document.split("\n");
  const index = lines.findIndex((line) => line.startsWith("|") && line.split("|")[1]?.trim() === name);
  expect(index, name).toBeGreaterThanOrEqual(0);
  const current = lines[index]!.split("|").slice(1, -1).map((cell) => cell.trim());
  lines[index] = `| ${cells(current).join(" | ")} |`;
  return lines.join("\n");
}

/** 題材のテーブルの、データの行（見出しと区切りを除く） */
function topicRows(document: string): string[][] {
  const start = document.indexOf("## 題材");
  return document
    .slice(start)
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2)
    .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
}

/** 本物の文書の最初の題材の名前（言葉に頼らないため、文書から読む） */
const FIRST_TOPIC = topicRows(topicsDocument)[0]![0]!;

describe("題材の文書（oji-topics.md）", () => {
  const topics = parseTopicsDocument(topicsDocument);

  it("本物の文書が読み解け、題材は3つ以上で、名前が重ならない", () => {
    expect(topics.length).toBeGreaterThanOrEqual(3);
    expect(new Set(topics.map((topic) => topic.name)).size).toBe(topics.length);
    expect(topics.length).toBe(topicRows(topicsDocument).length);
  });

  it("どの題材にも関わるタグが1つ以上あり、タグは空でない", () => {
    for (const topic of topics) {
      expect(topic.tags.length, topic.name).toBeGreaterThan(0);
      for (const tag of topic.tags) expect(tag.trim(), topic.name).not.toBe("");
    }
  });

  it("どの題材も、5つの時間帯の重みが 0.5〜3 で、0 が無い", () => {
    expect(OJI_TIME_BANDS).toEqual(["朝", "昼", "夕方", "夜", "深夜"]);
    for (const topic of topics) {
      expect(Object.keys(topic.weights).sort(), topic.name).toEqual([...OJI_TIME_BANDS].sort());
      for (const band of OJI_TIME_BANDS) {
        expect(topic.weights[band], `${topic.name} ${band}`).toBeGreaterThanOrEqual(0.5);
        expect(topic.weights[band], `${topic.name} ${band}`).toBeLessThanOrEqual(3);
      }
    }
  });

  it("「公衆トイレ」は題材のタグに入れない（research.md R-05）", () => {
    for (const topic of topics) expect(topic.tags).not.toContain("公衆トイレ");
  });

  it("重みが 0・3 を超える・0.5 未満・数でないなら、読み解きで落ちる", () => {
    for (const bad of ["0", "4", "0.4", "たくさん", ""]) {
      const broken = replaceRow(topicsDocument, FIRST_TOPIC, (cells) => [cells[0]!, cells[1]!, bad, ...cells.slice(3)]);
      expect(() => parseTopicsDocument(broken), bad).toThrow();
    }
  });

  it("列が足りない行・関わるタグが空の行・名前が重なる行があれば落ちる", () => {
    expect(() => parseTopicsDocument(replaceRow(topicsDocument, FIRST_TOPIC, (cells) => cells.slice(0, 6)))).toThrow();
    expect(() => parseTopicsDocument(replaceRow(topicsDocument, FIRST_TOPIC, (cells) => [cells[0]!, "", ...cells.slice(2)]))).toThrow();
    const secondName = topicRows(topicsDocument)[1]![0]!;
    expect(() => parseTopicsDocument(replaceRow(topicsDocument, secondName, (cells) => [FIRST_TOPIC, ...cells.slice(1)]))).toThrow();
  });

  it("題材が3つ未満・「## 題材」の章が無いなら落ちる", () => {
    const rows = topicRows(topicsDocument);
    let fewer = topicsDocument;
    for (const row of rows.slice(2)) fewer = fewer.split("\n").filter((line) => !(line.startsWith("|") && line.split("|")[1]?.trim() === row[0])).join("\n");
    expect(() => parseTopicsDocument(fewer)).toThrow();
    expect(() => parseTopicsDocument(topicsDocument.replace("## 題材", "## だいざい"))).toThrow();
  });
});

describe("口調の文書（oji-voice.md）", () => {
  const voice = parseVoiceDocument(voiceDocument);

  it("「1. つまみ」「5. 見本」「6. 近況のお題」の章がある", () => {
    for (const heading of ["## 1. つまみ", "## 5. 見本", "## 6. 近況のお題"]) expect(voiceDocument).toContain(heading);
  });

  it("相談ごとに選ぶ値のあるつまみだけを読み、どれも値が2つ以上で、選べる値の中にある", () => {
    expect(voice.knobs.length).toBeGreaterThan(0);
    for (const knob of voice.knobs) {
      expect(knob.values.length, knob.name).toBeGreaterThanOrEqual(2);
      expect(new Set(knob.values).size, knob.name).toBe(knob.values.length);
    }
    // 「—」のつまみは読まない
    const dashKnobs = voiceDocument
      .split("\n")
      .filter((line) => line.startsWith("|") && line.split("|")[4]?.trim() === "—")
      .map((line) => line.split("|")[1]!.trim());
    expect(dashKnobs.length).toBeGreaterThan(0);
    for (const name of dashKnobs) expect(voice.knobs.map((knob) => knob.name)).not.toContain(name);
  });

  it("関西弁・半角カタカナ・長さは揺らさない（本物の文書に値が無い）", () => {
    for (const name of ["関西弁", "半角カタカナ", "長さ"]) expect(voice.knobs.map((knob) => knob.name)).not.toContain(name);
  });

  it.each(["関西弁", "半角カタカナ", "長さ"])("%s に相談ごとに選ぶ値が書かれたら落ちる", (name) => {
    // 選べる値の中の値を書いても、揺らしてはいけないつまみなので落ちる（ほかの決まりでなく、この決まりで落ちることを文で確かめる）
    const broken = replaceRow(voiceDocument, name, (cells) => [cells[0]!, cells[1]!, cells[2]!, `${cells[1]!}／合成の値`, cells[4]!]);
    expect(() => parseVoiceDocument(broken)).toThrow(/揺らさない/);
  });

  it("選ぶ値が「選べる値」に無い・1つだけなら落ちる", () => {
    const knobName = voice.knobs[0]!.name;
    expect(() =>
      parseVoiceDocument(replaceRow(voiceDocument, knobName, (cells) => [cells[0]!, cells[1]!, cells[2]!, "合成の値／もう1つの合成の値", cells[4]!])),
    ).toThrow();
    expect(() =>
      parseVoiceDocument(replaceRow(voiceDocument, knobName, (cells) => [cells[0]!, cells[1]!, cells[2]!, voice.knobs[0]!.values[0]!, cells[4]!])),
    ).toThrow();
  });

  it("近況のお題が1つ以上あり、空でなく重ならない", () => {
    expect(voice.greetingTopics.length).toBeGreaterThan(0);
    for (const topic of voice.greetingTopics) expect(topic.trim()).not.toBe("");
    expect(new Set(voice.greetingTopics).size).toBe(voice.greetingTopics.length);
  });

  it("「6. 近況のお題」の章が無い・お題が無いなら落ちる", () => {
    expect(() => parseVoiceDocument(voiceDocument.replace("## 6. 近況のお題", "## 6. きんきょう"))).toThrow();
    const start = voiceDocument.indexOf("## 6. 近況のお題");
    const end = voiceDocument.indexOf("\n## ", start + 1);
    const withoutItems = voiceDocument.slice(0, start) + "## 6. 近況のお題\n\nお題は無い。\n" + voiceDocument.slice(end);
    expect(() => parseVoiceDocument(withoutItems)).toThrow();
  });

  it("「5. 見本」に質問と選択肢の見本が無い（FR-001・SC-002）", () => {
    const start = voiceDocument.indexOf("## 5. 見本");
    const end = voiceDocument.indexOf("\n## ", start + 1);
    const chapter = voiceDocument.slice(start, end);
    const labels = chapter
      .split("\n")
      .filter((line) => line.startsWith("- "))
      .map((line) => line.slice(2).split(/[:：]/)[0]!);
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) expect(label, label).not.toMatch(/質問|選択肢/);
  });

  it("「5. 見本」に質問か選択肢の見本が足されたら落ちる", () => {
    // 見出しの行（「## 5. 見本」で始まる行）の次に、見本を1行足す
    const withSample = (sample: string): string => {
      const result = voiceDocument.replace(/^(## 5\. 見本.*)$/m, `$1\n\n${sample}`);
      expect(result).not.toBe(voiceDocument);
      return result;
    };
    expect(() => parseVoiceDocument(withSample("- 質問: 「合成の質問カナ？」"))).toThrow();
    expect(() => parseVoiceDocument(withSample("- 選択肢: 「合成の答え」「合成の答え2」"))).toThrow();
  });

  it("「1. つまみ」のテーブルの列が足りない行があれば落ちる", () => {
    const knobName = voice.knobs[0]!.name;
    expect(() => parseVoiceDocument(replaceRow(voiceDocument, knobName, (cells) => cells.slice(0, 3)))).toThrow();
  });
});

describe("ojiVoiceConfig（2つの本物の文書を1回だけ読み解く）", () => {
  it("題材・つまみ・近況のお題がそろい、2回目も同じものを返す", () => {
    const config = ojiVoiceConfig();
    expect(config.topics).toEqual(parseTopicsDocument(topicsDocument));
    expect(config.knobs).toEqual(parseVoiceDocument(voiceDocument).knobs);
    expect(config.greetingTopics).toEqual(parseVoiceDocument(voiceDocument).greetingTopics);
    expect(ojiVoiceConfig()).toBe(config);
  });
});
