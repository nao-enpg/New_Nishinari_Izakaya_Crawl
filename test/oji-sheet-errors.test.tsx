// おぢのシートの失敗の知らせとログインの案内（app/components/oji-sheet.tsx の OjiErrorView・OjiLoginRequiredView・ojiFailureState。
// specs/010-oji-consult の spec.md の US4、FR-014・FR-015・FR-019・FR-020、contracts/http.md の 1、contracts/screens.md の 2、
// data-model.md の 5、research.md R-07・R-12、tasks.md T033）。
// Radix の Sheet は portal なので、状態ごとの部品を直接描く（data-model.md の 5）。workerd には DOM が無いので、確かめるのはサーバーの描画と、
// 応答をシートの状態に替える純粋な関数だけ。ボタンを押してからの流れ（口を呼ばない・ログインして戻る・上限・失敗）は E2E（e2e/oji-consult.spec.ts の T032）。
// 合成データだけを使う（時刻と画面の道は架空のもの）。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";

import { OjiErrorView, OjiLoginRequiredView, ojiFailureState, type OjiSheetState } from "../app/components/oji-sheet";
import { messages, type Locale } from "../app/i18n";
import { fillMessage } from "../app/i18n/fill";
import { OJI_USER_DAILY_LIMIT } from "../app/lib/oji/limits";

type ErrorState = Extract<OjiSheetState, { kind: "error" }>;
type Reason = ErrorState["reason"];

const REASONS: readonly Reason[] = ["limited_user", "limited_site", "resting", "no_izakayas", "timeout", "failed", "network"];
/** 「もう一度相談する」を出す理由（contracts/screens.md の 2。上限・休み・店が無いとき以外） */
const RETRY_REASONS: readonly Reason[] = ["timeout", "failed", "network"];
const NO_RETRY_REASONS: readonly Reason[] = ["limited_user", "limited_site", "resting", "no_izakayas"];

/** 次の日本時間 0 時（2026-12-17 0:00 JST = 2026-12-16 15:00 UTC）。合成の値 */
const RETRY_AT = "2026-12-16T15:00:00.000Z";

function renderError(locale: Locale, state: ErrorState, options: { retryDisabled?: boolean } = {}): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/izakayas?locale=${locale}`]}>
      <OjiErrorView state={state} t={messages[locale]} onRetry={() => {}} retryDisabled={options.retryDisabled ?? false} />
    </MemoryRouter>,
  );
}

function renderLogin(entry: string, locale: Locale): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[entry]}>
      <OjiLoginRequiredView t={messages[locale]} />
    </MemoryRouter>,
  );
}

/** 理由ごとの本文（辞書の案。上限の人の文は回数の上限を埋める） */
function reasonText(locale: Locale, reason: Reason): string {
  const text = messages[locale].oji.sheet.errors[reason];
  return fillMessage(text, { limit: OJI_USER_DAILY_LIMIT });
}

/** React が逃がした文（& < > " '）に合わせる */
const escapeHtml = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");

/** role="alert" の要素の中身（1つだけのはず） */
function alertBlocks(html: string): string[] {
  return [...html.matchAll(/<div[^>]*role="alert"[^>]*>(.*?)<\/div>/g)].map((m) => m[1]!);
}

const retryButtons = (html: string, locale: Locale) =>
  [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].filter((m) => m[2] === messages[locale].oji.sheet.retry);

describe("失敗の知らせ（OjiErrorView。FR-015・FR-019）", () => {
  for (const locale of ["ja", "en"] as const) {
    it.each(REASONS)(`${locale}: %s は、理由ごとの文が role="alert" の知らせの中に1つだけ出る（F7 の帯と同じ読み上げ）`, (reason) => {
      const html = renderError(locale, { kind: "error", reason });
      const alerts = alertBlocks(html);
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toContain(escapeHtml(reasonText(locale, reason)));
      // 理由ごとに違う文（ほかの理由の文が混ざらない）
      for (const other of REASONS.filter((r) => r !== reason)) expect(alerts[0]).not.toContain(escapeHtml(reasonText(locale, other)));
    });
  }

  it("理由ごとの文は、日本語と英語のそれぞれで、どれも違う", () => {
    for (const locale of ["ja", "en"] as const) {
      const texts = REASONS.map((reason) => reasonText(locale, reason));
      expect(new Set(texts).size).toBe(REASONS.length);
    }
  });

  // F11 で 20 → 10 に下げた（specs/011-oji-variety の FR-021a・S-08、tasks.md T020a）
  it("1人の上限の文は、1日の回数（10）を出す", () => {
    expect(OJI_USER_DAILY_LIMIT).toBe(10);
    expect(reasonText("ja", "limited_user")).toContain("1人1日10回まで");
    expect(reasonText("en", "limited_user")).toContain("up to 10 times a day");
    expect(renderError("ja", { kind: "error", reason: "limited_user" })).not.toContain("{limit}");
  });

  it.each(RETRY_REASONS)("%s には「もう一度相談する」（type=button）が出る。送っている間は押せない", (reason) => {
    for (const locale of ["ja", "en"] as const) {
      const buttons = retryButtons(renderError(locale, { kind: "error", reason }), locale);
      expect(buttons).toHaveLength(1);
      expect(buttons[0]![1]).toContain('type="button"');
      expect(buttons[0]![1]).not.toMatch(/\sdisabled=""/);
    }
    const disabled = retryButtons(renderError("ja", { kind: "error", reason }, { retryDisabled: true }), "ja");
    expect(disabled[0]![1]).toMatch(/\sdisabled=""/);
  });

  it.each(NO_RETRY_REASONS)("%s には「もう一度相談する」が出ない（上限・休み・店が無い）", (reason) => {
    for (const locale of ["ja", "en"] as const) {
      const html = renderError(locale, { kind: "error", reason, retryAt: RETRY_AT });
      expect(retryButtons(html, locale)).toHaveLength(0);
      expect(html).not.toContain("<button");
    }
  });
});

describe("いつからまた使えるか（retryAt を日本時間で出す。FR-015、contracts/http.md の 1 の 429）", () => {
  it.each([
    ["ja", "limited_user", RETRY_AT, "12月17日 0:00（日本時間）から、また相談できます。"],
    ["ja", "limited_site", RETRY_AT, "12月17日 0:00（日本時間）から、また相談できます。"],
    ["en", "limited_user", RETRY_AT, "You can ask again from Dec 17, 0:00 (Japan time)."],
    ["en", "limited_site", RETRY_AT, "You can ask again from Dec 17, 0:00 (Japan time)."],
    // 年をまたぐ（2027-01-01 0:00 JST = 2026-12-31 15:00 UTC）
    ["ja", "limited_user", "2026-12-31T15:00:00.000Z", "1月1日 0:00（日本時間）から、また相談できます。"],
    ["en", "limited_user", "2026-12-31T15:00:00.000Z", "You can ask again from Jan 1, 0:00 (Japan time)."],
    // 日本時間の日付が UTC と違う（UTC の 12-16 だが、日本時間では 12-17 の 8:05）
    ["ja", "limited_site", "2026-12-16T23:05:00.000Z", "12月17日 8:05（日本時間）から、また相談できます。"],
  ] as const)("%s・%s・%s → %s", (locale, reason, retryAt, expected) => {
    const alerts = alertBlocks(renderError(locale, { kind: "error", reason, retryAt }));
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toContain(escapeHtml(expected));
  });

  it("retryAt が無い・読めないときは、時刻の文を出さない（理由の文だけ）", () => {
    for (const retryAt of [undefined, "not-a-date", ""]) {
      const html = renderError("ja", { kind: "error", reason: "limited_user", ...(retryAt === undefined ? {} : { retryAt }) });
      expect(html).toContain(escapeHtml(reasonText("ja", "limited_user")));
      expect(html).not.toContain("日本時間");
      expect(html).not.toContain("NaN");
    }
  });

  it("上限でない理由には、retryAt があっても時刻の文を出さない", () => {
    const html = renderError("ja", { kind: "error", reason: "resting", retryAt: RETRY_AT });
    expect(html).not.toContain("日本時間");
  });
});

describe("ログインの案内（OjiLoginRequiredView。FR-014、research.md R-12）", () => {
  it.each([
    ["/izakayas?locale=ja", "ja", "/login?locale=ja&return_to=%2Fizakayas%3Flocale%3Dja"],
    ["/izakayas?tag=1&tag=2&locale=en", "en", "/login?locale=en&return_to=%2Fizakayas%3Ftag%3D1%26tag%3D2%26locale%3Den"],
    ["/plans/3?locale=ja", "ja", "/login?locale=ja&return_to=%2Fplans%2F3%3Flocale%3Dja"],
    ["/", "ja", "/login?locale=ja&return_to=%2F"],
  ] as const)("%s では、ログインの画面へのリンクの戻り先が今の画面（F9 のナビの「ログイン」と同じ）: %s", (entry, locale, href) => {
    const html = renderLogin(entry, locale);
    const links = [...html.matchAll(/<a([^>]*)>([^<]*)<\/a>/g)];
    expect(links).toHaveLength(1);
    expect(links[0]![1]).toContain(`href="${escapeHtml(href)}"`);
    // ボタンの文字は「ログイン画面に進む」（Issue #67。ナビの「ログイン」とは別の文言）
    expect(links[0]![2]).toBe(messages[locale].oji.sheet.login_button);
  });

  it("案内の文言とボタンの文字（Issue #67。2026-12-20 Nao 承認の日本語）", () => {
    expect(messages.ja.oji.sheet.login_required).toBe("Googleアカウントでログインすると、おぢに相談できます。");
    expect(messages.ja.oji.sheet.login_button).toBe("ログイン画面に進む");
    expect(messages.en.oji.sheet.login_button).not.toBe(messages.en.nav.login);
  });

  it("文とボタンをシートの真ん中にそろえる（Issue #67）", () => {
    const html = renderLogin("/izakayas?locale=ja", "ja");
    const root = html.match(/^<div class="([^"]*)"/)?.[1] ?? "";
    expect(root.split(" ")).toEqual(expect.arrayContaining(["items-center", "text-center"]));
  });

  it("ログインすると相談できることを伝える（日本語と英語）", () => {
    expect(renderLogin("/?locale=ja", "ja")).toContain(escapeHtml(messages.ja.oji.sheet.login_required));
    expect(renderLogin("/?locale=en", "en")).toContain(escapeHtml(messages.en.oji.sheet.login_required));
  });

  it("相談の口を呼ぶボタンは無い（リンクだけ）", () => {
    expect(renderLogin("/?locale=ja", "ja")).not.toContain("<button");
  });
});

describe("口の応答をシートの状態に替える（ojiFailureState。contracts/http.md の 1、data-model.md の 5）", () => {
  const response = (status: number, body: unknown) => ({ kind: "response" as const, status, body });

  it.each([
    ["401 unauthenticated → ログインの案内", response(401, { ok: false, error: "unauthenticated" }), { kind: "login_required" }],
    [
      "429 limited（その人）→ limited_user と retryAt",
      response(429, { ok: false, error: "limited", scope: "user", retryAt: RETRY_AT }),
      { kind: "error", reason: "limited_user", retryAt: RETRY_AT },
    ],
    [
      "429 limited（サイト）→ limited_site と retryAt",
      response(429, { ok: false, error: "limited", scope: "site", retryAt: RETRY_AT }),
      { kind: "error", reason: "limited_site", retryAt: RETRY_AT },
    ],
    ["503 resting", response(503, { ok: false, error: "resting" }), { kind: "error", reason: "resting" }],
    ["503 no_izakayas", response(503, { ok: false, error: "no_izakayas" }), { kind: "error", reason: "no_izakayas" }],
    ["504 timeout", response(504, { ok: false, error: "timeout" }), { kind: "error", reason: "timeout" }],
    ["502 failed", response(502, { ok: false, error: "failed" }), { kind: "error", reason: "failed" }],
    ["400 invalid → failed", response(400, { ok: false, error: "invalid" }), { kind: "error", reason: "failed" }],
    ["400 rejected → failed", response(400, { ok: false, error: "rejected" }), { kind: "error", reason: "failed" }],
    ["404 not_found → failed", response(404, { ok: false, error: "not_found" }), { kind: "error", reason: "failed" }],
    ["409 conflict → failed", response(409, { ok: false, error: "conflict" }), { kind: "error", reason: "failed" }],
    ["500 server → failed", response(500, { ok: false, error: "server" }), { kind: "error", reason: "failed" }],
    ["知らない 4xx → failed", response(418, { ok: false, error: "teapot" }), { kind: "error", reason: "failed" }],
    ["error の無い 5xx → failed", response(503, {}), { kind: "error", reason: "failed" }],
    ["200 で形の違う本文 → failed", response(200, { ok: true }), { kind: "error", reason: "failed" }],
    ["JSON でない応答・通信の失敗 → network", { kind: "network" as const }, { kind: "error", reason: "network" }],
    ["本文がオブジェクトでない → network", response(502, "<html>"), { kind: "error", reason: "network" }],
  ] as const)("%s", (_name, result, expected) => {
    expect(ojiFailureState(result)).toEqual(expected);
  });

  it("429 の retryAt が文字でなければ、retryAt を持たない", () => {
    expect(ojiFailureState(response(429, { ok: false, error: "limited", scope: "user", retryAt: 123 }))).toEqual({
      kind: "error",
      reason: "limited_user",
    });
  });

  it("401 は本文に関わらずログインの案内（JSON でない 401 も）", () => {
    expect(ojiFailureState(response(401, {}))).toEqual({ kind: "login_required" });
    expect(ojiFailureState(response(401, null))).toEqual({ kind: "login_required" });
  });
});
