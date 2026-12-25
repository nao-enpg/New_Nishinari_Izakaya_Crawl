// 詳細の画面のサーバーの描画（app/routes/izakaya.tsx の既定の export。specs/004-izakaya の contracts/screens.md の「共通」「詳細」、
// research.md R-08・R-11、tasks.md T034・T038）。workerd には DOM が無いので、確かめるのはサーバーの描画だけ。
// 紹介文が、改行を保つ表示（white-space: pre-line）の文字として出て、HTML として解釈されないことは、合成データに改行や < を含む店が無いので、ここで確かめる。
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { messages } from "../app/i18n";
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
      favoriteId: null,
      ...overrides,
    },
    links: LINKS,
    maps,
    isLoggedIn: false,
    plans: [],
    // F23 の Phase 2 で loader の値に足した（画面はまだ使わない。US1 から）
    reviews: { total: 0, items: [], capped: false },
    viewer: null,
    // F24（ログインしていないときは null）
    checkin: null,
  };
}

function render(url: string, loaderData: LoaderData): string {
  const props = { loaderData } as unknown as Props;
  // F15: 「旅程表に追加」は fetcher で送るので、データの router の中で描く
  const router = createMemoryRouter([{ path: "*", Component: () => <Izakaya {...props} /> }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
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

// F23（specs/023-izakaya-reviews の contracts/screens.md の 1・2・4・7、spec の FR-001、tasks.md T013）
describe("丸いボタンの列（F23 の US1）", () => {
  it("「行き方を調べる」「YouTubeで検索」の行は無い（丸いボタンの「経路検索」「動画検索」にした）", () => {
    for (const locale of ["ja", "en"] as const) {
      const html = render(`/izakayas/1?locale=${locale}`, data());
      for (const old of ["行き方を調べる", "YouTubeで検索", "Search Directions", "Search on YouTube"]) expect(html).not.toContain(old);
    }
  });

  it("2つのリンク（経路検索・動画検索）は新しいタブで開き、opener を渡さない", () => {
    const html = render("/izakayas/1?locale=ja", data());
    for (const url of [LINKS.directions, LINKS.youtube]) {
      expect(html).toMatch(new RegExp(`<a [^>]*href="${url.replace(/&/g, "&amp;").replace(/[?.]/g, "\\$&")}"[^>]*target="_blank"[^>]*rel="noopener noreferrer"`));
    }
    expect((html.match(/target="_blank"/g) ?? []).length).toBe(2);
    expect((html.match(/rel="noopener noreferrer"/g) ?? []).length).toBe(2);
  });

  it("「Googleマップで見る」は出さない（#64。写真の部品が地図で開く導線を出す）", () => {
    for (const locale of ["ja", "en"] as const) {
      const html = render(`/izakayas/1?locale=${locale}`, data());
      expect(html).not.toContain("Google Mapで見る");
      expect(html).not.toContain("View on Google Map");
      expect(html).not.toContain(LINKS.googleMap.replace(/&/g, "&amp;"));
    }
  });

  it("「クチコミ X」の X は loader の件数", () => {
    const html = render("/izakayas/1?locale=ja", { ...data(), reviews: { total: 12, items: [], capped: false } });
    expect(html).toMatch(/<a [^>]*href="#reviews"[^>]*>[\s\S]*?クチコミ 12<\/span><\/a>/);
  });
});

describe("並び（F23。contracts/screens.md の 1）", () => {
  /** 並びの目印の位置 */
  function positions(html: string) {
    return {
      h1: html.indexOf("<h1"),
      tags: html.indexOf("合成タグA"),
      checkin: html.indexOf('data-testid="checkin"'),
      group: html.indexOf('role="group"'),
      photo: html.indexOf('data-testid="place-photo"'),
      description: html.indexOf('data-testid="shop-description"'),
      reviews: html.indexOf('<section aria-labelledby="reviews"'),
    };
  }

  it("h1 → タグ → 丸いボタンの列 → 写真の部品 → 紹介文 → クチコミの節の順", () => {
    const p = positions(render("/izakayas/1?locale=ja", data()));
    expect(p.h1).toBeGreaterThan(-1);
    expect(p.tags).toBeGreaterThan(p.h1);
    expect(p.group).toBeGreaterThan(p.tags);
    expect(p.photo).toBeGreaterThan(p.group);
    expect(p.description).toBeGreaterThan(p.photo);
    expect(p.reviews).toBeGreaterThan(p.description);
  });

  it("チェックインのボタン（F24。S-03 の A）は、タグの下・丸いボタンの列の上。ログインしていなくても出る（ログインへのリンク）", () => {
    const anonymous = positions(render("/izakayas/1?locale=ja", data()));
    expect(anonymous.checkin).toBeGreaterThan(anonymous.tags);
    expect(anonymous.group).toBeGreaterThan(anonymous.checkin);
    const loggedIn = render("/izakayas/1?locale=ja", {
      ...data(),
      isLoggedIn: true,
      checkin: { location: { lat: 34.6485, lng: 135.5012 }, visits: { count: 3, lastDay: "2026-12-24", today: false } },
    });
    const p = positions(loggedIn);
    expect(p.checkin).toBeGreaterThan(p.tags);
    expect(p.group).toBeGreaterThan(p.checkin);
    expect(p.photo).toBeGreaterThan(p.group);
    expect(loggedIn).toContain("来店 3回・最終来店 12月24日");
  });

  it("タグの無い店でも、チェックインのボタンは h1 の下・丸いボタンの列の上", () => {
    const p = positions(render("/izakayas/1?locale=ja", data({ tags: [] })));
    expect(p.checkin).toBeGreaterThan(p.h1);
    expect(p.group).toBeGreaterThan(p.checkin);
  });

  it("紹介文が無い店でも、写真の部品のすぐ後がクチコミの節（空の要素を出さない）", () => {
    const p = positions(render("/izakayas/1?locale=ja", data({ description: null })));
    expect(p.description).toBe(-1);
    expect(p.group).toBeGreaterThan(p.tags);
    expect(p.photo).toBeGreaterThan(p.group);
    expect(p.reviews).toBeGreaterThan(p.photo);
  });
});

describe("クチコミの節の見出し（F23 の US1。一覧は US3）", () => {
  it("h2#reviews（tabIndex=-1・貼り付くヘッダーに隠れない）に「クチコミ」と件数（--muted-foreground）", () => {
    const html = render("/izakayas/1?locale=ja", { ...data(), reviews: { total: 3, items: [], capped: false } });
    const h2 = /<h2 ([^>]*)>([\s\S]*?)<\/h2>/.exec(html.slice(html.indexOf('<section aria-labelledby="reviews"')))!;
    expect(h2[1]).toContain('id="reviews"');
    expect(h2[1]).toContain('tabindex="-1"');
    expect(h2[1]).toMatch(/scroll-mt-/);
    expect(h2[2]).toMatch(/^クチコミ <span class="[^"]*text-muted-foreground[^"]*">3件<\/span>$/);
  });

  it("英語の画面は Reviews と件数（数だけ）", () => {
    const html = render("/izakayas/1?locale=en", { ...data(), reviews: { total: 3, items: [], capped: false } });
    expect(html).toMatch(/<h2 [^>]*id="reviews"[^>]*>Reviews <span class="[^"]*">3<\/span><\/h2>/);
  });
});

describe("お気に入り（A-010）", () => {
  it("ログイン中は、店名（h1）の右にハート。動き出す前（サーバーの描画）は form を出さず、押せない button（disabled・type=button）。名前は「お気に入り」", () => {
    const html = render("/izakayas/1?locale=ja", { ...data(), isLoggedIn: true });
    expect(html).toMatch(/<\/h1><div class="shrink-0"><button[^>]*type="button"[^>]*disabled=""[^>]*aria-pressed="false"/);
    expect(html).toContain('<span class="sr-only">お気に入り</span>');
    // JavaScript が無いときに一覧へ飛ぶ送り先（/favorites）を出さない
    expect(html).not.toContain("/favorites");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("fill-accent-neon");
  });

  it("入っていれば aria-pressed=true で、ハートは桃色の塗り（動き出す前でも形で分かる）", () => {
    const html = render("/izakayas/1?locale=en", { ...data({ favoriteId: 42 }), isLoggedIn: true });
    expect(html).toMatch(/<\/h1><div class="shrink-0"><button[^>]*disabled=""[^>]*aria-pressed="true"/);
    expect(html).toContain("fill-accent-neon");
    expect(html).toContain('<span class="sr-only">Favorite</span>');
  });

  it("ログインしていないときは、ハートを出さない", () => {
    const html = render("/izakayas/1?locale=ja", data());
    expect(html).not.toContain("aria-pressed");
    expect(html).not.toContain("/favorites");
  });
});

describe("パソコンの幅の形（差分台帳 C-056。案C）", () => {
  it("入れ物はパソコンの幅で max-w-6xl（スマホとタブレットは max-w-2xl のまま）", () => {
    const html = render("/izakayas/1?locale=ja", data());
    expect(html).toMatch(/<main class="mx-auto w-full max-w-2xl space-y-6 px-4 py-6 lg:max-w-6xl lg:py-8">/);
  });

  it("上の帯は、店名とタグ（左）とチェックイン（右 280px）の2列。帯の中の順は店名 → タグ → チェックイン", () => {
    const html = render("/izakayas/1?locale=ja", { ...data(), isLoggedIn: true });
    const head = html.match(/<div data-testid="detail-head" class="([^"]*)">([\s\S]*?)<div role="group"/);
    expect(head).not.toBeNull();
    expect(head![1]).toContain("lg:grid-cols-[minmax(0,1fr)_280px]");
    expect(head![1]).toContain("space-y-6");
    const body = head![2];
    expect(body.indexOf("<h1")).toBeLessThan(body.indexOf("<ul"));
    expect(body.indexOf("<ul")).toBeLessThan(body.indexOf('data-testid="checkin"'));
  });

  it("下の2列は、写真の部品（左 400px）と、紹介文とクチコミ（右）。並び（DOM の順）は写真の部品 → 紹介文 → クチコミのまま", () => {
    const html = render("/izakayas/1?locale=ja", data({}, { browserKey: "dummy-key" }));
    const at = html.indexOf('data-testid="detail-body"');
    expect(at).toBeGreaterThan(html.indexOf('role="group"'));
    expect(html).toMatch(/<div data-testid="detail-body" class="[^"]*lg:grid-cols-\[400px_minmax\(0,1fr\)\][^"]*">/);
    const rest = html.slice(at);
    expect(rest.indexOf('data-testid="place-photo"')).toBeLessThan(rest.indexOf('data-testid="shop-description"'));
    expect(rest.indexOf('data-testid="shop-description"')).toBeLessThan(rest.indexOf('id="reviews"'));
  });
});

describe("写真の場所", () => {
  it("部品の枠を --card の地の枠（線と余白）で囲まない（C-053。UI 改善案の1）。幅は 250〜400px の入れ物", () => {
    const html = render("/izakayas/1?locale=ja", data({}, { browserKey: "dummy-key" }));
    expect(html).not.toContain("rounded-[20px] border bg-card p-3");
    expect(html).toMatch(/<div class="mx-auto w-full max-w-\[400px\] min-w-\[250px\] lg:mx-0">\s*<div[^>]*data-testid="place-photo"/);
  });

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

describe("お気に入りは無い（未ログインの画面）", () => {
  it("未ログインでは button・form・aria-pressed が無い（旅程表への追加は F15 でログイン中だけ出す）", () => {
    const html = render("/izakayas/1?locale=ja", data());
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("aria-pressed");
  });
});

// F15 の「旅程表に追加」の枠は詳細に無い（F23。S-01 の B。contracts/screens.md の 1・7、tasks.md T019）。旅程表への追加は丸いボタンの「旅程表追加」のシートから
describe("旅程表に追加の枠が無い（F23 の US2。S-01 の B）", () => {
  const PLANS = [
    { id: 9, name: "合成の旅程表B" },
    { id: 4, name: "合成の旅程表A" },
  ];

  it("ログイン中でも、枠（見出し・旅程表を選ぶ欄・「追加」）と #detail-add-to-plan へのリンクが無い。「旅程表追加」は disabled の button", () => {
    for (const plans of [PLANS, []]) {
      const html = render("/izakayas/1?locale=ja", { ...data(), isLoggedIn: true, plans });
      expect(html).not.toContain("detail-add-to-plan");
      expect(html).not.toContain("旅程表に追加</h2>");
      expect(html).not.toContain("<form");
      expect(html).not.toContain("<select");
      expect(html).not.toContain('name="izakaya_plan[plan_id]"');
      expect(html).not.toMatch(/>追加<\/button>/);
      expect(html).not.toContain("/plans/new");
      expect(html).toMatch(/<button [^>]*type="button"[^>]*disabled=""[^>]*>[\s\S]*?旅程表追加<\/span><\/button>/);
    }
  });

  it("「旅程表を選んでいない」の Cookie の知らせ（izakaya_plans_plan_required）を受けても、詳細に欄の下の理由を出さない（欄が無い）", () => {
    const props = { loaderData: { ...data(), isLoggedIn: true, plans: PLANS } } as unknown as Props;
    const router = createMemoryRouter(
      [
        {
          id: "root",
          path: "/",
          loader: () => ({ flash: { key: "izakaya_plans_plan_required", id: "flash-1", type: "danger" } }),
          Component: () => <Outlet />,
          children: [{ path: "*", Component: () => <Izakaya {...props} /> }],
        },
      ],
      {
        initialEntries: ["/izakayas/1?locale=ja"],
        hydrationData: { loaderData: { root: { flash: { key: "izakaya_plans_plan_required", id: "flash-1", type: "danger" } } } },
      },
    );
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    expect(html).toContain("<main");
    expect(html).not.toContain(messages.ja.flash.messages.izakaya_plans_plan_required);
    expect(html).not.toContain('aria-invalid="true"');
  });

  it("ログインしていない: 「旅程表追加」も枠も出さない", () => {
    const html = render("/izakayas/1?locale=ja", data());
    expect(html).not.toContain("旅程表追加");
    expect(html).not.toContain("旅程表に追加");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<select");
    expect(html).not.toContain("/plans/new");
  });
});
