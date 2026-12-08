// Maps の設定を読む関数（app/lib/google/maps-config.server.ts。specs/004-izakaya の contracts/google.md の「設定」、data-model.md の 6）。
// ブラウザ用キー（MAPS_BROWSER_KEY）があるときだけ設定を返す。Map ID（MAPS_MAP_ID）は無くてもよい（地図の場所だけ出さない）。合成の値だけを使う。
import { afterEach, describe, expect, it, vi } from "vitest";

import { readMapsConfig } from "../app/lib/google/maps-config.server";

describe("readMapsConfig", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("キーと Map ID があれば { browserKey, mapId } を返す", () => {
    expect(readMapsConfig({ MAPS_BROWSER_KEY: "synthetic-maps-key", MAPS_MAP_ID: "synthetic-map-id" })).toEqual({
      browserKey: "synthetic-maps-key",
      mapId: "synthetic-map-id",
    });
  });

  it("キーが無ければ null", () => {
    expect(readMapsConfig({})).toBeNull();
    expect(readMapsConfig({ MAPS_MAP_ID: "synthetic-map-id" })).toBeNull();
    expect(readMapsConfig({ MAPS_BROWSER_KEY: undefined, MAPS_MAP_ID: "synthetic-map-id" })).toBeNull();
  });

  it("キーが空の文字列・空白だけなら null", () => {
    expect(readMapsConfig({ MAPS_BROWSER_KEY: "", MAPS_MAP_ID: "synthetic-map-id" })).toBeNull();
    expect(readMapsConfig({ MAPS_BROWSER_KEY: "  ", MAPS_MAP_ID: "synthetic-map-id" })).toBeNull();
  });

  it("Map ID が無い・空の文字列・空白だけなら mapId は null（キーがあれば設定は返す）", () => {
    expect(readMapsConfig({ MAPS_BROWSER_KEY: "synthetic-maps-key" })).toEqual({ browserKey: "synthetic-maps-key", mapId: null });
    expect(readMapsConfig({ MAPS_BROWSER_KEY: "synthetic-maps-key", MAPS_MAP_ID: "" })).toEqual({
      browserKey: "synthetic-maps-key",
      mapId: null,
    });
    expect(readMapsConfig({ MAPS_BROWSER_KEY: "synthetic-maps-key", MAPS_MAP_ID: "  " })).toEqual({
      browserKey: "synthetic-maps-key",
      mapId: null,
    });
  });

  it("値をログに出さない", () => {
    const spies = [
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "info").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
      vi.spyOn(console, "debug").mockImplementation(() => {}),
    ];
    readMapsConfig({ MAPS_BROWSER_KEY: "synthetic-maps-key", MAPS_MAP_ID: "synthetic-map-id" });
    readMapsConfig({ MAPS_BROWSER_KEY: "", MAPS_MAP_ID: "" });
    readMapsConfig({});
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
