// 旅程表の作成と編集のフォーム（app/components/plan-form.tsx）の欄の下の理由と残りの文字数（specs/007-error-notices の research.md R-06・R-09、
// contracts/screens.md の 3・4、data-model.md の 3、tasks.md T023）。workerd には DOM が無いので、サーバーの描画（動き出す前）で確かめる。
// 送った結果が届いたときに欄へ focus() することと、動き出した後の残りの文字数は E2E（e2e/error-notices.spec.ts）で確かめる。
// 部品が <Form> を使うので、データの経路（createMemoryRouter）の中で描く（test/izakayas-page.test.tsx に倣う）
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { PlanForm, type PlanFormProps } from "../app/components/plan-form";
import { messages } from "../app/i18n";
import { fillMessage } from "../app/i18n/fill";
import type { PlanFormReason } from "../app/lib/plans/rules";

function render(url: string, props: Partial<PlanFormProps> & { reasons?: PlanFormReason[] }): string {
  const all: PlanFormProps = {
    action: "/plans?locale=ja",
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
