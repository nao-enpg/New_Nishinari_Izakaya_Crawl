// 座標の定期の更新の結合テスト（workers/location-refresh.ts。specs/002-data-migration の spec の US3・FR-028〜FR-035・SC-005、
// contracts/location-refresh.md、research.md S-06・R-09・R-11・R-13 の「定期の処理」）。
// ローカルの D1 に合成の店を入れ、今の時刻と Google への fetch を差し替えて流す。place_id はすべて合成の値（synthetic-place-…）。

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { toDbDateTime } from "../app/lib/db-datetime";
import { LOCATION_REFRESH_LIMIT } from "../app/lib/izakaya-rules";
import { placesServerKey, refreshLocations, type RefreshLog } from "../workers/location-refresh";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const NOW = new Date("2026-12-06T03:23:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const KEY = "SYNTHETIC-KEY";

const pid = (n: number) => `synthetic-place-${String(n).padStart(4, "0")}`;
/** 合成の座標（店の番号から決める） */
const coords = (n: number) => ({ latitude: 34.6 + n / 1000, longitude: 135.5 + n / 1000 });

type Shop = {
  id: number;
  placeId?: string | null;
  sheetPlaceId?: string | null;
  fetchedAt?: Date | null;
  checkedAt?: Date | null;
  status?: string | null;
};

async function insertShops(shops: Shop[]): Promise<void> {
  const created = toDbDateTime(ago(400 * DAY));
  await env.DB.batch(
    shops.map((s) => {
      const placeId = s.placeId === undefined ? pid(s.id) : s.placeId;
      const fetched = s.fetchedAt ?? null;
      const c = fetched === null ? null : coords(s.id + 500);
      return env.DB.prepare(
        `INSERT INTO "izakayas" ("id", "name", "sort_order", "hidden", "place_id", "sheet_place_id", "place_id_status", "lat", "lng", "location_fetched_at", "location_checked_at", "created_at", "updated_at")
         VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        s.id,
        `架空酒場 ${s.id}`,
        s.id,
        placeId,
        s.sheetPlaceId === undefined ? placeId : s.sheetPlaceId,
        s.status ?? null,
        c?.latitude ?? null,
        c?.longitude ?? null,
        fetched === null ? null : toDbDateTime(fetched),
        s.checkedAt ? toDbDateTime(s.checkedAt) : null,
        created,
        created,
      );
    }),
  );
}

type ShopRow = {
  id: number;
  place_id: string | null;
  sheet_place_id: string | null;
  place_id_status: string | null;
  lat: number | null;
  lng: number | null;
  location_fetched_at: string | null;
  location_checked_at: string | null;
  updated_at: string;
};

async function shopRows(): Promise<ShopRow[]> {
  return (
    await env.DB.prepare(
      'SELECT "id", "place_id", "sheet_place_id", "place_id_status", "lat", "lng", "location_fetched_at", "location_checked_at", "updated_at" FROM "izakayas" ORDER BY "id"',
    ).all<ShopRow>()
  ).results;
}

async function shop(id: number): Promise<ShopRow> {
  return (await shopRows()).find((r) => r.id === id)!;
}

/** FR-005: どの店も、座標（緯度・経度）と取得日時が「3つとも有る」か「3つとも無い」 */
async function expectCoordsConsistent(): Promise<void> {
  for (const r of await shopRows()) {
    const present = [r.lat, r.lng, r.location_fetched_at].map((v) => v !== null);
    expect(present.every((p) => p) || present.every((p) => !p), `店 ${r.id}`).toBe(true);
  }
}

// ---- Google の差し替え ----

type Answer =
  | { status: 200; id?: string; location?: { latitude: number; longitude: number } | null }
  | { status: 404 | 429 | 403 | 400 | 500 }
  | "timeout";

/** place_id ごとの答え（無ければ、同じ ID と店の番号から決めた座標を返す） */
function fakeGoogle(answers: Record<string, Answer> = {}) {
  const calls: string[] = [];
  const keys: string[] = [];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const placeId = decodeURIComponent(url.pathname.replace(/^\/v1\/places\//, ""));
    calls.push(placeId);
    keys.push(new Headers(init?.headers).get("X-Goog-Api-Key") ?? "");
    const answer = answers[placeId] ?? { status: 200 };
    if (answer === "timeout") throw new DOMException("時間切れ", "TimeoutError");
    if (answer.status !== 200) return new Response(`{"error":"GOOGLE-BODY-MARKER"}`, { status: answer.status });
    const n = Number(placeId.slice(-4));
    const location = answer.location === undefined ? coords(n) : answer.location;
    return Response.json({ id: answer.id ?? placeId, ...(location === null ? {} : { location }), displayName: "GOOGLE-BODY-MARKER" });
  }) as typeof fetch;
  return { fetch: fetchFn, calls, keys };
}

/** D1 に当てた文の数を数える（R-11: 1回で 12 まで） */
function countingDb(db: D1Database): { db: D1Database; count: () => number } {
  let n = 0;
  const wrap = (stmt: D1PreparedStatement): D1PreparedStatement =>
    ({
      bind: (...values: unknown[]) => wrap(stmt.bind(...values)),
      run: () => (n++, stmt.run()),
      all: () => (n++, stmt.all()),
      first: (column?: string) => (n++, column === undefined ? stmt.first() : stmt.first(column)),
      raw: () => (n++, stmt.raw()),
    }) as unknown as D1PreparedStatement;
  const wrapped = {
    prepare: (sql: string) => wrap(db.prepare(sql)),
    batch: () => {
      throw new Error("定期の処理は batch() を使わない（1つの店の失敗で、ほかの店の結果を消さないため）");
    },
    exec: () => {
      throw new Error("exec() は使わない");
    },
  };
  return { db: wrapped as unknown as D1Database, count: () => n };
}

async function run(
  options: { apiKey?: string | undefined; google?: ReturnType<typeof fakeGoogle>; db?: D1Database; now?: Date } = {},
): Promise<{ log: RefreshLog; lines: string[] }> {
  const lines: string[] = [];
  const google = options.google ?? fakeGoogle();
  const log = await refreshLocations({
    db: options.db ?? env.DB,
    apiKey: "apiKey" in options ? options.apiKey : KEY,
    now: options.now ?? NOW,
    fetch: google.fetch,
    log: (line) => lines.push(line),
  });
  return { log, lines };
}

beforeEach(async () => {
  await env.DB.batch(
    ["izakaya_reviews", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"].map((t) =>
      env.DB.prepare(`DELETE FROM "${t}"`),
    ),
  );
});

describe("取り直す店と、問い合わせない店（シナリオ 1・2）", () => {
  it("座標の無い店と、取得から 20 日を過ぎた店を取り直す。20 日を過ぎていない店・place_id の無い店・1日以内に問い合わせた店には問い合わせない", async () => {
    await insertShops([
      { id: 1 },
      { id: 2, fetchedAt: ago(21 * DAY) },
      { id: 3, fetchedAt: ago(19 * DAY) },
      { id: 4, placeId: null },
      { id: 5, checkedAt: ago(12 * HOUR) },
      { id: 6, fetchedAt: ago(20 * DAY) },
      { id: 7, checkedAt: ago(DAY) },
    ]);
    const before = await shopRows();
    const google = fakeGoogle();
    const { log } = await run({ google });
    // 座標の無い店（1・7。番号の順）→ 取得の古い順（2 が 21 日前、6 がちょうど 20 日前）
    expect(google.calls).toEqual([pid(1), pid(7), pid(2), pid(6)]);
    expect(google.keys.every((k) => k === KEY)).toBe(true);
    const now = toDbDateTime(NOW);
    for (const id of [1, 2, 6, 7]) {
      expect(await shop(id)).toMatchObject({
        lat: coords(id).latitude,
        lng: coords(id).longitude,
        location_fetched_at: now,
        location_checked_at: now,
        place_id_status: null,
        place_id: pid(id),
        sheet_place_id: pid(id),
      });
    }
    for (const id of [3, 4, 5]) expect(await shop(id)).toEqual(before.find((r) => r.id === id));
    // 定期の処理は自前の管理の値だけを書くので、更新日時は変えない（research.md R-01）
    for (const r of await shopRows()) expect(r.updated_at).toBe(before.find((b) => b.id === r.id)!.updated_at);
    expect(log).toMatchObject({ keyMissing: false, due: 4, fetched: 4, failed: 0, stopped: null });
    await expectCoordsConsistent();
  });

  it("取り直した直後にもう一度動いても、問い合わせない（1日に2回問い合わせない）", async () => {
    await insertShops([{ id: 1 }, { id: 2, placeId: pid(2), fetchedAt: ago(25 * DAY) }]);
    await run();
    const google = fakeGoogle();
    const { log } = await run({ google, now: new Date(NOW.getTime() + HOUR) });
    expect(google.calls).toEqual([]);
    expect(log).toMatchObject({ due: 0, fetched: 0 });
  });
});

describe("30 日を過ぎた座標（シナリオ 3・6、FR-029）", () => {
  it("取得から 30 日を過ぎた座標は、取り直しに失敗しても、座標と取得日時を消す。30 日ちょうども消す", async () => {
    await insertShops([
      { id: 1, fetchedAt: ago(31 * DAY) },
      { id: 2, fetchedAt: ago(30 * DAY) },
      { id: 3, fetchedAt: ago(30 * DAY - 1000) },
    ]);
    const google = fakeGoogle({ [pid(1)]: { status: 500 }, [pid(2)]: { status: 500 }, [pid(3)]: { status: 500 } });
    const { log } = await run({ google });
    expect(await shop(1)).toMatchObject({ lat: null, lng: null, location_fetched_at: null, location_checked_at: toDbDateTime(NOW) });
    expect(await shop(2)).toMatchObject({ lat: null, lng: null, location_fetched_at: null });
    expect(await shop(3)).toMatchObject({ lat: coords(503).latitude, location_fetched_at: toDbDateTime(ago(30 * DAY - 1000)) });
    expect(log).toMatchObject({ cleared: 2, due: 3, fetched: 0, failed: 3, failedIds: [1, 2, 3] });
    await expectCoordsConsistent();
  });

  it("キーが無いときは、30 日を過ぎた座標だけを消し、Google に問い合わせず、キーが無いことをログに出して終わる（失敗にしない。FR-034）", async () => {
    await insertShops([{ id: 1, fetchedAt: ago(31 * DAY) }, { id: 2 }, { id: 3, fetchedAt: ago(25 * DAY) }]);
    for (const apiKey of [undefined, ""]) {
      const google = fakeGoogle();
      const { log, lines } = await run({ apiKey, google });
      expect(google.calls).toEqual([]);
      expect(log).toMatchObject({ keyMissing: true, due: 0, fetched: 0, stopped: null });
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0]!)).toMatchObject({ type: "scheduled", job: "location-refresh", keyMissing: true });
    }
    expect(await shop(1)).toMatchObject({ lat: null, location_fetched_at: null, location_checked_at: null });
    expect(await shop(3)).toMatchObject({ location_fetched_at: toDbDateTime(ago(25 * DAY)) });
    await expectCoordsConsistent();
  });
});

describe("Google の失敗（シナリオ 4、FR-033）", () => {
  it("時間切れ・そのほかの失敗・形の違う答え・座標の無い答えの店は、問い合わせ日時だけを書いて続ける（座標は変えない。1日後にやり直す）", async () => {
    await insertShops([
      { id: 1, fetchedAt: ago(25 * DAY) },
      { id: 2 },
      { id: 3 },
      { id: 4, fetchedAt: ago(22 * DAY) },
      { id: 5 },
    ]);
    const google = fakeGoogle({
      [pid(1)]: "timeout",
      [pid(2)]: { status: 500 },
      [pid(3)]: { status: 400 },
      [pid(4)]: { status: 200, location: null },
    });
    const { log } = await run({ google });
    expect(google.calls).toHaveLength(5);
    const now = toDbDateTime(NOW);
    expect(await shop(1)).toMatchObject({ lat: coords(501).latitude, location_fetched_at: toDbDateTime(ago(25 * DAY)), location_checked_at: now, place_id_status: null });
    expect(await shop(2)).toMatchObject({ lat: null, location_fetched_at: null, location_checked_at: now });
    expect(await shop(4)).toMatchObject({ location_fetched_at: toDbDateTime(ago(22 * DAY)), location_checked_at: now, place_id: pid(4) });
    expect(await shop(5)).toMatchObject({ lat: coords(5).latitude, location_fetched_at: now });
    expect(log).toMatchObject({ due: 5, fetched: 1, failed: 4, failedIds: [1, 2, 3, 4], stopped: null });
    await expectCoordsConsistent();
  });

  it("上限（quota）に当たったら、その店とその後の店は書かずに、この回を終える（次の回にやり直す）", async () => {
    await insertShops([{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]);
    const google = fakeGoogle({ [pid(2)]: { status: 429 } });
    const { log } = await run({ google });
    expect(google.calls).toEqual([pid(1), pid(2)]);
    expect(await shop(1)).toMatchObject({ location_fetched_at: toDbDateTime(NOW) });
    for (const id of [2, 3, 4]) expect(await shop(id)).toMatchObject({ location_checked_at: null, location_fetched_at: null });
    expect(log).toMatchObject({ due: 4, fetched: 1, stopped: "quota" });
    // 次の回に、残りを取り直す
    const next = fakeGoogle();
    await run({ google: next, now: new Date(NOW.getTime() + HOUR) });
    expect(next.calls).toEqual([pid(2), pid(3), pid(4)]);
  });

  it("キーが拒まれた（denied）ら、同じく書かずに終え、ログに stopped: denied を出す", async () => {
    await insertShops([{ id: 1 }, { id: 2 }]);
    const google = fakeGoogle({ [pid(1)]: { status: 403 } });
    const { log } = await run({ google });
    expect(google.calls).toEqual([pid(1)]);
    expect(await shop(1)).toMatchObject({ location_checked_at: null });
    expect(log).toMatchObject({ fetched: 0, stopped: "denied" });
  });

  it("1つの店の書き込みが失敗しても、ほかの店の結果は残る。失敗した店は次の回にもう一度選ばれる", async () => {
    await insertShops([{ id: 1 }, { id: 2 }, { id: 3 }]);
    // 店 2 の問い合わせ日時を書く更新だけを止める（合成の失敗）
    await env.DB.prepare(
      `CREATE TRIGGER "fail_shop_2" BEFORE UPDATE ON "izakayas" WHEN OLD."id" = 2 AND NEW."location_checked_at" IS NOT OLD."location_checked_at" BEGIN SELECT RAISE(ABORT, 'synthetic write failure'); END`,
    ).run();
    let log: RefreshLog;
    let lines: string[];
    try {
      ({ log, lines } = await run());
    } finally {
      await env.DB.prepare(`DROP TRIGGER "fail_shop_2"`).run();
    }
    expect(await shop(1)).toMatchObject({ location_fetched_at: toDbDateTime(NOW) });
    expect(await shop(2)).toMatchObject({ location_fetched_at: null, location_checked_at: null });
    expect(await shop(3)).toMatchObject({ location_fetched_at: toDbDateTime(NOW) });
    expect(log).toMatchObject({ fetched: 2, writeFailed: 1, writeFailedIds: [2] });
    expect(lines.join("\n")).not.toContain("synthetic write failure");
    await expectCoordsConsistent();
    const next = fakeGoogle();
    await run({ google: next, now: new Date(NOW.getTime() + HOUR) });
    expect(next.calls).toEqual([pid(2)]);
  });
});

describe("1回の上限と並び順（シナリオ 5、FR-032）", () => {
  it("11 店が対象でも 10 店だけ問い合わせる。座標の無い店（番号の順）→ 取得の古い順。D1 に当てる文は 12 まで（R-11）", async () => {
    // 1〜9 は 29〜21 日前に取得、10・11 は座標が無い
    await insertShops([
      ...Array.from({ length: 9 }, (_, i) => ({ id: i + 1, fetchedAt: ago((29 - i) * DAY) })),
      { id: 10 },
      { id: 11 },
    ]);
    const counting = countingDb(env.DB);
    const google = fakeGoogle();
    const { log } = await run({ google, db: counting.db });
    expect(LOCATION_REFRESH_LIMIT).toBe(10);
    expect(google.calls).toEqual([10, 11, 1, 2, 3, 4, 5, 6, 7, 8].map(pid));
    expect(log).toMatchObject({ due: 10, fetched: 10 });
    expect(counting.count()).toBeLessThanOrEqual(12);
    expect((await shop(9)).location_checked_at).toBeNull();
  });
});

describe("place_id の確認（シナリオ 7、FR-031）", () => {
  it("Google が別の place_id を返したら置き換える。sheet_place_id は変えない", async () => {
    await insertShops([{ id: 1 }]);
    const google = fakeGoogle({ [pid(1)]: { status: 200, id: pid(901), location: coords(1) } });
    const { log } = await run({ google });
    expect(await shop(1)).toMatchObject({ place_id: pid(901), sheet_place_id: pid(1), place_id_status: null, lat: coords(1).latitude });
    expect(log).toMatchObject({ fetched: 1, placeIdReplaced: 1, conflict: 0 });
  });

  it("置き換えると、ほかの店の place_id か sheet_place_id と同じになるときは、変えずに conflict を残す（座標は書く）", async () => {
    await insertShops([
      { id: 1 },
      { id: 2 },
      { id: 3 },
      // 店 4 は、定期の処理が place_id を置き換えた店（sheet_place_id はテーブルで選んだ ID のまま）
      { id: 4, placeId: pid(951), sheetPlaceId: pid(950), fetchedAt: ago(DAY) },
    ]);
    const google = fakeGoogle({
      [pid(1)]: { status: 200, id: pid(3), location: coords(1) },
      [pid(2)]: { status: 200, id: pid(950), location: coords(2) },
    });
    const { log } = await run({ google });
    expect(await shop(1)).toMatchObject({ place_id: pid(1), place_id_status: "conflict", lat: coords(1).latitude, location_fetched_at: toDbDateTime(NOW) });
    expect(await shop(2)).toMatchObject({ place_id: pid(2), place_id_status: "conflict" });
    expect(await shop(3)).toMatchObject({ place_id: pid(3), place_id_status: null });
    expect(log).toMatchObject({ fetched: 3, placeIdReplaced: 0, conflict: 2, conflictIds: [1, 2] });
    await expectCoordsConsistent();
  });

  it("見つからない（404）店は、place_id と座標を変えずに not_found を残し、番号を報告する。次に成功したら印を消す", async () => {
    await insertShops([{ id: 1, fetchedAt: ago(22 * DAY) }, { id: 2 }]);
    const google = fakeGoogle({ [pid(1)]: { status: 404 } });
    const { log } = await run({ google });
    expect(await shop(1)).toMatchObject({
      place_id: pid(1),
      place_id_status: "not_found",
      lat: coords(501).latitude,
      location_fetched_at: toDbDateTime(ago(22 * DAY)),
      location_checked_at: toDbDateTime(NOW),
    });
    expect(log).toMatchObject({ notFound: 1, notFoundIds: [1], fetched: 1 });
    // 1日後には、もう一度問い合わせる
    const later = new Date(NOW.getTime() + DAY);
    const next = fakeGoogle();
    await run({ google: next, now: later });
    expect(next.calls).toEqual([pid(1)]);
    expect(await shop(1)).toMatchObject({ place_id_status: null, location_fetched_at: toDbDateTime(later) });
  });
});

describe("選んだ後に place_id が変わった店（取り込みが選び直した。レビューの LOW-1）", () => {
  it("どの答え（同じ ID・別の ID・見つからない・失敗）でも、座標・問い合わせ日時・確認の結果・place_id を書かない", async () => {
    await insertShops([{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]);
    const answers: Record<number, Answer> = {
      1: { status: 200 },
      2: { status: 200, id: pid(902), location: coords(2) },
      3: { status: 404 },
      4: { status: 500 },
    };
    // Google に問い合わせている間に、取り込みが place_id を選び直した（座標などを消して、新しい ID を書いた）
    const fetchFn = (async (input: string | URL | Request) => {
      const placeId = decodeURIComponent(new URL(String(input)).pathname.replace(/^\/v1\/places\//, ""));
      const n = Number(placeId.slice(-4));
      await env.DB.prepare(`UPDATE "izakayas" SET "place_id" = ?1, "sheet_place_id" = ?1 WHERE "id" = ?2`).bind(pid(700 + n), n).run();
      const answer = answers[n]!;
      if (answer === "timeout" || answer.status !== 200) return new Response("{}", { status: answer === "timeout" ? 500 : answer.status });
      return Response.json({ id: answer.id ?? placeId, location: answer.location ?? coords(n) });
    }) as typeof fetch;
    const { log } = await run({ google: { fetch: fetchFn, calls: [], keys: [] } });
    for (const n of [1, 2, 3, 4]) {
      expect(await shop(n), `店 ${n}`).toMatchObject({
        place_id: pid(700 + n),
        sheet_place_id: pid(700 + n),
        lat: null,
        lng: null,
        location_fetched_at: null,
        location_checked_at: null,
        place_id_status: null,
      });
    }
    expect(log).toMatchObject({ due: 4, fetched: 0, placeIdReplaced: 0, notFound: 0, conflict: 0, failed: 0, writeFailed: 0 });
  });
});

describe("ログ（シナリオ 8、FR-035・FR-048・SC-004）", () => {
  it("1回に1行の JSON で、項目は契約のとおり。座標・店名・place_id・キー・Google の応答の本文は出さない", async () => {
    await insertShops([
      { id: 1 },
      { id: 2, fetchedAt: ago(31 * DAY) },
      { id: 3 },
      { id: 4 },
      { id: 5 },
      { id: 6 },
    ]);
    await insertShops([{ id: 7, placeId: pid(970), sheetPlaceId: pid(970) }]);
    const google = fakeGoogle({
      [pid(2)]: { status: 404 },
      [pid(3)]: { status: 200, id: pid(970), location: coords(3) },
      [pid(4)]: "timeout",
      [pid(5)]: { status: 200, id: pid(905), location: coords(5) },
    });
    const { log, lines } = await run({ google });
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual(
      [
        "type",
        "job",
        "keyMissing",
        "cleared",
        "due",
        "fetched",
        "placeIdReplaced",
        "notFound",
        "conflict",
        "failed",
        "writeFailed",
        "stopped",
        "notFoundIds",
        "conflictIds",
        "failedIds",
        "writeFailedIds",
        "ms",
      ].sort(),
    );
    expect(parsed).toEqual({ ...log });
    expect(parsed).toMatchObject({
      type: "scheduled",
      job: "location-refresh",
      keyMissing: false,
      cleared: 1,
      due: 7,
      placeIdReplaced: 1,
      notFound: 1,
      notFoundIds: [2],
      conflict: 1,
      conflictIds: [3],
      failed: 1,
      failedIds: [4],
      writeFailed: 0,
      stopped: null,
    });
    expect(typeof parsed.ms).toBe("number");
    for (const secret of ["synthetic-place-", "架空酒場", KEY, "GOOGLE-BODY-MARKER", "34.6", "135.5"]) {
      expect(lines[0]).not.toContain(secret);
    }
  });
});

describe("キーの読み方（workers/app.ts の scheduled が使う）", () => {
  it("secret の PLACES_SERVER_KEY が空でない文字列のときだけキーとして返す", () => {
    expect(placesServerKey({ PLACES_SERVER_KEY: KEY })).toBe(KEY);
    expect(placesServerKey({ PLACES_SERVER_KEY: "" })).toBeUndefined();
    expect(placesServerKey({ PLACES_SERVER_KEY: 1 })).toBeUndefined();
    expect(placesServerKey({})).toBeUndefined();
  });
});
