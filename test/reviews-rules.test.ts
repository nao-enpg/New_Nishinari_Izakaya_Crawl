// クチコミの決まり（app/lib/reviews/rules.ts。specs/023-izakaya-reviews の data-model.md の 6、research.md R-05・R-07・R-08・R-10・R-14、
// S-02 の A、tasks.md T002）。純粋な関数だけ。合成の値だけを使う。
import { describe, expect, it } from "vitest";

import {
  REVIEW_BODY_MAX_CODE_UNITS,
  REVIEW_BODY_MAX_GRAPHEMES,
  REVIEW_DAILY_LIMIT,
  REVIEW_DESTROY_MAX_BYTES,
  REVIEW_FORM_MAX_BYTES,
  REVIEW_LIST_INITIAL,
  REVIEW_LIST_MAX,
  REVIEW_LIST_STEP,
  formatReviewDate,
  isReviewRequestId,
  isReviewSubmission,
  newReviewRequestId,
  normalizeReviewBody,
  reviewAuthorLabel,
  validateReviewForm,
  visibleReviewCount,
} from "../app/lib/reviews/rules";

/** 家族の絵文字（ZWJ でつないだ書記素 1 つ） */
const FAMILY = "👨‍👩‍👧‍👦";
/** 国旗（地域指示記号 2 つ） */
const JAPAN_FLAG = "🇯🇵";
/** イングランドの旗（黒旗 + タグ文字の並び + 終わりのタグ） */
const ENGLAND_FLAG = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";
/** 異体字セレクタの付いた文字（U+FE0F と、漢字の異体字 U+E0100） */
const HEART_VS16 = "❤\uFE0F";
const KANJI_IVS = "葛\u{E0100}";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("決まりの値（data-model.md の 6）", () => {
  it("8つの定数", () => {
    expect(REVIEW_BODY_MAX_GRAPHEMES).toBe(200);
    expect(REVIEW_BODY_MAX_CODE_UNITS).toBe(2000);
    expect(REVIEW_FORM_MAX_BYTES).toBe(32_768);
    expect(REVIEW_DESTROY_MAX_BYTES).toBe(1024);
    expect(REVIEW_DAILY_LIMIT).toBe(10);
    expect(REVIEW_LIST_INITIAL).toBe(5);
    expect(REVIEW_LIST_STEP).toBe(10);
    expect(REVIEW_LIST_MAX).toBe(50);
  });
});

describe("normalizeReviewBody（research.md R-07）", () => {
  it("改行を \\n にそろえる（\\r\\n・\\r・U+2028・U+2029）", () => {
    expect(normalizeReviewBody("あ\r\nい\rう\u2028え\u2029お")).toBe("あ\nい\nう\nえ\nお");
  });

  it.each([
    ["タブ", "\t"],
    ["C0 の制御文字", "\u0001"],
    ["縦タブ", "\u000B"],
    ["改ページ", "\u000C"],
    ["DEL", "\u007F"],
    ["C1 の制御文字", "\u0085"],
    ["C1 の制御文字（U+009F）", "\u009F"],
    ["ゼロ幅の空白", "\u200B"],
    ["単語をつなぐ文字", "\u2060"],
    ["BOM", "\uFEFF"],
    ["ソフトハイフン", "\u00AD"],
    ["LRM", "\u200E"],
    ["RLM", "\u200F"],
    ["LRE", "\u202A"],
    ["RLO", "\u202E"],
    ["LRI", "\u2066"],
    ["PDI", "\u2069"],
    ["アラビア文字の印", "\u061C"],
    ["注釈の文字（U+FFF9）", "\uFFF9"],
    ["注釈の文字（U+FFFB）", "\uFFFB"],
    ["モンゴル文字の母音の区切り", "\u180E"],
    // 一覧に無い Cf の文字（文字の種類で決めていることの確かめ）
    ["一覧に無い書式の文字（U+206A）", "\u206A"],
  ])("%s を除く", (_label, ch) => {
    expect(normalizeReviewBody(`う${ch}ま${ch}い`)).toBe("うまい");
  });

  it("ZWJ・ZWNJ・異体字セレクタは残す（家族の絵文字・国旗・異体字の付いた文字が壊れない）", () => {
    const text = `${FAMILY}${JAPAN_FLAG}${HEART_VS16}${KANJI_IVS}ab\u200Ccd\u200Def`;
    expect(normalizeReviewBody(text)).toBe(text);
  });

  it("イングランドの旗（黒旗に続く旗の並び）の中のタグ文字は残す", () => {
    expect(normalizeReviewBody(`旗${ENGLAND_FLAG}です`)).toBe(`旗${ENGLAND_FLAG}です`);
  });

  it("旗の並びの外のタグ文字は除く（文の途中・黒旗の無い所・U+E007F で終わらない並び）", () => {
    expect(normalizeReviewBody("う\u{E0061}\u{E0062}まい")).toBe("うまい");
    expect(normalizeReviewBody("\u{E0067}\u{E0062}\u{E007F}うまい")).toBe("うまい");
    // 終わりのタグが無い: 黒旗だけ残り、タグ文字は除く
    expect(normalizeReviewBody("\u{1F3F4}\u{E0067}\u{E0062}うまい")).toBe("\u{1F3F4}うまい");
    // 旗の後ろに続くタグ文字（並びの外）は除く
    expect(normalizeReviewBody(`${ENGLAND_FLAG}\u{E0061}x`)).toBe(`${ENGLAND_FLAG}x`);
  });

  it("旗とみなすのは、地域の符号の形（数字・小文字のタグ文字が2〜6個）だけ。長い並びや大文字・記号のタグ文字は、黒旗の後ろでも除く", () => {
    // 見えない文（タグ文字で書いた "hiddenmessage"）を黒旗の後ろに隠す
    const hidden = [..."hiddenmessage"].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join("");
    expect(normalizeReviewBody(`\u{1F3F4}${hidden}\u{E007F}うまい`)).toBe("\u{1F3F4}うまい");
    // 7個は長すぎる
    expect(normalizeReviewBody("\u{1F3F4}\u{E0061}\u{E0062}\u{E0063}\u{E0064}\u{E0065}\u{E0066}\u{E0067}\u{E007F}x")).toBe("\u{1F3F4}x");
    // 大文字（U+E0041）・空白（U+E0020）のタグ文字は地域の符号に使わない
    expect(normalizeReviewBody("\u{1F3F4}\u{E0047}\u{E0042}\u{E007F}x")).toBe("\u{1F3F4}x");
    expect(normalizeReviewBody("\u{1F3F4}\u{E0020}\u{E0062}\u{E007F}x")).toBe("\u{1F3F4}x");
    // 1個は短すぎる
    expect(normalizeReviewBody("\u{1F3F4}\u{E0067}\u{E007F}x")).toBe("\u{1F3F4}x");
    // ウェールズ（gbwls）・スコットランド（gbsct）は残る
    const wales = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0077}\u{E006C}\u{E0073}\u{E007F}";
    expect(normalizeReviewBody(`${wales}x`)).toBe(`${wales}x`);
  });

  it("各行の末尾の空白を除き、空白だけの行を空行にする", () => {
    expect(normalizeReviewBody("一行目  \n 　 \n三行目\u3000")).toBe("一行目\n\n三行目");
  });

  it("\\n が4つ以上続くと3つにする（空行は2行まで）", () => {
    expect(normalizeReviewBody("あ\n\n\nい")).toBe("あ\n\n\nい");
    expect(normalizeReviewBody("あ\n\n\n\nい")).toBe("あ\n\n\nい");
    expect(normalizeReviewBody("あ\n\n\n\n\n\n\nい")).toBe("あ\n\n\nい");
    // 空白だけの行も空行として詰める
    expect(normalizeReviewBody("あ\n \n\t\n　\n\nい")).toBe("あ\n\n\nい");
  });

  it("前後の空白と全角の空白・改行を除く（行の頭の空白は残す）", () => {
    expect(normalizeReviewBody(" \n　うまい\n  安い\n\n ")).toBe("うまい\n  安い");
  });

  it("NFC にしない（結合文字のまま保つ）", () => {
    const decomposed = "e\u0301";
    expect(normalizeReviewBody(decomposed)).toBe(decomposed);
    expect(normalizeReviewBody("か\u3099")).toBe("か\u3099");
  });

  it("HTML のような文字はそのまま（加工しない）", () => {
    expect(normalizeReviewBody("<b>太字</b> & \"引用\"")).toBe("<b>太字</b> & \"引用\"");
  });
});

describe("validateReviewForm", () => {
  it("通ったときは整えた後の本文と名前の出し方を返す", () => {
    expect(validateReviewForm({ body: "  うまい\r\n安い  ", display: "anonymous" })).toEqual({
      ok: true,
      value: { body: "うまい\n安い", display: "anonymous" },
    });
    expect(validateReviewForm({ body: "うまい", display: "named" })).toEqual({ ok: true, value: { body: "うまい", display: "named" } });
  });

  it.each([
    ["空", ""],
    ["空白だけ", " \n\t　 \r\n"],
    ["除く見えない文字だけ", "\u200B\uFEFF\u202E"],
    ["残した見えない文字だけ（ZWJ・ZWNJ・異体字セレクタ）", "\u200D\u200C\uFE0F\u{E0100}"],
    ["ハングルの埋め字（U+3164）だけ", "\u3164"],
    ["ハングルの埋め字（U+115F）だけ", "\u115F"],
    ["ハングルの埋め字（U+1160）だけ", "\u1160"],
    ["半角のハングルの埋め字（U+FFA0）だけ", "\uFFA0"],
    ["点字の空白（U+2800）だけ", "\u2800"],
    ["見た目が空白の文字と空白を混ぜたもの", " \u3164\n\u2800 \uFFA0\u200D"],
  ])("%s は blank", (_label, body) => {
    expect(validateReviewForm({ body, display: "anonymous" })).toEqual({ ok: false, reasons: ["blank"] });
  });

  it("本文が無い（null・undefined）も blank", () => {
    expect(validateReviewForm({ body: null, display: "named" })).toEqual({ ok: false, reasons: ["blank"] });
    expect(validateReviewForm({ body: undefined, display: "named" })).toEqual({ ok: false, reasons: ["blank"] });
  });

  it("見た目が空白の文字にほかの文字が付いていれば通り、その文字は除かずに残る", () => {
    expect(validateReviewForm({ body: "\u3164うまい\u2800", display: "anonymous" })).toEqual({
      ok: true,
      value: { body: "\u3164うまい\u2800", display: "anonymous" },
    });
  });

  it("整えた後の書記素 200 は通り、201 は too_long", () => {
    expect(validateReviewForm({ body: "あ".repeat(200), display: "anonymous" }).ok).toBe(true);
    // 家族の絵文字は 1 書記素（UTF-16 で 11）。100 個と「あ」100 個で 200 書記素・長さ 1,200
    expect(validateReviewForm({ body: FAMILY.repeat(100) + "あ".repeat(100), display: "anonymous" }).ok).toBe(true);
    expect(validateReviewForm({ body: FAMILY.repeat(100) + "あ".repeat(101), display: "anonymous" })).toEqual({ ok: false, reasons: ["too_long"] });
    expect(validateReviewForm({ body: "あ".repeat(201), display: "anonymous" })).toEqual({ ok: false, reasons: ["too_long"] });
    // 整える前は 201 を超えていても、除く文字と前後の空白を除いた後で 200 なら通る
    expect(validateReviewForm({ body: `  ${"あ\u200B".repeat(200)}\n\n`, display: "anonymous" }).ok).toBe(true);
  });

  it("書記素を数える前に、整えた後の UTF-16 の長さが 2,000 を超えると too_long", () => {
    // 結合文字を重ねた 1 書記素で 2,001
    expect(validateReviewForm({ body: `e${"\u0301".repeat(2000)}`, display: "anonymous" })).toEqual({ ok: false, reasons: ["too_long"] });
    // ちょうど 2,000（10 の長さの書記素 200 個）は通る
    const tenUnits = `e${"\u0301".repeat(9)}`;
    expect(validateReviewForm({ body: tenUnits.repeat(200), display: "anonymous" }).ok).toBe(true);
  });

  it.each([[undefined], [null], [""], ["Named"], ["name"], ["anon"], [" anonymous"]])("display が %j なら display", (display) => {
    expect(validateReviewForm({ body: "うまい", display })).toEqual({ ok: false, reasons: ["display"] });
  });

  it("理由は重ねて返す（本文の理由が先）", () => {
    expect(validateReviewForm({ body: "", display: "x" })).toEqual({ ok: false, reasons: ["blank", "display"] });
    expect(validateReviewForm({ body: "あ".repeat(201), display: null })).toEqual({ ok: false, reasons: ["too_long", "display"] });
  });
});

describe("reviewAuthorLabel", () => {
  it("匿名は渡した「匿名」の文言、名前で出したものは名前のまま", () => {
    expect(reviewAuthorLabel({ anonymous: true }, "匿名")).toBe("匿名");
    expect(reviewAuthorLabel({ anonymous: true }, "Anonymous")).toBe("Anonymous");
    expect(reviewAuthorLabel({ anonymous: false, name: "合成の呑み助" }, "匿名")).toBe("合成の呑み助");
    expect(reviewAuthorLabel({ anonymous: false, name: "<b>名前</b>" }, "匿名")).toBe("<b>名前</b>");
  });
});

describe("formatReviewDate（research.md R-10）", () => {
  it("日本語は「2026年12月22日」、英語は Dec 22, 2026", () => {
    expect(formatReviewDate("2026-12-22", "ja")).toBe("2026年12月22日");
    expect(formatReviewDate("2026-12-22", "en")).toBe("Dec 22, 2026");
  });

  it("先頭の 0 を付けない", () => {
    expect(formatReviewDate("2027-01-05", "ja")).toBe("2027年1月5日");
    expect(formatReviewDate("2027-01-05", "en")).toBe("Jan 5, 2027");
  });

  it("月末・うるう日・年の境（時刻を使わないので日がずれない）", () => {
    expect(formatReviewDate("2026-12-31", "ja")).toBe("2026年12月31日");
    expect(formatReviewDate("2026-12-31", "en")).toBe("Dec 31, 2026");
    expect(formatReviewDate("2027-01-01", "en")).toBe("Jan 1, 2027");
    expect(formatReviewDate("2028-02-29", "ja")).toBe("2028年2月29日");
    expect(formatReviewDate("2026-04-30", "en")).toBe("Apr 30, 2026");
  });
});

describe("visibleReviewCount（S-02 の A。最初 5・10 ずつ・50 まで）", () => {
  it("最初（0 件を出している）は 5 件。5 件より少なければその数", () => {
    expect(visibleReviewCount(0, 30)).toBe(REVIEW_LIST_INITIAL);
    expect(visibleReviewCount(0, 3)).toBe(3);
    expect(visibleReviewCount(0, 0)).toBe(0);
  });

  it("「もっと見る」で 10 件ずつ足す。残りが 10 件より少なければ全部", () => {
    expect(visibleReviewCount(5, 30)).toBe(15);
    expect(visibleReviewCount(15, 30)).toBe(25);
    expect(visibleReviewCount(25, 30)).toBe(30);
    expect(visibleReviewCount(30, 30)).toBe(30);
  });

  it("50 件で止まる（渡された数が 50 を超えても）", () => {
    expect(visibleReviewCount(45, 50)).toBe(50);
    expect(visibleReviewCount(45, 60)).toBe(50);
    expect(visibleReviewCount(50, 60)).toBe(50);
    let shown = visibleReviewCount(0, 80);
    const steps = [shown];
    while (shown < Math.min(80, REVIEW_LIST_MAX)) {
      shown = visibleReviewCount(shown, 80);
      steps.push(shown);
    }
    expect(steps).toEqual([5, 15, 25, 35, 45, 50]);
  });
});

describe("isReviewSubmission", () => {
  it.each([
    ["POST", "/izakaya_reviews"],
    ["POST", "/izakaya_reviews?locale=ja"],
    ["post", "/izakaya_reviews?locale=en"],
    ["DELETE", "/izakaya_reviews/1"],
    ["DELETE", "/izakaya_reviews/123456789?locale=ja"],
    ["delete", "/izakaya_reviews/700001"],
  ])("%s %s は真", (method, action) => {
    expect(isReviewSubmission(method, action)).toBe(true);
  });

  it.each([
    ["POST", "/izakaya_reviews/1"],
    ["DELETE", "/izakaya_reviews"],
    ["DELETE", "/izakaya_reviews/0"],
    ["DELETE", "/izakaya_reviews/01"],
    ["DELETE", "/izakaya_reviews/1234567890"],
    ["DELETE", "/izakaya_reviews/1/x"],
    ["GET", "/izakaya_reviews"],
    ["PATCH", "/izakaya_reviews/1"],
    ["POST", "/izakaya_reviewsx"],
    ["POST", "/izakaya_plans?locale=ja"],
    ["POST", "/x/izakaya_reviews"],
    [undefined, "/izakaya_reviews"],
    ["POST", undefined],
  ])("%s %s は偽", (method, action) => {
    expect(isReviewSubmission(method, action)).toBe(false);
  });
});

describe("isReviewRequestId（小文字の UUID だけ）", () => {
  it("小文字の UUID は真", () => {
    expect(isReviewRequestId("0f8fad5b-d9cb-469f-a165-70867728950e")).toBe(true);
    expect(isReviewRequestId("00000000-0000-4000-8000-000000000001")).toBe(true);
  });

  it.each([
    ["大文字", "0F8FAD5B-D9CB-469F-A165-70867728950E"],
    ["波かっこ", "{0f8fad5b-d9cb-469f-a165-70867728950e}"],
    ["短い", "0f8fad5b-d9cb-469f-a165-70867728950"],
    ["長い", "0f8fad5b-d9cb-469f-a165-70867728950ee"],
    ["区切りが無い", "0f8fad5bd9cb469fa16570867728950e"],
    ["版が 0", "0f8fad5b-d9cb-069f-a165-70867728950e"],
    ["変種が違う", "0f8fad5b-d9cb-469f-c165-70867728950e"],
    ["前後の空白", " 0f8fad5b-d9cb-469f-a165-70867728950e"],
    ["空", ""],
  ])("%s は偽", (_label, value) => {
    expect(isReviewRequestId(value)).toBe(false);
  });

  it("文字でない値は偽", () => {
    expect(isReviewRequestId(null)).toBe(false);
    expect(isReviewRequestId(undefined)).toBe(false);
  });
});

describe("newReviewRequestId（research.md R-05。M1）", () => {
  it("randomUUID がある crypto ではその値を返す", () => {
    const fixed = "0f8fad5b-d9cb-469f-a165-70867728950e";
    expect(newReviewRequestId({ randomUUID: () => fixed, getRandomValues: () => fail() })).toBe(fixed);
  });

  it("randomUUID が無く getRandomValues だけの crypto でも、版 4・変種のビットを持つ小文字の UUID を返し、2回呼ぶと違う値", () => {
    let calls = 0;
    const fake = {
      getRandomValues: (bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> => {
        calls += 1;
        // 呼ぶたびに違う値で埋める（版と変種のビットが立っていない値も混ぜる）
        for (let i = 0; i < bytes.length; i += 1) bytes[i] = (i * 37 + calls * 101) & 0xff;
        return bytes;
      },
    };
    const first = newReviewRequestId(fake);
    const second = newReviewRequestId(fake);
    expect(first).toMatch(UUID);
    expect(second).toMatch(UUID);
    expect(isReviewRequestId(first)).toBe(true);
    expect(first).not.toBe(second);
  });

  it("引数を渡さなければ、この環境の crypto で小文字の UUID を作る", () => {
    const value = newReviewRequestId();
    expect(isReviewRequestId(value)).toBe(true);
    expect(newReviewRequestId()).not.toBe(value);
  });
});

function fail(): never {
  throw new Error("呼ばれないはず");
}
