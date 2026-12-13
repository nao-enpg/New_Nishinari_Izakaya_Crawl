// 操作と失敗の種類から、画面の下の帯の知らせを決める（app/lib/action-notice.ts。specs/007-error-notices の data-model.md の 2、
// research.md R-02 のテーブル・S-03、tasks.md T005）。すべての組（ActionOperation × ActionFailure）を確かめる。
import { describe, expect, it } from "vitest";

import type { ActionFailure } from "../app/lib/action-failure";
import { noticeForActionResult, noticeKeyFor, type ActionOperation, type NoticeSpec } from "../app/lib/action-notice";

const OPERATIONS: ActionOperation[] = [
  "favorite_add",
  "favorite_remove",
  "profile_inline",
  "reorder",
  "plan_create",
  "plan_update",
  "plan_destroy",
  "plan_item_destroy",
  "map_load",
  "login",
];
const FAILURES: ActionFailure[] = ["validation", "unauthenticated", "not_found", "conflict", "invalid", "network", "server"];

const NETWORK: NoticeSpec = { type: "danger", key: "action_network_failure" };
const SERVER: NoticeSpec = { type: "danger", key: "action_server_failure" };
const SESSION_EXPIRED: NoticeSpec = { type: "alert", key: "session_expired", login: true };
const MAP: NoticeSpec = { type: "danger", key: "map_load_failure" };

/** research.md R-02 のテーブル（「―」は null。帯を出さない） */
const EXPECTED: Record<ActionOperation, Record<ActionFailure, NoticeSpec | null>> = {
  favorite_add: {
    validation: null,
    unauthenticated: SESSION_EXPIRED,
    not_found: null,
    invalid: null,
    conflict: null,
    network: NETWORK,
    server: SERVER,
  },
  favorite_remove: {
    validation: null,
    unauthenticated: SESSION_EXPIRED,
    not_found: { type: "danger", key: "favorites_not_found" },
    invalid: { type: "danger", key: "favorites_not_found" },
    conflict: null,
    network: NETWORK,
    server: SERVER,
  },
  profile_inline: {
    validation: null,
    unauthenticated: SESSION_EXPIRED,
    not_found: null,
    invalid: null,
    conflict: null,
    network: NETWORK,
    server: SERVER,
  },
  reorder: {
    validation: null,
    unauthenticated: SESSION_EXPIRED,
    not_found: { type: "danger", key: "plans_reorder_danger" },
    invalid: { type: "danger", key: "plans_reorder_danger" },
    conflict: { type: "notice", key: "plans_reorder_conflict" },
    network: NETWORK,
    server: SERVER,
  },
  plan_create: { validation: null, unauthenticated: null, not_found: null, invalid: null, conflict: null, network: NETWORK, server: SERVER },
  plan_update: { validation: null, unauthenticated: null, not_found: null, invalid: null, conflict: null, network: NETWORK, server: SERVER },
  plan_destroy: { validation: null, unauthenticated: null, not_found: null, invalid: null, conflict: null, network: NETWORK, server: SERVER },
  plan_item_destroy: {
    validation: null,
    unauthenticated: null,
    not_found: null,
    invalid: null,
    conflict: null,
    network: NETWORK,
    server: SERVER,
  },
  map_load: { validation: null, unauthenticated: null, not_found: null, invalid: null, conflict: null, network: MAP, server: MAP },
  login: { validation: null, unauthenticated: null, not_found: null, invalid: null, conflict: null, network: NETWORK, server: SERVER },
};

describe("noticeKeyFor（R-02 のテーブルのすべての組）", () => {
  const cases = OPERATIONS.flatMap((operation) => FAILURES.map((failure) => [operation, failure] as const));

  it("組の数は 10 × 7", () => {
    expect(cases).toHaveLength(70);
  });

  it.each(cases)("%s × %s", (operation, failure) => {
    expect(noticeKeyFor(operation, failure)).toEqual(EXPECTED[operation][failure]);
  });
});

describe("決まり（FR-004・S-03）", () => {
  it.each(OPERATIONS)("%s: not_found と invalid は同じ値（無い・他人の・形が合わないを区別しない）", (operation) => {
    expect(noticeKeyFor(operation, "invalid")).toEqual(noticeKeyFor(operation, "not_found"));
  });

  it.each(OPERATIONS)("%s: validation は帯に出さない（欄の下に出す）", (operation) => {
    expect(noticeKeyFor(operation, "validation")).toBeNull();
  });

  it.each(["plan_create", "plan_update", "plan_destroy", "plan_item_destroy"] as const)(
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

  it("成功・422・見つからない解除の値・値が無いときは null", () => {
    expect(noticeForActionResult("reorder", { ok: true })).toBeNull();
    expect(noticeForActionResult("profile_inline", { ok: true })).toBeNull();
    expect(noticeForActionResult("profile_inline", { error: "invalid_name", reason: "blank", name: "" })).toBeNull();
    expect(noticeForActionResult("favorite_add", { favoriteId: 5 })).toBeNull();
    expect(noticeForActionResult("favorite_remove", { favoriteId: null, notFound: true })).toBeNull();
    for (const value of [undefined, null, "network", 1]) expect(noticeForActionResult("plan_create", value)).toBeNull();
  });
});
