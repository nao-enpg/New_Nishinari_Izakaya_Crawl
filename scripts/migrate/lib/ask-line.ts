// 端末から1行を読む（取り込みの道具の確かめの問い。秘密の値には使わない。秘密は scripts/legacy-db/lib/secret-prompt.ts）。
//
// node:readline/promises の question() は、答えの前に入力が閉じると（パイプの終わり、Ctrl+D など）待ったままになり、
// Node が「unsettled top-level await」で終了コード 13 で落ちる。ここでは、閉じたら空の答え（Enter だけと同じ）を返す。
// 空の答えは、対象の名前の確かめでは「一致しない」で止まり、消すかの問いでは既定（消す）になる。

import { createInterface } from "node:readline";

export type AskLineStreams = { input: NodeJS.ReadableStream; output: NodeJS.WritableStream };

export function askLine(question: string, streams: AskLineStreams = { input: process.stdin, output: process.stdout }): Promise<string> {
  return new Promise<string>((resolve) => {
    const rl = createInterface({ input: streams.input, output: streams.output, terminal: false });
    let done = false;
    const finish = (answer: string): void => {
      if (done) return;
      done = true;
      rl.close();
      resolve(answer);
    };
    streams.output.write(question);
    rl.once("line", (line) => finish(line));
    rl.once("close", () => finish(""));
  });
}
