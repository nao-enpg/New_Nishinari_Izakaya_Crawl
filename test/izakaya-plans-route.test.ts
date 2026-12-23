// 店の追加の経路のテスト（app/routes/izakaya-plans.tsx。specs/005-plans の contracts/http.md の R17・「店の追加」、research.md R-01・S-05・S-10、tasks.md T024）。
// ローカルの D1（合成データ）で確かめる。action・loader を直接呼ぶ。ログイン中かどうかは、root の middleware が入れる userContext で決まる（test/favorites-route.test.ts に倣う）。
// 旅程表 1: ユーザー1（店 3 件）、3: ユーザー1（店なし）、4: ユーザー2。店 8 は非表示、店 7 は place_id が無い。
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import { serializeFlash } from "../app/lib/flash.server";
import * as izakayaPlansRoute from "../app/routes/izakaya-plans";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";

const ORIGIN = "https://example.com";
const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const USER_1: SessionUser = { id: 1, name: "合成ユーザー1" };
const USER_2: SessionUser = { id: 2, name: "合成ユーザー2" };
const SUCCESS_COOKIE = serializeFlash({ type: "notice", key: "izakaya_plans_create_success" });
// F7（specs/007-error-notices の contracts/http.md の 4）: 失敗は赤（danger。S-03 の A）。旅程表を選んでいないときだけ、欄の下に出す別のキー（S-02 の A）
const FAILURE_COOKIE = serializeFlash({ type: "danger", key: "izakaya_plans_create_failure" });
const PLAN_REQUIRED_COOKIE = serializeFlash({ type: "alert", key: "izakaya_plans_plan_required" });

const OWN_PLAN = 3;
const OTHER_PLAN = 4;
const LISTED_SHOP = 2;
const HIDDEN_SHOP = 8;
const NO_PLACE_SHOP = 7;
const MISSING_SHOP = 9999;
const MISSING_PLAN = 9999;

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
});

type ItemRow = { id: number; plan_id: number; izakaya_id: number; position: number; created_at: string; updated_at: string };

async function items(): Promise<ItemRow[]> {
  return (await env.DB.prepare(`SELECT id, plan_id, izakaya_id, position, created_at, updated_at FROM plan_items ORDER BY id`).all<ItemRow>()).results;
}

function contextWith(user: SessionUser | null): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  return context;
}

type Outcome = { kind: "returned"; value: unknown } | { kind: "thrown"; value: unknown };
type Handler = (args: unknown) => unknown;

async function runAction(request: Request, user: SessionUser | null): Promise<Outcome> {
  try {
    return { kind: "returned", value: await (izakayaPlansRoute.action as Handler)({ request, context: contextWith(user), params: {} }) };
  } catch (thrown) {
    return { kind: "thrown", value: thrown };
  }
}

function addRequest(entries: [string, string][], { locale = "ja", method = "POST" }: { locale?: string; method?: string } = {}): Request {
  const params = new URLSearchParams();
  for (const [key, value] of entries) params.append(key, value);
  return new Request(`${ORIGIN}/izakaya_plans?locale=${locale}`, { method, body: method === "GET" ? undefined : params });
}

/** 正しい形の本文 */
function form(planId: string | number, izakayaId: string | number): [string, string][] {
  return [
    ["izakaya_plan[plan_id]", String(planId)],
    ["izakaya_plan[izakaya_id]", String(izakayaId)],
  ];
}

function thrownResponse(outcome: Outcome): Response {
  expect(outcome.kind).toBe("thrown");
  expect(outcome.value).toBeInstanceOf(Response);
  return outcome.value as Response;
}

function expectNotFound(outcome: Outcome): void {
  expect(thrownResponse(outcome).status).toBe(404);
}

/**
 * JavaScript が無いときの失敗とログインの戻り先（F15。specs/015-detail-add-to-plan の FR-010、research.md R-04）。
 * 本文の店の番号の形が合えばその店の詳細、合わなければ（欄が無いを含む）居酒屋一覧。店が載せているかは見ない
 */
function backTo(entries: [string, string][], locale = "ja"): string {
  const shop = entries.find(([key]) => key === "izakaya_plan[izakaya_id]")?.[1];
  return shop !== undefined && /^[1-9][0-9]{0,8}$/.test(shop) ? `/izakayas/${shop}?locale=${locale}` : `/izakayas?locale=${locale}`;
}

/** 303 で、移動先と Cookie の知らせを確かめる。redirect() は投げずに返す */
function expectRedirect(outcome: Outcome, location: string, cookie: string): void {
  expect(outcome.kind).toBe("returned");
  const response = outcome.value as Response;
  expect(response).toBeInstanceOf(Response);
  expect(response.status).toBe(303);
  expect(response.headers.get("Location")).toBe(location);
  expect(response.headers.getSetCookie()).toEqual([cookie]);
}

describe("loader（GET・HEAD は、いつも 404 を投げる。画面の経路）", () => {
  it("loader が 404 の Response を投げる（未ログインでもログイン中でも）", () => {
    for (const method of ["GET", "HEAD"]) {
      let thrown: unknown;
      try {
        (izakayaPlansRoute.loader as Handler)({ request: new Request(`${ORIGIN}/izakaya_plans`, { method }), context: contextWith(USER_1), params: {} });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(Response);
      expect((thrown as Response).status).toBe(404);
    }
  });

  it("部品は null を返す（描かれない）", () => {
    expect((izakayaPlansRoute.default as () => unknown)()).toBeNull();
  });
});

describe("action（R17。店の追加）", () => {
  it.each(["ja", "en"])("未ログイン: 302 で /login?locale=%s&return_to=<足そうとした店の詳細> へ（F15）。行が増えない", async (locale) => {
    const before = await items();
    const response = thrownResponse(await runAction(addRequest(form(OWN_PLAN, LISTED_SHOP), { locale }), null));
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(`/login?locale=${locale}&return_to=${encodeURIComponent(`/izakayas/${LISTED_SHOP}?locale=${locale}`)}`);
    expect(await items()).toEqual(before);
  });

  it("未ログインで店の番号の形が合わない・欄が無い: 戻り先は居酒屋一覧（F15）", async () => {
    for (const entries of [form(OWN_PLAN, "2x"), [["izakaya_plan[plan_id]", String(OWN_PLAN)]] as [string, string][]]) {
      const response = thrownResponse(await runAction(addRequest(entries), null));
      expect(response.headers.get("Location")).toBe(`/login?locale=ja&return_to=${encodeURIComponent("/izakayas?locale=ja")}`);
    }
  });

  it("戻り先の決まり（F15 の FR-010）: 形の合う店の番号ならその店の詳細。無い店・載せていない店も同じ形（存在を明かさない）", () => {
    expect(backTo(form(OWN_PLAN, LISTED_SHOP))).toBe(`/izakayas/${LISTED_SHOP}?locale=ja`);
    expect(backTo(form(OWN_PLAN, HIDDEN_SHOP), "en")).toBe(`/izakayas/${HIDDEN_SHOP}?locale=en`);
    expect(backTo(form(OWN_PLAN, "02"))).toBe("/izakayas?locale=ja");
    expect(backTo([])).toBe("/izakayas?locale=ja");
  });

  it.each(["GET", "PUT", "PATCH", "DELETE"])("%s は 404 を投げる（未ログインでもログイン中でも。ログインの確かめより前）。行が増えない", async (method) => {
    const before = await items();
    expectNotFound(await runAction(addRequest(form(OWN_PLAN, LISTED_SHOP), { method }), null));
    expectNotFound(await runAction(addRequest(form(OWN_PLAN, LISTED_SHOP), { method }), USER_1));
    expect(await items()).toEqual(before);
  });

  it("足せたら 303 で /plans/<旅程表の番号>?locale=<言語> へ。Cookie の知らせ（notice・izakaya_plans_create_success）。最後に入る", async () => {
    const before = await items();
    expectRedirect(await runAction(addRequest(form(OWN_PLAN, LISTED_SHOP)), USER_1), `/plans/${OWN_PLAN}?locale=ja`, SUCCESS_COOKIE);
    const after = await items();
    expect(after).toHaveLength(before.length + 1);
    expect(after.at(-1)).toMatchObject({ plan_id: OWN_PLAN, izakaya_id: LISTED_SHOP, position: 0 });
  });

  it("言語を保つ（locale=en なら /plans/<番号>?locale=en）。同じ店をもう一度足すと2件になる", async () => {
    expectRedirect(await runAction(addRequest(form(OWN_PLAN, LISTED_SHOP), { locale: "en" }), USER_1), `/plans/${OWN_PLAN}?locale=en`, SUCCESS_COOKIE);
    expectRedirect(await runAction(addRequest(form(OWN_PLAN, LISTED_SHOP), { locale: "en" }), USER_1), `/plans/${OWN_PLAN}?locale=en`, SUCCESS_COOKIE);
    const rows = (await items()).filter((r) => r.plan_id === OWN_PLAN);
    expect(rows.map((r) => [r.izakaya_id, r.position])).toEqual([
      [LISTED_SHOP, 0],
      [LISTED_SHOP, 1],
    ]);
  });

  it.each([
    ["選んでいない（空）", [["izakaya_plan[plan_id]", ""], ["izakaya_plan[izakaya_id]", String(LISTED_SHOP)]] as [string, string][]],
    ["旅程表の欄が無い", [["izakaya_plan[izakaya_id]", String(LISTED_SHOP)]] as [string, string][]],
    ["本文が空", [] as [string, string][]],
  ])(
    "旅程表を選んでいない（%s）: 同じ 303 <店の詳細か居酒屋一覧> と、欄の下に出す知らせ（alert・izakaya_plans_plan_required）。行が増えない",
    async (_name, entries) => {
      const before = await items();
      expectRedirect(await runAction(addRequest(entries), USER_1), backTo(entries), PLAN_REQUIRED_COOKIE);
      expectRedirect(await runAction(addRequest(entries, { locale: "en" }), USER_1), backTo(entries, "en"), PLAN_REQUIRED_COOKIE);
      expect(await items()).toEqual(before);
    },
  );

  it.each([
    ["店の欄が無い", [["izakaya_plan[plan_id]", String(OWN_PLAN)]] as [string, string][]],
    ["旅程表の番号の形が合わない（文字）", form("abc", LISTED_SHOP)],
    ["旅程表の番号の形が合わない（0）", form("0", LISTED_SHOP)],
    ["旅程表の番号の形が合わない（先頭の 0）", form("03", LISTED_SHOP)],
    ["旅程表の番号の形が合わない（10 桁）", form("1000000000", LISTED_SHOP)],
    ["店の番号の形が合わない", form(OWN_PLAN, "2x")],
    ["店の番号の形が合わない（負）", form(OWN_PLAN, "-2")],
    ["他人の旅程表", form(OTHER_PLAN, LISTED_SHOP)],
    ["無い旅程表", form(MISSING_PLAN, LISTED_SHOP)],
    ["無い店", form(OWN_PLAN, MISSING_SHOP)],
    ["非表示の店", form(OWN_PLAN, HIDDEN_SHOP)],
    ["place_id の無い店", form(OWN_PLAN, NO_PLACE_SHOP)],
  ])("足せない（%s）: どれも同じ 303 <店の詳細か居酒屋一覧> と知らせ（danger・izakaya_plans_create_failure。区別しない。FR-004）。行が増えない", async (_name, entries) => {
    const before = await items();
    expectRedirect(await runAction(addRequest(entries), USER_1), backTo(entries), FAILURE_COOKIE);
    expectRedirect(await runAction(addRequest(entries, { locale: "en" }), USER_1), backTo(entries, "en"), FAILURE_COOKIE);
    expect(await items()).toEqual(before);
  });

  it("本文が大きすぎる（1,024 バイトを超える）ときは、本文を読まないので旅程表の欄が無いのと同じ応答（plan_required）。行が増えない", async () => {
    const before = await items();
    const entries: [string, string][] = [...form(OWN_PLAN, LISTED_SHOP), ["izakaya_plan[note]", "x".repeat(2_000)]];
    expectRedirect(await runAction(addRequest(entries), USER_1), "/izakayas?locale=ja", PLAN_REQUIRED_COOKIE);
    expect(await items()).toEqual(before);
  });

  it("本文の user_id・izakaya_plan[user_id]・position・created_at などは読まない（持ち主はログイン中のユーザー）", async () => {
    // ユーザー2が、ユーザー1の持ち主の番号を本文に書いても、ユーザー1の旅程表には足せない
    const before = await items();
    expectRedirect(
      await runAction(addRequest([...form(OWN_PLAN, LISTED_SHOP), ["user_id", "1"], ["izakaya_plan[user_id]", "1"]]), USER_2),
      `/izakayas/${LISTED_SHOP}?locale=ja`,
      FAILURE_COOKIE,
    );
    expect(await items()).toEqual(before);

    // position・日時・番号を本文で指しても、最後・今の日時・新しい番号になる
    expectRedirect(
      await runAction(
        addRequest([
          ...form(OWN_PLAN, LISTED_SHOP),
          ["izakaya_plan[position]", "99"],
          ["position", "99"],
          ["izakaya_plan[id]", "1"],
          ["id", "1"],
          ["izakaya_plan[created_at]", "2000-01-01T00:00:00.000+00:00"],
        ]),
        USER_1,
      ),
      `/plans/${OWN_PLAN}?locale=ja`,
      SUCCESS_COOKIE,
    );
    const added = (await items()).at(-1)!;
    expect(added.position).toBe(0);
    expect(added.id).toBeGreaterThan(before.at(-1)!.id);
    expect(added.created_at).not.toBe("2000-01-01T00:00:00.000+00:00");
  });

  it("クエリの値（plan_id・izakaya_id）は読まない（本文の旅程表の欄が無いのと同じ応答）", async () => {
    const before = await items();
    const request = new Request(`${ORIGIN}/izakaya_plans?locale=ja&plan_id=${OWN_PLAN}&izakaya_id=${LISTED_SHOP}`, { method: "POST", body: new URLSearchParams() });
    expectRedirect(await runAction(request, USER_1), "/izakayas?locale=ja", PLAN_REQUIRED_COOKIE);
    expect(await items()).toEqual(before);
  });
});

/** `data()` の戻り値（React Router の DataWithResponseInit）から、本体と init を取り出す。投げずに返したことも確かめる（test/favorites-route.test.ts と同じ） */
function dataResult(outcome: Outcome): { data: unknown; status: number; setCookie: string | null } {
  expect(outcome.kind).toBe("returned");
  const value = outcome.value as { type?: string; data: unknown; init: ResponseInit | null };
  expect(value.type).toBe("DataWithResponseInit");
  const init = value.init ?? {};
  return { data: value.data, status: init.status ?? 200, setCookie: new Headers(init.headers).get("Set-Cookie") };
}

const INLINE: [string, string] = ["inline", "1"];

describe("action の画面を移らない送信（inline=1。specs/014-in-page-actions の research.md R-02）", () => {
  it("足せたら 200 の { ok: true, planId }。Cookie の知らせは付けない。最後に入る", async () => {
    const before = await items();
    const { data, status, setCookie } = dataResult(await runAction(addRequest([...form(OWN_PLAN, LISTED_SHOP), INLINE]), USER_1));
    expect(status).toBe(200);
    expect(data).toEqual({ ok: true, planId: OWN_PLAN });
    expect(setCookie).toBeNull();
    const after = await items();
    expect(after).toHaveLength(before.length + 1);
    expect(after.at(-1)).toMatchObject({ plan_id: OWN_PLAN, izakaya_id: LISTED_SHOP });
  });

  it("未ログイン: 401 の { ok: false, error: unauthenticated }（/login へ移さない）。行が増えない", async () => {
    const before = await items();
    const { data, status, setCookie } = dataResult(await runAction(addRequest([...form(OWN_PLAN, LISTED_SHOP), INLINE]), null));
    expect(status).toBe(401);
    expect(data).toEqual({ ok: false, error: "unauthenticated" });
    expect(setCookie).toBeNull();
    expect(await items()).toEqual(before);
  });

  it("旅程表を選んでいない・番号の形が合わない: 422 の { ok: false, error: validation }。行が増えない", async () => {
    const before = await items();
    for (const entries of [[["izakaya_plan[izakaya_id]", String(LISTED_SHOP)]], form("abc", LISTED_SHOP), form(OWN_PLAN, "0")] as [string, string][][]) {
      const { data, status, setCookie } = dataResult(await runAction(addRequest([...entries, INLINE]), USER_1));
      expect(status).toBe(422);
      expect(data).toEqual({ ok: false, error: "validation" });
      expect(setCookie).toBeNull();
    }
    expect(await items()).toEqual(before);
  });

  it.each([
    ["他人の旅程表", OTHER_PLAN, LISTED_SHOP],
    ["無い旅程表", MISSING_PLAN, LISTED_SHOP],
    ["無い店", OWN_PLAN, MISSING_SHOP],
    ["非表示の店", OWN_PLAN, HIDDEN_SHOP],
    ["place_id の無い店", OWN_PLAN, NO_PLACE_SHOP],
  ])("%s: 404 の { ok: false, error: not_found }（種類を分けない）。行が増えない", async (_label, planId, izakayaId) => {
    const before = await items();
    const { data, status, setCookie } = dataResult(await runAction(addRequest([...form(planId, izakayaId), INLINE]), USER_1));
    expect(status).toBe(404);
    expect(data).toEqual({ ok: false, error: "not_found" });
    expect(setCookie).toBeNull();
    expect(await items()).toEqual(before);
  });

  it("inline が 1 でない（0・空・ほかの値）ときは、今までどおり 303 と Cookie の知らせ", async () => {
    for (const value of ["0", "", "true"]) {
      expectRedirect(await runAction(addRequest([...form(OWN_PLAN, LISTED_SHOP), ["inline", value]]), USER_1), `/plans/${OWN_PLAN}?locale=ja`, SUCCESS_COOKIE);
    }
  });

  it("受けない方法は、inline=1 でも 404 を投げる（ログインの確かめより前）", async () => {
    expectNotFound(await runAction(addRequest([...form(OWN_PLAN, LISTED_SHOP), INLINE], { method: "PUT" }), null));
  });
});
