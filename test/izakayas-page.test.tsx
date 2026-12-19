// 一覧の画面のサーバーの描画（app/routes/izakayas.tsx の既定の export、app/components/izakaya-list-more.tsx、izakaya-card.tsx の anchorId）。
// specs/008-izakaya-list-more の contracts/screens.md の「カードの並び」「件数の文とボタン」、data-model.md の 3・4・5、research.md R-02・R-03、
// spec の FR-001・FR-002・FR-004・FR-005、tasks.md T008〜T010。
// workerd には DOM が無いので、確かめるのはサーバーの描画だけ（test/izakaya-page.test.tsx に倣う）。押下・フォーカス・地図のピンは E2E（e2e/izakaya-list-more.spec.ts）。
// 店は合成の値だけ（番号 101〜125。place_id は synthetic-place-…）。
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { IzakayaCard } from "../app/components/izakaya-card";
import Izakayas from "../app/routes/izakayas";

type Props = Parameters<typeof Izakayas>[0];
type LoaderData = Props["loaderData"];

/** loader の種（F13）。リンクの種は、いつもこの値 */
const SEED = 777;

/** 合成の店を n 件（番号 101 から。表示順は番号の順） */
function shops(n: number): LoaderData["shops"] {
  return Array.from({ length: n }, (_, i) => ({
    id: 101 + i,
    name: `架空酒場 合成${i + 1}`,
    placeId: `synthetic-place-${String(101 + i).padStart(4, "0")}`,
    tagIds: [],
    location: null,
    favoriteId: null,
  }));
}

function data(n: number): LoaderData {
  return { shops: shops(n), tags: [], query: { name: "", tagIds: [] }, seed: SEED, isLoggedIn: false, maps: null, plans: [] } as LoaderData;
}

/** 一覧の部品を描く。部品が <Form> を使うので、データの経路（createMemoryRouter）の中で描く。loader は持たせない（値は props で渡す） */
function render(url: string, loaderData: LoaderData): string {
  const props = { loaderData } as unknown as Props;
  const router = createMemoryRouter([{ path: "*", Component: () => <Izakayas {...props} /> }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

/** 描いたカードの番号（<article id="izakaya-<番号>"> の順） */
function cardIds(html: string): number[] {
  return [...html.matchAll(/<article[^>]*\bid="izakaya-([0-9]+)"/g)].map((m) => Number(m[1]));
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

describe("最初の10件と「次の10件を表示」（FR-001・FR-002）", () => {
  it("25件・shown なし: カードは先頭の10件。件数の文「25件中10件を表示」、ボタン「次の10件を表示」（11件目の店の # 付き）", () => {
    const html = render("/izakayas?locale=ja", data(25));
    expect(cardIds(html)).toEqual(range(101, 110));
    expect(statusText(html)).toBe("25件中10件を表示");
    expect(moreLink(html)).toEqual({ href: "/izakayas?locale=ja&random=777&shown=20#izakaya-111", text: "次の10件を表示" });
  });

  it("25件・shown=20: カードは20件。ボタン「残りの5件を表示」、shown=30 と21件目の店の #", () => {
    const html = render("/izakayas?locale=ja&shown=20", data(25));
    expect(cardIds(html)).toEqual(range(101, 120));
    expect(statusText(html)).toBe("25件中20件を表示");
    expect(moreLink(html)).toEqual({ href: "/izakayas?locale=ja&random=777&shown=30#izakaya-121", text: "残りの5件を表示" });
  });

  it("25件・shown=30: 全部を出し、ボタンは無い。件数の文は残る（S-03）", () => {
    const html = render("/izakayas?locale=ja&shown=30", data(25));
    expect(cardIds(html)).toEqual(range(101, 125));
    expect(statusText(html)).toBe("25件中25件を表示");
    expect(moreLink(html)).toBeNull();
  });

  it("残りがちょうど10件なら「次の10件を表示」、9件なら「残りの9件を表示」", () => {
    expect(moreLink(render("/izakayas?locale=ja", data(20)))?.text).toBe("次の10件を表示");
    expect(moreLink(render("/izakayas?locale=ja", data(19)))?.text).toBe("残りの9件を表示");
  });

  it("11件: 10件と「残りの1件を表示」、件数の文「11件中10件を表示」", () => {
    const html = render("/izakayas?locale=ja", data(11));
    expect(cardIds(html)).toEqual(range(101, 110));
    expect(statusText(html)).toBe("11件中10件を表示");
    expect(moreLink(html)?.text).toBe("残りの1件を表示");
  });

  it("10件ちょうど・9件: 全店を出し、ボタンも件数の文も無い", () => {
    for (const n of [10, 9]) {
      const html = render("/izakayas?locale=ja", data(n));
      expect(cardIds(html)).toEqual(range(101, 100 + n));
      expect(statusText(html)).toBeNull();
      expect(html).not.toContain('role="status"');
      expect(moreLink(html)).toBeNull();
    }
  });

  it("0件: カードもボタンも件数の文も無い", () => {
    const html = render("/izakayas?locale=ja&shown=20", data(0));
    expect(html).not.toContain("<article");
    expect(html).not.toContain('role="status"');
    expect(moreLink(html)).toBeNull();
  });

  it("英語: 「Showing 10 of 25」「Show next 10」、shown=20 で「Show remaining 5」", () => {
    const first = render("/izakayas?locale=en", data(25));
    expect(statusText(first)).toBe("Showing 10 of 25");
    expect(moreLink(first)).toEqual({ href: "/izakayas?locale=en&random=777&shown=20#izakaya-111", text: "Show next 10" });
    const second = render("/izakayas?locale=en&shown=20", data(25));
    expect(statusText(second)).toBe("Showing 20 of 25");
    expect(moreLink(second)?.text).toBe("Show remaining 5");
  });

  it("件数の文はボタンの前に置く（読み上げの順。research.md R-03）。どちらもカードの並びの後", () => {
    const html = render("/izakayas?locale=ja", data(25));
    const lastCard = html.lastIndexOf("<article");
    const status = html.indexOf('role="status"');
    const link = html.indexOf('data-testid="izakaya-list-more"');
    expect(lastCard).toBeGreaterThan(0);
    expect(status).toBeGreaterThan(lastCard);
    expect(link).toBeGreaterThan(status);
  });

  it("ボタンはふつうの <a>（React Router の Link の data 属性も、button の要素も無い。R-03）", () => {
    const html = render("/izakayas?locale=ja", data(25));
    const match = /<a[^>]*data-testid="izakaya-list-more"[^>]*>/.exec(html)![0];
    expect(match).toContain('data-slot="button"');
    expect(match).not.toContain("data-discover");
    expect(html).not.toMatch(/<button[^>]*>次の10件を表示/);
  });
});

describe("shown の読み方（FR-005。parseShown は test/izakaya-search.test.ts）", () => {
  it.each([
    ["abc", 10],
    ["0", 10],
    ["010", 10],
    ["15", 20],
    ["200", 25],
  ])("shown=%s → %i 件", (value, count) => {
    const html = render(`/izakayas?locale=ja&shown=${value}`, data(25));
    expect(cardIds(html)).toHaveLength(count);
  });

  it("shown が2つなら最後の値", () => {
    expect(cardIds(render("/izakayas?locale=ja&shown=30&shown=20", data(25)))).toHaveLength(20);
  });
});

describe("ボタンの href（R-05。今の URL の shown だけを置き換える）", () => {
  it("言語の指定の無い /izakayas でも、言語を足さない", () => {
    expect(moreLink(render("/izakayas", data(25)))?.href).toBe("/izakayas?random=777&shown=20#izakaya-111");
  });

  it("ほかのクエリは元の文字と順のまま（旧サイトの utf8・前後に空白のある店名・空のタグの値）", () => {
    const search = "?utf8=%E2%9C%93&q%5Bname_cont%5D=+a+&q%5Btags_id_all%5D%5B%5D=&shown=10&locale=ja";
    expect(moreLink(render(`/izakayas${search}`, data(25)))?.href).toBe(
      "/izakayas?utf8=%E2%9C%93&q%5Bname_cont%5D=+a+&q%5Btags_id_all%5D%5B%5D=&locale=ja&random=777&shown=20#izakaya-111",
    );
  });

  it("パスは今のまま（入口の 0 番の後の /izakayas/ でも）", () => {
    expect(moreLink(render("/izakayas/?locale=ja", data(25)))?.href).toBe("/izakayas/?locale=ja&random=777&shown=20#izakaya-111");
  });
});

describe("カードの id（data-model.md の 4）", () => {
  it("一覧のカードは <article id=\"izakaya-<番号>\"> で、貼り付くヘッダーに隠れないための scroll-margin-top が付く", () => {
    const html = render("/izakayas?locale=ja", data(12));
    const article = /<article[^>]*\bid="izakaya-101"[^>]*>/.exec(html)![0];
    expect(article).toMatch(/class="[^"]*\bscroll-mt-/);
  });

  it("IzakayaCard は anchorId が無ければ id も scroll-margin-top も付けない（マイページのカード）", () => {
    const base = { id: 1, name: "架空酒場", placeId: "synthetic-place-0001", tags: [], maps: null };
    const plain = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/profile?locale=ja"]}>
        <IzakayaCard {...base} />
      </MemoryRouter>,
    );
    const article = /<article[^>]*>/.exec(plain)![0];
    expect(article).not.toMatch(/\bid="/);
    expect(article).not.toContain("scroll-mt-");
    const anchored = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/izakayas?locale=ja"]}>
        <IzakayaCard {...base} anchorId="izakaya-1" />
      </MemoryRouter>,
    );
    expect(/<article[^>]*>/.exec(anchored)![0]).toMatch(/\bid="izakaya-1"/);
  });
});

describe("リンクとフォームの種（F13。spec の FR-004・FR-005、research.md R-04）", () => {
  const withTags = (): LoaderData =>
    ({ ...data(25), tags: [{ id: 1, name: "合成タグA" }, { id: 2, name: "合成タグB" }], query: { name: "a", tagIds: [1] } }) as LoaderData;

  it("URL に種が無いサーバーの描画でも、「次の10件を表示」の href に loader の種が付く", () => {
    expect(moreLink(render("/izakayas?locale=ja", data(25)))?.href).toBe("/izakayas?locale=ja&random=777&shown=20#izakaya-111");
  });

  it("URL の種が形に合わないときも、loader の種に置き換える", () => {
    expect(moreLink(render("/izakayas?random=abc&locale=ja", data(25)))?.href).toBe("/izakayas?locale=ja&random=777&shown=20#izakaya-111");
  });

  it("タグ・検索解除・絞り込み解除のリンクに種が付き、shown は付かない", () => {
    const html = render("/izakayas?q%5Bname_cont%5D=a&q%5Btags_id_all%5D%5B%5D=1&locale=ja&shown=20", withTags());
    const hrefs = [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1]!.replaceAll("&amp;", "&")).filter((h) => h.startsWith("/izakayas?"));
    const conditionLinks = hrefs.filter((h) => !h.includes("#"));
    expect(conditionLinks.length).toBeGreaterThanOrEqual(4);
    for (const href of conditionLinks) {
      expect(new URL(href, "http://localhost").searchParams.getAll("random")).toEqual(["777"]);
      expect(href).not.toContain("shown=");
    }
  });

  it("店名検索のフォームに、種の hidden が1つある", () => {
    const html = render("/izakayas?locale=ja", data(25));
    expect([...html.matchAll(/<input[^>]*name="random"[^>]*>/g)].map((m) => /value="([^"]*)"/.exec(m[0])?.[1])).toEqual(["777"]);
  });
});
