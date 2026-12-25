// 旅程表の決まり（app/lib/plans/rules.ts。specs/005-plans の data-model.md の 2、research.md R-05・R-08・R-09・R-10、D-032）。
// 純粋な関数だけ。合成の値だけを使う。
import { arrayMove } from "@dnd-kit/sortable";
import { describe, expect, it } from "vitest";

import {
  buildPlanShare,
  isAddFavoritesSubmission,
  MAX_ADD_FAVORITES,
  parseAddFavorites,
  planItemWalkingUrl,
  moveItem,
  moveItemTo,
  parseAddItem,
  parseReorderBody,
  planDisplayName,
  validatePlanForm,
} from "../app/lib/plans/rules";

/** 家族の絵文字（4 つの絵文字を結合文字でつないだ、書記素 1 つ。UTF-16 で 11） */
const FAMILY = "👨‍👩‍👧‍👦";

function form(overrides: Partial<{ name: string; isPublic: string | null; description: string }> = {}) {
  return { name: "合成の旅程表", isPublic: null, description: "", ...overrides };
}

describe("validatePlanForm: 旅程タイトル", () => {
  it("ふつうの名前は通り、保存する値は入力どおり（前後の空白を残す）", () => {
    const result = validatePlanForm(form({ name: "  合成の旅程表  " }));
    expect(result).toEqual({ ok: true, value: { name: "  合成の旅程表  ", isPublic: false, description: null } });
  });

  it.each([["空", ""], ["半角の空白だけ", "   "], ["全角の空白だけ", "　　"], ["改行とタブだけ", "\n\t "]])("%s は blank", (_label, name) => {
    expect(validatePlanForm(form({ name }))).toEqual({ ok: false, reasons: ["blank"] });
  });

  it("50 書記素はよく、51 書記素は name_too_long", () => {
    expect(validatePlanForm(form({ name: "あ".repeat(50) })).ok).toBe(true);
    expect(validatePlanForm(form({ name: "あ".repeat(51) }))).toEqual({ ok: false, reasons: ["name_too_long"] });
  });

  it("家族の絵文字などの合字は 1 書記素と数える（50 個はよく、51 個は name_too_long）", () => {
    expect(validatePlanForm(form({ name: FAMILY.repeat(50) })).ok).toBe(true);
    expect(validatePlanForm(form({ name: FAMILY.repeat(51) }))).toEqual({ ok: false, reasons: ["name_too_long"] });
  });

  it("書記素が 50 以内でも、UTF-16 の長さが 1,000 を超えたら name_too_long（結合文字を重ねた値）", () => {
    const stacked = "a" + "́".repeat(1000); // 書記素 1、UTF-16 で 1,001
    expect(stacked.length).toBeGreaterThan(1000);
    expect(validatePlanForm(form({ name: stacked }))).toEqual({ ok: false, reasons: ["name_too_long"] });
    // ちょうど 1,000 はよい
    expect(validatePlanForm(form({ name: "a" + "́".repeat(999) })).ok).toBe(true);
  });
});

describe("validatePlanForm: 説明", () => {
  it("前後の空白を除いて空なら null（空・半角の空白・全角の空白・改行だけ）", () => {
    for (const description of ["", "   ", "　", "\n\n", " \t\n "]) {
      const result = validatePlanForm(form({ description }));
      expect(result.ok && result.value.description, JSON.stringify(description)).toBeNull();
    }
  });

  it("ほかは入力どおり（前後の空白と改行を残す）", () => {
    const description = "  1 行目\n2 行目  ";
    const result = validatePlanForm(form({ description }));
    expect(result).toEqual({ ok: true, value: { name: "合成の旅程表", isPublic: false, description } });
  });

  it("500 書記素はよく、501 書記素は description_too_long", () => {
    expect(validatePlanForm(form({ description: "あ".repeat(500) })).ok).toBe(true);
    expect(validatePlanForm(form({ description: "あ".repeat(501) }))).toEqual({ ok: false, reasons: ["description_too_long"] });
  });

  it("合字は 1 書記素と数える（500 個はよく、501 個は description_too_long）", () => {
    expect(validatePlanForm(form({ description: FAMILY.repeat(500) })).ok).toBe(true);
    expect(validatePlanForm(form({ description: FAMILY.repeat(501) }))).toEqual({ ok: false, reasons: ["description_too_long"] });
  });

  it("UTF-16 の長さが 10,000 を超えたら description_too_long（書記素が 500 以内でも）", () => {
    const stacked = "a" + "́".repeat(10_000);
    expect(validatePlanForm(form({ description: stacked }))).toEqual({ ok: false, reasons: ["description_too_long"] });
    expect(validatePlanForm(form({ description: "a" + "́".repeat(9_999) })).ok).toBe(true);
  });
});

describe("validatePlanForm: 公開と理由", () => {
  it("公開は \"1\" だけが真", () => {
    const isPublic = (value: string | null) => {
      const result = validatePlanForm(form({ isPublic: value }));
      return result.ok && result.value.isPublic;
    };
    expect(isPublic("1")).toBe(true);
    for (const value of [null, "", "0", "true", "on", "11", " 1", "1 "]) expect(isPublic(value), String(value)).toBe(false);
  });

  it("名前と説明の両方が通らないときは、理由を両方返す", () => {
    expect(validatePlanForm(form({ name: " ", description: "あ".repeat(501) }))).toEqual({
      ok: false,
      reasons: ["blank", "description_too_long"],
    });
    expect(validatePlanForm(form({ name: "あ".repeat(51), description: "あ".repeat(501) }))).toEqual({
      ok: false,
      reasons: ["name_too_long", "description_too_long"],
    });
  });
});

describe("planDisplayName", () => {
  it("null・空・空白だけ（全角を含む）は、渡した訳語で untitled: true", () => {
    for (const name of [null, "", "  ", "　", "\n"]) {
      expect(planDisplayName(name, "名前なし"), JSON.stringify(name)).toEqual({ text: "名前なし", untitled: true });
    }
    expect(planDisplayName(null, "Untitled")).toEqual({ text: "Untitled", untitled: true });
  });

  it("ほかは名前をそのまま（前後の空白も残す）で untitled: false", () => {
    expect(planDisplayName("合成の旅程表", "名前なし")).toEqual({ text: "合成の旅程表", untitled: false });
    expect(planDisplayName(" a ", "名前なし")).toEqual({ text: " a ", untitled: false });
  });
});

describe("parseAddItem", () => {
  it("どちらも番号の形なら ok", () => {
    expect(parseAddItem({ planId: "5", izakayaId: "12" })).toEqual({ ok: true, planId: 5, izakayaId: 12 });
    expect(parseAddItem({ planId: "123456789", izakayaId: "1" })).toEqual({ ok: true, planId: 123456789, izakayaId: 1 });
  });

  // F7（specs/007-error-notices の research.md R-08、data-model.md の 7）: 旅程表が空（空・欄が無い）は plan_required、ほかの形の誤りは invalid
  it.each([
    ["旅程表を選んでいない（空）", { planId: "", izakayaId: "3" }],
    ["旅程表の欄が無い", { planId: null, izakayaId: "3" }],
    ["両方無い", { planId: null, izakayaId: null }],
    ["旅程表が空で、店の番号の形が合わない", { planId: "", izakayaId: "x" }],
  ])("%s は validation の plan_required", (_label, input) => {
    expect(parseAddItem(input)).toEqual({ ok: false, failure: "validation", reason: "plan_required" });
  });

  it.each([
    ["店の欄が無い", { planId: "3", izakayaId: null }],
    ["0", { planId: "0", izakayaId: "3" }],
    ["先頭の 0", { planId: "01", izakayaId: "3" }],
    ["数字でない", { planId: "1-x", izakayaId: "3" }],
    ["空白だけ", { planId: " ", izakayaId: "3" }],
    ["負の数", { planId: "3", izakayaId: "-1" }],
    ["10 桁", { planId: "1234567890", izakayaId: "3" }],
    ["小数", { planId: "3", izakayaId: "1.5" }],
  ])("%s は validation の invalid", (_label, input) => {
    expect(parseAddItem(input)).toEqual({ ok: false, failure: "validation", reason: "invalid" });
  });
});

describe("parseReorderBody", () => {
  it("番号の配列（JSON の数と数字だけの文字列）で、重ならず、movedId を含めば ok", () => {
    expect(parseReorderBody({ order: [3, 1, 2] }, 2)).toEqual({ ok: true, order: [3, 1, 2] });
    expect(parseReorderBody({ order: ["3", 1, "2"] }, 2)).toEqual({ ok: true, order: [3, 1, 2] });
    expect(parseReorderBody({ order: [7] }, 7)).toEqual({ ok: true, order: [7] });
  });

  it.each([
    ["JSON が null", null],
    ["配列そのもの", [1, 2]],
    ["order が無い", {}],
    ["order が配列でない（数）", { order: 1 }],
    ["order が配列でない（文字列）", { order: "1,2" }],
    ["order が配列でない（オブジェクト）", { order: { 0: 1 } }],
    ["要素に 0", { order: [1, 0] }],
    ["要素に先頭が 0 の文字列", { order: [1, "01"] }],
    ["要素に小数", { order: [1, 1.5] }],
    ["要素に負の数", { order: [1, -2] }],
    ["要素に 10 桁", { order: [1, 1_234_567_890] }],
    ["要素に数でも文字列でもない値（null）", { order: [1, null] }],
    ["要素に真偽", { order: [1, true] }],
    ["要素に配列", { order: [1, [2]] }],
    ["要素に数字でない文字列", { order: [1, "a"] }],
    ["重なり", { order: [1, 2, 1] }],
    ["数と文字列で同じ番号が重なる", { order: [1, "1"] }],
    ["空", { order: [] }],
  ])("%s は ok: false", (_label, json) => {
    expect(parseReorderBody(json, 1)).toEqual({ ok: false });
  });

  it("movedId を含まなければ ok: false", () => {
    expect(parseReorderBody({ order: [1, 2, 3] }, 4)).toEqual({ ok: false });
  });

  it("7,000 件の並びも通る（件数の上限は無い）", () => {
    const order = Array.from({ length: 7000 }, (_, i) => i + 1);
    expect(parseReorderBody({ order }, 3500)).toEqual({ ok: true, order });
  });
});

describe("moveItem（上へ・下へ）", () => {
  const order = [10, 20, 30, 40];

  it("up は 1 つ前と、down は 1 つ後ろと入れ替える。元の配列は変えない", () => {
    expect(moveItem(order, 30, "up")).toEqual([10, 30, 20, 40]);
    expect(moveItem(order, 20, "down")).toEqual([10, 30, 20, 40]);
    expect(moveItem(order, 20, "up")).toEqual([20, 10, 30, 40]);
    expect(moveItem(order, 30, "down")).toEqual([10, 20, 40, 30]);
    expect(order).toEqual([10, 20, 30, 40]);
  });

  it("先頭の up・最後の down・無い番号は null", () => {
    expect(moveItem(order, 10, "up")).toBeNull();
    expect(moveItem(order, 40, "down")).toBeNull();
    expect(moveItem(order, 99, "up")).toBeNull();
    expect(moveItem(order, 99, "down")).toBeNull();
    expect(moveItem([], 1, "up")).toBeNull();
    expect(moveItem([5], 5, "down")).toBeNull();
  });
});

describe("moveItemTo（ドラッグの結果。dnd-kit の arrayMove と同じ）", () => {
  const order = [10, 20, 30, 40, 50];

  it("前へ・後ろへ", () => {
    expect(moveItemTo(order, 40, 20)).toEqual([10, 40, 20, 30, 50]);
    expect(moveItemTo(order, 20, 40)).toEqual([10, 30, 40, 20, 50]);
    expect(moveItemTo(order, 50, 10)).toEqual([50, 10, 20, 30, 40]);
    expect(moveItemTo(order, 10, 50)).toEqual([20, 30, 40, 50, 10]);
    expect(order).toEqual([10, 20, 30, 40, 50]);
  });

  it("同じ番号・無い番号は元のまま", () => {
    expect(moveItemTo(order, 30, 30)).toEqual(order);
    expect(moveItemTo(order, 99, 30)).toEqual(order);
    expect(moveItemTo(order, 30, 99)).toEqual(order);
  });

  it("有る番号どうしなら、すべての組み合わせで arrayMove と同じ結果", () => {
    for (const active of order) {
      for (const over of order) {
        const expected = arrayMove(order, order.indexOf(active), order.indexOf(over));
        expect(moveItemTo(order, active, over), `${active} → ${over}`).toEqual(expected);
      }
    }
  });
});

describe("buildPlanShare（旅程表の共有。改善点の洗い出しの 7 の (1)）", () => {
  const base = { origin: "https://example.com", planId: 12, locale: "ja" as const, displayName: "合成の旅程表", message: "を企画しました！ #合成タグ" };

  it("url は詳細の絶対 URL（`<origin>/plans/<番号>?locale=<言語>`）、text は「名前 message」、title は名前", () => {
    expect(buildPlanShare(base)).toEqual({
      url: "https://example.com/plans/12?locale=ja",
      text: "合成の旅程表 を企画しました！ #合成タグ",
      title: "合成の旅程表",
    });
  });

  it("英語の言語は locale=en", () => {
    const share = buildPlanShare({ ...base, locale: "en", displayName: "Synthetic plan", message: "Planned! #Tag" });
    expect(share.url).toBe("https://example.com/plans/12?locale=en");
    expect(share.text).toBe("Synthetic plan Planned! #Tag");
  });

  it("名前が無いときは、呼ぶ側が渡す「名前なし」の訳語がそのまま入る。名前の記号は text にそのまま入り、url には入らない", () => {
    const untitled = buildPlanShare({ ...base, displayName: planDisplayName(null, "名前なし").text });
    expect(untitled.text.startsWith("名前なし ")).toBe(true);
    const symbols = buildPlanShare({ ...base, displayName: "a b&c#d" });
    expect(symbols.text).toBe(`a b&c#d ${base.message}`);
    expect(symbols.url).toBe("https://example.com/plans/12?locale=ja");
  });
});

describe("planItemWalkingUrl（旅程表の店の「ここへ行く」。改善点の洗い出しの 5 の (1)）", () => {
  it("Google マップの経路の URL に、行き先の店名と place_id と travelmode=walking を付ける（出発は渡さない＝利用者の現在地）", () => {
    const url = new URL(planItemWalkingUrl({ name: "合成の店", placeId: "synthetic-place-1" }));
    expect(`${url.origin}${url.pathname}`).toBe("https://www.google.com/maps/dir/");
    expect(url.searchParams.get("api")).toBe("1");
    expect(url.searchParams.get("destination")).toBe("合成の店");
    expect(url.searchParams.get("destination_place_id")).toBe("synthetic-place-1");
    expect(url.searchParams.get("travelmode")).toBe("walking");
    expect(url.searchParams.has("origin")).toBe(false);
  });

  it("店名の空白・&・# は値の中に閉じ込める（別のパラメータやフラグメントにならない）", () => {
    const raw = planItemWalkingUrl({ name: "a b&c#d", placeId: "p&q" });
    expect(raw).not.toContain("#");
    const url = new URL(raw);
    expect(url.searchParams.get("destination")).toBe("a b&c#d");
    expect(url.searchParams.get("destination_place_id")).toBe("p&q");
    expect(url.searchParams.get("travelmode")).toBe("walking");
  });
});

describe("parseAddFavorites（お気に入りから追加。改善点の洗い出しの 10）", () => {
  it("番号の形の値を、送った順のまま番号にする。同じ番号の2つ目からは除く", () => {
    expect(parseAddFavorites(["4", "1", "12"])).toEqual({ ok: true, izakayaIds: [4, 1, 12] });
    expect(parseAddFavorites(["4", "1", "4"])).toEqual({ ok: true, izakayaIds: [4, 1] });
  });

  it("1つも無いときは empty", () => {
    expect(parseAddFavorites([])).toEqual({ ok: false, reason: "empty" });
  });

  it("番号の形でない値が1つでもあれば invalid（ほかの値も足さない）", () => {
    for (const bad of ["", "0", "-1", "1.5", "abc", "1234567890", " 1"]) {
      expect(parseAddFavorites(["1", bad])).toEqual({ ok: false, reason: "invalid" });
    }
  });

  it(`${MAX_ADD_FAVORITES} 件までは通り、超えると too_many`, () => {
    const ids = Array.from({ length: MAX_ADD_FAVORITES + 1 }, (_, i) => String(i + 1));
    expect(parseAddFavorites(ids.slice(0, MAX_ADD_FAVORITES))).toMatchObject({ ok: true });
    expect(parseAddFavorites(ids)).toEqual({ ok: false, reason: "too_many" });
  });
});

describe("isAddFavoritesSubmission（お気に入りから追加の送信）", () => {
  it("POST /plans/<番号>/favorites（?locale= つきも）だけ真", () => {
    expect(isAddFavoritesSubmission("POST", "/plans/3/favorites")).toBe(true);
    expect(isAddFavoritesSubmission("post", "/plans/3/favorites?locale=en")).toBe(true);
    expect(isAddFavoritesSubmission("GET", "/plans/3/favorites")).toBe(false);
    expect(isAddFavoritesSubmission("POST", "/plans/3")).toBe(false);
    expect(isAddFavoritesSubmission("POST", "/plans/abc/favorites")).toBe(false);
    expect(isAddFavoritesSubmission("POST", "/izakaya_plans")).toBe(false);
    expect(isAddFavoritesSubmission(undefined, undefined)).toBe(false);
  });
});
