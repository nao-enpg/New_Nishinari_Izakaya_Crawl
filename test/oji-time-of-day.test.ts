// 時の情報と祝日の単体テスト（app/lib/oji/time-of-day.ts。specs/011-oji-variety の research.md S-02・R-04、data-model.md の 4、FR-005、tasks.md T003）。
// 時刻は固定の Date（UTC で書き、日本時間は 9 時間足したもの）。祝日の一覧は内閣府の公表の値（2026〜2028 年）。
import { describe, expect, it } from "vitest";

import { isJapaneseHoliday, timeOfDayJst } from "../app/lib/oji/time-of-day";

/** 日本時間の日時から Date を作る（日本は夏時間が無い） */
function jst(y: number, m: number, d: number, hour = 12, minute = 0): Date {
  return new Date(Date.UTC(y, m - 1, d, hour - 9, minute));
}

/** 内閣府の「国民の祝日について」の 2026〜2028 年の祝日と休日（振替休日・国民の休日を含む） */
const HOLIDAYS: Record<number, string[]> = {
  2026: [
    "01-01", // 元日
    "01-12", // 成人の日
    "02-11", // 建国記念の日
    "02-23", // 天皇誕生日
    "03-20", // 春分の日
    "04-29", // 昭和の日
    "05-03", // 憲法記念日（日曜）
    "05-04", // みどりの日
    "05-05", // こどもの日
    "05-06", // 休日（振替休日）
    "07-20", // 海の日
    "08-11", // 山の日
    "09-21", // 敬老の日
    "09-22", // 休日（国民の休日）
    "09-23", // 秋分の日
    "10-12", // スポーツの日
    "11-03", // 文化の日
    "11-23", // 勤労感謝の日
  ],
  2027: [
    "01-01",
    "01-11",
    "02-11",
    "02-23",
    "03-21", // 春分の日（日曜）
    "03-22", // 休日（振替休日）
    "04-29",
    "05-03",
    "05-04",
    "05-05",
    "07-19",
    "08-11",
    "09-20",
    "09-23",
    "10-11",
    "11-03",
    "11-23",
  ],
  2028: [
    "01-01",
    "01-10",
    "02-11",
    "02-23",
    "03-20",
    "04-29",
    "05-03",
    "05-04",
    "05-05",
    "07-17",
    "08-11",
    "09-18",
    "09-22",
    "10-09",
    "11-03",
    "11-23",
  ],
};

describe("isJapaneseHoliday（国民の祝日・振替休日・国民の休日）", () => {
  it.each(Object.keys(HOLIDAYS).map(Number))("%i 年の祝日と休日が、内閣府の一覧と一致する（1年のすべての日で比べる）", (year) => {
    const expected = new Set(HOLIDAYS[year]);
    const found: string[] = [];
    for (let day = new Date(Date.UTC(year, 0, 1)); day.getUTCFullYear() === year; day = new Date(day.getTime() + 86_400_000)) {
      const m = day.getUTCMonth() + 1;
      const d = day.getUTCDate();
      if (isJapaneseHoliday({ y: year, m, d })) found.push(`${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    }
    expect(found).toEqual([...expected]);
  });

  it("ふつうの平日と土日は祝日でない", () => {
    expect(isJapaneseHoliday({ y: 2026, m: 12, d: 17 })).toBe(false);
    expect(isJapaneseHoliday({ y: 2026, m: 12, d: 19 })).toBe(false); // 土曜
    expect(isJapaneseHoliday({ y: 2026, m: 12, d: 20 })).toBe(false); // 日曜
  });
});

describe("timeOfDayJst（曜日）", () => {
  it("平日・土曜・日曜祝日", () => {
    expect(timeOfDayJst(jst(2026, 12, 17)).day).toBe("平日"); // 木曜
    expect(timeOfDayJst(jst(2026, 12, 19)).day).toBe("土曜");
    expect(timeOfDayJst(jst(2026, 12, 20)).day).toBe("日曜祝日");
    expect(timeOfDayJst(jst(2026, 11, 23)).day).toBe("日曜祝日"); // 勤労感謝の日（月曜）
    expect(timeOfDayJst(jst(2026, 5, 6)).day).toBe("日曜祝日"); // 振替休日（水曜）
    expect(timeOfDayJst(jst(2026, 9, 22)).day).toBe("日曜祝日"); // 国民の休日（火曜）
    expect(timeOfDayJst(jst(2028, 4, 29)).day).toBe("日曜祝日"); // 土曜の祝日は祝日として扱う
  });

  it("日付は日本時間で決まる（UTC では前の日でも、日本時間の日付で見る）", () => {
    // 日本時間 2026-11-23（祝日）0:30 = UTC 2026-11-22 15:30
    expect(timeOfDayJst(new Date("2026-11-22T15:30:00.000Z")).day).toBe("日曜祝日");
    // 日本時間 2026-11-24（平日）0:30 = UTC 2026-11-23 15:30（UTC では祝日の日付）
    expect(timeOfDayJst(new Date("2026-11-23T15:30:00.000Z")).day).toBe("平日");
  });
});

describe("timeOfDayJst（時間帯の境目）", () => {
  it.each([
    [4, 59, "深夜"],
    [5, 0, "朝"],
    [10, 59, "朝"],
    [11, 0, "昼"],
    [15, 59, "昼"],
    [16, 0, "夕方"],
    [17, 59, "夕方"],
    [18, 0, "夜"],
    [22, 59, "夜"],
    [23, 0, "深夜"],
    [0, 0, "深夜"],
  ] as const)("日本時間 %i:%i は %s", (hour, minute, band) => {
    expect(timeOfDayJst(jst(2026, 12, 17, hour, minute)).band).toBe(band);
  });
});

describe("timeOfDayJst（季節の境目）", () => {
  it.each([
    [2, 28, "冬"],
    [3, 1, "春"],
    [5, 31, "春"],
    [6, 1, "夏"],
    [8, 31, "夏"],
    [9, 1, "秋"],
    [11, 30, "秋"],
    [12, 1, "冬"],
    [1, 1, "冬"],
  ] as const)("日本時間 %i 月 %i 日は %s", (m, d, season) => {
    expect(timeOfDayJst(jst(2027, m, d)).season).toBe(season);
  });

  it("季節も日本時間の日付で決まる（UTC 2027-02-28 15:00 は日本時間 3 月 1 日）", () => {
    expect(timeOfDayJst(new Date("2027-02-28T15:00:00.000Z")).season).toBe("春");
  });
});

describe("timeOfDayJst（返す形）", () => {
  it("言葉だけを返し、日付と時刻は返さない", () => {
    expect(timeOfDayJst(jst(2026, 12, 17, 7, 30))).toEqual({ day: "平日", band: "朝", season: "冬" });
  });
});
