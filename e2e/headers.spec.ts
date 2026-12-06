// 応答のヘッダーと静的ファイル（specs/001-foundation/contracts/http.md、research.md R-03・R-14、SC-005、FR-022・FR-024・FR-025、C-014）。
// 画面（Worker の応答）にも、静的ファイル（public/_headers）にも、4つのセキュリティヘッダーが付く。
import type { APIResponse } from "@playwright/test";

import { expect, F1_PAGES, test } from "./fixtures";

const SECURITY_HEADERS = {
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "x-frame-options": "SAMEORIGIN",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
} as const;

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
    });
  }

  // /__/auth/x と /__/auth/handler?apiKey=x は、F3 で中継の口ができ、E2E のビルドは合成の Firebase の設定が3つそろうので、
  // 中継先（.invalid）に届かず 502 になる。そのため、この一覧から外した（specs/003-auth-mypage の tasks.md T036。中継の応答のヘッダーは test/handler.test.ts で確かめる）
  for (const path of ["/no-such-page"]) {
    test(`存在しない URL（${path}）は 404 で、ヘッダーが付く`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBe(404);
      expectSecurityHeaders(response, path);
    });
  }

  // React Router が、他のオリジンからの GET・HEAD 以外の要求を、画面に渡す前に 400 で拒む（D-029）。そこにもヘッダーが付く
  for (const origin of ["https://evil.example", "x"]) {
    test(`他のオリジンからの POST（Origin: ${origin}）は 400 で、ヘッダーが付く`, async ({ request }) => {
      const response = await request.post("/contact", { headers: { Origin: origin }, form: { a: "1" } });
      expect(response.status()).toBe(400);
      expectSecurityHeaders(response, `POST /contact（Origin: ${origin}）`);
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
    });
  }

  test("画像の作り方の手順書（public/images/README.md）は配らない（public/.assetsignore）", async ({ request }) => {
    const response = await request.get("/images/README.md");
    expect(response.status()).toBe(404);
  });

  test("robots.txt はすべてを許可し、ヘッダーが付く", async ({ request }) => {
    const response = await request.get("/robots.txt");
    expect(response.status()).toBe(200);
    expect((await response.text()).trim()).toBe("User-agent: *\nAllow: /");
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
