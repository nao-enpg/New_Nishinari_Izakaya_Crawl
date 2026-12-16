// 相談の口のログの1行（specs/010-oji-consult の research.md R-10、FR-022、憲法 III）。
// 要求ごとの1行（type: "request"。F1）のほかに、相談の口ごとに1行 type: "oji" を出す（console.log の JSON の1行。今のログの出し方と同じ）。
// 出すのは決まった項目だけ（step・result・geminiStatus・ms・inputTokens・outputTokens）。ユーザーの番号・相談の番号・本文・質問・選択肢・理由・
// Gemini の応答の中身は、引数に余計な項目があっても出さない（項目を1つずつ写す。app/lib/auth/auth-log.server.ts と同じやり方）。

/** result の一覧（R-10） */
export const OJI_LOG_RESULTS = [
  "ok",
  "limited",
  "invalid",
  "rejected",
  "conflict",
  "not_found",
  "resting",
  "no_izakayas",
  "timeout",
  "failed",
  "server",
] as const;

export type OjiLogResult = (typeof OJI_LOG_RESULTS)[number];

export type OjiLogInput = {
  /** start: 相談を始める口、answer: 答える口 */
  step: "start" | "answer";
  result: OjiLogResult;
  /** Gemini の応答の状態の番号。呼ばなかった・応答が無かったときは無し */
  geminiStatus?: number;
  /** 壁時計のミリ秒（Gemini を待つ時間を含む） */
  ms: number;
  inputTokens: number;
  outputTokens: number;
};

export type OjiLog = {
  type: "oji";
  step: "start" | "answer";
  result: OjiLogResult;
  geminiStatus?: number;
  ms: number;
  inputTokens: number;
  outputTokens: number;
};

const RESULTS: ReadonlySet<string> = new Set(OJI_LOG_RESULTS);

/** 数でない・有限でない値は 0 にし、整数に丸める */
function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 0;
}

/** 行の文字列（JSON の1行）を作る。決まった項目だけを、決まった順で写す */
export function ojiLogLine(input: OjiLogInput): string {
  const log: OjiLog = {
    type: "oji",
    step: input.step === "answer" ? "answer" : "start",
    // 型の外から一覧に無い値が来ても、その文は出さない
    result: RESULTS.has(input.result) ? input.result : "server",
    ms: count(input.ms),
    inputTokens: count(input.inputTokens),
    outputTokens: count(input.outputTokens),
  };
  if (typeof input.geminiStatus === "number" && Number.isInteger(input.geminiStatus)) {
    // 項目の順を決まった順にする（geminiStatus は result の後）
    return JSON.stringify({
      type: log.type,
      step: log.step,
      result: log.result,
      geminiStatus: input.geminiStatus,
      ms: log.ms,
      inputTokens: log.inputTokens,
      outputTokens: log.outputTokens,
    } satisfies OjiLog);
  }
  return JSON.stringify(log);
}
