// 時の情報（曜日・時間帯・季節）と日本の祝日（specs/011-oji-variety の research.md S-02・R-04、data-model.md の 4、FR-005）。
// プロンプトに入れるのは言葉だけ（「平日・朝・冬」）。日付と時刻は Gemini に渡さない。
// 祝日は依存を足さずに計算する（国民の祝日に関する法律。春分・秋分は天文の近似の式で、2099 年まで使える）。
// 時刻は経路の関数が取った `now` を受け取る（テストで固定できるように）。

/** 日本時間は UTC より 9 時間進んでいる（日本は夏時間が無い） */
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

export type OjiDayKind = "平日" | "土曜" | "日曜祝日";
export type OjiTimeBand = "朝" | "昼" | "夕方" | "夜" | "深夜";
export type OjiSeason = "春" | "夏" | "秋" | "冬";

/** 相談の時の情報（言葉だけ） */
export type OjiTimeOfDay = { day: OjiDayKind; band: OjiTimeBand; season: OjiSeason };

/** 年・月（1〜12）・日 */
export type YearMonthDay = { y: number; m: number; d: number };

/** その日の曜日（0 が日曜） */
function weekday({ y, m, d }: YearMonthDay): number {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** その月の n 番目の月曜の日 */
function nthMonday(y: number, m: number, n: number): number {
  const first = weekday({ y, m, d: 1 });
  const firstMonday = 1 + ((8 - first) % 7);
  return firstMonday + (n - 1) * 7;
}

/** 春分の日（1980〜2099 年の近似の式） */
function vernalEquinoxDay(y: number): number {
  return Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
}

/** 秋分の日（1980〜2099 年の近似の式） */
function autumnalEquinoxDay(y: number): number {
  return Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
}

/** 国民の祝日そのもの（振替休日・国民の休日を除く）。2020 年以降の決まり */
function isNationalHoliday({ y, m, d }: YearMonthDay): boolean {
  switch (m) {
    case 1:
      return d === 1 || d === nthMonday(y, 1, 2); // 元日・成人の日
    case 2:
      return d === 11 || d === 23; // 建国記念の日・天皇誕生日
    case 3:
      return d === vernalEquinoxDay(y); // 春分の日
    case 4:
      return d === 29; // 昭和の日
    case 5:
      return d === 3 || d === 4 || d === 5; // 憲法記念日・みどりの日・こどもの日
    case 7:
      return d === nthMonday(y, 7, 3); // 海の日
    case 8:
      return d === 11; // 山の日
    case 9:
      return d === nthMonday(y, 9, 3) || d === autumnalEquinoxDay(y); // 敬老の日・秋分の日
    case 10:
      return d === nthMonday(y, 10, 2); // スポーツの日
    case 11:
      return d === 3 || d === 23; // 文化の日・勤労感謝の日
    default:
      return false;
  }
}

/** 日をずらす（月・年をまたいでもよい） */
function addDays({ y, m, d }: YearMonthDay, days: number): YearMonthDay {
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
}

/** 日本の祝日か（国民の祝日・振替休日・国民の休日） */
export function isJapaneseHoliday(date: YearMonthDay): boolean {
  if (isNationalHoliday(date)) return true;
  // 振替休日: 祝日が日曜なら、その後の最初の祝日でない日（さかのぼって、日曜の祝日から祝日が続いていれば休み）
  if (weekday(date) !== 0) {
    for (let back = 1; back <= 7; back += 1) {
      const before = addDays(date, -back);
      if (!isNationalHoliday(before)) break;
      if (weekday(before) === 0) return true;
    }
  }
  // 国民の休日: 前の日と次の日が祝日で、その日が日曜でない
  if (weekday(date) !== 0 && isNationalHoliday(addDays(date, -1)) && isNationalHoliday(addDays(date, 1))) return true;
  return false;
}

/** 時（0〜23）から時間帯 */
function bandOf(hour: number): OjiTimeBand {
  if (hour >= 5 && hour <= 10) return "朝";
  if (hour >= 11 && hour <= 15) return "昼";
  if (hour >= 16 && hour <= 17) return "夕方";
  if (hour >= 18 && hour <= 22) return "夜";
  return "深夜";
}

/** 月（1〜12）から季節 */
function seasonOf(m: number): OjiSeason {
  if (m >= 3 && m <= 5) return "春";
  if (m >= 6 && m <= 8) return "夏";
  if (m >= 9 && m <= 11) return "秋";
  return "冬";
}

/** 日本時間の曜日・時間帯・季節。言葉だけを返す */
export function timeOfDayJst(now: Date): OjiTimeOfDay {
  const shifted = new Date(now.getTime() + JST_OFFSET_MS);
  const date: YearMonthDay = { y: shifted.getUTCFullYear(), m: shifted.getUTCMonth() + 1, d: shifted.getUTCDate() };
  const dow = shifted.getUTCDay();
  const day: OjiDayKind = dow === 0 || isJapaneseHoliday(date) ? "日曜祝日" : dow === 6 ? "土曜" : "平日";
  return { day, band: bandOf(shifted.getUTCHours()), season: seasonOf(date.m) };
}
