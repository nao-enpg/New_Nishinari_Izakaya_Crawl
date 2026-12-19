// 相談のシートのフォーカス（app/components/oji-sheet.tsx の OjiQuestionView・OjiRecommendedView。specs/010-oji-consult の contracts/screens.md の 2、
// WCAG 2.4.3・4.1.3。レビューの M2）。選択肢を押すと、押したボタンが考え中の表示で消えるので、次の質問（何問目かと質問の文の囲み）か
// おすすめの見出しへフォーカスを移す。シートを開いたときの1問目では移さない（autoFocus は false。Radix が閉じるボタンへ移す）。
// workerd には DOM が無いので、最小の偽の DOM（test/helpers/fake-dom.ts）で描き、document.activeElement で確かめる。
// 押したときの流れ（loading を挟んで次の質問が出る）を画面で確かめるのは E2E（e2e/oji-consult.spec.ts）。合成データだけを使う。
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OjiQuestionView, OjiRecommendedView, type OjiSheetState } from "../app/components/oji-sheet";
import { messages } from "../app/i18n";
import { installFakeDom, mount, type FakeDocument, type FakeElement } from "./helpers/fake-dom";

type QuestionState = Extract<OjiSheetState, { kind: "question" }>;
type RecommendedState = Extract<OjiSheetState, { kind: "recommended" }>;

const t = messages.ja;

const question = (turn: 1 | 2 | 3, greeting: string | null = null): QuestionState => ({
  kind: "question",
  consultationId: 12,
  turn,
  greeting,
  reaction: null,
  question: `合成の質問${turn}`,
  choices: ["合成の答えA", "合成の答えB"],
  history: turn === 1 ? [] : [{ question: "合成の前の質問", answer: "合成の前の答え" }],
});

const RECOMMENDED: RecommendedState = {
  kind: "recommended",
  consultationId: 12,
  reaction: null,
  rounds: [{ kind: "recommended", intro: "合成の前置きだヨ", izakayas: [{ id: 3, name: "架空酒場いち", reason: "合成の理由" }] }],
  plans: [],
  othersLeft: 2,
  othersLoading: false,
  othersError: null,
};

let document: FakeDocument;

beforeEach(() => {
  ({ document } = installFakeDom());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const active = () => document.activeElement as FakeElement | null;

describe("次の質問へのフォーカス（OjiQuestionView）", () => {
  it("autoFocus のとき、出たら「何問目か」と質問の文の囲み（tabIndex -1）へ移す", async () => {
    const view = await mount(document, <OjiQuestionView state={question(2)} t={t} disabled={false} autoFocus onChoose={() => {}} />);
    const target = view.container.findByAttribute("data-oji-question", "");
    expect(target).not.toBeNull();
    expect(target!.getAttribute("tabindex")).toBe("-1");
    expect(active()).toBe(target);
    // 囲みの中に、何問目か（読み上げの文）と質問の文がある
    expect(target!.textContent).toContain("合成の質問2");
    expect(target!.textContent).toContain(t.oji.sheet.progress_label.replace("{n}", "2").replace("{total}", "3"));
  });

  it("問が替わったら、もう一度移す（2問目 → 3問目）", async () => {
    const view = await mount(document, <OjiQuestionView state={question(2)} t={t} disabled={false} autoFocus onChoose={() => {}} />);
    document.activeElement = document.body;
    await view.rerender(<OjiQuestionView state={question(3)} t={t} disabled={false} autoFocus onChoose={() => {}} />);
    expect(active()).toBe(view.container.findByAttribute("data-oji-question", ""));
  });

  it("autoFocus でない（シートを開いたときの1問目）ときは移さない", async () => {
    await mount(document, <OjiQuestionView state={question(1, "やあ、おぢだヨ")} t={t} disabled={false} onChoose={() => {}} />);
    expect(active()).toBe(document.body);
  });
});

describe("おすすめへのフォーカス（OjiRecommendedView）", () => {
  function tree(autoFocus: boolean) {
    return (
      <MemoryRouter initialEntries={["/izakayas?locale=ja"]}>
        <OjiRecommendedView state={RECOMMENDED} t={t} autoFocus={autoFocus} />
      </MemoryRouter>
    );
  }

  it("autoFocus のとき、出たら見出し（tabIndex -1）へ移す", async () => {
    const view = await mount(document, tree(true));
    const heading = view.container.findAll("h3")[0];
    expect(heading).toBeDefined();
    expect(heading!.textContent).toBe(t.oji.sheet.recommended_heading);
    expect(heading!.getAttribute("tabindex")).toBe("-1");
    expect(active()).toBe(heading);
  });

  it("autoFocus でないときは移さない", async () => {
    await mount(document, tree(false));
    expect(active()).toBe(document.body);
  });
});
