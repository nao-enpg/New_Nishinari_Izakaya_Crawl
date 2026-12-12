// 名前の入力欄（app/components/profile-name-form.tsx）の欄の下の理由と決まりの説明（specs/007-error-notices の research.md R-06・R-09、
// contracts/screens.md の 3・4、data-model.md の 3、tasks.md T022）。workerd には DOM が無いので、サーバーの描画（動き出す前）で確かめる。
// 送った結果が届いたときに欄へ focus() することと、動き出した後の残りの文字数は E2E（e2e/error-notices.spec.ts）で確かめる
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { ProfileNameForm } from "../app/components/profile-name-form";
import { messages } from "../app/i18n";
import { fillMessage } from "../app/i18n/fill";

function render(url: string, node: React.ReactNode): string {
  const router = createMemoryRouter([{ path: "*", Component: () => node }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

function nameInput(html: string): string {
  return /<input[^>]*name="user\[name\]"[^>]*>/.exec(html)![0];
}

function attr(tag: string, name: string): string | null {
  return new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
}

function textOf(html: string, id: string): string {
  return new RegExp(`<p id="${id.replace(/[:]/g, "\\$&")}"[^>]*>(.*?)</p>`).exec(html)?.[1] ?? "";
}

describe("ProfileNameForm", () => {
  it("理由が無いとき: 欄の下に決まりの説明（profiles.name_hint）。aria-describedby はそれだけ。aria-invalid と理由は無い", () => {
    const html = render("/profile/edit?locale=ja", <ProfileNameForm defaultName="合成の名前" />);
    const input = nameInput(html);
    expect(attr(input, "aria-invalid")).toBeNull();
    const ids = attr(input, "aria-describedby")!.split(" ");
    expect(ids).toHaveLength(1);
    expect(textOf(html, ids[0]!)).toBe(messages.ja.profiles.name_hint);
    expect(input).not.toContain("maxlength");
    expect(attr(input, "class")).toMatch(/\bscroll-mt-/);
    expect(html).not.toContain("role=");
  });

  it.each([
    ["blank", messages.ja.field_errors.name_blank],
    ["too_long", fillMessage(messages.ja.field_errors.name_too_long, { max: 50 })],
  ] as const)("理由 %s: 欄の下に理由、aria-invalid、aria-describedby は理由 → 決まりの説明の順。autofocus。入れた値が残る", (reason, text) => {
    const html = render("/profile?locale=ja", <ProfileNameForm defaultName="合成の入れた値" reason={reason} />);
    const input = nameInput(html);
    expect(attr(input, "aria-invalid")).toBe("true");
    expect(input).toContain('autofocus=""');
    expect(attr(input, "value")).toBe("合成の入れた値");
    const [errorId, hintId] = attr(input, "aria-describedby")!.split(" ") as [string, string];
    expect(textOf(html, errorId)).toContain(text);
    expect(textOf(html, hintId)).toBe(messages.ja.profiles.name_hint);
    // フォームの上の知らせ（今の「プロフィールの更新に失敗しました」）は出さない
    expect(html).not.toContain("role=");
  });

  it("英語の画面は英語の理由と説明", () => {
    const html = render("/profile?locale=en", <ProfileNameForm defaultName="" reason="blank" />);
    expect(html).toContain(messages.en.field_errors.name_blank);
    expect(html).toContain(messages.en.profiles.name_hint);
  });
});
