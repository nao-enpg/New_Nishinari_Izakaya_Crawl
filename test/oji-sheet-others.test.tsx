// 「ほかの店も」（app/components/oji-sheet.tsx の OjiRecommendedView・ojiNextOthersRound・ojiOthersLoadingState・ojiOthersStateFrom。
// specs/011-oji-variety の contracts/screens.md（recommended・フォーカス）、contracts/http.md の 4・5、data-model.md の 5、research.md R-15、
// FR-020、tasks.md T038）。
// - おすすめを回ごとに縦に並べ、最後の回の下に「ほかの店も」（辞書 oji.others.button）を出す。othersLeft が 0 なら出さない。
//   送っている間は押せない。待つ間の一言は、ボタンの下に role="status" で出す
// - 「ほかの店も」の回は見出し（oji.others.round_heading。{n} は回の番号）と前置きと店のカード。none はおぢの前置きの文だけ、
//   exhausted は辞書の決まった文（oji.others.exhausted）
// - 失敗は、前のおすすめを残したまま、その下に role="alert" で知らせる（oji.others.failed）。残りの回数は応答の othersLeft に合わせる
//   （時間切れ・通信の失敗で応答が無いときは、回を1つ使ったものとして1減らす）。401 はログインの案内
// - 押した後は、新しく足した回の見出し（none・exhausted ならその文の囲み）へフォーカスを移す
// workerd には DOM が無いので、フックそのものは動かせない。状態ごとの部品（サーバーの描画と、最小の偽の DOM〈test/helpers/fake-dom.ts〉）と
// 純粋な関数で確かめる。押したときの流れを画面で確かめるのは E2E（e2e/oji-variety.spec.ts の US6）。合成データだけを使う。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ojiNextOthersRound,
  ojiOthersLoadingState,
  ojiOthersStateFrom,
  OjiRecommendedView,
  type OjiPostResult,
  type OjiSheetState,
} from "../app/components/oji-sheet";
import { LOCALES, messages, type Locale } from "../app/i18n";
import { fillMessage } from "../app/i18n/fill";
import { installFakeDom, mount, type FakeDocument, type FakeElement } from "./helpers/fake-dom";

type RecommendedState = Extract<OjiSheetState, { kind: "recommended" }>;

const FIRST_SHOPS = [
  { id: 3, name: "架空酒場いち", reason: "合成の理由その1" },
  { id: 11, name: "架空酒場に", reason: "合成の理由その2" },
];
const OTHER_SHOPS = [{ id: 14, name: "架空酒場さん", reason: "合成のほかの理由" }];

/** 最初のおすすめだけの状態（旅程表を選ぶ欄〈select〉は偽の DOM で描けないので、旅程表の無い人にする） */
const STATE: RecommendedState = {
  kind: "recommended",
  consultationId: 12,
  reaction: "合成の反応だヨ",
  rounds: [{ kind: "recommended", intro: "合成の前置きだヨ", izakayas: FIRST_SHOPS }],
  plans: [],
  othersLeft: 2,
  othersLoading: false,
  othersError: null,
};

const response = (status: number, body: unknown): OjiPostResult => ({ kind: "response", status, body });
const OTHERS_BODY = { ok: true, kind: "recommended", round: 1, intro: "合成のほかの前置きだヨ", izakayas: OTHER_SHOPS, othersLeft: 1 };

function render(state: RecommendedState, locale: Locale = "ja", othersPhrase = 0): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/izakayas?locale=${locale}`]}>
      <OjiRecommendedView state={state} t={messages[locale]} onOthers={() => {}} othersPhrase={othersPhrase} />
    </MemoryRouter>,
  );
}

/** 名前（中身の文）が label のボタンの開きタグの属性 */
function buttonAttrs(html: string, label: string): string[] {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("'", "&#x27;");
  return [...html.matchAll(new RegExp(`<button([^>]*)>${escaped}</button>`, "g"))].map((m) => m[1]!);
}

const heading = (locale: Locale, n: number) => fillMessage(messages[locale].oji.others.round_heading, { n });

describe("辞書の文（2026-12-17 Nao 承認）", () => {
  it("日本語と英語", () => {
    expect(messages.ja.oji.others).toEqual({
      button: "ほかの店も",
      round_heading: "ほかのおすすめ その{n}",
      exhausted: "おぢがすすめられる店は、もう全部出したヨ。",
      failed: "ほかの店を探せませんでした。前のおすすめは残っています。",
    });
    expect(messages.en.oji.others).toEqual({
      button: "Show me others",
      round_heading: "More picks ({n})",
      exhausted: "Oji has no more shops to suggest.",
      failed: "Oji couldn't find more shops. Your earlier picks are still here.",
    });
  });
});

describe("「ほかの店も」のボタン（contracts/screens.md の recommended）", () => {
  it.each(LOCALES)("%s: 残りがあれば辞書の文のボタン（type=button）が1つ出て、押せる。高さは 44px 以上（h-11）", (locale) => {
    const attrs = buttonAttrs(render(STATE, locale), messages[locale].oji.others.button);
    expect(attrs).toHaveLength(1);
    expect(attrs[0]).toContain('type="button"');
    expect(attrs[0]).not.toMatch(/\sdisabled=""/);
    expect(attrs[0]).not.toMatch(/\saria-disabled="/);
    expect(attrs[0]).toMatch(/class="[^"]*\bh-11\b/);
  });

  it("othersLeft が 0 なら出さない", () => {
    expect(buttonAttrs(render({ ...STATE, othersLeft: 0 }), messages.ja.oji.others.button)).toEqual([]);
  });

  it("残りの店が無い（最後の回が exhausted）なら出さない", () => {
    expect(buttonAttrs(render({ ...STATE, rounds: [...STATE.rounds, { kind: "exhausted" }] }), messages.ja.oji.others.button)).toEqual([]);
  });

  it("送っている間は押せない（aria-disabled。disabled にしない＝フォーカスがボタンに残る。独立レビューの軽微1）。待つ間の一言（束から選んだもの）を、ボタンの下の role=status に出す", () => {
    const html = render({ ...STATE, othersLoading: true }, "ja", 2);
    const attrs = buttonAttrs(html, messages.ja.oji.others.button);
    expect(attrs).toHaveLength(1);
    expect(attrs[0]).toMatch(/\saria-disabled="true"/);
    expect(attrs[0]).not.toMatch(/\sdisabled=""/);
    const phrase = messages.ja.oji.sheet.thinkingPhrases[2]!;
    expect(html).toMatch(new RegExp(`<p[^>]*role="status"[^>]*>${phrase}</p>`));
    expect(html.indexOf(phrase)).toBeGreaterThan(html.indexOf(messages.ja.oji.others.button));
  });

  it("送っていないときは、ボタンの下の role=status は空", () => {
    expect(render(STATE)).not.toContain(messages.ja.oji.sheet.thinkingPhrases[0]!);
  });

  it("「もう一度相談する」は一番下のまま（ほかの店もより後ろ）", () => {
    const html = render(STATE);
    expect(html.indexOf(messages.ja.oji.sheet.retry)).toBeGreaterThan(html.indexOf(messages.ja.oji.others.button));
  });
});

describe("回ごとに縦に並べる（data-model.md の 5）", () => {
  const withRounds = (...rounds: RecommendedState["rounds"]): RecommendedState => ({ ...STATE, rounds: [...STATE.rounds, ...rounds] });

  it.each(LOCALES)("%s: 前のおすすめを残したまま、続きの回を見出し・前置き・店のカードで出す。見出しの番号は回の順", (locale) => {
    const html = render(
      withRounds(
        { kind: "recommended", intro: "合成のほかの前置き1", izakayas: OTHER_SHOPS },
        { kind: "recommended", intro: "合成のほかの前置き2", izakayas: [{ id: 20, name: "架空酒場よん", reason: "合成の理由4" }] },
      ),
      locale,
    );
    // 最初の回の見出し・前置き・店は残る
    expect(html).toContain(messages[locale].oji.sheet.recommended_heading.replaceAll("'", "&#x27;"));
    expect(html).toContain("合成の前置きだヨ");
    for (const name of ["架空酒場いち", "架空酒場に", "架空酒場さん", "架空酒場よん"]) expect(html, name).toContain(name);
    expect(html.match(/<article/g)).toHaveLength(4);
    // 回の見出しは h3 で、出た順
    const first = html.indexOf(`>${heading(locale, 1)}</h3>`);
    const second = html.indexOf(`>${heading(locale, 2)}</h3>`);
    expect(first).toBeGreaterThan(html.indexOf("架空酒場に"));
    expect(second).toBeGreaterThan(html.indexOf("架空酒場さん"));
    expect(html.indexOf("合成のほかの前置き1")).toBeGreaterThan(first);
    expect(html.indexOf("合成のほかの前置き2")).toBeGreaterThan(second);
  });

  it("none の回は、おぢの前置きの文だけ（見出しも店のカードも無い）", () => {
    const html = render(withRounds({ kind: "none", intro: "合成の、ほかには無いヨ" }));
    expect(html).toContain("合成の、ほかには無いヨ");
    expect(html).not.toContain(heading("ja", 1));
    expect(html.match(/<article/g)).toHaveLength(2);
  });

  it.each(LOCALES)("%s: exhausted の回は、辞書の決まった文", (locale) => {
    const html = render(withRounds({ kind: "exhausted" }), locale);
    expect(html).toContain(messages[locale].oji.others.exhausted.replaceAll("'", "&#x27;"));
    expect(html).not.toContain(heading(locale, 1));
  });

  it("おぢの文は文字としてだけ出す（タグを逃がす）", () => {
    const html = render(withRounds({ kind: "none", intro: "<b>合成</b>の前置き" }));
    expect(html).toContain("&lt;b&gt;合成&lt;/b&gt;の前置き");
    expect(html).not.toContain("<b>合成</b>");
  });
});

describe("失敗の知らせ（contracts/screens.md、contracts/http.md の 5）", () => {
  it.each(LOCALES)("%s: 前のおすすめを残したまま、その下に role=alert で辞書の文を出す", (locale) => {
    const state: RecommendedState = { ...STATE, rounds: [...STATE.rounds, { kind: "recommended", intro: "合成のほかの前置き1", izakayas: OTHER_SHOPS }], othersLeft: 1, othersError: "failed" };
    const html = render(state, locale);
    const text = messages[locale].oji.others.failed.replaceAll("'", "&#x27;");
    expect(html).toMatch(/role="alert"/);
    expect(html).toContain(text);
    expect(html.indexOf(text)).toBeGreaterThan(html.indexOf("架空酒場さん"));
    expect(html.match(/<article/g)).toHaveLength(3);
    // まだ残りがあるので、ボタンは出る（失敗の知らせの後ろ）
    expect(html.indexOf(messages[locale].oji.others.button.replaceAll("'", "&#x27;"))).toBeGreaterThan(html.indexOf(text));
  });

  it("理由が時間切れ・休み・通信でも、同じ辞書の文（前のおすすめは残る）", () => {
    for (const reason of ["timeout", "resting", "network"] as const) {
      expect(render({ ...STATE, othersError: reason }), reason).toContain(messages.ja.oji.others.failed);
    }
  });

  it("失敗が無いときは知らせを出さない", () => {
    expect(render(STATE)).not.toContain(messages.ja.oji.others.failed);
  });
});

describe("送る回と、応答を状態にする（contracts/http.md の 4、data-model.md の 5）", () => {
  it("次に送る round は 3 − othersLeft。残りが無ければ null", () => {
    expect(ojiNextOthersRound({ ...STATE, othersLeft: 2 })).toBe(1);
    expect(ojiNextOthersRound({ ...STATE, othersLeft: 1 })).toBe(2);
    expect(ojiNextOthersRound({ ...STATE, othersLeft: 0 })).toBeNull();
  });

  it("送り始めは、送っている間にし、前の失敗を消す（回と店はそのまま）", () => {
    expect(ojiOthersLoadingState({ ...STATE, othersError: "failed" })).toEqual({ ...STATE, othersLoading: true, othersError: null });
  });

  it("200 の recommended: 前の回を残して続きの回を足し、残りの回数を応答に合わせる", () => {
    const loading = ojiOthersLoadingState(STATE);
    expect(ojiOthersStateFrom(response(200, OTHERS_BODY), loading)).toEqual({
      ...STATE,
      rounds: [...STATE.rounds, { kind: "recommended", intro: OTHERS_BODY.intro, izakayas: OTHER_SHOPS }],
      othersLeft: 1,
      othersLoading: false,
      othersError: null,
    });
  });

  it("200 の none: 前置きだけの回を足す", () => {
    expect(ojiOthersStateFrom(response(200, { ok: true, kind: "none", round: 2, intro: "合成の無いヨ", othersLeft: 0 }), ojiOthersLoadingState(STATE))).toEqual({
      ...STATE,
      rounds: [...STATE.rounds, { kind: "none", intro: "合成の無いヨ" }],
      othersLeft: 0,
      othersLoading: false,
      othersError: null,
    });
  });

  it("200 の exhausted: 決まった文の回を足す（残りの回数は応答のまま）", () => {
    expect(ojiOthersStateFrom(response(200, { ok: true, kind: "exhausted", othersLeft: 2 }), ojiOthersLoadingState(STATE))).toEqual({
      ...STATE,
      rounds: [...STATE.rounds, { kind: "exhausted" }],
      othersLeft: 2,
      othersLoading: false,
      othersError: null,
    });
  });

  it.each([
    [502, "failed", "failed"],
    [503, "resting", "resting"],
    [504, "timeout", "timeout"],
  ] as const)("%s（%s）: 前のおすすめを残し、残りの回数を本文の othersLeft に合わせ、失敗を知らせる", (status, error, reason) => {
    expect(ojiOthersStateFrom(response(status, { ok: false, error, othersLeft: 1 }), ojiOthersLoadingState(STATE))).toEqual({
      ...STATE,
      othersLeft: 1,
      othersLoading: false,
      othersError: reason,
    });
  });

  it("409: 本文の othersLeft に合わせてボタンを直し（0 なら出さない）、前のおすすめは残す", () => {
    expect(ojiOthersStateFrom(response(409, { ok: false, error: "conflict", othersLeft: 0 }), ojiOthersLoadingState(STATE))).toEqual({
      ...STATE,
      othersLeft: 0,
      othersLoading: false,
      othersError: "failed",
    });
  });

  it("時間切れ・通信の失敗で応答が無い: 回を1つ使ったものとして othersLeft を1減らす（0 より下にしない）", () => {
    expect(ojiOthersStateFrom({ kind: "network" }, ojiOthersLoadingState(STATE))).toEqual({
      ...STATE,
      othersLeft: 1,
      othersLoading: false,
      othersError: "network",
    });
    expect(ojiOthersStateFrom({ kind: "network" }, ojiOthersLoadingState({ ...STATE, othersLeft: 0 }))).toMatchObject({ othersLeft: 0 });
  });

  it("othersLeft の無い失敗（404・500 など）は、残りの回数を変えない", () => {
    expect(ojiOthersStateFrom(response(404, { ok: false, error: "not_found" }), ojiOthersLoadingState(STATE))).toEqual({
      ...STATE,
      othersLeft: 2,
      othersLoading: false,
      othersError: "failed",
    });
  });

  it("形の違う 200（店が無い recommended・知らない kind）は失敗として知らせ、前のおすすめは残す", () => {
    for (const body of [{ ...OTHERS_BODY, izakayas: [] }, { ...OTHERS_BODY, kind: "question" }, "合成の文"]) {
      const next = ojiOthersStateFrom(response(200, body), ojiOthersLoadingState(STATE));
      expect(next).toMatchObject({ kind: "recommended", rounds: STATE.rounds, othersLoading: false, othersError: "failed" });
    }
  });

  it("401: ログインの案内にする", () => {
    expect(ojiOthersStateFrom(response(401, { ok: false, error: "unauthenticated" }), ojiOthersLoadingState(STATE))).toEqual({ kind: "login_required" });
  });
});

describe("押した後のフォーカス（contracts/screens.md のフォーカス）", () => {
  let document: FakeDocument;

  beforeEach(() => {
    ({ document } = installFakeDom());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const tree = (state: RecommendedState) => (
    <MemoryRouter initialEntries={["/izakayas?locale=ja"]}>
      <OjiRecommendedView state={state} t={messages.ja} autoFocus onOthers={() => {}} />
    </MemoryRouter>
  );

  async function afterOthers(next: RecommendedState["rounds"][number]): Promise<{ container: FakeElement; active: FakeElement | null }> {
    const view = await mount(document, tree(STATE));
    // 最初は、おすすめの見出しへ移る
    expect(document.activeElement).toBe(view.container.findAll("h3")[0]);
    // 送っている間に、おすすめの見出しへ戻さない
    document.activeElement = document.body;
    await view.rerender(tree(ojiOthersLoadingState(STATE)));
    expect(document.activeElement).toBe(document.body);
    await view.rerender(tree({ ...STATE, rounds: [...STATE.rounds, next], othersLeft: 1 }));
    return { container: view.container, active: document.activeElement as FakeElement | null };
  }

  it("recommended の回を足したら、その回の見出し（tabIndex -1）へ移す", async () => {
    const { active } = await afterOthers({ kind: "recommended", intro: "合成のほかの前置き1", izakayas: OTHER_SHOPS });
    expect(active?.tagName).toBe("H3");
    expect(active?.textContent).toBe(heading("ja", 1));
    expect(active?.getAttribute("tabindex")).toBe("-1");
  });

  it("none の回を足したら、その文の囲み（tabIndex -1）へ移す", async () => {
    const { active } = await afterOthers({ kind: "none", intro: "合成の、ほかには無いヨ" });
    expect(active?.textContent).toBe("合成の、ほかには無いヨ");
    expect(active?.getAttribute("tabindex")).toBe("-1");
  });

  it("exhausted の回を足したら、その文の囲み（tabIndex -1）へ移す", async () => {
    const { active } = await afterOthers({ kind: "exhausted" });
    expect(active?.textContent).toBe(messages.ja.oji.others.exhausted);
    expect(active?.getAttribute("tabindex")).toBe("-1");
  });

  it("回が増えない描き直し（失敗の知らせ）では移さない", async () => {
    const view = await mount(document, tree(STATE));
    document.activeElement = document.body;
    await view.rerender(tree({ ...STATE, othersLeft: 1, othersError: "failed" }));
    expect(document.activeElement).toBe(document.body);
  });
});
