// 詳細の画面のサーバーの描画（app/routes/izakaya.tsx の既定の export。specs/004-izakaya の contracts/screens.md の「共通」「詳細」、
// research.md R-08・R-11、tasks.md T034・T038）。workerd には DOM が無いので、確かめるのはサーバーの描画だけ。
// 紹介文が、改行を保つ表示（white-space: pre-line）の文字として出て、HTML として解釈されないことは、合成データに改行や < を含む店が無いので、ここで確かめる。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";

import Izakaya from "../app/routes/izakaya";

type Props = Parameters<typeof Izakaya>[0];
type LoaderData = Props["loaderData"];

const LINKS = {
  googleMap: "https://www.google.com/maps/search/?api=1&query=x&query_place_id=synthetic-place-0001",
  directions: "https://www.google.com/maps/dir/?api=1&destination=x&destination_place_id=synthetic-place-0001",
  youtube: "https://www.youtube.com/results?search_query=x",
};

function data(overrides: Partial<LoaderData["shop"]> = {}, maps: LoaderData["maps"] = null): LoaderData {
  return {
    shop: {
      id: 1,
      name: "架空酒場 テスト",
      description: "一行目\n二行目",
      placeId: "synthetic-place-0001",
      tags: [
        { id: 1, name: "合成タグA" },
        { id: 2, name: "合成タグB" },
      ],
      ...overrides,
    },
    links: LINKS,
    maps,
  };
}

function render(url: string, loaderData: LoaderData): string {
  const props = { loaderData } as unknown as Props;
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[url]}>
      <Izakaya {...props} />
    </MemoryRouter>,
  );
}

describe("紹介文", () => {
  it("改行を保つ表示（pre-line）で、文字のまま出る", () => {
    const html = render("/izakayas/1?locale=ja", data());
    expect(html).toContain('data-testid="shop-description"');
    expect(html).toContain("whitespace-pre-line");
    expect(html).toContain("一行目\n二行目");
  });

  it("HTML の記号は解釈されず、エスケープされる", () => {
    const html = render("/izakayas/1?locale=ja", data({ description: "<b>強調</b> & <script>alert(1)</script>" }));
    expect(html).toContain("&lt;b&gt;強調&lt;/b&gt;");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<b>強調");
    expect(html).not.toContain("<script>alert");
  });

  it("null のときは、紹介文の要素を出さない", () => {
    const html = render("/izakayas/1?locale=ja", data({ description: null }));
    expect(html).not.toContain("shop-description");
  });
});

describe("店名・タグ・紹介文の lang", () => {
  it("英語の画面では、店名（h1）・タグ・紹介文に lang=ja", () => {
    const html = render("/izakayas/1?locale=en", data());
    expect(html).toMatch(/<h1[^>]*lang="ja"[^>]*>架空酒場 テスト<\/h1>/);
    expect(html).toMatch(/<li[^>]*lang="ja"[^>]*>合成タグA<\/li>/);
    expect(html).toMatch(/<[a-z]+ [^>]*lang="ja"[^>]*data-testid="shop-description"|<[a-z]+ [^>]*data-testid="shop-description"[^>]*lang="ja"/);
  });

  it("日本語の画面では lang を付けない", () => {
    const html = render("/izakayas/1?locale=ja", data());
    expect(html).not.toContain("lang=");
  });
});

describe("ボタン", () => {
  it("2つのリンク（行き方・YouTube）は新しいタブで開き、opener を渡さない。文言は言語で変わる", () => {
    const ja = render("/izakayas/1?locale=ja", data());
    for (const [url, label] of [
      [LINKS.directions, "行き方を調べる"],
      [LINKS.youtube, "YouTubeで検索"],
    ] as const) {
      const escaped = url.replace(/&/g, "&amp;");
      expect(ja).toMatch(new RegExp(`<a [^>]*href="${escaped.replace(/[?.]/g, "\\$&")}"[^>]*>${label}</a>`));
    }
    expect((ja.match(/target="_blank"/g) ?? []).length).toBe(2);
    expect((ja.match(/rel="noopener noreferrer"/g) ?? []).length).toBe(2);

    const en = render("/izakayas/1?locale=en", data());
    expect(en).toContain("Search Directions");
    expect(en).toContain("Search on YouTube");
  });

  it("「Googleマップで見る」は出さない（#64。写真の部品が地図で開く導線を出す）", () => {
    for (const locale of ["ja", "en"] as const) {
      const html = render(`/izakayas/1?locale=${locale}`, data());
      expect(html).not.toContain("Google Mapで見る");
      expect(html).not.toContain("View on Google Map");
      expect(html).not.toContain(LINKS.googleMap.replace(/&/g, "&amp;"));
    }
  });
});

describe("並び（#64）", () => {
  it("写真の部品 → 紹介文 → 行き方を調べる → YouTube の順", () => {
    const html = render("/izakayas/1?locale=ja", data());
    const photo = html.indexOf('data-testid="place-photo"');
    const description = html.indexOf('data-testid="shop-description"');
    const directions = html.indexOf("行き方を調べる");
    const youtube = html.indexOf("YouTubeで検索");
    expect(photo).toBeGreaterThan(-1);
    expect(description).toBeGreaterThan(photo);
    expect(directions).toBeGreaterThan(description);
    expect(youtube).toBeGreaterThan(directions);
  });

  it("紹介文が無い店では、写真の部品のすぐ後が行き方のリンク（空の要素を出さない）", () => {
    const html = render("/izakayas/1?locale=ja", data({ description: null }));
    expect(html).not.toContain("shop-description");
    expect(html.indexOf("行き方を調べる")).toBeGreaterThan(html.indexOf('data-testid="place-photo"'));
  });
});

describe("写真の場所", () => {
  it("設定が無ければ代替の画像で、リンクにしない（同じ画面）。place_id を data 属性に持つ", () => {
    const html = render("/izakayas/1?locale=ja", data({}, null));
    expect(html).toContain('data-testid="place-photo"');
    expect(html).toContain('data-place-id="synthetic-place-0001"');
    expect(html).toContain('role="img"');
    // 外へのボタン以外のリンク（サイト内のリンク）で写真を包まない
    expect(html).not.toMatch(/<a [^>]*href="\/izakayas[^"]*"[^>]*>\s*<div[^>]*role="img"/);
  });

  it("設定があれば空の枠（キーを HTML に出さない）", () => {
    const html = render("/izakayas/1?locale=ja", data({}, { browserKey: "dummy-key" }));
    expect(html).toContain("min-h-[180px]");
    expect(html).not.toContain("dummy-key");
  });
});

describe("お気に入りと旅程表への追加は無い", () => {
  it("button・form・aria-pressed が無い", () => {
    const html = render("/izakayas/1?locale=ja", data());
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("aria-pressed");
  });
});
