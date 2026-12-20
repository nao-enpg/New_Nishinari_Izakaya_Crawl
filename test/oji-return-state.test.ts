// おぢのおすすめに戻れる（F16。specs/016-oji-return の research.md R-01〜R-03、FR-001〜FR-010、SC-005、tasks.md T001）。
// 持つ値の作り方・読み方（形の確かめ）・開き直すかの決まり・sessionStorage の読み書き（例外は黙って捨てる）を確かめる。合成データだけを使う。
import { describe, expect, it } from "vitest";

import type { OjiSheetState } from "../app/components/oji-sheet";
import type { Locale } from "../app/i18n";
import {
  clearOjiReturn,
  OJI_RETURN_STORAGE_KEY,
  ojiReturnRecordFrom,
  ojiReturnStateOf,
  parseOjiReturnRecord,
  readOjiReturn,
  shouldReopenOji,
  writeOjiReturn,
  type OjiReturnRecord,
} from "../app/lib/oji/return-state";

type RecommendedState = Extract<OjiSheetState, { kind: "recommended" }>;

const RECOMMENDED: RecommendedState = {
  kind: "recommended",
  consultationId: 12,
  reaction: "合成の反応だヨ",
  rounds: [
    { kind: "recommended", intro: "合成の前置きだヨ", izakayas: [{ id: 3, name: "架空酒場いち", reason: "合成の理由" }] },
    { kind: "none", intro: "合成のほかは無いヨ" },
    { kind: "exhausted" },
  ],
  plans: [
    { id: 5, name: "合成の旅程表" },
    { id: 6, name: null },
  ],
  othersLeft: 1,
  othersLoading: false,
  othersError: null,
};

const ENTRY = { key: "abc123", path: "/izakayas?random=42" };

const record = (overrides: Partial<OjiReturnRecord> = {}): OjiReturnRecord => ({
  ...ojiReturnRecordFrom(RECOMMENDED, ENTRY, "ja", 3)!,
  ...overrides,
});

/** 偽の sessionStorage（Map で持つ。throws のときは読み書きで投げる） */
function fakeStorage(throws = false) {
  const map = new Map<string, string>();
  return {
    map,
    getItem(key: string) {
      if (throws) throw new Error("合成の失敗");
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (throws) throw new Error("合成の失敗");
      map.set(key, value);
    },
    removeItem(key: string) {
      if (throws) throw new Error("合成の失敗");
      map.delete(key);
    },
  };
}

describe("持つ値を作る（ojiReturnRecordFrom。R-01、FR-003・FR-008、SC-005）", () => {
  it("決めた鍵だけを持つ（メール・ユーザーの番号・セッションの値は無い）", () => {
    const value = ojiReturnRecordFrom(RECOMMENDED, ENTRY, "ja", 3)!;
    expect(Object.keys(value).sort()).toEqual(["entry", "focusShopId", "locale", "state", "v"]);
    expect(Object.keys(value.entry).sort()).toEqual(["key", "path"]);
    expect(Object.keys(value.state).sort()).toEqual(["consultationId", "othersLeft", "plans", "reaction", "rounds"]);
    expect(value).toEqual({
      v: 1,
      entry: ENTRY,
      locale: "ja",
      focusShopId: 3,
      state: {
        consultationId: 12,
        reaction: "合成の反応だヨ",
        rounds: RECOMMENDED.rounds,
        plans: RECOMMENDED.plans,
        othersLeft: 1,
      },
    });
  });

  it("送っている間・失敗の値は持たない（失敗の知らせは戻したときに出さない）", () => {
    const value = ojiReturnRecordFrom({ ...RECOMMENDED, othersError: "network" }, ENTRY, "ja", null)!;
    expect(ojiReturnStateOf(value)).toEqual({ ...RECOMMENDED, othersError: null });
  });

  it("送っている間（othersLoading）は作らない（送る前の値を残す）", () => {
    expect(ojiReturnRecordFrom({ ...RECOMMENDED, othersLoading: true }, ENTRY, "ja", null)).toBeNull();
  });

  it('履歴の位置が "default"（見分けられない）なら作らない（R-03）', () => {
    expect(ojiReturnRecordFrom(RECOMMENDED, { key: "default", path: "/izakayas" }, "ja", null)).toBeNull();
  });

  it("店の情報は番号・店名・理由だけ（応答に余分な鍵があっても持たない）", () => {
    const extra = {
      ...RECOMMENDED,
      rounds: [{ kind: "recommended" as const, intro: "前置き", izakayas: [{ id: 3, name: "店", reason: "理由", email: "x@example.com" }] }],
    } as unknown as RecommendedState;
    const value = ojiReturnRecordFrom(extra, ENTRY, "ja", null)!;
    expect(JSON.stringify(value)).not.toContain("example.com");
  });
});

describe("持った値を読む（parseOjiReturnRecord。R-01、FR-009）", () => {
  it("作った値を JSON にして読むと同じ値になり、おすすめの状態に戻せる", () => {
    const value = record();
    const parsed = parseOjiReturnRecord(JSON.stringify(value));
    expect(parsed).toEqual(value);
    expect(ojiReturnStateOf(parsed!)).toEqual(RECOMMENDED);
  });

  it.each<[string, string | null]>([
    ["無い", null],
    ["壊れた JSON", "{"],
    ["オブジェクトでない", "[]"],
    ["版が違う", JSON.stringify({ ...record(), v: 2 })],
    ["言語が違う", JSON.stringify({ ...record(), locale: "fr" })],
    ["戻り先の key が文字でない", JSON.stringify({ ...record(), entry: { key: 1, path: "/izakayas" } })],
    ["戻り先の path が / で始まらない", JSON.stringify({ ...record(), entry: { key: "abc", path: "https://example.com/izakayas" } })],
    ["相談の番号が正の整数でない", JSON.stringify({ ...record(), state: { ...record().state, consultationId: 0 } })],
    ["残りの回数が範囲の外", JSON.stringify({ ...record(), state: { ...record().state, othersLeft: 3 } })],
    ["回が無い", JSON.stringify({ ...record(), state: { ...record().state, rounds: [] } })],
    ["最初の回がおすすめでない", JSON.stringify({ ...record(), state: { ...record().state, rounds: [{ kind: "exhausted" }] } })],
    [
      "店の無いおすすめの回",
      JSON.stringify({ ...record(), state: { ...record().state, rounds: [{ kind: "recommended", intro: "前置き", izakayas: [] }] } }),
    ],
    [
      "店の形が違う",
      JSON.stringify({ ...record(), state: { ...record().state, rounds: [{ kind: "recommended", intro: "前置き", izakayas: [{ id: "3", name: "店", reason: "理由" }] }] } }),
    ],
    ["知らない回の種類", JSON.stringify({ ...record(), state: { ...record().state, rounds: [...record().state.rounds, { kind: "other" }] } })],
    ["旅程表の形が違う", JSON.stringify({ ...record(), state: { ...record().state, plans: [{ id: 5, name: 1 }] } })],
    ["反応が文字でも null でもない", JSON.stringify({ ...record(), state: { ...record().state, reaction: 1 } })],
    ["フォーカスの店が数でも null でもない", JSON.stringify({ ...record(), focusShopId: "3" })],
  ])("%s → null", (_label, raw) => {
    expect(parseOjiReturnRecord(raw)).toBeNull();
  });

  it("余分な鍵は捨てる（決めた値だけを残す）", () => {
    const raw = JSON.stringify({ ...record(), email: "x@example.com", state: { ...record().state, userId: 9 } });
    const parsed = parseOjiReturnRecord(raw)!;
    expect(JSON.stringify(parsed)).not.toContain("example.com");
    expect(JSON.stringify(parsed)).not.toContain("userId");
  });
});

describe("開き直すか（shouldReopenOji。R-03、FR-001・FR-007）", () => {
  const here: { key: string; pathname: string; search: string; locale: Locale; signedIn: boolean } = {
    key: "abc123",
    pathname: "/izakayas",
    search: "?random=42",
    locale: "ja",
    signedIn: true,
  };

  it("同じ履歴の位置・同じ URL・同じ言語・ログイン中なら開く", () => {
    expect(shouldReopenOji(record(), here)).toBe(true);
  });

  it.each<[string, Partial<typeof here>]>([
    ["履歴の位置が違う（新しく開いた一覧）", { key: "zzz999" }],
    ["URL が違う", { search: "?random=7" }],
    ["一覧でない画面", { pathname: "/izakayas/3" }],
    ["言語が違う", { locale: "en" }],
    ["ログインしていない", { signedIn: false }],
    ['履歴の位置が "default"', { key: "default" }],
  ])("%s → 開かない", (_label, change) => {
    expect(shouldReopenOji(record(), { ...here, ...change })).toBe(false);
  });

  it("持っていない → 開かない", () => {
    expect(shouldReopenOji(null, here)).toBe(false);
  });

  it('持った値の位置が "default" → 開かない', () => {
    expect(shouldReopenOji(record({ entry: { key: "default", path: ENTRY.path } }), { ...here, key: "default" })).toBe(false);
  });
});

describe("sessionStorage の読み書き（R-01、FR-010）", () => {
  it("書いて読んで消す", () => {
    const storage = fakeStorage();
    writeOjiReturn(record(), storage);
    expect(storage.map.has(OJI_RETURN_STORAGE_KEY)).toBe(true);
    expect(readOjiReturn(storage)).toEqual(record());
    clearOjiReturn(storage);
    expect(readOjiReturn(storage)).toBeNull();
  });

  it("形の合わない値を読んだら、鍵ごと消して null", () => {
    const storage = fakeStorage();
    storage.map.set(OJI_RETURN_STORAGE_KEY, "{");
    expect(readOjiReturn(storage)).toBeNull();
    expect(storage.map.has(OJI_RETURN_STORAGE_KEY)).toBe(false);
  });

  it("保存が例外を投げても止まらない（黙って何もしない）", () => {
    const storage = fakeStorage(true);
    expect(() => writeOjiReturn(record(), storage)).not.toThrow();
    expect(readOjiReturn(storage)).toBeNull();
    expect(() => clearOjiReturn(storage)).not.toThrow();
  });

  it("保存が無い（null）でも止まらない", () => {
    expect(() => writeOjiReturn(record(), null)).not.toThrow();
    expect(readOjiReturn(null)).toBeNull();
    expect(() => clearOjiReturn(null)).not.toThrow();
  });
});
