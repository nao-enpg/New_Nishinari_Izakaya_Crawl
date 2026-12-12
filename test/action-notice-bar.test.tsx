// 画面の下の帯（app/components/action-notice-bar.tsx）と、その状態（app/lib/auth/client-flash.tsx の ActionNoticeProvider）。
// specs/007-error-notices の research.md R-01・R-05、contracts/screens.md の 2、data-model.md の 6、tasks.md T008。
// workerd には DOM が無いので、ここで確かめるのは、状態の移り変わり（純粋な関数）・サーバーの描画・閉じた後のフォーカスの移り先（偽の要素）。
// 押したときの動き・移動で消えること・帯の高さの空きは、E2E（e2e/ の帯を使うテスト）で確かめる。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { ActionNoticeBar, actionNoticeLoginHref } from "../app/components/action-notice-bar";
import { messages } from "../app/i18n";
import type { NoticeSpec } from "../app/lib/action-notice";
import {
  ActionNoticeContext,
  actionNoticeReducer,
  focusAfterClose,
  INITIAL_ACTION_NOTICE_STATE,
  type ActionNoticeState,
  type ActionNoticeValue,
} from "../app/lib/auth/client-flash";

const NETWORK: NoticeSpec = { type: "danger", key: "action_network_failure" };
const SESSION_EXPIRED: NoticeSpec = { type: "alert", key: "session_expired", login: true };

/** 偽の要素（focus と isConnected だけ） */
function fakeElement(isConnected: boolean) {
  return { isConnected, focus: vi.fn() } as unknown as HTMLElement & { focus: ReturnType<typeof vi.fn> };
}

describe("状態の移り変わり（actionNoticeReducer）", () => {
  it("初めは何も出していない", () => {
    expect(INITIAL_ACTION_NOTICE_STATE).toEqual({ notice: null, id: 0, returnFocusTo: null });
  });

  it("show で出る。番号が増え、そのときフォーカスのあった要素を覚える", () => {
    const button = fakeElement(true);
    const state = actionNoticeReducer(INITIAL_ACTION_NOTICE_STATE, { type: "show", notice: NETWORK, returnFocusTo: button });
    expect(state).toEqual({ notice: NETWORK, id: 1, returnFocusTo: button });
  });

  it("新しい show は前の知らせを置き換える（1つだけ）", () => {
    const first = actionNoticeReducer(INITIAL_ACTION_NOTICE_STATE, { type: "show", notice: NETWORK, returnFocusTo: null });
    const second = actionNoticeReducer(first, { type: "show", notice: SESSION_EXPIRED, returnFocusTo: null });
    expect(second.notice).toEqual(SESSION_EXPIRED);
    expect(second.id).toBe(2);
  });

  it("同じ知らせの show でも番号が替わる（key を替えて出し直し、読み上げ直す）", () => {
    const first = actionNoticeReducer(INITIAL_ACTION_NOTICE_STATE, { type: "show", notice: NETWORK, returnFocusTo: null });
    const second = actionNoticeReducer(first, { type: "show", notice: { ...NETWORK }, returnFocusTo: null });
    expect(second.notice).toEqual(first.notice);
    expect(second.id).not.toBe(first.id);
  });

  it("show は渡された値を写す（login は true のときだけ持つ）", () => {
    const state = actionNoticeReducer(INITIAL_ACTION_NOTICE_STATE, { type: "show", notice: NETWORK, returnFocusTo: null });
    expect(state.notice).not.toHaveProperty("login");
  });

  it("clear で消える（番号は残す。覚えた要素は捨てる）", () => {
    const shown = actionNoticeReducer(INITIAL_ACTION_NOTICE_STATE, { type: "show", notice: NETWORK, returnFocusTo: fakeElement(true) });
    expect(actionNoticeReducer(shown, { type: "clear" })).toEqual({ notice: null, id: 1, returnFocusTo: null });
  });

  it("出ていないときの clear は、同じ状態を返す（描き直さない）", () => {
    expect(actionNoticeReducer(INITIAL_ACTION_NOTICE_STATE, { type: "clear" })).toBe(INITIAL_ACTION_NOTICE_STATE);
  });
});

describe("閉じた後のフォーカス（focusAfterClose）", () => {
  it("帯を出した操作の要素が画面に残っていれば、そこへ", () => {
    const button = fakeElement(true);
    const heading = fakeElement(true);
    focusAfterClose(button, () => heading);
    expect(button.focus).toHaveBeenCalledTimes(1);
    expect(heading.focus).not.toHaveBeenCalled();
  });

  it("画面に無ければ（外れた・覚えていない）、本文の見出しへ", () => {
    for (const returnTo of [fakeElement(false), null]) {
      const heading = fakeElement(true);
      focusAfterClose(returnTo, () => heading);
      expect(heading.focus).toHaveBeenCalledTimes(1);
      if (returnTo !== null) expect(returnTo.focus).not.toHaveBeenCalled();
    }
  });

  it("見出しも無ければ、何もしない", () => {
    expect(() => focusAfterClose(null, () => null)).not.toThrow();
  });
});

describe("ログインの画面へのリンク（actionNoticeLoginHref。R-05）", () => {
  it("/login?locale=<言語>&return_to=<今の画面>", () => {
    expect(actionNoticeLoginHref("ja", "/profile", "?locale=ja")).toBe(`/login?locale=ja&return_to=${encodeURIComponent("/profile?locale=ja")}`);
    expect(actionNoticeLoginHref("en", "/izakayas", "?tag=1&locale=en")).toBe(
      `/login?locale=en&return_to=${encodeURIComponent("/izakayas?tag=1&locale=en")}`,
    );
  });
});

function value(state: ActionNoticeState): ActionNoticeValue {
  return { ...state, show: () => {}, clear: () => {} };
}

function render(state: ActionNoticeState, url = "/profile?locale=ja"): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[url]}>
      <ActionNoticeContext.Provider value={value(state)}>
        <ActionNoticeBar />
      </ActionNoticeContext.Provider>
    </MemoryRouter>,
  );
}

/** role の付いた要素の中身（最初の1つ） */
function roleElement(html: string): { role: string; inner: string } | null {
  const match = /<(\w+)[^>]*\brole="(alert|status)"[^>]*>([\s\S]*?)<\/\1>/.exec(html);
  return match ? { role: match[2]!, inner: match[3]! } : null;
}

describe("ActionNoticeBar（サーバーの描画。contracts/screens.md の 2）", () => {
  it("知らせが無ければ何も描かない", () => {
    expect(render(INITIAL_ACTION_NOTICE_STATE)).toBe("");
  });

  it.each([
    ["danger", "alert"],
    ["alert", "alert"],
    ["success", "status"],
    ["notice", "status"],
  ] as const)("%s の文の要素の役割は %s", (type, role) => {
    const html = render({ notice: { type, key: "action_network_failure" }, id: 1, returnFocusTo: null });
    expect(roleElement(html)?.role).toBe(role);
  });

  it("文の要素に、種類の名前（読み上げだけ）と文が入る。閉じるボタンとログインのリンクは役割の外", () => {
    const html = render({ notice: SESSION_EXPIRED, id: 1, returnFocusTo: null });
    const element = roleElement(html);
    expect(element).not.toBeNull();
    expect(element!.inner).toContain(messages.ja.flash.types.alert);
    expect(element!.inner).toContain(messages.ja.flash.messages.session_expired);
    expect(element!.inner).not.toContain("<button");
    expect(element!.inner).not.toContain("<a ");
    expect(html).toContain("<button");
    expect(html).toContain(`aria-label="${messages.ja.action_notice.close}"`);
  });

  it("閉じるボタンは type=button で、44×44 px 以上（size-11）", () => {
    const html = render({ notice: NETWORK, id: 1, returnFocusTo: null });
    const button = /<button[^>]*>/.exec(html)?.[0] ?? "";
    expect(button).toContain('type="button"');
    expect(button).toMatch(/\bsize-11\b/);
  });

  it("login: true のときだけ、ログインの画面へのリンク（今の画面へ戻る）", () => {
    const withLogin = render({ notice: SESSION_EXPIRED, id: 1, returnFocusTo: null }, "/profile?locale=ja");
    const href = `/login?locale=ja&amp;return_to=${encodeURIComponent("/profile?locale=ja")}`;
    expect(withLogin).toContain(`href="${href}"`);
    expect(withLogin).toContain(messages.ja.action_notice.login);
    const withoutLogin = render({ notice: NETWORK, id: 1, returnFocusTo: null });
    expect(withoutLogin).not.toContain("<a ");
    expect(withoutLogin).not.toContain(messages.ja.action_notice.login);
  });

  it("英語の画面は英語の文", () => {
    const html = render({ notice: NETWORK, id: 1, returnFocusTo: null }, "/izakayas?locale=en");
    expect(html).toContain(messages.en.flash.messages.action_network_failure);
    expect(html).toContain(`aria-label="${messages.en.action_notice.close}"`);
  });

  it("画面の下に貼り付き、iPhone の下の端の余白を足す", () => {
    const html = render({ notice: NETWORK, id: 1, returnFocusTo: null });
    expect(html).toMatch(/\bfixed\b/);
    expect(html).toMatch(/\bbottom-0\b/);
    expect(html).toContain("env(safe-area-inset-bottom)");
  });

  it("印は読み上げない（aria-hidden）。種類ごとに印が違う", () => {
    const icons = new Set<string>();
    for (const type of ["success", "danger", "notice", "alert"] as const) {
      const html = render({ notice: { type, key: "action_network_failure" }, id: 1, returnFocusTo: null });
      const inner = roleElement(html)!.inner;
      const icon = /<svg\b[^>]*class="([^"]*)"/.exec(inner)?.[1] ?? "";
      expect(inner).toMatch(/<svg\b[^>]*aria-hidden="true"/);
      icons.add(icon.match(/\blucide-(?!react)[a-z-]+/g)!.join(" "));
    }
    expect(icons.size).toBe(4);
  });
});
