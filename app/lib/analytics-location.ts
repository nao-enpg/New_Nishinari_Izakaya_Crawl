// 計測に送る URL（specs/004-izakaya の research.md R-12、data-model.md の 2「計測の URL」、FR-028）。
// 許可したクエリ（locale・q[name_cont]・q[tags_id_all][]）だけを元の順・元の文字のまま残し、ほかは全部落とす
// （lat・lng・q[s]・/login の return_to など）。# 以降も送らない。外の部品を読み込まない。
// F8（specs/008-izakaya-list-more の contracts/head.md、research.md R-06、FR-011）: page_view は、この絞った URL が
// 前に送ったものから変わったときだけ送る（shouldSendPageView）。shown は許可リストに無いので、「次の10件を表示」では送らない。

// 画面の中身を変えるクエリを後で足すときは、ここにも足す（足さないと、そのクエリだけが変わる移動で page_view が出なくなる。F8 の R-06）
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

/**
 * page_view を送るか。lastSent は前に送った page_location（analyticsPageLocation で絞った URL。まだ送っていなければ null）、
 * url は今の URL（オリジンから）。絞った URL が lastSent と違うときだけ真（許可していないクエリと # だけの違いでは送らない）
 */
export function shouldSendPageView(lastSent: string | null, url: string): boolean {
  return analyticsPageLocation(url) !== lastSent;
}
