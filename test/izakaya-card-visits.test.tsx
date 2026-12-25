// カードの「来店 n回」（app/components/izakaya-card.tsx の visitCount。specs/024-izakaya-checkins の contracts/screens.md の 4、research.md R-11、
// FR-015、tasks.md T020）。workerd には DOM が無いので、サーバーの描画（HTML）で確かめる。押して詳細へ移る動き（F18）は E2E（e2e/card-link.spec.ts）。
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { IzakayaCard, type IzakayaCardProps } from "../app/components/izakaya-card";

const TAGS = [
  { id: 1, name: "合成タグA" },
  { id: 2, name: "合成タグB" },
];

function render(props: Partial<IzakayaCardProps> = {}, url = "/izakayas?locale=ja"): string {
  const node = <IzakayaCard id={1} name="架空酒場" placeId="synthetic-place-0001" tags={TAGS} maps={null} {...props} />;
  const router = createMemoryRouter([{ path: "*", Component: () => node }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

/** 「来店 n回」の要素（data-testid="izakaya-visits"） */
function visits(html: string): string | null {
  return /<[a-z]+ [^>]*data-testid="izakaya-visits"[^>]*>[\s\S]*?<\/(p|span)>/.exec(html)?.[0] ?? null;
}

describe("visitCount（FR-015）", () => {
  it("1 以上のときだけ「来店 n回」を出す。アイコンは読み上げない（aria-hidden）", () => {
    const element = visits(render({ visitCount: 3 }));
    expect(element).not.toBeNull();
    expect(element).toContain("来店 3回");
    expect(element).toMatch(/<svg[^>]*aria-hidden="true"/);
  });

  it("英語は「Visits: n」", () => {
    expect(visits(render({ visitCount: 1 }, "/izakayas?locale=en"))).toContain("Visits: 1");
  });

  it("0・渡さないときは出さない", () => {
    expect(visits(render({ visitCount: 0 }))).toBeNull();
    expect(visits(render())).toBeNull();
  });

  it("タグの行の終わり（タグの後）に出す。タグの札の形にしない", () => {
    const html = render({ visitCount: 2 });
    expect(html.indexOf('data-testid="izakaya-visits"')).toBeGreaterThan(html.indexOf("合成タグB"));
    expect(visits(html)).not.toContain("rounded-full");
    expect(visits(html)).not.toContain("<li");
  });

  it("タグが無い店でも、回数があれば同じ行を出す", () => {
    expect(visits(render({ tags: [], visitCount: 5 }))).toContain("来店 5回");
  });

  it("カードは今のまま押せるカード（cursor-pointer）で、回数の要素はリンクやボタンにしない", () => {
    const html = render({ visitCount: 3 });
    expect(/<article\b[^>]*>/.exec(html)![0]).toContain("cursor-pointer");
    expect(visits(html)).not.toMatch(/<a\b|<button\b/);
  });
});
