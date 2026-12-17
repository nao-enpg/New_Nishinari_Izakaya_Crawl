// variety.ts の E2E のビルドだけの代わり（specs/011-oji-variety の data-model.md の 6、tasks.md T021）。
// vite.config.ts が、CLOUDFLARE_ENV が e2e のときだけ、~/lib/oji/variety をこのファイルに替える。staging・本番・手元のビルドには入らない。
// - 相談の始めに選ぶもの（planVariety）を、乱数を使わない決まった組にする（F10 の E2E が当てにしている1問目の試しの答えが、乱数で消えないように）
//   1問目は選択肢5個・おまかせ無し、2問目は3個・おまかせ有り、3問目は4個・おまかせ無し。題材・つまみ・お題は文書の決まった名前（先頭から）
// - 記録の読み（parseVariety）と型は本物をそのまま出す
// - 目印の値は gemini-client.e2e.server.ts と同じもの（scripts/check-build-artifacts.ts が、staging・本番のビルドに無いことを確かめる）。
//   実行時に使う（globalThis に置く。使わない値は、ビルドで縮めるときに消えうるため）
import { timeOfDayJst } from "./time-of-day";
import type { OjiVariety, PlanVarietyInput } from "./variety";

export { parseVariety } from "./variety";
export type { OjiVariety, PlanVarietyInput } from "./variety";

const OJI_GEMINI_E2E_STUB_MARKER = "__oji_gemini_e2e_stub__";

/** 相談の始めに選ぶもの（決まった組。乱数は使わない。前回の1問目の題材も見ない） */
export function planVariety(input: PlanVarietyInput): OjiVariety {
  (globalThis as { __ojiVarietyE2eStub?: string }).__ojiVarietyE2eStub = OJI_GEMINI_E2E_STUB_MARKER;
  const [a, b, c] = input.topics;
  if (a === undefined || b === undefined || c === undefined) throw new Error("題材は3つ以上いる");
  const greetingTopic = input.voice.greetingTopics[0];
  if (greetingTopic === undefined) throw new Error("近況のお題が無い");
  const knobs: Record<string, string> = {};
  for (const knob of input.voice.knobs) {
    const value = knob.values[0];
    if (value !== undefined) knobs[knob.name] = value;
  }
  return {
    topics: [a.name, b.name, c.name],
    choiceCounts: [5, 3, 4],
    omakase: [false, true, false],
    knobs,
    greetingTopic,
    time: timeOfDayJst(input.now),
  };
}
