// 現在地の取り方と置き場（app/lib/current-position.ts。改善1・2・8 の(1)、差分台帳 A-009）。座標は合成の値。
// workerd には navigator.geolocation が無いので、偽物を stubGlobal で置く。
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  freshPosition,
  getStoredPosition,
  POSITION_MAX_AGE_MS,
  requestCurrentPosition,
  setStoredPosition,
} from "../app/lib/current-position";

const POINT = { lat: 34.6425, lng: 135.5 };
const OPTIONS = { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 } as const;

type Success = (position: { coords: { latitude: number; longitude: number } }) => void;
type Failure = (error: unknown) => void;

function stubGeolocation(getCurrentPosition: (success: Success, failure: Failure, options: PositionOptions) => void) {
  vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: vi.fn(getCurrentPosition) } });
  return (globalThis.navigator as unknown as { geolocation: { getCurrentPosition: ReturnType<typeof vi.fn> } }).geolocation.getCurrentPosition;
}

afterEach(() => {
  vi.unstubAllGlobals();
  setStoredPosition(null);
});

describe("requestCurrentPosition", () => {
  it("成功したら座標を返し、置き場にも入れる。渡した options をそのまま使う", async () => {
    const spy = stubGeolocation((success) => success({ coords: { latitude: POINT.lat, longitude: POINT.lng } }));
    await expect(requestCurrentPosition(OPTIONS)).resolves.toEqual({ ok: true, position: POINT });
    expect(spy.mock.calls[0]![2]).toEqual(OPTIONS);
    expect(getStoredPosition()?.position).toEqual(POINT);
  });

  it("断られたら failed を返し、投げない。置き場は変えない", async () => {
    stubGeolocation((_success, failure) => failure({ code: 1 }));
    await expect(requestCurrentPosition(OPTIONS)).resolves.toEqual({ ok: false, reason: "failed" });
    expect(getStoredPosition()).toBeNull();
  });

  it("呼び出しそのものが投げても failed（落とさない）", async () => {
    stubGeolocation(() => {
      throw new Error("合成の失敗");
    });
    await expect(requestCurrentPosition(OPTIONS)).resolves.toEqual({ ok: false, reason: "failed" });
  });

  it("geolocation が無いブラウザでは unsupported", async () => {
    vi.stubGlobal("navigator", {});
    await expect(requestCurrentPosition(OPTIONS)).resolves.toEqual({ ok: false, reason: "unsupported" });
  });
});

describe("freshPosition", () => {
  it("無ければ null", () => {
    expect(freshPosition(null)).toBeNull();
  });

  it("15分以内なら座標、過ぎたら null", () => {
    const value = { position: POINT, takenAt: 1_000_000 };
    expect(freshPosition(value, 1_000_000 + POSITION_MAX_AGE_MS)).toEqual(POINT);
    expect(freshPosition(value, 1_000_000 + POSITION_MAX_AGE_MS + 1)).toBeNull();
  });
});
