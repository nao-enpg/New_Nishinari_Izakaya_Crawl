// 残りの文字数（app/components/char-counter.tsx。specs/007-error-notices の research.md R-09、contracts/screens.md の 4、tasks.md T009）。
// workerd には DOM が無いので、サーバーの描画（動き出す前）と、動き出した後に出す文（CharCounterText）と、読み上げの決まり（limitCrossed）を確かめる。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";

import { CharCounter, CharCounterText, limitCrossed } from "../app/components/char-counter";
import { messages } from "../app/i18n";
import { fillMessage } from "../app/i18n/fill";

function render(url: string, node: React.ReactNode): string {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[url]}>{node}</MemoryRouter>);
}

describe("CharCounter（サーバーの描画。動き出す前）", () => {
  it("決まりの説明を、渡された id で出す（残りの文字数は出さない）", () => {
    const html = render("/plans/new?locale=ja", <CharCounter id="hint-1" value={"あ".repeat(60)} max={50} hint="必須・50 文字まで" />);
    expect(html).toContain('id="hint-1"');
    expect(html).toContain("必須・50 文字まで");
    expect(html).not.toContain(fillMessage(messages.ja.char_count.over, { n: 10 }));
    expect(html).not.toContain("role=");
  });
});

describe("CharCounterText（動き出した後の文）", () => {
  it("上限以下: 残り◯文字（ふつうの色。印なし）", () => {
    const html = render("/plans/new?locale=ja", <CharCounterText id="c" value={"あ".repeat(48)} max={50} />);
    expect(html).toContain('id="c"');
    expect(html).toContain(fillMessage(messages.ja.char_count.remaining, { n: 2 }));
    expect(html).toContain("text-muted-foreground");
    expect(html).not.toContain("<svg");
  });

  it("ちょうど上限: 残り 0 文字", () => {
    const html = render("/plans/new?locale=ja", <CharCounterText id="c" value={"あ".repeat(50)} max={50} />);
    expect(html).toContain(fillMessage(messages.ja.char_count.remaining, { n: 0 }));
  });

  it("超えたら: ◯文字多い。印（△。読み上げない）と誤りの色", () => {
    const html = render("/plans/new?locale=ja", <CharCounterText id="c" value={"あ".repeat(51)} max={50} />);
    expect(html).toContain(fillMessage(messages.ja.char_count.over, { n: 1 }));
    expect(html).toMatch(/<svg\b[^>]*aria-hidden="true"/);
    expect(html).toMatch(/\blucide-triangle-alert\b/);
    expect(html).toContain("text-destructive");
  });

  it("家族の絵文字は1つと数える", () => {
    const html = render("/plans/new?locale=ja", <CharCounterText id="c" value={"👨‍👩‍👧‍👦".repeat(3)} max={50} />);
    expect(html).toContain(fillMessage(messages.ja.char_count.remaining, { n: 47 }));
  });

  it("英語の画面は英語の文", () => {
    const html = render("/plans/new?locale=en", <CharCounterText id="c" value="abc" max={50} />);
    expect(html).toContain(fillMessage(messages.en.char_count.remaining, { n: 47 }));
  });
});

describe("limitCrossed（超えた瞬間だけ読み上げる）", () => {
  it("超えていない → 超えた で真", () => {
    expect(limitCrossed(0, 1)).toBe(true);
    expect(limitCrossed(0, 5)).toBe(true);
  });

  it("超えたまま増えても減っても偽（入力のたびには読み上げない）", () => {
    expect(limitCrossed(1, 2)).toBe(false);
    expect(limitCrossed(3, 1)).toBe(false);
  });

  it("超えていないまま、または戻ったときは偽", () => {
    expect(limitCrossed(0, 0)).toBe(false);
    expect(limitCrossed(2, 0)).toBe(false);
  });

  it("戻ってまた超えると、もう一度真", () => {
    const sequence = [0, 1, 2, 0, 1];
    const announced = sequence.slice(1).map((over, index) => limitCrossed(sequence[index]!, over));
    expect(announced).toEqual([true, false, false, true]);
  });
});
