// 一時の調べ（Issue #85）。タッチの端末で、旅程表の詳細の「削除」「上へ」が動くかを見る。PR の前に消す
import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test } from "./fixtures";
import { addShopByRequest, createPlan, loginAs, main, waitForActionRoute } from "./helpers/error-notices";
import { LISTED_IDS_BY_NUMBER } from "./helpers/list-seed";
import { uniqueGoogleSub, waitForHydration } from "./helpers/login";

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;
const THREE = LISTED_IDS_BY_NUMBER.slice(0, 3);

/** WebKit は http://localhost で Secure（__Host-）の Cookie を受けないので、テストの中で持って付ける */
async function cookieJar(page: import("@playwright/test").Page) {
  const jar = new Map<string, string>();
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (!req.url().startsWith("http://localhost")) return route.fallback();
    const headers = { ...req.headers() };
    if (jar.size > 0) headers["cookie"] = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    await route.continue({ headers });
  });
  page.on("response", async (res) => {
    if (!res.url().startsWith("http://localhost")) return;
    for (const h of await res.headersArray()) {
      if (h.name.toLowerCase() !== "set-cookie") continue;
      for (const line of h.value.split("\n")) {
        const [pair = "", ...attrs] = line.split(";");
        const i = pair.indexOf("=");
        const name = pair.slice(0, i).trim();
        const value = pair.slice(i + 1).trim();
        const expired = attrs.some((a) => /^\s*max-age=0\s*$/i.test(a) || /1970/.test(a));
        if (expired || value === "") jar.delete(name);
        else jar.set(name, value);
      }
    }
  });
  return jar;
}

async function openPlan(page: import("@playwright/test").Page, sub: string, baseURL: string) {
  const jar = process.env.DEBUG_JAR && page.context().browser()?.browserType().name() === "webkit" ? await cookieJar(page) : null;
  await loginAs(page, "ja", sub);
  const planId = await createPlan(page, "ja", "合成のタッチの旅程表");
  for (const shop of THREE) {
    if (jar === null) {
      await addShopByRequest(page, baseURL, planId, shop);
      continue;
    }
    const response = await page.request.post("/izakaya_plans?locale=ja", {
      form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": String(shop) },
      headers: { Origin: baseURL, Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") },
      maxRedirects: 0,
    });
    console.log("add:", response.status(), response.headers()["location"]);
  }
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
