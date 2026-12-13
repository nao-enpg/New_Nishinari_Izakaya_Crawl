// 名前の入力欄（app/components/profile-name-form.tsx）の欄の下の理由と決まりの説明（specs/007-error-notices の research.md R-06・R-09、
// contracts/screens.md の 3・4、data-model.md の 3、tasks.md T022）。workerd には DOM が無いので、サーバーの描画（動き出す前）で確かめる。
// 送った結果が届いたときに欄へ focus() することと、動き出した後の残りの文字数は E2E（e2e/error-notices.spec.ts）で確かめる
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider, type FetcherWithComponents } from "react-router";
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
    // フォームの上の知らせ（F7 の前の「プロフィールの更新に失敗しました」。キーは消した）は出さない
    expect(html).not.toContain("role=");
  });

  it("英語の画面は英語の理由と説明", () => {
    const html = render("/profile?locale=en", <ProfileNameForm defaultName="" reason="blank" />);
    expect(html).toContain(messages.en.field_errors.name_blank);
    expect(html).toContain(messages.en.profiles.name_hint);
  });
});

// 送っている間の「更新」（その場の編集。specs/007-error-notices の spec.md の US4 のシナリオ 2、tasks.md T050。2026-12-13 Nao の決定）:
// disabled にせず aria-disabled="true"（見た目と読み上げは押せない形。フォーカスは押したボタンに残る）。送っている間の押しは送らない（submit を止める）。
// 動き出す前の HTML（JavaScript が無いとき）は今のまま（disabled も aria-disabled も無い）
describe("送っている間の「更新」（F7 の T050）", () => {
  /** その場の編集の fetcher の代わり。Form に渡された props（onSubmit）を取っておく */
  function fakeFetcher(state: "idle" | "submitting" | "loading") {
    const captured: { onSubmit?: React.ComponentProps<"form">["onSubmit"] } = {};
    const Form = (props: React.ComponentProps<"form">) => {
      captured.onSubmit = props.onSubmit;
      return (
        <form method={props.method} action={props.action} className={props.className}>
          {props.children}
        </form>
      );
    };
    const fetcher = { Form, state } as unknown as Pick<FetcherWithComponents<unknown>, "Form" | "state">;
    return { fetcher, captured };
  }

  function submitButtonTag(html: string): string {
    return /<button[^>]*type="submit"[^>]*>/.exec(html)![0];
  }

  /** 送信の出来事の代わり（preventDefault を呼んだかを見る） */
  function fakeSubmitEvent(): { defaultPrevented: boolean; preventDefault: () => void } {
    const event = {
      defaultPrevented: false,
      preventDefault: () => {
        event.defaultPrevented = true;
      },
    };
    return event;
  }

  it.each(["submitting", "loading"] as const)("%s: ボタンは aria-disabled=\"true\"（disabled にしない）。押せない見た目（aria-disabled の形）", (state) => {
    const { fetcher } = fakeFetcher(state);
    const button = submitButtonTag(render("/profile?locale=ja", <ProfileNameForm defaultName="合成の名前" fetcher={fetcher} />));
    expect(attr(button, "aria-disabled")).toBe("true");
    expect(button).not.toMatch(/\sdisabled=""/);
    expect(attr(button, "class")).toContain("aria-disabled:opacity-50");
  });

  it("送っている間の押しは送らない（submit を止める）", () => {
    const { fetcher, captured } = fakeFetcher("submitting");
    render("/profile?locale=ja", <ProfileNameForm defaultName="合成の名前" fetcher={fetcher} />);
    const event = fakeSubmitEvent();
    captured.onSubmit?.(event as unknown as Parameters<NonNullable<React.ComponentProps<"form">["onSubmit"]>>[0]);
    expect(event.defaultPrevented).toBe(true);
  });

  it("送っていないとき: aria-disabled も disabled も無く、押しは止めない", () => {
    const { fetcher, captured } = fakeFetcher("idle");
    const button = submitButtonTag(render("/profile?locale=ja", <ProfileNameForm defaultName="合成の名前" fetcher={fetcher} />));
    expect(attr(button, "aria-disabled")).toBeNull();
    expect(button).not.toMatch(/\sdisabled=""/);
    const event = fakeSubmitEvent();
    captured.onSubmit?.(event as unknown as Parameters<NonNullable<React.ComponentProps<"form">["onSubmit"]>>[0]);
    expect(event.defaultPrevented).toBe(false);
  });

  it("名前の編集の画面（ふつうの POST）: aria-disabled も disabled も無い", () => {
    const button = submitButtonTag(render("/profile/edit?locale=ja", <ProfileNameForm defaultName="合成の名前" />));
    expect(attr(button, "aria-disabled")).toBeNull();
    expect(button).not.toMatch(/\sdisabled=""/);
  });
});
