// 押せるカードの描画（specs/018-card-link の FR-001a・FR-005・FR-006、research.md R-04・R-05・R-07、tasks.md T001）。
// workerd には DOM が無いので、サーバーの描画（HTML）で、居酒屋のカードの「詳細」のボタン、押せるカードの class、カードに役割や Tab の止まる所を足さないことを確かめる。
// 押したときの動きは E2E（e2e/card-link.spec.ts）
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { IzakayaCard } from "../app/components/izakaya-card";
import { PlanCard } from "../app/components/plan-card";
import { PlanItemCard } from "../app/components/plan-item-card";

function render(url: string, node: React.ReactNode): string {
  const router = createMemoryRouter([{ path: "*", Component: () => node }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

/** 最初の <article ...> の開きタグ */
const articleTag = (html: string): string => /<article\b[^>]*>/.exec(html)![0];
/** <a> の開きタグをすべて */
const anchors = (html: string): string[] => [...html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]);
const attr = (tag: string, name: string): string | null => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;

describe("カードの <article> に役割・Tab の止まる所を足さない（FR-006）", () => {
  const cases: [string, string, React.ReactNode][] = [
    ["居酒屋のカード", "/izakayas?locale=ja", <IzakayaCard key="i" id={1} name="架空酒場" placeId="synthetic-place-0001" tags={[]} maps={null} />],
    ["旅程表のカード", "/plans?locale=ja", <PlanCard key="p" id={2} name="合成の旅程表" coverPlaceId={null} maps={null} />],
    ["旅程表の店のカード", "/plans/2?locale=ja", <PlanItemCard key="s" position={1} item={{ izakayaId: 3, name: "架空酒場", listed: true }} />],
  ];
  for (const [name, url, node] of cases) {
    it(name, () => {
      const tag = articleTag(render(url, node));
      expect(tag).not.toMatch(/\stabindex=/);
      expect(tag).not.toMatch(/\srole=/);
      expect(tag).not.toMatch(/\sonclick=/i);
    });
  }
});

describe("押せる見た目（R-04。指したときに指の形のカーソルと枠の線のシアン）", () => {
  it("居酒屋のカード・旅程表のカード・載せている店のカードは cursor-pointer と hover:border-primary", () => {
    for (const html of [
      render("/izakayas?locale=ja", <IzakayaCard id={1} name="架空酒場" placeId="synthetic-place-0001" tags={[]} maps={null} />),
      render("/plans?locale=ja", <PlanCard id={2} name="合成の旅程表" coverPlaceId={null} maps={null} />),
      render("/plans/2?locale=ja", <PlanItemCard position={1} item={{ izakayaId: 3, name: "架空酒場", listed: true }} />),
    ]) {
      const cls = attr(articleTag(html), "class")!.split(/\s+/);
      expect(cls).toContain("cursor-pointer");
      expect(cls).toContain("hover:border-primary");
    }
  });

  it("ドラッグできるカードは cursor-grab のまま（cursor-pointer を付けない）。線の色は変える", () => {
    const html = render("/plans/2?locale=ja", <PlanItemCard position={1} item={{ izakayaId: 3, name: "架空酒場", listed: true }} draggable />);
    const cls = attr(articleTag(html), "class")!.split(/\s+/);
    expect(cls).toContain("cursor-grab");
    expect(cls).not.toContain("cursor-pointer");
    expect(cls).toContain("hover:border-primary");
  });

  it("載せていない店のカードは押せない見た目のまま", () => {
    const html = render("/plans/2?locale=ja", <PlanItemCard position={1} item={{ izakayaId: 3, name: "架空酒場", listed: false }} draggable />);
    const cls = attr(articleTag(html), "class")!.split(/\s+/);
    expect(cls).not.toContain("cursor-pointer");
    expect(cls).not.toContain("hover:border-primary");
  });
});

describe("居酒屋のカードの「詳細」のボタン（FR-001a・R-07）", () => {
  // 設定ありにする（設定が無いと代わりの画像も詳細へのリンクになり、リンクの数が変わる）
  const base = { id: 7, name: "架空酒場", placeId: "synthetic-place-0007", tags: [{ id: 1, name: "立ち飲み" }], maps: { browserKey: "synthetic-browser-key" } };

  it("差し込み口が無いとき（未ログインの一覧・マイページ）も出す。行き先は店の詳細、名前は「詳細 + 店名」", () => {
    const html = render("/izakayas?locale=ja", <IzakayaCard {...base} />);
    const links = anchors(html).filter((a) => attr(a, "href") === "/izakayas/7?locale=ja");
    // 店名のリンクと「詳細」の2つ
    expect(links).toHaveLength(2);
    const details = links.find((a) => attr(a, "aria-labelledby") !== null)!;
    const [labelId, headingId] = attr(details, "aria-labelledby")!.split(" ");
    expect(html).toMatch(new RegExp(`<span id="${labelId}">詳細</span>`));
    expect(html).toMatch(new RegExp(`<h2[^>]*id="${headingId}"`));
  });

  it("英語の画面では Details", () => {
    const html = render("/izakayas?locale=en", <IzakayaCard {...base} />);
    expect(anchors(html).filter((a) => attr(a, "href") === "/izakayas/7?locale=en")).toHaveLength(2);
    expect(html).toMatch(/<span id="[^"]+">Details<\/span>/);
  });

  it("差し込み口（ハート）は「詳細」と同じ行の後ろに並ぶ", () => {
    const html = render("/izakayas?locale=ja", <IzakayaCard {...base} action={<button type="button">合成のハート</button>} />);
    const row = /<div class="[^"]*flex-wrap[^"]*">(.*?)<\/div>\s*<\/article>/s.exec(html)![1]!;
    expect(row.indexOf("詳細")).toBeGreaterThanOrEqual(0);
    expect(row.indexOf("合成のハート")).toBeGreaterThan(row.indexOf("詳細"));
  });
});

describe("写真の上の覆い（Issue #92。写真の部品の上を押してもカードの詳細へ）", () => {
  /** data-card-cover を持つ要素の開きタグをすべて */
  const covers = (html: string): string[] => [...html.matchAll(/<div\b[^>]*\sdata-card-cover=""[^>]*>/g)].map((m) => m[0]);
  const maps = { browserKey: "synthetic-browser-key" };

  it("居酒屋のカードと旅程表のカードは、写真の枠の上に覆いが1つ。読み上げに出ず、Tab で止まらず、色を付けない", () => {
    for (const html of [
      render("/izakayas?locale=ja", <IzakayaCard id={1} name="架空酒場" placeId="synthetic-place-0001" tags={[]} maps={maps} />),
      render("/izakayas?locale=ja", <IzakayaCard id={1} name="架空酒場" placeId="synthetic-place-0001" tags={[]} maps={null} />),
      render("/plans?locale=ja", <PlanCard id={2} name="合成の旅程表" coverPlaceId="synthetic-place-0002" maps={maps} />),
      render("/plans?locale=ja", <PlanCard id={2} name="合成の旅程表" coverPlaceId={null} maps={null} />),
    ]) {
      const found = covers(html);
      expect(found).toHaveLength(1);
      const cover = found[0]!;
      expect(attr(cover, "aria-hidden")).toBe("true");
      expect(cover).not.toMatch(/\stabindex=|\srole=|\shref=/);
      const cls = attr(cover, "class")!.split(/\s+/);
      expect(cls).toContain("absolute");
      expect(cls).toContain("inset-0");
      // 帰属を隠さない・薄めない（地・不透明度・ぼかしの class を付けない）
      expect(cls.filter((c) => /^(bg-|opacity-|backdrop-|blur)/.test(c))).toEqual([]);
      // 覆いは写真の部品の入れ物（data-testid="place-photo"）の後ろ、同じ入れ物の中
      expect(html.indexOf('data-testid="place-photo"')).toBeLessThan(html.indexOf(cover));
    }
  });

  it("旅程表の詳細の店のカード（写真なし）には覆いが無い", () => {
    const html = render("/plans/2?locale=ja", <PlanItemCard position={1} item={{ izakayaId: 3, name: "架空酒場", listed: true }} />);
    expect(covers(html)).toHaveLength(0);
  });

  it("覆いを足しても、居酒屋のカードのリンクは店名と「詳細」の2つのまま", () => {
    const html = render("/izakayas?locale=ja", <IzakayaCard id={7} name="架空酒場" placeId="synthetic-place-0007" tags={[]} maps={maps} />);
    expect(anchors(html)).toHaveLength(2);
  });
});
