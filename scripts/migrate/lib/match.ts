// 旧 DB の店と、テイクアウトの保存済みリストを突き合わせる（工程計画 P2-2）。
//
// 1. CID で照合する（旧 DB の 185 件はすべて URL に CID がある。docs/legacy/db-survey.md）。
// 2. CID で見つからない店は、正規化した店名で照合する。候補が1件のときだけ結び付け、Nao が確認する。
// 3. 残った旧 DB の店は「リストから外れた店」、残ったリストの店は「新しい店」の候補になる。
// 結果は Nao が確認する表（match-takeout.ts が CSV に書き出す）。place_id はここでは付けない（Places API が要る）。

import { extractCid } from "./google-maps-url.ts";
import { normalizeName } from "./names.ts";
import type { TakeoutEntry } from "./takeout.ts";

export type LegacyShop = { id: number; name: string; url: string | null };

export type MatchStatus =
  /** CID が一致した */
  | "cid"
  /** CID では見つからず、店名が一致した（Nao の確認が要る） */
  | "name"
  /** 店名が一致する候補が複数ある（Nao が選ぶ） */
  | "ambiguous"
  /** 旧 DB にだけある（リストから外れた店。非表示の候補） */
  | "legacy_only"
  /** リストにだけある（新しい店の候補） */
  | "saved_only";

export type MatchRow = {
  status: MatchStatus;
  legacyId: number | null;
  legacyName: string | null;
  savedIndex: number | null;
  savedTitle: string | null;
  cid: string | null;
  /** 旧 DB の店名とリストの店名が違う（正規化しても一致しない） */
  nameDiffers: boolean;
  remarks: string[];
};

export type MatchResult = {
  rows: MatchRow[];
  summary: Record<MatchStatus, number>;
};

export function matchShops(legacy: readonly LegacyShop[], saved: readonly TakeoutEntry[]): MatchResult {
  const savedByCid = new Map<string, TakeoutEntry>();
  for (const entry of saved) {
    if (entry.cid && !savedByCid.has(entry.cid)) savedByCid.set(entry.cid, entry);
  }

  const used = new Set<TakeoutEntry>();
  const rows: MatchRow[] = [];
  const pending: { shop: LegacyShop; cid: string | null; remarks: string[] }[] = [];
  const legacyCids = new Map<string, number>();

  for (const shop of [...legacy].sort((a, b) => a.id - b.id)) {
    const cid = shop.url ? extractCid(shop.url) : null;
    const remarks: string[] = [];
    if (!shop.url) remarks.push("旧 DB に URL が無い");
    else if (!cid) remarks.push("旧 DB の URL から CID を取り出せない");
    if (cid) {
      const other = legacyCids.get(cid);
      if (other !== undefined) remarks.push(`旧 DB の店 ${other} と CID が同じ`);
      else legacyCids.set(cid, shop.id);
    }

    const hit = cid ? savedByCid.get(cid) : undefined;
    if (hit && !used.has(hit)) {
      used.add(hit);
      rows.push({
        status: "cid",
        legacyId: shop.id,
        legacyName: shop.name,
        savedIndex: hit.index,
        savedTitle: hit.title,
        cid,
        nameDiffers: normalizeName(shop.name) !== normalizeName(hit.title),
        remarks,
      });
    } else {
      pending.push({ shop, cid, remarks });
    }
  }

  const byName = new Map<string, TakeoutEntry[]>();
  for (const entry of saved) {
    if (used.has(entry)) continue;
    const key = normalizeName(entry.title);
    byName.set(key, [...(byName.get(key) ?? []), entry]);
  }

  const ambiguousFor = new Map<TakeoutEntry, number[]>();
  for (const { shop, cid, remarks } of pending) {
    const candidates = (byName.get(normalizeName(shop.name)) ?? []).filter((e) => !used.has(e));
    const base = { legacyId: shop.id, legacyName: shop.name, nameDiffers: false };
    if (candidates.length === 1) {
      const hit = candidates[0]!;
      used.add(hit);
      if (cid && hit.cid && cid !== hit.cid) remarks.push("店名は一致したが CID が違う（移転や登録し直しの可能性）");
      rows.push({ ...base, status: "name", savedIndex: hit.index, savedTitle: hit.title, cid: hit.cid ?? cid, remarks });
    } else if (candidates.length > 1) {
      for (const c of candidates) ambiguousFor.set(c, [...(ambiguousFor.get(c) ?? []), shop.id]);
      remarks.push(`店名が一致する候補が ${candidates.length} 件（リストの ${candidates.map((c) => c.index).join("・")} 件目）`);
      rows.push({ ...base, status: "ambiguous", savedIndex: null, savedTitle: null, cid, remarks });
    } else {
      rows.push({ ...base, status: "legacy_only", savedIndex: null, savedTitle: null, cid, remarks });
    }
  }

  for (const entry of saved) {
    if (used.has(entry)) continue;
    const remarks: string[] = [];
    if (!entry.cid) remarks.push("リストの URL から CID を取り出せない");
    else if (savedByCid.get(entry.cid) !== entry) remarks.push("リストの中で CID が重複している");
    const ids = ambiguousFor.get(entry);
    if (ids) remarks.push(`旧 DB の店 ${ids.join("・")} の候補（店名が一致）`);
    rows.push({
      status: "saved_only",
      legacyId: null,
      legacyName: null,
      savedIndex: entry.index,
      savedTitle: entry.title,
      cid: entry.cid,
      nameDiffers: false,
      remarks,
    });
  }

  const summary: Record<MatchStatus, number> = { cid: 0, name: 0, ambiguous: 0, legacy_only: 0, saved_only: 0 };
  for (const row of rows) summary[row.status]++;
  return { rows, summary };
}
