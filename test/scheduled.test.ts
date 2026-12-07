// 定期の処理の呼び方のテスト（workers/scheduled.ts の runScheduledJobs。specs/003-auth-mypage の contracts/logs-and-jobs.md の「定期の処理」、
// research.md R-20、tasks.md T050）。座標の更新（F2）と期限切れのセッションの削除を順に呼び、片方が例外を投げても、もう片方を動かす。
import { afterEach, describe, expect, it, vi } from "vitest";

import { runScheduledJobs } from "../workers/scheduled";

afterEach(() => {
  vi.restoreAllMocks();
});

function spyError() {
  const lines: string[] = [];
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(" "));
  });
  return lines;
}

describe("runScheduledJobs", () => {
  it("渡した順に呼ぶ", async () => {
    const order: string[] = [];
    await runScheduledJobs([
      { job: "location-refresh", run: async () => void order.push("location-refresh") },
      { job: "session-cleanup", run: async () => void order.push("session-cleanup") },
    ]);
    expect(order).toEqual(["location-refresh", "session-cleanup"]);
  });

  it("座標の更新が例外を投げても、削除は動く。失敗の行は1行だけで、エラーの文は出ない", async () => {
    const lines = spyError();
    const order: string[] = [];
    await runScheduledJobs([
      {
        job: "location-refresh",
        run: async () => {
          order.push("location-refresh");
          throw new Error("SECRET_REFRESH_MESSAGE synthetic-place-0001");
        },
      },
      { job: "session-cleanup", run: async () => void order.push("session-cleanup") },
    ]);
    expect(order).toEqual(["location-refresh", "session-cleanup"]);
    expect(lines).toEqual(['{"type":"scheduled","job":"location-refresh","ok":false}']);
  });

  it("削除が例外を投げても、座標の更新は動く（順を替えても同じ）", async () => {
    const lines = spyError();
    const order: string[] = [];
    await runScheduledJobs([
      { job: "session-cleanup", run: async () => {
        order.push("session-cleanup");
        throw new Error("SECRET_CLEANUP_MESSAGE");
      } },
      { job: "location-refresh", run: async () => void order.push("location-refresh") },
    ]);
    expect(order).toEqual(["session-cleanup", "location-refresh"]);
    expect(lines).toEqual(['{"type":"scheduled","job":"session-cleanup","ok":false}']);
  });

  it("同期で投げる仕事でも、捕まえて次へ進む。両方が失敗したら、失敗の行が2行", async () => {
    const lines = spyError();
    await runScheduledJobs([
      { job: "location-refresh", run: () => {
        throw new Error("SECRET_A");
      } },
      { job: "session-cleanup", run: () => Promise.reject(new Error("SECRET_B")) },
    ]);
    expect(lines).toEqual([
      '{"type":"scheduled","job":"location-refresh","ok":false}',
      '{"type":"scheduled","job":"session-cleanup","ok":false}',
    ]);
    expect(lines.join("\n")).not.toContain("SECRET");
  });

  it("両方が成功なら、console.error に何も出さない", async () => {
    const lines = spyError();
    await runScheduledJobs([
      { job: "location-refresh", run: async () => undefined },
      { job: "session-cleanup", run: async () => undefined },
    ]);
    expect(lines).toEqual([]);
  });
});
