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

describe("経路の一覧の plans・plans/new・plans/:id（F5。specs/005-plans の contracts/http.md の R10〜R13、research.md R-01・S-10、tasks.md T015・T022）", () => {
  it.each(["e2e", "staging", "production", "local"])(
    "CLOUDFLARE_ENV が %j のとき、plans は routes/plans.tsx、plans/new は routes/plan-new.tsx、plans/:id は routes/plan.tsx で、どれも caseSensitive",
    async (value) => {
      const routes = await loadRoutes(value);
      for (const [path, file] of [
        ["plans", "routes/plans.tsx"],
        ["plans/new", "routes/plan-new.tsx"],
        ["plans/:id", "routes/plan.tsx"],
      ] as const) {
        const entry = routes.find((r) => r.path === path);
        expect(entry, path).toBeDefined();
        expect(entry?.file).toBe(file);
        expect(entry?.caseSensitive).toBe(true);
      }
    },
  );

  it("404 の受け皿（*）より前にある", async () => {
    const paths = (await loadRoutes("production")).map((r) => r.path);
    for (const path of ["plans", "plans/new", "plans/:id"]) {
      expect(paths.indexOf(path), path).toBeGreaterThanOrEqual(0);
      expect(paths.indexOf(path), path).toBeLessThan(paths.indexOf("*"));
    }
  });

  it("plans/new は plans/:id より先にある（/plans/new が詳細に当たらない）", async () => {
    const paths = (await loadRoutes("production")).map((r) => r.path);
    expect(paths.indexOf("plans/new")).toBeLessThan(paths.indexOf("plans/:id"));
  });

  it("経路の照合で、/plans/new は plans/new に当たり、/plans/1 は plans/:id に当たる", async () => {
    const { matchRoutes } = await import("react-router");
    const routes = (await loadRoutes("production")).map((r) => ({ path: r.path, id: r.file, caseSensitive: r.caseSensitive }));
    expect(matchRoutes(routes, "/plans/new")?.at(-1)?.route.id).toBe("routes/plan-new.tsx");
    expect(matchRoutes(routes, "/plans/1")?.at(-1)?.route.id).toBe("routes/plan.tsx");
    expect(matchRoutes(routes, "/plans")?.at(-1)?.route.id).toBe("routes/plans.tsx");
    // 大文字小文字を区別する（/Plans は 404 の受け皿）
    expect(matchRoutes(routes, "/Plans")?.at(-1)?.route.path).toBe("*");
  });
});

describe("経路の一覧の izakaya_plans（F5。specs/005-plans の contracts/http.md の R17、research.md R-01、tasks.md T024・T031）", () => {
  it.each(["e2e", "staging", "production", "local"])(
    "CLOUDFLARE_ENV が %j のとき、izakaya_plans は routes/izakaya-plans.tsx で、caseSensitive",
    async (value) => {
      const routes = await loadRoutes(value);
      const entry = routes.find((r) => r.path === "izakaya_plans");
      expect(entry).toBeDefined();
      expect(entry?.file).toBe("routes/izakaya-plans.tsx");
      expect(entry?.caseSensitive).toBe(true);
    },
  );

  it("404 の受け皿（*）より前にある。izakayas・plans の経路とは別", async () => {
    const paths = (await loadRoutes("production")).map((r) => r.path);
    expect(paths.indexOf("izakaya_plans")).toBeGreaterThanOrEqual(0);
    expect(paths.indexOf("izakaya_plans")).toBeLessThan(paths.indexOf("*"));
    expect(paths).toContain("izakayas");
    expect(paths).toContain("plans");
  });

  it("経路の照合で、/izakaya_plans は izakaya_plans に当たる（大文字小文字を区別する）", async () => {
    const { matchRoutes } = await import("react-router");
    const routes = (await loadRoutes("production")).map((r) => ({ path: r.path, id: r.file, caseSensitive: r.caseSensitive }));
    expect(matchRoutes(routes, "/izakaya_plans")?.at(-1)?.route.id).toBe("routes/izakaya-plans.tsx");
    expect(matchRoutes(routes, "/Izakaya_plans")?.at(-1)?.route.path).toBe("*");
  });
});

describe("経路の一覧の izakaya_plans/:id・izakaya_plans/:id/reorder（F5。specs/005-plans の contracts/http.md の R18・R19、research.md R-01、tasks.md T034・T040）", () => {
  it.each(["e2e", "staging", "production", "local"])(
    "CLOUDFLARE_ENV が %j のとき、izakaya_plans/:id は routes/izakaya-plan.tsx、izakaya_plans/:id/reorder は routes/izakaya-plan-reorder.tsx で、どちらも caseSensitive",
    async (value) => {
      const routes = await loadRoutes(value);
      for (const [path, file] of [
        ["izakaya_plans/:id", "routes/izakaya-plan.tsx"],
        ["izakaya_plans/:id/reorder", "routes/izakaya-plan-reorder.tsx"],
      ] as const) {
        const entry = routes.find((r) => r.path === path);
        expect(entry, path).toBeDefined();
        expect(entry?.file).toBe(file);
        expect(entry?.caseSensitive).toBe(true);
      }
    },
  );

  it("404 の受け皿（*）より前にある。izakaya_plans（追加）の経路とは別", async () => {
    const paths = (await loadRoutes("production")).map((r) => r.path);
    for (const path of ["izakaya_plans/:id", "izakaya_plans/:id/reorder"]) {
      expect(paths.indexOf(path), path).toBeGreaterThanOrEqual(0);
      expect(paths.indexOf(path), path).toBeLessThan(paths.indexOf("*"));
    }
    expect(paths).toContain("izakaya_plans");
  });

  it("経路の照合で、/izakaya_plans/5 は izakaya_plans/:id、/izakaya_plans/5/reorder は izakaya_plans/:id/reorder に当たる（大文字小文字を区別する）", async () => {
    const { matchRoutes } = await import("react-router");
    const routes = (await loadRoutes("production")).map((r) => ({ path: r.path, id: r.file, caseSensitive: r.caseSensitive }));
    expect(matchRoutes(routes, "/izakaya_plans/5")?.at(-1)?.route.id).toBe("routes/izakaya-plan.tsx");
    expect(matchRoutes(routes, "/izakaya_plans/5/reorder")?.at(-1)?.route.id).toBe("routes/izakaya-plan-reorder.tsx");
    expect(matchRoutes(routes, "/izakaya_plans")?.at(-1)?.route.id).toBe("routes/izakaya-plans.tsx");
    expect(matchRoutes(routes, "/Izakaya_plans/5")?.at(-1)?.route.path).toBe("*");
    expect(matchRoutes(routes, "/izakaya_plans/5/Reorder")?.at(-1)?.route.path).toBe("*");
  });
});

describe("経路の一覧の plans/:id/edit（F5。specs/005-plans の contracts/http.md の R14、research.md R-01、tasks.md T044）", () => {
  it.each(["e2e", "staging", "production", "local"])(
    "CLOUDFLARE_ENV が %j のとき、plans/:id/edit は routes/plan-edit.tsx で、caseSensitive",
    async (value) => {
      const entry = (await loadRoutes(value)).find((r) => r.path === "plans/:id/edit");
      expect(entry).toBeDefined();
      expect(entry?.file).toBe("routes/plan-edit.tsx");
      expect(entry?.caseSensitive).toBe(true);
    },
  );

  it("404 の受け皿（*）より前にある。plans・plans/new・plans/:id の経路とは別", async () => {
    const paths = (await loadRoutes("production")).map((r) => r.path);
    expect(paths.indexOf("plans/:id/edit")).toBeGreaterThanOrEqual(0);
    expect(paths.indexOf("plans/:id/edit")).toBeLessThan(paths.indexOf("*"));
    for (const path of ["plans", "plans/new", "plans/:id"]) expect(paths).toContain(path);
  });

  it("経路の照合で、/plans/1/edit は plans/:id/edit に当たる（大文字小文字を区別する）。/plans/new と /plans/1 は変わらない", async () => {
    const { matchRoutes } = await import("react-router");
    const routes = (await loadRoutes("production")).map((r) => ({ path: r.path, id: r.file, caseSensitive: r.caseSensitive }));
    expect(matchRoutes(routes, "/plans/1/edit")?.at(-1)?.route.id).toBe("routes/plan-edit.tsx");
    expect(matchRoutes(routes, "/plans/1/Edit")?.at(-1)?.route.path).toBe("*");
    expect(matchRoutes(routes, "/plans/new")?.at(-1)?.route.id).toBe("routes/plan-new.tsx");
    expect(matchRoutes(routes, "/plans/1")?.at(-1)?.route.id).toBe("routes/plan.tsx");
  });
});

describe("経路の一覧の plans/:id/favorites（お気に入りから追加。改善点の洗い出しの 10。差分台帳 A-011）", () => {
  it.each(["e2e", "staging", "production", "local"])("CLOUDFLARE_ENV が %j のとき、plans/:id/favorites は routes/plan-favorites.tsx で caseSensitive", async (value) => {
    const entry = (await loadRoutes(value)).find((r) => r.path === "plans/:id/favorites");
    expect(entry).toBeDefined();
    expect(entry?.file).toBe("routes/plan-favorites.tsx");
    expect(entry?.caseSensitive).toBe(true);
  });

  it("404 の受け皿（*）より前にあり、/plans/1/favorites は plans/:id/favorites に当たる（/plans/1 は詳細のまま）", async () => {
    const { matchRoutes } = await import("react-router");
    const entries = await loadRoutes("production");
    const paths = entries.map((r) => r.path);
    expect(paths.indexOf("plans/:id/favorites")).toBeLessThan(paths.indexOf("*"));
    const routes = entries.map((r) => ({ path: r.path, id: r.file, caseSensitive: r.caseSensitive }));
    expect(matchRoutes(routes, "/plans/1/favorites")?.at(-1)?.route.id).toBe("routes/plan-favorites.tsx");
    expect(matchRoutes(routes, "/plans/1")?.at(-1)?.route.id).toBe("routes/plan.tsx");
  });
});
