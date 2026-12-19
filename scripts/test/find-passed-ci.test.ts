// 同じ中身で CI が通ったかを探す手順のテスト（scripts/find-passed-ci.ts の findPassedCiRun）。
// 「Deploy staging」は、デプロイするコミットとファイルの木（tree）が同じコミットで「CI」が成功していれば、CI を飛ばす（2026-12-19 Nao の選択「自動で飛ばす」）。
// GitHub の API は差し替える（偽の値だけ。ネットには出ない）。探せないとき・失敗したときは「見つからない」にして、CI を流す側に倒す。
import { describe, expect, it } from "vitest";

import { findPassedCiRun, type CiApi, type CiRun } from "../find-passed-ci.ts";

const TARGET = "a".repeat(40);

/** コミットごとの木（偽の値）と、成功した CI の実行の一覧から、差し替えの API を作る。木を聞いたコミットを記録する */
function fakeApi(trees: Record<string, string>, runs: CiRun[]): CiApi & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    async successfulCiRuns() {
      return runs;
    },
    async commitTree(sha) {
      asked.push(sha);
      const tree = trees[sha];
      if (tree === undefined) throw new Error(`no commit ${sha}`);
      return tree;
    },
  };
}

const run = (id: number, headSha: string): CiRun => ({ id, headSha });

describe("findPassedCiRun", () => {
  it("同じコミットで CI が成功していれば、その実行を返す", async () => {
    const api = fakeApi({ [TARGET]: "t1" }, [run(11, TARGET)]);
    expect(await findPassedCiRun(TARGET, api)).toEqual({ found: true, runId: 11, headSha: TARGET });
  });

  it("違うコミットでも、木が同じなら返す（PR の最後のコミットと、マージのコミット）", async () => {
    const head = "b".repeat(40);
    const api = fakeApi({ [TARGET]: "t1", [head]: "t1" }, [run(12, head)]);
    expect(await findPassedCiRun(TARGET, api)).toEqual({ found: true, runId: 12, headSha: head });
  });

  it("木が違えば返さない（CI の後に、記録だけでもコミットが足された）", async () => {
    const head = "c".repeat(40);
    const api = fakeApi({ [TARGET]: "t1", [head]: "t2" }, [run(13, head)]);
    expect(await findPassedCiRun(TARGET, api)).toEqual({ found: false, reason: "no_match" });
  });

  it("成功した実行が無ければ返さない", async () => {
    expect(await findPassedCiRun(TARGET, fakeApi({ [TARGET]: "t1" }, []))).toEqual({ found: false, reason: "no_match" });
  });

  it("新しい順に見て、最初に合った実行を返し、その先の木は聞かない", async () => {
    const [x, y, z] = ["d", "e", "f"].map((c) => c.repeat(40)) as [string, string, string];
    const api = fakeApi({ [TARGET]: "t1", [x]: "t9", [y]: "t1", [z]: "t1" }, [run(3, x), run(2, y), run(1, z)]);
    expect(await findPassedCiRun(TARGET, api)).toEqual({ found: true, runId: 2, headSha: y });
    expect(api.asked).toEqual([TARGET, x, y]);
  });

  it("同じコミットの実行が続いても、木は1回だけ聞く", async () => {
    const x = "d".repeat(40);
    const api = fakeApi({ [TARGET]: "t1", [x]: "t9" }, [run(3, x), run(2, x), run(1, x)]);
    expect(await findPassedCiRun(TARGET, api)).toEqual({ found: false, reason: "no_match" });
    expect(api.asked).toEqual([TARGET, x]);
  });

  it("API が失敗したら、見つからないことにする（CI を流す側に倒す）", async () => {
    const failing: CiApi = {
      async successfulCiRuns() {
        throw new Error("HTTP 500");
      },
      async commitTree() {
        return "t1";
      },
    };
    expect(await findPassedCiRun(TARGET, failing)).toEqual({ found: false, reason: "api_error" });
  });

  it("候補のコミットの木が読めなくても、見つからないことにする", async () => {
    const api = fakeApi({ [TARGET]: "t1" }, [run(14, "9".repeat(40))]);
    expect(await findPassedCiRun(TARGET, api)).toEqual({ found: false, reason: "api_error" });
  });
});
