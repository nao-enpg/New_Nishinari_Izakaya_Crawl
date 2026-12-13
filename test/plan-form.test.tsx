// 旅程表の作成と編集のフォーム（app/components/plan-form.tsx）の欄の下の理由と残りの文字数（specs/007-error-notices の research.md R-06・R-09、
// contracts/screens.md の 3・4、data-model.md の 3、tasks.md T023）。workerd には DOM が無いので、サーバーの描画（動き出す前）で確かめる。
// 送った結果が届いたときに欄へ focus() することと、動き出した後の残りの文字数は E2E（e2e/error-notices.spec.ts）で確かめる。
// 部品が <Form> を使うので、データの経路（createMemoryRouter）の中で描く（test/izakayas-page.test.tsx に倣う）
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { PlanForm, planFormReasons, type PlanFormProps } from "../app/components/plan-form";
import { messages } from "../app/i18n";
import { fillMessage } from "../app/i18n/fill";
import { noticeForActionResult } from "../app/lib/action-notice";
import type { PlanFormReason } from "../app/lib/plans/rules";

function render(url: string, props: Partial<PlanFormProps> & { reasons?: PlanFormReason[] }): string {
  const all: PlanFormProps = {
    action: "/plans?locale=ja",
    operation: "plan_create",
    defaultValues: { name: "合成の旅程", isPublic: true, description: "合成の説明" },
    submitLabel: "作成",
    backLabel: "戻る",
    ...props,
  };
  const router = createMemoryRouter([{ path: "*", Component: () => <PlanForm {...all} /> }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

/** name の欄の開始タグ（input か textarea） */
function field(html: string, name: string): string {
  return new RegExp(`<(?:input|textarea)[^>]*name="${name.replace(/[[\]]/g, "\\$&")}"[^>]*>`).exec(html)![0];
}

function attr(tag: string, name: string): string | null {
  return new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
}

/** id の要素の中身（p の中） */
function textOf(html: string, id: string): string {
  return new RegExp(`<p id="${id.replace(/[:]/g, "\\$&")}"[^>]*>(.*?)</p>`).exec(html)?.[1] ?? "";
}

const T = messages.ja;

describe("理由が無いとき（作成の初め・編集の初め）", () => {
  it("欄に aria-invalid と autofocus を付けない。aria-describedby は決まりの説明だけ。理由の文は無い", () => {
    const html = render("/plans/new?locale=ja", { defaultValues: { name: "", isPublic: false, description: "" } });
    for (const name of ["plan[name]", "plan[description]"]) {
      const tag = field(html, name);
      expect(attr(tag, "aria-invalid"), name).toBeNull();
      expect(tag, name).not.toContain("autofocus");
      expect(attr(tag, "aria-describedby")!.split(" "), name).toHaveLength(1);
    }
    expect(textOf(html, attr(field(html, "plan[name]"), "aria-describedby")!)).toBe(T.plans.form.name_hint);
    expect(textOf(html, attr(field(html, "plan[description]"), "aria-describedby")!)).toBe(T.plans.form.description_hint);
    expect(html).not.toContain(T.field_errors.plan_name_blank);
  });

  it("フォームの上の知らせ（role）は無い。maxlength を付けない", () => {
    const html = render("/plans/new?locale=ja", {});
    expect(html).not.toContain("role=");
    expect(html).not.toContain("maxlength");
  });

  it("欄がヘッダーに隠れないように scroll-margin-top を付ける", () => {
    const html = render("/plans/new?locale=ja", {});
    expect(attr(field(html, "plan[name]"), "class")).toMatch(/\bscroll-mt-/);
    expect(attr(field(html, "plan[description]"), "class")).toMatch(/\bscroll-mt-/);
  });
});

describe("理由があるとき（422。欄の下の理由。Q2）", () => {
  it("旅程タイトルが空・説明が 501 文字: 両方の欄の下に理由、両方に aria-invalid。aria-describedby は理由 → 決まりの説明の順。autofocus は旅程タイトル", () => {
    const html = render("/plans?locale=ja", { reasons: ["blank", "description_too_long"] });
    const name = field(html, "plan[name]");
    const description = field(html, "plan[description]");
    expect(attr(name, "aria-invalid")).toBe("true");
    expect(attr(description, "aria-invalid")).toBe("true");
    expect(name).toContain('autofocus=""');
    expect(description).not.toContain("autofocus");

    const [nameError, nameHint] = attr(name, "aria-describedby")!.split(" ") as [string, string];
    expect(textOf(html, nameError)).toContain(T.field_errors.plan_name_blank);
    expect(textOf(html, nameHint)).toBe(T.plans.form.name_hint);
    const [descriptionError, descriptionHint] = attr(description, "aria-describedby")!.split(" ") as [string, string];
    expect(textOf(html, descriptionError)).toContain(fillMessage(T.field_errors.plan_description_too_long, { max: 500 }));
    expect(textOf(html, descriptionHint)).toBe(T.plans.form.description_hint);

    // フォームの上の知らせは出さない（role も、今の「作成できませんでした」も無い）
    expect(html).not.toContain("role=");
  });

  it("旅程タイトルが 51 文字: 旅程タイトルの欄の下に上限の数つきの理由。説明の欄は誤りにしない", () => {
    const html = render("/plans?locale=ja", { reasons: ["name_too_long"] });
    const name = field(html, "plan[name]");
    expect(textOf(html, attr(name, "aria-describedby")!.split(" ")[0]!)).toContain(fillMessage(T.field_errors.plan_name_too_long, { max: 50 }));
    expect(attr(field(html, "plan[description]"), "aria-invalid")).toBeNull();
  });

  it("説明だけが誤り: autofocus は説明の欄（最初の誤りの欄）", () => {
    const html = render("/plans/1?locale=ja", { reasons: ["description_too_long"], multiline: true });
    expect(field(html, "plan[name]")).not.toContain("autofocus");
    const description = field(html, "plan[description]");
    expect(description).toMatch(/^<textarea/);
    expect(description).toContain('autofocus=""');
  });

  it("入れた値（公開の印を含む）が欄に残る", () => {
    const html = render("/plans?locale=ja", { reasons: ["blank"], defaultValues: { name: "", isPublic: true, description: "合成の説明の値" } });
    expect(html).toContain("合成の説明の値");
    expect(/<input[^>]*name="plan\[public\]"[^>]*>/.exec(html)![0]).toContain("checked");
  });

  it("英語の画面は英語の理由", () => {
    const html = render("/plans?locale=en", { reasons: ["blank"] });
    expect(html).toContain(messages.en.field_errors.plan_name_blank);
  });
});

// 送り方（specs/007-error-notices の research.md S-04 の A・R-03、data-model.md の 7、tasks.md T032）。
// 動き出す前（JavaScript が無い）は、今のふつうのフォームの POST（送り先は呼ぶ側の action）。動き出した後は fetcher で送り、
// 成功の 303 には移り、422 は欄の下、通信・サーバーの失敗（clientAction の { ok: false, error }）は画面の下の帯に出す（入れた値は欄に残る）。
// workerd には DOM が無いので、動き出した後の送信とフォーカスは E2E で確かめ、ここでは動き出す前の描画と、帯の知らせを決める純粋な関数を確かめる
describe("送り方（F7 の S-04）", () => {
  it("動き出す前は、送り先へのふつうの POST のフォーム（JavaScript が無くても送れる）", () => {
    const html = render("/plans/new?locale=ja", { action: "/plans?locale=en" });
    const form = /<form[^>]*>/.exec(html)![0];
    expect(attr(form, "method")).toBe("post");
    expect(attr(form, "action")).toBe("/plans?locale=en");
    // 送信のボタンは動き出す前も押せる（disabled にしない）
    expect(/<button[^>]*type="submit"[^>]*>/.exec(html)![0]).not.toMatch(/\sdisabled=""/);
  });

  it.each(["plan_create", "plan_update"] as const)("%s: 通信・サーバーの失敗の値は、帯の知らせ（通信・サーバーの文。赤）", (operation) => {
    expect(noticeForActionResult(operation, { ok: false, error: "network" })).toEqual({ type: "danger", key: "action_network_failure" });
    expect(noticeForActionResult(operation, { ok: false, error: "server" })).toEqual({ type: "danger", key: "action_server_failure" });
  });

  it.each(["plan_create", "plan_update"] as const)("%s: 422・成功・送る前の値は、帯に出さない（422 は欄の下）", (operation) => {
    expect(noticeForActionResult(operation, { failure: "validation", values: { name: "", isPublic: false, description: "" }, reasons: ["blank"] })).toBeNull();
    expect(noticeForActionResult(operation, undefined)).toBeNull();
    expect(noticeForActionResult(operation, null)).toBeNull();
    expect(noticeForActionResult(operation, { ok: true })).toBeNull();
  });
});

// 送っている間の送信のボタン（specs/007-error-notices の spec.md の US4 のシナリオ 2、tasks.md T050。2026-12-13 Nao の決定）:
// disabled にせず aria-disabled="true"（見た目と読み上げは押せない形。フォーカスは押したボタンに残る）。送っている間の押しを送らないことは
// E2E（e2e/plans.spec.ts）で確かめる（fetcher は部品の中で作るので、ここでは送信の出来事を起こせない）
describe("送っている間の送信のボタン（F7 の T050）", () => {
  it("画面の送信の途中（navigation が submitting）: ボタンは aria-disabled=\"true\"（disabled にしない）。押せない見た目（aria-disabled の形）", async () => {
    const all: PlanFormProps = {
      action: "/plans?locale=ja",
      operation: "plan_create",
      defaultValues: { name: "合成の旅程", isPublic: false, description: "" },
      submitLabel: "作成",
      backLabel: "戻る",
    };
    // 終わらない action へ送り、送信の途中の状態で描く
    const router = createMemoryRouter([{ path: "*", Component: () => <PlanForm {...all} />, action: () => new Promise<never>(() => {}) }], {
      initialEntries: ["/plans/new?locale=ja"],
    });
    void router.navigate("/plans?locale=ja", { formMethod: "post", formData: new FormData() });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(router.state.navigation.state).toBe("submitting");
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    const button = /<button[^>]*type="submit"[^>]*>/.exec(html)![0];
    expect(attr(button, "aria-disabled")).toBe("true");
    expect(button).not.toMatch(/\sdisabled=""/);
    expect(attr(button, "class")).toContain("aria-disabled:opacity-50");
  });

  it("送っていないとき: aria-disabled も disabled も無い（動き出す前の HTML は今のまま）", () => {
    const button = /<button[^>]*type="submit"[^>]*>/.exec(render("/plans/new?locale=ja", {}))![0];
    expect(attr(button, "aria-disabled")).toBeNull();
    expect(button).not.toMatch(/\sdisabled=""/);
  });
});

// 欄の下に出す理由の決め方（planFormReasons。specs/007-error-notices の contracts/screens.md の 3・5、T056 のレビューで直した）:
// 欄の下の理由は、最後の 422 の結果だけを映す。送り始めたら前の理由は消し（今の値が通るかはまだ分からない）、
// 422 でない結果（通信・サーバーの失敗の { ok: false, error }）では理由を出さない（前の 422 の理由も、呼ぶ側が渡した理由にも戻さない）。
// 一度も fetcher で送っていない（JavaScript が無いときの 422 の画面）ときだけ、呼ぶ側が渡した理由を出す。マイページの名前のその場の編集と同じ決まり
describe("欄の下に出す理由（planFormReasons。T056）", () => {
  const INITIAL: PlanFormReason[] = ["blank"];
  const VALIDATION = { failure: "validation", values: { name: "", isPublic: false, description: "" }, reasons: ["description_too_long"] };

  it("まだ送っていない: 呼ぶ側が渡した理由（JavaScript が無いときの 422 の画面）", () => {
    expect(planFormReasons("idle", undefined, INITIAL)).toEqual(["blank"]);
    expect(planFormReasons("idle", undefined, [])).toEqual([]);
  });

  it("422 の結果: その理由", () => {
    expect(planFormReasons("idle", VALIDATION, INITIAL)).toEqual(["description_too_long"]);
  });

  it.each([
    { ok: false, error: "network" },
    { ok: false, error: "server" },
  ] as const)("422 でない結果 %j: 理由を出さない（呼ぶ側が渡した理由に戻さない）", (result) => {
    expect(planFormReasons("idle", result, INITIAL)).toEqual([]);
  });

  it.each(["submitting", "loading"] as const)("%s（送っている間）: 前の 422 の理由も、呼ぶ側が渡した理由も出さない", (state) => {
    expect(planFormReasons(state, VALIDATION, INITIAL)).toEqual([]);
    expect(planFormReasons(state, undefined, INITIAL)).toEqual([]);
  });
});
