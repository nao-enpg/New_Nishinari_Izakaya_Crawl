// 計測に送る URL（app/lib/analytics-location.ts。specs/004-izakaya の research.md R-12、data-model.md の 2「計測の URL」、FR-028）。
// 許可したクエリ（locale・q[name_cont]・q[tags_id_all][]）だけを元の順で残す。合成の値だけを使う。
// F8（specs/008-izakaya-list-more の contracts/head.md、research.md R-06、FR-011）: page_view は、計測に送る URL（絞った URL）が
// 前に送ったものから変わったときだけ送る（shouldSendPageView）。
import { describe, expect, it } from "vitest";

import { analyticsPageLocation, shouldSendPageView } from "../app/lib/analytics-location";

const ORIGIN = "https://nishinari.example";

describe("analyticsPageLocation", () => {
  it("許可した 3 つだけを、元の順で残す", () => {
    expect(
      analyticsPageLocation(`${ORIGIN}/izakayas?q%5Btags_id_all%5D%5B%5D=2&locale=en&q%5Bname_cont%5D=a+b&q%5Btags_id_all%5D%5B%5D=1`),
    ).toBe(`${ORIGIN}/izakayas?q%5Btags_id_all%5D%5B%5D=2&locale=en&q%5Bname_cont%5D=a+b&q%5Btags_id_all%5D%5B%5D=1`);
  });

  it("エンコードされていない `[]` の形も、キーとして読んで残す", () => {
    expect(analyticsPageLocation(`${ORIGIN}/izakayas?q[name_cont]=abc&q[tags_id_all][]=3`)).toBe(
      `${ORIGIN}/izakayas?q[name_cont]=abc&q[tags_id_all][]=3`,
    );
  });

  it("lat・lng・q[s]・return_to・ほかは落とす", () => {
    expect(
      analyticsPageLocation(
        `${ORIGIN}/izakayas?lat=34.1&locale=ja&lng=135.2&q%5Bs%5D=name+desc&return_to=%2Fprofile&q%5Bname_cont%5D=abc&q%5Bid_eq%5D=1&utm=x`,
      ),
    ).toBe(`${ORIGIN}/izakayas?locale=ja&q%5Bname_cont%5D=abc`);
  });

  it("/login の return_to は落とす", () => {
    expect(analyticsPageLocation(`${ORIGIN}/login?locale=en&return_to=%2Fizakayas%3Flat%3D1`)).toBe(`${ORIGIN}/login?locale=en`);
  });

  it("クエリが全部落ちたら ? を付けない", () => {
    expect(analyticsPageLocation(`${ORIGIN}/izakayas?lat=1&lng=2`)).toBe(`${ORIGIN}/izakayas`);
    expect(analyticsPageLocation(`${ORIGIN}/login?return_to=%2Fprofile`)).toBe(`${ORIGIN}/login`);
  });

  it("クエリが無い URL・空のクエリはそのまま（? を付けない）", () => {
    expect(analyticsPageLocation(`${ORIGIN}/`)).toBe(`${ORIGIN}/`);
    expect(analyticsPageLocation(`${ORIGIN}/izakayas?`)).toBe(`${ORIGIN}/izakayas`);
  });

  it("キーが名前の一部だけ合うもの（locale2・xlocale・LOCALE）は落とす", () => {
    expect(analyticsPageLocation(`${ORIGIN}/a?locale2=1&xlocale=2&LOCALE=3&locale=en`)).toBe(`${ORIGIN}/a?locale=en`);
  });

  it("エンコードされたキー（lo%63ale）は locale として残し、la%74 は落とす", () => {
    expect(analyticsPageLocation(`${ORIGIN}/a?lo%63ale=en&la%74=1`)).toBe(`${ORIGIN}/a?lo%63ale=en`);
  });

  it("同じキーが複数あれば、すべて元の順で残す", () => {
    expect(analyticsPageLocation(`${ORIGIN}/a?locale=ja&lat=1&locale=en`)).toBe(`${ORIGIN}/a?locale=ja&locale=en`);
  });

  it("# 以降は送らない", () => {
    expect(analyticsPageLocation(`${ORIGIN}/a?locale=en#frag?lat=1`)).toBe(`${ORIGIN}/a?locale=en`);
  });

  it("パスは変えない", () => {
    expect(analyticsPageLocation(`${ORIGIN}/izakayas/12?lat=1&locale=en`)).toBe(`${ORIGIN}/izakayas/12?locale=en`);
  });
});

describe("shouldSendPageView（F8 の R-06、FR-011）", () => {
  it("前に送ったものが無い（null。最初の描画）なら送る", () => {
    expect(shouldSendPageView(null, `${ORIGIN}/izakayas?locale=ja`)).toBe(true);
    expect(shouldSendPageView(null, `${ORIGIN}/`)).toBe(true);
  });

  it("絞った URL が前に送ったものと同じなら送らない", () => {
    expect(shouldSendPageView(`${ORIGIN}/izakayas?locale=ja`, `${ORIGIN}/izakayas?locale=ja`)).toBe(false);
  });

  it("絞った URL が違えば送る（パス・許可したクエリの値・許可したクエリの有無）", () => {
    expect(shouldSendPageView(`${ORIGIN}/izakayas?locale=ja`, `${ORIGIN}/contact?locale=ja`)).toBe(true);
    expect(shouldSendPageView(`${ORIGIN}/izakayas?locale=ja`, `${ORIGIN}/izakayas?locale=en`)).toBe(true);
    expect(shouldSendPageView(`${ORIGIN}/izakayas?locale=ja`, `${ORIGIN}/izakayas?locale=ja&q%5Btags_id_all%5D%5B%5D=1`)).toBe(true);
    expect(shouldSendPageView(`${ORIGIN}/izakayas?locale=ja&q%5Bname_cont%5D=a`, `${ORIGIN}/izakayas?locale=ja`)).toBe(true);
  });

  it("shown だけが違う移動（「次の10件を表示」）では送らない", () => {
    const sent = analyticsPageLocation(`${ORIGIN}/izakayas?locale=ja`);
    expect(shouldSendPageView(sent, `${ORIGIN}/izakayas?locale=ja&shown=20`)).toBe(false);
    expect(shouldSendPageView(sent, `${ORIGIN}/izakayas?locale=ja&shown=30`)).toBe(false);
    const sentWithQuery = analyticsPageLocation(`${ORIGIN}/izakayas?locale=ja&q%5Bname_cont%5D=a&shown=20`);
    expect(shouldSendPageView(sentWithQuery, `${ORIGIN}/izakayas?locale=ja&q%5Bname_cont%5D=a&shown=30`)).toBe(false);
  });

  it("return_to だけが違う移動（/login）では送らない", () => {
    const sent = analyticsPageLocation(`${ORIGIN}/login?locale=en&return_to=%2Fprofile`);
    expect(shouldSendPageView(sent, `${ORIGIN}/login?locale=en&return_to=%2Fizakayas`)).toBe(false);
  });

  it("# だけが違う移動では送らない", () => {
    const sent = analyticsPageLocation(`${ORIGIN}/izakayas?locale=ja`);
    expect(shouldSendPageView(sent, `${ORIGIN}/izakayas?locale=ja#izakaya-14`)).toBe(false);
    expect(shouldSendPageView(analyticsPageLocation(`${ORIGIN}/izakayas?locale=ja#izakaya-14`), `${ORIGIN}/izakayas?locale=ja#izakaya-24`)).toBe(
      false,
    );
  });
});

describe("random は計測に送らない（F13 の FR-009、R-05）", () => {
  it("random を落とす", () => {
    expect(analyticsPageLocation(`${ORIGIN}/izakayas?locale=ja&random=12345&shown=20`)).toBe(`${ORIGIN}/izakayas?locale=ja`);
  });

  it("種だけが URL に書き込まれる移動では page_view を送らない", () => {
    expect(shouldSendPageView(`${ORIGIN}/izakayas?locale=ja`, `${ORIGIN}/izakayas?locale=ja&random=12345`)).toBe(false);
    expect(shouldSendPageView(`${ORIGIN}/izakayas?locale=ja`, `${ORIGIN}/izakayas?locale=ja&random=777`)).toBe(false);
  });
});
