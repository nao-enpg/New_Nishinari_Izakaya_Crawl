// Google の店の情報の呼び出し口（app/lib/google-places.ts。specs/002-data-migration の FR-036、research.md R-08、
// contracts/location-refresh.md の「呼び出し口」）。fetch を差し替えて、送るものと結果の種類を確かめる。Google には問い合わせない。
import { describe, expect, it } from "vitest";

import { PLACES_TIMEOUT_MS, getPlace, searchText } from "../app/lib/google-places";

const KEY = "TEST-KEY-should-not-leak";
const BODY_MARKER = "BODY-should-not-leak";

type Call = { url: string; method: string; headers: Headers; body: string | null; signal: AbortSignal | null };

/** 呼ばれた内容を記録する偽の fetch。this 付きで呼ばれたら、workerd と同じく「Illegal invocation」で失敗する */
function fakeFetch(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = async function (this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
    const call: Call = {
      url: String(input),
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: typeof init?.body === "string" ? init.body : null,
      signal: init?.signal ?? null,
    };
    calls.push(call);
    return respond(call);
  } as typeof fetch;
  return { fetch: fn, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const errorBody = (status: number, code: string) => json({ error: { code: status, message: BODY_MARKER, status: code } }, status);

const RECT = { low: { latitude: 34.63, longitude: 135.49 }, high: { latitude: 34.66, longitude: 135.52 } };

describe("getPlace（Place Details (New)）", () => {
  it("送り先・キー・項目・言語を送り、キーを URL に載せない", async () => {
    const f = fakeFetch(() => json({ id: "synthetic-place-0001", location: { latitude: 34.65, longitude: 135.5 } }));
    const r = await getPlace({ apiKey: KEY, placeId: "synthetic-place-0001", fetch: f.fetch });
    expect(r).toEqual({ ok: true, value: { id: "synthetic-place-0001", location: { latitude: 34.65, longitude: 135.5 } } });
    expect(f.calls).toHaveLength(1);
    const call = f.calls[0]!;
    expect(call.method).toBe("GET");
    expect(call.url).toBe("https://places.googleapis.com/v1/places/synthetic-place-0001?languageCode=ja");
    expect(call.url).not.toContain(KEY);
    expect(call.headers.get("X-Goog-Api-Key")).toBe(KEY);
    expect(call.headers.get("X-Goog-FieldMask")).toBe("id,location");
    expect(call.signal).toBeInstanceOf(AbortSignal);
  });

  it("place_id は URL の中で符号化する", async () => {
    const f = fakeFetch(() => json({ id: "a/b" }));
    await getPlace({ apiKey: KEY, placeId: "a/b?c", fetch: f.fetch });
    expect(f.calls[0]!.url).toBe("https://places.googleapis.com/v1/places/a%2Fb%3Fc?languageCode=ja");
  });

  it("座標の無い応答は location を null にする", async () => {
    const f = fakeFetch(() => json({ id: "synthetic-place-0002" }));
    const r = await getPlace({ apiKey: KEY, placeId: "synthetic-place-0002", fetch: f.fetch });
    expect(r).toEqual({ ok: true, value: { id: "synthetic-place-0002", location: null } });
  });

  it("形の違う応答（id が無い・座標が数でない）は other", async () => {
    for (const body of [{}, { id: 1 }, { id: "x", location: { latitude: "34", longitude: 135 } }]) {
      const f = fakeFetch(() => json(body));
      const r = await getPlace({ apiKey: KEY, placeId: "x", fetch: f.fetch });
      expect(r).toEqual({ ok: false, kind: "other", status: 200 });
    }
  });
});

describe("searchText（Text Search (New)）", () => {
  it("送り先・キー・項目・言語・矩形（locationRestriction）・件数を送る", async () => {
    const f = fakeFetch(() =>
      json({
        places: [
          { id: "synthetic-place-0001", googleMapsUri: "https://maps.google.com/?cid=123&g_mp=x" },
          { id: "synthetic-place-0002" },
        ],
      }),
    );
    const r = await searchText({ apiKey: KEY, textQuery: "合成の店", area: { restrict: RECT }, fetch: f.fetch });
    expect(r).toEqual({
      ok: true,
      value: [
        { id: "synthetic-place-0001", googleMapsUri: "https://maps.google.com/?cid=123&g_mp=x" },
        { id: "synthetic-place-0002", googleMapsUri: null },
      ],
    });
    const call = f.calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://places.googleapis.com/v1/places:searchText");
    expect(call.headers.get("X-Goog-Api-Key")).toBe(KEY);
    expect(call.headers.get("X-Goog-FieldMask")).toBe("places.id,places.googleMapsUri");
    expect(call.headers.get("Content-Type")).toBe("application/json");
    expect(JSON.parse(call.body ?? "")).toEqual({
      textQuery: "合成の店",
      languageCode: "ja",
      pageSize: 5,
      locationRestriction: { rectangle: RECT },
    });
  });

  it("範囲を寄せるだけの指定（locationBias）も送れる", async () => {
    const f = fakeFetch(() => json({}));
    const r = await searchText({ apiKey: KEY, textQuery: "合成の店", area: { bias: RECT }, fetch: f.fetch });
    // 候補が無いとき、Google は places を省く
    expect(r).toEqual({ ok: true, value: [] });
    expect(JSON.parse(f.calls[0]!.body ?? "")).toEqual({
      textQuery: "合成の店",
      languageCode: "ja",
      pageSize: 5,
      locationBias: { rectangle: RECT },
    });
  });
});

describe("失敗の種類（状態コードから）", () => {
  it.each([
    [404, "NOT_FOUND", "not_found"],
    [429, "RESOURCE_EXHAUSTED", "quota"],
    [403, "PERMISSION_DENIED", "denied"],
    [401, "UNAUTHENTICATED", "denied"],
    [400, "INVALID_ARGUMENT", "invalid"],
    [500, "INTERNAL", "other"],
    [503, "UNAVAILABLE", "other"],
  ] as const)("%i（%s）は %s", async (status, code, kind) => {
    const f = fakeFetch(() => errorBody(status, code));
    const place = await getPlace({ apiKey: KEY, placeId: "x", fetch: f.fetch });
    const search = await searchText({ apiKey: KEY, textQuery: "x", area: { restrict: RECT }, fetch: f.fetch });
    expect(place).toEqual({ ok: false, kind, status });
    expect(search).toEqual({ ok: false, kind, status });
  });

  it("200 でも本文が JSON でなければ other", async () => {
    const f = fakeFetch(() => new Response(`<html>${BODY_MARKER}</html>`, { status: 200 }));
    expect(await getPlace({ apiKey: KEY, placeId: "x", fetch: f.fetch })).toEqual({ ok: false, kind: "other", status: 200 });
  });

  it("つながらないときは other（状態コードなし）", async () => {
    const f = fakeFetch(() => {
      throw new TypeError(`network error ${BODY_MARKER}`);
    });
    expect(await getPlace({ apiKey: KEY, placeId: "x", fetch: f.fetch })).toEqual({ ok: false, kind: "other" });
  });
});

describe("時間切れ", () => {
  it("既定は 5 秒", () => {
    expect(PLACES_TIMEOUT_MS).toBe(5000);
  });

  it("時間内に応えなければ timeout（やり直さない）", async () => {
    const f = fakeFetch(
      (call) =>
        new Promise<Response>((_resolve, reject) => {
          call.signal?.addEventListener("abort", () => reject(call.signal?.reason));
        }),
    );
    const r = await getPlace({ apiKey: KEY, placeId: "x", fetch: f.fetch, timeoutMs: 20 });
    expect(r).toEqual({ ok: false, kind: "timeout" });
    expect(f.calls).toHaveLength(1);
  });
});

describe("結果に、キー・応答の本文・URL を入れない（ログに出さないため。FR-035）", () => {
  it.each([200, 400, 403, 404, 429, 500])("状態コード %i", async (status) => {
    const f = fakeFetch(() =>
      status === 200 ? new Response(BODY_MARKER, { status }) : errorBody(status, `CODE ${BODY_MARKER}`),
    );
    for (const r of [
      await getPlace({ apiKey: KEY, placeId: "synthetic-place-0001", fetch: f.fetch }),
      await searchText({ apiKey: KEY, textQuery: "x", area: { restrict: RECT }, fetch: f.fetch }),
    ]) {
      const text = JSON.stringify(r);
      expect(text).not.toContain(KEY);
      expect(text).not.toContain(BODY_MARKER);
      expect(text).not.toContain("googleapis");
      expect(text).not.toContain("synthetic-place-0001");
    }
  });
});
