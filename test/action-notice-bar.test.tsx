// 画面の下の帯（app/components/action-notice-bar.tsx）と、その状態（app/lib/auth/client-flash.tsx の ActionNoticeProvider）。
// specs/007-error-notices の research.md R-01・R-05、contracts/screens.md の 2、data-model.md の 6、tasks.md T008。
// workerd には DOM が無いので、ここで確かめるのは、状態の移り変わり（純粋な関数）・サーバーの描画・閉じた後のフォーカスの移り先（偽の要素）と、
// 最小の偽の DOM（test/helpers/fake-dom.ts）で描いたときに <html> に書く scroll-padding-bottom（F9。specs/009-design-refresh の tasks.md T017）。
// 押したときの動き・移動で消えること・帯の高さの空きは、E2E（e2e/ の帯を使うテスト）で確かめる。
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ActionNoticeBar, actionNoticeLoginHref, InlineActionNotice } from "../app/components/action-notice-bar";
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
import { installFakeDom, mount, type FakeDocument, type FakeElement } from "./helpers/fake-dom";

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
    expect(state.notice).not.toHaveProperty("values");
  });

  it("show は文に埋める値（values。F24 の遠いときの距離）を写す", () => {
    const far: NoticeSpec = { type: "danger", key: "izakaya_checkins_far", values: { distance: "約240m" } };
    const state = actionNoticeReducer(INITIAL_ACTION_NOTICE_STATE, { type: "show", notice: far, returnFocusTo: null });
    expect(state.notice).toStrictEqual(far);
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

/** role の付いた要素（中身が空のものも含む。描いた順） */
function roleElements(html: string): { role: string; tag: string; inner: string }[] {
  return [...html.matchAll(/<(\w+)([^>]*\brole="(alert|status)"[^>]*)>([\s\S]*?)<\/\1>/g)].map((match) => ({
    role: match[3]!,
    tag: `<${match[1]}${match[2]}>`,
    inner: match[4]!,
  }));
}

/** role の付いた要素のうち、中身のあるもの（知らせの文の要素。1つだけのはず） */
function roleElement(html: string): { role: string; inner: string } | null {
  const filled = roleElements(html).filter((element) => element.inner !== "");
  expect(filled.length).toBeLessThanOrEqual(1);
  return filled[0] ?? null;
}

describe("ActionNoticeBar（サーバーの描画。contracts/screens.md の 2）", () => {
  // 読み上げの場所（T056 のレビューで直した）: role="status" は、中身ごと差し込むと読み上げられないことがあるので、
  // 中身の空の role="status" の要素をいつも置いておき、中身だけを入れ替える。role="alert" は差し込みで読み上げられるので、知らせのときだけ置く
  // （画面に alert が無いことを確かめる今のテストの形も保つ）
  it("知らせが無いとき: 帯（data-testid）・ボタン・リンク・役割の付いた文は描かない。中身の空の role=\"status\" の場所だけを置く", () => {
    const html = render(INITIAL_ACTION_NOTICE_STATE);
    expect(html).not.toContain("data-testid");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<a ");
    expect(html).not.toContain('role="alert"');
    const elements = roleElements(html);
    expect(elements).toHaveLength(1);
    expect(elements[0]!.role).toBe("status");
    expect(elements[0]!.inner).toBe("");
    // 見えない（場所を取らない）。読み上げの木からは外さない（display: none・aria-hidden にしない）
    expect(elements[0]!.tag).not.toMatch(/\bhidden\b|aria-hidden|display:\s*none/);
    expect(roleElement(html)).toBeNull();
  });

  it.each([
    ["success", "status"],
    ["notice", "status"],
    ["danger", "alert"],
    ["alert", "alert"],
  ] as const)("%s: role=\"status\" の場所はいつも1つ（%s の文の要素と同じか、空のまま）", (type, role) => {
    const html = render({ notice: { type, key: "action_network_failure" }, id: 1, returnFocusTo: null });
    const statuses = roleElements(html).filter((element) => element.role === "status");
    expect(statuses).toHaveLength(1);
    expect(statuses[0]!.inner === "").toBe(role === "alert");
    expect(roleElements(html).filter((element) => element.role === "alert")).toHaveLength(role === "alert" ? 1 : 0);
  });

  it("role=\"status\" の場所は、知らせが無いときも出ているときも、同じ位置（同じ親の要素の中の最初）に描く（要素を作り直さない）", () => {
    // role="status" の要素は、どれも div の最初の子
    const parentOfStatus = (html: string) => /<div[^>]*>(?=<p[^>]*\brole="status")/.exec(html)?.index ?? -1;
    const empty = render(INITIAL_ACTION_NOTICE_STATE);
    const shown = render({ notice: { type: "success", key: "action_network_failure" }, id: 1, returnFocusTo: null });
    const alert = render({ notice: NETWORK, id: 1, returnFocusTo: null });
    for (const html of [empty, shown, alert]) expect(parentOfStatus(html)).toBeGreaterThanOrEqual(0);
    // 入れ子の深さ（開いたままの div の数。閉じた div〈本文の最後の空き〉は数えない）が同じ
    const depth = (html: string) => {
      const before = html.slice(0, html.search(/<p[^>]*\brole="status"/));
      return (before.match(/<div\b/g) ?? []).length - (before.match(/<\/div>/g) ?? []).length;
    };
    expect(depth(empty)).toBe(2);
    expect(depth(shown)).toBe(depth(empty));
    expect(depth(alert)).toBe(depth(empty));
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

  it("文に埋める値（values）があれば、{名前} を埋めて出す（F24 の遠いときの距離）", () => {
    const html = render({ notice: { type: "danger", key: "izakaya_checkins_far", values: { distance: "約240m" } }, id: 1, returnFocusTo: null });
    const element = roleElement(html);
    expect(element!.inner).toContain("お店から約240m離れています（100m 以内でチェックインできます）");
    expect(element!.inner).not.toContain("{distance}");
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

  // F14（specs/014-in-page-actions の research.md R-03・S-01 の A）: 追加の成功の帯に「旅程表を見る」（足した旅程表の詳細へ。言語つき）
  it("link があるときだけ、行き先へのリンク（ボタンの見た目、高さ 44px）を出す。行き先は言語つき", () => {
    const added: NoticeSpec = { type: "notice", key: "izakaya_plans_create_success", link: { to: "/plans/7", label: "view_plan" } };
    const ja = render({ notice: added, id: 1, returnFocusTo: null }, "/izakayas?locale=ja");
    const link = /<a [^>]*>/.exec(ja)?.[0] ?? "";
    expect(link).toContain('href="/plans/7?locale=ja"');
    expect(link).toMatch(/\bh-11\b/);
    expect(ja).toContain(messages.ja.action_notice.view_plan);
    expect(ja).toContain(messages.ja.flash.messages.izakaya_plans_create_success);
    const en = render({ notice: added, id: 1, returnFocusTo: null }, "/izakayas?locale=en");
    expect(en).toContain('href="/plans/7?locale=en"');
    expect(en).toContain(messages.en.action_notice.view_plan);
    // リンクは役割（role）の付いた文の外
    expect(roleElement(ja)?.inner ?? "").not.toContain("<a ");
  });

  it("show は link を写す（login と一緒には出さない作りのまま）", () => {
    const added: NoticeSpec = { type: "notice", key: "izakaya_plans_create_success", link: { to: "/plans/7", label: "view_plan" } };
    const state = actionNoticeReducer(INITIAL_ACTION_NOTICE_STATE, { type: "show", notice: added, returnFocusTo: null });
    expect(state.notice).toEqual(added);
  });

  it("英語の画面は英語の文", () => {
    const html = render({ notice: NETWORK, id: 1, returnFocusTo: null }, "/izakayas?locale=en");
    expect(html).toContain(messages.en.flash.messages.action_network_failure);
    expect(html).toContain(`aria-label="${messages.en.action_notice.close}"`);
  });

  // F9: 下のナビの上に出す（specs/009-design-refresh の contracts/screens.md の 1、research.md R-03、tasks.md T017）。
  // ナビの分の高さは --nav-offset（スマホはナビの高さと iPhone の下の端の余白、1024px 以上は 0）。帯の位置は bottom: var(--nav-offset)（style か Tailwind の class）
  it("画面の下（スマホではナビの上）に貼り付く: bottom: var(--nav-offset)。bottom-0 ではない", () => {
    const html = render({ notice: NETWORK, id: 1, returnFocusTo: null });
    expect(html).toMatch(/\bfixed\b/);
    expect(html).toMatch(/bottom:\s*var\(--nav-offset\)|\bbottom-\(--nav-offset\)|\bbottom-\[var\(--nav-offset\)\]/);
    expect(html).not.toMatch(/\bbottom-0\b/);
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

// F9: <html> の scroll-padding-bottom（specs/009-design-refresh の contracts/screens.md の 1、research.md R-03、tasks.md T017）。
// <html> の scroll-padding-bottom は CSS で var(--nav-offset)（ナビの分）と var(--oji-button-space, 0px)（F10 のおぢのボタンの分。出している間だけ）。
// 帯が出ている間は、帯が calc(<帯の高さ>px + var(--nav-offset) + var(--oji-button-space, 0px)) を書き（F10 でボタンの分を足した。期待の文字列もそれに合わせた）、
// 消えたら書いた値を外す（CSS の var(--nav-offset) に戻る）。帯の高さは ResizeObserver で測る（偽の ResizeObserver と偽の要素の高さで決める）
describe("ActionNoticeBar が <html> に書く scroll-padding-bottom（偽の DOM で描く）", () => {
  /** 偽の ResizeObserver（見ている要素と、呼び返しを覚える） */
  let observers: { callback: ResizeObserverCallback; targets: FakeElement[] }[];
  let document: FakeDocument;

  beforeEach(() => {
    ({ document } = installFakeDom());
    document.defaultRectHeight = 52;
    observers = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        private readonly entry: { callback: ResizeObserverCallback; targets: FakeElement[] };
        constructor(callback: ResizeObserverCallback) {
          this.entry = { callback, targets: [] };
          observers.push(this.entry);
        }
        observe(target: FakeElement) {
          this.entry.targets.push(target);
        }
        unobserve(target: FakeElement) {
          this.entry.targets = this.entry.targets.filter((t) => t !== target);
        }
        disconnect() {
          this.entry.targets = [];
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function tree(state: ActionNoticeState) {
    return (
      <MemoryRouter initialEntries={["/profile?locale=ja"]}>
        <ActionNoticeContext.Provider value={value(state)}>
          <ActionNoticeBar />
        </ActionNoticeContext.Provider>
      </MemoryRouter>
    );
  }

  /** <html> に書いてある scroll-padding-bottom（書いていなければ空） */
  function inlineScrollPadding(): string {
    const style = document.documentElement.style;
    const camel = style.scrollPaddingBottom;
    return typeof camel === "string" && camel !== "" ? camel : style.getPropertyValue("scroll-padding-bottom");
  }

  /** 帯の高さが変わった（見ている要素の高さを替えて、呼び返しを呼ぶ） */
  async function resizeTo(height: number) {
    await act(async () => {
      for (const observer of observers) {
        for (const target of observer.targets) target.rectHeight = height;
        const entries = observer.targets.map((target) => ({
          target,
          contentRect: target.getBoundingClientRect(),
          borderBoxSize: [{ blockSize: height, inlineSize: 0 }],
          contentBoxSize: [{ blockSize: height, inlineSize: 0 }],
        }));
        if (entries.length > 0) observer.callback(entries as unknown as ResizeObserverEntry[], observer as unknown as ResizeObserver);
      }
    });
  }

  it("知らせが無いときは書かない（CSS の var(--nav-offset) のまま）", async () => {
    await mount(document, tree(INITIAL_ACTION_NOTICE_STATE));
    expect(inlineScrollPadding()).toBe("");
  });

  it("出したとき: calc(<帯の高さ>px + var(--nav-offset) + var(--oji-button-space, 0px)) を書く", async () => {
    const view = await mount(document, tree(INITIAL_ACTION_NOTICE_STATE));
    await view.rerender(tree({ notice: NETWORK, id: 1, returnFocusTo: null }));
    expect(inlineScrollPadding()).toBe("calc(52px + var(--nav-offset) + var(--oji-button-space, 0px))");
  });

  it("帯の高さが変わったら、書く値も変わる", async () => {
    const view = await mount(document, tree(INITIAL_ACTION_NOTICE_STATE));
    await view.rerender(tree({ notice: SESSION_EXPIRED, id: 1, returnFocusTo: null }));
    await resizeTo(80);
    expect(inlineScrollPadding()).toBe("calc(80px + var(--nav-offset) + var(--oji-button-space, 0px))");
  });

  it("帯の高さを --action-notice-height にも書き、消えたら外す（おぢのボタンが帯の上へ逃げる）", async () => {
    const view = await mount(document, tree(INITIAL_ACTION_NOTICE_STATE));
    const root = document.documentElement.style;
    expect(root.getPropertyValue("--action-notice-height")).toBe("");
    await view.rerender(tree({ notice: NETWORK, id: 1, returnFocusTo: null }));
    expect(root.getPropertyValue("--action-notice-height")).toBe("52px");
    await resizeTo(80);
    expect(root.getPropertyValue("--action-notice-height")).toBe("80px");
    await view.rerender(tree({ notice: null, id: 1, returnFocusTo: null }));
    expect(root.getPropertyValue("--action-notice-height")).toBe("");
  });

  it("消えたら、書いた値を外す（空に戻し、CSS の var(--nav-offset) に任せる）", async () => {
    const view = await mount(document, tree(INITIAL_ACTION_NOTICE_STATE));
    await view.rerender(tree({ notice: NETWORK, id: 1, returnFocusTo: null }));
    expect(inlineScrollPadding()).toBe("calc(52px + var(--nav-offset) + var(--oji-button-space, 0px))");
    await view.rerender(tree({ notice: null, id: 1, returnFocusTo: null }));
    expect(inlineScrollPadding()).toBe("");
  });
});

// おぢのシートの中の知らせ（F14。specs/014-in-page-actions の research.md R-08）。帯と同じ見た目・読み上げの役割・リンク。閉じるボタンは無い
describe("InlineActionNotice（サーバーの描画）", () => {
  function renderInline(notice: NoticeSpec | null, url = "/izakayas?locale=ja"): string {
    return renderToStaticMarkup(
      <MemoryRouter initialEntries={[url]}>
        <InlineActionNotice notice={notice} id={1} />
      </MemoryRouter>,
    );
  }

  it("知らせが無いときは、中身の空の role=\"status\" の場所だけ（data-testid も無い）", () => {
    const html = renderInline(null);
    expect(html).not.toContain("inline-action-notice");
    expect(roleElement(html)).toBeNull();
    expect(roleElements(html).map((element) => element.role)).toEqual(["status"]);
  });

  it("追加の成功: role=\"status\" の文と「旅程表を見る」（言語つき）。閉じるボタンは無い", () => {
    const html = renderInline({ type: "notice", key: "izakaya_plans_create_success", link: { to: "/plans/7", label: "view_plan" } }, "/izakayas?locale=en");
    expect(roleElement(html)).toMatchObject({ role: "status" });
    expect(roleElement(html)!.inner).toContain(messages.en.flash.messages.izakaya_plans_create_success);
    expect(html).toContain('href="/plans/7?locale=en"');
    expect(html).toContain(messages.en.action_notice.view_plan);
    expect(html).not.toContain("<button");
  });

  it("ログイン切れ: role=\"alert\" の文とログインの画面へのリンク（今の画面へ戻る）", () => {
    const html = renderInline(SESSION_EXPIRED);
    expect(roleElement(html)).toMatchObject({ role: "alert" });
    expect(html).toContain(`href="/login?locale=ja&amp;return_to=${encodeURIComponent("/izakayas?locale=ja")}"`);
  });
});
