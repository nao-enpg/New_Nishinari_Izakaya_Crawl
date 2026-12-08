// 計測に送る URL（specs/004-izakaya の research.md R-12、data-model.md の 2「計測の URL」、FR-028）。
// 許可したクエリ（locale・q[name_cont]・q[tags_id_all][]）だけを元の順・元の文字のまま残し、ほかは全部落とす
// （lat・lng・q[s]・/login の return_to など）。# 以降も送らない。外の部品を読み込まない。

const ALLOWED_KEYS = new Set(["locale", "q[name_cont]", "q[tags_id_all][]"]);

function isAllowed(segment: string): boolean {
  const rawKey = segment.split("=", 1)[0] ?? "";
  try {
    return ALLOWED_KEYS.has(decodeURIComponent(rawKey.replace(/\+/g, " ")));
  } catch {
    return false;
  }
}

/** URL（オリジンから）のクエリを、許可したキーだけにする。残るクエリが無ければ ? を付けない */
export function analyticsPageLocation(url: string): string {
  const hashAt = url.indexOf("#");
  const withoutHash = hashAt === -1 ? url : url.slice(0, hashAt);
  const queryAt = withoutHash.indexOf("?");
  if (queryAt === -1) return withoutHash;

  const base = withoutHash.slice(0, queryAt);
  const kept = withoutHash
    .slice(queryAt + 1)
    .split("&")
    .filter((segment) => segment !== "" && isAllowed(segment));
  return kept.length > 0 ? `${base}?${kept.join("&")}` : base;
}
