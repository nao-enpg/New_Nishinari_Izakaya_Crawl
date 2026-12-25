// チェックインの要求の本文の読み方（specs/024-izakaya-checkins の contracts/http.md の 1、research.md R-03、tasks.md T015）。
// app/routes/izakaya-checkins.tsx が使う。app/lib/favorites-request.server.ts に倣う。
// - 読むのは `izakaya_id` と `inline` だけ。ほかの値（`user_id`・`lat`・`lng`・`visit_day` など）は読まない（憲法 III）
// - 店の番号を本文で受けるのは、要求の URL を記録する Workers Logs に、どの店にいたかを残さないため（FR-004）
// - 本文は 1,024 バイトまで読む。申告された長さ（Content-Length）が上限を超える・数でないときは、読まずに「値が無い」として扱う。
//   長さが無い要求は、読みながら上限で止める（app/lib/read-limited-body.ts）。フォームでない本文も「値が無い」として扱う（エラーにしない）
import { readLimitedBody } from "./read-limited-body";

export const CHECKIN_FORM_MAX_BYTES = 1024;

export type CheckinRequest = { izakayaId: string | null; inline: boolean };

const EMPTY: CheckinRequest = { izakayaId: null, inline: false };

/** 本文を1回だけ読み、決めた2つの値を返す。無い・読めない・上限を超える本文は、どちらも無いものとする */
export async function readCheckinRequest(request: Request): Promise<CheckinRequest> {
  const contentLength = request.headers.get("Content-Length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > CHECKIN_FORM_MAX_BYTES)) return EMPTY;
  try {
    const bytes = await readLimitedBody(request, CHECKIN_FORM_MAX_BYTES);
    if (bytes === null) return EMPTY;
    const contentType = request.headers.get("Content-Type");
    const form = await new Request(request.url, {
      method: "POST",
      headers: contentType === null ? {} : { "Content-Type": contentType },
      body: bytes,
    }).formData();
    const izakayaId = form.get("izakaya_id");
    return { izakayaId: typeof izakayaId === "string" ? izakayaId : null, inline: form.get("inline") === "1" };
  } catch {
    return EMPTY;
  }
}
