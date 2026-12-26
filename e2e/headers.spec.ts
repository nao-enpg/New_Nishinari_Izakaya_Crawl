// 応答のヘッダーと静的ファイル（specs/001-foundation/contracts/http.md、research.md R-03・R-14、SC-005、FR-022・FR-024・FR-025、C-014）。
// 画面（Worker の応答）にも、静的ファイル（public/_headers）にも、5つのセキュリティヘッダーが付く（Permissions-Policy は差分台帳 A-003）。
// HTML の画面には、要求ごとの nonce の付いた CSP も付く（A-003）。
import type { APIResponse, Page } from "@playwright/test";

import { expect, F1_PAGES, open, test } from "./fixtures";
import { loginViaNav, navMypageLink, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";

const SECURITY_HEADERS = {
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "x-frame-options": "SAMEORIGIN",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "geolocation=(self), camera=(), microphone=(), payment=(), usb=()",
} as const;

/** HTML の画面の CSP。nonce を除いた形を確かめ、nonce を返す */
function expectContentSecurityPolicy(response: APIResponse, what: string): string {
  const policy = response.headers()["content-security-policy"];
  expect(policy, `${what} の content-security-policy`).toBeDefined();
  const match = /^default-src 'self'; script-src 'nonce-([A-Za-z0-9+/]{22}==)' 'strict-dynamic' https: 'unsafe-eval' blob:; /.exec(policy!);
  expect(match, `${what} の script-src`).not.toBeNull();
  expect(policy).toContain("; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; ");
  expect(policy).toContain("; object-src 'none'; base-uri 'none'; form-action 'self' https://docs.google.com; frame-ancestors 'self'");
  expect(response.headers()["content-security-policy-report-only"], `${what} は強制だけ`).toBeUndefined();
  return match![1]!;
}

function expectSecurityHeaders(response: APIResponse, what: string) {
  const headers = response.headers();
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    expect(headers[name], `${what} の ${name}`).toBe(value);
  }
  // e2e の環境は staging ではないので noindex を付けない（S-04）
  expect(headers["x-robots-tag"], `${what} の x-robots-tag`).toBeUndefined();
}

test.describe("画面（Worker の応答）", () => {
  for (const page of F1_PAGES) {
    test(`${page.name}（${page.path}）`, async ({ request }) => {
      const response = await request.get(page.path);
      expect(response.status()).toBe(page.status);
      expectSecurityHeaders(response, page.path);
      // HTML の画面には CSP。すべての <script> と modulepreload に、ヘッダーと同じ nonce が付く
      const nonce = expectContentSecurityPolicy(response, page.path);
      const html = await response.text();
      const tags = [...html.matchAll(/<script\b[^>]*>|<link\b[^>]*rel="modulepreload"[^>]*>/g)].map((m) => m[0]);
      expect(tags.length).toBeGreaterThan(0);
      for (const tag of tags) expect(tag, `${page.path} の ${tag}`).toContain(`nonce="${nonce}"`);
    });
  }

  test("CSP の nonce は要求ごとに変わる", async ({ request }) => {
    const first = expectContentSecurityPolicy(await request.get("/"), "1回目");
    const second = expectContentSecurityPolicy(await request.get("/"), "2回目");
    expect(first).not.toBe(second);
  });

  // /__/auth/x と /__/auth/handler?apiKey=x は、F3 で中継の口ができ、E2E のビルドは合成の Firebase の設定が3つそろうので、
  // 中継先（.invalid）に届かず 502 になる。そのため、この一覧から外した（specs/003-auth-mypage の tasks.md T036。中継の応答のヘッダーは test/handler.test.ts で確かめる）
  for (const path of ["/no-such-page"]) {
    test(`存在しない URL（${path}）は 404 で、ヘッダーが付く`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBe(404);
      expectSecurityHeaders(response, path);
    });
  }

  // 他のオリジンからの GET・HEAD 以外の要求は、入口の CSRF の確かめ（workers/csrf.ts）が React Router より前に 403（素の文字 Forbidden）で拒む
  // （S-02。F1 では React Router の確かめが 400 で拒んでいた〈D-029〉）。そこにもセキュリティヘッダーが付く。
  // ルートの無い URL（POST /contact）でも、ルートを見る前に確かめるので 403
  for (const origin of ["https://evil.example", "x"]) {
    test(`他のオリジンからの POST（Origin: ${origin}）は 403 で、素の文字の本文とヘッダーが付く`, async ({ request }) => {
      const response = await request.post("/contact", { headers: { Origin: origin }, form: { a: "1" } });
      expect(response.status()).toBe(403);
      expect(response.headers()["content-type"]).toMatch(/^text\/plain/);
      expect(await response.text()).toBe("Forbidden");
      expectSecurityHeaders(response, `POST /contact（Origin: ${origin}）`);
      // HTML ではないので CSP は付けない
      expect(response.headers()["content-security-policy"]).toBeUndefined();
    });
  }
});

// ---- 他のオリジンからのログイン中の操作の拒否と、404 の口（S-02、R-14、quickstart.md の 4、tasks.md T076）----
// ログインはテスト用ログイン（E2E のビルドだけ。テストごとに一意の googleSub。E2E は並べて動き、同じ D1 を使う）。
// page.request はページの Cookie（__Host-session）を持つので、そのセッションのまま、他のオリジンのふりをして送れる

const FOREIGN_ORIGIN = "https://evil.example";
const LOGGED_IN_NAME = "合成のヘッダー検査の利用者";

async function logInWithNav(page: Page, googleSub: string): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name: LOGGED_IN_NAME });
  await open(page, "/", { locale: "ja" });
  await loginViaNav(page, "ja");
}

/** ログインしたまま /profile が 200 で、名前が変わっていない（Cookie を持つ page.request で確かめる） */
async function expectStillLoggedInWithSameName(page: Page): Promise<void> {
  const response = await page.request.get("/profile?locale=ja", { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(await response.text()).toContain(LOGGED_IN_NAME);
}

test.describe("他のオリジンからのログイン中の操作（403。ログインも名前も変わらない）", () => {
  test("名前の更新（POST /profile）は 403 で、名前は変わらず、ログインが続く", async ({ page }, testInfo) => {
    await logInWithNav(page, uniqueGoogleSub(testInfo));
    const response = await page.request.post("/profile?locale=ja", {
      headers: { Origin: FOREIGN_ORIGIN },
      form: { "user[name]": "乗っ取られた名前" },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(403);
    expect(await response.text()).toBe("Forbidden");
    expectSecurityHeaders(response, "POST /profile（他のオリジン）");
    await expectStillLoggedInWithSameName(page);
    expect(await (await page.request.get("/profile?locale=ja")).text()).not.toContain("乗っ取られた名前");
  });

  test("名前の更新（POST /profile.data）も 403 で、名前は変わらない", async ({ page }, testInfo) => {
    await logInWithNav(page, uniqueGoogleSub(testInfo));
    const response = await page.request.post("/profile.data?locale=ja", {
      headers: { Origin: FOREIGN_ORIGIN },
      form: { "user[name]": "乗っ取られた名前", inline: "1" },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(403);
    expectSecurityHeaders(response, "POST /profile.data（他のオリジン）");
    await expectStillLoggedInWithSameName(page);
  });

  test("ログアウト（POST /logout）は 403 で、ログインが続く", async ({ page }, testInfo) => {
    await logInWithNav(page, uniqueGoogleSub(testInfo));
    const response = await page.request.post("/logout?locale=ja", { headers: { Origin: FOREIGN_ORIGIN }, maxRedirects: 0 });
    expect(response.status()).toBe(403);
    expect(await response.text()).toBe("Forbidden");
    // Cookie を消す Set-Cookie は付かない
    expect((await response.headersArray()).filter((h) => h.name.toLowerCase() === "set-cookie")).toEqual([]);
    expectSecurityHeaders(response, "POST /logout（他のオリジン）");
    await expectStillLoggedInWithSameName(page);
    // 画面でもログイン中のまま（F9 から、ナビが「マイページ」で、ログアウトのボタンはマイページにある）
    await page.goto("/?locale=ja");
    await expect(navMypageLink(page, "ja")).toBeVisible();
    await page.goto("/profile?locale=ja");
    await expect(page.getByRole("main").getByRole("button", { name: "ログアウト" })).toBeVisible();
  });
});

test.describe("GET /logout と GET /auth/session は 404 のエラーページ", () => {
  for (const path of ["/logout", "/auth/session"]) {
    test(`GET ${path} は 404 の HTML のエラーページで、ヘッダーが付く`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBe(404);
      expect(response.headers()["content-type"]).toMatch(/^text\/html/);
      expect(await response.text()).toContain("ページが見つかりません");
      expectSecurityHeaders(response, `GET ${path}`);
    });
  }
});

const STATIC_FILES = [
  ["/images/top-1280.avif", "image/avif"],
  ["/images/top-1280.jpg", "image/jpeg"],
  ["/images/top-2560.avif", "image/avif"],
  ["/images/top-2560.jpg", "image/jpeg"],
  ["/images/beer.avif", "image/avif"],
  ["/images/beer.jpg", "image/jpeg"],
  ["/images/cheers.avif", "image/avif"],
  ["/images/cheers.jpg", "image/jpeg"],
  ["/images/ogp.png", "image/png"],
  ["/images/x-logo.svg", "image/svg+xml"],
  ["/images/web_dark_rd_na.svg", "image/svg+xml"],
  ["/favicon.ico", /^image\/(x-icon|vnd\.microsoft\.icon)$/],
  ["/apple-touch-icon.png", "image/png"],
  // ホーム画面に追加（F21。specs/021-pwa-install の FR-001、research.md R-01）
  ["/manifest.webmanifest", "application/manifest+json"],
  ["/icons/icon-192.png", "image/png"],
  ["/icons/icon-512.png", "image/png"],
  ["/icons/icon-maskable-512.png", "image/png"],
] as const;

test.describe("静的ファイル（public/_headers）", () => {
  for (const [path, contentType] of STATIC_FILES) {
    test(`${path} は 200 で中身があり、種類が正しく、ヘッダーが付く`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBe(200);
      expect((await response.body()).byteLength, "0バイトでない（C-014）").toBeGreaterThan(0);
      const type = response.headers()["content-type"]?.split(";")[0];
      if (typeof contentType === "string") expect(type).toBe(contentType);
      else expect(type).toMatch(contentType);
      expectSecurityHeaders(response, path);
      // 静的ファイルには CSP を付けない（nonce が使えない。静的な HTML は無い）
      expect(response.headers()["content-security-policy"]).toBeUndefined();
    });
  }

  test("画像の作り方の手順書（public/images/README.md）は配らない（public/.assetsignore）", async ({ request }) => {
    const response = await request.get("/images/README.md");
    expect(response.status()).toBe(404);
  });

  // 一覧の並びの種（random）と出す件数（shown）の付いた URL だけはクロールさせない。種は要求ごとに新しくなり、クローラーには URL が尽きず、
  // 開くたびに写真の部品（作るごとに課金）が読み込まれるため（Places UI Kit の回数を減らす案 A。2026-12-26 Nao）。canonical はもとから両方を除いている
  test("robots.txt は、種と件数の付いた一覧の URL のほかをすべて許可し、ヘッダーが付く", async ({ request }) => {
    const response = await request.get("/robots.txt");
    expect(response.status()).toBe(200);
    expect((await response.text()).trim()).toBe("User-agent: *\nAllow: /\nDisallow: /*random=\nDisallow: /*shown=");
    expectSecurityHeaders(response, "/robots.txt");
  });

  test("ビルドが作る /assets/ の JS と CSS にもヘッダーが付く", async ({ request }) => {
    const html = await (await request.get("/")).text();
    const assets = [...html.matchAll(/(?:href|src)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]!);
    expect(assets.some((path) => path.endsWith(".js")), "JS がある").toBe(true);
    expect(assets.some((path) => path.endsWith(".css")), "CSS がある").toBe(true);
    for (const path of new Set(assets)) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      expectSecurityHeaders(response, path);
    }
  });
});
