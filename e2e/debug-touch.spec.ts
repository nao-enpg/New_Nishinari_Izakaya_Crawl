// 一時の調べ（Issue #85）。タッチの端末で、旅程表の詳細の「削除」「上へ」が動くかを見る。PR の前に消す
import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test } from "./fixtures";
import { addShopByRequest, createPlan, loginAs, main, waitForActionRoute } from "./helpers/error-notices";
import { LISTED_IDS_BY_NUMBER } from "./helpers/list-seed";
import { uniqueGoogleSub, waitForHydration } from "./helpers/login";

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
const THREE = LISTED_IDS_BY_NUMBER.slice(0, 3);

async function openPlan(page: import("@playwright/test").Page, sub: string, baseURL: string) {
  await loginAs(page, "ja", sub);
  const planId = await createPlan(page, "ja", "合成のタッチの旅程表");
  for (const shop of THREE) await addShopByRequest(page, baseURL, planId, shop);
  await open(page, `/plans/${planId}`, { locale: "ja" });
  await waitForHydration(page);
  await waitForActionRoute(page, "routes/izakaya-plan");
  await expect(main(page).getByRole("article")).toHaveCount(3);
}

test("タップで削除", async ({ page, baseURL }, testInfo) => {
  const dialogs: string[] = [];
  page.on("dialog", (d) => { dialogs.push(d.message()); void d.accept(); });
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log("console:", m.type(), m.text()); });
  await openPlan(page, uniqueGoogleSub(testInfo), baseURL!);
  const button = main(page).getByRole("button", { name: `削除 ${nameOf(THREE[1]!)} 2 番目`, exact: true });
  console.log("disabled:", await button.isDisabled(), "box:", JSON.stringify(await button.boundingBox()));
  const hit = await button.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return top === null ? "null" : `${top.tagName}.${top.className} same=${el.contains(top)}`;
  });
  console.log("elementFromPoint:", hit);
  await button.tap();
  await page.waitForTimeout(1500);
  console.log("dialogs:", JSON.stringify(dialogs), "articles:", await main(page).getByRole("article").count());
  await expect(main(page).getByRole("article")).toHaveCount(2);
});

test("タップで上へ", async ({ page, baseURL }, testInfo) => {
  await openPlan(page, uniqueGoogleSub(testInfo), baseURL!);
  await main(page).getByRole("button", { name: `上へ ${nameOf(THREE[1]!)} 2 番目`, exact: true }).tap();
  await expect.poll(async () => (await main(page).getByRole("article").getByRole("heading", { level: 2 }).allTextContents()).map((s) => s.trim())).toEqual([1, 0, 2].map((i) => nameOf(THREE[i]!)));
});
