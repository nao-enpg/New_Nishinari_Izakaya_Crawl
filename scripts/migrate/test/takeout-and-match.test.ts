import { describe, expect, it } from "vitest";

import { matchShops, type LegacyShop } from "../lib/match.ts";
import { parseTakeoutSavedList } from "../lib/takeout.ts";

const place = (hexCid: string, name = "x") =>
  `https://www.google.com/maps/place/${encodeURIComponent(name)}/data=!4m2!3m1!1s0x6000e7a1:0x${hexCid}`;

// 架空のデータ。説明行と空行、見出しの直後の空の行、引用符・改行を含むメモ、場所以外の URL を入れている
const TAKEOUT = [
  "西成の立ち飲み、年に一度見直す",
  "",
  "Title,Note,URL,Tags,Comment",
  ",,,,",
  `立ち呑み みどり,朝7時から,${place("1", "立ち呑み みどり")},🍺 立ち飲み;安い ,`,
  `"大衆酒場 ""かどや""","メモ,カンマ\n改行",${place("2")},,`,
  `地点,,"https://www.google.com/maps/search/34.65,135.50",,`,
  `短縮,,https://maps.app.goo.gl/abc,,`,
  `立ち呑み みどり（重複）,,${place("1")},,`,
  "",
].join("\r\n");

describe("parseTakeoutSavedList", () => {
  const list = parseTakeoutSavedList(TAKEOUT);

  it("説明行と見出しを読み、空の行を飛ばす", () => {
    expect(list.description).toBe("西成の立ち飲み、年に一度見直す");
    expect(list.columns).toEqual(["Title", "Note", "URL", "Tags", "Comment"]);
    expect(list.entries.map((e) => e.index)).toEqual([1, 2, 3, 4, 5]);
  });

  it("各列を読み、タグを分け、CID を取り出す", () => {
    expect(list.entries[0]).toMatchObject({
      title: "立ち呑み みどり",
      note: "朝7時から",
      tags: ["🍺 立ち飲み", "安い"],
      cid: "1",
    });
    expect(list.entries[1]).toMatchObject({ title: '大衆酒場 "かどや"', note: "メモ,カンマ\n改行", cid: "2" });
  });

  it("CID を取り出せない行と、同じ店の重複を知らせる（メモの中身は出さない）", () => {
    expect(list.warnings).toEqual([
      "3件目「地点」: URL から CID を取り出せません（店の URL ではない（地図上の地点や検索など））",
      "4件目「短縮」: URL から CID を取り出せません（短縮 URL）",
      "5件目「立ち呑み みどり（重複）」: 1件目と同じ店（CID が同じ）です",
    ]);
    expect(list.warnings.join("\n")).not.toContain("朝7時から");
  });

  it("説明の無い、古い3列の書き出しも読める", () => {
    const old = parseTakeoutSavedList(`Title,Note,URL\n店,,${place("a")}\n`);
    expect(old.description).toBeNull();
    expect(old.entries).toEqual([{ index: 1, title: "店", note: "", url: place("a"), tags: [], comment: "", cid: "10" }]);
  });

  it("見出しが無ければ失敗する", () => {
    expect(() => parseTakeoutSavedList("name,link\na,b\n")).toThrow("見出し行");
  });
});

describe("matchShops", () => {
  const saved = parseTakeoutSavedList(
    [
      "Title,Note,URL",
      `立ち呑み みどり,,${place("1")}`, // 1: CID で旧 1 と一致
      `大衆酒場かどや 本店,,${place("2")}`, // 2: CID で旧 2 と一致（店名が違う）
      `ﾎﾙﾓﾝ まるよし,,${place("30")}`, // 3: 旧 3 と店名で一致（旧 3 の CID は 3）
      `立ち飲み 三角,,${place("40")}`, // 4・5: 旧 4 の店名の候補が2件
      `立ち飲み三角,,${place("41")}`,
      `新しい店,,${place("50")}`, // 6: リストにだけある
    ].join("\n"),
  ).entries;
  const legacy: LegacyShop[] = [
    { id: 5, name: "閉店した店", url: place("5") },
    { id: 2, name: "大衆酒場 かどや", url: place("2") },
    { id: 1, name: "立ち呑み みどり", url: "https://www.google.com/maps?cid=1" },
    { id: 3, name: "ホルモン まるよし", url: place("3") },
    { id: 4, name: "立ち飲み 三角", url: null },
  ];
  const result = matchShops(legacy, saved);
  const byLegacy = (id: number) => result.rows.find((r) => r.legacyId === id);

  it("CID が一致した店を結び付け、店名の違いに印を付ける", () => {
    expect(byLegacy(1)).toMatchObject({ status: "cid", savedIndex: 1, cid: "1", nameDiffers: false });
    expect(byLegacy(2)).toMatchObject({ status: "cid", savedIndex: 2, nameDiffers: true });
  });

  it("CID で見つからなければ店名で結び付け、CID の違いを知らせる", () => {
    expect(byLegacy(3)).toMatchObject({ status: "name", savedIndex: 3, cid: "48" });
    expect(byLegacy(3)?.remarks).toContain("店名は一致したが CID が違う（移転や登録し直しの可能性）");
  });

  it("店名の候補が複数なら選ばずに知らせる", () => {
    expect(byLegacy(4)).toMatchObject({ status: "ambiguous", savedIndex: null });
    expect(byLegacy(4)?.remarks).toEqual(["旧 DB に URL が無い", "店名が一致する候補が 2 件（リストの 4・5 件目）"]);
    const candidates = result.rows.filter((r) => r.status === "saved_only" && r.remarks.some((m) => m.includes("店 4")));
    expect(candidates.map((r) => r.savedIndex)).toEqual([4, 5]);
  });

  it("旧 DB にだけある店と、リストにだけある店を分ける", () => {
    expect(byLegacy(5)).toMatchObject({ status: "legacy_only", cid: "5" });
    expect(result.rows.filter((r) => r.status === "saved_only").map((r) => r.savedIndex)).toEqual([4, 5, 6]);
  });

  it("旧 DB の番号順に並べ、件数を数える", () => {
    expect(result.rows.filter((r) => r.legacyId !== null).map((r) => r.legacyId)).toEqual([1, 2, 3, 4, 5]);
    expect(result.summary).toEqual({ cid: 2, name: 1, ambiguous: 1, legacy_only: 1, saved_only: 3 });
  });

  it("1つのリストの店を、2つの旧店に結び付けない", () => {
    const twice = matchShops(
      [
        { id: 1, name: "a", url: place("1") },
        { id: 2, name: "b", url: place("1") },
      ],
      saved,
    );
    expect(twice.rows.find((r) => r.legacyId === 1)?.status).toBe("cid");
    expect(twice.rows.find((r) => r.legacyId === 2)).toMatchObject({
      status: "legacy_only",
      remarks: ["旧 DB の店 1 と CID が同じ"],
    });
  });
});
