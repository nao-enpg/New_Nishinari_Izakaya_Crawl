// 旅程表の要求の本文の読み方（specs/005-plans の research.md R-05・R-08、contracts/http.md の「作成」「店の追加」「並べ替え」）。
// app/routes/plans.tsx・plan.tsx（作成・更新）、izakaya-plans.tsx（店の追加）、izakaya-plan-reorder.tsx（並べ替え）が使う。
// - フォームは決めた項目だけを読む（ほかの値〈plan[user_id] など〉は読まない）。本文は上限のバイト数まで読み（app/lib/read-limited-body.ts）、
//   超える・フォームでない・読めない本文は、値が無いのと同じ扱い（投げない。検証・追加の失敗として扱われる）
// - 申告された長さ（Content-Length）が上限を超える・数でないときは、読まずに値が無いのと同じ扱い。長さが無い要求は、読みながら上限で止める
import { readLimitedBody } from "./read-limited-body";

/** 作成・更新のフォームの本文の上限（バイト）。旅程タイトルと説明の上限（UTF-16 で 1,000 と 10,000）に入る値がどれも入る大きさ（R-08） */
export const PLAN_FORM_MAX_BYTES = 131_072;
/** 店の追加のフォームの本文の上限（バイト） */
export const ADD_ITEM_FORM_MAX_BYTES = 1_024;
/** お気に入りから追加のフォームの本文の上限（バイト）。9 桁の番号を上限の 100 件（MAX_ADD_FAVORITES）送っても入る大きさ */
export const ADD_FAVORITES_FORM_MAX_BYTES = 4_096;
/** 並べ替えの JSON の本文の上限（バイト）。番号が 9 桁でも 6,000 件を超える並びが入る大きさ（R-05） */
export const REORDER_BODY_MAX_BYTES = 65_536;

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

/** 作成・更新のフォームの値。無い・大きすぎるときは、名前と説明が ""、公開が null */
export type PlanFormBody = { name: string; isPublic: string | null; description: string };

/** plan[name]・plan[public]（最後の値）・plan[description] だけを読む（131,072 バイトまで） */
export async function readPlanForm(request: Request): Promise<PlanFormBody> {
  const form = await readForm(request, PLAN_FORM_MAX_BYTES);
  // チェックボックスの値（最後の値が勝つ。現行の Rails のフォームは隠し欄 0 の後にチェックボックスの 1 を送る）
  const publics = form?.getAll("plan[public]").filter((value): value is string => typeof value === "string") ?? [];
  return {
    name: text(form, "plan[name]") ?? "",
    isPublic: publics.at(-1) ?? null,
    description: text(form, "plan[description]") ?? "",
  };
}

/** 店の追加のフォームの値。無い・大きすぎるときは null */
export type AddItemBody = { planId: string | null; izakayaId: string | null };

/** izakaya_plan[plan_id]・izakaya_plan[izakaya_id] だけを読む（1,024 バイトまで） */
export async function readAddItemForm(request: Request): Promise<AddItemBody> {
  const form = await readForm(request, ADD_ITEM_FORM_MAX_BYTES);
  return { planId: text(form, "izakaya_plan[plan_id]"), izakayaId: text(form, "izakaya_plan[izakaya_id]") };
}

/**
 * 店の追加の本文を1回で読む（F14。specs/014-in-page-actions の research.md R-02）。2つの欄（readAddItemForm と同じ）と、
 * 画面を移らない送信の印 inline（`inline=1` のときだけ真。お気に入りの readInline と同じ決まり）。ほかの欄は読まない。
 * 本文は1回しか読めないので、経路はこれだけを呼ぶ
 */
export async function readAddItemRequest(request: Request): Promise<{ body: AddItemBody; inline: boolean }> {
  const form = await readForm(request, ADD_ITEM_FORM_MAX_BYTES);
  return {
    body: { planId: text(form, "izakaya_plan[plan_id]"), izakayaId: text(form, "izakaya_plan[izakaya_id]") },
    inline: text(form, "inline") === "1",
  };
}

/**
 * お気に入りから追加の本文を1回で読む（改善点の洗い出しの 10）。izakaya_ids のすべての値（送った順）と、画面を移らない送信の印 inline（`inline=1` のときだけ真）。
 * ほかの欄は読まない。上限を超える・フォームでない本文は、店が1つも無いのと同じ扱い
 */
export async function readAddFavoritesRequest(request: Request): Promise<{ izakayaIds: string[]; inline: boolean }> {
  const form = await readForm(request, ADD_FAVORITES_FORM_MAX_BYTES);
  return {
    izakayaIds: form?.getAll("izakaya_ids").filter((value): value is string => typeof value === "string") ?? [],
    inline: text(form, "inline") === "1",
  };
}

/** Content-Type の種類（; 以降の付け足しを除き、小文字にしたもの）が application/json か */
function isJsonContentType(contentType: string | null): boolean {
  if (contentType === null) return false;
  return contentType.split(";")[0]!.trim().toLowerCase() === "application/json";
}

/**
 * 並べ替えの本文を JSON として読む（65,536 バイトまで）。Content-Type の種類が application/json でない・
 * 上限を超える・JSON として読めないときは null。値の形の確かめは parseReorderBody
 */
export async function readReorderJson(request: Request): Promise<unknown> {
  if (!isJsonContentType(request.headers.get("Content-Type"))) return null;
  if (!isDeclaredSizeAcceptable(request, REORDER_BODY_MAX_BYTES)) return null;
  try {
    const bytes = await readLimitedBody(request, REORDER_BODY_MAX_BYTES);
    if (bytes === null) return null;
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}
