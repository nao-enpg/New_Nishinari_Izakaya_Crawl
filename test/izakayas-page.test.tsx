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
  return { shops: shops(n), tags: [], query: { name: "", tagIds: [] }, seed: SEED, isLoggedIn: false, maps: null, plans: [], visitCounts: {} } as LoaderData;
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

  it("タグ・条件を外す・すべて解除のリンクに種が付き、shown は付かない（F20 で検索解除・絞り込み解除を置き換えた）", () => {
    const html = render("/izakayas?q%5Bname_cont%5D=a&q%5Btags_id_all%5D%5B%5D=1&locale=ja&shown=20", withTags());
    const hrefs = [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1]!.replaceAll("&amp;", "&")).filter((h) => h.startsWith("/izakayas?"));
    const conditionLinks = hrefs.filter((h) => !h.includes("#"));
    expect(conditionLinks.length).toBeGreaterThanOrEqual(5);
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

// ---- F20（specs/020-izakaya-list-toolbar の spec の FR-001〜FR-006、research.md S-01〜S-04・R-01〜R-03、tasks.md T002・T005） ----

/** 2つの合成タグと、条件（店名・タグ）を入れた loader の値 */
function withQuery(n: number, name: string, tagIds: number[]): LoaderData {
  return { ...data(n), tags: [{ id: 1, name: "合成タグA" }, { id: 2, name: "合成タグB" }], query: { name, tagIds } } as LoaderData;
}

/** 件数（data-testid="izakaya-count"）の文字。無ければ null */
function countText(html: string): string | null {
  return /<p[^>]*data-testid="izakaya-count"[^>]*>([^<]*)<\/p>/.exec(html)?.[1] ?? null;
}

/** 条件の行の中のリンク（aria-label と href）。行が無ければ空 */
function conditionLinks(html: string): { label: string | null; href: string; text: string }[] {
  const row = /<div[^>]*data-testid="izakaya-conditions"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "";
  return [...row.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({
    label: /aria-label="([^"]*)"/.exec(m[1]!)?.[1] ?? null,
    href: /href="([^"]*)"/.exec(m[1]!)![1]!.replaceAll("&amp;", "&"),
    text: m[2]!.replace(/<[^>]*>/g, ""),
  }));
}

describe("F20 上の操作の並び（FR-001・FR-003、S-01）", () => {
  it("上から、店名の入力欄 → 「検索」 → タグ → 近くの10件 → 地図 → 件数 → カードの順", () => {
    const html = render("/izakayas?locale=ja", data(25));
    const order = [
      html.indexOf('name="q[name_cont]"'),
      html.indexOf(">検索</button>"),
      html.indexOf('data-testid="tag-search"'),
      html.indexOf('data-testid="nearby-button"'),
      html.indexOf('data-testid="map-button"'),
      html.indexOf('data-testid="izakaya-count"'),
      html.indexOf("<article"),
    ];
    for (const at of order) expect(at).toBeGreaterThan(0);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("店名の検索の欄は開閉の欄（<details>）の中に無く、いつも出る。入力欄の名前と見える文字は「店名でさがす」", () => {
    const html = render("/izakayas?locale=ja", data(25));
    expect(html.match(/<details/g)?.length).toBe(1);
    expect(html.indexOf('name="q[name_cont]"')).toBeLessThan(html.indexOf("<details"));
    const input = /<input[^>]*name="q\[name_cont\]"[^>]*>/.exec(html)![0];
    expect(input).toContain('aria-label="店名でさがす"');
    expect(input).toContain('placeholder="店名でさがす"');
  });

  it("文言: 「タグ」「近くの10件」「地図」。今の「店名で検索する」「タグで検索する」「Googleマップを表示」「現在地から近い10件を表示」は無い", () => {
    const html = render("/izakayas?locale=ja", data(25));
    expect(html).toMatch(/<summary[^>]*>[\s\S]*タグ[\s\S]*<\/summary>/);
    const buttonText = (testId: string) => new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>([\\s\\S]*?)<\\/button>`).exec(html)?.[1]?.replace(/<[^>]*>/g, "");
    expect(buttonText("nearby-button")).toBe("近くの10件");
    expect(buttonText("map-button")).toBe("地図");
    for (const old of ["店名で検索する", "タグで検索する", "Googleマップを表示", "現在地から近い10件を表示", "検索解除", "絞り込み解除"]) expect(html).not.toContain(old);
  });

  it("「地図」は閉じているとき aria-expanded=\"false\"（S-04）。「地図」「近くの10件」は動き出すまで押せない", () => {
    const html = render("/izakayas?locale=ja", data(25));
    const map = /<button[^>]*data-testid="map-button"[^>]*>/.exec(html)![0];
    expect(map).toContain('aria-expanded="false"');
    expect(map).toContain("disabled");
    expect(/<button[^>]*data-testid="nearby-button"[^>]*>/.exec(html)![0]).toContain("disabled");
  });

  it("「近くの10件」は押して出し入れするボタンで、出していないとき aria-pressed=\"false\"（もう一度押すと解除。2026-12-25 Nao）", () => {
    const html = render("/izakayas?locale=ja", data(25));
    expect(/<button[^>]*data-testid="nearby-button"[^>]*>/.exec(html)![0]).toContain('aria-pressed="false"');
  });

  it("タグを2つ選んでいると、「タグ」に数 2 と読み上げの「2つ選択中」。選んでいなければ数は出ない", () => {
    const summary = (html: string) => /<summary[^>]*>([\s\S]*?)<\/summary>/.exec(html)![1]!;
    const chosen = summary(render("/izakayas?locale=ja", withQuery(25, "", [1, 2])));
    expect(chosen).toContain("2つ選択中");
    expect(chosen).toMatch(/aria-hidden="true"[^>]*>2</);
    const none = summary(render("/izakayas?locale=ja", withQuery(25, "", [])));
    expect(none).not.toContain("選択中");
  });
});

describe("F20 件数（FR-004、S-03）", () => {
  it("上に「25件」。0件のときも「0件」", () => {
    expect(countText(render("/izakayas?locale=ja", data(25)))).toBe("25件");
    expect(countText(render("/izakayas?locale=ja", data(0)))).toBe("0件");
  });

  it("英語は「25 places」。件数は role=\"status\" にしない（下の件数の文と読み上げが重ならない。R-03）", () => {
    const html = render("/izakayas?locale=en", data(25));
    expect(countText(html)).toBe("25 places");
    expect(/<p[^>]*data-testid="izakaya-count"[^>]*>/.exec(html)![0]).not.toContain("role=");
  });
});

describe("F20 今の条件と外し方（FR-004〜FR-006、S-02）", () => {
  it("条件が無いときは、外すリンクも「すべて解除」も無い", () => {
    expect(conditionLinks(render("/izakayas?locale=ja", data(25)))).toEqual([]);
  });

  it("店名だけ: 店名を外すリンク1つ（読み上げ「aを外す」）。行き先は種と言語を残し、shown を付けない。「すべて解除」は無い", () => {
    const links = conditionLinks(render("/izakayas?q%5Bname_cont%5D=a&locale=ja&shown=20", withQuery(25, "a", [])));
    expect(links).toEqual([{ label: "aを外す", href: "/izakayas?random=777&locale=ja", text: "a" }]);
  });

  it("タグ2つ: タグを表示順に外すリンク2つ。1つを外すと、もう1つのタグは残る", () => {
    const links = conditionLinks(render("/izakayas?locale=ja", withQuery(25, "", [2, 1])));
    expect(links.map((l) => l.label ?? l.text)).toEqual(["合成タグAを外す", "合成タグBを外す", "すべて解除"]);
    expect(links[0]!.href).toBe("/izakayas?q%5Btags_id_all%5D%5B%5D=2&random=777&locale=ja");
    expect(links[1]!.href).toBe("/izakayas?q%5Btags_id_all%5D%5B%5D=1&random=777&locale=ja");
  });

  it("店名とタグ: 店名を外すとタグが残り、タグを外すと店名が残る。「すべて解除」は両方を外し、種と言語を残す", () => {
    const links = conditionLinks(render("/izakayas?q%5Bname_cont%5D=a&q%5Btags_id_all%5D%5B%5D=1&locale=ja", withQuery(25, "a", [1])));
    expect(links).toEqual([
      { label: "aを外す", href: "/izakayas?q%5Btags_id_all%5D%5B%5D=1&random=777&locale=ja", text: "a" },
      { label: "合成タグAを外す", href: "/izakayas?q%5Bname_cont%5D=a&random=777&locale=ja", text: "合成タグA" },
      { label: null, href: "/izakayas?random=777&locale=ja", text: "すべて解除" },
    ]);
  });

  it("英語: 「Remove a」「Clear all」。タグの名前の所だけ lang=\"ja\"", () => {
    const html = render("/izakayas?q%5Bname_cont%5D=a&q%5Btags_id_all%5D%5B%5D=1&locale=en", withQuery(25, "a", [1]));
    const links = conditionLinks(html);
    expect(links.map((l) => l.label ?? l.text)).toEqual(["Remove a", "Remove 合成タグA", "Clear all"]);
    expect(links[2]!.href).toBe("/izakayas?random=777&locale=en");
    // 読み上げの英語の文には lang を付けず、タグの名前の所だけ lang="ja"
    const tagLink = /<a[^>]*aria-label="Remove 合成タグA"[^>]*>[\s\S]*?<\/a>/.exec(html)![0];
    expect(tagLink).toContain('<span lang="ja"');
    expect(/<a[^>]*aria-label="Remove 合成タグA"[^>]*>/.exec(html)![0]).not.toContain("lang=");
  });
});

// ---- タグの見出し（差分台帳 C-054。app/lib/tag-categories.ts） ----

describe("タグの見出し（C-054）", () => {
  const categorized = (): LoaderData =>
    ({
      ...data(25),
      tags: [
        { id: 1, name: "合成タグ料理1", category: "food" },
        { id: 2, name: "合成タグ見出しなし", category: null },
        { id: 3, name: "合成タグエリア", category: "area" },
        { id: 4, name: "合成タグ料理2", category: "food" },
      ],
    }) as LoaderData;

  /** タグの欄（<details> の中）の見出しのまとまり: 見出しの文字と、その中のタグの名前 */
  function groups(html: string): { label: string; tags: string[] }[] {
    const details = /<details[^>]*data-testid="tag-search"[^>]*>([\s\S]*?)<\/details>/.exec(html)![1]!;
    return [...details.matchAll(/<div[^>]*role="group"[^>]*aria-labelledby="([^"]*)"[^>]*>([\s\S]*?)<\/ul><\/div>/g)].map((m) => {
      const label = new RegExp(`<p[^>]*id="${m[1]}"[^>]*>([^<]*)</p>`).exec(m[2]!)?.[1] ?? "";
      const tags = [...m[2]!.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map((a) => a[1]!.replace(/<[^>]*>/g, ""));
      return { label, tags };
    });
  }

  it("見出しの決まった順（エリア → 料理 → その他）にまとめ、見出しの中は表示順のまま", () => {
    expect(groups(render("/izakayas?locale=ja", categorized()))).toEqual([
      { label: "エリア", tags: ["合成タグエリア"] },
      { label: "料理", tags: ["合成タグ料理1", "合成タグ料理2"] },
      { label: "その他", tags: ["合成タグ見出しなし"] },
    ]);
  });

  it("英語の画面では、見出しの名前も英語", () => {
    expect(groups(render("/izakayas?locale=en", categorized())).map((g) => g.label)).toEqual(["Area", "Food", "Other"]);
  });

  it("どのタグにも見出しが無いときは、見出しを出さずに今の1つの並び", () => {
    const html = render("/izakayas?locale=ja", withQuery(25, "", []));
    expect(groups(html)).toEqual([]);
    expect(html).not.toContain("その他");
    const details = /<details[^>]*data-testid="tag-search"[^>]*>([\s\S]*?)<\/details>/.exec(html)![1]!;
    expect([...details.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map((a) => a[1]!.replace(/<[^>]*>/g, ""))).toEqual(["合成タグA", "合成タグB"]);
  });
});
