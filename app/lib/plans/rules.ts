// 旅程表の決まり（specs/005-plans の data-model.md の 2、research.md R-05・R-08・R-09・R-10、D-032）。
// 純粋な関数だけ。サーバー（loader・action）とブラウザ（並べ替え・共有）の両方で使うので、外の部品は型以外を読み込まない。
// 画面の文言（「名前なし」など）は、呼ぶ側が訳語を渡す。

import type { Locale } from "~/i18n";
import type { ActionFailure } from "~/lib/action-failure";
import { countGraphemes } from "~/lib/auth/name-rules";
import { walkingDirectionsUrl } from "~/lib/izakaya-links";
import { parseId } from "~/lib/izakaya-search";

/** 旅程タイトルの上限（書記素の数）。F3 の名前と同じ数え方（C-020） */
export const PLAN_NAME_MAX_GRAPHEMES = 50;
/** 旅程タイトルの上限（UTF-16 の長さ）。結合文字を重ねた長い値を、書記素の数え上げの前に止める */
export const PLAN_NAME_MAX_CODE_UNITS = 1000;
/** 旅程の説明の上限（書記素の数） */
export const PLAN_DESCRIPTION_MAX_GRAPHEMES = 500;
/** 旅程の説明の上限（UTF-16 の長さ） */
export const PLAN_DESCRIPTION_MAX_CODE_UNITS = 10000;

/**
 * 失敗の種類（FR-031）。F7 で app/lib/action-failure.ts の ActionFailure に移し、ここはその別名にした
 * （specs/007-error-notices の data-model.md の 1。F5 の型を使っている所を壊さない）
 */
export type PlanFailure = ActionFailure;

// ---- 作成・更新のフォーム（R-08） ----

/** フォームの文字列。isPublic は plan[public] の最後の値（無ければ null） */
export type PlanFormInput = { name: string; isPublic: string | null; description: string };
/** 保存する値。name・description は入力どおり（前後の空白も残す）。description は前後の空白を除いて空なら null */
export type PlanFormValue = { name: string; isPublic: boolean; description: string | null };
/** 通らなかった理由。コードの中で持つだけで、画面には出さない（FR-031）。欄の aria-invalid に使う */
export type PlanFormReason = "blank" | "name_too_long" | "description_too_long";
export type PlanFormResult = { ok: true; value: PlanFormValue } | { ok: false; reasons: PlanFormReason[] };

/** 長さを先に見る（結合文字を重ねた長い値で、書記素の数え上げに時間を使わない） */
function exceeds(value: string, maxCodeUnits: number, maxGraphemes: number): boolean {
  return value.length > maxCodeUnits || countGraphemes(value) > maxGraphemes;
}

/**
 * 旅程表の作成・更新の検証（FR-005・FR-006、R-08）。
 * - 旅程タイトル: 前後の空白を除いた値が空なら blank、50 書記素（UTF-16 で 1,000）を超えたら name_too_long。保存は入力どおり
 * - 説明: 前後の空白を除いて空なら null。ほかは入力どおり（改行を残す）。500 書記素（UTF-16 で 10,000）を超えたら description_too_long
 * - 公開: "1" だけが公開
 * 理由は複数返せる（名前と説明の両方が通らないとき）
 */
export function validatePlanForm(input: PlanFormInput): PlanFormResult {
  const reasons: PlanFormReason[] = [];
  if (input.name.trim() === "") reasons.push("blank");
  else if (exceeds(input.name, PLAN_NAME_MAX_CODE_UNITS, PLAN_NAME_MAX_GRAPHEMES)) reasons.push("name_too_long");

  const description = input.description.trim() === "" ? null : input.description;
  if (description !== null && exceeds(description, PLAN_DESCRIPTION_MAX_CODE_UNITS, PLAN_DESCRIPTION_MAX_GRAPHEMES)) {
    reasons.push("description_too_long");
  }

  if (reasons.length > 0) return { ok: false, reasons };
  return { ok: true, value: { name: input.name, isPublic: input.isPublic === "1", description } };
}

// ---- 名前の無い旅程表（R-09） ----

/** NULL・空・空白だけの名前は、渡された訳語（「名前なし」）にして untitled: true。画面は untitled のとき斜体にする */
export function planDisplayName(name: string | null, untitledLabel: string): { text: string; untitled: boolean } {
  if (name === null || name.trim() === "") return { text: untitledLabel, untitled: true };
  return { text: name, untitled: false };
}

// ---- 店の追加（R17。FR-012・FR-031） ----

/** 店の追加の形の誤りの理由（specs/007-error-notices の research.md R-08、data-model.md の 7）。旅程表が空（空・欄が無い）は plan_required、ほかの形の誤りは invalid */
export type AddItemReason = "plan_required" | "invalid";

export type AddItemResult = { ok: true; planId: number; izakayaId: number } | { ok: false; failure: "validation"; reason: AddItemReason };

/**
 * 店の追加の本文の2つの値（文字列か null）を読む。どちらも番号の形（parseId）に通るときだけ ok。
 * 旅程表を選んでいない（空・欄が無い）は validation の plan_required（店の番号の形によらない）。
 * ほかの形の誤り（店の欄が無い・番号の形が合わない）は validation の invalid
 */
export function parseAddItem(input: { planId: string | null; izakayaId: string | null }): AddItemResult {
  if (input.planId === null || input.planId === "") return { ok: false, failure: "validation", reason: "plan_required" };
  const planId = parseId(input.planId);
  const izakayaId = parseId(input.izakayaId);
  if (planId === null || izakayaId === null) return { ok: false, failure: "validation", reason: "invalid" };
  return { ok: true, planId, izakayaId };
}

// ---- お気に入りから追加（改善点の洗い出しの 10。差分台帳 A-011） ----

/** 1回に足せる店の数の上限（本文の上限〈app/lib/plans-request.server.ts の ADD_FAVORITES_FORM_MAX_BYTES〉に入る数） */
export const MAX_ADD_FAVORITES = 100;

/** お気に入りから追加の本文の形の誤り。empty: 1つも選んでいない、invalid: 番号の形でない値がある、too_many: 上限を超える */
export type AddFavoritesReason = "empty" | "invalid" | "too_many";

export type AddFavoritesResult = { ok: true; izakayaIds: number[] } | { ok: false; reason: AddFavoritesReason };

/**
 * お気に入りから追加の本文の店の番号（izakaya_ids の値の並び）を読む。どれも番号の形（parseId）に通るときだけ ok。
 * 並びは送った順のまま（シートの上からの順。旅程表にもこの順で入る）。同じ番号の2つ目からは除く。
 * 形の合わない値が1つでもあれば、ほかの値も足さない（invalid）
 */
export function parseAddFavorites(values: readonly string[]): AddFavoritesResult {
  if (values.length === 0) return { ok: false, reason: "empty" };
  if (values.length > MAX_ADD_FAVORITES) return { ok: false, reason: "too_many" };
  const seen = new Set<number>();
  const izakayaIds: number[] = [];
  for (const value of values) {
    const id = parseId(value);
    if (id === null) return { ok: false, reason: "invalid" };
    if (seen.has(id)) continue;
    seen.add(id);
    izakayaIds.push(id);
  }
  return { ok: true, izakayaIds };
}

/** お気に入りから追加の送り先（`/plans/<番号>/favorites`、クエリは問わない） */
const ADD_FAVORITES_ACTION_PATTERN = /^\/plans\/[1-9][0-9]*\/favorites(?:\?|$)/;

/** お気に入りから追加の送信（POST /plans/<番号>/favorites）か。真なら root は読み直さない（足した結果で変わる値が無い。旅程表の詳細は読み直す） */
export function isAddFavoritesSubmission(formMethod: string | undefined, formAction: string | undefined): boolean {
  return formMethod?.toUpperCase() === "POST" && formAction !== undefined && ADD_FAVORITES_ACTION_PATTERN.test(formAction);
}

// ---- 並べ替え（R19、R-05） ----

export type ReorderBodyResult = { ok: true; order: number[] } | { ok: false };

/** order の要素を番号にする。JSON の数と、数字だけの文字列を受ける（どちらも parseId の形に通るものだけ） */
function parseOrderEntry(value: unknown): number | null {
  if (typeof value === "number") return Number.isInteger(value) ? parseId(String(value)) : null;
  if (typeof value === "string") return parseId(value);
  return null;
}

/**
 * 並べ替えの本文（JSON の値）を読む。order が配列で、要素が番号の形で、重ならず、1 件以上で、movedId を含むときだけ ok。
 * 件数の上限は設けない（本文の大きさの上限だけ。app/lib/plans-request.server.ts）
 */
export function parseReorderBody(json: unknown, movedId: number): ReorderBodyResult {
  if (json === null || typeof json !== "object" || Array.isArray(json)) return { ok: false };
  const order = (json as { order?: unknown }).order;
  if (!Array.isArray(order) || order.length === 0) return { ok: false };

  const seen = new Set<number>();
  const ids: number[] = [];
  for (const entry of order) {
    const id = parseOrderEntry(entry);
    if (id === null || seen.has(id)) return { ok: false };
    seen.add(id);
    ids.push(id);
  }
  if (!seen.has(movedId)) return { ok: false };
  return { ok: true, order: ids };
}

/** 並べ替えの送信の URL（`/izakaya_plans/<番号>/reorder`。`?locale=…` つきも）。shouldRevalidate が使う（research.md R-06） */
const REORDER_ACTION_PATTERN = /^\/izakaya_plans\/[1-9][0-9]*\/reorder(\?|$)/;

/**
 * 並べ替えの送信（formMethod が PATCH で、formAction が /izakaya_plans/<番号>/reorder）か。詳細と root の loader を、この送信の後は呼び直さない。
 * 店を外す（DELETE /izakaya_plans/<番号>）の送信は含まない（外した後の転送で、詳細と root を読み直す）。formAction は ?locale= を含む
 */
export function isReorderSubmission(formMethod: string | undefined, formAction: string | undefined): boolean {
  return formMethod?.toUpperCase() === "PATCH" && formAction !== undefined && REORDER_ACTION_PATTERN.test(formAction);
}

/** 店の追加の送り先（`/izakaya_plans`、クエリは問わない） */
const ADD_ITEM_ACTION_PATTERN = /^\/izakaya_plans(?:\?|$)/;

/**
 * 店の追加の送信（POST /izakaya_plans）か（F14。specs/014-in-page-actions の research.md R-04）。真なら root と居酒屋一覧は読み直さない
 * （足した結果で変わる値が無い。Workers の要求・CPU と、一覧の写真の部品の作り直しを増やさない）
 */
export function isAddItemSubmission(formMethod: string | undefined, formAction: string | undefined): boolean {
  return formMethod?.toUpperCase() === "POST" && formAction !== undefined && ADD_ITEM_ACTION_PATTERN.test(formAction);
}

/** 「上へ」「下へ」。隣と入れ替えた新しい並びを返す。先頭の up・最後の down・無い番号は null（動かさない。D-032） */
export function moveItem(order: readonly number[], itemId: number, direction: "up" | "down"): number[] | null {
  const from = order.indexOf(itemId);
  if (from === -1) return null;
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= order.length) return null;
  const next = [...order];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/**
 * ドラッグの結果。activeId を overId の位置に動かした新しい並びを返す（dnd-kit の arrayMove と同じ）。
 * 同じ番号・無い番号なら動かさず、同じ並びの写しを返す（いつも新しい配列を返す）。
 * ブラウザとサーバーの両方で読み込めるよう、@dnd-kit/sortable の arrayMove は使わず、同じ動きを書いている
 */
export function moveItemTo(order: readonly number[], activeId: number, overId: number): number[] {
  const from = order.indexOf(activeId);
  const to = order.indexOf(overId);
  const next = [...order];
  if (from === -1 || to === -1 || from === to) return next;
  next.splice(to, 0, next.splice(from, 1)[0]!);
  return next;
}

// ---- 共有（R-10 の X の投稿を、改善点の洗い出しの 7 の (1) で共有ボタンに替えた） ----

/**
 * 共有ボタンが渡す値。url は詳細の絶対 URL（`<origin>/plans/<番号>?locale=<言語>`）、text は「<名前> <message>」、title は名前。
 * 共有のシート（Web Share API）には3つとも渡し、シートが無い端末では url だけをコピーする。
 * displayName は planDisplayName の text（名前が無いときの「名前なし」の訳語を含む）。サーバーはどこにも通信しない
 */
export function buildPlanShare(input: {
  origin: string;
  planId: number;
  locale: Locale;
  displayName: string;
  message: string;
}): { url: string; text: string; title: string } {
  return {
    url: `${input.origin}/plans/${input.planId}?locale=${input.locale}`,
    text: `${input.displayName} ${input.message}`,
    title: input.displayName,
  };
}

// ---- 旅程表の店の「ここへ行く」（改善点の洗い出しの 5 の (1)） ----

/**
 * Google マップで、その店までの徒歩の経路を開く URL。行き先だけを渡し、出発は利用者の現在地（座標を使わない。C-005 と同じ）。
 * 作り方は店の詳細の「経路検索」と1つにまとめてある（app/lib/izakaya-links.ts の walkingDirectionsUrl。C-052）。
 * あちらは E2E からも読み込むので、何も読み込まない izakaya-links.ts の側に本体を置く
 */
export const planItemWalkingUrl: (shop: { name: string; placeId: string }) => string = walkingDirectionsUrl;
