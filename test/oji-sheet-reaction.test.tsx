// おぢの反応の吹き出し（app/components/oji-sheet.tsx の OjiQuestionView・OjiRecommendedView・ojiNextStateFrom。
// specs/011-oji-variety の contracts/screens.md（反応の吹き出し・フォーカス・読み上げ）、contracts/http.md の 2、data-model.md の 5、
// research.md R-15、FR-009〜FR-011、tasks.md T028）。
// - 反応は Gemini が作った文なので、文字としてだけ出す（HTML として読まない）。null なら吹き出しを出さない
// - 2問目・3問目では、質問の上（フォーカスを移す囲みの中。読み上げは反応、「3問中n問目」、質問の順）。おすすめでは前置きの上
// - 出るときの動きは motion-reduce で止める
// Radix の Sheet は portal なので、状態ごとの部品を直接描く（サーバーの描画と、最小の偽の DOM〈test/helpers/fake-dom.ts〉）。合成データだけを使う。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ojiNextStateFrom, OjiQuestionView, OjiRecommendedView, type OjiSheetState } from "../app/components/oji-sheet";
import { messages, type Locale } from "../app/i18n";
import { installFakeDom, mount, type FakeDocument, type FakeElement } from "./helpers/fake-dom";

type QuestionState = Extract<OjiSheetState, { kind: "question" }>;
type RecommendedState = Extract<OjiSheetState, { kind: "recommended" }>;

const REACTION = "合成の反応だヨ😎";

const question = (turn: 1 | 2 | 3, reaction: string | null, greeting: string | null = null): QuestionState => ({
  kind: "question",
  consultationId: 12,
  turn,
  greeting,
  reaction,
  question: `合成の質問${turn}`,
  choices: ["合成の答えA", "合成の答えB"],
  history: turn === 1 ? [] : [{ question: "合成の前の質問", answer: "合成の前の答え" }],
});

const recommended = (reaction: string | null): RecommendedState => ({
  kind: "recommended",
  consultationId: 12,
  reaction,
  rounds: [{ kind: "recommended", intro: "合成の前置きだヨ", izakayas: [{ id: 3, name: "架空酒場いち", reason: "合成の理由" }] }],
  plans: [],
  othersLeft: 2,
  othersLoading: false,
  othersError: null,
});

function renderQuestion(state: QuestionState, locale: Locale = "ja"): string {
  return renderToStaticMarkup(<OjiQuestionView state={state} t={messages[locale]} disabled={false} onChoose={() => {}} />);
}

function renderRecommended(state: RecommendedState, locale: Locale = "ja"): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/izakayas?locale=${locale}`]}>
      <OjiRecommendedView state={state} t={messages[locale]} />
    </MemoryRouter>,
  );
}

/** 吹き出し（data-oji-reaction の要素の開きタグから閉じタグまで。入れ子の div を数えて切り出す） */
function reactionBubble(html: string): string | null {
  const start = html.search(/<[a-z]+[^>]* data-oji-reaction=""/);
  if (start < 0) return null;
  const tag = /^<([a-z]+)/.exec(html.slice(start))![1]!;
  let depth = 0;
  const pattern = new RegExp(`<${tag}[\\s>]|</${tag}>`, "g");
  pattern.lastIndex = start;
  for (let match = pattern.exec(html); match !== null; match = pattern.exec(html)) {
    depth += match[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(start, match.index + match[0].length);
  }
  return null;
}

/** 質問の囲み（data-oji-question の div） */
function questionBox(html: string): string {
  const start = html.search(/<div[^>]* data-oji-question=""/);
  expect(start).toBeGreaterThanOrEqual(0);
  let depth = 0;
  const pattern = /<div[\s>]|<\/div>/g;
  pattern.lastIndex = start;
  for (let match = pattern.exec(html); match !== null; match = pattern.exec(html)) {
    depth += match[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(start, match.index + match[0].length);
  }
  throw new Error("質問の囲みが閉じていない");
}

describe("質問の上の反応の吹き出し（OjiQuestionView）", () => {
  it.each([2, 3] as const)("%s問目: 反応があれば、質問の囲みの中に、反応・「3問中n問目」・質問の順で出す", (turn) => {
    const t = messages.ja;
    const box = questionBox(renderQuestion(question(turn, REACTION)));
    const bubble = reactionBubble(box);
    expect(bubble).not.toBeNull();
    expect(bubble).toContain(REACTION);
    const progress = t.oji.sheet.progress_label.replace("{n}", String(turn)).replace("{total}", "3");
    const reactionAt = box.indexOf(REACTION);
    const progressAt = box.indexOf(progress);
    const questionAt = box.indexOf(`合成の質問${turn}`);
    expect(reactionAt).toBeGreaterThanOrEqual(0);
    expect(progressAt).toBeGreaterThan(reactionAt);
    expect(questionAt).toBeGreaterThan(progressAt);
  });

  it("反応が null なら吹き出しを出さない（1問目・捨てた反応）", () => {
    expect(reactionBubble(renderQuestion(question(1, null, "合成のあいさつ")))).toBeNull();
    expect(reactionBubble(renderQuestion(question(2, null)))).toBeNull();
    expect(reactionBubble(renderQuestion(question(3, null)))).toBeNull();
  });

  it("反応は文字としてだけ出す（HTML として読まない）", () => {
    const html = renderQuestion(question(2, "<b>合成</b>の反応<img src=x>"));
    expect(html).toContain("&lt;b&gt;合成&lt;/b&gt;の反応&lt;img src=x&gt;");
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<img src=x");
  });

  it("吹き出しは、おぢの小さな絵（飾り。alt は空）と文。出るときの動きは motion-reduce で止める", () => {
    const bubble = reactionBubble(renderQuestion(question(2, REACTION)))!;
    const img = /<img([^>]*)>/.exec(bubble);
    expect(img).not.toBeNull();
    expect(img![1]).toContain('src="/images/oji.png"');
    expect(img![1]).toContain('alt=""');
    expect(bubble).toContain("motion-reduce:animate-none");
    expect(bubble).toMatch(/motion-safe:animate-in/);
  });
});

describe("おすすめの前置きの上の反応の吹き出し（OjiRecommendedView）", () => {
  it("反応があれば、見出しの後・前置きの前に出す", () => {
    for (const locale of ["ja", "en"] as const) {
      const html = renderRecommended(recommended(REACTION), locale);
      const bubble = reactionBubble(html);
      expect(bubble, locale).not.toBeNull();
      // 見出しの文は HTML で逃がされる（英語の ' など）ので、見出しの要素の位置で比べる
      const headingAt = html.search(/<h3[^>]*>/);
      const reactionAt = html.indexOf(REACTION);
      const introAt = html.indexOf("合成の前置きだヨ");
      expect(headingAt).toBeGreaterThanOrEqual(0);
      expect(reactionAt).toBeGreaterThan(headingAt);
      expect(introAt).toBeGreaterThan(reactionAt);
      expect(bubble).toContain("motion-reduce:animate-none");
    }
  });

  it("反応が null なら吹き出しを出さない（捨てた反応）", () => {
    expect(reactionBubble(renderRecommended(recommended(null)))).toBeNull();
  });

  it("反応は文字としてだけ出す（HTML として読まない）", () => {
    const html = renderRecommended(recommended("<i>合成</i>の反応"));
    expect(html).toContain("&lt;i&gt;合成&lt;/i&gt;の反応");
    expect(html).not.toContain("<i>");
  });
});

describe("フォーカスの移り先に反応を含める（contracts/screens.md のフォーカス）", () => {
  let document: FakeDocument;

  beforeEach(() => {
    ({ document } = installFakeDom());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("選択肢を押した後（autoFocus）に移す囲みの中に、反応がある（読み上げは反応から）", async () => {
    const view = await mount(document, <OjiQuestionView state={question(2, REACTION)} t={messages.ja} disabled={false} autoFocus onChoose={() => {}} />);
    const target = view.container.findByAttribute("data-oji-question", "");
    expect(target).not.toBeNull();
    expect(document.activeElement).toBe(target);
    const text = (target as FakeElement).textContent;
    expect(text.startsWith(REACTION)).toBe(true);
    expect(text).toContain("合成の質問2");
  });
});

describe("答える口の応答から、次の状態を作る（ojiNextStateFrom）", () => {
  const previous = question(1, null, "合成のあいさつ");

  it("question: 応答の reaction を持つ。文字列でなければ null", () => {
    const body = { ok: true, kind: "question", turn: 2, question: "合成の質問2", choices: ["a", "b"] };
    expect(ojiNextStateFrom({ ...body, reaction: REACTION }, previous, 0)).toMatchObject({ kind: "question", turn: 2, reaction: REACTION, greeting: null });
    for (const reaction of [null, 42, undefined, { text: REACTION }]) {
      expect(ojiNextStateFrom({ ...body, reaction }, previous, 0), String(reaction)).toMatchObject({ kind: "question", reaction: null });
    }
  });

  it("recommended: 応答の reaction と、最初の回（rounds の1つ目）と、othersLeft を持つ", () => {
    const third = question(3, null);
    const body = {
      ok: true,
      kind: "recommended",
      reaction: REACTION,
      intro: "合成の前置き",
      izakayas: [{ id: 3, name: "架空酒場いち", reason: "合成の理由" }],
      plans: [{ id: 9, name: "合成の旅程表" }],
      othersLeft: 2,
    };
    expect(ojiNextStateFrom(body, third, 0)).toEqual({
      kind: "recommended",
      consultationId: 12,
      reaction: REACTION,
      rounds: [{ kind: "recommended", intro: "合成の前置き", izakayas: [{ id: 3, name: "架空酒場いち", reason: "合成の理由" }] }],
      plans: [{ id: 9, name: "合成の旅程表" }],
      othersLeft: 2,
      othersLoading: false,
      othersError: null,
    });
    expect(ojiNextStateFrom({ ...body, reaction: 1 }, third, 0)).toMatchObject({ reaction: null });
  });
});
