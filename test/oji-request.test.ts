// 要求の本文の単体テスト（app/lib/oji/request.server.ts の parseStartBody・parseAnswerBody。
// specs/010-oji-consult の contracts/http.md の 2・3、research.md R-05、tasks.md T005）。
// 本文は JSON で 1,024 バイトまで、決めた項目だけ（zod の strict）。どの誤りも invalid にする。
import { describe, expect, it } from "vitest";

import { OJI_BODY_MAX_BYTES, parseAnswerBody, parseOthersBody, parsePickBody, parseStartBody } from "../app/lib/oji/request.server";

const ORIGIN = "https://example.com";
const UUID = "3f2a6c1e-8b4d-4e0a-9c2f-1a2b3c4d5e6f";

function jsonRequest(path: string, body: string, contentType: string | null = "application/json"): Request {
  const headers: Record<string, string> = {};
  if (contentType !== null) headers["Content-Type"] = contentType;
  return new Request(`${ORIGIN}${path}`, { method: "POST", headers, body });
}

const start = (body: unknown, contentType?: string | null) =>
  parseStartBody(jsonRequest("/oji/consultations", typeof body === "string" ? body : JSON.stringify(body), contentType));
const answer = (body: unknown, contentType?: string | null) =>
  parseAnswerBody(jsonRequest("/oji/answers", typeof body === "string" ? body : JSON.stringify(body), contentType));
const pick = (body: unknown, contentType?: string | null) =>
  parsePickBody(jsonRequest("/oji/pick", typeof body === "string" ? body : JSON.stringify(body), contentType));
const others = (body: unknown, contentType?: string | null) =>
  parseOthersBody(jsonRequest("/oji/others", typeof body === "string" ? body : JSON.stringify(body), contentType));

describe("本文の上限", () => {
  it("上限は 1,024 バイト", () => {
    expect(OJI_BODY_MAX_BYTES).toBe(1_024);
  });
});

describe("parseStartBody（相談を始める）", () => {
  it("正しい本文はそのまま読める（ja と en）", async () => {
    expect(await start({ requestId: UUID, locale: "ja" })).toEqual({ ok: true, body: { requestId: UUID, locale: "ja" } });
    expect(await start({ requestId: UUID, locale: "en" })).toEqual({ ok: true, body: { requestId: UUID, locale: "en" } });
  });

  it("Content-Type に charset が付いていても読める", async () => {
    expect(await start({ requestId: UUID, locale: "ja" }, "application/json; charset=utf-8")).toMatchObject({ ok: true });
  });

  it("1,024 バイトを超える本文は invalid（中身が正しくても）", async () => {
    const padded = `{"requestId":"${UUID}","locale":"ja"}${" ".repeat(1_025)}`;
    expect(new TextEncoder().encode(padded).byteLength).toBeGreaterThan(1_024);
    expect(await start(padded)).toEqual({ ok: false, error: "invalid" });
  });

  it("申告された長さ（Content-Length）が上限を超えるなら、読まずに invalid", async () => {
    const request = new Request(`${ORIGIN}/oji/consultations`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": "5000" },
      body: JSON.stringify({ requestId: UUID, locale: "ja" }),
    });
    expect(await parseStartBody(request)).toEqual({ ok: false, error: "invalid" });
  });

  it("JSON でない本文は invalid", async () => {
    expect(await start("requestId=x&locale=ja")).toEqual({ ok: false, error: "invalid" });
    expect(await start("")).toEqual({ ok: false, error: "invalid" });
  });

  it("Content-Type が JSON でないなら invalid（中身が正しい JSON でも）", async () => {
    const body = JSON.stringify({ requestId: UUID, locale: "ja" });
    expect(await start(body, "text/plain")).toEqual({ ok: false, error: "invalid" });
    expect(await start(body, "application/x-www-form-urlencoded")).toEqual({ ok: false, error: "invalid" });
    expect(await start(body, null)).toEqual({ ok: false, error: "invalid" });
  });

  it("ほかの項目がある本文は invalid（strict）", async () => {
    expect(await start({ requestId: UUID, locale: "ja", userId: 1 })).toEqual({ ok: false, error: "invalid" });
  });

  it("項目が足りない本文は invalid", async () => {
    expect(await start({ requestId: UUID })).toEqual({ ok: false, error: "invalid" });
    expect(await start({ locale: "ja" })).toEqual({ ok: false, error: "invalid" });
  });

  it("requestId が UUID の形でなければ invalid", async () => {
    for (const requestId of ["", "not-a-uuid", "3f2a6c1e8b4d4e0a9c2f1a2b3c4d5e6f", 12345, null]) {
      expect(await start({ requestId, locale: "ja" }), String(requestId)).toEqual({ ok: false, error: "invalid" });
    }
  });

  it("locale が ja と en 以外なら invalid", async () => {
    for (const locale of ["fr", "JA", "", null, 1]) {
      expect(await start({ requestId: UUID, locale }), String(locale)).toEqual({ ok: false, error: "invalid" });
    }
  });

  it("配列や数の本文は invalid", async () => {
    expect(await start([UUID, "ja"])).toEqual({ ok: false, error: "invalid" });
    expect(await start(1)).toEqual({ ok: false, error: "invalid" });
    expect(await start(null)).toEqual({ ok: false, error: "invalid" });
  });
});

describe("parseAnswerBody（答える）", () => {
  it("正しい本文はそのまま読める", async () => {
    expect(await answer({ consultationId: 12, turn: 1, choice: 0 })).toEqual({
      ok: true,
      body: { consultationId: 12, turn: 1, choice: 0 },
    });
    expect(await answer({ consultationId: 999_999_999, turn: 3, choice: 4 })).toEqual({
      ok: true,
      body: { consultationId: 999_999_999, turn: 3, choice: 4 },
    });
  });

  it("1,024 バイトを超える本文は invalid", async () => {
    const padded = `{"consultationId":1,"turn":1,"choice":0}${" ".repeat(1_025)}`;
    expect(await answer(padded)).toEqual({ ok: false, error: "invalid" });
  });

  it("JSON でない・Content-Type が JSON でない本文は invalid", async () => {
    expect(await answer("consultationId=1")).toEqual({ ok: false, error: "invalid" });
    expect(await answer(JSON.stringify({ consultationId: 1, turn: 1, choice: 0 }), "text/plain")).toEqual({ ok: false, error: "invalid" });
  });

  it("ほかの項目がある本文は invalid（strict）", async () => {
    expect(await answer({ consultationId: 1, turn: 1, choice: 0, answer: "自由な文" })).toEqual({ ok: false, error: "invalid" });
  });

  it("consultationId が 1〜999,999,999 の外なら invalid", async () => {
    for (const consultationId of [0, -1, 1_000_000_000]) {
      expect(await answer({ consultationId, turn: 1, choice: 0 }), String(consultationId)).toEqual({ ok: false, error: "invalid" });
    }
  });

  it("turn が 1〜3 の外なら invalid", async () => {
    for (const turn of [0, 4, -1]) {
      expect(await answer({ consultationId: 1, turn, choice: 0 }), String(turn)).toEqual({ ok: false, error: "invalid" });
    }
  });

  it("choice が 0〜4 の外なら invalid", async () => {
    for (const choice of [-1, 5, 100]) {
      expect(await answer({ consultationId: 1, turn: 1, choice }), String(choice)).toEqual({ ok: false, error: "invalid" });
    }
  });

  it("数でない値（文字の \"0\"・小数・null・真偽）は invalid", async () => {
    expect(await answer({ consultationId: "1", turn: 1, choice: 0 })).toEqual({ ok: false, error: "invalid" });
    expect(await answer({ consultationId: 1, turn: "1", choice: 0 })).toEqual({ ok: false, error: "invalid" });
    expect(await answer({ consultationId: 1, turn: 1, choice: "0" })).toEqual({ ok: false, error: "invalid" });
    expect(await answer({ consultationId: 1.5, turn: 1, choice: 0 })).toEqual({ ok: false, error: "invalid" });
    expect(await answer({ consultationId: 1, turn: 1, choice: 0.5 })).toEqual({ ok: false, error: "invalid" });
    expect(await answer({ consultationId: 1, turn: 1, choice: null })).toEqual({ ok: false, error: "invalid" });
    expect(await answer({ consultationId: 1, turn: true, choice: 0 })).toEqual({ ok: false, error: "invalid" });
  });
});

// ここから F11（specs/011-oji-variety の contracts/http.md の きまぐれ・ほかの店も、tasks.md T009）。
// 本文の決まり（JSON・1,024 バイトまで・strict）は F10 と同じ。経路の名前はテストの Request の URL に書くだけ（読み方は URL を見ない）。
describe("parsePickBody（きまぐれ）", () => {
  it("正しい本文はそのまま読める", async () => {
    expect(await pick({ consultationId: 12 })).toEqual({ ok: true, body: { consultationId: 12 } });
    expect(await pick({ consultationId: 999_999_999 })).toEqual({ ok: true, body: { consultationId: 999_999_999 } });
  });

  it("consultationId が無い・1〜999,999,999 の外・整数でない・文字なら invalid", async () => {
    for (const consultationId of [0, -1, 1_000_000_000, 1.5, "12", null, true]) {
      expect(await pick({ consultationId }), String(consultationId)).toEqual({ ok: false, error: "invalid" });
    }
    expect(await pick({})).toEqual({ ok: false, error: "invalid" });
  });

  it("ほかの項目がある本文は invalid（strict。答えの番号・回・ユーザーの番号を受けない）", async () => {
    expect(await pick({ consultationId: 1, choice: 0 })).toEqual({ ok: false, error: "invalid" });
    expect(await pick({ consultationId: 1, round: 1 })).toEqual({ ok: false, error: "invalid" });
    expect(await pick({ consultationId: 1, userId: 1 })).toEqual({ ok: false, error: "invalid" });
  });

  it("1,024 バイトを超える・JSON でない・Content-Type が JSON でない本文は invalid", async () => {
    expect(await pick(`{"consultationId":1}${" ".repeat(1_025)}`)).toEqual({ ok: false, error: "invalid" });
    expect(await pick("consultationId=1")).toEqual({ ok: false, error: "invalid" });
    expect(await pick(JSON.stringify({ consultationId: 1 }), "text/plain")).toEqual({ ok: false, error: "invalid" });
  });
});

describe("parseOthersBody（ほかの店も）", () => {
  it("正しい本文はそのまま読める（round は 1 と 2）", async () => {
    expect(await others({ consultationId: 12, round: 1 })).toEqual({ ok: true, body: { consultationId: 12, round: 1 } });
    expect(await others({ consultationId: 12, round: 2 })).toEqual({ ok: true, body: { consultationId: 12, round: 2 } });
  });

  it("round が 1・2 でない・無い・文字なら invalid", async () => {
    for (const round of [0, 3, -1, 1.5, "1", null]) {
      expect(await others({ consultationId: 12, round }), String(round)).toEqual({ ok: false, error: "invalid" });
    }
    expect(await others({ consultationId: 12 })).toEqual({ ok: false, error: "invalid" });
  });

  it("consultationId が 1〜999,999,999 の外・整数でないなら invalid", async () => {
    for (const consultationId of [0, 1_000_000_000, 2.5, "12"]) {
      expect(await others({ consultationId, round: 1 }), String(consultationId)).toEqual({ ok: false, error: "invalid" });
    }
  });

  it("ほかの項目がある本文は invalid（strict。除く店の番号を受けない）", async () => {
    expect(await others({ consultationId: 1, round: 1, exclude: [3] })).toEqual({ ok: false, error: "invalid" });
  });

  it("1,024 バイトを超える・JSON でない・Content-Type が JSON でない本文は invalid", async () => {
    expect(await others(`{"consultationId":1,"round":1}${" ".repeat(1_025)}`)).toEqual({ ok: false, error: "invalid" });
    expect(await others("consultationId=1&round=1")).toEqual({ ok: false, error: "invalid" });
    expect(await others(JSON.stringify({ consultationId: 1, round: 1 }), "text/plain")).toEqual({ ok: false, error: "invalid" });
  });
});
