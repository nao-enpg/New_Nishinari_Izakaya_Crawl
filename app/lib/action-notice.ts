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
// - F23（specs/023-izakaya-reviews の data-model.md の 5 のテーブル。C1）: クチコミを書く（review_create）・消す（review_destroy）は画面を移らない操作。
//   書くの validation・invalid・not_found・conflict は「投稿できませんでした。」、上限（limited）は「今日はもう書けません…」。ただし validation の reasons に
//   blank・too_long があれば知らせを出さない（欄の下に出す。noticeForActionResult が reasons を見る）。消すの not_found・invalid は「すでにありません」。
//   limited を知らせにするのは書くだけ（ほかの操作は null）
// - F24（specs/024-izakaya-checkins の contracts/screens.md の 3、research.md R-10）: チェックイン（checkin_create）は画面を移らない操作。
//   店が無い・座標が無い（not_found・invalid・no_location）は「この店には今はチェックインできません」、上限（limited）は「今日のチェックインは上限…」、
//   通信・サーバーの失敗は「チェックインできませんでした。もう一度お試しください。」。成功の帯は created・already の2つ（どちらも notice）。
//   ブラウザの中の失敗（位置情報・遠い）は app/lib/checkins/rules.ts の checkinFailureNotice・checkinFarNotice（ここを通さない）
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
  | "plan_favorites_add" // お気に入りから旅程表に追加（同。改善点の洗い出しの 10）
  | "map_load" // 地図の読み込み
  | "login" // Google ログイン
  | "review_create" // クチコミを書く（F23。画面を移らない操作）
  | "review_destroy" // クチコミを消す（同）
  | "checkin_create"; // チェックイン（F24。画面を移らない操作）

/** 帯の行き先のリンク（F14）。to は言語を付ける前のサイトの中のパス、label は辞書の action_notice のキー */
export type NoticeLink = { to: string; label: "view_plan" };

/**
 * 帯の知らせ。login: 帯にログインの画面へのリンクを出す（/login?locale&return_to=今の画面。R-05）。
 * link: 帯に行き先へのリンクを出す（F14。追加の成功の「旅程表を見る」）
 */
export type NoticeSpec = {
  type: FlashType;
  key: FlashKey;
  login?: true;
  link?: NoticeLink;
  /** 文の {名前} に埋める値（F24 の遠いときの距離 {distance}）。無ければ文をそのまま出す */
  values?: Record<string, string>;
};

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
  "plan_favorites_add",
  "review_create",
  "review_destroy",
  "checkin_create",
]);

/** 相手が無い（not_found・invalid）ときの知らせ（F14。無い・他人の・形が合わないを区別しない） */
const NOT_FOUND_KEYS: Partial<Record<ActionOperation, FlashKey>> = {
  favorite_remove: "favorites_not_found",
  reorder: "plans_reorder_danger",
  plan_destroy: "plans_destroy_not_found",
  plan_item_destroy: "izakaya_plans_destroy_not_found",
  plan_item_add: "izakaya_plans_create_failure",
  plan_favorites_add: "izakaya_plans_create_failure",
  review_create: "izakaya_reviews_create_failure",
  review_destroy: "izakaya_reviews_destroy_not_found",
  checkin_create: "izakaya_checkins_unavailable_shop",
};

/** チェックインの通信・サーバーの失敗（F24。contracts/screens.md の 3） */
const CHECKIN_FAILURE: NoticeSpec = { type: "danger", key: "izakaya_checkins_failure" };

/** 操作 × 失敗の種類 → 帯の知らせ（research.md R-02 のテーブル） */
export function noticeKeyFor(operation: ActionOperation, failure: ActionFailure): NoticeSpec | null {
  // 追加の検証の失敗（旅程表を選んでいないのにサーバーへ届いた）は、帯で「追加に失敗しました。」。ほかの validation は欄の下に出す
  if (failure === "validation") {
    if (operation === "plan_item_add" || operation === "plan_favorites_add") return { type: "danger", key: "izakaya_plans_create_failure" };
    // クチコミを書くの validation（名前の出し方の値が違う。本文の理由は noticeForActionResult が止める）は「投稿できませんでした。」
    return operation === "review_create" ? { type: "danger", key: "izakaya_reviews_create_failure" } : null;
  }
  // 上限（F23）: クチコミを書くとチェックイン（F24）だけ
  if (failure === "limited") {
    if (operation === "review_create") return { type: "danger", key: "izakaya_reviews_limited" };
    return operation === "checkin_create" ? { type: "danger", key: "izakaya_checkins_limited" } : null;
  }
  // 店の座標が無い（F24）: チェックインだけ。店が無いときと同じ文
  if (failure === "no_location") return operation === "checkin_create" ? { type: "danger", key: "izakaya_checkins_unavailable_shop" } : null;
  if (operation === "checkin_create" && (failure === "network" || failure === "server")) return { ...CHECKIN_FAILURE };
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
  if (operation === "review_create") return { type: "danger", key: "izakaya_reviews_create_failure" };
  return operation === "reorder" ? { type: "notice", key: "plans_reorder_conflict" } : null;
}

const ACTION_FAILURES: ReadonlySet<unknown> = new Set<ActionFailure>([
  "validation",
  "unauthenticated",
  "not_found",
  "conflict",
  "invalid",
  "limited",
  "no_location",
  "network",
  "server",
]);

/** クチコミの本文の理由（欄の下に出すもの）。書くの validation の reasons にこれがあれば、知らせを出さない（F23） */
const REVIEW_FIELD_REASONS: ReadonlySet<unknown> = new Set(["blank", "too_long"]);

/**
 * 送った結果（fetcher.data・clientAction の値）から帯の知らせを決める。結果の error が失敗の種類（ActionFailure）で、ok が true でないときだけ
 * noticeKeyFor に渡す。成功・422（error が invalid_name などの形）・見つからない解除の値（notFound）・値が無いときは null（tasks.md T032・T037）
 */
export function noticeForActionResult(operation: ActionOperation, result: unknown): NoticeSpec | null {
  if (result === null || typeof result !== "object") return null;
  const { ok, error, reasons } = result as { ok?: unknown; error?: unknown; reasons?: unknown };
  if (ok === true || !ACTION_FAILURES.has(error)) return null;
  // クチコミを書くの 422 で本文の理由（blank・too_long）があれば、欄の下に出す（知らせは出さない。data-model.md の 5）
  if (operation === "review_create" && error === "validation" && Array.isArray(reasons) && reasons.some((reason) => REVIEW_FIELD_REASONS.has(reason))) return null;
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
  // クチコミ（F23。data-model.md の 5）
  if (operation === "review_create") return { type: "notice", key: "izakaya_reviews_create_success" };
  if (operation === "review_destroy") return { type: "success", key: "izakaya_reviews_destroy_success" };
  // チェックイン（F24）: 作った・済みのときだけ
  if (operation === "checkin_create") {
    const { status } = result as { status?: unknown };
    if (status === "created") return { type: "notice", key: "izakaya_checkins_success" };
    return status === "already" ? { type: "notice", key: "izakaya_checkins_already" } : null;
  }
  // お気に入りから追加（改善点の洗い出しの 10）: 足した数が 1 以上のときだけ。旅程表の詳細の上で送るので、旅程表へのリンクは付けない
  if (operation === "plan_favorites_add") {
    const { added } = result as { added?: unknown };
    return isPositiveInteger(added) ? { type: "notice", key: "plans_add_favorites_success" } : null;
  }
  if (operation === "plan_item_add") {
    const { planId } = result as { planId?: unknown };
    if (!isPositiveInteger(planId)) return null;
    return { type: "notice", key: "izakaya_plans_create_success", link: { to: `/plans/${planId}`, label: "view_plan" } };
  }
  return null;
}
