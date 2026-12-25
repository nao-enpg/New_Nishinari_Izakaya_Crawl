// チェックインの決まり（app/lib/checkins/rules.ts。specs/024-izakaya-checkins の data-model.md の 6、research.md R-02・R-05・R-10・R-17、
// S-02 の A、tasks.md T002）。純粋な関数だけ。合成の値だけを使う。
import { describe, expect, it } from "vitest";

import {
  CHECKIN_DAILY_LIMIT,
  CHECKIN_DAY_START_HOUR_JST,
  CHECKIN_POSITION_OPTIONS,
  CHECKIN_RADIUS_METERS,
  checkinFailureNotice,
  checkinFarNotice,
  checkinResponseEffect,
  decideCheckin,
  formatCheckinDistance,
  formatVisitDay,
  isCheckinSubmission,
  isWithinCheckinRadius,
  visitDayJst,
} from "../app/lib/checkins/rules";

const JA_TEXTS = { distance_m: "約{m}m", distance_km: "約{km}km" };
const EN_TEXTS = { distance_m: "about {m} m", distance_km: "about {km} km" };

describe("決まりの値（data-model.md の 6）", () => {
  it("4つの定数", () => {
    expect(CHECKIN_RADIUS_METERS).toBe(100);
    expect(CHECKIN_DAILY_LIMIT).toBe(30);
    expect(CHECKIN_DAY_START_HOUR_JST).toBe(5);
    expect(CHECKIN_POSITION_OPTIONS).toStrictEqual({ enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 });
  });
});

describe("visitDayJst（朝5時区切りの日付。R-05）", () => {
  it.each([
    ["2026-12-24T19:59:59.999Z", "2026-12-24"], // 日本時間 12月25日 4:59 → 前の日
    ["2026-12-24T20:00:00.000Z", "2026-12-25"], // 日本時間 12月25日 5:00 → その日
    ["2026-12-24T15:30:00.000Z", "2026-12-24"], // 日本時間 12月25日 0:30 → 前の日
    ["2026-12-25T14:59:59.000Z", "2026-12-25"], // 日本時間 12月25日 23:59
    ["2026-12-31T19:59:00.000Z", "2026-12-31"], // 日本時間 1月1日 4:59 → 12月31日（年の境）
    ["2026-12-31T20:00:00.000Z", "2027-01-01"], // 日本時間 1月1日 5:00
    ["2027-02-28T19:59:00.000Z", "2027-02-28"], // 日本時間 3月1日 4:59 → 2月28日（月末の境）
    ["2027-02-28T20:00:00.000Z", "2027-03-01"],
  ])("%s は %s", (iso, day) => {
    expect(visitDayJst(new Date(iso))).toBe(day);
  });
});

describe("isWithinCheckinRadius（100m 以内。ちょうど 100 を含む）", () => {
  it.each([
    [0, true],
    [99.9, true],
    [100, true],
    [100.1, false],
    [1234, false],
  ])("%d m は %s", (meters, expected) => {
    expect(isWithinCheckinRadius(meters)).toBe(expected);
  });

  it("数でない値は偽（押せる側に倒さない）", () => {
    expect(isWithinCheckinRadius(Number.NaN)).toBe(false);
    expect(isWithinCheckinRadius(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe("formatCheckinDistance（10m 単位で切り上げ。1km 以上は 0.1km 単位で切り上げ。R-10）", () => {
  it.each([
    [100.1, "約110m", "about 110 m"],
    [104.9, "約110m", "about 110 m"],
    [109.9, "約110m", "about 110 m"],
    [110, "約110m", "about 110 m"],
    [230, "約230m", "about 230 m"],
    [234, "約240m", "about 240 m"],
    [989.9, "約990m", "about 990 m"],
    [990.1, "約1.0km", "about 1.0 km"],
    [1000, "約1.0km", "about 1.0 km"],
    [1000.1, "約1.1km", "about 1.1 km"],
    [1049, "約1.1km", "about 1.1 km"],
    [1100, "約1.1km", "about 1.1 km"],
    [1234, "約1.3km", "about 1.3 km"],
    [1250, "約1.3km", "about 1.3 km"],
    [12_345, "約12.4km", "about 12.4 km"],
  ])("%d m は %s", (meters, ja, en) => {
    expect(formatCheckinDistance(meters, JA_TEXTS)).toBe(ja);
    expect(formatCheckinDistance(meters, EN_TEXTS)).toBe(en);
  });

  it("1km 以上でも、実際の距離より短い文にならない（四捨五入しない）", () => {
    for (let m = 1000; m <= 3000; m += 7) {
      const km = /^約(\d+\.\d)km$/.exec(formatCheckinDistance(m, JA_TEXTS));
      expect(km).not.toBeNull();
      expect(Number(km![1]) * 1000).toBeGreaterThanOrEqual(m);
    }
  });

  it("100m より遠いどの値でも、100m 以下の文にならない", () => {
    for (let tenths = 1001; tenths <= 1200; tenths += 1) {
      const text = formatCheckinDistance(tenths / 10, JA_TEXTS);
      const m = /^約(\d+)m$/.exec(text);
      expect(m).not.toBeNull();
      expect(Number(m![1])).toBeGreaterThan(100);
    }
  });
});

describe("formatVisitDay（年を出さない）", () => {
  it.each([
    ["2026-12-24", "12月24日", "Dec 24"],
    ["2027-01-01", "1月1日", "Jan 1"],
    ["2025-03-09", "3月9日", "Mar 9"],
  ])("%s", (day, ja, en) => {
    expect(formatVisitDay(day, "ja")).toBe(ja);
    expect(formatVisitDay(day, "en")).toBe(en);
  });

  it("形の違う値はそのまま返す（落とさない）", () => {
    expect(formatVisitDay("not-a-day", "ja")).toBe("not-a-day");
  });
});

describe("checkinFailureNotice（位置情報の失敗 → 帯の文のキー。S-02 の A は3つ）", () => {
  it.each([
    ["denied", "izakaya_checkins_denied"],
    ["timeout", "izakaya_checkins_unavailable"],
    ["unavailable", "izakaya_checkins_unavailable"],
    ["unsupported", "izakaya_checkins_unsupported"],
  ] as const)("%s は %s", (reason, key) => {
    expect(checkinFailureNotice(reason)).toStrictEqual({ type: "danger", key });
  });
});

describe("checkinFarNotice（遠いときの帯。R-10）", () => {
  it("赤の帯で、{distance} に切り上げた距離の文を入れる", () => {
    expect(checkinFarNotice(234, JA_TEXTS)).toStrictEqual({ type: "danger", key: "izakaya_checkins_far", values: { distance: "約240m" } });
    expect(checkinFarNotice(100.1, EN_TEXTS)).toStrictEqual({ type: "danger", key: "izakaya_checkins_far", values: { distance: "about 110 m" } });
  });
});

describe("isCheckinSubmission（shouldRevalidate が使う）", () => {
  it.each([
    ["POST", "/izakaya_checkins", true],
    ["post", "/izakaya_checkins?locale=ja", true],
    ["POST", "/izakaya_checkins?locale=en", true],
    ["GET", "/izakaya_checkins", false],
    ["DELETE", "/izakaya_checkins", false],
    ["POST", "/izakaya_checkins/1", false],
    ["POST", "/izakaya_checkinsx", false],
    ["POST", "/izakaya_reviews", false],
    ["POST", "/en/izakaya_checkins", false],
  ])("%s %s は %s", (method, action, expected) => {
    expect(isCheckinSubmission(method, action)).toBe(expected);
  });

  it("方法か行き先が無ければ偽", () => {
    expect(isCheckinSubmission(undefined, "/izakaya_checkins")).toBe(false);
    expect(isCheckinSubmission("POST", undefined)).toBe(false);
  });
});

// ボタンの押したときの流れ（T024。部品はこの2つの関数の結果のとおりに動く。押したときの画面の動きは E2E）
describe("decideCheckin（現在地の結果 → 送るか、帯か。R-01・R-10、S-02 の A）", () => {
  const SHOP = { lat: 34.6491, lng: 135.4993 };
  const north = (meters: number) => ({ lat: SHOP.lat + meters / 111_320, lng: SHOP.lng });

  it.each([
    ["denied", "izakaya_checkins_denied"],
    ["timeout", "izakaya_checkins_unavailable"],
    ["unavailable", "izakaya_checkins_unavailable"],
    ["unsupported", "izakaya_checkins_unsupported"],
  ] as const)("位置情報の失敗 %s は送らずに帯（%s）", (reason, key) => {
    expect(decideCheckin({ ok: false, reason }, SHOP, JA_TEXTS)).toStrictEqual({ kind: "notice", notice: { type: "danger", key } });
  });

  it("230m・1.2km 離れていると送らずに遠いときの帯（切り上げた距離）", () => {
    const far = decideCheckin({ ok: true, position: north(230) }, SHOP, JA_TEXTS);
    expect(far.kind).toBe("notice");
    expect(far.kind === "notice" && far.notice.key).toBe("izakaya_checkins_far");
    expect(far.kind === "notice" && far.notice.values?.distance).toMatch(/^約2[34]0m$/);
    const km = decideCheckin({ ok: true, position: north(1200) }, SHOP, JA_TEXTS);
    expect(km.kind === "notice" && km.notice.values?.distance).toBe("約1.2km");
  });

  it("100m 以内なら送る（帯は出さない。現在地は返さない）", () => {
    expect(decideCheckin({ ok: true, position: north(50) }, SHOP, JA_TEXTS)).toStrictEqual({ kind: "submit" });
    expect(decideCheckin({ ok: true, position: SHOP }, SHOP, JA_TEXTS)).toStrictEqual({ kind: "submit" });
  });
});

describe("checkinResponseEffect（口の応答 → 回数と帯。contracts/screens.md の 3）", () => {
  it("作った・済みは、回数（今日済み）と通知の帯", () => {
    expect(checkinResponseEffect({ ok: true, status: "created", visits: { count: 2, lastDay: "2026-12-24" } })).toStrictEqual({
      visits: { count: 2, lastDay: "2026-12-24", today: true },
      notice: { type: "notice", key: "izakaya_checkins_success" },
    });
    expect(checkinResponseEffect({ ok: true, status: "already", visits: { count: 1, lastDay: "2026-12-24" } })).toStrictEqual({
      visits: { count: 1, lastDay: "2026-12-24", today: true },
      notice: { type: "notice", key: "izakaya_checkins_already" },
    });
  });

  it.each([
    ["limited", { type: "danger", key: "izakaya_checkins_limited" }],
    ["no_location", { type: "danger", key: "izakaya_checkins_unavailable_shop" }],
    ["not_found", { type: "danger", key: "izakaya_checkins_unavailable_shop" }],
    ["unauthenticated", { type: "alert", key: "session_expired", login: true }],
    ["network", { type: "danger", key: "izakaya_checkins_failure" }],
    ["server", { type: "danger", key: "izakaya_checkins_failure" }],
  ] as const)("断られた・失敗（%s）は回数を変えず、帯だけ", (error, notice) => {
    expect(checkinResponseEffect({ ok: false, error })).toStrictEqual({ visits: null, notice });
  });

  it("形の違う値は何もしない（投げない）", () => {
    for (const value of [undefined, null, 1, "x", { ok: true }, { ok: true, status: "created" }]) {
      expect(checkinResponseEffect(value)).toStrictEqual({ visits: null, notice: null });
    }
  });
});
