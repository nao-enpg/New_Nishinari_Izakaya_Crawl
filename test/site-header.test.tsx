// ヘッダーの看板と言語の切り替え（specs/022-header-buttons の FR-001〜FR-003、research.md R-01・R-02・S-01、tasks.md T004）。
// workerd には DOM が無いので、サーバーの描画（HTML）で確かめる。押したときの動きは E2E（e2e/header-buttons.spec.ts）
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { SiteHeader } from "../app/components/site-header";

function render(url: string): string {
  const router = createMemoryRouter([{ path: "*", Component: SiteHeader }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

const openTag = (html: string, pattern: RegExp): string => pattern.exec(html)![0];
const attr = (tag: string, name: string): string | null => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
const classes = (tag: string): string[] => (attr(tag, "class") ?? "").split(/\s+/);

describe("看板（FR-001・R-01）", () => {
  it("ジョッキの絵とサイト名で、トップへの1つのリンク（言語を保つ）", () => {
    const html = render("/izakayas?locale=en");
    const link = /<a\b[^>]*href="\/\?locale=en"[^>]*>([\s\S]*?)<\/a>/.exec(html);
    expect(link).not.toBeNull();
    const inner = link![1]!;
    expect(inner).toMatch(/<svg\b[^>]*aria-hidden="true"/);
    expect(inner).toContain("Nishinari Izakaya Crawl");
  });

  it("サイト名は明るい側のシアンに弱い光。芯の光は付けない", () => {
    const html = render("/?locale=ja");
    const name = openTag(html, /<span\b[^>]*>(?=西成泥酔旅行)/);
    const cls = classes(name);
    expect(cls).toContain("text-primary-strong");
    expect(cls).toContain("[text-shadow:var(--glow-soft)]");
    expect(cls).toContain("font-heading");
    expect(cls.some((c) => c.startsWith("font-bold"))).toBe(false);
  });

  it("ジョッキの絵は読み上げない（aria-hidden）で、フォーカスを受けない", () => {
    const html = render("/?locale=ja");
    const svg = openTag(html, /<svg\b[^>]*data-neon-jug[^>]*>/);
    expect(attr(svg, "aria-hidden")).toBe("true");
    expect(attr(svg, "focusable")).toBe("false");
  });
});

describe("ヘッダーの帯（FR-002・S-01 の A）", () => {
  it("下の線をやめ、半透明の地とぼかしは残す", () => {
    const header = openTag(render("/?locale=ja"), /<header\b[^>]*>/);
    const cls = classes(header);
    expect(cls).not.toContain("border-b");
    expect(cls).toContain("bg-header");
    expect(cls).toContain("backdrop-blur-sm");
  });
});

describe("言語の切り替え（FR-003・R-02）", () => {
  it("1つの丸い枠に名前（言語）を付け、今の言語の側に aria-current", () => {
    const html = render("/plans?locale=ja");
    const group = openTag(html, /<span\b[^>]*role="group"[^>]*>/);
    expect(attr(group, "aria-label")).toBe("言語");
    expect(classes(group)).toContain("rounded-full");
    const ja = openTag(html, /<a\b[^>]*hrefLang="ja"[^>]*>/i);
    const en = openTag(html, /<a\b[^>]*hrefLang="en"[^>]*>/i);
    expect(attr(ja, "aria-current")).toBe("true");
    expect(attr(en, "aria-current")).toBeNull();
  });

  it("英語の画面では枠の名前が Language、EN の側に aria-current", () => {
    const html = render("/plans?locale=en");
    expect(attr(openTag(html, /<span\b[^>]*role="group"[^>]*>/), "aria-label")).toBe("Language");
    expect(attr(openTag(html, /<a\b[^>]*hrefLang="en"[^>]*>/i), "aria-current")).toBe("true");
    expect(attr(openTag(html, /<a\b[^>]*hrefLang="ja"[^>]*>/i), "aria-current")).toBeNull();
  });

  it("押せる高さは 44px（枠の高さ h-11）", () => {
    const group = openTag(render("/?locale=ja"), /<span\b[^>]*role="group"[^>]*>/);
    expect(classes(group)).toContain("h-11");
  });
});
