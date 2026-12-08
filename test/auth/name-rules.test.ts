// 名前の決まり（app/lib/auth/name-rules.ts。specs/003-auth-mypage の data-model.md の 7 の users.name、research.md R-01・R-15）。
// 書記素は Intl.Segmenter で数える。
import { describe, expect, it } from "vitest";

import {
  NAME_FORM_MAX_BYTES,
  NAME_MAX_CODE_UNITS,
  NAME_MAX_GRAPHEMES,
  countGraphemes,
  isNameFormBodySizeAcceptable,
  nameFromGoogle,
  validateNameUpdate,
} from "../../app/lib/auth/name-rules";

const FAMILY = "👨‍👩‍👧‍👦"; // ZWJ でつないだ家族の絵文字（コードポイント 7、書記素 1）
const KA_DAKUTEN = "が"; // 「か」と結合する濁点（コードポイント 2、書記素 1）

describe("countGraphemes", () => {
  it("書記素の数を返す", () => {
    expect(countGraphemes("")).toBe(0);
    expect(countGraphemes("abc")).toBe(3);
    expect(countGraphemes("西成泥酔")).toBe(4);
    expect(countGraphemes(FAMILY)).toBe(1);
    expect(countGraphemes(KA_DAKUTEN)).toBe(1);
    expect(countGraphemes("a" + FAMILY + KA_DAKUTEN)).toBe(3);
  });

  it("上限は 50", () => {
    expect(NAME_MAX_GRAPHEMES).toBe(50);
  });
});

describe("validateNameUpdate（名前の更新）", () => {
  it("通れば、入力どおりの値（前後の空白も含む）を保存する値として返す", () => {
    expect(validateNameUpdate("花子")).toEqual({ ok: true, name: "花子" });
    expect(validateNameUpdate("  花子  ")).toEqual({ ok: true, name: "  花子  " });
  });

  it.each([
    ["空", ""],
    ["半角の空白だけ", "   "],
    ["全角の空白だけ", "　　"],
    ["改行とタブだけ", "\n\t "],
  ])("失敗（blank）: %s", (_name, input) => {
    expect(validateNameUpdate(input)).toEqual({ ok: false, reason: "blank" });
  });

  it("50 書記素なら通り、51 なら失敗（too_long）", () => {
    expect(validateNameUpdate("a".repeat(50))).toEqual({ ok: true, name: "a".repeat(50) });
    expect(validateNameUpdate("a".repeat(51))).toEqual({ ok: false, reason: "too_long" });
  });

  it("前後の空白を含めて 51 になる値は失敗する", () => {
    expect(validateNameUpdate(" " + "a".repeat(50))).toEqual({ ok: false, reason: "too_long" });
    expect(validateNameUpdate("a".repeat(50) + " ")).toEqual({ ok: false, reason: "too_long" });
    // 前後の空白を含めて 50 なら通る（保存する値は入力どおり）
    expect(validateNameUpdate(" " + "a".repeat(49))).toEqual({ ok: true, name: " " + "a".repeat(49) });
  });

  it("家族の絵文字と、か + 結合の濁点を、それぞれ 1 と数える", () => {
    const fifty = FAMILY.repeat(50);
    expect(fifty.length).toBeGreaterThan(50);
    expect(validateNameUpdate(fifty)).toEqual({ ok: true, name: fifty });
    expect(validateNameUpdate(fifty + "a")).toEqual({ ok: false, reason: "too_long" });

    const kaFifty = KA_DAKUTEN.repeat(50);
    expect(validateNameUpdate(kaFifty)).toEqual({ ok: true, name: kaFifty });
    expect(validateNameUpdate(kaFifty + "a")).toEqual({ ok: false, reason: "too_long" });
  });
});

describe("名前の UTF-16 の長さの上限（レビュー LOW-2、R-15）", () => {
  const COMBINING_ACUTE = "\u0301"; // 直前の文字に重なる結合文字（書記素を増やさない）

  it("上限は 1000（UTF-16 の長さ）", () => {
    expect(NAME_MAX_CODE_UNITS).toBe(1000);
  });

  it("結合文字を重ねて 50 書記素のまま 1000 単位なら通り、1001 単位なら失敗（too_long）", () => {
    const ok = "a".repeat(50) + COMBINING_ACUTE.repeat(950);
    expect(ok.length).toBe(1000);
    expect(countGraphemes(ok)).toBe(50);
    expect(validateNameUpdate(ok)).toEqual({ ok: true, name: ok });

    const tooLong = "a".repeat(50) + COMBINING_ACUTE.repeat(951);
    expect(tooLong.length).toBe(1001);
    expect(countGraphemes(tooLong)).toBe(50);
    expect(validateNameUpdate(tooLong)).toEqual({ ok: false, reason: "too_long" });
  });

  it("空白だけの長い値は、長さより先に blank", () => {
    expect(validateNameUpdate(" ".repeat(1001))).toEqual({ ok: false, reason: "blank" });
  });
});

describe("名前の更新の本文の大きさの上限（申告された長さで、読む前に断れるか。レビュー LOW-1、R-15）", () => {
  it("上限は 8192 バイト", () => {
    expect(NAME_FORM_MAX_BYTES).toBe(8192);
  });

  it.each([
    ["8192（ちょうど）", "8192", true],
    ["0", "0", true],
    ["8193", "8193", false],
    ["桁の多い値", "99999999999999999999", false],
    ["無い（null。長さの分からない要求は、読むときに上限で止める）", null, true],
    ["空", "", false],
    ["数でない", "abc", false],
    ["負", "-1", false],
    ["小数", "1.5", false],
    ["指数", "1e3", false],
  ])("Content-Length が %s なら %s", (_label, value, expected) => {
    expect(isNameFormBodySizeAcceptable(value)).toBe(expected);
  });
});

describe("nameFromGoogle（Google の名前から新しいユーザーの名前を作る）", () => {
  it("前後の空白を除く", () => {
    expect(nameFromGoogle("  花子 ")).toBe("花子");
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["空", ""],
    ["空白だけ", "  　 "],
  ])("名前が無い（null）: %s", (_name, input) => {
    expect(nameFromGoogle(input)).toBeNull();
  });

  it("50 書記素までならそのまま", () => {
    expect(nameFromGoogle("a".repeat(50))).toBe("a".repeat(50));
  });

  it("50 書記素を超えたら先頭の 50 書記素にする", () => {
    expect(nameFromGoogle("a".repeat(51))).toBe("a".repeat(50));
    expect(nameFromGoogle("a".repeat(80))).toBe("a".repeat(50));
  });

  it("前後の空白を除いてから数える（空白を含めて 51 でも、除けば 50 以下ならそのまま）", () => {
    expect(nameFromGoogle(" " + "a".repeat(50) + " ")).toBe("a".repeat(50));
  });

  it("書記素の途中で切らない", () => {
    const name = "a".repeat(49) + FAMILY + "z";
    expect(nameFromGoogle(name)).toBe("a".repeat(49) + FAMILY);

    const name2 = "a".repeat(49) + KA_DAKUTEN + "z";
    expect(nameFromGoogle(name2)).toBe("a".repeat(49) + KA_DAKUTEN);
  });
});
