// 旅程表の要求の本文の読み取り（app/lib/plans-request.server.ts。specs/005-plans の research.md R-05・R-08、contracts/http.md の「作成」「店の追加」「並べ替え」）。
// 合成の値だけを使う。
import { describe, expect, it } from "vitest";

import {
  ADD_ITEM_FORM_MAX_BYTES,
  PLAN_FORM_MAX_BYTES,
  REORDER_BODY_MAX_BYTES,
  readAddItemForm,
  readAddItemRequest,
  readPlanForm,
  readReorderJson,
} from "../app/lib/plans-request.server";

const URL_ENCODED = "application/x-www-form-urlencoded";

function urlEncoded(entries: [string, string][], contentType: string = URL_ENCODED): Request {
  const params = new URLSearchParams();
  for (const [key, value] of entries) params.append(key, value);
  return new Request("https://example.com/plans", { method: "POST", headers: { "Content-Type": contentType }, body: params.toString() });
}

function multipart(entries: [string, string][]): Request {
  const form = new FormData();
  for (const [key, value] of entries) form.append(key, value);
  // Content-Type（境界つき）は Request が付ける
  return new Request("https://example.com/plans", { method: "POST", body: form });
}

function json(body: string, contentType: string | null = "application/json"): Request {
  return new Request("https://example.com/izakaya_plans/5/reorder", {
    method: "PATCH",
    headers: contentType === null ? {} : { "Content-Type": contentType },
    body,
  });
}

describe("定数", () => {
  it("本文の上限（バイト）", () => {
    expect(PLAN_FORM_MAX_BYTES).toBe(131_072);
    expect(ADD_ITEM_FORM_MAX_BYTES).toBe(1_024);
    expect(REORDER_BODY_MAX_BYTES).toBe(65_536);
  });
});

describe("readPlanForm", () => {
  it("application/x-www-form-urlencoded から plan[name]・plan[public]・plan[description] を読む", async () => {
    const request = urlEncoded([
      ["plan[name]", "合成の旅程表"],
      ["plan[public]", "1"],
      ["plan[description]", "1 行目\n2 行目"],
    ]);
    expect(await readPlanForm(request)).toEqual({ name: "合成の旅程表", isPublic: "1", description: "1 行目\n2 行目" });
  });

  it("multipart/form-data からも読む", async () => {
    const request = multipart([
      ["plan[name]", "合成の旅程表"],
      ["plan[public]", "1"],
      ["plan[description]", "説明"],
    ]);
    expect(await readPlanForm(request)).toEqual({ name: "合成の旅程表", isPublic: "1", description: "説明" });
  });

  it("plan[public] は最後の値（隠し欄 0 の後にチェックボックスの 1 が来ても、逆でも）", async () => {
    expect((await readPlanForm(urlEncoded([["plan[name]", "a"], ["plan[public]", "0"], ["plan[public]", "1"]]))).isPublic).toBe("1");
    expect((await readPlanForm(urlEncoded([["plan[name]", "a"], ["plan[public]", "1"], ["plan[public]", "0"]]))).isPublic).toBe("0");
  });

  it("無い項目は、名前と説明が空の文字列、公開が null", async () => {
    expect(await readPlanForm(urlEncoded([["plan[name]", "a"]]))).toEqual({ name: "a", isPublic: null, description: "" });
    expect(await readPlanForm(urlEncoded([]))).toEqual({ name: "", isPublic: null, description: "" });
  });

  it("ほかの項目（plan[user_id]・user_id・_method など）は無視する", async () => {
    const request = urlEncoded([
      ["plan[name]", "a"],
      ["plan[user_id]", "99"],
      ["plan[id]", "7"],
      ["user_id", "99"],
      ["_method", "delete"],
    ]);
    const result = await readPlanForm(request);
    expect(result).toEqual({ name: "a", isPublic: null, description: "" });
    expect(Object.keys(result).sort()).toEqual(["description", "isPublic", "name"]);
  });

  it("日本語 10,000 文字の説明（URL エンコードで約 90,000 バイト）は読める", async () => {
    const description = "あ".repeat(10_000);
    const request = urlEncoded([["plan[name]", "a"], ["plan[description]", description]]);
    const body = await request.clone().text();
    expect(body.length).toBeGreaterThan(80_000);
    expect(body.length).toBeLessThanOrEqual(PLAN_FORM_MAX_BYTES);
    expect((await readPlanForm(request)).description).toBe(description);
  });

  it("131,072 バイトを超えたら、どれも値が無い（空の文字列と null）として返す", async () => {
    const request = urlEncoded([["plan[name]", "a"], ["plan[public]", "1"], ["plan[description]", "x".repeat(PLAN_FORM_MAX_BYTES)]]);
    expect(await readPlanForm(request)).toEqual({ name: "", isPublic: null, description: "" });
  });

  it("フォームでない本文（JSON）・読めない本文は、値が無いのと同じ（投げない）", async () => {
    const jsonBody = new Request("https://example.com/plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ "plan[name]": "a" }),
    });
    expect(await readPlanForm(jsonBody)).toEqual({ name: "", isPublic: null, description: "" });
    const empty = new Request("https://example.com/plans", { method: "POST" });
    expect(await readPlanForm(empty)).toEqual({ name: "", isPublic: null, description: "" });
  });

  it("ファイルの項目は文字列でないので、値が無いのと同じ", async () => {
    const form = new FormData();
    form.append("plan[name]", new File(["x"], "a.txt"));
    form.append("plan[description]", "説明");
    const result = await readPlanForm(new Request("https://example.com/plans", { method: "POST", body: form }));
    expect(result).toEqual({ name: "", isPublic: null, description: "説明" });
  });
});

describe("readAddItemForm", () => {
  it("izakaya_plan[plan_id]・izakaya_plan[izakaya_id] を文字列で返す", async () => {
    const request = urlEncoded([["izakaya_plan[plan_id]", "5"], ["izakaya_plan[izakaya_id]", "12"]]);
    expect(await readAddItemForm(request)).toEqual({ planId: "5", izakayaId: "12" });
  });

  it("空の値は空の文字列のまま（旅程表を選んでいない。判定は parseAddItem）", async () => {
    const request = urlEncoded([["izakaya_plan[plan_id]", ""], ["izakaya_plan[izakaya_id]", "12"]]);
    expect(await readAddItemForm(request)).toEqual({ planId: "", izakayaId: "12" });
  });

  it("無い項目は null。ほかの項目は返さない", async () => {
    const request = urlEncoded([["izakaya_plan[izakaya_id]", "12"], ["izakaya_plan[user_id]", "9"], ["plan_id", "3"]]);
    const result = await readAddItemForm(request);
    expect(result).toEqual({ planId: null, izakayaId: "12" });
    expect(Object.keys(result).sort()).toEqual(["izakayaId", "planId"]);
  });

  it("multipart からも読む", async () => {
    const request = multipart([["izakaya_plan[plan_id]", "5"], ["izakaya_plan[izakaya_id]", "12"]]);
    expect(await readAddItemForm(request)).toEqual({ planId: "5", izakayaId: "12" });
  });

  it("1,024 バイトを超えたら、両方 null", async () => {
    const request = urlEncoded([["izakaya_plan[plan_id]", "5"], ["izakaya_plan[izakaya_id]", "1".repeat(ADD_ITEM_FORM_MAX_BYTES)]]);
    expect(await readAddItemForm(request)).toEqual({ planId: null, izakayaId: null });
  });

  it("フォームでない本文は両方 null（投げない）", async () => {
    expect(await readAddItemForm(json('{"izakaya_plan[plan_id]":"5"}'))).toEqual({ planId: null, izakayaId: null });
    expect(await readAddItemForm(new Request("https://example.com/izakaya_plans", { method: "POST" }))).toEqual({ planId: null, izakayaId: null });
  });
});

describe("readAddItemRequest（specs/014-in-page-actions の research.md R-02）", () => {
  it("2つの欄と inline を1回で読む。inline は 1 のときだけ真", async () => {
    const entries: [string, string][] = [["izakaya_plan[plan_id]", "5"], ["izakaya_plan[izakaya_id]", "12"]];
    expect(await readAddItemRequest(urlEncoded([...entries, ["inline", "1"]]))).toEqual({ body: { planId: "5", izakayaId: "12" }, inline: true });
    for (const value of ["0", "", "true", "11"]) {
      expect(await readAddItemRequest(urlEncoded([...entries, ["inline", value]]))).toEqual({ body: { planId: "5", izakayaId: "12" }, inline: false });
    }
    expect(await readAddItemRequest(urlEncoded(entries))).toEqual({ body: { planId: "5", izakayaId: "12" }, inline: false });
  });

  it("1,024 バイトを超える・フォームでない本文は、両方 null で inline も偽", async () => {
    const big = urlEncoded([["inline", "1"], ["izakaya_plan[izakaya_id]", "1".repeat(ADD_ITEM_FORM_MAX_BYTES)]]);
    expect(await readAddItemRequest(big)).toEqual({ body: { planId: null, izakayaId: null }, inline: false });
    expect(await readAddItemRequest(json('{"inline":"1"}'))).toEqual({ body: { planId: null, izakayaId: null }, inline: false });
  });
});

describe("readReorderJson", () => {
  it("application/json で、65,536 バイト以内の JSON なら値を返す", async () => {
    expect(await readReorderJson(json('{"order":[3,1,2]}'))).toEqual({ order: [3, 1, 2] });
  });

  it("Content-Type の付け足し（; charset=utf-8）と、大文字小文字の違いは許す", async () => {
    expect(await readReorderJson(json('{"order":[1]}', "application/json; charset=utf-8"))).toEqual({ order: [1] });
    expect(await readReorderJson(json('{"order":[1]}', "Application/JSON"))).toEqual({ order: [1] });
  });

  it("Content-Type が JSON でない・無いときは null（本文が JSON でも）", async () => {
    expect(await readReorderJson(json('{"order":[1]}', "text/plain"))).toBeNull();
    expect(await readReorderJson(json('{"order":[1]}', URL_ENCODED))).toBeNull();
    expect(await readReorderJson(json('{"order":[1]}', "application/jsonx"))).toBeNull();
    expect(await readReorderJson(json('{"order":[1]}', "application/x-json"))).toBeNull();
    expect(await readReorderJson(json('{"order":[1]}', null))).toBeNull();
  });

  it("JSON として読めない本文・空の本文は null（投げない）", async () => {
    expect(await readReorderJson(json("{"))).toBeNull();
    expect(await readReorderJson(json(""))).toBeNull();
    expect(await readReorderJson(json("not json"))).toBeNull();
  });

  it("65,536 バイトを超えたら null。ちょうどは読む", async () => {
    // {"order":[1,1,…]} の形で、長さをそろえる（中身は重なっていてよい。ここで確かめるのは大きさだけ）
    const prefix = '{"order":[';
    const suffix = "]}";
    const fill = (size: number) => prefix + "1,".repeat(Math.floor((size - prefix.length - suffix.length) / 2)) + "1" + suffix;
    const exact = fill(REORDER_BODY_MAX_BYTES - 1); // 奇数長なので 1 を足してそろえる
    const padded = exact + " "; // ちょうど 65,536
    expect(new TextEncoder().encode(padded).length).toBe(REORDER_BODY_MAX_BYTES);
    expect(await readReorderJson(json(padded))).not.toBeNull();
    expect(await readReorderJson(json(padded + " "))).toBeNull();
  });

  it("7,000 件の番号の並び（約 33,000 バイト）は読める（件数の上限は無く、本文の大きさだけで止める）", async () => {
    const order = Array.from({ length: 7000 }, (_, i) => i + 1);
    const body = JSON.stringify({ order });
    expect(body.length).toBeLessThan(REORDER_BODY_MAX_BYTES);
    expect(await readReorderJson(json(body))).toEqual({ order });
  });
});
