// お気に入りの要求の本文の読み方（specs/004-izakaya の contracts/http.md の「解除」、research.md R-09、tasks.md T043）。
// app/routes/favorites.tsx（登録）と app/routes/favorite.tsx（解除）が使う。
// - 読むのは `inline` だけ（`inline=1` のとき JavaScript があるときの応答を返す）。ほかの値（`_method`・`user_id` など）は読まない
// - 本文は 1,024 バイトまで読む。申告された長さ（Content-Length）が上限を超える・数でないときは、読まずに `inline` なしとして扱う。
//   長さが無い要求は、読みながら上限で止める（app/lib/read-limited-body.ts）。フォームでない本文も `inline` なしとして扱う（エラーにしない）
import { readLimitedBody } from "./read-limited-body";

export const FAVORITE_FORM_MAX_BYTES = 1024;

/** 本文に `inline=1` があれば真。無い・読めない・上限を超える本文は偽 */
export async function readInline(request: Request): Promise<boolean> {
  const contentLength = request.headers.get("Content-Length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > FAVORITE_FORM_MAX_BYTES)) return false;
  try {
    const bytes = await readLimitedBody(request, FAVORITE_FORM_MAX_BYTES);
    if (bytes === null) return false;
    const contentType = request.headers.get("Content-Type");
    const form = await new Request(request.url, {
      method: "POST",
      headers: contentType === null ? {} : { "Content-Type": contentType },
      body: bytes,
    }).formData();
    return form.get("inline") === "1";
  } catch {
    return false;
  }
}
