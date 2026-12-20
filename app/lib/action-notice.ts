// 操作と失敗の種類から、画面の下の帯（ActionNoticeBar）に出す知らせを決める（specs/007-error-notices の data-model.md の 2、research.md R-02・S-03）。
// 純粋な関数だけ。ブラウザで読み込むので、.server のモジュールを値として読み込まない。
// - null は「帯を出さない」: validation（欄の下に出す）、ハートを入れるときの not_found（今のまま）、ページを移る送信の unauthenticated（302 でログインの画面へ移る）など
// - 種類（S-03 の A）: 失敗は danger。ログインが切れたは alert（ログインの画面へのリンク付き）。並べ替えの conflict は notice
// - 無い・他人の・形が合わない（not_found・invalid）は区別しない（FR-004）
// - 現在地（geolocation_*）は操作の失敗の種類を持たないので、ここを通さず今のキーをそのまま帯に出す
// - F14（specs/014-in-page-actions の research.md R-03。差分台帳 C-036）: 旅程表に追加（plan_item_add）・店を外す（plan_item_destroy）・旅程表の削除（plan_destroy）は、
//   JavaScript があるときは画面を移らない操作。ログインが切れたら帯にログインのボタン。相手が無いときは赤の知らせ（追加は izakaya_plans_create_failure、
//   外す・削除は「すでに無い」の知らせ）。追加はサーバーの検証で止まったときも帯（ふつうはブラウザで止めて、欄の下に出す）。
//   成功の帯は noticeForActionSuccess（種類とキーは今までの Cookie の知らせと同じ。追加は足した旅程表へのリンク「旅程表を見る」付き。S-01 の A）
import type { ActionFailure } from "~/lib/action-failure";
import type { FlashKey, FlashType } from "~/lib/flash";

export type ActionOperation =
  | "favorite_add" // ハート（入れる）
  | "favorite_remove" // ハート（外す）
  | "profile_inline" // 名前のその場の編集
  | "reorder" // 並べ替え
  | "plan_create" // 旅程表の作成（ページを移る送信。S-04）
  | "plan_update" // 旅程表の編集（同）
  | "plan_destroy" // 旅程表の削除（F14 から画面を移らない操作）
  | "plan_item_destroy" // 店を外す（同）
  | "plan_item_add" // 旅程表に追加（同）
  | "map_load" // 地図の読み込み
  | "login"; // Google ログイン

/** 帯の行き先のリンク（F14）。to は言語を付ける前のサイトの中のパス、label は辞書の action_notice のキー */
export type NoticeLink = { to: string; label: "view_plan" };

/**
 * 帯の知らせ。login: 帯にログインの画面へのリンクを出す（/login?locale&return_to=今の画面。R-05）。
 * link: 帯に行き先へのリンクを出す（F14。追加の成功の「旅程表を見る」）
 */
export type NoticeSpec = { type: FlashType; key: FlashKey; login?: true; link?: NoticeLink };

const NETWORK: NoticeSpec = { type: "danger", key: "action_network_failure" };
const SERVER: NoticeSpec = { type: "danger", key: "action_server_failure" };
const SESSION_EXPIRED: NoticeSpec = { type: "alert", key: "session_expired", login: true };

/** 画面を移らない操作（未ログインは 401 で返り、帯にログインのリンクを出す） */
const IN_PAGE: ReadonlySet<ActionOperation> = new Set([
  "favorite_add",
  "favorite_remove",
  "profile_inline",
  "reorder",
  "plan_destroy",
  "plan_item_destroy",
  "plan_item_add",
]);

/** 相手が無い（not_found・invalid）ときの知らせ（F14。無い・他人の・形が合わないを区別しない） */
const NOT_FOUND_KEYS: Partial<Record<ActionOperation, FlashKey>> = {
  favorite_remove: "favorites_not_found",
  reorder: "plans_reorder_danger",
  plan_destroy: "plans_destroy_not_found",
  plan_item_destroy: "izakaya_plans_destroy_not_found",
  plan_item_add: "izakaya_plans_create_failure",
};

/** 操作 × 失敗の種類 → 帯の知らせ（research.md R-02 のテーブル） */
export function noticeKeyFor(operation: ActionOperation, failure: ActionFailure): NoticeSpec | null {
  // 追加の検証の失敗（旅程表を選んでいないのにサーバーへ届いた）は、帯で「追加に失敗しました。」。ほかの validation は欄の下に出す
  if (failure === "validation") return operation === "plan_item_add" ? { type: "danger", key: "izakaya_plans_create_failure" } : null;
  if (operation === "map_load") {
    return failure === "network" || failure === "server" ? { type: "danger", key: "map_load_failure" } : null;
  }
  if (failure === "network") return { ...NETWORK };
  if (failure === "server") return { ...SERVER };
  if (failure === "unauthenticated") return IN_PAGE.has(operation) ? { ...SESSION_EXPIRED } : null;
  if (failure === "not_found" || failure === "invalid") {
    const key = NOT_FOUND_KEYS[operation];
    return key === undefined ? null : { type: "danger", key };
  }
  // conflict
  return operation === "reorder" ? { type: "notice", key: "plans_reorder_conflict" } : null;
}

const ACTION_FAILURES: ReadonlySet<unknown> = new Set<ActionFailure>(["validation", "unauthenticated", "not_found", "conflict", "invalid", "network", "server"]);

/**
 * 送った結果（fetcher.data・clientAction の値）から帯の知らせを決める。結果の error が失敗の種類（ActionFailure）で、ok が true でないときだけ
 * noticeKeyFor に渡す。成功・422（error が invalid_name などの形）・見つからない解除の値（notFound）・値が無いときは null（tasks.md T032・T037）
 */
export function noticeForActionResult(operation: ActionOperation, result: unknown): NoticeSpec | null {
  if (result === null || typeof result !== "object") return null;
  const { ok, error } = result as { ok?: unknown; error?: unknown };
  if (ok === true || !ACTION_FAILURES.has(error)) return null;
  return noticeKeyFor(operation, error as ActionFailure);
}

/** 番号の形（1 以上の整数） */
function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/**
 * 画面を移らない送信の成功の帯（F14。research.md R-03）。結果の ok が true のときだけ。種類とキーは、今までの Cookie の知らせと同じ。
 * 追加は、足した旅程表の番号（planId）があるときだけ、その旅程表の詳細へのリンク「旅程表を見る」を付ける（S-01 の A）。ほかの操作・成功でない値は null
 */
export function noticeForActionSuccess(operation: ActionOperation, result: unknown): NoticeSpec | null {
  if (result === null || typeof result !== "object" || (result as { ok?: unknown }).ok !== true) return null;
  if (operation === "plan_item_destroy") return { type: "notice", key: "izakaya_plans_destroy_success" };
  if (operation === "plan_destroy") return { type: "success", key: "plans_destroy_success" };
  if (operation === "plan_item_add") {
    const { planId } = result as { planId?: unknown };
    if (!isPositiveInteger(planId)) return null;
    return { type: "notice", key: "izakaya_plans_create_success", link: { to: `/plans/${planId}`, label: "view_plan" } };
  }
  return null;
}
