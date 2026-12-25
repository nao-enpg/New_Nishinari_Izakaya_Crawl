// マイページのお気に入りの段階表示（app/routes/profile.tsx の既定の export。差分台帳 C-045。2026-12-24 Nao「マイページのお気に入り居酒屋も、居酒屋一覧と同様に10件ずつのページネーションを導入」）。
// 居酒屋一覧（F8。test/izakayas-page.test.tsx）と同じ部品（IzakayaListMore・listMoreState）と URL の shown を使う。
// workerd には DOM が無いので、確かめるのはサーバーの描画だけ。押下・フォーカスは E2E（e2e/profile.spec.ts の「お気に入りの段階表示」）。
// 店は合成の値だけ（番号 101〜125。place_id は synthetic-place-…）。
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import Profile from "../app/routes/profile";

type Props = Parameters<typeof Profile>[0];
type LoaderData = Props["loaderData"];

/** 合成のお気に入りを n 件（番号 101 から。並びは入れた日時の新しい順として、番号の順に渡す） */
function data(n: number): LoaderData {
  const favorites = Array.from({ length: n }, (_, i) => ({
    favoriteId: 1001 + i,
    id: 101 + i,
    name: `架空酒場 合成${i + 1}`,
    placeId: `synthetic-place-${String(101 + i).padStart(4, "0")}`,
  }));
  return { name: "合成のマイページ利用者", favorites, visitCounts: {}, maps: null } as LoaderData;
}

/** マイページの部品を描く。部品が useFetcher と <Form> を使うので、データの経路（createMemoryRouter）の中で描く */
function render(url: string, loaderData: LoaderData): string {
  const props = { loaderData, actionData: undefined } as unknown as Props;
  const router = createMemoryRouter([{ path: "*", Component: () => <Profile {...props} /> }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

/** 描いたカードの番号（<article id="izakaya-<番号>"> の順） */
function cardIds(html: string): number[] {
  return [...html.matchAll(/<article[^>]*\bid="izakaya-([0-9]+)"/g)].map((m) => Number(m[1]));
}

/** 描いたカードの数（id の有無によらない） */
function cardCount(html: string): number {
  return [...html.matchAll(/<article\b/g)].length;
}

/** 件数の文（role="status" の中身）。無ければ null */
function statusText(html: string): string | null {
  return /<p[^>]*role="status"[^>]*>([^<]*)<\/p>/.exec(html)?.[1] ?? null;
}

/** 「次の10件を表示」のリンク（<a> の href と文字）。無ければ null */
function moreLink(html: string): { href: string; text: string } | null {
  const match = /<a[^>]*data-testid="izakaya-list-more"[^>]*>([^<]*)<\/a>/.exec(html);
  if (match === null) return null;
  const href = /href="([^"]*)"/.exec(match[0])![1]!.replaceAll("&amp;", "&");
  return { href, text: match[1]! };
}

const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe("お気に入りの最初の10件と「次の10件を表示」（C-045）", () => {
  it("25件・shown なし: カードは先頭の10件。件数の文「25件中10件を表示」、ボタン「次の10件を表示」（11件目の店の # 付き）", () => {
    const html = render("/profile?locale=ja", data(25));
    expect(cardIds(html)).toEqual(range(101, 110));
    expect(statusText(html)).toBe("25件中10件を表示");
    expect(moreLink(html)).toEqual({ href: "/profile?locale=ja&shown=20#izakaya-111", text: "次の10件を表示" });
  });

  it("25件・shown=20: カードは20件。ボタン「残りの5件を表示」、shown=30 と21件目の店の #", () => {
    const html = render("/profile?locale=ja&shown=20", data(25));
    expect(cardIds(html)).toEqual(range(101, 120));
    expect(statusText(html)).toBe("25件中20件を表示");
    expect(moreLink(html)).toEqual({ href: "/profile?locale=ja&shown=30#izakaya-121", text: "残りの5件を表示" });
  });

  it("25件・shown=30: 全部を出し、ボタンは無い。件数の文は残る", () => {
    const html = render("/profile?locale=ja&shown=30", data(25));
    expect(cardIds(html)).toEqual(range(101, 125));
    expect(statusText(html)).toBe("25件中25件を表示");
    expect(moreLink(html)).toBeNull();
  });

  it("形に合わない shown（abc・0・15）は 10 として読み、15 は 20 に切り上げる（一覧の parseShown と同じ）", () => {
    expect(cardIds(render("/profile?shown=abc", data(25)))).toEqual(range(101, 110));
    expect(cardIds(render("/profile?shown=0", data(25)))).toEqual(range(101, 110));
    expect(cardIds(render("/profile?shown=15", data(25)))).toEqual(range(101, 120));
  });

  it("10件ちょうど: 全部を出し、件数の文もボタンも無い", () => {
    const html = render("/profile?locale=ja", data(10));
    expect(cardIds(html)).toEqual(range(101, 110));
    expect(statusText(html)).toBeNull();
    expect(moreLink(html)).toBeNull();
  });

  it("0件: カードも件数の文もボタンも無い（見出しだけ）", () => {
    const html = render("/profile?locale=ja", data(0));
    expect(cardCount(html)).toBe(0);
    expect(statusText(html)).toBeNull();
    expect(moreLink(html)).toBeNull();
  });

  it("英語: 文言は一覧と同じ辞書（Showing 10 of 11・Show remaining 1）", () => {
    const html = render("/profile?locale=en", data(11));
    expect(statusText(html)).toBe("Showing 10 of 11");
    expect(moreLink(html)).toEqual({ href: "/profile?locale=en&shown=20#izakaya-111", text: "Show remaining 1" });
  });
});
