// 並べ替えの送信の後に、詳細と root の loader を呼び直さない条件のテスト（app/routes/plan.tsx と app/root.tsx の shouldRevalidate。
// specs/005-plans の research.md R-06、contracts/http.md の「並べ替え」、tasks.md T036）。
// 呼び直さない（false）のは、formMethod が PATCH で formAction が /izakaya_plans/<番号>/reorder（?locale=… つきも）のときだけ。
// 店を外す（DELETE /izakaya_plans/<番号>。外した後の転送を含む）・店の追加（POST /izakaya_plans）・送信なしの revalidate()・同じ URL は、defaultShouldRevalidate のまま。
// root の /favorites の決まり（F4）は変えない。
import type { ShouldRevalidateFunctionArgs } from "react-router";
import { describe, expect, it } from "vitest";

import { shouldRevalidate as rootShouldRevalidate } from "../app/root";
import { shouldRevalidate as planShouldRevalidate } from "../app/routes/plan";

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
    ["/izakaya_plans?locale=ja", "POST"],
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
