// 店の place_id の照合と振り分け（specs/002-data-migration の research.md S-05、contracts/izakaya-places-table.md の
// 「道具の振る舞い」、spec の US2・FR-024・FR-026）。
//
// - 店名で Text Search (New) を呼び（西成区とそのまわりの矩形に絞る。候補が無ければ、寄せる指定でもう1回）、
//   候補の googleMapsUri から取り出した CID と、旧 URL の CID を比べる。ちょうど1つ一致すれば「確定」、ほかは「要確認」（理由つき）。
// - 結果に残すのは place_id（候補は Google の順に3つまで）と照合の結果だけ。Google が返した店名・住所・座標は読まない（FR-026、憲法 IV）。
// - 新しい店の行は、Nao が書いた店のリンクの転送先（短縮リンクはたどる）から CID を取る。転送先の URL は CID を取り出したら捨て、
//   返さない（Google の店名や座標が入ることがある）。問い合わせる先は Google の場所だけ。
// - 問い合わせは1件ずつ順に行う（並べない）。上限（quota）に当たったら、残りの店は問い合わせずに「取得の失敗」にする。
//   キーが拒まれたら（denied）、すぐに止まる。

import { searchText, type LatLngRect, type PlacesResult } from "../../../app/lib/google-places.ts";
import { extractCid } from "./google-maps-url.ts";
import { CANDIDATE_COUNT, type ReviewReason } from "./places-sheet.ts";

/**
 * 探す範囲: 西成区とそのまわり（新世界・天王寺の一部を含む）の矩形。
 * 店が矩形の外にあるときは、同じ矩形に寄せるだけの指定でもう1回探す。
 */
export const SEARCH_AREA: LatLngRect = {
  low: { latitude: 34.615, longitude: 135.465 },
  high: { latitude: 34.665, longitude: 135.525 },
};

/** 短縮リンクの転送をたどる回数の上限 */
const MAX_REDIRECTS = 5;

/** 店のリンクで問い合わせてよい場所（Google の地図と短縮リンク） */
const GOOGLE_HOST = /^(?:maps\.app\.goo\.gl|goo\.gl|(?:[a-z0-9-]+\.)*google\.(?:com|co\.jp))$/i;

export type Outcome =
  | { kind: "confirmed"; placeId: string; candidates: string[] }
  | { kind: "review"; reason: ReviewReason; candidates: string[] };

export type ShopMatch = (Outcome | { kind: "quota" } | { kind: "denied" }) & { calls: number };

type Common = { apiKey: string; fetch?: typeof fetch };

/** 1つの店を照合する。cid が null なら、店名で探して候補を並べ、missingCidReason（既定は「CID が無い」）にする */
export async function matchShop(
  input: Common & { name: string; cid: string | null; missingCidReason?: ReviewReason },
): Promise<ShopMatch> {
  let calls = 0;
  const search = async (area: { restrict: LatLngRect } | { bias: LatLngRect }) => {
    calls++;
    return searchText({ apiKey: input.apiKey, fetch: input.fetch, textQuery: input.name, area });
  };

  let r: PlacesResult<{ id: string; googleMapsUri: string | null }[]> = await search({ restrict: SEARCH_AREA });
  if (r.ok && r.value.length === 0) r = await search({ bias: SEARCH_AREA });
  if (!r.ok) {
    if (r.kind === "quota") return { kind: "quota", calls };
    if (r.kind === "denied") return { kind: "denied", calls };
    return { kind: "review", reason: "取得の失敗", candidates: [], calls };
  }
  const found = r.value;
  if (found.length === 0) return { kind: "review", reason: "候補なし", candidates: [], calls };
  if (input.cid === null) {
    return { kind: "review", reason: input.missingCidReason ?? "CID が無い", candidates: top(found.map((p) => p.id)), calls };
  }
  const cid = input.cid;
  const matched = found.filter((p) => p.googleMapsUri !== null && extractCid(p.googleMapsUri) === cid);
  const others = found.filter((p) => !matched.includes(p));
  const candidates = top([...matched, ...others].map((p) => p.id));
  if (matched.length === 1) return { kind: "confirmed", placeId: matched[0]!.id, candidates, calls };
  return { kind: "review", reason: matched.length === 0 ? "CID が一致しない" : "一致が複数", candidates, calls };
}

function top(ids: string[]): string[] {
  return [...new Set(ids)].slice(0, CANDIDATE_COUNT);
}

export type LinkCid = { ok: true; cid: string } | { ok: false; reason: "no_cid" | "failed" };

/**
 * 店のリンク（Google マップの共有のリンク）から CID を取る。
 * - CID かフィーチャー ID が入った URL なら、問い合わせずに取る。
 * - 短縮リンクは、転送先を Location のヘッダーでたどる（本文は読まない。5 回まで）。Google の場所でなければたどらない。
 * - 転送先の URL は返さない。
 */
export async function cidFromShopLink(link: string, options: { fetch?: typeof fetch; timeoutMs?: number } = {}): Promise<LinkCid> {
  const doFetch = options.fetch ?? fetch;
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return { ok: false, reason: "no_cid" };
  }
  for (let hop = 0; ; hop++) {
    if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, reason: "no_cid" };
    if (!GOOGLE_HOST.test(url.hostname)) return { ok: false, reason: "no_cid" };
    const cid = extractCid(url.href);
    if (cid !== null) return { ok: true, cid };
    if (hop >= MAX_REDIRECTS) return { ok: false, reason: "no_cid" };
    let response: Response;
    try {
      response = await doFetch(url.href, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(options.timeoutMs ?? 5000) });
    } catch {
      return { ok: false, reason: "failed" };
    }
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || location === null) return { ok: false, reason: "no_cid" };
    try {
      url = new URL(location, url);
    } catch {
      return { ok: false, reason: "no_cid" };
    }
  }
}

/** 照合する店。source は旧 URL の CID（旧番号の店）か、Nao が書いた店のリンク（新しい店） */
export type MatchTarget = { key: number; name: string; source: { cid: string | null } | { link: string } };

export type MatchAllResult =
  | { kind: "done"; outcomes: Map<number, Outcome>; quotaHit: boolean; calls: number }
  | { kind: "denied"; calls: number };

/** 店を1件ずつ順に照合する。上限に当たったら、残りは問い合わせずに「取得の失敗」。キーが拒まれたら止まる */
export async function matchAll(targets: readonly MatchTarget[], options: Common): Promise<MatchAllResult> {
  const outcomes = new Map<number, Outcome>();
  let calls = 0;
  let quotaHit = false;
  for (const target of targets) {
    if (quotaHit) {
      outcomes.set(target.key, failed());
      continue;
    }
    let cid: string | null;
    let missingCidReason: ReviewReason | undefined;
    if ("link" in target.source) {
      const fromLink = await cidFromShopLink(target.source.link, { fetch: options.fetch });
      if (!fromLink.ok && fromLink.reason === "failed") {
        outcomes.set(target.key, failed());
        continue;
      }
      cid = fromLink.ok ? fromLink.cid : null;
      missingCidReason = "リンクから CID を取れない";
    } else {
      cid = target.source.cid;
    }
    const m = await matchShop({ ...options, name: target.name, cid, missingCidReason });
    calls += m.calls;
    if (m.kind === "denied") return { kind: "denied", calls };
    if (m.kind === "quota") {
      quotaHit = true;
      outcomes.set(target.key, failed());
      continue;
    }
    const { calls: _calls, ...outcome } = m;
    outcomes.set(target.key, outcome);
  }
  return { kind: "done", outcomes, quotaHit, calls };
}

function failed(): Outcome {
  return { kind: "review", reason: "取得の失敗", candidates: [] };
}
