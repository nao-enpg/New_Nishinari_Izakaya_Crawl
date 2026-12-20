// 詳細の経路のテスト（app/routes/izakaya.tsx の loader。specs/004-izakaya の contracts/http.md の R06・R07、research.md R-08・S-09、
// data-model.md の 4 `IzakayaDetailData`、tasks.md T034）。ローカルの D1（合成データ）で確かめる。
// loader を直接呼ぶ。Maps の設定は env を上書きして確かめる（手元の .dev.vars に MAPS_BROWSER_KEY があっても結果が変わらないように）。
import { env } from "cloudflare:workers";
import { RouterContextProvider, type ShouldRevalidateFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import { izakayaLinks } from "../app/lib/izakaya-links";
import { loader, shouldRevalidate } from "../app/routes/izakaya";
import { buildSeedStatements } from "../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";

const ORIGIN = "https://example.com";
const DATASET = SYNTHETIC_SEED_DATASET;

const UNLISTED_IDS = SYNTHETIC_SEED_EXTRAS.filter((e) => e.hidden || e.placeId === null).map((e) => e.izakayaId);
const WITH_DESCRIPTION = DATASET.izakayas.find((i) => i.description !== null && !UNLISTED_IDS.includes(i.id))!;
const placeIdOf = (id: number) => SYNTHETIC_SEED_EXTRAS.find((e) => e.izakayaId === id)!.placeId!;

const mutableEnv = env as unknown as Record<string, string | undefined>;
const MAPS_KEYS = ["MAPS_BROWSER_KEY", "MAPS_MAP_ID"] as const;
const originalMaps = Object.fromEntries(MAPS_KEYS.map((k) => [k, mutableEnv[k]]));

/** env の Maps の設定を上書きする（undefined なら消す）。afterEach で戻す */
function setMapsEnv(values: { MAPS_BROWSER_KEY?: string; MAPS_MAP_ID?: string }): void {
  for (const key of MAPS_KEYS) {
    const value = values[key];
    if (value === undefined) delete mutableEnv[key];
    else mutableEnv[key] = value;
  }
}

beforeEach(async () => {
  await env.DB.batch(
    ["sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch(buildSeedStatements(new Date()).map((s) => env.DB.prepare(s)));
  setMapsEnv({});
});

afterEach(() => {
  for (const key of MAPS_KEYS) {
    const value = originalMaps[key];
    if (value === undefined) delete mutableEnv[key];
    else mutableEnv[key] = value;
  }
});

type DetailData = Awaited<ReturnType<typeof loader>>;

const USER_1: SessionUser = { id: 1, name: "合成ユーザー1" };

async function run(id: string | undefined, user: SessionUser | null = null, query = "?locale=ja"): Promise<DetailData> {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  const args = {
    request: new Request(`${ORIGIN}/izakayas/${id ?? ""}${query}`),
    context,
    params: id === undefined ? {} : { id },
  };
  return await (loader as (args: unknown) => Promise<DetailData>)(args);
}

/** loader が投げた Response の状態コード（投げなければ null） */
async function thrownStatus(id: string | undefined): Promise<number | null> {
  try {
    await run(id);
    return null;
  } catch (error) {
    if (error instanceof Response) return error.status;
    throw error;
  }
}

describe("誤った番号・載せていない店は 404 を投げる（R06・R07、S-09）", () => {
  it.each(["0", "01", "1-x", "favorites", "1234567890", "abc", "-1", "1.5", " 1", "1 ", "１", "1e3", ""])(
    ":id が %j なら 404",
    async (id) => {
      expect(await thrownStatus(id)).toBe(404);
    },
  );

  it(":id が無いときも 404", async () => {
    expect(await thrownStatus(undefined)).toBe(404);
  });

  it("無い番号（形は正しい）は 404", async () => {
    expect(await thrownStatus("999999")).toBe(404);
  });

  it("載せていない店（非表示・place_id の無い店）は 404。無い番号と同じ応答", async () => {
    expect(UNLISTED_IDS.length).toBeGreaterThanOrEqual(2);
    for (const id of UNLISTED_IDS) expect(await thrownStatus(String(id))).toBe(404);
  });

  it("投げる Response は本文が空（エラーページは root の ErrorBoundary が出す）で、404 の理由を漏らさない", async () => {
    const thrown = await run("999999").catch((e: unknown) => e as Response);
    expect(thrown).toBeInstanceOf(Response);
    expect(await (thrown as Response).text()).toBe("");
  });
});

describe("loader の値（IzakayaDetailData）", () => {
  it("shop・links・maps・isLoggedIn・plans だけを返す", async () => {
    const result = await run(String(WITH_DESCRIPTION.id));
    expect(Object.keys(result).sort()).toEqual(["isLoggedIn", "links", "maps", "plans", "shop"]);
    expect(Object.keys(result.shop).sort()).toEqual(["description", "id", "name", "placeId", "tags"]);
  });

  it("shop は自前の店名・place_id・タグ・紹介文", async () => {
    const result = await run(String(WITH_DESCRIPTION.id));
    expect(result.shop.id).toBe(WITH_DESCRIPTION.id);
    expect(result.shop.name).toBe(WITH_DESCRIPTION.name);
    expect(result.shop.placeId).toBe(placeIdOf(WITH_DESCRIPTION.id));
    expect(result.shop.description).toBe(WITH_DESCRIPTION.description);
    expect(result.shop.tags.length).toBeGreaterThan(0);
  });

  it("links は izakayaLinks(shop) の値", async () => {
    const result = await run(String(WITH_DESCRIPTION.id));
    expect(result.links).toEqual(izakayaLinks({ name: WITH_DESCRIPTION.name, placeId: placeIdOf(WITH_DESCRIPTION.id) }));
  });

  it("秘密・ユーザーの番号・座標・Google アカウントの ID は返さない", async () => {
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-maps-key", MAPS_MAP_ID: "synthetic-map-id" });
    const json = JSON.stringify(await run(String(WITH_DESCRIPTION.id)));
    expect(json).not.toContain("synthetic-user");
    expect(json).not.toContain("userId");
    expect(json).not.toContain("example.invalid");
    expect(json).not.toMatch(/"lat"|"lng"/);
    expect(json).not.toContain("synthetic-map-id");
  });

  it("先頭の 0 のない最大の桁（9 桁）の番号は形として受ける（店が無ければ 404）", async () => {
    expect(await thrownStatus("999999999")).toBe(404);
  });
});

describe("紹介文（空白だけなら無いものとして返す）", () => {
  const setDescription = (id: number, value: string | null) =>
    env.DB.prepare(`UPDATE "izakayas" SET "description" = ? WHERE "id" = ?`).bind(value, id).run();

  it("NULL は null", async () => {
    await setDescription(WITH_DESCRIPTION.id, null);
    expect((await run(String(WITH_DESCRIPTION.id))).shop.description).toBeNull();
  });

  it.each(["", " ", "   ", "\n", " \n\t \r\n ", "　"])("空白だけの %j は null", async (value) => {
    await setDescription(WITH_DESCRIPTION.id, value);
    expect((await run(String(WITH_DESCRIPTION.id))).shop.description).toBeNull();
  });

  it("文字のある紹介文は、改行も HTML の記号もそのまま返す（加工しない）", async () => {
    const raw = "一行目\n<b>二行目</b> & \"三行目\"";
    await setDescription(WITH_DESCRIPTION.id, raw);
    expect((await run(String(WITH_DESCRIPTION.id))).shop.description).toBe(raw);
  });
});

describe("loader の maps（env を上書きして確かめる）", () => {
  it("キーがあれば { browserKey } だけ。Map ID は返さない", async () => {
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-maps-key", MAPS_MAP_ID: "synthetic-map-id" });
    expect((await run(String(WITH_DESCRIPTION.id))).maps).toEqual({ browserKey: "synthetic-maps-key" });
  });

  it("キーが無ければ null（Map ID があっても）", async () => {
    setMapsEnv({ MAPS_MAP_ID: "synthetic-map-id" });
    expect((await run(String(WITH_DESCRIPTION.id))).maps).toBeNull();
    setMapsEnv({});
    expect((await run(String(WITH_DESCRIPTION.id))).maps).toBeNull();
  });

  it("maps 以外の値は、設定の有無で変わらない", async () => {
    const without = await run(String(WITH_DESCRIPTION.id));
    setMapsEnv({ MAPS_BROWSER_KEY: "synthetic-maps-key" });
    const withKey = await run(String(WITH_DESCRIPTION.id));
    const { maps: _a, ...restWithout } = without;
    const { maps: _b, ...restWith } = withKey;
    expect(restWith).toEqual(restWithout);
  });
});

describe("旅程表に追加の値（F15。specs/015-detail-add-to-plan の FR-007、research.md R-02）", () => {
  it("未ログイン: isLoggedIn は偽、plans は空の配列", async () => {
    const result = await run(String(WITH_DESCRIPTION.id));
    expect(result.isLoggedIn).toBe(false);
    expect(result.plans).toEqual([]);
  });

  it("ログイン中: plans は自分の旅程表の { id, name } だけ（作った日時の新しい順）。他人の旅程表・持ち主の番号は入らない", async () => {
    const result = await run(String(WITH_DESCRIPTION.id), USER_1);
    expect(result.isLoggedIn).toBe(true);
    // ユーザー1: 旅程表 1・3・6・7（作った日時は 7 > 6 > 3 > 1）。名前の無い旅程表 3 は name が null
    expect(result.plans.map((p) => p.id)).toEqual([7, 6, 3, 1]);
    for (const plan of result.plans) expect(Object.keys(plan).sort()).toEqual(["id", "name"]);
    expect(result.plans.find((p) => p.id === 3)!.name).toBeNull();
    const json = JSON.stringify(result.plans);
    expect(json).not.toContain("他人の公開");
    expect(json).not.toContain("合成の旅程表（非公開）");
    expect(json).not.toContain("user_id");
    expect(json).not.toContain("userId");
  });

  it("ログイン中でも旅程表が無ければ plans は空の配列", async () => {
    const result = await run(String(WITH_DESCRIPTION.id), { id: 3, name: "合成ユーザー3" });
    expect(result.isLoggedIn).toBe(true);
    expect(result.plans).toEqual([]);
  });

  it("要求の値で別のユーザーの旅程表を読ませない（user_id・plan_id のクエリは無視する）", async () => {
    expect((await run(String(WITH_DESCRIPTION.id), null, "?user_id=2&userId=2&plan_id=4")).plans).toEqual([]);
    expect((await run(String(WITH_DESCRIPTION.id), USER_1, "?user_id=2&userId=2")).plans.map((p) => p.id)).toEqual([7, 6, 3, 1]);
  });

  it("店・リンク・maps は、ログインの有無で変わらない", async () => {
    const anonymous = await run(String(WITH_DESCRIPTION.id));
    const loggedIn = await run(String(WITH_DESCRIPTION.id), USER_1);
    expect(loggedIn.shop).toEqual(anonymous.shop);
    expect(loggedIn.links).toEqual(anonymous.links);
    expect(loggedIn.maps).toEqual(anonymous.maps);
  });
});

describe("shouldRevalidate（F15 の FR-003）", () => {
  const base = (overrides: Partial<ShouldRevalidateFunctionArgs>): ShouldRevalidateFunctionArgs =>
    ({
      currentUrl: new URL(`${ORIGIN}/izakayas/1?locale=ja`),
      nextUrl: new URL(`${ORIGIN}/izakayas/1?locale=ja`),
      currentParams: { id: "1" },
      nextParams: { id: "1" },
      defaultShouldRevalidate: true,
      ...overrides,
    }) as ShouldRevalidateFunctionArgs;

  it("店の追加（POST /izakaya_plans）の後は呼び直さない", () => {
    expect(shouldRevalidate(base({ formMethod: "POST", formAction: "/izakaya_plans?locale=ja" }))).toBe(false);
    expect(shouldRevalidate(base({ formMethod: "POST", formAction: "/izakaya_plans" }))).toBe(false);
  });

  it("ほかの送信と移動は既定のまま", () => {
    expect(shouldRevalidate(base({ formMethod: "POST", formAction: "/favorites?locale=ja" }))).toBe(true);
    expect(shouldRevalidate(base({}))).toBe(true);
    expect(shouldRevalidate(base({ defaultShouldRevalidate: false }))).toBe(false);
  });
});
