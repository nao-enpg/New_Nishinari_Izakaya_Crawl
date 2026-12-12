// 他のオリジンからの旅程表の書き込み（specs/005-plans の spec.md の US2 の 8・SC-001、research.md R-01、tasks.md T058。F3 の入口の CSRF の確かめ）。
// - ログイン中の Cookie を付けて、Origin が他のサイトの要求を送る。どれも 403 で、旅程表・店の行は変わらない
//   （変わらないことは、持ち主の画面の読み取りで確かめる。要求の前後で、旅程表の名前・公開設定・店の並びが同じ）
// - 対象: POST /plans、PATCH・DELETE /plans/<番号>、POST /izakaya_plans、DELETE /izakaya_plans/<番号>、PATCH /izakaya_plans/<番号>/reorder
// - 合成データ（pnpm db:reset の後）と偽の Google だけを使う。旅程表を作るので、uniqueGoogleSub の新しい人でログインしてから行う
// - 比べる相手として、同じ要求を Origin がサイトのオリジンで送ると、要求が通る（403 になるのは Origin のせい）ことも、最後に確かめる
import type { Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test } from "./fixtures";
import { setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

const EVIL_ORIGIN = "https://evil.example";
const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
/** 載せている店（合成データの店 1・2・4。並べた順がそのまま A・B・C） */
const SHOPS = [1, 2, 4];
const NAMES = SHOPS.map(nameOf);

const main = (page: Page) => page.getByRole("main");

/** 持ち主の詳細から読み取れる状態（旅程表名・公開設定・店の並びと、各店の行の番号） */
async function readState(page: Page, planId: number): Promise<{ name: string; publicSetting: string | null; names: string[]; rowIds: number[] }> {
  await open(page, `/plans/${planId}`, { locale: "ja" });
  await waitForHydration(page);
  await expect(main(page).getByRole("heading", { level: 1 })).toBeVisible();
  const name = ((await main(page).getByRole("heading", { level: 1 }).textContent()) ?? "").trim();
  const publicSetting = await page.getByTestId("plan-public").textContent();
  const names = (await main(page).getByRole("article").getByRole("heading", { level: 2 }).allTextContents()).map((text) => text.trim());
  const rowIds = await main(page)
    .locator("form[action^='/izakaya_plans/']")
    .evaluateAll((forms) => forms.map((form) => Number(new URL((form as HTMLFormElement).action).pathname.split("/").at(-1))));
  return { name, publicSetting, names, rowIds };
}

test.describe("他のオリジンからの旅程表の書き込みは 403", () => {
  test("Origin が他のサイトの POST /plans・PATCH と DELETE /plans/<番号>・POST /izakaya_plans・DELETE と PATCH(reorder) /izakaya_plans/<番号> は、どれも 403 で、行が変わらない", async ({ page, baseURL }, testInfo) => {
    const own = new URL(baseURL!).origin;
    const suffix = uniqueGoogleSub(testInfo).slice(-10);
    const planName = `合成の CSRF の旅程表 ${suffix}`;
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成の CSRF の利用者" });
    await open(page, "/", { locale: "ja" });
    await waitForHydration(page);
    await page.getByRole("banner").getByRole("link", { name: "Googleログイン" }).click();
    await expect(page.getByRole("banner").getByRole("link", { name: "マイページ" })).toBeVisible();

    // 旅程表を作り（非公開）、店を3つ足す（サイトのオリジンの Origin で。ログインの Cookie が付く）
    await open(page, "/plans/new", { locale: "ja" });
    await waitForHydration(page);
    await page.getByLabel("旅程タイトル", { exact: true }).fill(planName);
    await page.getByRole("button", { name: "作成", exact: true }).click();
    await expect(page).toHaveURL(/\/plans\/[1-9][0-9]*\?locale=ja$/);
    const planId = Number(new URL(page.url()).pathname.split("/").at(-1));
    for (const shop of SHOPS) {
      const response = await page.request.post("/izakaya_plans?locale=ja", {
        form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": String(shop) },
        headers: { Origin: own },
        maxRedirects: 0,
      });
      expect(response.status()).toBe(303);
    }

    const before = await readState(page, planId);
    expect(before.name).toBe(planName);
    expect(before.names).toEqual(NAMES);
    expect(before.rowIds).toHaveLength(SHOPS.length);
    const [row1, row2, row3] = before.rowIds as [number, number, number];

    // 旅程表の一覧に出ている件数（POST /plans が通っていないことの確かめ）。名前の同じカードの数
    await open(page, "/plans", { locale: "ja" });
    await waitForHydration(page);
    const cardCount = () => main(page).getByRole("article").count();
    const plansBefore = await cardCount();

    const evil = { Origin: EVIL_ORIGIN };
    const api = page.context().request;
    const responses = {
      "POST /plans": await api.post("/plans?locale=ja", { form: { "plan[name]": `合成の他のサイトの旅程表 ${suffix}`, "plan[public]": "1" }, headers: evil, maxRedirects: 0 }),
      "PATCH /plans/<番号>": await api.patch(`/plans/${planId}?locale=ja`, { form: { "plan[name]": "合成の乗っ取りの名前", "plan[public]": "1" }, headers: evil, maxRedirects: 0 }),
      "POST /izakaya_plans": await api.post("/izakaya_plans?locale=ja", {
        form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": "5" },
        headers: evil,
        maxRedirects: 0,
      }),
      "PATCH /izakaya_plans/<番号>/reorder": await api.patch(`/izakaya_plans/${row1}/reorder?locale=ja`, {
        data: { order: [row3, row2, row1] },
        headers: evil,
        maxRedirects: 0,
      }),
      "DELETE /izakaya_plans/<番号>": await api.delete(`/izakaya_plans/${row1}?locale=ja`, { headers: evil, maxRedirects: 0 }),
      "DELETE /plans/<番号>": await api.delete(`/plans/${planId}?locale=ja`, { headers: evil, maxRedirects: 0 }),
    };
    for (const [label, response] of Object.entries(responses)) {
      expect(response.status(), label).toBe(403);
    }

    // 行が変わっていない: 旅程表名・公開設定・店の並びと行の番号が同じ。旅程表の数も同じ
    const after = await readState(page, planId);
    expect(after).toEqual(before);
    await open(page, "/plans", { locale: "ja" });
    await waitForHydration(page);
    expect(await cardCount()).toBe(plansBefore);
    await expect(main(page).getByRole("article", { name: `合成の他のサイトの旅程表 ${suffix}`, exact: true })).toHaveCount(0);

    // 比べる相手: サイトのオリジンの Origin なら通る（403 は Origin のせい）。並べ替えが通り、行の並びが変わる
    const ok = await api.patch(`/izakaya_plans/${row1}/reorder.data?locale=ja`, {
      data: { order: [row3, row2, row1] },
      headers: { Origin: own },
      maxRedirects: 0,
    });
    expect(ok.status()).toBe(200);
    expect((await readState(page, planId)).rowIds).toEqual([row3, row2, row1]);
  });

  test("Origin が他のサイトの要求は、未ログインでも 403（ログインへの誘導より先）", async ({ request }) => {
    const evil = { Origin: EVIL_ORIGIN };
    expect((await request.post("/plans?locale=ja", { form: { "plan[name]": "合成の旅程表" }, headers: evil, maxRedirects: 0 })).status()).toBe(403);
    expect((await request.patch("/plans/1?locale=ja", { form: { "plan[name]": "合成の旅程表" }, headers: evil, maxRedirects: 0 })).status()).toBe(403);
    expect((await request.delete("/plans/1?locale=ja", { headers: evil, maxRedirects: 0 })).status()).toBe(403);
    expect((await request.post("/izakaya_plans?locale=ja", { form: { "izakaya_plan[plan_id]": "1", "izakaya_plan[izakaya_id]": "2" }, headers: evil, maxRedirects: 0 })).status()).toBe(403);
    expect((await request.delete("/izakaya_plans/1?locale=ja", { headers: evil, maxRedirects: 0 })).status()).toBe(403);
    expect((await request.patch("/izakaya_plans/1/reorder?locale=ja", { data: { order: [1] }, headers: evil, maxRedirects: 0 })).status()).toBe(403);
  });
});
