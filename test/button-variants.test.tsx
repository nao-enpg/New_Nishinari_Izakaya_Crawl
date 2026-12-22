// ボタンの形（specs/022-header-buttons の FR-005、research.md R-03・S-02 の A、tasks.md T007）。
// 枠の線だけのボタンをやめ、副と削除を暗い塗り（--button-surface）にし、文字を普通の太さに、角を丸くする
import { describe, expect, it } from "vitest";

import { buttonVariants } from "../app/components/ui/button";

const classes = (variant: Parameters<typeof buttonVariants>[0]): string[] => buttonVariants(variant).split(/\s+/);

describe("ボタンの種類", () => {
  it("どの種類も文字は普通の太さ（font-medium・font-bold を付けない）で、角は丸い", () => {
    for (const variant of ["default", "outline", "secondary", "ghost", "destructive", "link"] as const) {
      const cls = classes({ variant });
      expect(cls).toContain("font-normal");
      expect(cls).not.toContain("font-medium");
      expect(cls).not.toContain("font-bold");
      expect(cls).toContain("rounded-full");
      expect(cls).not.toContain("rounded-lg");
    }
  });

  it("副のボタン（outline）は暗い塗りで、枠の線の色（border-input）を付けない", () => {
    const cls = classes({ variant: "outline" });
    expect(cls).toContain("bg-button-surface");
    expect(cls).toContain("text-foreground");
    expect(cls).not.toContain("border-input");
    expect(cls).not.toContain("bg-transparent");
  });

  it("削除（destructive）は同じ暗い塗りに失敗の色の文字。枠の線の色を付けない", () => {
    const cls = classes({ variant: "destructive" });
    expect(cls).toContain("bg-button-surface");
    expect(cls).toContain("text-destructive");
    expect(cls).not.toContain("border-input");
  });

  it("大きさの種類にも角の指定を残さない（丸いまま）", () => {
    for (const size of ["xs", "sm", "icon-xs", "icon-sm"] as const) {
      expect(buttonVariants({ size }).split(/\s+/).filter((c) => c.startsWith("rounded-[") || c.includes(":rounded-"))).toEqual([]);
    }
  });
});
