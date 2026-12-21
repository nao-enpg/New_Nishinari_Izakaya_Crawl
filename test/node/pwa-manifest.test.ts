// ホーム画面に追加の manifest とアイコン（specs/021-pwa-install の FR-001・FR-004、research.md R-01・R-06、tasks.md T004）。
// manifest の値が決めたとおりで、書いたアイコンのファイルがあり、PNG の大きさが書いた大きさと合うことを確かめる。
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PUBLIC = join(import.meta.dirname, "..", "..", "public");

/** PNG の幅と高さ（IHDR） */
function pngSize(path: string): { width: number; height: number } {
  const buf = readFileSync(path);
  expect(buf.subarray(1, 4).toString("ascii")).toBe("PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

type Icon = { src: string; sizes: string; type: string; purpose?: string };
const manifest = JSON.parse(readFileSync(join(PUBLIC, "manifest.webmanifest"), "utf8")) as Record<string, unknown> & {
  icons: Icon[];
};

describe("manifest（FR-001）", () => {
  it("名前・言語・開く画面・範囲・表示・色が決めたとおり", () => {
    expect(manifest).toMatchObject({
      name: "西成泥酔旅行",
      short_name: "西成泥酔旅行",
      lang: "ja",
      id: "/",
      start_url: "/",
      scope: "/",
      display: "standalone",
      theme_color: "#07091a",
      background_color: "#07091a",
    });
  });

  it("アイコンは 192px・512px（any）と 512px（maskable）", () => {
    expect(manifest.icons.map(({ sizes, purpose }) => `${sizes} ${purpose ?? "any"}`).sort()).toEqual([
      "192x192 any",
      "512x512 any",
      "512x512 maskable",
    ]);
  });

  it.each(manifest.icons.map((icon) => [icon.src, icon] as const))("%s はあり、PNG で、大きさが合う", (src, icon) => {
    expect(src.startsWith("/")).toBe(true);
    const path = join(PUBLIC, src);
    expect(existsSync(path)).toBe(true);
    expect(icon.type).toBe("image/png");
    const [w, h] = icon.sizes.split("x").map(Number);
    expect(pngSize(path)).toEqual({ width: w, height: h });
  });

  it("iPhone 用のアイコンは 180px の PNG（C-014。絵は F21 で替えた）", () => {
    expect(pngSize(join(PUBLIC, "apple-touch-icon.png"))).toEqual({ width: 180, height: 180 });
  });
});
