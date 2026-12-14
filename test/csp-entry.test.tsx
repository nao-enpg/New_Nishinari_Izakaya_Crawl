// HTML の画面の CSP と nonce（差分台帳 A-003、app/entry.server.tsx、app/lib/csp-nonce.tsx）。
// 本物の entry.server と root（Layout・App）を、合成の build（test/session-middleware.test.ts と同じ形）で描く。
// root の middleware と loader だけ合成のものに替える（D1 とセッションを使わない。測定 ID は合成の値）。
// APP_ENV は手元（local）に固定されるので、getAppEnv だけ差し替えて4つの環境を試す。
import { createRequestHandler, type ServerBuild } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppEnv } from "../app/lib/env.server";

const appEnvState: { value: AppEnv } = { value: "production" };
vi.mock(import("../app/lib/env.server"), async (importOriginal) => ({
  ...(await importOriginal()),
  getAppEnv: () => appEnvState.value,
}));

const entry = await import("../app/entry.server");
const root = await import("../app/root");

afterEach(() => {
  appEnvState.value = "production";
});

const GA_ID = "G-SYNTHETIC0";

function handler() {
  const build = {
    entry: { module: entry },
    routes: {
      root: {
        id: "root",
        path: "",
        module: {
          ...root,
          middleware: [],
          loader: ({ request }: { request: Request }) => ({
            origin: new URL(request.url).origin,
            gaMeasurementId: GA_ID,
            flash: null,
            isLoggedIn: false,
            firebase: null,
          }),
        },
      },
      "routes/home": { id: "routes/home", parentId: "root", index: true, module: { default: () => <main>合成の画面</main> } },
    },
    assets: {
      routes: {
        root: { id: "root", path: "", module: "/assets/root.js", imports: ["/assets/chunk.js"], hasLoader: true, hasAction: false, hasClientLoader: false, hasClientAction: false, hasErrorBoundary: true },
        "routes/home": { id: "routes/home", parentId: "root", index: true, module: "/assets/home.js", imports: [], hasLoader: false, hasAction: false, hasClientLoader: false, hasClientAction: false, hasErrorBoundary: false },
      },
      entry: { imports: ["/assets/entry-chunk.js"], module: "/assets/entry.client.js" },
      url: "/assets/manifest.js",
      version: "synthetic",
    },
    publicPath: "/",
    assetsBuildDirectory: "",
    future: {},
    ssr: true,
    isSpaMode: false,
    prerender: [],
    routeDiscovery: { mode: "lazy", manifestPath: "/__manifest" },
  };
  return createRequestHandler(build as unknown as ServerBuild, "production");
}

/** CSP の script-src の nonce */
function policyNonce(policy: string): string {
  const match = /'nonce-([^']+)'/.exec(policy);
  expect(match, "script-src に nonce がある").not.toBeNull();
  return match![1]!;
}

/** HTML の中の <script> と modulepreload の <link> の開きタグ */
function scriptAndPreloadTags(html: string): string[] {
  return [...html.matchAll(/<script\b[^>]*>|<link\b[^>]*rel="modulepreload"[^>]*>/g)].map((m) => m[0]);
}

describe("HTML の画面の CSP と nonce", () => {
  it.each(["e2e", "staging", "production"] as const)("%s: CSP を付け、すべての <script> と modulepreload に同じ nonce を付ける", async (appEnv) => {
    appEnvState.value = appEnv;
    const response = await handler()(new Request("https://example.com/?locale=ja"));
    expect(response.status).toBe(200);
    const policy = response.headers.get("content-security-policy");
    expect(policy).not.toBeNull();
    const nonce = policyNonce(policy!);
    const html = await response.text();
    const tags = scriptAndPreloadTags(html);
    // フォントのスクリプト・gtag.js・gtag の設定・ScrollRestoration・水和のデータ・モジュールのスクリプト・modulepreload
    expect(tags.length).toBeGreaterThanOrEqual(6);
    expect(tags.some((tag) => tag.includes("googletagmanager.com/gtag/js"))).toBe(true);
    for (const tag of tags) expect(tag, tag).toContain(`nonce="${nonce}"`);
    expect(html).toContain("合成の画面");
  });

  it("nonce は要求ごとに変わる", async () => {
    const first = (await handler()(new Request("https://example.com/"))).headers.get("content-security-policy")!;
    const second = (await handler()(new Request("https://example.com/"))).headers.get("content-security-policy")!;
    expect(policyNonce(first)).not.toBe(policyNonce(second));
  });

  it("404 のエラーページにも付ける", async () => {
    const response = await handler()(new Request("https://example.com/no-such-page"));
    expect(response.status).toBe(404);
    const nonce = policyNonce(response.headers.get("content-security-policy")!);
    for (const tag of scriptAndPreloadTags(await response.text())) expect(tag, tag).toContain(`nonce="${nonce}"`);
  });

  it("HEAD の応答にも GET と同じく付ける", async () => {
    const response = await handler()(new Request("https://example.com/", { method: "HEAD" }));
    expect(response.headers.get("content-security-policy")).toContain("'strict-dynamic'");
  });

  it("手元（local）は付けない", async () => {
    appEnvState.value = "local";
    const response = await handler()(new Request("https://example.com/"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toBeNull();
  });

  it("画面のデータの要求（.data）には付けない（HTML ではない）", async () => {
    const response = await handler()(new Request("https://example.com/_root.data"));
    expect(response.headers.get("content-security-policy")).toBeNull();
  });
});
