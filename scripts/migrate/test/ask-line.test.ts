// 端末から1行を読む部品（scripts/migrate/lib/ask-line.ts）のテスト。
// 入力が閉じたとき（パイプの終わり、Ctrl+D など）に、待ったまま終わらずに空の答えを返すことを確かめる
// （quickstart.md の 3 を流したとき、消すかの問いで道具が終了コード 13 で落ちた）。

import { PassThrough, Readable } from "node:stream";
import { describe, expect, it } from "vitest";

import { askLine } from "../lib/ask-line.ts";

function sink(): { stream: PassThrough; text: () => string } {
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  stream.on("data", (c: Buffer) => chunks.push(c));
  return { stream, text: () => Buffer.concat(chunks).toString("utf8") };
}

describe("askLine", () => {
  it("1行を読んで返す（問いは出力に出す）", async () => {
    const out = sink();
    const answer = await askLine("対象の名前: ", { input: Readable.from(["staging\n"]), output: out.stream });
    expect(answer).toBe("staging");
    expect(out.text()).toContain("対象の名前: ");
  });

  it("何も入らないまま入力が閉じたら、空の答えを返す（待ったまま終わらない）", async () => {
    const out = sink();
    const answer = await askLine("消しますか？ [Y/n] ", { input: Readable.from([]), output: out.stream });
    expect(answer).toBe("");
  });

  it("改行の無い最後の行も読む", async () => {
    const out = sink();
    const answer = await askLine("消しますか？ [Y/n] ", { input: Readable.from(["n"]), output: out.stream });
    expect(answer).toBe("n");
  });
});
