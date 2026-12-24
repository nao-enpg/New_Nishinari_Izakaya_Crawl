// 旅程表の「ここへ行く」・店の数・共有のボタン（改善点の洗い出しの 5・7・9。差分台帳 C-048〜C-050）。
// workerd には DOM が無いので、サーバーの描画（HTML）で確かめる。共有のシートとコピーの動き、節の分け方は E2E（e2e/plan-share.spec.ts・e2e/plans.spec.ts）
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { PlanCard } from "../app/components/plan-card";
import { PlanItemCard } from "../app/components/plan-item-card";
import { PlanShareButton } from "../app/components/plan-share-button";

function render(url: string, node: React.ReactNode): string {
  const router = createMemoryRouter([{ path: "*", Component: () => node }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

/** <a> の開きタグと中身をすべて */
const anchors = (html: string): { tag: string; inner: string }[] =>
  [...html.matchAll(/(<a\b[^>]*>)([\s\S]*?)<\/a>/g)].map((m) => ({ tag: m[1]!, inner: m[2]! }));
const attr = (tag: string, name: string): string | null => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
const decode = (value: string): string => value.replaceAll("&amp;", "&");
/** id の付いた要素の文字（中のタグを除く） */
const textOf = (html: string, id: string): string =>
  new RegExp(`<[^>]+\\sid="${id}"[^>]*>([\\s\\S]*?)</`).exec(html)![1]!.replace(/<[^>]+>/g, "");

const goHereLinks = (html: string) => anchors(html).filter((a) => a.tag.includes("google.com/maps/dir/"));

describe("旅程表の店のカードの「ここへ行く」（C-050）", () => {
  for (const locale of ["ja", "en"] as const) {
    it(`${locale}: 載せている店（place_id あり）は、Google マップの徒歩の経路を新しいタブで開くリンクを出す`, () => {
      const html = render(`/plans/2?locale=${locale}`, <PlanItemCard position={2} item={{ izakayaId: 3, name: "架空酒場", listed: true, placeId: "synthetic-place-0003" }} />);
      const links = goHereLinks(html);
      expect(links).toHaveLength(1);
      const { tag } = links[0]!;
      const url = new URL(decode(attr(tag, "href")!));
      expect(url.searchParams.get("destination")).toBe("架空酒場");
      expect(url.searchParams.get("destination_place_id")).toBe("synthetic-place-0003");
      expect(url.searchParams.get("travelmode")).toBe("walking");
      expect(attr(tag, "target")).toBe("_blank");
      expect(attr(tag, "rel")).toBe("noopener noreferrer");
      // 読み上げの名前は「ボタンの文字 + 店名 + 位置 + 新しいタブ」
      const names = attr(tag, "aria-labelledby")!.split(" ").map((id) => textOf(html, id));
      expect(names).toEqual(
        locale === "ja" ? ["ここへ行く", "架空酒場", "2 番目", "（新しいタブで開きます）"] : ["Go here", "架空酒場", "No. 2", "(opens in a new tab)"],
      );
    });
  }

  it("載せていない店・place_id の無い店には出さない（ボタンの行も出さない）", () => {
    for (const item of [
      { izakayaId: 3, name: "架空酒場", listed: false, placeId: null },
      { izakayaId: 3, name: "架空酒場", listed: true, placeId: null },
    ]) {
      const html = render("/plans/2?locale=ja", <PlanItemCard position={1} item={item} />);
      expect(goHereLinks(html)).toHaveLength(0);
      expect(html).not.toContain("mt-auto");
    }
  });

  it("持ち主のボタン（actions）があるときは、その前に並ぶ", () => {
    const html = render(
      "/plans/2?locale=ja",
      <PlanItemCard position={1} item={{ izakayaId: 3, name: "架空酒場", listed: true, placeId: "synthetic-place-0003" }} actions={() => <button type="button">削除</button>} />,
    );
    expect(html.indexOf("google.com/maps/dir/")).toBeGreaterThan(-1);
    expect(html.indexOf("google.com/maps/dir/")).toBeLessThan(html.indexOf(">削除</button>"));
  });
});

describe("旅程表のカードの店の数（C-048）", () => {
  it.each([
    ["ja", 3, "3店"],
    ["ja", 0, "0店"],
    ["en", 7, "Izakayas: 7"],
  ] as const)("%s: %i 件は「%s」。見出しは h3", (locale, count, text) => {
    const html = render(`/plans?locale=${locale}`, <PlanCard id={2} name="合成の旅程表" coverPlaceId={null} itemCount={count} maps={null} />);
    expect(/<p\b[^>]*data-testid="plan-item-count"[^>]*>([^<]*)<\/p>/.exec(html)![1]).toBe(text);
    expect(html).toMatch(/<h3\b/);
    expect(html).not.toMatch(/<h2\b/);
  });
});

describe("共有のボタン（C-049）", () => {
  it("画面が動き出すまでは押せない（サーバーの描画では disabled）。文字は「共有」", () => {
    const html = render("/plans/2?locale=ja", <PlanShareButton share={{ url: "https://example.com/plans/2?locale=ja", text: "合成 を企画しました！", title: "合成" }} />);
    const button = /<button\b[^>]*>[\s\S]*?<\/button>/.exec(html)![0];
    expect(button).toMatch(/\sdisabled=""/);
    expect(button.replace(/<[^>]+>/g, "")).toBe("共有");
    // リンク（X の投稿など）は出さない
    expect(anchors(html)).toHaveLength(0);
  });
});
