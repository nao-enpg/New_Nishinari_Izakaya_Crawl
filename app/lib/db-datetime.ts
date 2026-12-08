// D1 に書く日時の形（specs/002-data-migration の research.md R-01、data-model.md の「共通の決まり」）。
// Prisma の D1 アダプターが書く形と同じ「+00:00 付きの ISO 8601、ミリ秒まで」（例 2025-06-07T12:34:56.789+00:00）。
// 同じ形なら、文字列の大小が時刻の前後と一致するので、SQL の比べる条件に使える。
// 取り込み・合成データ・定期の処理が SQL で日時を書くときに使う。外の部品を読み込まない（Worker と Node の両方で使う）。

/** 日時を、D1 に書く形の文字列にする */
export function toDbDateTime(date: Date): string {
  return date.toISOString().replace(/Z$/, "+00:00");
}

const LEGACY_TIMESTAMP = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3})\d{3}Z$/;

/**
 * 旧 DB の書き出しの日時（マイクロ秒まで、Z 付き。scripts/migrate/lib/legacy-export.ts）を、D1 に書く形にする。
 * マイクロ秒はミリ秒に切り捨てる（JavaScript の日時がミリ秒までのため。何度取り込んでも同じ値になる）。
 * 形が違えば、値を出さずに失敗する（ログに行の値を出さない）。
 */
export function fromLegacyTimestamp(value: string): string {
  const m = LEGACY_TIMESTAMP.exec(value);
  if (!m) throw new Error("日時の形式が違う");
  return `${m[1]}+00:00`;
}
