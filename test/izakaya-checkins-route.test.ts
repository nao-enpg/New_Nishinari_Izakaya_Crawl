// チェックインの口のテスト（app/routes/izakaya-checkins.tsx。specs/024-izakaya-checkins の contracts/http.md の 0・1、research.md R-03・R-04、
// FR-003〜FR-008・FR-014・FR-022、tasks.md T012）。ローカルの D1（合成データ。モックにしない）で確かめる。
// action・loader を直接呼ぶ。ログイン中かどうかは、root の middleware が入れる userContext で決まる（test/favorites-route.test.ts に倣う）。
// 口は今の時刻を自分で取るので、合成データも今の時刻で入れる（座標の取得日時は入れた時刻から決まる）。
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import { CHECKIN_DAILY_LIMIT, visitDayJst } from "../app/lib/checkins/rules";
import { toDbDateTime } from "../app/lib/db-datetime";
import * as checkinsRoute from "../app/routes/izakaya-checkins";
import { buildSeedStatements } from "../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";

const ORIGIN = "https://example.com";
const USER: SessionUser = { id: 1, name: "合成ユーザー1" };
const OTHER: SessionUser = { id: 2, name: "合成ユーザー2" };

/** 座標の新しい載せている店・座標の無い店・座標の古い店・非表示の店・無い店（合成データ） */
const FRESH = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null && e.location?.age === "fresh").map((e) => e.izakayaId);
const SHOP = FRESH[0]!;
const OTHER_SHOP = FRESH[1]!;
const NO_LOCATION_SHOP = SYNTHETIC_SEED_EXTRAS.find((e) => !e.hidden && e.placeId !== null && e.location === null)!.izakayaId;
const EXPIRED_SHOP = SYNTHETIC_SEED_EXTRAS.find((e) => !e.hidden && e.placeId !== null && e.location?.age === "over30")!.izakayaId;
const HIDDEN_SHOP = SYNTHETIC_SEED_EXTRAS.find((e) => e.hidden && e.placeId !== null)!.izakayaId;
const MISSING_SHOP = 999_999;

const TABLES = [
  "izakaya_checkins",
  "izakaya_reviews",
  "sessions",
  "favorites",
  "plan_items",
  "izakaya_tags",
  "plans",
  "users",
  "izakayas",
  "tags",
  "db_meta",
  "sqlite_sequence",
];

beforeEach(async () => {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  await env.DB.batch(buildSeedStatements(new Date()).map((s) => env.DB.prepare(s)));
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  // ほかのファイルのテストが users・izakayas を消せるように、チェックインの行を残さない
  await env.DB.prepare(`DELETE FROM izakaya_checkins`).run();
});

type CheckinRow = { izakaya_id: number; user_id: number; visit_day: string };

async function rows(): Promise<CheckinRow[]> {
  return (await env.DB.prepare(`SELECT izakaya_id, user_id, visit_day FROM izakaya_checkins ORDER BY id`).all<CheckinRow>()).results;
}

function contextWith(user: SessionUser | null): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  return context;
}

type Outcome = { kind: "returned"; value: unknown } | { kind: "thrown"; value: unknown };

async function runAction(request: Request, user: SessionUser | null): Promise<Outcome> {
  try {
    const value = await (checkinsRoute.action as (args: unknown) => unknown)({ request, context: contextWith(user), params: {} });
    return { kind: "returned", value };
  } catch (thrown) {
    return { kind: "thrown", value: thrown };
  }
}

/** チェックインの要求（POST /izakaya_checkins?locale=ja、本文はフォーム） */
function checkinRequest(
  body: Record<string, string> | string | null = { izakaya_id: String(SHOP), inline: "1" },
  { query = "?locale=ja", method = "POST", headers = {} as Record<string, string> } = {},
): Request {
  const init: RequestInit = { method, headers };
  if (method !== "GET" && method !== "HEAD" && body !== null) init.body = typeof body === "string" ? body : new URLSearchParams(body);
  return new Request(`${ORIGIN}/izakaya_checkins${query}`, init);
}

function thrownStatus(outcome: Outcome): number {
  expect(outcome.kind).toBe("thrown");
  expect(outcome.value).toBeInstanceOf(Response);
  return (outcome.value as Response).status;
}

/** `data()` の戻り値（DataWithResponseInit）から、本体と状態コードを取り出す。投げずに返したことも確かめる */
function dataResult(outcome: Outcome): { body: unknown; status: number } {
  expect(outcome.kind).toBe("returned");
  const value = outcome.value as { type?: string; data: unknown; init: ResponseInit | null };
  expect(value.type).toBe("DataWithResponseInit");
  return { body: value.data, status: value.init?.status ?? 200 };
}

/** 今日（朝5時区切り）の上限の分の行を入れる（合成データの店では足りないので、非表示の店を足す。番号は 900001 から） */
async function fillToLimit(userId: number): Promise<void> {
  const at = toDbDateTime(new Date());
  const day = visitDayJst(new Date());
  const ids = Array.from({ length: CHECKIN_DAILY_LIMIT }, (_, i) => 900_001 + i);
  await env.DB.batch([
    ...ids.map((id) =>
      env.DB.prepare(`INSERT INTO izakayas (id, name, sort_order, hidden, created_at, updated_at) VALUES (?1, ?2, ?1, 1, ?3, ?3)`).bind(
        id,
        `合成の上限用の店${id}`,
        at,
      ),
    ),
    ...ids.map((id) =>
      env.DB.prepare(`INSERT INTO izakaya_checkins (izakaya_id, user_id, visit_day, created_at) VALUES (?1, ?2, ?3, ?4)`).bind(id, userId, day, at),
    ),
  ]);
}

describe("loader（GET・HEAD は、いつも 404 を投げる。画面の経路）", () => {
  it("loader は 404 を投げる", () => {
    let thrown: unknown;
    try {
      (checkinsRoute.loader as () => unknown)();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(404);
  });

  it("部品は何も描かない", () => {
    expect(checkinsRoute.default()).toBeNull();
  });
});

describe("確かめる順（contracts/http.md の 1）", () => {
  it.each(["PUT", "PATCH", "DELETE"])("POST でない方法（%s）は 404。未ログインでも 404 で、行を作らない", async (method) => {
    expect(thrownStatus(await runAction(checkinRequest(undefined, { method }), null))).toBe(404);
    expect(thrownStatus(await runAction(checkinRequest(undefined, { method }), USER))).toBe(404);
    expect(await rows()).toHaveLength(0);
  });

  it("inline=1 が無ければ 400（ログインの確かめより前。未ログインでも 400 で、行を作らない）", async () => {
    expect(thrownStatus(await runAction(checkinRequest({ izakaya_id: String(SHOP) }), null))).toBe(400);
    expect(thrownStatus(await runAction(checkinRequest({ izakaya_id: String(SHOP), inline: "0" }), USER))).toBe(400);
    expect(thrownStatus(await runAction(checkinRequest(null), USER))).toBe(400);
    expect(await rows()).toHaveLength(0);
  });

  it("未ログインは 401 の { ok: false, error: \"unauthenticated\" }（ログインの画面へ移さない）", async () => {
    expect(dataResult(await runAction(checkinRequest(), null))).toStrictEqual({ body: { ok: false, error: "unauthenticated" }, status: 401 });
    expect(await rows()).toHaveLength(0);
  });

  it.each(["", "0", "01", "1x", "-1", "1234567890", "abc"])("番号の形が違う（%j）と 404 の not_found", async (id) => {
    expect(dataResult(await runAction(checkinRequest({ izakaya_id: id, inline: "1" }), USER))).toStrictEqual({
      body: { ok: false, error: "not_found" },
      status: 404,
    });
  });

  it("本文に番号が無いと 404 の not_found。クエリの izakaya_id は読まない（本文だけ）", async () => {
    const outcome = await runAction(checkinRequest({ inline: "1" }, { query: `?locale=ja&izakaya_id=${SHOP}` }), USER);
    expect(dataResult(outcome)).toStrictEqual({ body: { ok: false, error: "not_found" }, status: 404 });
    expect(await rows()).toHaveLength(0);
  });

  it("本文の lat・lng・user_id・visit_day は読まない（行の持ち主はセッションのユーザー、日付は朝5時区切りの今日）", async () => {
    const body = { izakaya_id: String(SHOP), inline: "1", lat: "0", lng: "0", user_id: "2", visit_day: "2000-01-01" };
    expect(dataResult(await runAction(checkinRequest(body), USER)).status).toBe(200);
    expect(await rows()).toStrictEqual([{ izakaya_id: SHOP, user_id: USER.id, visit_day: visitDayJst(new Date()) }]);
  });

  it("上限（1,024 バイト）を超える本文は、値が無いものとして扱う（400）", async () => {
    const body = `izakaya_id=${SHOP}&inline=1&pad=${"x".repeat(2000)}`;
    const request = checkinRequest(body, { headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    expect(thrownStatus(await runAction(request, USER))).toBe(400);
    expect(await rows()).toHaveLength(0);
  });

  it("フォームでない本文も、値が無いものとして扱う（400）", async () => {
    const request = checkinRequest(JSON.stringify({ izakaya_id: SHOP, inline: "1" }), { headers: { "Content-Type": "application/json" } });
    expect(thrownStatus(await runAction(request, USER))).toBe(400);
  });
});

describe("応答（contracts/http.md の 1。欄の名前を固定する）", () => {
  it("作った: 200 の { ok: true, status: \"created\", visits: { count, lastDay } }（チェックインの番号・作った日時・座標が無い）", async () => {
    const result = dataResult(await runAction(checkinRequest(), USER));
    expect(result).toStrictEqual({ body: { ok: true, status: "created", visits: { count: 1, lastDay: visitDayJst(new Date()) } }, status: 200 });
  });

  it("その日もう済み: 200 の already。回数は1回目と同じで、行は増えない", async () => {
    await runAction(checkinRequest(), USER);
    const result = dataResult(await runAction(checkinRequest(), USER));
    expect(result).toStrictEqual({ body: { ok: true, status: "already", visits: { count: 1, lastDay: visitDayJst(new Date()) } }, status: 200 });
    expect(await rows()).toHaveLength(1);
  });

  it("ほかの人が済ませた店でも、本人は作れる（行の持ち主は本人だけ）", async () => {
    await runAction(checkinRequest(), OTHER);
    expect((dataResult(await runAction(checkinRequest(), USER)).body as { status: string }).status).toBe("created");
  });

  it.each([
    ["非表示の店", HIDDEN_SHOP],
    ["無い店", MISSING_SHOP],
  ])("%s は 404 の not_found", async (_name, id) => {
    expect(dataResult(await runAction(checkinRequest({ izakaya_id: String(id), inline: "1" }), USER))).toStrictEqual({
      body: { ok: false, error: "not_found" },
      status: 404,
    });
  });

  it.each([
    ["座標の無い店", NO_LOCATION_SHOP],
    ["座標が 30 日を過ぎた店", EXPIRED_SHOP],
  ])("%s は 409 の no_location", async (_name, id) => {
    expect(dataResult(await runAction(checkinRequest({ izakaya_id: String(id), inline: "1" }), USER))).toStrictEqual({
      body: { ok: false, error: "no_location" },
      status: 409,
    });
    expect(await rows()).toHaveLength(0);
  });

  it("その日の上限は 429 の limited（行を作らない）", async () => {
    await fillToLimit(USER.id);
    expect(dataResult(await runAction(checkinRequest({ izakaya_id: String(OTHER_SHOP), inline: "1" }), USER))).toStrictEqual({
      body: { ok: false, error: "limited" },
      status: 429,
    });
    expect((await rows()).filter((r) => r.izakaya_id === OTHER_SHOP)).toHaveLength(0);
  });

  it("応答に Set-Cookie（flash）を使わず、303 も返さない", async () => {
    const outcome = await runAction(checkinRequest(), USER);
    const value = outcome.value as { init: ResponseInit | null };
    expect(new Headers(value.init?.headers).get("Set-Cookie")).toBeNull();
  });
});

describe("ログ（FR-022）", () => {
  it("作った・済み・断られた・D1 の失敗のどの要求でも、console に店の番号・ユーザーの番号・日付の行が出ない", async () => {
    const lines: string[] = [];
    for (const name of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, name).mockImplementation((...args: unknown[]) => {
        lines.push(args.map((a) => (a instanceof Error ? `${a.message} ${a.stack ?? ""}` : String(a))).join(" "));
      });
    }
    await runAction(checkinRequest(), USER);
    await runAction(checkinRequest(), USER);
    await runAction(checkinRequest({ izakaya_id: String(NO_LOCATION_SHOP), inline: "1" }), USER);
    await runAction(checkinRequest({ izakaya_id: String(MISSING_SHOP), inline: "1" }), USER);
    await runAction(checkinRequest(), null);
    // D1 の失敗は捕まえずに投げる（エラーの文に番号・日付が入らない。値は bind で渡す）
    vi.spyOn(env.DB, "batch").mockImplementationOnce(() => {
      throw new Error("D1_ERROR: 合成の失敗");
    });
    const failed = await runAction(checkinRequest({ izakaya_id: String(OTHER_SHOP), inline: "1" }), USER);
    expect(failed.kind).toBe("thrown");
    expect(String((failed.value as Error).message)).not.toContain(String(OTHER_SHOP));
    const all = lines.join("\n");
    expect(all).not.toContain(visitDayJst(new Date()));
    expect(all).not.toMatch(new RegExp(`\\b(${SHOP}|${OTHER_SHOP}|${NO_LOCATION_SHOP}|${MISSING_SHOP})\\b`));
    expect(all).not.toContain("izakaya_id");
    expect(all).not.toContain("user_id");
  });
});
