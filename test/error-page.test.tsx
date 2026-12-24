// エラーページ（app/components/error-page.tsx と app/root.tsx の ErrorBoundary）。specs/007-error-notices の research.md R-11、
// contracts/screens.md の 6、data-model.md の 5、spec.md の US5・FR-010、tasks.md T046。
// - 通信の失敗の見分け方（isNetworkError）: エラーの応答でない TypeError で、navigator.onLine が false か、文が fetch の失敗の決まった文
//   （Chrome・Safari・Firefox）のときだけ。ほかの TypeError（画面のバグ）は通信と言わない
// - 通信の形: 状態コードの数字を出さず、errors.network_error.* とトップへのリンク
// - サーバーの描画（最初の表示）は今のまま状態コードで決める（TypeError でも 500 の形）。404・500 は今の形とキー。エラーの文・スタックを出さない
// workerd には DOM が無いので、ブラウザの中で通信の形を選ぶこと（navigator.onLine を読む）は E2E（e2e/error-notices.spec.ts の US5）で確かめる。
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { ErrorPage, isNetworkError } from "../app/components/error-page";
import { messages } from "../app/i18n";
import { ErrorBoundary } from "../app/root";

type Locale = "ja" | "en";

/** React Router のエラーの応答（isRouteErrorResponse が真になる形） */
function routeErrorResponse(status: number) {
  return { status, statusText: "", internal: false, data: null };
}

/** 経路の中で描く（useT が URL の locale を読むため） */
function renderIn(locale: Locale, element: React.ReactElement): string {
  const router = createMemoryRouter([{ path: "*", Component: () => element }], { initialEntries: [`/somewhere?locale=${locale}`] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

/** root の ErrorBoundary をサーバーで描く */
function renderBoundary(locale: Locale, error: unknown): string {
  const props = { error } as unknown as Parameters<typeof ErrorBoundary>[0];
  return renderIn(locale, <ErrorBoundary {...props} />);
}

/** 画面に出る文（タグを除き、空白をまとめる） */
function textOf(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** 大きな状態コードの数字（読み上げない <p>） */
function statusNumber(html: string): string | null {
  return /<p aria-hidden="true"[^>]*>(\d+)<\/p>/.exec(html)?.[1] ?? null;
}

const FETCH_FAILURE_MESSAGES = [
  "Failed to fetch", // Chrome
  "Load failed", // Safari
  "NetworkError when attempting to fetch resource.", // Firefox
];

describe("isNetworkError（R-11）", () => {
  it.each(FETCH_FAILURE_MESSAGES)("fetch の失敗の決まった文の TypeError（%s）は、オンラインでも通信の失敗", (message) => {
    expect(isNetworkError(new TypeError(message), true)).toBe(true);
    expect(isNetworkError(new TypeError(message), false)).toBe(true);
  });

  it("ほかの文の TypeError（画面のバグ）は、オンラインなら通信の失敗にしない", () => {
    expect(isNetworkError(new TypeError("Cannot read properties of undefined (reading 'name')"), true)).toBe(false);
    expect(isNetworkError(new TypeError("Failed to fetch dynamically imported module"), true)).toBe(false);
  });

  it("オフライン（navigator.onLine が false）なら、文によらず TypeError は通信の失敗", () => {
    expect(isNetworkError(new TypeError("Cannot read properties of undefined (reading 'name')"), false)).toBe(true);
  });

  it("TypeError でない Error は、決まった文でもオフラインでも通信の失敗にしない（本番の中身を消した Error など）", () => {
    expect(isNetworkError(new Error("Failed to fetch"), false)).toBe(false);
    expect(isNetworkError(new Error("Unexpected Server Error"), false)).toBe(false);
  });

  it("応答の途中で切れた（cause が TypeError の Error。research.md R-03 の turbo-stream の読み取りの失敗）は、オンラインでも通信の失敗", () => {
    const cut = new Error("Unable to decode turbo-stream response", { cause: new TypeError("network error") });
    expect(isNetworkError(cut, true)).toBe(true);
    expect(isNetworkError(cut, false)).toBe(true);
    expect(isNetworkError(new Error("Unexpected Server Error", { cause: new Error("x") }), true)).toBe(false);
  });

  it("エラーの応答（404・500・503）は、オフラインでも通信の失敗にしない", () => {
    for (const status of [404, 500, 503]) expect(isNetworkError(routeErrorResponse(status), false), String(status)).toBe(false);
  });

  it("Error でない値は通信の失敗にしない", () => {
    for (const value of [null, undefined, "Failed to fetch", { message: "Failed to fetch" }]) expect(isNetworkError(value, false)).toBe(false);
  });
});

describe("ErrorPage の通信の形（contracts/screens.md の 6）", () => {
  for (const locale of ["ja", "en"] as const) {
    const t = messages[locale];
    const html = renderIn(locale, <ErrorPage network />);

    it(`${locale}: 状態コードの数字を出さず、見出しは errors.network_error.title、本文は errors.network_error.body`, () => {
      expect(statusNumber(html)).toBeNull();
      expect(textOf(html)).not.toMatch(/\d/);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${t.errors.network_error.title}</h1>`));
      expect(textOf(html)).toContain(t.errors.network_error.body);
    });

    it(`${locale}: 言語を保ってトップへ戻るリンク`, () => {
      expect(html).toContain(`href="/?locale=${locale}"`);
      expect(textOf(html)).toContain(t.errors.back_to_top);
    });

    it(`${locale}: 500・404 の文を出さない`, () => {
      for (const text of [t.errors.server_error.title, t.errors.server_error.body, t.errors.not_found.title, t.errors.not_found.body]) {
        expect(textOf(html)).not.toContain(text);
      }
    });
  }
});

describe("エラーページの本文と帯の文の形（R-11、FR-010）", () => {
  for (const locale of ["ja", "en"] as const) {
    const t = messages[locale];

    it(`${locale}: 500 の本文は、帯のサーバーの失敗の文と同じ（何が起きたか＋次にできること）`, () => {
      expect(t.errors.server_error.body).toBe(t.flash.messages.action_server_failure);
    });

    it(`${locale}: 通信の失敗の本文は、帯の通信の失敗の文と同じ`, () => {
      expect(t.errors.network_error.body).toBe(t.flash.messages.action_network_failure);
    });
  }
});

describe("root の ErrorBoundary のサーバーの描画（今のまま）", () => {
  for (const locale of ["ja", "en"] as const) {
    const t = messages[locale];

    // 状態コードの大きな数字は、どの形でも出さない（C-046。2026-12-24 Nao が UI 改善案の6を採用）
    it(`${locale}: 404 のエラーの応答は、errors.not_found.* の見出しと本文で、404 の数字を出さない`, () => {
      const html = renderBoundary(locale, routeErrorResponse(404));
      expect(statusNumber(html)).toBeNull();
      expect(textOf(html)).not.toContain("404");
      expect(html).toMatch(new RegExp(`<h1[^>]*>${t.errors.not_found.title}</h1>`));
      expect(textOf(html)).toContain(t.errors.not_found.body);
      expect(html).toContain(`href="/?locale=${locale}"`);
    });

    it(`${locale}: 405 も 404 の形（入口で 404 に直す）。数字は出さない`, () => {
      const html = renderBoundary(locale, routeErrorResponse(405));
      expect(statusNumber(html)).toBeNull();
      expect(html).toMatch(new RegExp(`<h1[^>]*>${t.errors.not_found.title}</h1>`));
      expect(textOf(html)).not.toMatch(/40[45]/);
    });

    it(`${locale}: 500・503 のエラーの応答は、errors.server_error.* の見出しと本文で、状態コードの数字を出さない`, () => {
      for (const status of [500, 503]) {
        const html = renderBoundary(locale, routeErrorResponse(status));
        expect(statusNumber(html), String(status)).toBeNull();
        expect(textOf(html), String(status)).not.toContain(String(status));
        expect(html).toMatch(new RegExp(`<h1[^>]*>${t.errors.server_error.title}</h1>`));
        expect(textOf(html)).toContain(t.errors.server_error.body);
      }
    });

    it(`${locale}: サーバーの描画では、fetch の失敗の文の TypeError も 500 の形（通信の文を出さない）`, () => {
      for (const message of FETCH_FAILURE_MESSAGES) {
        const html = renderBoundary(locale, new TypeError(message));
        expect(statusNumber(html), message).toBeNull();
        expect(textOf(html)).toContain(t.errors.server_error.title);
        expect(textOf(html)).not.toContain(t.errors.network_error.title);
        expect(textOf(html)).not.toContain(t.errors.network_error.body);
      }
    });

    it(`${locale}: 捕まえない Error は 500 の形で、エラーの文・スタックを出さない`, () => {
      const error = new TypeError("合成の秘密の文 at someFunction (app/routes/x.tsx:1:1)");
      const html = renderBoundary(locale, error);
      expect(statusNumber(html)).toBeNull();
      expect(textOf(html)).toContain(t.errors.server_error.title);
      expect(html).not.toContain("合成の秘密の文");
      expect(html).not.toContain(error.stack ?? "unreachable");
      expect(html).not.toMatch(/\bat [\w.<>]+ \(/);
    });
  }
});
