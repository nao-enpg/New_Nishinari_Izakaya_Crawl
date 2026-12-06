// 照合と振り分け（scripts/migrate/lib/places-match.ts）のテスト（specs/002-data-migration の research.md S-05・R-13、
// contracts/izakaya-places-table.md の「道具の振る舞い」、spec の US2 の 1・2・6）。
// Google への通信（Text Search と短縮リンク）は fetch を差し替える。place_id・CID・URL はすべて合成のもの。

import { describe, expect, it } from "vitest";

import { SEARCH_AREA, cidFromShopLink, matchAll, matchShop, type MatchTarget } from "../lib/places-match.ts";
import { candidateLink, oldShopLink } from "../lib/places-sheet.ts";

type Place = { id: string; googleMapsUri?: string; displayName?: unknown; formattedAddress?: string; location?: unknown };

const uri = (cid: string) => `https://maps.google.com/?cid=${cid}&g_mp=synthetic`;

/** Google が返しうる余計な項目（頼んでいないが、来ても保存しないことを確かめる） */
const EXTRA = { displayName: { text: "グーグルの店名" }, formattedAddress: "大阪市西成区架空1-2-3", location: { latitude: 34.6461, longitude: 135.4987 } };

type SearchCall = { textQuery: string; restrict: unknown; bias: unknown; apiKey: string | null; fieldMask: string | null; url: string };

type Responder = (call: SearchCall, n: number) => Response | Promise<Response> | "timeout";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function fakeGoogle(respond: Responder, links: Record<string, Response | (() => Response)> = {}) {
  const searches: SearchCall[] = [];
  const linkCalls: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    try {
      await Promise.resolve();
      if (url === "https://places.googleapis.com/v1/places:searchText") {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        const headers = new Headers(init?.headers);
        const call: SearchCall = {
          textQuery: String(body.textQuery),
          restrict: body.locationRestriction,
          bias: body.locationBias,
          apiKey: headers.get("X-Goog-Api-Key"),
          fieldMask: headers.get("X-Goog-FieldMask"),
          url,
        };
        searches.push(call);
        const r = await respond(call, searches.length);
        if (r === "timeout") throw new DOMException("timed out", "TimeoutError");
        return r;
      }
      linkCalls.push(url);
      expect(init?.redirect).toBe("manual");
      const link = links[url];
      if (!link) throw new TypeError("fetch failed");
      return typeof link === "function" ? link() : link;
    } finally {
      inFlight--;
    }
  }) as typeof fetch;
  return { fetch: fetchFn, searches, linkCalls, maxInFlight: () => maxInFlight };
}

const places = (list: Place[]) => json({ places: list });
const redirect = (location: string, status = 302) => new Response(null, { status, headers: { Location: location } });

const base = { apiKey: "SYNTHETIC-KEY" };

describe("1つの店の照合（matchShop）", () => {
  it("旧 URL の CID と一致する候補がちょうど1つなら「確定」。頼む項目は id と googleMapsUri だけ、キーはヘッダーで送る", async () => {
    const g = fakeGoogle(() =>
      places([
        { id: "synthetic-place-A", googleMapsUri: uri("111"), ...EXTRA },
        { id: "synthetic-place-B", googleMapsUri: uri("222"), ...EXTRA },
      ]),
    );
    const r = await matchShop({ ...base, name: "架空酒場 いろは", cid: "222", fetch: g.fetch });
    expect(r).toEqual({ kind: "confirmed", placeId: "synthetic-place-B", candidates: ["synthetic-place-B", "synthetic-place-A"], calls: 1 });
    expect(g.searches).toHaveLength(1);
    expect(g.searches[0]).toMatchObject({
      textQuery: "架空酒場 いろは",
      restrict: { rectangle: SEARCH_AREA },
      bias: undefined,
      apiKey: "SYNTHETIC-KEY",
      fieldMask: "places.id,places.googleMapsUri",
    });
    expect(g.searches[0]!.url).not.toContain("SYNTHETIC-KEY");
    // Google の店名・住所・座標は、結果のどこにも無い
    const text = JSON.stringify(r);
    for (const v of ["グーグルの店名", "大阪市西成区", "34.6461", "135.4987"]) expect(text).not.toContain(v);
  });

  it("矩形の中に候補が無ければ、寄せる指定でもう1回探す", async () => {
    const g = fakeGoogle((call) => (call.restrict ? places([]) : places([{ id: "synthetic-place-C", googleMapsUri: uri("333") }])));
    const r = await matchShop({ ...base, name: "架空酒場 遠くの店", cid: "333", fetch: g.fetch });
    expect(r).toEqual({ kind: "confirmed", placeId: "synthetic-place-C", candidates: ["synthetic-place-C"], calls: 2 });
    expect(g.searches.map((s) => [s.restrict, s.bias])).toEqual([
      [{ rectangle: SEARCH_AREA }, undefined],
      [undefined, { rectangle: SEARCH_AREA }],
    ]);
  });

  it("2回とも候補が無ければ「候補なし」（Google が places を省いたときも）", async () => {
    const g = fakeGoogle((_c, n) => (n === 1 ? json({}) : places([])));
    expect(await matchShop({ ...base, name: "架空酒場 無い店", cid: "444", fetch: g.fetch })).toEqual({
      kind: "review",
      reason: "候補なし",
      candidates: [],
      calls: 2,
    });
  });

  it("CID の一致する候補が無ければ「CID が一致しない」。候補は Google の順に3つまで。CID の無い googleMapsUri は一致しない", async () => {
    const g = fakeGoogle(() =>
      places([
        { id: "synthetic-place-1", googleMapsUri: uri("901") },
        { id: "synthetic-place-2" },
        { id: "synthetic-place-3", googleMapsUri: "https://maps.google.com/?q=synthetic" },
        { id: "synthetic-place-4", googleMapsUri: uri("904") },
      ]),
    );
    expect(await matchShop({ ...base, name: "架空酒場 いろは", cid: "555", fetch: g.fetch })).toEqual({
      kind: "review",
      reason: "CID が一致しない",
      candidates: ["synthetic-place-1", "synthetic-place-2", "synthetic-place-3"],
      calls: 1,
    });
  });

  it("CID の一致する候補が2つ以上なら「一致が複数」。一致したものを先に並べる", async () => {
    const g = fakeGoogle(() =>
      places([
        { id: "synthetic-place-1", googleMapsUri: uri("901") },
        { id: "synthetic-place-2", googleMapsUri: uri("666") },
        { id: "synthetic-place-3", googleMapsUri: uri("901") },
        { id: "synthetic-place-4", googleMapsUri: uri("666") },
      ]),
    );
    expect(await matchShop({ ...base, name: "架空酒場 いろは", cid: "666", fetch: g.fetch })).toEqual({
      kind: "review",
      reason: "一致が複数",
      candidates: ["synthetic-place-2", "synthetic-place-4", "synthetic-place-1"],
      calls: 1,
    });
  });

  it("旧 URL に CID が無ければ、店名で探して候補を並べ、「CID が無い」", async () => {
    const g = fakeGoogle(() => places([{ id: "synthetic-place-1", googleMapsUri: uri("901") }]));
    expect(await matchShop({ ...base, name: "架空酒場 いろは", cid: null, fetch: g.fetch })).toEqual({
      kind: "review",
      reason: "CID が無い",
      candidates: ["synthetic-place-1"],
      calls: 1,
    });
  });

  it.each([
    ["5xx", () => json({ error: "synthetic" }, 500)],
    ["400", () => json({ error: "synthetic" }, 400)],
    ["時間切れ", () => "timeout" as const],
    ["解釈できない応答", () => new Response("not json", { status: 200 })],
  ])("Google の失敗（%s）は「取得の失敗」", async (_label, make) => {
    const g = fakeGoogle(make);
    expect(await matchShop({ ...base, name: "架空酒場 いろは", cid: "111", fetch: g.fetch })).toEqual({
      kind: "review",
      reason: "取得の失敗",
      candidates: [],
      calls: 1,
    });
  });

  it("上限（429）とキーの拒否（403・401）は、それぞれ quota と denied を返す（並べる側が止め方を決める）", async () => {
    expect(await matchShop({ ...base, name: "x", cid: "1", fetch: fakeGoogle(() => json({}, 429)).fetch })).toEqual({ kind: "quota", calls: 1 });
    expect(await matchShop({ ...base, name: "x", cid: "1", fetch: fakeGoogle(() => json({}, 403)).fetch })).toEqual({ kind: "denied", calls: 1 });
    expect(await matchShop({ ...base, name: "x", cid: "1", fetch: fakeGoogle(() => json({}, 401)).fetch })).toEqual({ kind: "denied", calls: 1 });
    // 寄せる指定の2回目で上限に当たったときも
    const g = fakeGoogle((_c, n) => (n === 1 ? places([]) : json({}, 429)));
    expect(await matchShop({ ...base, name: "x", cid: "1", fetch: g.fetch })).toEqual({ kind: "quota", calls: 2 });
  });
});

describe("店のリンクから CID を取る（cidFromShopLink）", () => {
  it("CID かフィーチャー ID が入った URL なら、問い合わせずに取る", async () => {
    const g = fakeGoogle(() => places([]));
    expect(await cidFromShopLink("https://maps.google.com/?cid=12345", { fetch: g.fetch })).toEqual({ ok: true, cid: "12345" });
    expect(
      await cidFromShopLink("https://www.google.com/maps/place/x/data=!4m2!3m1!1s0x6000e0b2:0x6f", { fetch: g.fetch }),
    ).toEqual({ ok: true, cid: "111" });
    expect(g.linkCalls).toEqual([]);
  });

  it("短縮リンクは転送先をたどって CID を取る。転送先の URL（店名や座標が入る）は返さない", async () => {
    const g = fakeGoogle(() => places([]), {
      "https://maps.app.goo.gl/Synthetic1": redirect(
        "https://www.google.com/maps/place/%E6%9E%B6%E7%A9%BA/@34.6461,135.4987,17z/data=!4m6!3m5!1s0x6000e0b2:0x6f!8m2",
      ),
    });
    const r = await cidFromShopLink("https://maps.app.goo.gl/Synthetic1", { fetch: g.fetch });
    expect(r).toEqual({ ok: true, cid: "111" });
    expect(JSON.stringify(r)).not.toMatch(/34\.6461|maps\/place/);
    expect(g.linkCalls).toEqual(["https://maps.app.goo.gl/Synthetic1"]);
  });

  it("転送が何段か続いても、相対の転送先でもたどる", async () => {
    const g = fakeGoogle(() => places([]), {
      "https://maps.app.goo.gl/Synthetic2": redirect("https://www.google.com/maps?synthetic=1", 301),
      "https://www.google.com/maps?synthetic=1": redirect("/maps?cid=777"),
    });
    expect(await cidFromShopLink("https://maps.app.goo.gl/Synthetic2", { fetch: g.fetch })).toEqual({ ok: true, cid: "777" });
  });

  it("Google の場所でないリンク・URL でない文字・転送が止まらないリンク・CID の無い転送先は no_cid（Google の外には問い合わせない）", async () => {
    const loop: Record<string, Response | (() => Response)> = {};
    for (let i = 0; i < 10; i++) loop[`https://maps.app.goo.gl/Loop${i}`] = () => redirect(`https://maps.app.goo.gl/Loop${i + 1}`);
    const g = fakeGoogle(() => places([]), {
      ...loop,
      "https://maps.app.goo.gl/NoCid": redirect("https://www.google.com/maps/search/synthetic"),
      "https://www.google.com/maps/search/synthetic": new Response("ok", { status: 200 }),
      "https://maps.app.goo.gl/Elsewhere": redirect("https://example.invalid/?cid=1"),
    });
    for (const link of ["https://example.invalid/?x=1", "架空のメモ", "https://maps.app.goo.gl/Loop0", "https://maps.app.goo.gl/NoCid", "https://maps.app.goo.gl/Elsewhere"]) {
      expect(await cidFromShopLink(link, { fetch: g.fetch })).toEqual({ ok: false, reason: "no_cid" });
    }
    expect(g.linkCalls.some((u) => u.startsWith("https://example.invalid"))).toBe(false);
    expect(g.linkCalls.filter((u) => u.includes("Loop")).length).toBeLessThanOrEqual(5);
  });

  it("問い合わせが失敗したら failed", async () => {
    const g = fakeGoogle(() => places([]));
    expect(await cidFromShopLink("https://maps.app.goo.gl/Unreachable", { fetch: g.fetch })).toEqual({ ok: false, reason: "failed" });
  });
});

describe("並べて照合する（matchAll）", () => {
  const targets: MatchTarget[] = [
    { key: 1, name: "架空酒場 いろは", source: { cid: "111" } },
    { key: 2, name: "架空酒場 にほへ", source: { cid: "222" } },
    { key: 3, name: "架空酒場 とちり", source: { cid: "333" } },
  ];

  it("1件ずつ順に問い合わせる（並べない）", async () => {
    const g = fakeGoogle((call) => {
      const cid = { "架空酒場 いろは": "111", "架空酒場 にほへ": "222", "架空酒場 とちり": "333" }[call.textQuery]!;
      return places([{ id: `synthetic-place-${cid}`, googleMapsUri: uri(cid) }]);
    });
    const r = await matchAll(targets, { ...base, fetch: g.fetch });
    expect(r.kind).toBe("done");
    if (r.kind !== "done") return;
    expect([...r.outcomes.entries()]).toEqual([
      [1, { kind: "confirmed", placeId: "synthetic-place-111", candidates: ["synthetic-place-111"] }],
      [2, { kind: "confirmed", placeId: "synthetic-place-222", candidates: ["synthetic-place-222"] }],
      [3, { kind: "confirmed", placeId: "synthetic-place-333", candidates: ["synthetic-place-333"] }],
    ]);
    expect(r.quotaHit).toBe(false);
    expect(r.calls).toBe(3);
    expect(g.maxInFlight()).toBe(1);
  });

  it("上限に当たったら、その店と残りの店は問い合わせずに「取得の失敗」にして、全部を振り分けて終わる（US2 の 6）", async () => {
    const g = fakeGoogle((_c, n) => (n === 1 ? places([{ id: "synthetic-place-111", googleMapsUri: uri("111") }]) : json({}, 429)));
    const r = await matchAll(targets, { ...base, fetch: g.fetch });
    expect(r.kind).toBe("done");
    if (r.kind !== "done") return;
    expect(r.outcomes.get(1)).toMatchObject({ kind: "confirmed" });
    expect(r.outcomes.get(2)).toEqual({ kind: "review", reason: "取得の失敗", candidates: [] });
    expect(r.outcomes.get(3)).toEqual({ kind: "review", reason: "取得の失敗", candidates: [] });
    expect(r.quotaHit).toBe(true);
    expect(g.searches).toHaveLength(2);
  });

  it("キーが拒まれたら、すぐに止まる（何も返さない）", async () => {
    const g = fakeGoogle(() => json({}, 403));
    expect(await matchAll(targets, { ...base, fetch: g.fetch })).toEqual({ kind: "denied", calls: 1 });
    expect(g.searches).toHaveLength(1);
  });

  it("新しい店の行は、店のリンクから CID を取り、Nao の書いた店名で探す", async () => {
    const g = fakeGoogle(
      (call) => (call.textQuery === "架空酒場 新店" ? places([{ id: "synthetic-place-new", googleMapsUri: uri("111") }]) : places([])),
      {
        "https://maps.app.goo.gl/New1": redirect("https://www.google.com/maps/place/x/@34.6,135.5,17z/data=!1s0x1:0x6f"),
        "https://maps.app.goo.gl/NoCid": redirect("https://www.google.com/maps/search/synthetic"),
        "https://www.google.com/maps/search/synthetic": new Response("ok"),
      },
    );
    const r = await matchAll(
      [
        { key: 10, name: "架空酒場 新店", source: { link: "https://maps.app.goo.gl/New1" } },
        { key: 11, name: "架空酒場 新店", source: { link: "https://maps.app.goo.gl/NoCid" } },
        { key: 12, name: "架空酒場 新店", source: { link: "https://maps.app.goo.gl/Unreachable" } },
      ],
      { ...base, fetch: g.fetch },
    );
    expect(r.kind).toBe("done");
    if (r.kind !== "done") return;
    expect(r.outcomes.get(10)).toEqual({ kind: "confirmed", placeId: "synthetic-place-new", candidates: ["synthetic-place-new"] });
    // CID を取れなければ、候補を並べて「リンクから CID を取れない」
    expect(r.outcomes.get(11)).toEqual({ kind: "review", reason: "リンクから CID を取れない", candidates: ["synthetic-place-new"] });
    // リンクに届かなければ「取得の失敗」（Google には問い合わせない）
    expect(r.outcomes.get(12)).toEqual({ kind: "review", reason: "取得の失敗", candidates: [] });
    expect(g.searches).toHaveLength(2);
    expect(JSON.stringify([...r.outcomes.values()])).not.toMatch(/34\.6|maps\/place|maps\/search/);
  });
});

describe("矩形とリンク", () => {
  it("西成区とそのまわり（新世界・天王寺の一部）を含む矩形", () => {
    const inside = (lat: number, lng: number) =>
      SEARCH_AREA.low.latitude <= lat && lat <= SEARCH_AREA.high.latitude && SEARCH_AREA.low.longitude <= lng && lng <= SEARCH_AREA.high.longitude;
    expect(inside(34.6461, 135.4987)).toBe(true); // 西成区のあたり
    expect(inside(34.6525, 135.5063)).toBe(true); // 新世界のあたり
    expect(inside(34.6465, 135.5135)).toBe(true); // 天王寺駅のあたり
    expect(inside(34.7025, 135.4959)).toBe(false); // 梅田のあたり
  });

  it("旧の店のリンクは CID から、候補のリンクは Google の Maps URLs の形で作る", () => {
    expect(oldShopLink("12345")).toBe("https://maps.google.com/?cid=12345");
    expect(candidateLink("架空酒場 いろは&", "synthetic-place-0001")).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("架空酒場 いろは&")}&query_place_id=synthetic-place-0001`,
    );
  });
});
