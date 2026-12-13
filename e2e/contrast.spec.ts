// 配色のコントラストの自動の検査（specs/001-foundation/spec.md の US1 シナリオ6、FR-005・FR-035、research.md R-13）。
// F1 の画面を、ライトとダーク × 日本語と英語で開き、axe の color-contrast の違反が無いことを確かめる。
// F3 の画面（ログインの画面・ログイン中のヘッダー・マイページの表示と編集中・名前の編集の画面）も、同じ検査をする（tasks.md T077。D-019 は白地に白だった）。
// F4 の画面（一覧・詳細・マイページのお気に入り。tasks.md T057）も同じ検査をする。
// F5 の画面（旅程表一覧・作成〈失敗の知らせ〉・編集・詳細〈持ち主・他人の旅程表・載せていない店の印・並べ替えの失敗の知らせ〉・居酒屋一覧のプルダウン・マイページの旅程表。tasks.md T059）も同じ検査をする。axe が測るのは文字の色だけ（文字でない図形、たとえばハートの塗りや代替の画像のアイコンは測らない）。
// F8 の居酒屋一覧の段階表示（件数の文とボタン「次の10件を表示」「残りの◯件を表示」が出た状態。最初の10件と、1回押した後の残りの5件。
// specs/008-izakaya-list-more の research.md R-10、tasks.md T023。C-008 の 4.5:1）も同じ検査をする。状態は e2e/helpers/f8-screens.ts で開く。
// F7 の画面の下の帯（種類ごと）と、欄の下の理由・残りの文字数の超過の色（specs/007-error-notices の tasks.md T041）も同じ検査をする。
// 写真の上の文字は axe が判定できない（「要確認」になる）ため、test/node/contrast.test.ts が地の色で確かめる。
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, F1_PAGES, open, test, type Locale } from "./fixtures";
import { actionNotice } from "./helpers/action-notice";
import { openF3State, type F3State } from "./helpers/f3-screens";
import { openF4State, type F4State } from "./helpers/f4-screens";
import { openF5State, type F5State } from "./helpers/f5-screens";
import { openF8State, type F8State } from "./helpers/f8-screens";
import { setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

for (const target of F1_PAGES) {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const locale of ["ja", "en"] as const) {
      test(`${target.name}（${target.path}）: ${colorScheme}・${locale}`, async ({ page }) => {
        const response = await open(page, target.path, { locale, colorScheme });
        expect(response?.status()).toBe(target.status);
        const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
        const summary = results.violations.flatMap((violation) =>
          violation.nodes.map((node) => `${node.target.join(" ")}: ${node.failureSummary ?? ""}`),
        );
        expect(summary).toEqual([]);
      });
    }
  }
}

const F3_SCREENS: readonly { name: string; state: F3State }[] = [
  { name: "ログインの画面（/login）", state: "login" },
  { name: "ログイン中のトップ（ヘッダー）", state: "header-logged-in" },
  { name: "マイページ（表示）", state: "profile" },
  { name: "マイページ（その場の編集中）", state: "profile-inline-editing" },
  { name: "名前の編集の画面（/profile/edit）", state: "profile-edit" },
];

for (const target of F3_SCREENS) {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const locale of ["ja", "en"] as const) {
      test(`F3 ${target.name}: ${colorScheme}・${locale}`, async ({ page }, testInfo) => {
        await openF3State(page, target.state, { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo) });
        const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
        const summary = results.violations.flatMap((violation) =>
          violation.nodes.map((node) => `${node.target.join(" ")}: ${node.failureSummary ?? ""}`),
        );
        expect(summary).toEqual([]);
      });
    }
  }
}

const F4_SCREENS: readonly { name: string; state: F4State; photoFallback?: boolean }[] = [
  { name: "一覧（初めの状態）", state: "list" },
  { name: "一覧（店名検索・タグの欄を開き、タグを選んだ状態）", state: "list-search" },
  { name: "一覧（ログイン中。店名検索・タグの欄を開き、タグを選び、ハートの塗りと白抜き）", state: "list-search-logged-in" },
  { name: "一覧（ログイン中。ハートの塗りと白抜き）", state: "list-logged-in" },
  { name: "一覧（地図を開いた状態）", state: "list-map" },
  { name: "一覧（近い10件）", state: "nearby" },
  { name: "一覧（位置情報の失敗の知らせ）", state: "nearby-failed" },
  { name: "一覧（写真の代替の画像）", state: "list", photoFallback: true },
  { name: "一覧（ログイン中。写真の代替の画像）", state: "list-search-logged-in", photoFallback: true },
  { name: "詳細（紹介文あり）", state: "detail" },
  { name: "詳細（紹介文なし）", state: "detail-no-description" },
  { name: "詳細（写真の代替の画像）", state: "detail", photoFallback: true },
  { name: "マイページのお気に入り", state: "profile-favorites" },
  { name: "マイページのお気に入り（写真の代替の画像）", state: "profile-favorites", photoFallback: true },
];

for (const target of F4_SCREENS) {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const locale of ["ja", "en"] as const) {
      test(`F4 ${target.name}: ${colorScheme}・${locale}`, async ({ page }, testInfo) => {
        await openF4State(page, target.state, { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo), photoFallback: target.photoFallback });
        const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
        const summary = results.violations.flatMap((violation) =>
          violation.nodes.map((node) => `${node.target.join(" ")}: ${node.failureSummary ?? ""}`),
        );
        expect(summary).toEqual([]);
      });
    }
  }
}

const F5_SCREENS: readonly { name: string; state: F5State }[] = [
  { name: "旅程表一覧（未ログイン）", state: "plans-list" },
  { name: "旅程表一覧（ログイン中。編集・削除つきのカード）", state: "plans-list-logged-in" },
  { name: "作成（初め）", state: "plan-new" },
  { name: "作成（失敗の知らせ）", state: "plan-new-invalid" },
  { name: "編集", state: "plan-edit" },
  { name: "詳細（持ち主・公開中・Xに投稿）", state: "plan-show-owner" },
  { name: "詳細（他人の公開中の旅程表）", state: "plan-show-other" },
  { name: "詳細（載せていない店の印）", state: "plan-show-unlisted" },
  { name: "詳細（並べ替えの保存の失敗の知らせ）", state: "plan-reorder-failed" },
  { name: "居酒屋一覧のプルダウンと「追加」", state: "izakayas-select" },
  { name: "マイページの旅程表", state: "profile-plans" },
];

for (const target of F5_SCREENS) {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const locale of ["ja", "en"] as const) {
      test(`F5 ${target.name}: ${colorScheme}・${locale}`, async ({ page }, testInfo) => {
        await openF5State(page, target.state, { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo) });
        const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
        const summary = results.violations.flatMap((violation) =>
          violation.nodes.map((node) => `${node.target.join(" ")}: ${node.failureSummary ?? ""}`),
        );
        expect(summary).toEqual([]);
      });
    }
  }
}

const F8_SCREENS: readonly { name: string; state: F8State }[] = [
  { name: "居酒屋一覧（最初の10件。件数の文と「次の10件を表示」）", state: "more" },
  { name: "居酒屋一覧（1回押した後。件数の文と「残りの5件を表示」）", state: "remaining" },
];

for (const target of F8_SCREENS) {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const locale of ["ja", "en"] as const) {
      test(`F8 ${target.name}: ${colorScheme}・${locale}`, async ({ page }) => {
        await openF8State(page, target.state, { locale, colorScheme });
        // 件数の文とボタンが、axe の測る範囲（画面の要素）に入っていることを先に確かめる
        await expect(page.getByRole("main").getByRole("status")).toBeVisible();
        await expect(page.getByTestId("izakaya-list-more")).toBeVisible();
        const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
        const summary = results.violations.flatMap((violation) =>
          violation.nodes.map((node) => `${node.target.join(" ")}: ${node.failureSummary ?? ""}`),
        );
        expect(summary).toEqual([]);
      });
    }
  }
}

// ---- F7 の帯と欄の下の理由（specs/007-error-notices の tasks.md T041） -----------------------------
// 画面の下の帯の色（種類ごと: 失敗〈danger〉・ログインが切れた／現在地〈alert〉・注意〈notice〉）と、欄の下の理由・残りの文字数の超過の色を、
// ライトとダーク × 日本語と英語で確かめる。写真の上の面（マイページなど）は axe が判定できないので、ここでは白地・黒地の画面（作成の画面）で見る

type F7State = "bar-danger" | "bar-alert" | "bar-notice" | "field-errors";

const F7_TEXTS = {
  ja: { login: "Googleログイン", mypage: "マイページ", favorite: "お気に入り", nearby: "現在地から近い10件を表示", planName: "旅程タイトル", planDescription: "旅程の説明", create: "作成", down: "下へ" },
  en: { login: "Google Login", mypage: "My Page", favorite: "Favorite", nearby: "Show 10 Nearby from Current Location", planName: "Plan Title", planDescription: "Plan Description", create: "Create", down: "Move down" },
} as const;

async function openF7State(page: Page, state: F7State, options: { locale: Locale; colorScheme: "light" | "dark"; googleSub: string; baseURL: string }): Promise<void> {
  const { locale, colorScheme } = options;
  const t = F7_TEXTS[locale];
  const main = page.getByRole("main");
  const login = async () => {
    await setE2eLogin(page, { result: "success", googleSub: options.googleSub, name: "合成のコントラストの確かめ" });
    await open(page, "/", { locale, colorScheme });
    await waitForHydration(page);
    await page.getByRole("banner").getByRole("link", { name: t.login }).click();
    await expect(page.getByRole("banner").getByRole("link", { name: t.mypage })).toBeVisible();
  };
  switch (state) {
    case "bar-danger": {
      // ハートの送信を 500 にする → 帯にサーバーの失敗（danger）
      await login();
      await open(page, "/izakayas", { locale, colorScheme });
      await waitForHydration(page);
      await page.route(
        (url) => url.pathname === "/favorites.data",
        (route) => route.fulfill({ status: 500, contentType: "text/plain", body: "server error" }),
      );
      await main.getByRole("article").first().getByRole("button", { name: t.favorite, exact: true }).click();
      await expect(actionNotice(page).getByRole("alert")).toBeVisible();
      break;
    }
    case "bar-alert": {
      // 位置情報の権限が無い → 帯に現在地の失敗（alert。D-030 のまま）
      await open(page, "/izakayas", { locale, colorScheme });
      await waitForHydration(page);
      await main.getByRole("button", { name: t.nearby, exact: true }).click();
      await expect(actionNotice(page).getByRole("alert")).toBeVisible();
      break;
    }
    case "bar-notice": {
      // 別の要求で店を1つ外した後に並べ替える → 409 → 帯に注意（notice。役割は status）
      await login();
      await open(page, "/plans/new", { locale, colorScheme });
      await waitForHydration(page);
      await main.getByLabel(t.planName, { exact: true }).fill("合成のコントラストの旅程表");
      await main.getByRole("button", { name: t.create, exact: true }).click();
      await expect(page).toHaveURL(/\/plans\/[1-9][0-9]*\?locale=/);
      const planId = Number(new URL(page.url()).pathname.split("/").at(-1));
      for (const shop of [1, 2, 4]) {
        const added = await page.request.post("/izakaya_plans?locale=ja", {
          form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": String(shop) },
          headers: { Origin: options.baseURL },
          maxRedirects: 0,
        });
        expect(added.status()).toBe(303);
      }
      await open(page, `/plans/${planId}`, { locale, colorScheme });
      await waitForHydration(page);
      const itemId = await main
        .locator("form[action^='/izakaya_plans/']")
        .last()
        .evaluate((form) => Number(new URL((form as HTMLFormElement).action).pathname.split("/").at(-1)));
      const removed = await page.request.delete(`/izakaya_plans/${itemId}?locale=ja`, { headers: { Origin: options.baseURL }, maxRedirects: 0 });
      expect(removed.status()).toBe(303);
      await main.getByRole("button", { name: new RegExp(`^${t.down} `) }).first().click();
      await expect(actionNotice(page).getByRole("status")).toBeVisible();
      break;
    }
    case "field-errors": {
      // 作成の画面で 51 文字・501 文字を送る → 欄の下の理由と、残りの文字数の超過の文
      await login();
      await open(page, "/plans/new", { locale, colorScheme });
      await waitForHydration(page);
      await main.getByLabel(t.planName, { exact: true }).fill("あ".repeat(51));
      await main.getByLabel(t.planDescription, { exact: true }).fill("い".repeat(501));
      await main.getByRole("button", { name: t.create, exact: true }).click();
      await expect(main.getByLabel(t.planName, { exact: true })).toHaveAttribute("aria-invalid", "true");
      await expect(main.getByLabel(t.planDescription, { exact: true })).toHaveAttribute("aria-invalid", "true");
      break;
    }
  }
}

const F7_SCREENS: readonly { name: string; state: F7State }[] = [
  { name: "帯（失敗。danger）", state: "bar-danger" },
  { name: "帯（現在地の失敗。alert）", state: "bar-alert" },
  { name: "帯（並べ替えの組が合わない。notice）", state: "bar-notice" },
  { name: "欄の下の理由と残りの文字数の超過（作成の画面）", state: "field-errors" },
];

for (const target of F7_SCREENS) {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const locale of ["ja", "en"] as const) {
      test(`F7 ${target.name}: ${colorScheme}・${locale}`, async ({ page, baseURL }, testInfo) => {
        await openF7State(page, target.state, { locale, colorScheme, googleSub: uniqueGoogleSub(testInfo), baseURL: baseURL! });
        const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
        const summary = results.violations.flatMap((violation) =>
          violation.nodes.map((node) => `${node.target.join(" ")}: ${node.failureSummary ?? ""}`),
        );
        expect(summary).toEqual([]);
      });
    }
  }
}
