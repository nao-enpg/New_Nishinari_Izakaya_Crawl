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
    ["旅程表のカード", "/plans?locale=ja", <PlanCard key="p" id={2} name="合成の旅程表" coverPlaceId={null} itemCount={0} maps={null} />],
    ["旅程表の店のカード", "/plans/2?locale=ja", <PlanItemCard key="s" position={1} item={{ izakayaId: 3, name: "架空酒場", listed: true , placeId: null }} />],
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
      render("/plans?locale=ja", <PlanCard id={2} name="合成の旅程表" coverPlaceId={null} itemCount={0} maps={null} />),
      render("/plans/2?locale=ja", <PlanItemCard position={1} item={{ izakayaId: 3, name: "架空酒場", listed: true , placeId: null }} />),
    ]) {
      const cls = attr(articleTag(html), "class")!.split(/\s+/);
      expect(cls).toContain("cursor-pointer");
      expect(cls).toContain("hover:border-primary");
    }
  });

  it("ドラッグできるカードは cursor-grab のまま（cursor-pointer を付けない）。線の色は変える", () => {
    const html = render("/plans/2?locale=ja", <PlanItemCard position={1} item={{ izakayaId: 3, name: "架空酒場", listed: true , placeId: null }} draggable />);
    const cls = attr(articleTag(html), "class")!.split(/\s+/);
    expect(cls).toContain("cursor-grab");
    expect(cls).not.toContain("cursor-pointer");
    expect(cls).toContain("hover:border-primary");
  });

  it("載せていない店のカードは押せない見た目のまま", () => {
    const html = render("/plans/2?locale=ja", <PlanItemCard position={1} item={{ izakayaId: 3, name: "架空酒場", listed: false , placeId: null }} draggable />);
    const cls = attr(articleTag(html), "class")!.split(/\s+/);
    expect(cls).not.toContain("cursor-pointer");
    expect(cls).not.toContain("hover:border-primary");
  });
});

describe("居酒屋のカードのボタン（F22 の FR-006。「詳細」のボタンは外した。F18 の FR-001a・R-07 を替える）", () => {
  // 設定ありにする（設定が無いと代わりの画像も詳細へのリンクになり、リンクの数が変わる）
  const base = { id: 7, name: "架空酒場", placeId: "synthetic-place-0007", tags: [{ id: 1, name: "立ち飲み" }], maps: { browserKey: "synthetic-browser-key" } };

  it("「詳細」のボタンは無い。店の詳細へのリンクは店名の1つだけ（カードを押したときの移動の元）", () => {
    for (const locale of ["ja", "en"]) {
      const html = render(`/izakayas?locale=${locale}`, <IzakayaCard {...base} />);
      const links = anchors(html).filter((a) => attr(a, "href") === `/izakayas/7?locale=${locale}`);
      expect(links).toHaveLength(1);
      expect(html).not.toMatch(/>(詳細|Details)</);
      // 店名のリンクは見出しの中
      expect(html).toMatch(/<h2\b[^>]*>\s*<a\b[^>]*href="\/izakayas\/7\?locale=/);
    }
  });

  it("差し込み口（ハート）はタグの後ろに並ぶ", () => {
    const html = render("/izakayas?locale=ja", <IzakayaCard {...base} action={<button type="button">合成のハート</button>} />);
    expect(html.indexOf("合成のハート")).toBeGreaterThan(html.indexOf("立ち飲み"));
  });
});

describe("旅程表のカード（F22 の FR-007・FR-009・FR-010。「見る」を外し、名前をリンクに、持ち主の「…」）", () => {
  const summaryTag = (html: string): string | null => /<summary\b[^>]*>/.exec(html)?.[0] ?? null;

  it("名前が旅程表の詳細へのリンクで、「見る」は無い", () => {
    const html = render("/plans?locale=ja", <PlanCard id={2} name="合成の旅程表" coverPlaceId={null} itemCount={0} maps={null} />);
    expect(html).toMatch(/<h3\b[^>]*>\s*<a\b[^>]*href="\/plans\/2\?locale=ja"[^>]*>合成の旅程表<\/a>/);
    expect(html).not.toMatch(/>(見る|View)</);
  });

  it("名前の無い旅程表は「名前なし」のリンク", () => {
    const html = render("/plans?locale=ja", <PlanCard id={2} name={null} coverPlaceId={null} itemCount={0} maps={null} />);
    expect(html).toMatch(/<a\b[^>]*href="\/plans\/2\?locale=ja"[^>]*><em class="italic">名前なし<\/em><\/a>/);
  });

  it("持ち主でないときは「…」も「編集」「削除」も無い", () => {
    const html = render("/plans?locale=ja", <PlanCard id={2} name="合成の旅程表" coverPlaceId={null} itemCount={0} maps={null} />);
    expect(summaryTag(html)).toBeNull();
    expect(html).not.toMatch(/>(編集|削除)</);
  });

  it("持ち主には「…」（details の summary）。読み上げの名前は「{name}の操作」、中に「編集」のリンクと「削除」", () => {
    const html = render("/plans?locale=ja", <PlanCard id={2} name="合成の旅程表" coverPlaceId={null} itemCount={0} maps={null} ownerActions />);
    const summary = summaryTag(html);
    expect(summary).not.toBeNull();
    // 見えない文字で名前（summary の中）
    expect(html).toMatch(/<summary\b[^>]*>[\s\S]*?<span class="sr-only">合成の旅程表の操作<\/span>[\s\S]*?<\/summary>/);
    // React の open を付けない（JavaScript が無くても開閉。状態を持ち越さない）
    expect(/<details\b[^>]*>/.exec(html)![0]).not.toMatch(/\sopen(?=[\s>=])/);
    const details = /<details\b[\s\S]*?<\/details>/.exec(html)![0];
    expect(details).toMatch(/<a\b[^>]*href="\/plans\/2\/edit\?locale=ja"[^>]*>[\s\S]*?編集/);
    expect(details).toContain("削除");
  });

  it("名前の無い旅程表の「…」の名前は「名前なしの操作」、英語は Actions for …", () => {
    expect(render("/plans?locale=ja", <PlanCard id={2} name="" coverPlaceId={null} itemCount={0} maps={null} ownerActions />)).toContain('<span class="sr-only">名前なしの操作</span>');
    expect(render("/plans?locale=en", <PlanCard id={2} name="合成の旅程表" coverPlaceId={null} itemCount={0} maps={null} ownerActions />)).toContain('<span class="sr-only">Actions for 合成の旅程表</span>');
  });

  it("「…」の中身は写真の部品より前（見出しと写真の間）で、浮かせない（写真に重ねない。憲法 IV）", () => {
    const html = render("/plans?locale=ja", <PlanCard id={2} name="合成の旅程表" coverPlaceId="synthetic-place-0002" itemCount={0} maps={{ browserKey: "synthetic-browser-key" }} ownerActions />);
    const details = /<details\b[^>]*>/.exec(html)!;
    expect(details.index).toBeLessThan(html.indexOf('data-testid="place-photo"'));
    expect(details.index).toBeGreaterThan(html.indexOf("<h3"));
    const detailsClass = attr(details[0], "class") ?? "";
    expect(detailsClass.split(/\s+/)).not.toContain("absolute");
    // 開いた中身の入れ物も浮かせない
    const panel = /<\/summary>\s*<div\b[^>]*>/.exec(html)![0];
    expect((attr(panel, "class") ?? "").split(/\s+/)).not.toContain("absolute");
  });
});

describe("旅程表の店のカード（F22 の FR-008・S-06 の A。「詳細」を外す）", () => {
  it("「詳細」のボタンは無く、店名のリンクに「n 番目」を添える（aria-describedby）", () => {
    const html = render("/plans/2?locale=ja", <PlanItemCard position={3} item={{ izakayaId: 9, name: "架空酒場", listed: true , placeId: null }} />);
    expect(html).not.toMatch(/>(詳細|Details)</);
    const links = anchors(html).filter((a) => attr(a, "href") === "/izakayas/9?locale=ja");
    expect(links).toHaveLength(1);
    const describedBy = attr(links[0]!, "aria-describedby");
    expect(describedBy).not.toBeNull();
    expect(html).toMatch(new RegExp(`<span id="${describedBy}" class="sr-only">3 番目</span>`));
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
      render("/plans?locale=ja", <PlanCard id={2} name="合成の旅程表" coverPlaceId="synthetic-place-0002" itemCount={0} maps={maps} />),
      render("/plans?locale=ja", <PlanCard id={2} name="合成の旅程表" coverPlaceId={null} itemCount={0} maps={null} />),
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
    const html = render("/plans/2?locale=ja", <PlanItemCard position={1} item={{ izakayaId: 3, name: "架空酒場", listed: true , placeId: null }} />);
    expect(covers(html)).toHaveLength(0);
  });

  it("覆いを足しても、居酒屋のカードのリンクは店名の1つのまま（F22 で「詳細」を外した）", () => {
    const html = render("/izakayas?locale=ja", <IzakayaCard id={7} name="架空酒場" placeId="synthetic-place-0007" tags={[]} maps={maps} />);
    expect(anchors(html)).toHaveLength(1);
  });
});
