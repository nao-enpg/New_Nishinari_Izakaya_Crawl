// 画面ごとの子の要素の組（specs/006-opening-hours の data-model.md の 1、research.md R-04）の単体テスト。
// DOM に触らない純粋なデータなので、workerd 上でそのまま読める。
import { describe, expect, it } from "vitest";

import { PLACE_CHILDREN_ALLOWED, placeElementSpec, type PlaceVariant } from "../app/lib/google/place-elements";

const VARIANTS: PlaceVariant[] = ["card", "detail"];

describe("placeElementSpec(card)", () => {
  it("Compact（縦の向き）で、子は写真・営業中かどうか・帰属だけ", () => {
    const spec = placeElementSpec("card");
    expect(spec.tag).toBe("gmp-place-details-compact");
    expect(spec.orientation).toBe("vertical");
    expect(spec.children).toEqual(["gmp-place-media", "gmp-place-open-now-status", "gmp-place-attribution"]);
  });
});

describe("placeElementSpec(detail)", () => {
  it("詳しい版で、向きは付けず、子は写真・曜日ごとの営業時間・帰属だけ（営業中かどうかの子は入れない）", () => {
    const spec = placeElementSpec("detail");
    expect(spec.tag).toBe("gmp-place-details");
    expect(spec.orientation).toBeUndefined();
    expect(spec.children).toEqual(["gmp-place-media", "gmp-place-opening-hours", "gmp-place-attribution"]);
    expect(spec.children).not.toContain("gmp-place-open-now-status");
  });
});

describe("どの組にも入れてはならない子", () => {
  it.each(VARIANTS)("%s の組に、店名・評価・種類・価格帯が無い", (variant) => {
    const children: readonly string[] = placeElementSpec(variant).children;
    for (const forbidden of ["gmp-place-name", "gmp-place-rating", "gmp-place-type", "gmp-place-price"]) {
      expect(children).not.toContain(forbidden);
    }
  });

  it.each(VARIANTS)("%s の組に、帰属がある", (variant) => {
    expect(placeElementSpec(variant).children).toContain("gmp-place-attribution");
  });

  it("曜日ごとの営業時間は、詳細の組にだけある", () => {
    expect(placeElementSpec("detail").children).toContain("gmp-place-opening-hours");
    expect(placeElementSpec("card").children).not.toContain("gmp-place-opening-hours");
  });
});

describe("部品の種類ごとに置ける子", () => {
  it.each(VARIANTS)("%s の組の子は、その部品の種類に置けるものだけ", (variant) => {
    const spec = placeElementSpec(variant);
    const allowed: readonly string[] = PLACE_CHILDREN_ALLOWED[spec.tag];
    for (const child of spec.children) expect(allowed).toContain(child);
  });

  it("Compact に gmp-place-opening-hours は置けない", () => {
    const allowed: readonly string[] = PLACE_CHILDREN_ALLOWED["gmp-place-details-compact"];
    expect(allowed).not.toContain("gmp-place-opening-hours");
    const detailAllowed: readonly string[] = PLACE_CHILDREN_ALLOWED["gmp-place-details"];
    expect(detailAllowed).toContain("gmp-place-opening-hours");
  });
});
