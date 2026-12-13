// 残りの文字数（app/lib/char-count.ts。specs/007-error-notices の data-model.md の 4、research.md R-09、tasks.md T007）。
// 数え方はサーバーの検証と同じ countGraphemes（書記素の数。F3・F5 と同じ例で確かめる）。
import { describe, expect, it } from "vitest";

import { charCount } from "../app/lib/char-count";

/** ZWJ でつないだ家族の絵文字（書記素 1） */
const FAMILY = "👨‍👩‍👧‍👦";
/** 直前の文字に重なる結合文字（書記素を増やさない） */
const COMBINING_ACUTE = "́";

describe("charCount", () => {
  it("空", () => {
    expect(charCount("", 50)).toEqual({ count: 0, remaining: 50, over: 0 });
  });

  it("50 ちょうど", () => {
    expect(charCount("あ".repeat(50), 50)).toEqual({ count: 50, remaining: 0, over: 0 });
  });

  it("51（remaining が負、over が 1）", () => {
    expect(charCount("あ".repeat(51), 50)).toEqual({ count: 51, remaining: -1, over: 1 });
  });

  it("家族の絵文字は1つと数える", () => {
    expect(charCount(FAMILY, 50)).toEqual({ count: 1, remaining: 49, over: 0 });
    expect(charCount(FAMILY.repeat(50), 50)).toEqual({ count: 50, remaining: 0, over: 0 });
    expect(charCount(FAMILY.repeat(51), 50)).toEqual({ count: 51, remaining: -1, over: 1 });
  });

  it("結合文字は前の文字と1つに数える", () => {
    expect(charCount(`e${COMBINING_ACUTE}`, 50)).toEqual({ count: 1, remaining: 49, over: 0 });
    expect(charCount(`e${COMBINING_ACUTE.repeat(5)}x`, 50)).toEqual({ count: 2, remaining: 48, over: 0 });
  });

  it("説明の上限 500（501 で over 1。改行も1つ）", () => {
    expect(charCount("a".repeat(499) + "\n", 500)).toEqual({ count: 500, remaining: 0, over: 0 });
    expect(charCount("a".repeat(501), 500)).toEqual({ count: 501, remaining: -1, over: 1 });
  });

  it("大きく超えたとき", () => {
    expect(charCount("a".repeat(80), 50)).toEqual({ count: 80, remaining: -30, over: 30 });
  });
});
