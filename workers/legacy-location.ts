// 入口の 0 番: URL の座標（lat・lng）を外す（specs/004-izakaya の research.md R-13・S-01、contracts/http.md、C-015）。
// 現行の形の URL（/izakayas?lat=…&lng=…）が Workers Logs に URL ごと残らないよう、要求を React Router に渡す前に、2 つのキーを外した URL へ 302 で移す。
// どのパスにも当てる（経路の照合が末尾の / を許すので、パスで絞ると抜けが出る）。F4 から F7 まで、lat・lng を読む画面は無い。
// 外の部品を読み込まない。ログは出さない（呼び出し側の handleRequest も、当たったときは要求のログの行も失敗のログも出さない）。
// 実際に中継する /__/auth/ の要求（Firebase の設定があり、workers/auth-proxy.ts の isAuthProxyRequest が真）は、呼び出し側がこの関数を呼ばない。
// 中継しない /__/auth/ の要求（エンコードした区切りを含むパス、Firebase の設定が無い環境）は、ほかのパスと同じに外す（spec の FR-023。T071）。

const LOCATION_KEYS = new Set(["lat", "lng"]);

/** 項目（`&` で区切った 1 つ）のキー（`=` の前）をデコードして、lat か lng か見る。デコードできない形は、lat・lng ではないとする */
function isLocationParam(segment: string): boolean {
  const rawKey = segment.split("=", 1)[0] ?? "";
  try {
    return LOCATION_KEYS.has(decodeURIComponent(rawKey.replace(/\+/g, " ")));
  } catch {
    return false;
  }
}

/**
 * GET・HEAD で、クエリに lat か lng のキーがあれば、その 2 つ（すべての値）だけを外した URL への 302 を返す（本文なし）。
 * ほかのクエリは元の文字のまま、順も残す（URLSearchParams で組み直さない）。移り先は要求と同じスキーム・ホスト（HTTPS には変えない）。
 * 当たらなければ null（次の段へ）。セキュリティヘッダーは呼び出し側が付ける。
 */
export function stripLocationParams(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  if (url.search === "") return null;

  const segments = url.search.slice(1).split("&");
  if (!segments.some(isLocationParam)) return null;

  const kept = segments.filter((segment) => !isLocationParam(segment));
  url.search = kept.length > 0 ? `?${kept.join("&")}` : "";
  return new Response(null, { status: 302, headers: { Location: url.toString() } });
}
