// 題材の文書（oji-topics.md）と口調の文書（oji-voice.md）の読み解き（specs/011-oji-variety の research.md S-05・R-03〜R-05、
// FR-001・FR-002・FR-003・FR-008・FR-008a）。
// 文書の書き方が崩れていたら、読み解きで例外を投げる（テストと、相談を始めるときに止まる）。文書は ?raw で文字として読む。
// 読み解いた結果は、はじめて使うときに1回だけ作って持っておく。

import topicsDocument from "./oji-topics.md?raw";
import voiceDocument from "./oji-voice.md?raw";

/** 題材の時間帯（文書の列の順） */
export const OJI_TIME_BANDS = ["朝", "昼", "夕方", "夜", "深夜"] as const;
export type OjiTopicBand = (typeof OJI_TIME_BANDS)[number];

/** 1つの題材（名前・関わるタグ・時間帯ごとの選ばれやすさ） */
export type OjiTopic = { name: string; tags: string[]; weights: Record<OjiTopicBand, number> };

/** 相談ごとに値を選ぶ口調のつまみ */
export type OjiKnob = { name: string; values: string[] };

/** 口調の文書から読むもの */
export type OjiVoiceDocument = { knobs: OjiKnob[]; greetingTopics: string[] };

/** 2つの文書をまとめたもの */
export type OjiVoiceConfig = { topics: OjiTopic[]; knobs: OjiKnob[]; greetingTopics: string[] };

/** 相談ごとに揺らしてはいけないつまみ（2026-12-17 Nao「関西弁は入れない」。半角カタカナと長さは読みやすさと料金のため） */
const FIXED_KNOBS = ["関西弁", "半角カタカナ", "長さ"] as const;

const TOPIC_COLUMNS = ["題材", "関わるタグ", ...OJI_TIME_BANDS];
const KNOB_COLUMNS = ["つまみ", "今の値", "選べる値", "相談ごとに選ぶ値", "説明"];
const MIN_TOPICS = 3;
const MIN_WEIGHT = 0.5;
const MAX_WEIGHT = 3;
const NO_VALUE = "—";

/** 見出し（## で始まる行）が条件に合う章の本文。次の「## 」の見出しの手前まで */
function chapter(document: string, isHeading: (heading: string) => boolean, label: string): string {
  const lines = document.split("\n");
  const start = lines.findIndex((line) => line.startsWith("## ") && isHeading(line.slice(3).trim()));
  if (start < 0) throw new Error(`文書に「## ${label}」の章が無い`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n");
}

/** 章の中のテーブル。見出しの行の列を確かめ、データの行の列を返す */
function table(body: string, columns: string[], label: string): string[][] {
  const rows = body
    .split("\n")
    .filter((line) => line.trim().startsWith("|"))
    .map((line) => line.trim().split("|").slice(1, -1).map((cell) => cell.trim()));
  const header = rows[0];
  if (header === undefined || header.join("|") !== columns.join("|")) throw new Error(`「${label}」のテーブルの見出しの列が違う`);
  const data = rows.slice(2);
  for (const row of data) {
    if (row.length !== columns.length) throw new Error(`「${label}」のテーブルに列の数が違う行がある（${row[0] ?? ""}）`);
  }
  return data;
}

/** 0.5〜3 の重み。それ以外は例外 */
function parseWeight(cell: string, where: string): number {
  if (!/^\d+(\.\d+)?$/.test(cell)) throw new Error(`題材の重みが数でない（${where}）`);
  const weight = Number(cell);
  if (weight < MIN_WEIGHT || weight > MAX_WEIGHT) throw new Error(`題材の重みが ${MIN_WEIGHT}〜${MAX_WEIGHT} の外（${where}）`);
  return weight;
}

/** 題材の文書を読み解く */
export function parseTopicsDocument(document: string): OjiTopic[] {
  const rows = table(chapter(document, (heading) => heading === "題材", "題材"), TOPIC_COLUMNS, "題材");
  const topics: OjiTopic[] = [];
  for (const [name, tagCell, ...weightCells] of rows) {
    if (!name) throw new Error("題材の名前が空の行がある");
    if (topics.some((topic) => topic.name === name)) throw new Error(`題材の名前が重なっている（${name}）`);
    const tags = tagCell!.split("・").map((tag) => tag.trim());
    if (tagCell === "" || tags.some((tag) => tag === "")) throw new Error(`関わるタグが空（${name}）`);
    const weights = Object.fromEntries(
      OJI_TIME_BANDS.map((band, index) => [band, parseWeight(weightCells[index]!, `${name} ${band}`)]),
    ) as Record<OjiTopicBand, number>;
    topics.push({ name, tags, weights });
  }
  if (topics.length < MIN_TOPICS) throw new Error(`題材は ${MIN_TOPICS} つ以上いる（${topics.length} つ）`);
  return topics;
}

/** 「／」で区切った値 */
function splitValues(cell: string): string[] {
  return cell.split("／").map((value) => value.trim());
}

/** 口調の文書から、相談ごとに選ぶつまみと近況のお題を読み解く */
export function parseVoiceDocument(document: string): OjiVoiceDocument {
  const knobRows = table(chapter(document, (heading) => heading.startsWith("1. つまみ"), "1. つまみ"), KNOB_COLUMNS, "1. つまみ");
  const knobs: OjiKnob[] = [];
  for (const [name, , selectableCell, perConsultationCell] of knobRows) {
    if (perConsultationCell === NO_VALUE) continue;
    if ((FIXED_KNOBS as readonly string[]).includes(name!)) throw new Error(`「${name}」は相談ごとに揺らさないつまみなので、選ぶ値を書かない`);
    const values = splitValues(perConsultationCell!);
    const selectable = splitValues(selectableCell!);
    if (values.length < 2 || values.some((value) => value === "")) throw new Error(`「${name}」の相談ごとに選ぶ値は2つ以上いる`);
    if (new Set(values).size !== values.length) throw new Error(`「${name}」の相談ごとに選ぶ値が重なっている`);
    for (const value of values) {
      if (!selectable.includes(value)) throw new Error(`「${name}」の相談ごとに選ぶ値が、選べる値に無い（${value}）`);
    }
    knobs.push({ name: name!, values });
  }

  // 質問と選択肢の見本は置かない（Gemini が写して、質問が同じになるため。FR-001）
  const samples = chapter(document, (heading) => heading.startsWith("5. 見本"), "5. 見本");
  for (const line of samples.split("\n")) {
    if (!line.startsWith("- ")) continue;
    const label = line.slice(2).split(/[:：]/)[0]!;
    if (/質問|選択肢/.test(label)) throw new Error("「5. 見本」に質問と選択肢の見本を置かない");
  }

  const greetingTopics = chapter(document, (heading) => heading.startsWith("6. 近況のお題"), "6. 近況のお題")
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).trim());
  if (greetingTopics.length === 0) throw new Error("「6. 近況のお題」にお題が無い");
  if (greetingTopics.some((topic) => topic === "")) throw new Error("「6. 近況のお題」に空のお題がある");
  if (new Set(greetingTopics).size !== greetingTopics.length) throw new Error("「6. 近況のお題」のお題が重なっている");

  return { knobs, greetingTopics };
}

let cached: OjiVoiceConfig | undefined;

/** 2つの本物の文書を読み解いたもの（はじめて使うときに1回だけ読み解く） */
export function ojiVoiceConfig(): OjiVoiceConfig {
  if (cached === undefined) {
    const voice = parseVoiceDocument(voiceDocument);
    cached = { topics: parseTopicsDocument(topicsDocument), knobs: voice.knobs, greetingTopics: voice.greetingTopics };
  }
  return cached;
}
