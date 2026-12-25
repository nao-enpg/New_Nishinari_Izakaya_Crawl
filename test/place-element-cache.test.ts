// 写真の部品を使い回す入れ物（app/lib/google/place-element-cache.ts。Places UI Kit の回数を減らす案 E）。要素は isConnected だけを持つ偽物。
import { describe, expect, it } from "vitest";

import { createPlaceElementCache, PLACE_ELEMENT_MAX_AGE_MS, placeElementKey } from "../app/lib/google/place-element-cache";

type Fake = { isConnected: boolean; name: string };
const fake = (name: string, isConnected = false): Fake => ({ name, isConnected });

describe("createPlaceElementCache", () => {
  it("入れた要素を、どこにも付いていなければ返す", () => {
    const cache = createPlaceElementCache<Fake>();
    const element = fake("a");
    cache.put("k", element);
    expect(cache.take("k")).toBe(element);
  });

  it("入れていない鍵は null", () => {
    expect(createPlaceElementCache<Fake>().take("none")).toBeNull();
  });

  it("今どこかに付いている要素は返さない（同じ画面の2つ目は新しく作る）。外れたら返す", () => {
    const cache = createPlaceElementCache<Fake>();
    const element = fake("a", true);
    cache.put("k", element);
    expect(cache.take("k")).toBeNull();
    element.isConnected = false;
    expect(cache.take("k")).toBe(element);
  });

  it("作ってから30分（back-cache と同じ）を過ぎたものは捨てる", () => {
    let now = 1_000;
    const cache = createPlaceElementCache<Fake>({ now: () => now });
    cache.put("k", fake("a"));
    now += PLACE_ELEMENT_MAX_AGE_MS;
    expect(cache.take("k")).not.toBeNull();
    now += 1;
    expect(cache.take("k")).toBeNull();
    // 捨てたので、時刻を戻しても出てこない
    now = 1_000;
    expect(cache.take("k")).toBeNull();
  });

  it("件数の上限を超えたら、いちばん長く使っていないものから捨てる", () => {
    const cache = createPlaceElementCache<Fake>({ limit: 2 });
    cache.put("a", fake("a"));
    cache.put("b", fake("b"));
    // a を使うと新しい側に回る
    expect(cache.take("a")?.name).toBe("a");
    cache.put("c", fake("c"));
    expect(cache.take("b")).toBeNull();
    expect(cache.take("a")?.name).toBe("a");
    expect(cache.take("c")?.name).toBe("c");
  });

  it("forget と clear で消える", () => {
    const cache = createPlaceElementCache<Fake>();
    cache.put("a", fake("a"));
    cache.put("b", fake("b"));
    cache.forget("a");
    expect(cache.take("a")).toBeNull();
    cache.clear();
    expect(cache.take("b")).toBeNull();
  });
});

describe("placeElementKey", () => {
  it("組の名前と place_id で分ける（一覧のカードと詳細は別の部品）", () => {
    expect(placeElementKey("card", "p1")).not.toBe(placeElementKey("detail", "p1"));
    expect(placeElementKey("card", "p1")).not.toBe(placeElementKey("card", "p2"));
    expect(placeElementKey("card", "p1")).toBe(placeElementKey("card", "p1"));
  });
});
