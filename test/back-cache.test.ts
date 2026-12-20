// 戻ったときに呼び直さない（F19。specs/019-back-cache の research.md R-01〜R-04、FR-001〜FR-007、tasks.md T001）。
// 持つ・使う・捨てるの決まりを、ブラウザ（window）を使わない入れ物で確かめる。合成データだけを使う。
import { describe, expect, it } from "vitest";

import { BACK_CACHE_LIMIT, BACK_CACHE_MAX_AGE_MS, createBackCache, historyKeyOf, isMutationMethod } from "../app/lib/back-cache";

const LIST = "/izakayas?locale=ja&random=777&shown=20";
const OTHER = "/izakayas?locale=ja&random=777&q%5Btags_id_all%5D%5B%5D=3";

function setup(start = 1_000_000) {
  let now = start;
  const cache = createBackCache(() => now);
  return {
    cache,
    advance(ms: number) {
      now += ms;
    },
  };
}

describe("持った1件を使うとき（R-03。S-01 の A）", () => {
  it("戻る・進む（popstate の印）で、同じ履歴の位置・同じ URL・同じ画面なら、持った値をそのまま返す", () => {
    const { cache } = setup();
    const data = { shops: [{ id: 1, name: "架空酒場いち" }] };
    cache.remember("izakayas", "k1", LIST, data);
    cache.notePop("k1");
    expect(cache.recall("izakayas", "k1", LIST)).toBe(data);
  });

  it("popstate の印が無い（リンク・下のナビ・送信の後の読み直し・useRevalidator）ときは使わない", () => {
    const { cache } = setup();
    cache.remember("izakayas", "k1", LIST, { a: 1 });
    expect(cache.recall("izakayas", "k1", LIST)).toBeNull();
  });

  it("移動が済んで印を忘れた後は使わない（同じ位置での読み直し）", () => {
    const { cache } = setup();
    cache.remember("izakayas", "k1", LIST, { a: 1 });
    cache.notePop("k1");
    cache.settle();
    expect(cache.recall("izakayas", "k1", LIST)).toBeNull();
  });

  it("印が別の履歴の位置なら使わない", () => {
    const { cache } = setup();
    cache.remember("izakayas", "k1", LIST, { a: 1 });
    cache.notePop("k2");
    expect(cache.recall("izakayas", "k1", LIST)).toBeNull();
  });

  it("同じ履歴の位置でも、URL か画面が違えば使わない", () => {
    const { cache } = setup();
    cache.remember("izakayas", "k1", LIST, { a: 1 });
    cache.notePop("k1");
    expect(cache.recall("izakayas", "k1", OTHER)).toBeNull();
    expect(cache.recall("plans", "k1", LIST)).toBeNull();
  });

  it("持ってから30分を過ぎたら使わない（ちょうど30分までは使う）", () => {
    const { cache, advance } = setup();
    const data = { a: 1 };
    cache.remember("plans", "k1", "/plans?locale=ja", data);
    cache.notePop("k1");
    advance(BACK_CACHE_MAX_AGE_MS);
    expect(cache.recall("plans", "k1", "/plans?locale=ja")).toBe(data);
    advance(1);
    expect(cache.recall("plans", "k1", "/plans?locale=ja")).toBeNull();
    expect(BACK_CACHE_MAX_AGE_MS).toBe(30 * 60 * 1000);
  });

  it("同じ履歴の位置に持ち直すと、新しい値になる（「次の10件」などで同じ値の位置が替わったときも持つ）", () => {
    const { cache } = setup();
    const first = { v: 1 };
    const second = { v: 2 };
    cache.remember("izakayas", "k1", LIST, first);
    cache.remember("izakayas", "k1", LIST, second);
    cache.remember("izakayas", "k2", OTHER, second);
    cache.notePop("k1");
    expect(cache.recall("izakayas", "k1", LIST)).toBe(second);
    cache.notePop("k2");
    expect(cache.recall("izakayas", "k2", OTHER)).toBe(second);
  });

  it(`新しいものから ${BACK_CACHE_LIMIT} 件まで持ち、古いものから捨てる`, () => {
    const { cache } = setup();
    for (let i = 0; i <= BACK_CACHE_LIMIT; i += 1) cache.remember("plan", `k${i}`, `/plans/${i + 1}`, { i });
    cache.notePop("k0");
    expect(cache.recall("plan", "k0", "/plans/1")).toBeNull();
    cache.notePop("k1");
    expect(cache.recall("plan", "k1", "/plans/2")).toEqual({ i: 1 });
    cache.notePop(`k${BACK_CACHE_LIMIT}`);
    expect(cache.recall("plan", `k${BACK_CACHE_LIMIT}`, `/plans/${BACK_CACHE_LIMIT + 1}`)).toEqual({ i: BACK_CACHE_LIMIT });
  });

  it("値でないもの（null・文字）は持たない", () => {
    const { cache } = setup();
    cache.remember("izakayas", "k1", LIST, null);
    cache.remember("izakayas", "k2", LIST, "x");
    cache.notePop("k1");
    expect(cache.recall("izakayas", "k1", LIST)).toBeNull();
    cache.notePop("k2");
    expect(cache.recall("izakayas", "k2", LIST)).toBeNull();
  });
});

describe("捨てるとき（R-04。FR-004）", () => {
  it("全部捨てた後は、どの画面も使わない", () => {
    const { cache } = setup();
    cache.remember("izakayas", "k1", LIST, { a: 1 });
    cache.remember("profile", "k2", "/profile?locale=ja", { b: 2 });
    cache.forgetAll();
    cache.notePop("k1");
    expect(cache.recall("izakayas", "k1", LIST)).toBeNull();
    cache.notePop("k2");
    expect(cache.recall("profile", "k2", "/profile?locale=ja")).toBeNull();
  });

  it("捨てる前に初めて見た値（送信の後も画面に残る古い loader の値）は、後で別の履歴の位置に持ち直さない", () => {
    const { cache } = setup();
    const stale = { favoriteId: null };
    cache.remember("izakayas", "k1", LIST, stale);
    cache.forgetAll();
    // 「次の10件を表示」で履歴の位置が替わり、同じ値をもう一度持とうとする
    cache.remember("izakayas", "k2", LIST, stale);
    cache.notePop("k2");
    expect(cache.recall("izakayas", "k2", LIST)).toBeNull();
  });

  it("捨てた後に新しく読んだ値は持つ", () => {
    const { cache } = setup();
    cache.remember("izakayas", "k1", LIST, { old: true });
    cache.forgetAll();
    const fresh = { old: false };
    cache.remember("izakayas", "k1", LIST, fresh);
    cache.notePop("k1");
    expect(cache.recall("izakayas", "k1", LIST)).toBe(fresh);
  });
});

describe("root を読み直さないか（hasHit。R-03）", () => {
  it("戻る・進むで、どれかの画面の持った1件に当たるときだけ true", () => {
    const { cache } = setup();
    cache.remember("plan", "k1", "/plans/5?locale=ja", { a: 1 });
    expect(cache.hasHit("k1", "/plans/5?locale=ja")).toBe(false);
    cache.notePop("k1");
    expect(cache.hasHit("k1", "/plans/5?locale=ja")).toBe(true);
    expect(cache.hasHit("k1", "/plans/6?locale=ja")).toBe(false);
    cache.settle();
    expect(cache.hasHit("k1", "/plans/5?locale=ja")).toBe(false);
  });

  it("30分を過ぎた1件・捨てた後は false", () => {
    const { cache, advance } = setup();
    cache.remember("plan", "k1", "/plans/5", { a: 1 });
    cache.notePop("k1");
    advance(BACK_CACHE_MAX_AGE_MS + 1);
    expect(cache.hasHit("k1", "/plans/5")).toBe(false);
    cache.remember("plan", "k2", "/plans/6", { b: 1 });
    cache.forgetAll();
    cache.notePop("k2");
    expect(cache.hasHit("k2", "/plans/6")).toBe(false);
  });
});

describe("小さな関数", () => {
  it("historyKeyOf: React Router の history.state の key。無ければ \"default\"（React Router と同じ）", () => {
    expect(historyKeyOf({ usr: null, key: "abc", idx: 1 })).toBe("abc");
    expect(historyKeyOf(null)).toBe("default");
    expect(historyKeyOf(undefined)).toBe("default");
    expect(historyKeyOf({ key: 3 })).toBe("default");
    expect(historyKeyOf("x")).toBe("default");
  });

  it("isMutationMethod: GET でない送信だけ（大文字・小文字どちらでも）", () => {
    for (const method of ["POST", "post", "PATCH", "PUT", "DELETE", "delete"]) expect(isMutationMethod(method)).toBe(true);
    for (const method of [undefined, "GET", "get"]) expect(isMutationMethod(method)).toBe(false);
  });
});
