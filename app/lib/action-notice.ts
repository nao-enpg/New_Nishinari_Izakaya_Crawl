// 操作と失敗の種類から、画面の下の帯（ActionNoticeBar）に出す知らせを決める（specs/007-error-notices の data-model.md の 2、research.md R-02・S-03）。
// 純粋な関数だけ。ブラウザで読み込むので、.server のモジュールを値として読み込まない。
// - null は「帯を出さない」: validation（欄の下に出す）、ハートを入れるときの not_found（今のまま）、ページを移る送信の unauthenticated（302 でログインの画面へ移る）など
// - 種類（S-03 の A）: 失敗は danger。ログインが切れたは alert（ログインの画面へのリンク付き）。並べ替えの conflict は notice
// - 無い・他人の・形が合わない（not_found・invalid）は区別しない（FR-004）
// - 現在地（geolocation_*）は操作の失敗の種類を持たないので、ここを通さず今のキーをそのまま帯に出す
import type { ActionFailure } from "~/lib/action-failure";
import type { FlashKey, FlashType } from "~/lib/flash";

export type ActionOperation =
  | "favorite_add" // ハート（入れる）
  | "favorite_remove" // ハート（外す）
  | "profile_inline" // 名前のその場の編集
  | "reorder" // 並べ替え
  | "plan_create" // 旅程表の作成（ページを移る送信。S-04）
  | "plan_update" // 旅程表の編集（同）
  | "plan_destroy" // 旅程表の削除（同）
  | "plan_item_destroy" // 店を外す（同）
  | "map_load" // 地図の読み込み
  | "login"; // Google ログイン

/** 帯の知らせ。login: 帯にログインの画面へのリンクを出す（/login?locale&return_to=今の画面。R-05） */
export type NoticeSpec = { type: FlashType; key: FlashKey; login?: true };

const NETWORK: NoticeSpec = { type: "danger", key: "action_network_failure" };
const SERVER: NoticeSpec = { type: "danger", key: "action_server_failure" };
const SESSION_EXPIRED: NoticeSpec = { type: "alert", key: "session_expired", login: true };

/** 画面を移らない操作（未ログインは 401 で返り、帯にログインのリンクを出す） */
const IN_PAGE: ReadonlySet<ActionOperation> = new Set(["favorite_add", "favorite_remove", "profile_inline", "reorder"]);

/** 操作 × 失敗の種類 → 帯の知らせ（research.md R-02 のテーブル） */
export function noticeKeyFor(operation: ActionOperation, failure: ActionFailure): NoticeSpec | null {
  if (failure === "validation") return null;
  if (operation === "map_load") {
    return failure === "network" || failure === "server" ? { type: "danger", key: "map_load_failure" } : null;
  }
  if (failure === "network") return { ...NETWORK };
  if (failure === "server") return { ...SERVER };
  if (failure === "unauthenticated") return IN_PAGE.has(operation) ? { ...SESSION_EXPIRED } : null;
  if (failure === "not_found" || failure === "invalid") {
    if (operation === "favorite_remove") return { type: "danger", key: "favorites_not_found" };
    if (operation === "reorder") return { type: "danger", key: "plans_reorder_danger" };
    return null;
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
