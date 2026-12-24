// 詳細の丸いボタンの列（app/components/detail-actions.tsx の DetailActions。specs/023-izakaya-reviews の contracts/screens.md の 2、
// research.md R-01・R-09 と「文言の案」、tasks.md T012）。workerd には DOM が無いので、確かめるのはサーバーの描画（動き出す前）だけ。
// - role="group" と名前「この店の操作」。ログイン中は「旅程表追加」「経路検索」「動画検索」「クチコミ X」の順、ログインしていないときは後ろの3つ
// - 「経路検索」「動画検索」は新しいタブのリンク（opener を渡さない）で、名前の後ろに見えない文字「（新しいタブで開きます）」
// - 「クチコミ X」は href="#reviews"。X は件数（0 も出す）
// - 「旅程表追加」は、サーバーの描画では disabled の button（JavaScript が無いと押せない。S-01 の B）。#detail-add-to-plan へのリンクは無い
// - 「お気に入り」（差分台帳 A-009。ログイン中だけ、列の先頭）は、サーバーの描画では disabled の button。入っているかは aria-pressed で伝える
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { DetailActions, type DetailActionsProps } from "../app/components/detail-actions";

const LINKS = {
  directions: "https://www.google.com/maps/dir/?api=1&destination=x&destination_place_id=synthetic-place-0001",
  youtube: "https://www.youtube.com/results?search_query=x",
};

const PLANS = [
  { id: 9, name: "合成の旅程表B" },
  { id: 4, name: "合成の旅程表A" },
];

function props(overrides: Partial<DetailActionsProps> = {}): DetailActionsProps {
  return { izakayaId: 1, isLoggedIn: false, plans: [], links: LINKS, reviewCount: 3, favoriteId: null, ...overrides };
}

function render(locale: "ja" | "en", p: DetailActionsProps): string {
  // 旅程表追加は fetcher で送るので、データの router の中で描く
  const router = createMemoryRouter([{ path: "*", Component: () => <DetailActions {...p} /> }], { initialEntries: [`/izakayas/1?locale=${locale}`] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

/** 押せる要素（a と button）の開きタグと中身を、出てくる順に */
function controls(html: string): { tag: string; open: string; text: string }[] {
  const found: { tag: string; open: string; text: string }[] = [];
  const re = /<(a|button)(\s[^>]*)?>([\s\S]*?)<\/\1>/g;
  for (let m = re.exec(html); m !== null; m = re.exec(html)) {
    found.push({ tag: m[1]!, open: `<${m[1]}${m[2] ?? ""}>`, text: m[3]!.replace(/<[^>]*>/g, "") });
  }
  return found;
}

const amp = (url: string) => url.replace(/&/g, "&amp;");

describe("列（role=group）", () => {
  it("role=group で、名前は「この店の操作」（en は Actions for this izakaya）", () => {
    expect(render("ja", props())).toMatch(/<div [^>]*role="group"[^>]*aria-label="この店の操作"|<div [^>]*aria-label="この店の操作"[^>]*role="group"/);
    expect(render("en", props())).toContain('aria-label="Actions for this izakaya"');
  });

  it("ログイン中は5つ（お気に入り・旅程表追加・経路検索・動画検索・クチコミ X の順）", () => {
    const ja = controls(render("ja", props({ isLoggedIn: true, plans: PLANS })));
    expect(ja.map((c) => c.text)).toEqual(["お気に入り", "旅程表追加", "経路検索 （新しいタブで開きます）", "動画検索 （新しいタブで開きます）", "クチコミ 3"]);
    const en = controls(render("en", props({ isLoggedIn: true, plans: PLANS })));
    expect(en.map((c) => c.text)).toEqual(["Favorite", "Add to plan", "Route (opens in a new tab)", "YouTube (opens in a new tab)", "Reviews 3"]);
  });

  it("ログインしていないときは3つ（経路検索・動画検索・クチコミ X）。旅程表追加は無い", () => {
    const ja = controls(render("ja", props()));
    expect(ja.map((c) => c.text)).toEqual(["経路検索 （新しいタブで開きます）", "動画検索 （新しいタブで開きます）", "クチコミ 3"]);
    expect(render("ja", props())).not.toContain("旅程表追加");
    expect(render("ja", props())).not.toContain("お気に入り");
    expect(render("ja", props())).not.toContain("aria-pressed");
    const en = controls(render("en", props()));
    expect(en.map((c) => c.text)).toEqual(["Route (opens in a new tab)", "YouTube (opens in a new tab)", "Reviews 3"]);
  });

  it("列の数は、ログイン中 5・していないとき 3（等しい幅の格子）", () => {
    expect(render("ja", props({ isLoggedIn: true }))).toContain("grid-cols-5");
    expect(render("ja", props())).toContain("grid-cols-3");
  });
});

describe("経路検索・動画検索（新しいタブ）", () => {
  it("izakayaLinks の directions・youtube へ、target=_blank・rel=noopener noreferrer の a", () => {
    const list = controls(render("ja", props()));
    const directions = list[0]!;
    const youtube = list[1]!;
    for (const [c, url] of [
      [directions, LINKS.directions],
      [youtube, LINKS.youtube],
    ] as const) {
      expect(c.tag).toBe("a");
      expect(c.open).toContain(`href="${amp(url)}"`);
      expect(c.open).toContain('target="_blank"');
      expect(c.open).toContain('rel="noopener noreferrer"');
    }
  });

  it("新しいタブの文は見えない文字（sr-only）。名前の見える文字はボタンの名前だけ", () => {
    const html = render("ja", props());
    expect(html).toMatch(/<span class="sr-only"> （新しいタブで開きます）<\/span>/);
    expect((html.match(/（新しいタブで開きます）/g) ?? []).length).toBe(2);
  });
});

describe("クチコミ X", () => {
  it("href=#reviews の a で、X は件数", () => {
    const reviews = controls(render("ja", props({ reviewCount: 57 }))).at(-1)!;
    expect(reviews.tag).toBe("a");
    expect(reviews.open).toContain('href="#reviews"');
    expect(reviews.open).not.toContain("target=");
    expect(reviews.text).toBe("クチコミ 57");
  });

  it("0 件でも「クチコミ 0」を出す", () => {
    expect(controls(render("ja", props({ reviewCount: 0 }))).at(-1)!.text).toBe("クチコミ 0");
    expect(controls(render("en", props({ reviewCount: 0 }))).at(-1)!.text).toBe("Reviews 0");
  });
});

describe("旅程表追加（S-01 の B）", () => {
  it("サーバーの描画（動き出す前）は type=button の disabled な button。#detail-add-to-plan へのリンクは無い", () => {
    const html = render("ja", props({ isLoggedIn: true, plans: PLANS }));
    const add = controls(html)[1]!;
    expect(add.tag).toBe("button");
    expect(add.open).toContain('type="button"');
    expect(add.open).toMatch(/\sdisabled(=""|\s|>)/);
    expect(html).not.toContain("#detail-add-to-plan");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<select");
  });

  it("旅程表が無い人でも、ボタンは同じ（押した後のシートで案内する）", () => {
    const add = controls(render("ja", props({ isLoggedIn: true, plans: [] })))[1]!;
    expect(add.tag).toBe("button");
    expect(add.text).toBe("旅程表追加");
  });
});

describe("お気に入り（A-009）", () => {
  it("サーバーの描画（動き出す前）は type=button の disabled な button で、先頭。名前は「お気に入り」", () => {
    const fav = controls(render("ja", props({ isLoggedIn: true })))[0]!;
    expect(fav.tag).toBe("button");
    expect(fav.open).toContain('type="button"');
    expect(fav.open).toMatch(/\sdisabled(=""|\s|>)/);
    expect(fav.text).toBe("お気に入り");
  });

  it("入っていなければ aria-pressed=false でハートは白抜き、入っていれば aria-pressed=true でハートは桃色の塗り", () => {
    const off = render("ja", props({ isLoggedIn: true, favoriteId: null }));
    expect(controls(off)[0]!.open).toContain('aria-pressed="false"');
    expect(off).not.toContain("fill-accent-neon");
    const on = render("ja", props({ isLoggedIn: true, favoriteId: 42 }));
    expect(controls(on)[0]!.open).toContain('aria-pressed="true"');
    expect(on).toContain("fill-accent-neon");
    // 名前は入っていてもいなくても同じ（入っているかは aria-pressed で伝える）
    expect(controls(on)[0]!.text).toBe("お気に入り");
  });
});

describe("アイコン", () => {
  it("どのアイコンも読み上げない（aria-hidden）。数はボタンの数と同じ", () => {
    const html = render("ja", props({ isLoggedIn: true, plans: PLANS }));
    const svgs = html.match(/<svg[^>]*>/g) ?? [];
    expect(svgs).toHaveLength(5);
    for (const svg of svgs) expect(svg).toContain('aria-hidden="true"');
  });
});
