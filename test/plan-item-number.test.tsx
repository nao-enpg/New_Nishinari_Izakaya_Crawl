// 旅程表の詳細の店の順番の数字（Issue #93。差分台帳 C-041）。
// workerd には DOM が無いので、サーバーの描画（HTML）で、店のカードに番号の札が出ることと、札を読み上げない（aria-hidden）・見出し（カードの名前）は店名のままを確かめる。
// 並べ替えで番号が振り直る動きは E2E（e2e/plan-reorder.spec.ts）
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { PlanItemCard } from "../app/components/plan-item-card";
import { PlanItemList } from "../app/components/plan-item-list";

function render(url: string, node: React.ReactNode): string {
  const router = createMemoryRouter([{ path: "*", Component: () => node }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

/** 番号の札（data-slot="plan-item-number"）の開きタグと中身をすべて */
const numberBadges = (html: string): { tag: string; text: string }[] =>
  [...html.matchAll(/(<span\b[^>]*data-slot="plan-item-number"[^>]*>)([^<]*)<\/span>/g)].map((m) => ({ tag: m[1]!, text: m[2]! }));

const ITEMS = [
  { id: 11, izakayaId: 3, name: "架空酒場", listed: true, placeId: null },
  { id: 12, izakayaId: 4, name: "合成の立ち飲み", listed: false, placeId: null },
  { id: 13, izakayaId: 5, name: "試しの串カツ", listed: true, placeId: null },
];

describe("店のカードの番号の札", () => {
  for (const listed of [true, false]) {
    it(`位置の数字を、読み上げない札で出す（${listed ? "載せている店" : "載せていない店"}）`, () => {
      const html = render("/plans/2?locale=ja", <PlanItemCard position={3} item={{ izakayaId: 3, name: "架空酒場", listed, placeId: null }} />);
      const badges = numberBadges(html);
      expect(badges).toHaveLength(1);
      expect(badges[0]!.text).toBe("3");
      expect(badges[0]!.tag).toMatch(/\saria-hidden="true"/);
    });
  }

  it("札は見出しの外に置き、見出し（カードの名前）は店名のまま", () => {
    const html = render("/plans/2?locale=ja", <PlanItemCard position={2} item={{ izakayaId: 3, name: "架空酒場", listed: true , placeId: null }} />);
    const heading = /<h2\b[^>]*>([\s\S]*?)<\/h2>/.exec(html)![1]!;
    expect(heading).not.toContain("plan-item-number");
    expect(heading.replace(/<[^>]+>/g, "")).toBe("架空酒場");
    // 札は見出しより前（店名の左）
    expect(html.indexOf('data-slot="plan-item-number"')).toBeLessThan(html.indexOf("<h2"));
  });

  it("英語の画面でも、算用数字", () => {
    const html = render("/plans/2?locale=en", <PlanItemCard position={12} item={{ izakayaId: 3, name: "架空酒場", listed: true , placeId: null }} />);
    expect(numberBadges(html).map((badge) => badge.text)).toEqual(["12"]);
  });
});

describe("旅程表の店の並びの番号", () => {
  for (const mine of [false, true]) {
    it(`並び順に 1 から振る（${mine ? "持ち主" : "持ち主でない人"}）`, () => {
      const html = render("/plans/2?locale=ja", <PlanItemList items={ITEMS} mine={mine} />);
      expect(numberBadges(html).map((badge) => badge.text)).toEqual(["1", "2", "3"]);
    });
  }
});
