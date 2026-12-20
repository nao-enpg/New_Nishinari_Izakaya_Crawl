// おぢのおすすめに戻ったときのフォーカス（F16。specs/016-oji-return の research.md S-03 の A・R-04、FR-005、tasks.md T003）。
// 戻って開いたシートでは、押した「詳細を見る」のリンク（同じ店が2つの回にあれば最後の回）へフォーカスを戻す。見つからなければおすすめの見出しへ。
// workerd には DOM が無いので、最小の偽の DOM（test/helpers/fake-dom.ts）で描き、document.activeElement で確かめる。
// 戻ったときに相談の口を呼ばないこと・シートが開くことは E2E（e2e/oji-return.spec.ts）。合成データだけを使う。
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OjiRecommendedView, type OjiSheetState } from "../app/components/oji-sheet";
import { messages } from "../app/i18n";
import { installFakeDom, mount, type FakeDocument, type FakeElement } from "./helpers/fake-dom";

type RecommendedState = Extract<OjiSheetState, { kind: "recommended" }>;

const t = messages.ja;

const RECOMMENDED: RecommendedState = {
  kind: "recommended",
  consultationId: 12,
  reaction: null,
  rounds: [
    {
      kind: "recommended",
      intro: "合成の前置きだヨ",
      izakayas: [
        { id: 3, name: "架空酒場いち", reason: "合成の理由1" },
        { id: 4, name: "架空酒場に", reason: "合成の理由2" },
      ],
    },
    { kind: "recommended", intro: "合成のほかの店だヨ", izakayas: [{ id: 4, name: "架空酒場に", reason: "合成の理由3" }] },
  ],
  plans: [],
  othersLeft: 1,
  othersLoading: false,
  othersError: null,
};

let document: FakeDocument;

beforeEach(() => {
  ({ document } = installFakeDom());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const active = () => document.activeElement as FakeElement | null;

function tree(returnFocusShopId: number | null) {
  return (
    <MemoryRouter initialEntries={["/izakayas?locale=ja"]}>
      <OjiRecommendedView state={RECOMMENDED} t={t} autoFocus returnFocusShopId={returnFocusShopId} />
    </MemoryRouter>
  );
}

/** 「詳細を見る」のリンク（data-oji-detail が店の番号） */
const detailLinks = (container: FakeElement, shopId: number) =>
  container.findAll("a").filter((link) => link.getAttribute("data-oji-detail") === String(shopId));

describe("戻って開いたときのフォーカス（returnFocusShopId。S-03 の A）", () => {
  it("押した店の「詳細を見る」のリンクへ移す", async () => {
    const view = await mount(document, tree(3));
    const links = detailLinks(view.container, 3);
    expect(links).toHaveLength(1);
    expect(active()).toBe(links[0]);
  });

  it("同じ店が2つの回にあれば、最後の回のリンクへ移す", async () => {
    const view = await mount(document, tree(4));
    const links = detailLinks(view.container, 4);
    expect(links).toHaveLength(2);
    expect(active()).toBe(links[1]);
  });

  it("その店のリンクが無ければ、おすすめの見出しへ移す", async () => {
    const view = await mount(document, tree(99));
    expect(active()).toBe(view.container.findAll("h3")[0]);
  });

  it("押した店が無い（null）ときは、おすすめの見出しへ移す", async () => {
    const view = await mount(document, tree(null));
    expect(active()).toBe(view.container.findAll("h3")[0]);
  });
});
