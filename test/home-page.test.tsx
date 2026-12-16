// トップ（app/routes/home.tsx）の入口のカードの写真のクラス（specs/009-design-refresh の tasks.md T049）。
// 写真のクラス（bg-photo-beer・bg-photo-cheers）と、写真が届く前と届かないときの暗い地（bg-card）の両方が、カードに残る。
// cn（tailwind-merge と同じ合わせ方）に通すと、写真のクラスが地の色のクラスとみなされて落ちる（0709b91 の E2E で写真が出なかった）。
// 写真が実際に出ることは E2E（e2e/top.spec.ts）で確かめる
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import Home from "../app/routes/home";

function render(url: string): string {
  const router = createMemoryRouter([{ path: "*", Component: Home }], { initialEntries: [url] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

/** 行き先が path のリンク（カード）の class の並び */
function cardClasses(html: string, path: string): string[] {
  const tag = [...html.matchAll(/<a\b[^>]*>/g)].map((match) => match[0]).find((a) => a.includes(`href="${path}?`));
  expect(tag).toBeDefined();
  return (/\bclass="([^"]*)"/.exec(tag!)?.[1] ?? "").split(/\s+/);
}

describe("トップの入口のカード", () => {
  it.each(["ja", "en"] as const)("%s: 写真のクラスと bg-card の両方が残る", (locale) => {
    const html = render(`/?locale=${locale}`);
    for (const [path, photo] of [
      ["/izakayas", "bg-photo-beer"],
      ["/plans", "bg-photo-cheers"],
    ] as const) {
      const classes = cardClasses(html, path);
      expect(classes).toContain(photo);
      expect(classes).toContain("bg-card");
    }
  });
});
