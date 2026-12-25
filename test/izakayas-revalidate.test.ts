// 「次の10件を表示」の押下（shown だけが変わる、送信の無い移動）で、一覧と root の loader を呼ばない条件のテスト
// （app/routes/izakayas.tsx と app/root.tsx の shouldRevalidate。specs/008-izakaya-list-more の research.md S-01、
// contracts/http.md の「loader を呼ばない仕組み」、spec の FR-003・FR-015、tasks.md T003a）。
// 押下の navigate は defaultShouldRevalidate: false を渡す。root と一覧の shouldRevalidate は、送信の無い移動では
// 最後に defaultShouldRevalidate を返すので false になる。経路の関数は F8 で変えない（今のコードのまま通る）。
import type { ShouldRevalidateFunctionArgs } from "react-router";
import { describe, expect, it } from "vitest";

import { shouldRevalidate as rootShouldRevalidate } from "../app/root";
import { shouldRevalidate as listShouldRevalidate } from "../app/routes/izakayas";

const ORIGIN = "https://example.com";

function args(current: string, next: string, defaultShouldRevalidate: boolean): ShouldRevalidateFunctionArgs {
  return {
    currentUrl: new URL(current, ORIGIN),
    nextUrl: new URL(next, ORIGIN),
    currentParams: {},
    nextParams: {},
    defaultShouldRevalidate,
  } as ShouldRevalidateFunctionArgs;
}

const targets = [
  ["一覧（izakayas.tsx）", listShouldRevalidate],
  ["root", rootShouldRevalidate],
] as const;

/** 押下の移動（今の URL → shown だけを置き換えた URL）。言語の指定なし・旧サイトの utf8・前後に空白のある店名・空のタグの値を含む */
const PRESSES = [
  ["/izakayas?locale=ja", "/izakayas?locale=ja&shown=20"],
  ["/izakayas?locale=ja&shown=20", "/izakayas?locale=ja&shown=30"],
  ["/izakayas?locale=en", "/izakayas?locale=en&shown=20"],
  ["/izakayas", "/izakayas?shown=20"],
  ["/izakayas?utf8=%E2%9C%93&q%5Bname_cont%5D=abc&commit=x&locale=ja", "/izakayas?utf8=%E2%9C%93&q%5Bname_cont%5D=abc&commit=x&locale=ja&shown=20"],
  ["/izakayas?q%5Bname_cont%5D=+a+&q%5Btags_id_all%5D%5B%5D=&locale=ja", "/izakayas?q%5Bname_cont%5D=+a+&q%5Btags_id_all%5D%5B%5D=&locale=ja&shown=20"],
] as const;

describe.each(targets)("%s の shouldRevalidate（F8。shown だけが変わった送信の無い移動）", (_name, shouldRevalidate) => {
  it.each(PRESSES)("%s → %s で、defaultShouldRevalidate が false なら false", (current, next) => {
    expect(shouldRevalidate(args(current, next, false))).toBe(false);
  });

  it("描画の前の2回目の押下（古い location から、頼んだ件数 + 10 の URL への移動）も、defaultShouldRevalidate が false なら false", () => {
    expect(shouldRevalidate(args("/izakayas?locale=ja", "/izakayas?locale=ja&shown=30", false))).toBe(false);
    expect(shouldRevalidate(args("/izakayas?shown=20", "/izakayas?shown=30", false))).toBe(false);
  });

  it("同じ URL への移動も、defaultShouldRevalidate が false なら false", () => {
    expect(shouldRevalidate(args("/izakayas?locale=ja&shown=20", "/izakayas?locale=ja&shown=20", false))).toBe(false);
  });
});

describe("loader を呼ばないのは押下の navigate の指定による（経路の関数は shown を見ない）", () => {
  it("root: shown だけが変わっても、defaultShouldRevalidate が真なら真のまま（手で URL を変えた移動など）", () => {
    expect(rootShouldRevalidate(args("/izakayas?locale=ja", "/izakayas?locale=ja&shown=20", true))).toBe(true);
  });

  it("一覧: shown だけが変わっても、defaultShouldRevalidate が真なら真のまま（URL が同じときだけ false の決まりは F4 のまま）", () => {
    expect(listShouldRevalidate(args("/izakayas?locale=ja", "/izakayas?locale=ja&shown=20", true))).toBe(true);
    expect(listShouldRevalidate(args("/izakayas?locale=ja&shown=20", "/izakayas?locale=ja&shown=20", true))).toBe(false);
  });
});

// クチコミの送信（F23。specs/023-izakaya-reviews の contracts/http.md の 3、research.md R-04、tasks.md T030）: root は読み直さない（詳細だけを読み直す）
describe("root の shouldRevalidate（F23。クチコミの送信の後）", () => {
  function submission(formMethod: string, formAction: string, actionResult: unknown): ShouldRevalidateFunctionArgs {
    return { ...args("/izakayas/4?locale=ja", "/izakayas/4?locale=ja", true), formMethod, formAction, actionResult } as ShouldRevalidateFunctionArgs;
  }

  it("書く（POST /izakaya_reviews）・消す（DELETE /izakaya_reviews/<番号>）の後は、成功でも読み直さない", () => {
    expect(rootShouldRevalidate(submission("POST", "/izakaya_reviews?locale=ja", { ok: true }))).toBe(false);
    expect(rootShouldRevalidate(submission("POST", "/izakaya_reviews", { ok: true }))).toBe(false);
    expect(rootShouldRevalidate(submission("DELETE", "/izakaya_reviews/12?locale=en", { ok: true }))).toBe(false);
  });

  it("消す口の 404 の値でも読み直さない（詳細だけを読み直す）", () => {
    expect(rootShouldRevalidate(submission("DELETE", "/izakaya_reviews/12?locale=ja", { ok: false, error: "not_found" }))).toBe(false);
  });

  it("ほかの送り先（形の違う経路）は今のまま", () => {
    expect(rootShouldRevalidate(submission("POST", "/izakaya_reviews_x", { ok: true }))).toBe(true);
    expect(rootShouldRevalidate(submission("DELETE", "/izakaya_reviews", { ok: true }))).toBe(true);
  });
});

// チェックインの送信（F24。specs/024-izakaya-checkins の contracts/http.md の 5、tasks.md T018）: root は読み直さない
describe("root の shouldRevalidate（F24。チェックインの送信の後）", () => {
  function submission(formMethod: string, formAction: string, actionResult: unknown): ShouldRevalidateFunctionArgs {
    return { ...args("/izakayas/9?locale=ja", "/izakayas/9?locale=ja", true), formMethod, formAction, actionResult } as ShouldRevalidateFunctionArgs;
  }

  it("POST /izakaya_checkins の後は、作った・済み・断られたのどれでも読み直さない", () => {
    expect(rootShouldRevalidate(submission("POST", "/izakaya_checkins?locale=ja", { ok: true, status: "created" }))).toBe(false);
    expect(rootShouldRevalidate(submission("POST", "/izakaya_checkins?locale=en", { ok: true, status: "already" }))).toBe(false);
    expect(rootShouldRevalidate(submission("POST", "/izakaya_checkins", { ok: false, error: "no_location" }))).toBe(false);
  });

  it("ほかの送り先（形の違う経路）は今のまま", () => {
    expect(rootShouldRevalidate(submission("POST", "/izakaya_checkins_x", { ok: true }))).toBe(true);
  });
});
