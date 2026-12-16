// 日本時間の日付の単体テスト（app/lib/oji/day-jst.ts。specs/010-oji-consult の data-model.md の 4、tasks.md T004）。
// 回数の「1日」は日本時間の日付で数える。日本時間の 0 時は UTC の前日 15 時。
import { describe, expect, it } from "vitest";

import { dayJst, nextDayStartJst } from "../app/lib/oji/day-jst";

describe("dayJst（日本時間の日付 YYYY-MM-DD）", () => {
  it("UTC 14:59 までは同じ日、UTC 15:00 から次の日", () => {
    expect(dayJst(new Date("2026-12-16T14:59:59.999Z"))).toBe("2026-12-16");
    expect(dayJst(new Date("2026-12-16T15:00:00.000Z"))).toBe("2026-12-17");
  });

  it("UTC の 0 時は、日本時間ではその日の 9 時（同じ日付）", () => {
    expect(dayJst(new Date("2026-12-16T00:00:00.000Z"))).toBe("2026-12-16");
  });

  it("月末の境（UTC 1/31 15:00 → 日本時間 2/1）", () => {
    expect(dayJst(new Date("2027-01-31T14:59:59.999Z"))).toBe("2027-01-31");
    expect(dayJst(new Date("2027-01-31T15:00:00.000Z"))).toBe("2027-02-01");
  });

  it("うるう年の 2 月末の境", () => {
    expect(dayJst(new Date("2028-02-28T15:00:00.000Z"))).toBe("2028-02-29");
    expect(dayJst(new Date("2028-02-29T15:00:00.000Z"))).toBe("2028-03-01");
  });

  it("年末の境（UTC 12/31 15:00 → 日本時間の 1/1）", () => {
    expect(dayJst(new Date("2026-12-31T14:59:59.999Z"))).toBe("2026-12-31");
    expect(dayJst(new Date("2026-12-31T15:00:00.000Z"))).toBe("2027-01-01");
  });
});

describe("nextDayStartJst（次の日本時間 0 時）", () => {
  it("日本時間の昼なら、その日の UTC 15 時（次の日本時間 0 時）", () => {
    expect(nextDayStartJst(new Date("2026-12-16T03:00:00.000Z")).toISOString()).toBe("2026-12-16T15:00:00.000Z");
  });

  it("UTC 14:59 なら、その日の UTC 15 時", () => {
    expect(nextDayStartJst(new Date("2026-12-16T14:59:59.999Z")).toISOString()).toBe("2026-12-16T15:00:00.000Z");
  });

  it("日本時間のちょうど 0 時（UTC 15:00）なら、次の日の UTC 15 時（今の日はもう始まっている）", () => {
    expect(nextDayStartJst(new Date("2026-12-16T15:00:00.000Z")).toISOString()).toBe("2026-12-17T15:00:00.000Z");
  });

  it("年末の境をまたぐ", () => {
    expect(nextDayStartJst(new Date("2026-12-31T16:00:00.000Z")).toISOString()).toBe("2027-01-01T15:00:00.000Z");
    expect(nextDayStartJst(new Date("2026-12-31T10:00:00.000Z")).toISOString()).toBe("2026-12-31T15:00:00.000Z");
  });

  it("返す時刻の日本時間の日付は、今の日本時間の日付の次の日", () => {
    for (const iso of ["2027-01-31T14:59:00.000Z", "2027-01-31T15:00:00.000Z", "2028-02-28T20:00:00.000Z"]) {
      const now = new Date(iso);
      const next = nextDayStartJst(now);
      const expected = new Date(`${dayJst(now)}T00:00:00.000Z`);
      expected.setUTCDate(expected.getUTCDate() + 1);
      expect(dayJst(next)).toBe(expected.toISOString().slice(0, 10));
      expect(next.getTime()).toBeGreaterThan(now.getTime());
    }
  });
});
