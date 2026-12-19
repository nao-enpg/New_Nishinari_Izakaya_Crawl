// おぢのきまぐれのボタン（app/components/oji-sheet.tsx の OjiQuestionView・ojiPickStateFrom・ojiLoadingState・OjiRecommendedView。
// specs/011-oji-variety の contracts/screens.md（question・フォーカス）、contracts/http.md の 3、data-model.md の 5、research.md R-15、FR-019、tasks.md T035）。
// - ボタン（辞書 oji.pick.button）は1問目の画面にだけ出す。選択肢の欄（質問の囲みのすぐ後の欄）の外に、選択肢と見た目を分けて置く
// - 送っている間（disabled）は押せない。押せる大きさは 44px 以上（h-11）
// - 押した後は考え中（step は pick。待つ間の一言は束から選ぶ）にして、応答の 200 をおすすめの状態にする（反応は無し、店は1回分）
// - おすすめが出たら、見出し（tabIndex -1）へフォーカスを移す（選択肢ときまぐれのボタンが消えるため）
// workerd には DOM が無いので、フックそのものは動かせない。状態ごとの部品（サーバーの描画と、最小の偽の DOM〈test/helpers/fake-dom.ts〉）と
// 純粋な関数で確かめる。押したときの流れを画面で確かめるのは E2E（e2e/oji-variety.spec.ts の US5）。合成データだけを使う。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ojiLoadingState, ojiPickStateFrom, OjiQuestionView, OjiRecommendedView, type OjiSheetState } from "../app/components/oji-sheet";
import { LOCALES, messages, type Locale } from "../app/i18n";
import { installFakeDom, mount, type FakeDocument, type FakeElement } from "./helpers/fake-dom";

type QuestionState = Extract<OjiSheetState, { kind: "question" }>;

const question = (turn: 1 | 2 | 3): QuestionState => ({
  kind: "question",
  consultationId: 12,
  turn,
  greeting: turn === 1 ? "合成のあいさつだヨ" : null,
  reaction: turn === 1 ? null : "合成の反応だヨ",
  question: `合成の質問${turn}`,
  choices: ["合成の答えA", "合成の答えB", "合成の答えC"],
  history: turn === 1 ? [] : [{ question: "合成の前の質問", answer: "合成の前の答え" }],
});

/** きまぐれの口の成功の応答（contracts/http.md の 3。合成の値） */
const PICK_BODY = {
  ok: true,
  kind: "recommended",
  reaction: null,
  intro: "合成のきまぐれの前置きだヨ",
  izakayas: [{ id: 3, name: "架空酒場いち", reason: "合成のきまぐれの理由" }],
  plans: [{ id: 5, name: "合成の旅程表" }],
  othersLeft: 2,
};

function renderQuestion(state: QuestionState, locale: Locale = "ja", disabled = false): string {
  return renderToStaticMarkup(<OjiQuestionView state={state} t={messages[locale]} disabled={disabled} onChoose={() => {}} onPick={() => {}} />);
}

/** 名前（中身の文）が label のボタンの開きタグの属性（サーバーの描画は ' を &#x27; にする） */
function buttonAttrs(html: string, label: string): string[] {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("'", "&#x27;");
  return [...html.matchAll(new RegExp(`<button([^>]*)>${escaped}</button>`, "g"))].map((m) => m[1]!);
}

describe("きまぐれのボタンは1問目の画面にだけ出る（FR-019、contracts/screens.md）", () => {
  it.each(LOCALES)("%s: 1問目には辞書の文のボタン（type=button）が1つ出て、押せる", (locale) => {
    const attrs = buttonAttrs(renderQuestion(question(1), locale), messages[locale].oji.pick.button);
    expect(attrs).toHaveLength(1);
    expect(attrs[0]).toContain('type="button"');
    expect(attrs[0]).not.toMatch(/\sdisabled=""/);
  });

  it("辞書の文は、日本語「おぢのきまぐれ」、英語 Oji's pick（2026-12-17 Nao 承認）", () => {
    expect(messages.ja.oji.pick.button).toBe("おぢのきまぐれ");
    expect(messages.en.oji.pick.button).toBe("Oji's pick");
  });

  it.each([2, 3] as const)("%s問目には出ない", (turn) => {
    for (const locale of LOCALES) {
      expect(buttonAttrs(renderQuestion(question(turn), locale), messages[locale].oji.pick.button), locale).toEqual([]);
    }
  });

  it("送っている間（disabled）は押せない", () => {
    const attrs = buttonAttrs(renderQuestion(question(1), "ja", true), messages.ja.oji.pick.button);
    expect(attrs).toHaveLength(1);
    expect(attrs[0]).toMatch(/\sdisabled=""/);
  });

  it("押せる高さは 44px 以上（h-11）", () => {
    const attrs = buttonAttrs(renderQuestion(question(1)), messages.ja.oji.pick.button);
    expect(attrs[0]).toMatch(/class="[^"]*\bh-11\b/);
  });
});

describe("選択肢と見た目を分けて置く（contracts/screens.md、research.md R-15）", () => {
  let document: FakeDocument;

  beforeEach(() => {
    ({ document } = installFakeDom());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("選択肢の欄（質問の囲みのすぐ後の欄）の中には無く、その後ろに置く。選択肢のボタンの数は変わらない", async () => {
    const view = await mount(
      document,
      <OjiQuestionView state={question(1)} t={messages.ja} disabled={false} onChoose={() => {}} onPick={() => {}} />,
    );
    const box = view.container.findByAttribute("data-oji-question", "");
    expect(box).not.toBeNull();
    const siblings = box!.parentNode!.childNodes.filter((node): node is FakeElement => (node as FakeElement).tagName !== undefined);
    const choicesList = siblings[siblings.indexOf(box!) + 1]!;
    const choiceButtons = choicesList.findAll("button");
    expect(choiceButtons.map((button) => button.textContent)).toEqual(["合成の答えA", "合成の答えB", "合成の答えC"]);

    const pick = view.container.findAll("button").filter((button) => button.textContent === messages.ja.oji.pick.button);
    expect(pick).toHaveLength(1);
    expect(choiceButtons.includes(pick[0]!)).toBe(false);
    // 選択肢の欄より後ろ（描いた順）
    const order = view.container.descendants();
    expect(order.indexOf(pick[0]!)).toBeGreaterThan(order.indexOf(choiceButtons.at(-1)!));
    // 選択肢のボタンとは見た目（class）が違う
    expect(pick[0]!.getAttribute("class")).not.toBe(choiceButtons[0]!.getAttribute("class"));
  });
});

describe("押した後の考え中と、応答をおすすめの状態にする（data-model.md の 5、contracts/http.md の 3）", () => {
  it("考え中は step が pick で、待つ間の一言を束から選ぶ", () => {
    const count = messages.ja.oji.sheet.thinkingPhrases.length;
    expect(ojiLoadingState("pick", () => 0)).toEqual({ kind: "loading", step: "pick", phrase: 0 });
    expect(ojiLoadingState("pick", () => 0.999999)).toEqual({ kind: "loading", step: "pick", phrase: count - 1 });
  });

  it("200 の recommended を、1回分のおすすめの状態にする（相談の番号は1問目のもの、反応は無し、「ほかの店も」の残りと旅程表を持つ）", () => {
    expect(ojiPickStateFrom(PICK_BODY, question(1))).toEqual({
      kind: "recommended",
      consultationId: 12,
      reaction: null,
      rounds: [{ kind: "recommended", intro: PICK_BODY.intro, izakayas: PICK_BODY.izakayas }],
      plans: PICK_BODY.plans,
      othersLeft: 2,
      othersLoading: false,
      othersError: null,
    });
  });

  it("応答に反応が入っていても、きまぐれでは出さない（reaction は null）", () => {
    expect(ojiPickStateFrom({ ...PICK_BODY, reaction: "合成の反応" }, question(1))?.reaction).toBeNull();
  });

  it.each([
    ["ok が true でない", { ...PICK_BODY, ok: false }],
    ["kind が recommended でない", { ...PICK_BODY, kind: "question" }],
    ["前置きが無い", { ...PICK_BODY, intro: undefined }],
    ["店が無い", { ...PICK_BODY, izakayas: [] }],
    ["店の形が違う", { ...PICK_BODY, izakayas: [{ id: "3", name: "架空酒場いち", reason: "合成の理由" }] }],
    ["オブジェクトでない", "合成の文"],
  ])("形が違う応答（%s）は null（呼ぶ側が失敗の知らせにする）", (_name, body) => {
    expect(ojiPickStateFrom(body, question(1))).toBeNull();
  });
});

describe("おすすめが出たら、見出しへフォーカスを移す（contracts/screens.md のフォーカス）", () => {
  let document: FakeDocument;

  beforeEach(() => {
    ({ document } = installFakeDom());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("きまぐれのおすすめ（autoFocus）は、見出し（tabIndex -1）へ移す。反応の吹き出しは無い", async () => {
    // 旅程表を選ぶ欄（select）は偽の DOM で描けないので、旅程表の無い人の応答にする
    const state = ojiPickStateFrom({ ...PICK_BODY, plans: [] }, question(1));
    expect(state).not.toBeNull();
    const view = await mount(
      document,
      <MemoryRouter initialEntries={["/izakayas?locale=ja"]}>
        <OjiRecommendedView state={state!} t={messages.ja} autoFocus />
      </MemoryRouter>,
    );
    const heading = view.container.findAll("h3")[0];
    expect(heading).toBeDefined();
    expect(heading!.getAttribute("tabindex")).toBe("-1");
    expect(document.activeElement).toBe(heading);
    expect(view.container.findByAttribute("data-oji-reaction", "")).toBeNull();
    expect(view.container.textContent).toContain(PICK_BODY.intro);
    expect(view.container.findAll("article")).toHaveLength(1);
  });
});
