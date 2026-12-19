// E2E のビルドだけの決まった種（app/lib/list-seed.server.ts。specs/013-izakaya-list-random の research.md S-01、tasks.md T010・T013）。
// 判定の関数は APP_ENV と値を引数で受けるので、4つの環境の値を渡して確かめる（test/e2e-route-guard.test.ts と同じ形）。
import { describe, expect, it } from "vitest";

import { listSeedForTest } from "../app/lib/list-seed.server";

describe("listSeedForTest", () => {
  it("e2e で番号の形の値があれば、その数", () => {
    expect(listSeedForTest("e2e", "4242")).toBe(4242);
  });

  it("e2e でも、値が無い・形に合わなければ null", () => {
    expect(listSeedForTest("e2e", undefined)).toBeNull();
    expect(listSeedForTest("e2e", "")).toBeNull();
    expect(listSeedForTest("e2e", "abc")).toBeNull();
    expect(listSeedForTest("e2e", "012")).toBeNull();
  });

  it.each(["local", "staging", "production"] as const)("%s では、値があっても使わない（null）", (appEnv) => {
    expect(listSeedForTest(appEnv, "4242")).toBeNull();
  });
});
