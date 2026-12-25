// 操作と失敗の種類から、画面の下の帯の知らせを決める（app/lib/action-notice.ts。specs/007-error-notices の data-model.md の 2、
// research.md R-02 のテーブル・S-03、tasks.md T005）。すべての組（ActionOperation × ActionFailure）を確かめる。
// F24（specs/024-izakaya-checkins の contracts/screens.md の 3、research.md R-10、tasks.md T016）: チェックイン（checkin_create）と、
// 失敗の種類 no_location（店の座標が無い。チェックインだけが返す）を足した。
import { describe, expect, it } from "vitest";

import type { ActionFailure } from "../app/lib/action-failure";
import { noticeForActionResult, noticeForActionSuccess, noticeKeyFor, type ActionOperation, type NoticeSpec } from "../app/lib/action-notice";

const OPERATIONS: ActionOperation[] = [
  "favorite_add",
  "favorite_remove",
  "profile_inline",
  "reorder",
  "plan_create",
  "plan_update",
  "plan_destroy",
  "plan_item_destroy",
  "plan_item_add",
  "plan_favorites_add",
  "map_load",
  "login",
  "review_create",
  "review_destroy",
  "checkin_create",
];
const FAILURES: ActionFailure[] = ["validation", "unauthenticated", "not_found", "conflict", "invalid", "limited", "no_location", "network", "server"];

const NETWORK: NoticeSpec = { type: "danger", key: "action_network_failure" };
const SERVER: NoticeSpec = { type: "danger", key: "action_server_failure" };
const SESSION_EXPIRED: NoticeSpec = { type: "alert", key: "session_expired", login: true };
const MAP: NoticeSpec = { type: "danger", key: "map_load_failure" };

const CHECKIN_UNAVAILABLE: NoticeSpec = { type: "danger", key: "izakaya_checkins_unavailable_shop" };
const CHECKIN_FAILURE: NoticeSpec = { type: "danger", key: "izakaya_checkins_failure" };

type ExpectedRow = Omit<Record<ActionFailure, NoticeSpec | null>, "no_location"> & { no_location?: NoticeSpec | null };

/** no_location（F24）は、チェックインのほかは null（帯を出さない） */
function withNoLocation(base: Record<ActionOperation, ExpectedRow>): Record<ActionOperation, Record<ActionFailure, NoticeSpec | null>> {
  return Object.fromEntries(
    Object.entries(base).map(([operation, row]) => [operation, { ...row, no_location: row.no_location ?? null }]),
  ) as Record<ActionOperation, Record<ActionFailure, NoticeSpec | null>>;
}

/** research.md R-02 のテーブル（「―」は null。帯を出さない） */
const EXPECTED: Record<ActionOperation, Record<ActionFailure, NoticeSpec | null>> = withNoLocation({
  favorite_add: {
    validation: null,
    unauthenticated: SESSION_EXPIRED,
    not_found: null,
    invalid: null,
    conflict: null,
    limited: null,
    network: NETWORK,
    server: SERVER,
  },
  favorite_remove: {
    validation: null,
    unauthenticated: SESSION_EXPIRED,
    not_found: { type: "danger", key: "favorites_not_found" },
    invalid: { type: "danger", key: "favorites_not_found" },
    conflict: null,
    limited: null,
    network: NETWORK,
    server: SERVER,
  },
  profile_inline: {
    validation: null,
    unauthenticated: SESSION_EXPIRED,
    not_found: null,
    invalid: null,
    conflict: null,
    limited: null,
    network: NETWORK,
    server: SERVER,
  },
  reorder: {
    validation: null,
    unauthenticated: SESSION_EXPIRED,
    not_found: { type: "danger", key: "plans_reorder_danger" },
    invalid: { type: "danger", key: "plans_reorder_danger" },
    conflict: { type: "notice", key: "plans_reorder_conflict" },
    limited: null,
    network: NETWORK,
    server: SERVER,
  },
  plan_create: { validation: null, unauthenticated: null, not_found: null, invalid: null, conflict: null, limited: null, network: NETWORK, server: SERVER },
  plan_update: { validation: null, unauthenticated: null, not_found: null, invalid: null, conflict: null, limited: null, network: NETWORK, server: SERVER },
  // F14（specs/014-in-page-actions の research.md R-03）: 削除・店を外す・追加は、画面を移らない操作（ログインが切れたら帯にログインのボタン）
  plan_destroy: {
    validation: null,
    unauthenticated: SESSION_EXPIRED,
    not_found: { type: "danger", key: "plans_destroy_not_found" },
    invalid: { type: "danger", key: "plans_destroy_not_found" },
    conflict: null,
    limited: null,
    network: NETWORK,
    server: SERVER,
  },
  plan_item_destroy: {
    validation: null,
    unauthenticated: SESSION_EXPIRED,
    not_found: { type: "danger", key: "izakaya_plans_destroy_not_found" },
    invalid: { type: "danger", key: "izakaya_plans_destroy_not_found" },
    conflict: null,
    limited: null,
    network: NETWORK,
    server: SERVER,
  },
  plan_item_add: {
    // サーバーの検証で止まった（ふつうはブラウザで止める）ときも、帯で「追加に失敗しました。」
    validation: { type: "danger", key: "izakaya_plans_create_failure" },
    unauthenticated: SESSION_EXPIRED,
    not_found: { type: "danger", key: "izakaya_plans_create_failure" },
    invalid: { type: "danger", key: "izakaya_plans_create_failure" },
    conflict: null,
    limited: null,
    network: NETWORK,
    server: SERVER,
  },
  // お気に入りから追加（改善点の洗い出しの 10）。失敗は1件ずつの追加と同じ「追加に失敗しました。」
  plan_favorites_add: {
    validation: { type: "danger", key: "izakaya_plans_create_failure" },
    unauthenticated: SESSION_EXPIRED,
    not_found: { type: "danger", key: "izakaya_plans_create_failure" },
    invalid: { type: "danger", key: "izakaya_plans_create_failure" },
    conflict: null,
    limited: null,
    network: NETWORK,
    server: SERVER,
  },
  map_load: { validation: null, unauthenticated: null, not_found: null, invalid: null, conflict: null, limited: null, network: MAP, server: MAP },
  login: { validation: null, unauthenticated: null, not_found: null, invalid: null, conflict: null, limited: null, network: NETWORK, server: SERVER },
  // F23（specs/023-izakaya-reviews の data-model.md の 5 のテーブル。C1）: 書く・消すは画面を移らない操作（ログインが切れたら帯にログインのボタン）。
  // 書くの validation は、reasons が display だけのとき帯（シートの中）に「投稿できませんでした。」（blank・too_long のときは noticeForActionResult が出さない）
  review_create: {
    validation: { type: "danger", key: "izakaya_reviews_create_failure" },
    unauthenticated: SESSION_EXPIRED,
    not_found: { type: "danger", key: "izakaya_reviews_create_failure" },
    invalid: { type: "danger", key: "izakaya_reviews_create_failure" },
    conflict: { type: "danger", key: "izakaya_reviews_create_failure" },
    limited: { type: "danger", key: "izakaya_reviews_limited" },
    network: NETWORK,
    server: SERVER,
  },
  review_destroy: {
    validation: null,
    unauthenticated: SESSION_EXPIRED,
    not_found: { type: "danger", key: "izakaya_reviews_destroy_not_found" },
    invalid: { type: "danger", key: "izakaya_reviews_destroy_not_found" },
    conflict: null,
    limited: null,
    network: NETWORK,
    server: SERVER,
  },
  // F24（contracts/screens.md の 3）: 画面を移らない操作。店が無い・座標が無いは「この店には今はチェックインできません」、
  // 通信・サーバーの失敗は「チェックインできませんでした。もう一度お試しください。」
  checkin_create: {
    validation: null,
    unauthenticated: SESSION_EXPIRED,
    not_found: CHECKIN_UNAVAILABLE,
    invalid: CHECKIN_UNAVAILABLE,
    conflict: null,
    limited: { type: "danger", key: "izakaya_checkins_limited" },
    no_location: CHECKIN_UNAVAILABLE,
    network: CHECKIN_FAILURE,
    server: CHECKIN_FAILURE,
  },
});

describe("noticeKeyFor（R-02 のテーブルのすべての組）", () => {
  const cases = OPERATIONS.flatMap((operation) => FAILURES.map((failure) => [operation, failure] as const));

  it("組の数は 15 × 9", () => {
    expect(cases).toHaveLength(135);
  });

  it.each(cases)("%s × %s", (operation, failure) => {
    expect(noticeKeyFor(operation, failure)).toEqual(EXPECTED[operation][failure]);
  });
});

describe("決まり（FR-004・S-03）", () => {
  it.each(OPERATIONS)("%s: not_found と invalid は同じ値（無い・他人の・形が合わないを区別しない）", (operation) => {
    expect(noticeKeyFor(operation, "invalid")).toEqual(noticeKeyFor(operation, "not_found"));
  });

  it.each(OPERATIONS.filter((operation) => operation !== "plan_item_add" && operation !== "plan_favorites_add" && operation !== "review_create"))("%s: validation は帯に出さない（欄の下に出す）", (operation) => {
    expect(noticeKeyFor(operation, "validation")).toBeNull();
  });

  it.each(["plan_create", "plan_update"] as const)(
    "%s: ページを移る送信の unauthenticated は帯に出さない（302 でログインの画面へ移る）",
    (operation) => {
      expect(noticeKeyFor(operation, "unauthenticated")).toBeNull();
    },
  );

  it("unauthenticated を帯に出すときは、いつも login: true（ログインの画面へのリンク）で、種類は alert", () => {
    for (const operation of OPERATIONS) {
      const spec = noticeKeyFor(operation, "unauthenticated");
      if (spec === null) continue;
      expect(spec).toEqual({ type: "alert", key: "session_expired", login: true });
    }
  });

  it("login: true は unauthenticated のときだけ", () => {
    for (const operation of OPERATIONS) {
      for (const failure of FAILURES) {
        if (failure === "unauthenticated") continue;
        expect(noticeKeyFor(operation, failure)?.login, `${operation} × ${failure}`).toBeUndefined();
      }
    }
  });

  it("limited を帯に出すのは、クチコミを書く（review_create。F23）とチェックイン（checkin_create。F24）のときだけ", () => {
    for (const operation of OPERATIONS) {
      if (operation === "review_create") expect(noticeKeyFor(operation, "limited")).toEqual({ type: "danger", key: "izakaya_reviews_limited" });
      else if (operation === "checkin_create") expect(noticeKeyFor(operation, "limited")).toEqual({ type: "danger", key: "izakaya_checkins_limited" });
      else expect(noticeKeyFor(operation, "limited"), operation).toBeNull();
    }
  });

  it("no_location を帯に出すのは、チェックイン（checkin_create。F24）のときだけ", () => {
    for (const operation of OPERATIONS) {
      if (operation === "checkin_create") expect(noticeKeyFor(operation, "no_location")).toEqual(CHECKIN_UNAVAILABLE);
      else expect(noticeKeyFor(operation, "no_location"), operation).toBeNull();
    }
  });

  it("失敗（ログインが切れたと並べ替えの conflict を除く）は danger", () => {
    for (const operation of OPERATIONS) {
      for (const failure of FAILURES) {
        if (failure === "unauthenticated" || failure === "conflict") continue;
        const spec = noticeKeyFor(operation, failure);
        if (spec !== null) expect(spec.type, `${operation} × ${failure}`).toBe("danger");
      }
    }
  });
});

// 送った結果（fetcher.data）から帯の知らせを決める（tasks.md T032・T037。部品が使う）。
// 結果の error が失敗の種類（ActionFailure）のときだけ noticeKeyFor に渡す。成功・422（error が invalid_name など）・値が無いときは null
describe("noticeForActionResult", () => {
  it("clientAction の { ok: false, error } は、noticeKeyFor の値", () => {
    for (const operation of OPERATIONS) {
      for (const error of ["network", "server"] as const) {
        expect(noticeForActionResult(operation, { ok: false, error }), `${operation} ${error}`).toEqual(EXPECTED[operation][error]);
      }
    }
  });

  it("お気に入りと名前の 401 は、ログインが切れた（ログインのリンク付き）", () => {
    expect(noticeForActionResult("favorite_add", { favoriteId: null, error: "unauthenticated" })).toEqual(SESSION_EXPIRED);
    expect(noticeForActionResult("favorite_remove", { favoriteId: null, error: "unauthenticated" })).toEqual(SESSION_EXPIRED);
    expect(noticeForActionResult("profile_inline", { error: "unauthenticated" })).toEqual(SESSION_EXPIRED);
  });

  it("並べ替えの失敗の値（401・404・400・409）は、noticeKeyFor の値", () => {
    for (const error of ["unauthenticated", "not_found", "invalid", "conflict"] as const) {
      expect(noticeForActionResult("reorder", { ok: false, error }), error).toEqual(EXPECTED.reorder[error]);
    }
  });

  it("クチコミを書く（F23。data-model.md の 5）: limited・conflict・not_found・invalid・401 は noticeKeyFor の値", () => {
    for (const error of ["limited", "conflict", "not_found", "invalid", "unauthenticated"] as const) {
      expect(noticeForActionResult("review_create", { ok: false, error }), error).toEqual(EXPECTED.review_create[error]);
    }
  });

  it("クチコミを書くの validation: reasons が display だけなら「投稿できませんでした。」、blank・too_long があれば出さない（欄の下に出す）", () => {
    const failure = { type: "danger", key: "izakaya_reviews_create_failure" };
    expect(noticeForActionResult("review_create", { ok: false, error: "validation", reasons: ["display"] })).toEqual(failure);
    expect(noticeForActionResult("review_create", { ok: false, error: "validation", reasons: ["blank"] })).toBeNull();
    expect(noticeForActionResult("review_create", { ok: false, error: "validation", reasons: ["too_long"] })).toBeNull();
    expect(noticeForActionResult("review_create", { ok: false, error: "validation", reasons: ["blank", "display"] })).toBeNull();
    expect(noticeForActionResult("review_create", { ok: false, error: "validation", reasons: ["too_long", "display"] })).toBeNull();
  });

  it("クチコミを消す（F23）: not_found・invalid は「このクチコミはすでにありません。」、401 はログインのボタン付き", () => {
    expect(noticeForActionResult("review_destroy", { ok: false, error: "not_found" })).toEqual({ type: "danger", key: "izakaya_reviews_destroy_not_found" });
    expect(noticeForActionResult("review_destroy", { ok: false, error: "invalid" })).toEqual({ type: "danger", key: "izakaya_reviews_destroy_not_found" });
    expect(noticeForActionResult("review_destroy", { ok: false, error: "unauthenticated" })).toEqual(SESSION_EXPIRED);
  });

  it("ほかの操作の limited は null（今の操作の結果は変わらない）", () => {
    expect(noticeForActionResult("plan_item_add", { ok: false, error: "limited" })).toBeNull();
    expect(noticeForActionResult("review_destroy", { ok: false, error: "limited" })).toBeNull();
  });

  it("成功・422・見つからない解除の値・値が無いときは null", () => {
    expect(noticeForActionResult("reorder", { ok: true })).toBeNull();
    expect(noticeForActionResult("profile_inline", { ok: true })).toBeNull();
    expect(noticeForActionResult("profile_inline", { error: "invalid_name", reason: "blank", name: "" })).toBeNull();
    expect(noticeForActionResult("favorite_add", { favoriteId: 5 })).toBeNull();
    expect(noticeForActionResult("favorite_remove", { favoriteId: null, notFound: true })).toBeNull();
    for (const value of [undefined, null, "network", 1]) expect(noticeForActionResult("plan_create", value)).toBeNull();
  });
});

// 成功の帯（specs/014-in-page-actions の research.md R-03）。種類とキーは、今までの Cookie の知らせと同じ
describe("noticeForActionSuccess", () => {
  it("追加: notice・izakaya_plans_create_success と、足した旅程表へのリンク「旅程表を見る」", () => {
    expect(noticeForActionSuccess("plan_item_add", { ok: true, planId: 7 })).toEqual({
      type: "notice",
      key: "izakaya_plans_create_success",
      link: { to: "/plans/7", label: "view_plan" },
    });
  });

  it("お気に入りから追加: notice・plans_add_favorites_success（足した数が 1 以上のときだけ）", () => {
    expect(noticeForActionSuccess("plan_favorites_add", { ok: true, planId: 7, added: 2 })).toEqual({ type: "notice", key: "plans_add_favorites_success" });
    expect(noticeForActionSuccess("plan_favorites_add", { ok: true, planId: 7 })).toBeNull();
    expect(noticeForActionSuccess("plan_favorites_add", { ok: true, planId: 7, added: 0 })).toBeNull();
  });

  it("店を外す: notice・izakaya_plans_destroy_success。旅程表の削除: success・plans_destroy_success", () => {
    expect(noticeForActionSuccess("plan_item_destroy", { ok: true })).toEqual({ type: "notice", key: "izakaya_plans_destroy_success" });
    expect(noticeForActionSuccess("plan_destroy", { ok: true })).toEqual({ type: "success", key: "plans_destroy_success" });
  });

  it("成功でない値・ほかの操作・追加で番号の形が合わないときは null", () => {
    for (const value of [undefined, null, { ok: false, error: "network" }, { ok: "true" }, 1]) {
      expect(noticeForActionSuccess("plan_item_destroy", value)).toBeNull();
    }
    expect(noticeForActionSuccess("plan_item_add", { ok: true })).toBeNull();
    expect(noticeForActionSuccess("plan_item_add", { ok: true, planId: "7" })).toBeNull();
    expect(noticeForActionSuccess("plan_item_add", { ok: true, planId: 0 })).toBeNull();
    expect(noticeForActionSuccess("reorder", { ok: true })).toBeNull();
    expect(noticeForActionSuccess("favorite_add", { ok: true })).toBeNull();
  });

  it("クチコミ（F23。data-model.md の 5）: 書くは notice・izakaya_reviews_create_success、消すは success・izakaya_reviews_destroy_success", () => {
    expect(noticeForActionSuccess("review_create", { ok: true })).toEqual({ type: "notice", key: "izakaya_reviews_create_success" });
    expect(noticeForActionSuccess("review_destroy", { ok: true })).toEqual({ type: "success", key: "izakaya_reviews_destroy_success" });
    expect(noticeForActionSuccess("review_create", { ok: false, error: "limited" })).toBeNull();
    expect(noticeForActionSuccess("review_destroy", { ok: false, error: "not_found" })).toBeNull();
  });

  it("チェックイン（F24。contracts/screens.md の 3）: created は「チェックインしました」、already は「今日はチェックイン済みです」（どちらも notice）", () => {
    const visits = { count: 1, lastDay: "2026-12-24" };
    expect(noticeForActionSuccess("checkin_create", { ok: true, status: "created", visits })).toEqual({ type: "notice", key: "izakaya_checkins_success" });
    expect(noticeForActionSuccess("checkin_create", { ok: true, status: "already", visits })).toEqual({ type: "notice", key: "izakaya_checkins_already" });
    expect(noticeForActionSuccess("checkin_create", { ok: true })).toBeNull();
    expect(noticeForActionSuccess("checkin_create", { ok: false, error: "limited" })).toBeNull();
  });
});

describe("noticeForActionResult のチェックイン（F24）", () => {
  it("401・404・409・429 の値と、clientAction の通信・サーバーの失敗は noticeKeyFor の値", () => {
    for (const error of ["unauthenticated", "not_found", "no_location", "limited", "network", "server"] as const) {
      expect(noticeForActionResult("checkin_create", { ok: false, error }), error).toEqual(EXPECTED.checkin_create[error]);
    }
  });
});
