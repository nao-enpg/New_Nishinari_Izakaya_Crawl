// クチコミを消す口の経路のテスト（app/routes/izakaya-review.tsx。specs/023-izakaya-reviews の contracts/http.md の 0・2、data-model.md の 3.3・5、
// research.md R-04・R-06・R-14、S-01 の B・S-03 の D、FR-009・FR-016・FR-019、tasks.md T039）。test/izakaya-plan-route.test.ts の作りに倣う。
// ローカルの D1（合成データ）で確かめる。action・loader を直接呼ぶ。ログイン中かどうかは、root の middleware が入れる userContext で決まる。
// - 確かめる順: 方法（DELETE 以外は 404。ログインより前）→ 本文の inline を読む → inline=1 が無ければ 400 を投げる（ログインより前）→ 未ログインは 401 の値 →
//   番号の形（not_found）→ 消す（持ち主の条件は文の中。行ごと消す〈物理削除〉。他人の・無い・もう消した番号は同じ not_found）
// - 他人と未ログインでは消せない（憲法 VI）。応答の欄の一覧を固定し、応答とログに本文・表示名・番号が出ないこと
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { userContext, type SessionUser } from "../app/lib/auth/user-context";
import { toDbDateTime } from "../app/lib/db-datetime";
import { REVIEW_DESTROY_MAX_BYTES } from "../app/lib/reviews/rules";
import * as izakayaReviewRoute from "../app/routes/izakaya-review";
import { buildSeedStatements, syntheticReviewStatements } from "../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";

const ORIGIN = "https://example.com";
const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");

const TABLES = ["izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"];

const LISTED = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null).map((e) => e.izakayaId);
const SHOP = LISTED[0]!;
const HIDDEN_SHOP = SYNTHETIC_SEED_EXTRAS.find((e) => e.hidden && e.placeId !== null)!.izakayaId;

/** クチコミを書いた人（テストの中だけで作る。番号・Google の ID・名前に一意の印。FR-009 の確かめ方〈T1〉） */
const AUTHOR = { id: 990_201, googleSub: "zz-review-author-sub-9201", name: "zz-review-author-anon-9201" };
const AUTHOR_SESSION: SessionUser = { id: AUTHOR.id, name: AUTHOR.name };
/** ほかの人（合成データのユーザー2） */
const OTHER: SessionUser = { id: 2, name: "合成ユーザー2" };

/** テストで入れた、書いた人のクチコミの番号（毎回入れ直す） */
let ownReviewId = 0;
let ownHiddenShopReviewId = 0;
/** ほかの人のクチコミの番号 */
let otherReviewId = 0;
const OWN_BODY = "zz-review-body-marker-destroy";

let counter = 0;
function newRequestId(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${(0x9b0000 + counter).toString(16).padStart(12, "0")}`;
}

async function insertReview(izakayaId: number, userId: number, display: "named" | "anonymous", displayName: string | null, body: string): Promise<number> {
  const at = toDbDateTime(SEED_TIME);
  const row = await env.DB.prepare(
    `INSERT INTO izakaya_reviews (izakaya_id, user_id, request_id, display, display_name, body, day_jst, created_at, updated_at) ` +
      `VALUES (?1, ?2, ?3, ?4, ?5, ?6, '2026-12-06', ?7, ?7) RETURNING id`,
  )
    .bind(izakayaId, userId, newRequestId(), display, displayName, body, at)
    .first<{ id: number }>();
  return row!.id;
}

beforeEach(async () => {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
  await env.DB.prepare(`INSERT INTO users (id, name, google_sub, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)`)
    .bind(AUTHOR.id, AUTHOR.name, AUTHOR.googleSub, toDbDateTime(SEED_TIME))
    .run();
  ownReviewId = await insertReview(SHOP, AUTHOR.id, "named", AUTHOR.name, OWN_BODY);
  ownHiddenShopReviewId = await insertReview(HIDDEN_SHOP, AUTHOR.id, "anonymous", null, "合成の非表示の店の自分のクチコミ");
  otherReviewId = await insertReview(SHOP, OTHER.id, "anonymous", null, "合成のほかの人のクチコミ");
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  // ほかのファイルのテストが users・izakayas を消せるように、クチコミの行とテストの人を残さない
  await env.DB.prepare(`DELETE FROM izakaya_reviews`).run();
  await env.DB.prepare(`DELETE FROM users WHERE id = ?1`).bind(AUTHOR.id).run();
});

type ReviewRow = { id: number; izakaya_id: number; user_id: number; display: string; display_name: string | null; body: string };

async function rows(): Promise<ReviewRow[]> {
  return (await env.DB.prepare(`SELECT id, izakaya_id, user_id, display, display_name, body FROM izakaya_reviews ORDER BY id`).all<ReviewRow>()).results;
}

function contextWith(user: SessionUser | null): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  return context;
}

type Outcome = { kind: "returned"; value: unknown } | { kind: "thrown"; value: unknown };
type Handler = (args: unknown) => unknown;

async function runAction(request: Request, user: SessionUser | null, id: string | number): Promise<Outcome> {
  try {
    return { kind: "returned", value: await (izakayaReviewRoute.action as Handler)({ request, context: contextWith(user), params: { id: String(id) } }) };
  } catch (thrown) {
    return { kind: "thrown", value: thrown };
  }
}

function destroyRequest(
  id: string | number,
  { method = "DELETE", inline = "1", locale = "ja", headers = {}, extra = [] }: { method?: string; inline?: string | null; locale?: string; headers?: Record<string, string>; extra?: [string, string][] } = {},
): Request {
  // inline: null は欄を送らない（undefined は既定の "1" になる）
  const params = new URLSearchParams();
  if (inline !== null) params.append("inline", inline);
  for (const [k, v] of extra) params.append(k, v);
  return new Request(`${ORIGIN}/izakaya_reviews/${id}?locale=${locale}`, { method, headers, body: method === "GET" || method === "HEAD" ? undefined : params });
}

function thrownResponse(outcome: Outcome): Response {
  expect(outcome.kind).toBe("thrown");
  expect(outcome.value).toBeInstanceOf(Response);
  return outcome.value as Response;
}

/** `data()` の戻り値（React Router の DataWithResponseInit）から、本体と init を取り出す。投げずに返したことも確かめる */
function dataResult(outcome: Outcome): { data: Record<string, unknown>; status: number; setCookie: string | null; location: string | null } {
  expect(outcome.kind).toBe("returned");
  const value = outcome.value as { type?: string; data: Record<string, unknown>; init: ResponseInit | null };
  expect(value.type).toBe("DataWithResponseInit");
  const init = value.init ?? {};
  const headers = new Headers(init.headers);
  return { data: value.data, status: init.status ?? 200, setCookie: headers.get("Set-Cookie"), location: headers.get("Location") };
}

/** 数の前後に数字が続かない形で探す */
const numberPattern = (n: number) => new RegExp(`(?<![0-9])${n}(?![0-9])`);

describe("loader と部品（画面の経路）", () => {
  it("loader は、いつも 404 を投げる（未ログインでもログイン中でも）", () => {
    for (const user of [null, AUTHOR_SESSION]) {
      for (const method of ["GET", "HEAD"]) {
        let thrown: unknown;
        try {
          (izakayaReviewRoute.loader as Handler)({
            request: new Request(`${ORIGIN}/izakaya_reviews/${ownReviewId}`, { method }),
            context: contextWith(user),
            params: { id: String(ownReviewId) },
          });
        } catch (error) {
          thrown = error;
        }
        expect(thrown).toBeInstanceOf(Response);
        expect((thrown as Response).status).toBe(404);
      }
    }
  });

  it("部品は null を返す（描かれない）", () => {
    expect((izakayaReviewRoute.default as () => unknown)()).toBeNull();
  });

  it("clientAction がある（通信とサーバーの失敗を値にする）", async () => {
    const clientAction = (izakayaReviewRoute as unknown as { clientAction?: (args: { serverAction: () => Promise<unknown> }) => Promise<unknown> }).clientAction;
    expect(typeof clientAction).toBe("function");
    expect(await clientAction!({ serverAction: async () => Promise.reject(new TypeError("Failed to fetch")) })).toEqual({ ok: false, error: "network" });
  });
});

describe("確かめる順（contracts/http.md の 2）", () => {
  it.each(["GET", "POST", "PUT", "PATCH"])("%s は 404 を投げる（未ログインでも本人でも。ログインの確かめより前）。行は消えない", async (method) => {
    const before = await rows();
    for (const user of [null, AUTHOR_SESSION]) {
      expect(thrownResponse(await runAction(destroyRequest(ownReviewId, { method }), user, ownReviewId)).status).toBe(404);
    }
    expect(await rows()).toEqual(before);
  });

  it("inline の無い DELETE は、ログインの確かめより前に 400 を投げる（未ログインでも本人でも。/login へ移さない）。行は消えない（S-01 の B）", async () => {
    const before = await rows();
    for (const user of [null, AUTHOR_SESSION, OTHER]) {
      for (const inline of [null, "0", "", "true"]) {
        const response = thrownResponse(await runAction(destroyRequest(ownReviewId, { inline }), user, ownReviewId));
        expect(response.status, `${user?.id ?? "未ログイン"} inline=${inline}`).toBe(400);
        expect(response.headers.get("Location")).toBeNull();
        expect(response.headers.get("Set-Cookie")).toBeNull();
      }
    }
    expect(await rows()).toEqual(before);
  });

  it("本文が REVIEW_DESTROY_MAX_BYTES を超える・申告の長さが数でない: 値が無いのと同じ扱い（inline も無いので 400）。行は消えない", async () => {
    const before = await rows();
    const big = destroyRequest(ownReviewId, { extra: [["padding", "x".repeat(REVIEW_DESTROY_MAX_BYTES + 10)]] });
    expect(thrownResponse(await runAction(big, AUTHOR_SESSION, ownReviewId)).status).toBe(400);
    for (const length of ["abc", "-1", String(REVIEW_DESTROY_MAX_BYTES + 1)]) {
      const response = thrownResponse(await runAction(destroyRequest(ownReviewId, { headers: { "Content-Length": length } }), AUTHOR_SESSION, ownReviewId));
      expect(response.status, length).toBe(400);
    }
    expect(await rows()).toEqual(before);
  });

  it("未ログインの inline=1: 401 の { ok: false, error: unauthenticated }（302 で移さない）。行は消えない", async () => {
    const before = await rows();
    const { data, status, setCookie, location } = dataResult(await runAction(destroyRequest(ownReviewId), null, ownReviewId));
    expect(status).toBe(401);
    expect(data).toStrictEqual({ ok: false, error: "unauthenticated" });
    expect(setCookie).toBeNull();
    expect(location).toBeNull();
    expect(await rows()).toEqual(before);
  });

  it("未ログインなら、番号の形が違っても 401（ログインの確かめが先）", async () => {
    expect(dataResult(await runAction(destroyRequest("abc"), null, "abc")).status).toBe(401);
  });
});

describe("inline=1 の応答（contracts/http.md の 2 のテーブル）", () => {
  it("本人の番号: 200 の { ok: true }。その行が行ごと無くなる（物理削除。S-03 の D）。ほかの行は変わらない。Cookie の知らせは付けない", async () => {
    const before = await rows();
    const { data, status, setCookie } = dataResult(await runAction(destroyRequest(ownReviewId), AUTHOR_SESSION, ownReviewId));
    expect(status).toBe(200);
    expect(data).toStrictEqual({ ok: true });
    expect(setCookie).toBeNull();
    expect(await rows()).toEqual(before.filter((r) => r.id !== ownReviewId));
    const left = await env.DB.prepare(`SELECT COUNT(*) AS n FROM izakaya_reviews WHERE id = ?1`).bind(ownReviewId).first<{ n: number }>();
    expect(left!.n).toBe(0);
  });

  it("言語が en でも同じ（値で返す。移らない）", async () => {
    const { data, status } = dataResult(await runAction(destroyRequest(ownReviewId, { locale: "en" }), AUTHOR_SESSION, ownReviewId));
    expect(status).toBe(200);
    expect(data).toStrictEqual({ ok: true });
  });

  it("載せていない店の自分のクチコミも消せる（口としては拒まない。data-model.md の 3.3）", async () => {
    const { status } = dataResult(await runAction(destroyRequest(ownHiddenShopReviewId), AUTHOR_SESSION, ownHiddenShopReviewId));
    expect(status).toBe(200);
    expect((await rows()).some((r) => r.id === ownHiddenShopReviewId)).toBe(false);
  });

  it("他人のクチコミの番号: 404 の { ok: false, error: not_found }。行は消えない（憲法 VI。持ち主の条件は文の中）", async () => {
    const before = await rows();
    // 本人でない人（合成のユーザー2）が、書いた人のクチコミを消そうとする
    const { data, status } = dataResult(await runAction(destroyRequest(ownReviewId), OTHER, ownReviewId));
    expect(status).toBe(404);
    expect(data).toStrictEqual({ ok: false, error: "not_found" });
    // 書いた人が、ほかの人のクチコミを消そうとする
    const reverse = dataResult(await runAction(destroyRequest(otherReviewId), AUTHOR_SESSION, otherReviewId));
    expect(reverse.status).toBe(404);
    expect(reverse.data).toStrictEqual({ ok: false, error: "not_found" });
    expect(await rows()).toEqual(before);
  });

  it("合成データの旧ユーザーのクチコミも、ほかの人からは消せない", async () => {
    const before = await rows();
    const legacyRow = before.find((r) => r.user_id === 1)!;
    expect(legacyRow).toBeDefined();
    expect(dataResult(await runAction(destroyRequest(legacyRow.id), OTHER, legacyRow.id)).status).toBe(404);
    expect(dataResult(await runAction(destroyRequest(legacyRow.id), AUTHOR_SESSION, legacyRow.id)).status).toBe(404);
    expect(await rows()).toEqual(before);
  });

  it.each([
    ["形が違う番号", "abc"],
    ["0", "0"],
    ["先頭が 0", "01"],
    ["負の数", "-1"],
    ["無い番号", "999999"],
  ])("%s: 404 の { ok: false, error: not_found }（他人の番号と本文が同じ）。行は消えない", async (_label, id) => {
    const before = await rows();
    const { data, status } = dataResult(await runAction(destroyRequest(id), AUTHOR_SESSION, id));
    expect(status).toBe(404);
    expect(data).toStrictEqual({ ok: false, error: "not_found" });
    expect(await rows()).toEqual(before);
  });

  it("もう消した番号: 2回目は 404 の not_found（1回目と同じ番号。区別しない）", async () => {
    expect(dataResult(await runAction(destroyRequest(ownReviewId), AUTHOR_SESSION, ownReviewId)).status).toBe(200);
    const again = dataResult(await runAction(destroyRequest(ownReviewId), AUTHOR_SESSION, ownReviewId));
    expect(again.status).toBe(404);
    expect(again.data).toStrictEqual({ ok: false, error: "not_found" });
  });

  it("他人の・無い・もう消した番号の応答は、本文が同じ（あるかどうかを明かさない）", async () => {
    const other = JSON.stringify(dataResult(await runAction(destroyRequest(otherReviewId), AUTHOR_SESSION, otherReviewId)).data);
    const missing = JSON.stringify(dataResult(await runAction(destroyRequest(999_999), AUTHOR_SESSION, 999_999)).data);
    await runAction(destroyRequest(ownReviewId), AUTHOR_SESSION, ownReviewId);
    const gone = JSON.stringify(dataResult(await runAction(destroyRequest(ownReviewId), AUTHOR_SESSION, ownReviewId)).data);
    expect(missing).toBe(other);
    expect(gone).toBe(other);
  });

  it("本文の user_id などは読まない（消す人はセッションのユーザーだけ）", async () => {
    const before = await rows();
    const request = destroyRequest(ownReviewId, { extra: [["user_id", String(AUTHOR.id)], ["izakaya_review[user_id]", String(AUTHOR.id)]] });
    expect(dataResult(await runAction(request, OTHER, ownReviewId)).status).toBe(404);
    expect(await rows()).toEqual(before);
  });
});

describe("応答とログに書いた人の値を出さない（FR-009・FR-019。T1）", () => {
  it("応答の欄の一覧を固定する（成功は ok だけ、失敗は ok・error）", async () => {
    expect(Object.keys(dataResult(await runAction(destroyRequest(otherReviewId), AUTHOR_SESSION, otherReviewId)).data).sort()).toStrictEqual(["error", "ok"]);
    expect(Object.keys(dataResult(await runAction(destroyRequest(ownReviewId), null, ownReviewId)).data).sort()).toStrictEqual(["error", "ok"]);
    expect(Object.keys(dataResult(await runAction(destroyRequest(ownReviewId), AUTHOR_SESSION, ownReviewId)).data)).toStrictEqual(["ok"]);
  });

  it("応答の文字に、書いた人の番号・Google の ID・名前・クチコミの番号・本文が無い", async () => {
    const outcomes = [
      await runAction(destroyRequest(ownReviewId), OTHER, ownReviewId),
      await runAction(destroyRequest(ownReviewId), null, ownReviewId),
      await runAction(destroyRequest(ownReviewId), AUTHOR_SESSION, ownReviewId),
      await runAction(destroyRequest(ownReviewId), AUTHOR_SESSION, ownReviewId),
    ];
    for (const outcome of outcomes) {
      const json = JSON.stringify(dataResult(outcome).data);
      expect(json).not.toMatch(numberPattern(AUTHOR.id));
      expect(json).not.toContain("zz-review-author-sub-");
      expect(json).not.toContain("zz-review-author-anon-");
      expect(json).not.toMatch(numberPattern(ownReviewId));
      expect(json).not.toContain(OWN_BODY);
    }
  });

  it("console の行に、本文・表示名・クチコミの番号が出ない（成功・失敗・D1 の失敗）", async () => {
    const lines: string[] = [];
    for (const name of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, name).mockImplementation((...args: unknown[]) => {
        lines.push(args.map((a) => (a instanceof Error ? `${a.message} ${a.stack ?? ""}` : String(a))).join(" "));
      });
    }
    await runAction(destroyRequest(ownReviewId), OTHER, ownReviewId);
    await runAction(destroyRequest(ownReviewId), null, ownReviewId);
    await runAction(destroyRequest(ownReviewId, { inline: null }), AUTHOR_SESSION, ownReviewId);
    // D1 の失敗は捕まえずに投げる（エラーの文に本文・番号が入らない。値は bind で渡す）
    vi.spyOn(env.DB, "prepare").mockImplementationOnce(() => {
      throw new Error("D1_ERROR: 合成の失敗");
    });
    const failed = await runAction(destroyRequest(ownReviewId), AUTHOR_SESSION, ownReviewId);
    expect(failed.kind).toBe("thrown");
    expect(String((failed.value as Error).message)).not.toContain(OWN_BODY);
    await runAction(destroyRequest(ownReviewId), AUTHOR_SESSION, ownReviewId);
    const all = lines.join("\n");
    expect(all).not.toContain(OWN_BODY);
    expect(all).not.toContain(AUTHOR.name);
    expect(all).not.toMatch(numberPattern(ownReviewId));
  });
});
