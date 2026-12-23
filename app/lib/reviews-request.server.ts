// クチコミの書く・消すの要求の本文の読み方（specs/023-izakaya-reviews の contracts/http.md の 0・1・2、data-model.md の 6、tasks.md T034）。
// app/routes/izakaya-reviews.tsx（書く）と、US5 の app/routes/izakaya-review.tsx（消す）が使う。
// - 決めた名前だけを読む（書く: izakaya_review[izakaya_id]・[body]・[display]・[request_id] と inline。消す: inline だけ）。
//   ほかの名前（izakaya_review[user_id]・user_id・izakaya_review[display_name] など）とクエリは読まない（憲法 III。D-024 の考え）
// - 本文は上限のバイト数まで読む（app/lib/read-limited-body.ts。書くは REVIEW_FORM_MAX_BYTES、消すは REVIEW_DESTROY_MAX_BYTES）。
//   申告された長さ（Content-Length）が上限を超える・数でないときは読まない。超える・フォームでない・読めない本文は、どの値も無いのと同じ扱い（投げない）。
//   値が無ければ inline も偽なので、経路は 400 を投げる（contracts/http.md の 0）
// - 本文の中身（クチコミの文・request_id）はログに出さない（この関数は何も記録しない）
// - フォームの読み方は app/lib/plans-request.server.ts・favorites-request.server.ts と同じ形（それぞれのモジュールが自分の上限で持つ）
import { readLimitedBody } from "./read-limited-body";
import { REVIEW_DESTROY_MAX_BYTES, REVIEW_FORM_MAX_BYTES } from "./reviews/rules";

/** 申告された長さが、上限を超える・数でないなら偽（読まずに断る）。無いときは真（読みながら上限で止める） */
function isDeclaredSizeAcceptable(request: Request, limit: number): boolean {
  const contentLength = request.headers.get("Content-Length");
  if (contentLength === null) return true;
  return /^\d+$/.test(contentLength) && Number(contentLength) <= limit;
}

/** 本文をフォームとして読む。上限を超える・フォームでない・読めないときは null */
async function readForm(request: Request, limit: number): Promise<FormData | null> {
  if (!isDeclaredSizeAcceptable(request, limit)) return null;
  try {
    const bytes = await readLimitedBody(request, limit);
    if (bytes === null) return null;
    const contentType = request.headers.get("Content-Type");
    return await new Request(request.url, {
      method: "POST",
      headers: contentType === null ? {} : { "Content-Type": contentType },
      body: bytes,
    }).formData();
  } catch {
    return null;
  }
}

function text(form: FormData | null, key: string): string | null {
  const value = form?.get(key);
  return typeof value === "string" ? value : null;
}

/** 書くフォームの値（無い欄は null）。inline は `inline=1` のときだけ真 */
export type ReviewCreateBody = {
  izakayaId: string | null;
  body: string | null;
  display: string | null;
  requestId: string | null;
  inline: boolean;
};

/** 書く本文を1回で読む（本文は1回しか読めないので、経路はこれだけを呼ぶ） */
export async function readReviewCreateRequest(request: Request): Promise<ReviewCreateBody> {
  const form = await readForm(request, REVIEW_FORM_MAX_BYTES);
  return {
    izakayaId: text(form, "izakaya_review[izakaya_id]"),
    body: text(form, "izakaya_review[body]"),
    display: text(form, "izakaya_review[display]"),
    requestId: text(form, "izakaya_review[request_id]"),
    inline: text(form, "inline") === "1",
  };
}

/** 消す本文の inline（`inline=1` のときだけ真。お気に入りの readInline と同じ決まり。US5 の消す口が使う） */
export async function readReviewDestroyInline(request: Request): Promise<boolean> {
  const form = await readForm(request, REVIEW_DESTROY_MAX_BYTES);
  return text(form, "inline") === "1";
}
