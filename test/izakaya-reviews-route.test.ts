// クチコミを書く口の経路のテスト（app/routes/izakaya-reviews.tsx。specs/023-izakaya-reviews の contracts/http.md の 0・1、data-model.md の 3.2・5・6、
// research.md R-04・R-05・R-06・R-14、S-01 の B、FR-009・FR-019、tasks.md T027）。test/izakaya-plans-route.test.ts の作りに倣う。
// ローカルの D1（合成データ）で確かめる。action・loader を直接呼ぶ。ログイン中かどうかは、root の middleware が入れる userContext で決まる。
// - 確かめる順: 方法（POST 以外は 404。ログインより前）→ 本文を1回読む → inline=1 が無ければ 400 を投げる（ログインより前）→ 未ログインは 401 の値 →
//   店の番号の形（not_found）→ request_id の形（invalid）→ 本文と名前の出し方の検証（validation）→ 書く（created・duplicate は 200、conflict・not_found・limited）
// - 書いた人はセッションのユーザー。表示名は DB の今の名前（要求の値の名前は読まない）。読む名前は決めた5つだけ
// - 応答の欄の一覧を固定し、書いた人の番号・Google の ID・匿名の名前・クチコミの番号が応答に無いこと、ログに本文・表示名・request_id が出ないこと
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import { toDbDateTime } from "../app/lib/db-datetime";
import { dayJst } from "../app/lib/oji/day-jst";
import { REVIEW_DAILY_LIMIT, REVIEW_FORM_MAX_BYTES } from "../app/lib/reviews/rules";
import * as izakayaReviewsRoute from "../app/routes/izakaya-reviews";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";

const ORIGIN = "https://example.com";
const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");

const TABLES = ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"];

const LISTED = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null).map((e) => e.izakayaId);
const SHOP = LISTED[0]!;
const OTHER_SHOP = LISTED[1]!;
const HIDDEN_SHOP = SYNTHETIC_SEED_EXTRAS.find((e) => e.hidden && e.placeId !== null)!.izakayaId;
const NO_PLACE_SHOP = SYNTHETIC_SEED_EXTRAS.find((e) => e.placeId === null)!.izakayaId;
const MISSING_SHOP = 999_999;

/** クチコミを書く人（テストの中だけで作る。番号・Google の ID・名前に一意の印。FR-009 の確かめ方〈T1〉） */
const AUTHOR = { id: 990_101, googleSub: "zz-review-author-sub-9101", name: "zz-review-author-anon-9101" };
const AUTHOR_SESSION: SessionUser = { id: AUTHOR.id, name: AUTHOR.name };
/** ほかの人（合成データのユーザー2） */
const OTHER: SessionUser = { id: 2, name: "合成ユーザー2" };

let counter = 0;
/** 合成の request_id（小文字の UUID の形） */
function newRequestId(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${(0x9a0000 + counter).toString(16).padStart(12, "0")}`;
}

beforeEach(async () => {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
  await env.DB.prepare(`DELETE FROM izakaya_reviews`).run();
  await env.DB.prepare(`INSERT INTO users (id, name, google_sub, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)`)
    .bind(AUTHOR.id, AUTHOR.name, AUTHOR.googleSub, toDbDateTime(SEED_TIME))
    .run();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  // ほかのファイルのテストが users・izakayas を消せるように、クチコミの行とテストの人を残さない
  await env.DB.prepare(`DELETE FROM izakaya_reviews`).run();
  await env.DB.prepare(`DELETE FROM users WHERE id = ?1`).bind(AUTHOR.id).run();
});

type ReviewRow = { id: number; izakaya_id: number; user_id: number; request_id: string; display: string; display_name: string | null; body: string; day_jst: string };

async function rows(): Promise<ReviewRow[]> {
  return (
    await env.DB.prepare(`SELECT id, izakaya_id, user_id, request_id, display, display_name, body, day_jst FROM izakaya_reviews ORDER BY id`).all<ReviewRow>()
  ).results;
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
    return { kind: "returned", value: await (izakayaReviewsRoute.action as Handler)({ request, context: contextWith(user), params: {} }) };
  } catch (thrown) {
    return { kind: "thrown", value: thrown };
  }
}

type Fields = { izakayaId?: string | number; body?: string; display?: string; requestId?: string; inline?: string };

/** 正しい形の本文（上書きできる。undefined の欄は送らない） */
function entries(fields: Fields = {}): [string, string][] {
  const values = { izakayaId: SHOP, body: "合成のクチコミです。", display: "anonymous", requestId: newRequestId(), inline: "1", ...fields };
  const list: [string, string][] = [];
  if (values.izakayaId !== undefined) list.push(["izakaya_review[izakaya_id]", String(values.izakayaId)]);
  if (values.body !== undefined) list.push(["izakaya_review[body]", values.body]);
  if (values.display !== undefined) list.push(["izakaya_review[display]", values.display]);
  if (values.requestId !== undefined) list.push(["izakaya_review[request_id]", values.requestId]);
  if (values.inline !== undefined) list.push(["inline", values.inline]);
  return list;
}

function reviewRequest(list: [string, string][], { method = "POST", headers = {} }: { method?: string; headers?: Record<string, string> } = {}): Request {
  const params = new URLSearchParams();
  for (const [key, value] of list) params.append(key, value);
  return new Request(`${ORIGIN}/izakaya_reviews?locale=ja`, { method, headers, body: method === "GET" || method === "HEAD" ? undefined : params });
}

function thrownResponse(outcome: Outcome): Response {
  expect(outcome.kind).toBe("thrown");
  expect(outcome.value).toBeInstanceOf(Response);
  return outcome.value as Response;
}

/** `data()` の戻り値（React Router の DataWithResponseInit）から、本体と init を取り出す。投げずに返したことも確かめる */
function dataResult(outcome: Outcome): { data: Record<string, unknown>; status: number; setCookie: string | null } {
  expect(outcome.kind).toBe("returned");
  const value = outcome.value as { type?: string; data: Record<string, unknown>; init: ResponseInit | null };
  expect(value.type).toBe("DataWithResponseInit");
  const init = value.init ?? {};
  return { data: value.data, status: init.status ?? 200, setCookie: new Headers(init.headers).get("Set-Cookie") };
}

/** 数の前後に数字が続かない形で探す */
const numberPattern = (n: number) => new RegExp(`(?<![0-9])${n}(?![0-9])`);

/** 今日（日本時間）の行を n 件、直接入れる（上限の確かめ） */
async function insertToday(userId: number, n: number): Promise<void> {
  const now = new Date();
  const at = toDbDateTime(now);
  const day = dayJst(now);
  await env.DB.batch(
    Array.from({ length: n }, () =>
      env.DB.prepare(
        `INSERT INTO izakaya_reviews (izakaya_id, user_id, request_id, display, display_name, body, day_jst, created_at, updated_at) ` +
          `VALUES (?1, ?2, ?3, 'anonymous', NULL, '合成の今日のクチコミ', ?4, ?5, ?5)`,
      ).bind(OTHER_SHOP, userId, newRequestId(), day, at),
    ),
  );
}

describe("loader と部品（画面の経路）", () => {
  it("loader は、いつも 404 を投げる（未ログインでもログイン中でも）", () => {
    for (const user of [null, AUTHOR_SESSION]) {
      let thrown: unknown;
      try {
        (izakayaReviewsRoute.loader as Handler)({ request: new Request(`${ORIGIN}/izakaya_reviews`), context: contextWith(user), params: {} });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(Response);
      expect((thrown as Response).status).toBe(404);
    }
  });

  it("部品は null を返す（描かれない）", () => {
    expect((izakayaReviewsRoute.default as () => unknown)()).toBeNull();
  });

  it("clientAction がある（通信とサーバーの失敗を値にする）", async () => {
    const clientAction = (izakayaReviewsRoute as unknown as { clientAction?: (args: { serverAction: () => Promise<unknown> }) => Promise<unknown> }).clientAction;
    expect(typeof clientAction).toBe("function");
    expect(await clientAction!({ serverAction: async () => Promise.reject(new TypeError("Failed to fetch")) })).toEqual({ ok: false, error: "network" });
  });
});

describe("確かめる順（contracts/http.md の 1）", () => {
  it.each(["GET", "PUT", "PATCH", "DELETE"])("%s は 404 を投げる（未ログインでも。ログインの確かめより前）。行を作らない", async (method) => {
    for (const user of [null, AUTHOR_SESSION]) {
      expect(thrownResponse(await runAction(reviewRequest(entries(), { method }), user)).status).toBe(404);
    }
    expect(await rows()).toEqual([]);
  });

  it("inline の無い要求は、ログインの確かめより前に 400 を投げる（未ログインでも 400。/login へ移さない）。行を作らない（S-01 の B）", async () => {
    for (const user of [null, AUTHOR_SESSION]) {
      for (const inline of [undefined, "0", "", "true"]) {
        const response = thrownResponse(await runAction(reviewRequest(entries({ inline })), user));
        expect(response.status, `${user?.id ?? "未ログイン"} inline=${inline}`).toBe(400);
        expect(response.headers.get("Location")).toBeNull();
        expect(response.headers.get("Set-Cookie")).toBeNull();
      }
    }
    expect(await rows()).toEqual([]);
  });

  it("inline の無い要求は、正しい本文でもログイン中でも 400（値の invalid の 400 とは形が違う。投げる）", async () => {
    const outcome = await runAction(reviewRequest(entries({ inline: undefined })), AUTHOR_SESSION);
    expect(outcome.kind).toBe("thrown");
    expect((outcome.value as Response).status).toBe(400);
  });

  it("本文が REVIEW_FORM_MAX_BYTES を超える: 値が無いのと同じ扱い（inline も無いので 400）。行を作らない", async () => {
    const big = "あ".repeat(Math.ceil(REVIEW_FORM_MAX_BYTES / 3) + 10);
    const response = thrownResponse(await runAction(reviewRequest(entries({ body: big })), AUTHOR_SESSION));
    expect(response.status).toBe(400);
    expect(await rows()).toEqual([]);
  });

  it("申告の長さが数でない・上限を超える: 読まずに値が無いのと同じ扱い（400）", async () => {
    for (const length of ["abc", "-1", String(REVIEW_FORM_MAX_BYTES + 1)]) {
      const response = thrownResponse(await runAction(reviewRequest(entries(), { headers: { "Content-Length": length } }), AUTHOR_SESSION));
      expect(response.status, length).toBe(400);
    }
    expect(await rows()).toEqual([]);
  });

  it("未ログインの inline=1: 401 の { ok: false, error: unauthenticated }（302 で移さない）。行を作らない", async () => {
    const { data, status, setCookie } = dataResult(await runAction(reviewRequest(entries()), null));
    expect(status).toBe(401);
    expect(data).toStrictEqual({ ok: false, error: "unauthenticated" });
    expect(setCookie).toBeNull();
    expect(await rows()).toEqual([]);
  });

  it("未ログインなら、店の番号や本文の形が違っても 401（ログインの確かめが先）", async () => {
    const { status } = dataResult(await runAction(reviewRequest(entries({ izakayaId: "abc", body: "", requestId: "x" })), null));
    expect(status).toBe(401);
  });
});

describe("inline=1 の応答（contracts/http.md の 1 のテーブル）", () => {
  it("作った: 200 の { ok: true }。行は作った人（セッションのユーザー）・店・request_id・匿名・本文。Cookie の知らせは付けない", async () => {
    const requestId = newRequestId();
    const { data, status, setCookie } = dataResult(await runAction(reviewRequest(entries({ requestId, body: "  合成の本文\r\n2 行目  " })), AUTHOR_SESSION));
    expect(status).toBe(200);
    expect(data).toStrictEqual({ ok: true });
    expect(setCookie).toBeNull();
    const [row] = await rows();
    expect(row).toMatchObject({
      izakaya_id: SHOP,
      user_id: AUTHOR.id,
      request_id: requestId,
      display: "anonymous",
      display_name: null,
      body: "合成の本文\n2 行目",
      day_jst: dayJst(new Date()),
    });
  });

  it("named の表示名は DB の今の名前（セッションや要求の値の名前ではない）", async () => {
    await env.DB.prepare(`UPDATE users SET name = '合成のDBの名前' WHERE id = ?1`).bind(AUTHOR.id).run();
    const list = [...entries({ display: "named" }), ["izakaya_review[display_name]", "zz-forged-name"], ["display_name", "zz-forged-name"]] as [string, string][];
    const { status } = dataResult(await runAction(reviewRequest(list), { id: AUTHOR.id, name: "合成のセッションの名前" }));
    expect(status).toBe(200);
    const [row] = await rows();
    expect(row!.display).toBe("named");
    expect(row!.display_name).toBe("合成のDBの名前");
  });

  it("読む名前は決めた5つだけ: user_id などを送っても、書いた人はセッションのユーザー", async () => {
    const list = [...entries(), ["izakaya_review[user_id]", "1"], ["user_id", "1"], ["izakaya_review[day_jst]", "2000-01-01"], ["izakaya_review[id]", "5"]] as [
      string,
      string,
    ][];
    const { status } = dataResult(await runAction(reviewRequest(list), AUTHOR_SESSION));
    expect(status).toBe(200);
    const [row] = await rows();
    expect(row!.user_id).toBe(AUTHOR.id);
    expect(row!.day_jst).toBe(dayJst(new Date()));
    expect(row!.id).not.toBe(5);
  });

  it("クエリの値も読まない（izakaya_review[izakaya_id] などをクエリに付けても本文の値だけ）", async () => {
    const params = new URLSearchParams();
    for (const [k, v] of entries({ izakayaId: SHOP })) params.append(k, v);
    const request = new Request(`${ORIGIN}/izakaya_reviews?locale=ja&izakaya_review%5Bizakaya_id%5D=${OTHER_SHOP}&user_id=1`, { method: "POST", body: params });
    const { status } = dataResult(await runAction(request, AUTHOR_SESSION));
    expect(status).toBe(200);
    const [row] = await rows();
    expect(row).toMatchObject({ izakaya_id: SHOP, user_id: AUTHOR.id });
  });

  it("同じ request_id の二重送信: 200 の { ok: true } で行が増えない", async () => {
    const requestId = newRequestId();
    expect(dataResult(await runAction(reviewRequest(entries({ requestId })), AUTHOR_SESSION)).status).toBe(200);
    const { data, status } = dataResult(await runAction(reviewRequest(entries({ requestId })), AUTHOR_SESSION));
    expect(status).toBe(200);
    expect(data).toStrictEqual({ ok: true });
    expect(await rows()).toHaveLength(1);
  });

  it("request_id の形が違う: 400 の { ok: false, error: invalid }（値で返す）。行を作らない", async () => {
    for (const requestId of ["", "abc", "00000000-0000-4000-8000-00000000000G", "00000000-0000-4000-8000-00000000000A", "{00000000-0000-4000-8000-000000000001}"]) {
      const { data, status } = dataResult(await runAction(reviewRequest(entries({ requestId })), AUTHOR_SESSION));
      expect(status, requestId).toBe(400);
      expect(data).toStrictEqual({ ok: false, error: "invalid" });
    }
    const missing = dataResult(await runAction(reviewRequest(entries({ requestId: undefined })), AUTHOR_SESSION));
    expect(missing.status).toBe(400);
    expect(await rows()).toEqual([]);
  });

  it.each([
    ["形が違う番号", "abc"],
    ["0", "0"],
    ["先頭が 0", "01"],
    ["無い店", MISSING_SHOP],
    ["非表示の店", HIDDEN_SHOP],
    ["place_id の無い店", NO_PLACE_SHOP],
  ])("%s: 404 の { ok: false, error: not_found }（種類を分けない）。行を作らない", async (_label, izakayaId) => {
    const { data, status } = dataResult(await runAction(reviewRequest(entries({ izakayaId })), AUTHOR_SESSION));
    expect(status).toBe(404);
    expect(data).toStrictEqual({ ok: false, error: "not_found" });
    expect(await rows()).toEqual([]);
  });

  it("店の番号の欄が無い: 404 の not_found", async () => {
    const { status } = dataResult(await runAction(reviewRequest(entries({ izakayaId: undefined })), AUTHOR_SESSION));
    expect(status).toBe(404);
  });

  it("同じ request_id で違う店: 409 の { ok: false, error: conflict }。2つ目を作らない", async () => {
    const requestId = newRequestId();
    expect(dataResult(await runAction(reviewRequest(entries({ requestId, izakayaId: SHOP })), AUTHOR_SESSION)).status).toBe(200);
    const { data, status } = dataResult(await runAction(reviewRequest(entries({ requestId, izakayaId: OTHER_SHOP })), AUTHOR_SESSION));
    expect(status).toBe(409);
    expect(data).toStrictEqual({ ok: false, error: "conflict" });
    expect(await rows()).toHaveLength(1);
  });

  it.each([
    ["空", "", ["blank"]],
    ["空白と改行だけ", " \n　\r\n ", ["blank"]],
    ["見えない文字だけ", "\u200B\u200D\uFEFF", ["blank"]],
    ["201 文字", "あ".repeat(201), ["too_long"]],
  ])("本文が%s: 422 の { ok: false, error: validation, reasons }。行を作らない", async (_label, body, reasons) => {
    const { data, status } = dataResult(await runAction(reviewRequest(entries({ body })), AUTHOR_SESSION));
    expect(status).toBe(422);
    expect(data).toStrictEqual({ ok: false, error: "validation", reasons });
    expect(Object.keys(data).sort()).toStrictEqual(["error", "ok", "reasons"]);
    expect(await rows()).toEqual([]);
  });

  it("200 文字ちょうどは通る", async () => {
    expect(dataResult(await runAction(reviewRequest(entries({ body: "あ".repeat(200) })), AUTHOR_SESSION)).status).toBe(200);
  });

  it("名前の出し方の値が違う・無い: 422 の reasons に display。本文の理由と重ねて返す", async () => {
    for (const display of ["", "public", "NAMED", undefined]) {
      const { data, status } = dataResult(await runAction(reviewRequest(entries({ display })), AUTHOR_SESSION));
      expect(status, String(display)).toBe(422);
      expect(data).toStrictEqual({ ok: false, error: "validation", reasons: ["display"] });
    }
    const both = dataResult(await runAction(reviewRequest(entries({ display: "x", body: "" })), AUTHOR_SESSION));
    expect(both.data).toStrictEqual({ ok: false, error: "validation", reasons: ["blank", "display"] });
    expect(await rows()).toEqual([]);
  });

  it(`その日に残っている行が ${REVIEW_DAILY_LIMIT} 件あるとき: 429 の { ok: false, error: limited }。1件消すとまた 200`, async () => {
    await insertToday(AUTHOR.id, REVIEW_DAILY_LIMIT);
    const before = await rows();
    const { data, status } = dataResult(await runAction(reviewRequest(entries()), AUTHOR_SESSION));
    expect(status).toBe(429);
    expect(data).toStrictEqual({ ok: false, error: "limited" });
    expect(await rows()).toEqual(before);
    await env.DB.prepare(`DELETE FROM izakaya_reviews WHERE id = ?1`).bind(before[0]!.id).run();
    expect(dataResult(await runAction(reviewRequest(entries()), AUTHOR_SESSION)).status).toBe(200);
  });

  it(`${REVIEW_DAILY_LIMIT - 1} 件なら作れる。ほかの人の行は数えない`, async () => {
    await insertToday(AUTHOR.id, REVIEW_DAILY_LIMIT - 1);
    await insertToday(OTHER.id, REVIEW_DAILY_LIMIT);
    expect(dataResult(await runAction(reviewRequest(entries()), AUTHOR_SESSION)).status).toBe(200);
  });
});

describe("応答とログに書いた人の値を出さない（FR-009・FR-019。T1）", () => {
  it("応答の欄の一覧を固定する（成功は ok だけ、失敗は ok・error、validation は加えて reasons）", async () => {
    const created = dataResult(await runAction(reviewRequest(entries()), AUTHOR_SESSION));
    expect(Object.keys(created.data)).toStrictEqual(["ok"]);
    for (const list of [entries({ izakayaId: MISSING_SHOP }), entries({ requestId: "x" })]) {
      expect(Object.keys(dataResult(await runAction(reviewRequest(list), AUTHOR_SESSION)).data).sort()).toStrictEqual(["error", "ok"]);
    }
    expect(Object.keys(dataResult(await runAction(reviewRequest(entries()), null)).data).sort()).toStrictEqual(["error", "ok"]);
  });

  it("応答の文字に、書いた人の番号・Google の ID・匿名の名前・クチコミの番号・request_id・本文が無い", async () => {
    const requestId = newRequestId();
    const body = "zz-review-body-marker-1";
    const outcomes = [
      await runAction(reviewRequest(entries({ requestId, body })), AUTHOR_SESSION),
      await runAction(reviewRequest(entries({ requestId, body })), AUTHOR_SESSION),
      await runAction(reviewRequest(entries({ requestId, izakayaId: OTHER_SHOP, body })), AUTHOR_SESSION),
      await runAction(reviewRequest(entries({ body: "", requestId: newRequestId() })), AUTHOR_SESSION),
    ];
    const [row] = await rows();
    for (const outcome of outcomes) {
      const json = JSON.stringify(dataResult(outcome).data);
      expect(json).not.toMatch(numberPattern(AUTHOR.id));
      expect(json).not.toContain("zz-review-author-sub-");
      expect(json).not.toContain("zz-review-author-anon-");
      expect(json).not.toMatch(numberPattern(row!.id));
      expect(json).not.toContain(requestId);
      expect(json).not.toContain(body);
    }
  });

  it("console の行に、本文・表示名・request_id・クチコミの番号が出ない（成功・失敗・D1 の失敗）", async () => {
    const lines: string[] = [];
    for (const name of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, name).mockImplementation((...args: unknown[]) => {
        lines.push(args.map((a) => (a instanceof Error ? `${a.message} ${a.stack ?? ""}` : String(a))).join(" "));
      });
    }
    const requestId = newRequestId();
    const body = "zz-review-body-marker-2";
    await runAction(reviewRequest(entries({ requestId, body, display: "named" })), AUTHOR_SESSION);
    await runAction(reviewRequest(entries({ requestId, body, izakayaId: OTHER_SHOP })), AUTHOR_SESSION);
    await runAction(reviewRequest(entries({ body: "", requestId: newRequestId() })), AUTHOR_SESSION);
    // D1 の失敗は捕まえずに投げる（エラーの文に本文が入らない。値は bind で渡す）
    vi.spyOn(env.DB, "batch").mockRejectedValueOnce(new Error("D1_ERROR: 合成の失敗"));
    const failed = await runAction(reviewRequest(entries({ requestId: newRequestId(), body })), AUTHOR_SESSION);
    expect(failed.kind).toBe("thrown");
    expect(String((failed.value as Error).message)).not.toContain(body);
    const all = lines.join("\n");
    expect(all).not.toContain(body);
    expect(all).not.toContain(requestId);
    expect(all).not.toContain(AUTHOR.name);
  });
});
