// カードの押しを詳細へのリンクに回すかの判断（app/lib/card-link.ts。specs/018-card-link の research.md R-02・R-03、FR-002〜FR-004、tasks.md T001）。
// workerd には DOM が無いので、押した所からカードまでの要素の並びを、タグ名・role・contenteditable だけの値で渡して確かめる。押したときの動きは E2E（e2e/card-link.spec.ts）
import { describe, expect, it } from "vitest";

import { CARD_CONTROL_SELECTOR, shouldFollowCardClick, type CardClickInput, type CardClickPathEntry } from "../app/lib/card-link";

const el = (tagName: string, role: string | null = null, contentEditable = false): CardClickPathEntry => ({ tagName, role, contentEditable });

function input(overrides: Partial<CardClickInput> = {}): CardClickInput {
  return {
    button: 0,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    selecting: false,
    dragged: false,
    onControl: false,
    path: [el("LI"), el("UL")],
    ...overrides,
  };
}

describe("移るとき", () => {
  it("ボタンでない要素（タグ・見出し・段落・入れ物）を主のボタンで押した", () => {
    for (const path of [[el("LI"), el("UL")], [el("H2")], [el("P"), el("SPAN")], [el("DIV")], [el("SPAN"), el("DIV")]]) {
      expect(shouldFollowCardClick(input({ path }))).toBe(true);
    }
  });

  it("カードそのもの（余白・縁）を押した（並びが空）", () => {
    expect(shouldFollowCardClick(input({ path: [] }))).toBe(true);
  });

  it("代わりの画像（role=img。旅程表のカードではリンクにしていない）を押した", () => {
    expect(shouldFollowCardClick(input({ path: [el("svg"), el("DIV", "img"), el("DIV")] }))).toBe(true);
  });

  it("写真の部品をまだ作っていない空の枠（サイトの div）を押した", () => {
    expect(shouldFollowCardClick(input({ path: [el("DIV"), el("DIV"), el("DIV")] }))).toBe(true);
  });
});

describe("移らないとき（R-02）", () => {
  it("1. ほかの処理が既に取り消した押し", () => {
    expect(shouldFollowCardClick(input({ defaultPrevented: true }))).toBe(false);
  });

  it("2. 主のボタン以外（中ボタン・右ボタン）", () => {
    expect(shouldFollowCardClick(input({ button: 1 }))).toBe(false);
    expect(shouldFollowCardClick(input({ button: 2 }))).toBe(false);
  });

  it("2. 修飾キー（Ctrl・Command・Shift・Alt）付き", () => {
    for (const key of ["ctrlKey", "metaKey", "shiftKey", "altKey"] as const) {
      expect(shouldFollowCardClick(input({ [key]: true }))).toBe(false);
    }
  });

  it("3. リンク・ボタン・入力の部品（その中の要素を押したときも）", () => {
    for (const tag of ["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA", "LABEL", "SUMMARY", "OPTION", "DETAILS", "DIALOG"]) {
      expect(shouldFollowCardClick(input({ path: [el(tag)] }))).toBe(false);
      expect(shouldFollowCardClick(input({ path: [el("SPAN"), el("svg"), el(tag), el("DIV")] }))).toBe(false);
    }
  });

  it("3. 小文字のタグ名でも同じ（SVG の中の要素など）", () => {
    expect(shouldFollowCardClick(input({ path: [el("span"), el("a")] }))).toBe(false);
    expect(shouldFollowCardClick(input({ path: [el("button")] }))).toBe(false);
  });

  it("3. 操作の役割（role）を持つ要素", () => {
    for (const role of [
      "button",
      "link",
      "checkbox",
      "radio",
      "switch",
      "menuitem",
      "menuitemcheckbox",
      "menuitemradio",
      "tab",
      "option",
      "combobox",
      "slider",
      "spinbutton",
      "textbox",
      "searchbox",
    ]) {
      expect(shouldFollowCardClick(input({ path: [el("SPAN"), el("DIV", role)] }))).toBe(false);
    }
  });

  it("3. 役割の値の前後の空白と大文字は見ない。操作でない役割（img・list・presentation）は移る", () => {
    expect(shouldFollowCardClick(input({ path: [el("DIV", " Button ")] }))).toBe(false);
    for (const role of ["img", "list", "listitem", "presentation", "none", "group"]) {
      expect(shouldFollowCardClick(input({ path: [el("DIV", role)] }))).toBe(true);
    }
  });

  it("3. 編集できる要素（contenteditable）", () => {
    expect(shouldFollowCardClick(input({ path: [el("SPAN"), el("DIV", null, true)] }))).toBe(false);
  });

  it("4. Google の写真の部品（gmp- で始まる要素。大文字でも小文字でも）の中", () => {
    expect(shouldFollowCardClick(input({ path: [el("GMP-PLACE-DETAILS-COMPACT"), el("DIV"), el("DIV")] }))).toBe(false);
    expect(shouldFollowCardClick(input({ path: [el("gmp-place-details-compact"), el("DIV")] }))).toBe(false);
    // 部品の中が開いた作りで、中の要素まで並びに入ったときも、部品の中は丸ごと Google の動きだけ（S-01 の A）
    expect(shouldFollowCardClick(input({ path: [el("IMG"), el("GMP-PLACE-MEDIA"), el("GMP-PLACE-DETAILS-COMPACT"), el("DIV")] }))).toBe(false);
  });

  it("5. カードの中で文字を選んでいる", () => {
    expect(shouldFollowCardClick(input({ selecting: true }))).toBe(false);
  });

  it("6. ドラッグ（並べ替え）が始まった後", () => {
    expect(shouldFollowCardClick(input({ dragged: true }))).toBe(false);
  });

  it("7. 押した点が操作の部品の枠の内（押しを受けない部品の下に抜けた押し。並びには部品が入らない）", () => {
    expect(shouldFollowCardClick(input({ onControl: true, path: [] }))).toBe(false);
  });
});

describe("点の位置で見る部品のセレクター（CARD_CONTROL_SELECTOR）", () => {
  it("操作の部品・役割を含む", () => {
    const parts = CARD_CONTROL_SELECTOR.split(", ");
    for (const part of ["a", "button", "input", "select", "textarea", '[role="button"]', '[role="link"]']) {
      expect(parts).toContain(part);
    }
  });

  it("Google の写真の部品は含まない（写真の上の覆いを押した点は部品の枠の内になるため。Issue #92）", () => {
    expect(CARD_CONTROL_SELECTOR).not.toMatch(/gmp-/i);
  });
});

describe("写真の上の覆い（Issue #92）", () => {
  it("覆い（サイトの div）を押したときは移る。部品の枠の内でも、並びに部品は入らない", () => {
    expect(shouldFollowCardClick(input({ path: [el("DIV"), el("DIV")] }))).toBe(true);
  });
});
