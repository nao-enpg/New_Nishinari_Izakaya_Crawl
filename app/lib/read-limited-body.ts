// 要求の本文を、上限のバイト数まで読む（specs/003-auth-mypage の research.md R-08・R-15）。
// セッションを作る口（workers/session-routes.ts）と名前の更新（app/routes/profile.tsx）が使う。
// Content-Length が無い・偽りの要求でも、上限を超えたところで読むのを止める（ヘッダーだけに頼らない）。

/** 本文を最大 limit バイトまで読む。超えたら読むのを止めて null。本文が無ければ空 */
export async function readLimitedBody(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (request.body === null) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
