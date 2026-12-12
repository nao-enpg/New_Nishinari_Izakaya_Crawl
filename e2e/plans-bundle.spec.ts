// dnd-kit が旅程表の詳細の経路の JavaScript にだけ入ること（specs/005-plans の quickstart.md の 4、research.md R-15、tasks.md T056）。
// - 印の文字は `DndLiveRegion`（dnd-kit の読み上げの領域の部品の名前。最小化の後も、2026-12-12 の本番用ビルドの出力で残ることを確かめた）
// - `/`・`/izakayas`・`/plans`・`/profile` で読み込んだ JavaScript の応答の本文に印が無く、持ち主の `/plans/<番号>` では有る
// - 画面ごとに、キャッシュを使わずに読み込む（前の画面で読み込んだ JavaScript が、後の画面の確かめから消えないように、CDP でキャッシュを止める）。読み込まれた URL の本文を、request で取り直して調べる
// - 合成データ（pnpm db:reset の後）と偽の Google だけを使う。旅程表を作るので、uniqueGoogleSub の新しい人でログインする
import type { Page, Response } from "@playwright/test";

import { expect, open, test } from "./fixtures";
import { setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

/** dnd-kit の印の文字 */
const DND_MARK = "DndLiveRegion";

/**
 * その画面を開いて動き出すまでに、ブラウザが読み込んだ JavaScript の URL を集め、その本文を取る。
 * 応答の本文（response.text()）は、ブラウザが読み込みをやめた（重ねた先読みなど）と、取れなくなって時々失敗するので、
 * 読み込まれた URL を覚えておき、同じ URL を request で取り直して本文を比べる（静的ファイルなので、ブラウザが受けた本文と同じ）
 */
async function scriptBodiesWhileOpening(page: Page, path: string): Promise<{ urls: string[]; bodies: string[] }> {
  const loaded = new Set<string>();
  const listener = (response: Response): void => {
    const url = new URL(response.url());
    if (url.pathname.endsWith(".js")) loaded.add(url.pathname);
  };
  page.on("response", listener);
  try {
    await open(page, path, { locale: "ja" });
    await waitForHydration(page);
  } finally {
    page.off("response", listener);
  }
  const urls = [...loaded];
  const bodies = await Promise.all(
    urls.map(async (url) => {
      const response = await page.request.get(url);
      expect(response.status(), `${url} を取り直せる`).toBe(200);
      return response.text();
    }),
  );
  return { urls, bodies };
}

test.describe("dnd-kit は旅程表の詳細の経路にだけ入る", () => {
  test("`/`・`/izakayas`・`/plans`・`/profile` の JavaScript に印が無く、持ち主の `/plans/<番号>` には有る", async ({ page }, testInfo) => {
    // キャッシュを止める（Chromium の CDP）
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });

    // 未ログインで開ける画面
    for (const path of ["/", "/izakayas", "/plans"]) {
      const { urls, bodies } = await scriptBodiesWhileOpening(page, path);
      expect(urls.length, `${path} で JavaScript が読み込まれた`).toBeGreaterThan(0);
      bodies.forEach((body, index) => expect(body.includes(DND_MARK), `${path} の ${urls[index]} に印が無い`).toBe(false));
    }

    // ログインして、マイページと旅程表の詳細
    await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成の束の確かめの利用者" });
    await open(page, "/", { locale: "ja" });
    await waitForHydration(page);
    await page.getByRole("banner").getByRole("link", { name: "Googleログイン" }).click();
    await expect(page.getByRole("banner").getByRole("link", { name: "マイページ" })).toBeVisible();

    const profile = await scriptBodiesWhileOpening(page, "/profile");
    expect(profile.urls.length).toBeGreaterThan(0);
    profile.bodies.forEach((body, index) => expect(body.includes(DND_MARK), `/profile の ${profile.urls[index]} に印が無い`).toBe(false));

    // 旅程表を作って、その詳細（持ち主）を、新しく読み込み直して確かめる
    await open(page, "/plans/new", { locale: "ja" });
    await waitForHydration(page);
    await page.getByLabel("旅程タイトル", { exact: true }).fill("合成の束の確かめの旅程表");
    await page.getByRole("button", { name: "作成", exact: true }).click();
    await expect(page).toHaveURL(/\/plans\/[1-9][0-9]*\?locale=ja$/);
    const detailPath = new URL(page.url()).pathname;
    expect(detailPath).toMatch(/^\/plans\/[1-9][0-9]*$/);

    const detail = await scriptBodiesWhileOpening(page, detailPath);
    expect(detail.urls.length).toBeGreaterThan(0);
    const withMark = detail.urls.filter((_, index) => detail.bodies[index]!.includes(DND_MARK));
    expect(withMark.length, `${detailPath} で読み込んだ JavaScript に印が有る`).toBeGreaterThan(0);
    // 印の有る JavaScript は、ほかの画面では読み込まれていない（旅程表の詳細の経路のファイルだけ）
    for (const url of withMark) {
      expect([...new Set(profile.urls)]).not.toContain(url);
    }
  });
});
