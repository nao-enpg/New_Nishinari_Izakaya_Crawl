// 配色のコントラストの自動の検査（specs/001-foundation/spec.md の US1 シナリオ6、FR-005・FR-035、research.md R-13）。
// F1 の画面を、ライトとダーク × 日本語と英語で開き、axe の color-contrast の違反が無いことを確かめる。
// F3 の画面（ログインの画面・ログイン中のヘッダー・マイページの表示と編集中・名前の編集の画面）も、同じ検査をする（tasks.md T077。D-019 は白地に白だった）。
// F4 の画面（一覧・詳細・マイページのお気に入り。tasks.md T057）も同じ検査をする。
// F5 の画面（旅程表一覧・作成〈失敗の知らせ〉・編集・詳細〈持ち主・他人の旅程表・載せていない店の印・並べ替えの失敗の知らせ〉・居酒屋一覧のプルダウン・マイページの旅程表。tasks.md T059）も同じ検査をする。axe が測るのは文字の色だけ（文字でない図形、たとえばハートの塗りや代替の画像のアイコンは測らない）。
// F8 の居酒屋一覧の段階表示（件数の文とボタン「次の10件を表示」「残りの◯件を表示」が出た状態。最初の10件と、1回押した後の残りの5件。
// specs/008-izakaya-list-more の research.md R-10、tasks.md T023。C-008 の 4.5:1）も同じ検査をする。状態は e2e/helpers/f8-screens.ts で開く。
// 写真の上の文字は axe が判定できない（「要確認」になる）ため、test/node/contrast.test.ts が地の色で確かめる。
import AxeBuilder from "@axe-core/playwright";

import { expect, F1_PAGES, open, test } from "./fixtures";
import { openF3State, type F3State } from "./helpers/f3-screens";
import { openF4State, type F4State } from "./helpers/f4-screens";
import { openF5State, type F5State } from "./helpers/f5-screens";
import { openF8State, type F8State } from "./helpers/f8-screens";
import { uniqueGoogleSub } from "./helpers/login";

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
