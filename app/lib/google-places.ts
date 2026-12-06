// Google の店の情報の呼び出し口（specs/002-data-migration の research.md R-08、contracts/location-refresh.md の「呼び出し口」、FR-036・FR-039）。
// Places API (New) だけを使う（旧版は使わない）。定期の処理（Worker）と place_id の付与の道具（Node）の両方が使うので、外の部品を読み込まない。
//
// - キーは X-Goog-Api-Key のヘッダーで送り、URL に載せない。頼む項目は X-Goog-FieldMask で必要なものだけにする（費用。research.md R-12）。
// - 時間切れは既定で 5 秒。この中ではやり直さない（定期の処理は次の回、道具は次の実行でやり直す）。
// - 結果に、キー・応答の本文・URL を入れない（ログに出さないため。FR-035・FR-048）。
// - 受け取った fetch は、変数に取り出してから呼ぶ（input.fetch(…) の形で呼ぶと、workerd では this が違って「Illegal invocation」になる）。

export const PLACES_TIMEOUT_MS = 5000;

const BASE = "https://places.googleapis.com/v1";

export type LatLng = { latitude: number; longitude: number };
export type LatLngRect = { low: LatLng; high: LatLng };

export type PlacesFailureKind = "not_found" | "quota" | "denied" | "invalid" | "timeout" | "other";

export type PlacesResult<T> = { ok: true; value: T } | { ok: false; kind: PlacesFailureKind; status?: number };

type Common = { apiKey: string; fetch?: typeof fetch; timeoutMs?: number };

/** 状態コードから失敗の種類へ。401（キーが無効）は 403 と同じく denied（キーの制限・課金の無効） */
function kindOf(status: number): PlacesFailureKind {
  if (status === 404) return "not_found";
  if (status === 429) return "quota";
  if (status === 401 || status === 403) return "denied";
  if (status === 400) return "invalid";
  return "other";
}

async function call(
  input: Common,
  url: string,
  init: { method: "GET" | "POST"; fieldMask: string; body?: unknown },
): Promise<PlacesResult<unknown>> {
  const doFetch = input.fetch ?? fetch;
  const headers: Record<string, string> = { "X-Goog-Api-Key": input.apiKey, "X-Goog-FieldMask": init.fieldMask };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  let response: Response;
  try {
    response = await doFetch(url, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(input.timeoutMs ?? PLACES_TIMEOUT_MS),
    });
  } catch (error) {
    // 中身（URL やキーを含みうる）は結果に入れない
    const name = error instanceof Error || error instanceof DOMException ? error.name : "";
    return { ok: false, kind: name === "TimeoutError" || name === "AbortError" ? "timeout" : "other" };
  }
  if (!response.ok) {
    await response.body?.cancel();
    return { ok: false, kind: kindOf(response.status), status: response.status };
  }
  try {
    return { ok: true, value: await response.json() };
  } catch {
    return { ok: false, kind: "other", status: response.status };
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Place Details (New)。項目は id と location だけ（座標の定期の更新。FR-028） */
export async function getPlace(
  input: Common & { placeId: string },
): Promise<PlacesResult<{ id: string; location: LatLng | null }>> {
  const url = `${BASE}/places/${encodeURIComponent(input.placeId)}?languageCode=ja`;
  const r = await call(input, url, { method: "GET", fieldMask: "id,location" });
  if (!r.ok) return r;
  const body = r.value;
  if (!isRecord(body) || typeof body.id !== "string") return { ok: false, kind: "other", status: 200 };
  const loc = body.location;
  if (loc === undefined) return { ok: true, value: { id: body.id, location: null } };
  if (!isRecord(loc) || !isFiniteNumber(loc.latitude) || !isFiniteNumber(loc.longitude)) {
    return { ok: false, kind: "other", status: 200 };
  }
  return { ok: true, value: { id: body.id, location: { latitude: loc.latitude, longitude: loc.longitude } } };
}

/**
 * Text Search (New)。項目は places.id と places.googleMapsUri だけ（place_id の付与。research.md S-05）。
 * area は矩形に絞る（locationRestriction）か、矩形に寄せるだけ（locationBias）。
 */
export async function searchText(
  input: Common & { textQuery: string; area: { restrict: LatLngRect } | { bias: LatLngRect } },
): Promise<PlacesResult<{ id: string; googleMapsUri: string | null }[]>> {
  const body = {
    textQuery: input.textQuery,
    languageCode: "ja",
    pageSize: 5,
    ...("restrict" in input.area
      ? { locationRestriction: { rectangle: input.area.restrict } }
      : { locationBias: { rectangle: input.area.bias } }),
  };
  const r = await call(input, `${BASE}/places:searchText`, {
    method: "POST",
    fieldMask: "places.id,places.googleMapsUri",
    body,
  });
  if (!r.ok) return r;
  if (!isRecord(r.value)) return { ok: false, kind: "other", status: 200 };
  // 候補が無いとき、Google は places を省く
  const places = r.value.places ?? [];
  if (!Array.isArray(places)) return { ok: false, kind: "other", status: 200 };
  const value: { id: string; googleMapsUri: string | null }[] = [];
  for (const p of places) {
    if (!isRecord(p) || typeof p.id !== "string") return { ok: false, kind: "other", status: 200 };
    value.push({ id: p.id, googleMapsUri: typeof p.googleMapsUri === "string" ? p.googleMapsUri : null });
  }
  return { ok: true, value };
}
