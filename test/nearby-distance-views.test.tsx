// 近い10件の番号と距離・地図の札の部品の純粋な所・おぢのおすすめの距離（改善1・2・8 の(1)。差分台帳 A-009・C-047）。
// workerd には DOM が無いので、カードはサーバーの描画（HTML）で、おすすめは test/helpers/fake-dom で確かめる。地図の動きは E2E（e2e/nearby.spec.ts・map.spec.ts）
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IzakayaCard } from "../app/components/izakaya-card";
import { boundsOf, walkingDirectionsUrl } from "../app/components/izakaya-map";
import { OjiRecommendedView, type OjiSheetState } from "../app/components/oji-sheet";
import { messages } from "../app/i18n";
import { installFakeDom, mount, type FakeDocument } from "./helpers/fake-dom";

function render(url: string, node: React.ReactNode): string {
  const router = createMemoryRouter([{ path: "*", Component: () => node }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

describe("居酒屋のカードの番号と距離（改善1）", () => {
  it("渡さなければ出さない（今のまま）", () => {
    const html = render("/izakayas?locale=ja", <IzakayaCard id={1} name="架空酒場" placeId="synthetic-place-0001" tags={[]} maps={null} />);
    expect(html).not.toContain('data-testid="izakaya-rank"');
    expect(html).not.toContain('data-testid="izakaya-distance"');
  });

  it("番号は店名の前に読み上げない札で、距離は店名の下に出す", () => {
    const html = render(
      "/izakayas?locale=ja",
      <IzakayaCard id={1} name="架空酒場" placeId="synthetic-place-0001" tags={[]} maps={null} rank={3} distance="約250m・徒歩4分" />,
    );
    expect(html).toMatch(/<span aria-hidden="true" data-testid="izakaya-rank"[^>]*>3<\/span>/);
    expect(html).toMatch(/<p data-testid="izakaya-distance"[^>]*>約250m・徒歩4分<\/p>/);
    // 番号は見出しの前（見出しの文字に混ぜない）、距離は見出しの後
    expect(html.indexOf("izakaya-rank")).toBeLessThan(html.indexOf("<h2"));
    expect(html.indexOf("</h2>")).toBeLessThan(html.indexOf("izakaya-distance"));
  });

  it("距離が null なら出さない（位置情報を断られた・座標の無い店）", () => {
    const html = render("/izakayas?locale=ja", <IzakayaCard id={1} name="架空酒場" placeId="synthetic-place-0001" tags={[]} maps={null} rank={1} distance={null} />);
    expect(html).not.toContain('data-testid="izakaya-distance"');
  });
});

describe("地図の札の経路（改善2）", () => {
  it("travelmode が無ければ walking を足す", () => {
    expect(walkingDirectionsUrl("https://www.google.com/maps/dir/?api=1&destination=a")).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=a&travelmode=walking",
    );
  });

  it("すでにあれば、そのまま（詳細の経路検索を徒歩にする変更と重ならない）", () => {
    const url = "https://www.google.com/maps/dir/?api=1&destination=a&travelmode=walking";
    expect(walkingDirectionsUrl(url)).toBe(url);
  });
});

describe("寄せる範囲（改善2）", () => {
  it("空なら null", () => {
    expect(boundsOf([])).toBeNull();
  });

  it("全部の点が入る北・南・東・西", () => {
    expect(
      boundsOf([
        { lat: 34.64, lng: 135.5 },
        { lat: 34.65, lng: 135.49 },
        { lat: 34.645, lng: 135.51 },
      ]),
    ).toEqual({ north: 34.65, south: 34.64, east: 135.51, west: 135.49 });
  });
});

type RecommendedState = Extract<OjiSheetState, { kind: "recommended" }>;
const RECOMMENDED: RecommendedState = {
  kind: "recommended",
  consultationId: 12,
  reaction: null,
  rounds: [
    {
      kind: "recommended",
      intro: "合成の前置きだヨ",
      izakayas: [
        { id: 3, name: "架空酒場いち", reason: "合成の理由" },
        { id: 4, name: "架空酒場に", reason: "合成の理由2" },
      ],
    },
  ],
  plans: [],
  othersLeft: 2,
  othersLoading: false,
  othersError: null,
};

describe("おぢのおすすめの距離（改善8 の(1)）", () => {
  let document: FakeDocument;
  beforeEach(() => {
    ({ document } = installFakeDom());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("distanceOf が文字を返す店だけ、店名の下に出す（null の店と、渡さないときは出さない）", async () => {
    const view = await mount(
      document,
      <MemoryRouter>
        <OjiRecommendedView state={RECOMMENDED} t={messages.ja} distanceOf={(id) => (id === 3 ? "約250m・徒歩4分" : null)} />
      </MemoryRouter>,
    );
    const distances = view.container.descendants().filter((node) => node.getAttribute("data-oji-distance") === "");
    expect(distances.map((node) => node.textContent)).toEqual(["約250m・徒歩4分"]);
    await view.rerender(
      <MemoryRouter>
        <OjiRecommendedView state={RECOMMENDED} t={messages.ja} />
      </MemoryRouter>,
    );
    expect(view.container.descendants().filter((node) => node.getAttribute("data-oji-distance") === "")).toEqual([]);
  });
});
