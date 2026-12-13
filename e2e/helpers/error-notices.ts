// エラーの知らせの E2E（e2e/error-notices.spec.ts・e2e/error-notices-a11y.spec.ts）が共有する部品（specs/007-error-notices の tasks.md T049）。
// e2e/error-notices.spec.ts から動きを変えずに移した。
// - 文言（ERROR_NOTICE_TEXTS・US2_TEXTS）は辞書の案（関門2で Nao が承認する）。変わったら、ここを直す
// - ログインは、テスト用ログイン（E2E のビルドだけ）で、テストごとに一意の googleSub（新しい人）を使う。合成のユーザー1のデータは変えない
// - 通信の失敗は、画面が動き出し、送り先の経路の先読みが済んだ後に context.setOffline(true) で起こす（waitForActionRoute・waitForDiscovered。research.md R-03・R-14）。
//   サーバーの失敗は、送り先の `.data` の GET 以外の要求に route.fulfill({ status: 500, contentType: "text/plain" }) を返す（induceFailure）
import type { Locator, Page, Route } from "@playwright/test";

import { expect, open, type Locale } from "../fixtures";
import { setE2eLogin, waitForHydration } from "./login";

export type ErrorNoticeTexts = {
  login: string;
  mypage: string;
  editName: string;
  nameLabel: string;
  update: string;
  planName: string;
  planPublic: string;
  planDescription: string;
  create: string;
  selectPlan: string;
  add: string;
  added: string;
  email: string;
  message: string;
  send: string;
  // 欄の下の理由（field_errors.* と flash.messages.izakaya_plans_plan_required）
  nameBlank: string;
  nameTooLong: string;
  planNameBlank: string;
  planNameTooLong: string;
  planDescriptionTooLong: string;
  planRequired: string;
  emailBlank: string;
  messageBlank: string;
  // 決まりの説明（動き出す前）と残りの文字数（動き出した後）
  nameHint: string;
  planNameHint: string;
  planDescriptionHint: string;
  remaining: (n: number) => string;
  over: (n: number) => string;
};

export const ERROR_NOTICE_TEXTS: Record<Locale, ErrorNoticeTexts> = {
  ja: {
    login: "Googleログイン",
    mypage: "マイページ",
    editName: "名前を編集",
    nameLabel: "名前",
    update: "更新",
    planName: "旅程タイトル",
    planPublic: "他の人に公開する",
    planDescription: "旅程の説明",
    create: "作成",
    selectPlan: "旅程表を選択",
    add: "追加",
    added: "旅程表に追加しました。",
    email: "メールアドレス",
    message: "お問い合わせ内容",
    send: "送信",
    nameBlank: "名前を入力してください",
    nameTooLong: "名前は 50 文字までです",
    planNameBlank: "旅程タイトルを入力してください",
    planNameTooLong: "旅程タイトルは 50 文字までです",
    planDescriptionTooLong: "旅程の説明は 500 文字までです",
    planRequired: "追加する旅程表を選んでください。",
    emailBlank: "メールアドレスを入力してください",
    messageBlank: "お問い合わせ内容を入力してください",
    nameHint: "必須・50 文字まで",
    planNameHint: "必須・50 文字まで",
    planDescriptionHint: "500 文字まで",
    remaining: (n) => `残り ${n} 文字`,
    over: (n) => `${n} 文字多いです`,
  },
  en: {
    login: "Google Login",
    mypage: "My Page",
    editName: "Edit Name",
    nameLabel: "Name",
    update: "Update",
    planName: "Plan Title",
    planPublic: "Public Status",
    planDescription: "Plan Description",
    create: "Create",
    selectPlan: "Select Itinerary",
    add: "Add",
    added: "Added to the itinerary.",
    email: "E-mail address",
    message: "Content of inquiry",
    send: "Send",
    nameBlank: "Please enter your name",
    nameTooLong: "Name can be up to 50 characters",
    planNameBlank: "Please enter a plan title",
    planNameTooLong: "Plan title can be up to 50 characters",
    planDescriptionTooLong: "Plan description can be up to 500 characters",
    planRequired: "Choose an itinerary to add to.",
    emailBlank: "Please enter your email address",
    messageBlank: "Please enter your inquiry",
    nameHint: "Required. Up to 50 characters.",
    planNameHint: "Required. Up to 50 characters.",
    planDescriptionHint: "Up to 500 characters.",
    remaining: (n) => `${n} characters left`,
    over: (n) => `${n} characters too many`,
  },
};

export const main = (page: Page) => page.getByRole("main");

/** ヘッダーの「Googleログイン」から、一意の googleSub でログインする。ログイン中のヘッダーになるまで待つ */
export async function loginAs(page: Page, locale: Locale, googleSub: string, name = "合成の誤りの確かめ"): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name });
  await open(page, "/", { locale });
  await waitForHydration(page);
  await page.getByRole("banner").getByRole("link", { name: ERROR_NOTICE_TEXTS[locale].login }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: ERROR_NOTICE_TEXTS[locale].mypage })).toBeVisible();
}

/** 欄の aria-describedby の id が指す要素の文（並びのまま） */
export async function describedTexts(page: Page, field: Locator): Promise<string[]> {
  const ids = ((await field.getAttribute("aria-describedby")) ?? "").split(" ").filter((id) => id !== "");
  const texts: string[] = [];
  for (const id of ids) texts.push(((await page.locator(`[id="${id}"]`).textContent()) ?? "").trim());
  return texts;
}

/** 作成・編集の画面の欄 */
export function planFields(page: Page, locale: Locale) {
  const t = ERROR_NOTICE_TEXTS[locale];
  return {
    name: main(page).getByLabel(t.planName, { exact: true }),
    isPublic: main(page).getByLabel(t.planPublic, { exact: true }),
    description: main(page).getByLabel(t.planDescription, { exact: true }),
  };
}

/** 作成して詳細に移るまで（JavaScript あり） */
export async function createPlan(page: Page, locale: Locale, name: string): Promise<number> {
  await open(page, "/plans/new", { locale });
  await waitForHydration(page);
  await planFields(page, locale).name.fill(name);
  await main(page).getByRole("button", { name: ERROR_NOTICE_TEXTS[locale].create, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/plans/[1-9][0-9]*\\?locale=${locale}$`));
  return Number(new URL(page.url()).pathname.split("/").at(-1));
}

export type Failure = "network" | "server";

export const US2_TEXTS: Record<Locale, { favorite: string; editName: string; del: string; up: string; down: string; position: (n: number) => string; destroyed: string; removed: string }> = {
  ja: { favorite: "お気に入り", editName: "名前を編集", del: "削除", up: "上へ", down: "下へ", position: (n) => `${n} 番目`, destroyed: "削除しました", removed: "旅程表から削除しました。" },
  en: { favorite: "Favorite", editName: "Edit Name", del: "Delete", up: "Move up", down: "Move down", position: (n) => `No. ${n}`, destroyed: "Deleted successfully", removed: "Removed from the itinerary." },
};

/**
 * 送り先の経路の先読みが済むのを待つ: 経路の情報（/__manifest）が届いて、ページの経路の一覧（window.__reactRouterManifest.routes）に routeIds の
 * すべてが入り、それぞれの経路の JavaScript（module・clientActionModule・imports）がすべて読み終わった。通信を切る前に呼ぶ（research.md R-03・R-14）。
 * 画面の <link rel="modulepreload"> を数えるだけだと、経路の情報が届いてから <link> が出るまでの間に「すべて読み終わった」と見えてしまうため、経路の一覧から見る
 */
export async function waitForActionRoute(page: Page, ...routeIds: string[]): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate((ids) => {
          type ManifestRoute = { module?: string; clientActionModule?: string; imports?: string[] };
          const routes = (window as unknown as { __reactRouterManifest?: { routes?: Record<string, ManifestRoute | undefined> } }).__reactRouterManifest?.routes;
          if (routes === undefined) return false;
          const loaded = new Set(
            (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((entry) => entry.responseEnd > 0).map((entry) => entry.name),
          );
          return ids.every((id) => {
            const route = routes[id];
            if (route === undefined) return false;
            const hrefs = [route.module, route.clientActionModule, ...(route.imports ?? [])].filter((href): href is string => typeof href === "string" && href !== "");
            return hrefs.every((href) => loaded.has(new URL(href, location.href).href));
          });
        }, routeIds),
      { message: `送り先の経路（${routeIds.join("・")}）の先読み` },
    )
    .toBe(true);
}

/** 番号の入った送り先（pathname）の経路の情報（/__manifest）が届くのを待つ（React Router は URL ごとに取りに行くため。通信を切る前に呼ぶ） */
export async function waitForDiscovered(page: Page, pathname: string): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          (path) =>
            (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).some((entry) => {
              const url = new URL(entry.name);
              return url.pathname === "/__manifest" && (url.searchParams.get("paths") ?? "").split(",").includes(path) && entry.responseEnd > 0;
            }),
          pathname,
        ),
      { message: `送り先（${pathname}）の経路の情報` },
    )
    .toBe(true);
}

/** 失敗を起こす。戻すための関数を返す（通信は setOffline(false)、サーバーは経路の差し替えを外す） */
export async function induceFailure(page: Page, failure: Failure, matches: (url: URL) => boolean): Promise<() => Promise<void>> {
  if (failure === "network") {
    await page.context().setOffline(true);
    return () => page.context().setOffline(false);
  }
  const predicate = (url: URL) => url.pathname.endsWith(".data") && matches(url);
  const handler = (route: Route) =>
    route.request().method() === "GET" ? route.continue() : route.fulfill({ status: 500, contentType: "text/plain", body: "server error" });
  await page.route(predicate, handler);
  return () => page.unroute(predicate, handler);
}

/**
 * エラーページの見出し（app/i18n の errors.not_found.title・errors.server_error.title・errors.network_error.title。辞書の文。変わったら、ここを直す）。
 * 通信のエラーページ（状態コードの数字が無い）も含める（T056 のレビュー。通信のエラーページが出ていても通ってしまわないように）
 */
export const ERROR_PAGE_TITLES: Record<Locale, { notFound: string; server: string; network: string }> = {
  ja: { notFound: "ページが見つかりません", server: "エラーが発生しました", network: "ページを開けませんでした" },
  en: { notFound: "Page not found", server: "Something went wrong", network: "Could not open the page" },
};

const ERROR_PAGE_TITLE_PATTERN = new RegExp(
  `^(${Object.values(ERROR_PAGE_TITLES)
    .flatMap((titles) => Object.values(titles))
    .map((title) => title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|")})$`,
);

/** エラーページになっていない（本文があり、エラーページの見出し〈404・500・通信〉が無い。旅程表の作成・編集の画面は本文に見出しが無いので、見出しは数えない） */
export async function expectNoErrorPage(page: Page): Promise<void> {
  await expect(main(page)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: ERROR_PAGE_TITLE_PATTERN })).toHaveCount(0);
}

export const heartOf = (page: Page, locale: Locale, name: string) =>
  main(page).getByRole("article", { name, exact: true }).getByRole("button", { name: US2_TEXTS[locale].favorite, exact: true });

/** 要求で店を足す（居酒屋一覧のフォームと同じ要求） */
export async function addShopByRequest(page: Page, baseURL: string, planId: number, shop: number): Promise<void> {
  const response = await page.request.post("/izakaya_plans?locale=ja", {
    form: { "izakaya_plan[plan_id]": String(planId), "izakaya_plan[izakaya_id]": String(shop) },
    headers: { Origin: baseURL },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
}
