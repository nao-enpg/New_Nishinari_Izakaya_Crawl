// E2E のログインの部品（specs/003-auth-mypage の contracts/test-login.md、quickstart.md の 4、tasks.md T043）。
// - setE2eLogin: ブラウザ側の差し替え（app/lib/auth/firebase-client.e2e.ts）に、localStorage の e2e.login で指示を渡す（page.addInitScript。移動のたびに入る）
// - uniqueGoogleSub: テストごとに一意の Google アカウントの ID（合成の値）。E2E は並べて動き（fullyParallel）、同じ D1 を使うため。
//   合成データの旧ユーザー（synthetic-user-0001 など）は読むだけにし、名前を変えるテストと新しい人のテストは、これを使う
// - waitForHydration: 画面が動き出した印（<html data-hydrated>）を待つ。ボタンやリンクを押す前に、いつも待つ（contracts/screens.md）
import type { Locator, Page, TestInfo } from "@playwright/test";

/** 合成データの旧ユーザー（読むだけ。名前を変えない） */
export const LEGACY_GOOGLE_SUB = "synthetic-user-0001";

/** 差し替えの部品への指示（contracts/test-login.md の指示のテーブル） */
export type LoginInstruction =
  | { result: "success"; googleSub: string; name?: string }
  | { result: "cancel" }
  | { result: "sdk_error" }
  | { result: "network_error" }
  | { result: "bad_token" };

/** 以降の移動で、localStorage の e2e.login に指示が入るようにする */
export async function setE2eLogin(page: Page, instruction: LoginInstruction): Promise<void> {
  await page.addInitScript((value) => {
    window.localStorage.setItem("e2e.login", value);
  }, JSON.stringify(instruction));
}

/** テストの名前と時刻から作る、一意の Google アカウントの ID。^[0-9a-z-]{1,64}$ に合う */
export function uniqueGoogleSub(testInfo: TestInfo): string {
  const title = testInfo.title
    .toLowerCase()
    .replace(/[^0-9a-z]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const random = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36);
  return `e2e-${title === "" ? "test" : title}-${time}-${random}-${testInfo.workerIndex}-${testInfo.retry}`.slice(0, 64).replace(/-+$/, "");
}

/** 画面が動き出す（<html data-hydrated>）のを待つ */
export async function waitForHydration(page: Page): Promise<void> {
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}

/**
 * action（ボタンを押すなど）で画面が読み直されるのを待ち、読み直された画面が動き出すのを待つ。
 * 差し替えの部品の「始める」は、Google へ移る代わりに画面を読み直す
 */
export async function reloadedBy(page: Page, action: () => Promise<void>): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __e2eBeforeReload?: boolean }).__e2eBeforeReload = true;
  });
  await action();
  await page.waitForFunction(() => !(window as unknown as { __e2eBeforeReload?: boolean }).__e2eBeforeReload);
  await waitForHydration(page);
}

/** 動き出すのを待ってから、押す */
export async function clickAfterHydration(page: Page, locator: Locator): Promise<void> {
  await waitForHydration(page);
  await locator.click();
}

/** 応答の控え */
export interface CapturedResponse {
  status: number;
  /** ヘッダー（同じ名前が複数あるものも、1つずつ） */
  headers: { name: string; value: string }[];
  /** 本文の JSON。JSON でなければ null */
  json: unknown;
}

/**
 * パスが合う最初の POST の応答を、状態コード・ヘッダー・本文の JSON まで控える。呼んでから、その応答を起こす操作をする。
 * ブラウザの中の fetch の応答は、画面が移ると本文を読めなくなる（page.waitForResponse の応答の本文）ので、
 * 要求をいったんここで受け、自分で取りに行って控え、そのままブラウザに返す
 */
export async function captureResponse(page: Page, pathname: string): Promise<() => Promise<CapturedResponse>> {
  let resolveCaptured!: (value: CapturedResponse) => void;
  const captured = new Promise<CapturedResponse>((resolve) => {
    resolveCaptured = resolve;
  });
  await page.route(
    (url) => url.pathname === pathname,
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const response = await route.fetch();
      let json: unknown = null;
      try {
        json = await response.json();
      } catch {
        json = null;
      }
      resolveCaptured({ status: response.status(), headers: response.headersArray(), json });
      await route.fulfill({ response });
    },
  );
  return () => captured;
}

/** 控えたヘッダーから、同じ名前の値を全部取り出す（名前は大文字小文字を問わない） */
export function headerValues(captured: CapturedResponse, name: string): string[] {
  return captured.headers.filter((h) => h.name.toLowerCase() === name.toLowerCase()).map((h) => h.value);
}
