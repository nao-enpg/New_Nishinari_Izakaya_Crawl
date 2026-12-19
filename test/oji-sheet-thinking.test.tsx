// 待つ間の一言（app/components/oji-sheet.tsx の ojiLoadingState・OjiThinkingStatus と、辞書の oji.sheet.thinkingPhrases。
// specs/011-oji-variety の spec.md の US4、FR-017、research.md R-14、tasks.md T032）。
// - 考え中に入るたびに、束の中から1つ選ぶ（ブラウザでは Math.random。ここでは選ぶ関数を渡して固定する）
// - 読み上げは F10 と同じ role="status" の欄。考え中のときだけ、選んだ文を入れる
// - 辞書: 日英の数が同じで、どの文も空でない
// Radix の Sheet は portal なので、欄の部品を直接描く（サーバーの描画）。合成の値だけを使う。
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ojiLoadingState, OjiThinkingStatus, type OjiSheetState } from "../app/components/oji-sheet";
import { LOCALES, messages, type Locale } from "../app/i18n";

const phrases = (locale: Locale): readonly string[] => messages[locale].oji.sheet.thinkingPhrases;
const fixed = (value: number) => () => value;

/** role="status" の欄の中身（1つだけのはず） */
function statusTexts(html: string): string[] {
  return [...html.matchAll(/<p[^>]*role="status"[^>]*>(.*?)<\/p>/g)].map((m) => m[1]!);
}

describe("辞書の待つ間の一言（R-14）", () => {
  it("日英の数が同じで、2文以上ある", () => {
    expect(phrases("ja").length).toBe(phrases("en").length);
    expect(phrases("ja").length).toBeGreaterThanOrEqual(2);
  });

  it.each(LOCALES)("%s: どの文も空でなく、同じ文が無い", (locale) => {
    for (const phrase of phrases(locale)) expect(phrase.trim()).not.toBe("");
    expect(new Set(phrases(locale)).size).toBe(phrases(locale).length);
  });
});

describe("考え中に入るたびに、束から1つ選ぶ（ojiLoadingState）", () => {
  const count = phrases("ja").length;

  it.each(["start", "answer"] as const)("%s: 乱数の 0 なら束の最初、0.99… なら束の最後", (step) => {
    expect(ojiLoadingState(step, fixed(0))).toEqual({ kind: "loading", step, phrase: 0 });
    expect(ojiLoadingState(step, fixed(0.999999))).toEqual({ kind: "loading", step, phrase: count - 1 });
  });

  it("乱数ごとに束の中の違う文を選ぶ（どの番号も束の中）", () => {
    const picked = new Set<number>();
    for (let i = 0; i < count; i += 1) {
      const state = ojiLoadingState("answer", fixed((i + 0.5) / count));
      expect(state.kind).toBe("loading");
      if (state.kind === "loading") picked.add(state.phrase);
    }
    expect([...picked].sort((a, b) => a - b)).toEqual([...Array(count).keys()]);
  });

  it("乱数が 1 を返しても束の外に出ない", () => {
    const state = ojiLoadingState("start", fixed(1));
    expect(state.kind === "loading" && state.phrase).toBe(count - 1);
  });

  it("選ぶ関数を渡さなければ Math.random を使う（束の中の番号）", () => {
    for (let i = 0; i < 20; i += 1) {
      const state = ojiLoadingState("start");
      expect(state.kind === "loading" && state.phrase >= 0 && state.phrase < count).toBe(true);
    }
  });
});

describe("読み上げの欄（OjiThinkingStatus）", () => {
  it.each(LOCALES)("%s: 考え中なら、role=\"status\" の欄に選んだ束の文が入る", (locale) => {
    for (let index = 0; index < phrases(locale).length; index += 1) {
      const state: OjiSheetState = { kind: "loading", step: "answer", phrase: index };
      const html = renderToStaticMarkup(<OjiThinkingStatus state={state} t={messages[locale]} />);
      const escaped = phrases(locale)[index]!.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
      expect(statusTexts(html)).toEqual([escaped]);
      // E2E が、おすすめの「ほかの店も」の下の role=status と分けて選ぶための目印（F11 US6）
      expect(html).toMatch(/<p[^>]*role="status"[^>]*data-oji-thinking=""/);
    }
  });

  it("考え中でなければ、欄は置いたまま空（読み上げに何も伝えない）", () => {
    const html = renderToStaticMarkup(<OjiThinkingStatus state={{ kind: "closed" }} t={messages.ja} />);
    expect(statusTexts(html)).toEqual([""]);
    expect(html).toContain("sr-only");
  });
});
