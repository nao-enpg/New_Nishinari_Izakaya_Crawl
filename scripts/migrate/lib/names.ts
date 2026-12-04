/**
 * 店名を突き合わせ用に正規化する。
 * - NFKC（全角英数を半角に、半角カナを全角に）
 * - 英字の大文字・小文字を区別しない
 * - 空白（全角の空白を含む）をすべて除く
 * 表示には使わない（表示する店名は Nao が確定したもの）。
 */
export function normalizeName(name: string): string {
  return name.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");
}
