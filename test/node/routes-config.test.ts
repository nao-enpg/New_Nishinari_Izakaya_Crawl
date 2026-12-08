// 経路の一覧（app/routes.ts）の約束（specs/003-auth-mypage の contracts/test-login.md の「テスト用ログインの口」、research.md R-21、FR-028、tasks.md T041）。
// テスト用ログインの経路 __e2e/login は、ビルドの時に CLOUDFLARE_ENV が e2e のときだけ、経路の一覧に入る。staging・production・無しでは入らない。
// 環境の変数を変えて、app/routes.ts を読み直す（経路の一覧は、読み込むときに決まる）。

import type { RouteConfigEntry } from "@react-router/dev/routes";
import { afterEach, describe, expect, it, vi } from "vitest";

async function loadRoutes(cloudflareEnv: string | undefined): Promise<RouteConfigEntry[]> {
  vi.resetModules();
  if (cloudflareEnv === undefined) vi.stubEnv("CLOUDFLARE_ENV", "");
  else vi.stubEnv("CLOUDFLARE_ENV", cloudflareEnv);
  if (cloudflareEnv === undefined) delete process.env.CLOUDFLARE_ENV;
  const mod = (await import("../../app/routes.ts")) as { default: RouteConfigEntry[] | Promise<RouteConfigEntry[]> };
  return await mod.default;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("経路の一覧の __e2e/login", () => {
  it("CLOUDFLARE_ENV が e2e のときだけ含む（routes/e2e-login.ts の経路）", async () => {
    const routes = await loadRoutes("e2e");
    const entry = routes.find((r) => r.path === "__e2e/login");
    expect(entry).toBeDefined();
    expect(entry?.file).toBe("routes/e2e-login.ts");
  });

  it.each(["staging", "production", "local", ""])("CLOUDFLARE_ENV が %j のときは含まない", async (value) => {
    const routes = await loadRoutes(value);
    expect(routes.map((r) => r.path)).not.toContain("__e2e/login");
  });

  it("CLOUDFLARE_ENV が無いときは含まない", async () => {
    const routes = await loadRoutes(undefined);
    expect(routes.map((r) => r.path)).not.toContain("__e2e/login");
  });

  it("どの環境でも、ほかの経路（トップ・問い合わせ・404 の受け皿）は変わらない", async () => {
    const withLogin = (await loadRoutes("e2e")).map((r) => r.path).filter((p) => p !== "__e2e/login");
    const without = (await loadRoutes("production")).map((r) => r.path);
    expect(withLogin).toEqual(without);
    expect(without).toContain("contact");
    expect(without.at(-1)).toBe("*");
  });

  it("e2e でも、最後の経路は * のまま（404 の受け皿より前に足す）", async () => {
    const routes = await loadRoutes("e2e");
    expect(routes.at(-1)?.path).toBe("*");
  });
});

describe("経路の一覧の izakayas（F4。specs/004-izakaya の contracts/http.md の R05、tasks.md T027）", () => {
  it.each(["e2e", "staging", "production", "local"])("CLOUDFLARE_ENV が %j のとき、izakayas は routes/izakayas.tsx で、caseSensitive", async (value) => {
    const routes = await loadRoutes(value);
    const entry = routes.find((r) => r.path === "izakayas");
    expect(entry).toBeDefined();
    expect(entry?.file).toBe("routes/izakayas.tsx");
    expect(entry?.caseSensitive).toBe(true);
  });

  it("404 の受け皿（*）より前にある", async () => {
    const paths = (await loadRoutes("production")).map((r) => r.path);
    expect(paths.indexOf("izakayas")).toBeGreaterThanOrEqual(0);
    expect(paths.indexOf("izakayas")).toBeLessThan(paths.indexOf("*"));
  });
});

describe("経路の一覧の izakayas/:id（F4。specs/004-izakaya の contracts/http.md の R06、tasks.md T034・T038）", () => {
  it.each(["e2e", "staging", "production", "local"])(
    "CLOUDFLARE_ENV が %j のとき、izakayas/:id は routes/izakaya.tsx で、caseSensitive",
    async (value) => {
      const routes = await loadRoutes(value);
      const entry = routes.find((r) => r.path === "izakayas/:id");
      expect(entry).toBeDefined();
      expect(entry?.file).toBe("routes/izakaya.tsx");
      expect(entry?.caseSensitive).toBe(true);
    },
  );

  it("404 の受け皿（*）より前にある。izakayas（一覧）とは別の経路", async () => {
    const paths = (await loadRoutes("production")).map((r) => r.path);
    expect(paths.indexOf("izakayas/:id")).toBeGreaterThanOrEqual(0);
    expect(paths.indexOf("izakayas/:id")).toBeLessThan(paths.indexOf("*"));
    expect(paths).toContain("izakayas");
  });

  it("/izakayas/favorites の経路は作らない（:id の形の確かめで 404。D-X02）", async () => {
    const paths = (await loadRoutes("production")).map((r) => r.path);
    expect(paths).not.toContain("izakayas/favorites");
  });
});

describe("経路の一覧の favorites・favorites/:id（F4。specs/004-izakaya の contracts/http.md の R08・R09、research.md R-09、tasks.md T043）", () => {
  it.each(["e2e", "staging", "production", "local"])(
    "CLOUDFLARE_ENV が %j のとき、favorites は routes/favorites.tsx、favorites/:id は routes/favorite.tsx で、どちらも caseSensitive",
    async (value) => {
      const routes = await loadRoutes(value);
      const add = routes.find((r) => r.path === "favorites");
      expect(add).toBeDefined();
      expect(add?.file).toBe("routes/favorites.tsx");
      expect(add?.caseSensitive).toBe(true);
      const remove = routes.find((r) => r.path === "favorites/:id");
      expect(remove).toBeDefined();
      expect(remove?.file).toBe("routes/favorite.tsx");
      expect(remove?.caseSensitive).toBe(true);
    },
  );

  it("404 の受け皿（*）より前にある。izakayas の経路とは別", async () => {
    const paths = (await loadRoutes("production")).map((r) => r.path);
    expect(paths.indexOf("favorites")).toBeGreaterThanOrEqual(0);
    expect(paths.indexOf("favorites")).toBeLessThan(paths.indexOf("*"));
    expect(paths.indexOf("favorites/:id")).toBeGreaterThanOrEqual(0);
    expect(paths.indexOf("favorites/:id")).toBeLessThan(paths.indexOf("*"));
    expect(paths).toContain("izakayas");
  });
});
