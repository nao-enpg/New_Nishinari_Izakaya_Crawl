// タグを見出しごとにまとめる（app/lib/tag-categories.ts。差分台帳 C-054）
import { describe, expect, it } from "vitest";

import { groupTagsByCategory } from "../app/lib/tag-categories";

const tag = (id: number, category: string | null) => ({ id, name: `タグ${id}`, category });

describe("groupTagsByCategory", () => {
  it("見出しの決まった順に並べ、「その他」は最後。タグの無い見出しは出さない", () => {
    const groups = groupTagsByCategory([tag(1, "food"), tag(2, null), tag(3, "area"), tag(4, "food"), tag(5, "after")]);
    expect(groups.map((g) => g.key)).toEqual(["area", "food", "after", "other"]);
    expect(groups.find((g) => g.key === "food")!.tags.map((t) => t.id)).toEqual([1, 4]);
  });

  it("知らない値の見出しは「その他」に入れる", () => {
    const groups = groupTagsByCategory([tag(1, "nope"), tag(2, "")]);
    expect(groups).toEqual([{ key: "other", tags: [tag(1, "nope"), tag(2, "")] }]);
  });

  it("タグが無ければ空", () => {
    expect(groupTagsByCategory([])).toEqual([]);
  });
});
