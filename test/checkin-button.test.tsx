// チェックインのボタン（app/components/checkin-button.tsx。specs/024-izakaya-checkins の contracts/screens.md の 2・6・7、research.md R-10・R-11、
// S-01 の A、tasks.md T013）。workerd には DOM が無いので、確かめるのはサーバーの描画（動き出す前）だけ。押したときの流れは E2E（e2e/checkins.spec.ts）。
// - ログインしていない: 動き出す前はログインの画面へのリンク（今の詳細へ戻る）。回数の文は無い。動き出した後のシート「ログインが必要です」は E2E
// - ログイン中・動き出す前: 押せない button「チェックイン」
// - 座標の無い店: 押せない button と添え書き（aria-describedby で結ぶ）
// - 今日済み（S-01 の A）: 「今日はチェックイン済み」で押せない
// - 回数の文: 1回以上のときだけ「来店 n回・最終来店 M月D日」（英語は1回のときだけ単数）
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { CheckinButton, type CheckinButtonProps } from "../app/components/checkin-button";

const LOCATION = { lat: 34.6491, lng: 135.4993 };

function render(props: CheckinButtonProps, url = "/izakayas/9?locale=ja"): string {
  // 送信は fetcher なので、データの router の中で描く
  const router = createMemoryRouter([{ path: "*", Component: () => <CheckinButton {...props} /> }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

function loggedIn(visits: { count: number; lastDay: string | null; today: boolean }, location: typeof LOCATION | null = LOCATION) {
  return { izakayaId: 9, checkin: { location, visits } } satisfies CheckinButtonProps;
}

const NONE = { count: 0, lastDay: null, today: false };

describe("ログインしていない", () => {
  it("ボタンの見た目のリンクで、href はログインの画面（戻り先は今の詳細のパスとクエリ）", () => {
    const html = render({ izakayaId: 9, checkin: null });
    expect(html).toContain(`href="/login?locale=ja&amp;return_to=${encodeURIComponent("/izakayas/9?locale=ja")}"`);
    expect(html).toMatch(/<a [^>]*>[\s\S]*チェックイン[\s\S]*<\/a>/);
    expect(html).not.toContain("<button");
  });

  it("英語の画面では英語の文字と locale=en", () => {
    const html = render({ izakayaId: 9, checkin: null }, "/izakayas/9?locale=en");
    expect(html).toContain(`href="/login?locale=en&amp;return_to=${encodeURIComponent("/izakayas/9?locale=en")}"`);
    expect(html).toContain("Check in");
  });

  it("回数の文を描かない", () => {
    const html = render({ izakayaId: 9, checkin: null });
    expect(html).not.toContain("来店");
  });

  it("動き出す前はシート（「ログインが必要です」）を描かない", () => {
    const html = render({ izakayaId: 9, checkin: null });
    expect(html).not.toContain("ログインが必要です");
    expect(html).not.toContain('role="dialog"');
  });
});

describe("ログイン中（サーバーの描画＝動き出す前）", () => {
  it("押せない button「チェックイン」（JavaScript が無いと押せない。FR-008）", () => {
    const html = render(loggedIn(NONE));
    const button = /<button[^>]*>/.exec(html)?.[0] ?? "";
    expect(button).toContain('type="button"');
    expect(button).toMatch(/\bdisabled=""/);
    expect(html).toContain("チェックイン");
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("<form");
  });

  it("高さ 48px・幅いっぱい（h-12 と w-full）", () => {
    const button = /<button[^>]*>/.exec(render(loggedIn(NONE)))?.[0] ?? "";
    expect(button).toMatch(/\bh-12\b/);
    expect(button).toMatch(/\bw-full\b/);
  });

  it("0回なら回数の文を描かない", () => {
    expect(render(loggedIn(NONE))).not.toContain("来店");
  });

  it("回数の文は「来店 n回・最終来店 M月D日」", () => {
    const html = render(loggedIn({ count: 3, lastDay: "2026-12-24", today: false }));
    expect(html).toContain("来店 3回・最終来店 12月24日");
  });

  it("英語は複数「n visits · last visit Dec 24」、1回のときだけ単数「1 visit」", () => {
    expect(render(loggedIn({ count: 3, lastDay: "2026-12-24", today: false }), "/izakayas/9?locale=en")).toContain("3 visits · last visit Dec 24");
    expect(render(loggedIn({ count: 1, lastDay: "2027-01-01", today: false }), "/izakayas/9?locale=en")).toContain("1 visit · last visit Jan 1");
  });

  it("今日済み（S-01 の A）: 「今日はチェックイン済み」で押せない（aria-disabled）。押せるときの文字は出さない", () => {
    const html = render(loggedIn({ count: 2, lastDay: "2026-12-24", today: true }));
    const button = /<button[^>]*>/.exec(html)?.[0] ?? "";
    expect(html).toContain("今日はチェックイン済み");
    expect(button).toMatch(/aria-disabled="true"|disabled=""/);
    expect(html).toContain("来店 2回・最終来店 12月24日");
  });

  it("座標の無い店: 押せない button と添え書き（aria-describedby で結ぶ）", () => {
    const html = render(loggedIn(NONE, null));
    const button = /<button[^>]*>/.exec(html)?.[0] ?? "";
    expect(button).toMatch(/\bdisabled=""/);
    const describedBy = /aria-describedby="([^"]+)"/.exec(button)?.[1];
    expect(describedBy).toBeDefined();
    expect(html).toMatch(new RegExp(`id="${describedBy}"[^>]*>この店は位置を確かめられないため、今はチェックインできません<`));
  });

  it("座標のある店では添え書きも aria-describedby も無い", () => {
    const html = render(loggedIn(NONE));
    expect(html).not.toContain("位置を確かめられない");
    expect(html).not.toContain("aria-describedby");
  });

  it("どの形でも、座標の数を描かない（店の座標はボタンの中だけで使う）", () => {
    const html = render(loggedIn({ count: 3, lastDay: "2026-12-24", today: false }));
    expect(html).not.toContain(String(LOCATION.lat));
    expect(html).not.toContain(String(LOCATION.lng));
  });
});
