// 日本時間の日付と、次に使える時刻（specs/010-oji-consult の data-model.md の 4、research.md S-03）。
// 相談の回数の「1日」は日本時間の日付（day_jst）で数える。日本時間の 0 時は UTC の前日 15 時（日本は夏時間が無い）。
// 時計は経路の関数が `new Date()` を1回だけ取り、ここに渡す（テストで時刻を固定できるように）。

/** 日本時間は UTC より 9 時間進んでいる */
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 日本時間の日付 YYYY-MM-DD */
export function dayJst(now: Date): string {
  return new Date(now.getTime() + JST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 次の日本時間 0 時（UTC の前日 15 時）。上限の知らせの「いつからまた使えるか」に使う */
export function nextDayStartJst(now: Date): Date {
  const shifted = now.getTime() + JST_OFFSET_MS;
  const startOfJstDay = shifted - (((shifted % DAY_MS) + DAY_MS) % DAY_MS);
  return new Date(startOfJstDay + DAY_MS - JST_OFFSET_MS);
}
