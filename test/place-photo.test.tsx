// 写真の部品のサーバーの描画（specs/004-izakaya の contracts/google.md の「写真の部品」、research.md R-06、tasks.md T023）。
// workerd には DOM が無いので、確かめるのはサーバーの描画だけ（設定が無ければ代替の画像、あれば空の枠）。
// 画面に入ったときだけ要素を作ること・作り直さないこと・gmp-error で代替の画像に替わることは、E2E（T028）で確かめる。
// F9: 帰属の要素に dark-scheme-color="white" と light-scheme-color="white" を付けること（specs/009-design-refresh の data-model.md の 5、docs/design.md の 7、
// tasks.md T025。light-scheme-color は T039 のレビューで足した）は、
// 最小の偽の DOM（test/helpers/fake-dom.ts）で部品を描き、読み込み口を差し替えて、作った要素を見て確かめる。
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlacePhoto } from "../app/components/place-photo";
import { placeElementCache } from "../app/lib/google/place-element-cache";
import { placeElementSpec } from "../app/lib/google/place-elements";
import { installFakeDom, mount, type FakeDocument, type FakeElement } from "./helpers/fake-dom";

// 読み込み口は、すぐ読み終わったことにする（サーバーの描画のテストでは呼ばれない）
vi.mock(import("../app/lib/google/maps-loader"), async (importOriginal) => ({
  ...(await importOriginal()),
  loadGoogleLibraries: async () => {},
}));

const PLACE_ID = "synthetic-place-0001";

function render(currentUrl: string, element: React.ReactNode): string {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[currentUrl]}>{element}</MemoryRouter>);
}

describe("設定が無いとき（maps が null）は、サーバーの描画から代替の画像", () => {
  it("role=img と、辞書の名前（日本語）。外側に data-testid と data-place-id。リンクにしない", () => {
    const html = render("/izakayas", <PlacePhoto placeId={PLACE_ID} maps={null} />);
    expect(html).toContain('data-testid="place-photo"');
    expect(html).toContain(`data-place-id="${PLACE_ID}"`);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="居酒屋の写真"');
    expect(html).not.toContain("<a");
    expect(html).not.toContain("gmp-");
  });

  it("代替の画像の角は、部品の枠と同じ 16px（rounded-2xl。詳細で外側のカードの枠をやめたため。C-053）", () => {
    const html = render("/izakayas/3", <PlacePhoto placeId={PLACE_ID} maps={null} variant="detail" />);
    expect(html).toMatch(/<div[^>]*role="img"[^>]*class="[^"]*rounded-2xl|<div[^>]*class="[^"]*rounded-2xl[^"]*"[^>]*role="img"/);
  });

  it("英語の画面では名前が英語になる", () => {
    const html = render("/izakayas?locale=en", <PlacePhoto placeId={PLACE_ID} maps={null} />);
    expect(html).toContain('aria-label="Izakaya photo"');
  });

  it("href があれば、言語を保つリンクで包む", () => {
    const html = render("/izakayas?locale=en", <PlacePhoto placeId={PLACE_ID} href="/izakayas/3" maps={null} />);
    expect(html).toMatch(/<a [^>]*href="\/izakayas\/3\?locale=en"/);
    expect(html).toContain('role="img"');
  });
});

describe("設定があるとき（maps がある）は、サーバーの描画では最小 180px の空の枠だけ", () => {
  it("要素も代替の画像も出さない。一覧の設定（browserKey と mapId）をそのまま渡せる", () => {
    const maps = { browserKey: "dummy-key", mapId: "dummy-map" };
    const html = render("/izakayas", <PlacePhoto placeId={PLACE_ID} href="/izakayas/3" maps={maps} />);
    expect(html).toContain('data-testid="place-photo"');
    expect(html).toContain(`data-place-id="${PLACE_ID}"`);
    expect(html).toContain("min-h-[180px]");
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain("<a");
    expect(html).not.toContain("gmp-");
    // キーを HTML に出さない
    expect(html).not.toContain("dummy-key");
  });
});

describe("placeId が null のとき（載せていない店。specs/005-plans の contracts/screens.md の「詳細」）", () => {
  it("設定が無くても、代替の画像を出し、リンクにしない", () => {
    const html = render("/plans/1", <PlacePhoto placeId={null} maps={null} />);
    expect(html).toContain('data-testid="place-photo"');
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="居酒屋の写真"');
    expect(html).not.toContain("<a");
    expect(html).not.toContain("gmp-");
    // 店の place_id が無いので、data-place-id は出さない
    expect(html).not.toContain("data-place-id");
  });

  it("設定があっても、部品の枠（最小 180px の空の枠）を作らず、代替の画像を出す", () => {
    const html = render("/plans/1", <PlacePhoto placeId={null} maps={{ browserKey: "dummy-key" }} />);
    expect(html).toContain('role="img"');
    expect(html).not.toContain("data-place-id");
    expect(html).not.toContain("dummy-key");
    // 枠は部品が入るところ。代替の画像の min-h は付くが、部品を入れる枠（ref の付く div）は無い
    expect(html.match(/<div/g)?.length).toBe(2);
  });

  it("href を渡されてもリンクにしない（載せていない店は詳細に行けない）", () => {
    const html = render("/plans/1?locale=en", <PlacePhoto placeId={null} href="/izakayas/3" maps={null} />);
    expect(html).not.toContain("<a");
    expect(html).toContain('aria-label="Izakaya photo"');
  });
});

// 組の名前（variant。specs/006-opening-hours の contracts/google.md の「写真の部品」）。サーバーの描画は card と detail で同じ（部品の作りはブラウザだけ）
describe('variant="detail"（詳細。F6）も、サーバーの描画は card と同じ', () => {
  it("設定が無ければ、今と同じ代替の画像（リンクにしない）", () => {
    const html = render("/izakayas/3", <PlacePhoto placeId={PLACE_ID} maps={null} variant="detail" />);
    expect(html).toBe(render("/izakayas/3", <PlacePhoto placeId={PLACE_ID} maps={null} />));
    expect(html).toContain('data-testid="place-photo"');
    expect(html).toContain('role="img"');
    expect(html).not.toContain("<a");
    expect(html).not.toContain("gmp-");
  });

  it("設定があれば、最小 180px の空の枠だけ。キーと gmp- で始まる要素を出さない", () => {
    const html = render("/izakayas/3", <PlacePhoto placeId={PLACE_ID} maps={{ browserKey: "dummy-key" }} variant="detail" />);
    expect(html).toBe(render("/izakayas/3", <PlacePhoto placeId={PLACE_ID} maps={{ browserKey: "dummy-key" }} />));
    expect(html).toContain("min-h-[180px]");
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain("gmp-");
    expect(html).not.toContain("dummy-key");
  });

  it('variant="card" を明示しても、省いたときと同じ', () => {
    const maps = { browserKey: "dummy-key" };
    expect(render("/izakayas", <PlacePhoto placeId={PLACE_ID} maps={maps} variant="card" />)).toBe(
      render("/izakayas", <PlacePhoto placeId={PLACE_ID} maps={maps} />),
    );
  });
});

// F9: 帰属の色（specs/009-design-refresh の data-model.md の 5、docs/design.md の 7、research.md R-02、tasks.md T025）。
// 子の組（app/lib/google/place-elements.ts）は変えず、place-photo.tsx で要素を作った後に、帰属（gmp-place-attribution）へ dark-scheme-color="white" を付ける。
// OS がライトの設定のときも暗い地で読めるよう、light-scheme-color="white" も付ける（T039 のレビュー）
describe('帰属の要素に dark-scheme-color="white" と light-scheme-color="white" を付ける（偽の DOM で描く）', () => {
  let document: FakeDocument;
  /** 偽の IntersectionObserver が見ている枠と、その呼び返し */
  let observed: { callback: IntersectionObserverCallback; target: FakeElement }[];

  beforeEach(() => {
    ({ document } = installFakeDom());
    placeElementCache.clear();
    observed = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private readonly callback: IntersectionObserverCallback) {}
        observe(target: FakeElement) {
          observed.push({ callback: this.callback, target });
        }
        unobserve() {}
        disconnect() {
          observed = observed.filter((entry) => entry.callback !== this.callback);
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** 枠が画面に入った（呼び返しを呼び、読み込みの後の処理まで流す） */
  async function enterViewport() {
    await act(async () => {
      for (const { callback, target } of [...observed]) {
        callback([{ isIntersecting: true, target } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
      }
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });
  }

  it.each(["card", "detail"] as const)("variant=%s: 帰属の要素だけに dark-scheme-color=\"white\" と light-scheme-color=\"white\"", async (variant) => {
    const view = await mount(
      document,
      <MemoryRouter initialEntries={["/izakayas?locale=ja"]}>
        <PlacePhoto placeId={PLACE_ID} maps={{ browserKey: "dummy-key" }} variant={variant} />
      </MemoryRouter>,
    );
    await enterViewport();
    const root = view.container.findAll(placeElementSpec(variant).tag)[0];
    expect(root, "部品の要素が作られていない").toBeDefined();
    const attribution = root!.findAll("gmp-place-attribution");
    expect(attribution).toHaveLength(1);
    expect(attribution[0]!.getAttribute("dark-scheme-color")).toBe("white");
    expect(attribution[0]!.getAttribute("light-scheme-color")).toBe("white");
    // ほかの子には付けない
    for (const child of root!.descendants()) {
      if (child === attribution[0]) continue;
      expect(child.hasAttribute("dark-scheme-color"), child.tagName).toBe(false);
      expect(child.hasAttribute("light-scheme-color"), child.tagName).toBe(false);
    }
  });

  /** 偽の要素の gmp-error を起こす（付いている受け口を全部呼ぶ） */
  function fireError(element: FakeElement) {
    for (const listener of [...((element.listeners["gmp-error"] ?? []) as (() => void)[])]) listener();
  }

  function frameOf(view: { container: FakeElement }) {
    return view.container.findAll(placeElementSpec("card").tag);
  }

  const card = () => (
    <MemoryRouter initialEntries={["/izakayas?locale=ja"]}>
      <PlacePhoto placeId={PLACE_ID} maps={{ browserKey: "dummy-key" }} />
    </MemoryRouter>
  );

  it("案 E: 外れた後に同じ店の枠がまた描かれたら、画面に入るのを待たずに、前に作った要素をそのまま付け直す（新しく作らない）", async () => {
    const first = await mount(document, card());
    await enterViewport();
    const created = frameOf(first)[0];
    expect(created, "部品の要素が作られていない").toBeDefined();
    await first.unmount();

    const second = await mount(document, card());
    // 画面に入ったことにしていないのに、同じ要素が付いている。見張り（IntersectionObserver）も付けていない
    expect(frameOf(second)).toHaveLength(1);
    expect(frameOf(second)[0]).toBe(created);
    expect(observed).toHaveLength(0);
  });

  it("案 E: 同じ店の枠が同時に2つあるときは、2つ目は新しく作る（1つの要素を取り合わない）", async () => {
    const first = await mount(document, card());
    await enterViewport();
    const created = frameOf(first)[0]!;
    const second = await mount(document, card());
    await enterViewport();
    expect(frameOf(second)).toHaveLength(1);
    expect(frameOf(second)[0]).not.toBe(created);
    expect(frameOf(first)[0]).toBe(created);
  });

  it.each(["card", "detail"] as const)(
    "案 E: 中が押された要素（%s）は使い回さない（Google の小窓〈情報・写真の拡大〉を開いたまま戻った部品を付け直すと、小窓が壊れて残るため）",
    async (variant) => {
      const view = () => (
        <MemoryRouter initialEntries={["/izakayas?locale=ja"]}>
          <PlacePhoto placeId={PLACE_ID} maps={{ browserKey: "dummy-key" }} variant={variant} />
        </MemoryRouter>
      );
      const tag = placeElementSpec(variant).tag;
      const first = await mount(document, view());
      await enterViewport();
      const created = first.container.findAll(tag)[0]!;
      // 部品の中が押された（閉じた shadow DOM の中の click も、部品の要素まで届く）
      const clicks = (created.listeners["click"] ?? []) as (() => void)[];
      expect(clicks.length, "click の受け口が無い").toBeGreaterThan(0);
      await act(async () => clicks.forEach((listener) => listener()));
      // 押しただけでは、出ている部品は替わらない
      expect(first.container.findAll(tag)[0]).toBe(created);
      await first.unmount();

      const second = await mount(document, view());
      expect(second.container.findAll(tag)).toHaveLength(0);
      await enterViewport();
      expect(second.container.findAll(tag)).toHaveLength(1);
      expect(second.container.findAll(tag)[0]).not.toBe(created);
    },
  );

  it("案 E: gmp-error が出た要素は使い回さない（代替の画像に替わり、次の枠では作り直す）", async () => {
    const first = await mount(document, card());
    await enterViewport();
    const created = frameOf(first)[0]!;
    await act(async () => fireError(created));
    expect(frameOf(first)).toHaveLength(0);
    await first.unmount();

    const second = await mount(document, card());
    expect(frameOf(second)).toHaveLength(0);
    await enterViewport();
    expect(frameOf(second)).toHaveLength(1);
    expect(frameOf(second)[0]).not.toBe(created);
  });
});
