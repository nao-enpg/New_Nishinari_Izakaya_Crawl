// 並べ替えの送信の後に、詳細と root の loader を呼び直さない条件のテスト（app/routes/plan.tsx と app/root.tsx の shouldRevalidate。
// specs/005-plans の research.md R-06、contracts/http.md の「並べ替え」、tasks.md T036）。
// 呼び直さない（false）のは、formMethod が PATCH で formAction が /izakaya_plans/<番号>/reorder（?locale=… つきも）のときだけ。
// 店を外す（DELETE /izakaya_plans/<番号>。外した後の転送を含む）・送信なしの revalidate()・同じ URL は、defaultShouldRevalidate のまま。
// 店の追加（POST /izakaya_plans）の後は、root と居酒屋一覧は読み直さない（F14）。
// root の /favorites の決まり（F4）は変えない。
import type { ShouldRevalidateFunctionArgs } from "react-router";
import { describe, expect, it } from "vitest";

import { shouldRevalidate as rootShouldRevalidate } from "../app/root";
import { shouldRevalidate as listShouldRevalidate } from "../app/routes/izakayas";
import { shouldRevalidate as planShouldRevalidate } from "../app/routes/plan";
import { shouldRevalidate as planEditShouldRevalidate } from "../app/routes/plan-edit";
import { shouldRevalidate as planNewShouldRevalidate } from "../app/routes/plan-new";
import { shouldRevalidate as plansShouldRevalidate } from "../app/routes/plans";

const ORIGIN = "https://example.com";

function args(overrides: Partial<ShouldRevalidateFunctionArgs> & { current?: string; next?: string } = {}): ShouldRevalidateFunctionArgs {
  const { current = "/plans/3?locale=ja", next = "/plans/3?locale=ja", ...rest } = overrides;
  return {
    currentUrl: new URL(current, ORIGIN),
    nextUrl: new URL(next, ORIGIN),
    currentParams: { id: "3" },
    nextParams: { id: "3" },
    defaultShouldRevalidate: true,
    ...rest,
  } as ShouldRevalidateFunctionArgs;
}

const targets = [
  ["詳細（plan.tsx）", planShouldRevalidate],
  ["root", rootShouldRevalidate],
] as const;

describe.each(targets)("%s の shouldRevalidate", (_name, shouldRevalidate) => {
  it.each([
    "/izakaya_plans/5/reorder?locale=ja",
    "/izakaya_plans/5/reorder?locale=en",
    "/izakaya_plans/5/reorder",
    "/izakaya_plans/123456789/reorder?locale=ja",
  ])("PATCH で formAction が %s のときは、defaultShouldRevalidate が真でも偽でも false", (formAction) => {
    expect(shouldRevalidate(args({ formAction, formMethod: "PATCH", defaultShouldRevalidate: true }))).toBe(false);
    expect(shouldRevalidate(args({ formAction, formMethod: "PATCH", defaultShouldRevalidate: false }))).toBe(false);
  });

  it("formMethod は大文字小文字を問わない", () => {
    expect(shouldRevalidate(args({ formAction: "/izakaya_plans/5/reorder?locale=ja", formMethod: "patch" as "PATCH" }))).toBe(false);
  });

  it.each([
    ["/izakaya_plans/5?locale=ja", "DELETE"],
    ["/izakaya_plans/5", "DELETE"],
    ["/izakaya_plans/5/reorder?locale=ja", "POST"],
    ["/izakaya_plans/5/reorder?locale=ja", "DELETE"],
    ["/izakaya_plans/5/reorder?locale=ja", "PUT"],
    ["/izakaya_plans/abc/reorder?locale=ja", "PATCH"],
    ["/izakaya_plans/0/reorder?locale=ja", "PATCH"],
    ["/izakaya_plans/5/reorderx?locale=ja", "PATCH"],
    ["/izakaya_plans/5/reorder/x?locale=ja", "PATCH"],
    ["/x/izakaya_plans/5/reorder?locale=ja", "PATCH"],
    ["/plans/3?locale=ja", "PATCH"],
    ["/profile?locale=ja", "POST"],
  ] as const)("formAction が %s（%s）のときは、defaultShouldRevalidate のまま", (formAction, formMethod) => {
    expect(shouldRevalidate(args({ formAction, formMethod, defaultShouldRevalidate: true }))).toBe(true);
    expect(shouldRevalidate(args({ formAction, formMethod, defaultShouldRevalidate: false }))).toBe(false);
  });

  it("送信なし（revalidate()。409 のときの読み直し）は、同じ URL でも defaultShouldRevalidate のまま", () => {
    expect(shouldRevalidate(args({ defaultShouldRevalidate: true }))).toBe(true);
    expect(shouldRevalidate(args({ defaultShouldRevalidate: false }))).toBe(false);
  });

  it("店を外す（DELETE）の後の転送（formAction は外す要求のまま、移り先は詳細）でも、defaultShouldRevalidate のまま", () => {
    expect(
      shouldRevalidate(args({ current: "/plans/3?locale=ja", next: "/plans/3?locale=ja", formAction: "/izakaya_plans/5?locale=ja", formMethod: "DELETE" })),
    ).toBe(true);
  });
});

// 店の追加（POST /izakaya_plans）の後は、root と居酒屋一覧を読み直さない（specs/014-in-page-actions の research.md R-04）。
// 足した結果で変わる値が無いため（Workers の要求・CPU と、一覧の写真の部品の作り直しを増やさない）。詳細は今のまま
describe("店の追加（POST /izakaya_plans）の後（F14）", () => {
  it.each(["/izakaya_plans?locale=ja", "/izakaya_plans?locale=en", "/izakaya_plans"])("formAction が %s なら root と一覧は false", (formAction) => {
    for (const shouldRevalidate of [rootShouldRevalidate, listShouldRevalidate]) {
      expect(shouldRevalidate(args({ formAction, formMethod: "POST", defaultShouldRevalidate: true, current: "/izakayas?locale=ja", next: "/izakayas?locale=ja" }))).toBe(false);
    }
  });

  it("方法が POST でない・経路が /izakaya_plans でない（/izakaya_plans/5 など）ときは今のまま", () => {
    for (const [formAction, formMethod] of [
      ["/izakaya_plans?locale=ja", "DELETE"],
      ["/izakaya_plans/5?locale=ja", "POST"],
      ["/izakaya_plansx?locale=ja", "POST"],
    ] as const) {
      expect(rootShouldRevalidate(args({ formAction, formMethod, defaultShouldRevalidate: true }))).toBe(true);
    }
  });

  it("詳細（plan.tsx）は今のまま（defaultShouldRevalidate）", () => {
    expect(planShouldRevalidate(args({ formAction: "/izakaya_plans?locale=ja", formMethod: "POST", defaultShouldRevalidate: true }))).toBe(true);
  });
});

describe("root は、F4 の /favorites の決まりを残す", () => {
  it.each([
    ["/favorites?izakaya_id=2&locale=ja", "POST"],
    ["/favorites/5?locale=en", "DELETE"],
  ] as const)("formAction が %s（%s）のときは false", (formAction, formMethod) => {
    expect(rootShouldRevalidate(args({ formAction, formMethod, defaultShouldRevalidate: true }))).toBe(false);
  });
});

describe("詳細は、/favorites の送信の後は defaultShouldRevalidate のまま（詳細は /favorites と関わらない）", () => {
  it("formAction が /favorites でも、詳細の決まりは defaultShouldRevalidate", () => {
    expect(planShouldRevalidate(args({ formAction: "/favorites/5?locale=ja", formMethod: "DELETE", defaultShouldRevalidate: true }))).toBe(true);
  });
});

// 送った結果が通信・サーバー・ログインの失敗の値なら、送った経路と root の loader を読み直さない（specs/007-error-notices の research.md R-03、
// data-model.md の 1・7、tasks.md T031）。電波が無いと読み直しも失敗し、画面がエラーページに替わるため。
// 経路: root、作成の画面（plan-new。送り先は /plans）、編集の画面（plan-edit。送り先は /plans/<番号>）、旅程表一覧（plans。削除の後）、
// 詳細（plan。店を外す）。成功・422 の値と送信なしは、今の値（defaultShouldRevalidate、詳細は並べ替えの決まりのまま）
describe("失敗の値の後は読み直さない（F7）", () => {
  const FAILURES = [
    { ok: false, error: "network" },
    { ok: false, error: "server" },
    { favoriteId: null, error: "unauthenticated" },
    { error: "unauthenticated" },
    { ok: false, error: "unauthenticated" },
  ] as const;
  const OTHERS = [
    undefined,
    null,
    { ok: true },
    { failure: "validation", values: { name: "", isPublic: false, description: "" }, reasons: ["blank"] },
    { ok: false, error: "conflict" },
    // { ok: false, error: "not_found" } は、F14 から旅程表一覧と詳細では読み直す（下の「「すでに無い」の後は読み直す」）
  ] as const;
  // 送信の形（作成・編集・削除・店を外す）
  const SUBMISSIONS = [
    { current: "/plans/new?locale=ja", formAction: "/plans?locale=ja", formMethod: "POST" },
    { current: "/plans/3/edit?locale=ja", formAction: "/plans/3?locale=ja", formMethod: "POST" },
    { current: "/plans?locale=ja", formAction: "/plans/3?locale=ja", formMethod: "DELETE" },
    { current: "/plans/3?locale=ja", formAction: "/izakaya_plans/5?locale=ja", formMethod: "DELETE" },
  ] as const;

  const routes = [
    ["root", rootShouldRevalidate],
    ["作成の画面（plan-new.tsx）", planNewShouldRevalidate],
    ["編集の画面（plan-edit.tsx）", planEditShouldRevalidate],
    ["旅程表一覧（plans.tsx）", plansShouldRevalidate],
    ["詳細（plan.tsx）", planShouldRevalidate],
  ] as const;

  describe.each(routes)("%s", (_name, shouldRevalidate) => {
    it.each(FAILURES)("actionResult が %j のときは、defaultShouldRevalidate が真でも false", (actionResult) => {
      for (const submission of SUBMISSIONS) {
        const { current, ...rest } = submission;
        expect(shouldRevalidate(args({ current, next: current, ...rest, actionResult, defaultShouldRevalidate: true })), current).toBe(false);
      }
    });

    it.each(OTHERS)("actionResult が %j のときは、defaultShouldRevalidate のまま", (actionResult) => {
      for (const submission of SUBMISSIONS) {
        const { current, ...rest } = submission;
        expect(shouldRevalidate(args({ current, next: current, ...rest, actionResult, defaultShouldRevalidate: true })), current).toBe(true);
        expect(shouldRevalidate(args({ current, next: current, ...rest, actionResult, defaultShouldRevalidate: false })), current).toBe(false);
      }
    });
  });
});

// 画面を移らない削除で「すでに無い」（404 の { ok: false, error: "not_found" }）のときは、詳細と旅程表一覧を読み直す（F14。specs/014-in-page-actions の research.md R-04）。
// React Router は 4xx の action の後は既定で読み直さない（defaultShouldRevalidate が偽）ので、ほかの画面で消えたものを画面から外すため
describe("「すでに無い」の後は読み直す（F14）", () => {
  it.each([
    ["詳細（plan.tsx。店を外す）", planShouldRevalidate, "/izakaya_plans/5?locale=ja"],
    ["旅程表一覧（plans.tsx。旅程表の削除）", plansShouldRevalidate, "/plans/3?locale=ja"],
  ] as const)("%s: defaultShouldRevalidate が偽でも true", (_name, shouldRevalidate, formAction) => {
    expect(
      shouldRevalidate(args({ formAction, formMethod: "DELETE", actionResult: { ok: false, error: "not_found" }, defaultShouldRevalidate: false })),
    ).toBe(true);
  });

  it("並べ替えの 404（{ ok: false, error: not_found }）は、今のまま詳細を読み直さない", () => {
    expect(
      planShouldRevalidate(
        args({ formAction: "/izakaya_plans/5/reorder?locale=ja", formMethod: "PATCH", actionResult: { ok: false, error: "not_found" }, defaultShouldRevalidate: false }),
      ),
    ).toBe(false);
  });

  it("ほかの失敗の値・成功は今のまま", () => {
    expect(planShouldRevalidate(args({ formAction: "/izakaya_plans/5?locale=ja", formMethod: "DELETE", actionResult: { ok: true }, defaultShouldRevalidate: false }))).toBe(false);
    expect(plansShouldRevalidate(args({ formAction: "/plans/3?locale=ja", formMethod: "DELETE", actionResult: { ok: false, error: "network" }, defaultShouldRevalidate: true }))).toBe(false);
  });
});
