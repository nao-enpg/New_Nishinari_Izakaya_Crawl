// 一覧の問い合わせ（specs/004-izakaya の research.md R-01・R-02・S-05・S-08、data-model.md の 3「一覧」・4 `IzakayaListData`、tasks.md T029）。
// 経路のファイル（app/routes/izakayas.tsx）に置かないのは、React Router が、経路のファイルの loader・action 以外の export が `.server` のモジュールに依ると、ビルドを止めるため。
// - 要求の中で Prisma の client を使わない。D1 は `env.DB` の文（prepare().bind()）を batch() の1回で読む。値は文に埋め込まない
// - 載せている店（hidden = 0 かつ place_id あり）の条件は SQL に書き、座標の有効（取得から 30 日以内）は関数の中で `isLocationValid` で決める
//   （決まりを app/lib/izakaya-rules.ts の1か所に保つ）
// - 店名は LIKE のワイルドカードを逃がす（likePattern + ESCAPE '\'）。タグの AND は GROUP BY … HAVING COUNT(*)
// - 「0 件」の印（search.none）では、店・店のタグ・お気に入りは読まない（0 件のまま）。タグの欄は、ふつうの一覧と同じに、すべてのタグを表示順に読む
//   （FR-004。タグを読む1文だけを batch() で流す。2026-12-07 T061 のレビュー）
// - 返す値は小さくする（S-08）: 店にはタグの番号だけを持たせ、タグの名前は tags に1回だけ。紹介文・表示順・取得日時は返さない
// - お気に入りの番号は、渡した userId の分だけ（userId は loader が userContext から取る。要求の値から取らない）
// - 並び（F13。specs/013-izakaya-list-random の research.md R-01・S-02）: 店の文は番号の順。種を渡されたら seededShuffle で混ぜる（種は loader が決める）
// - 詳細（getIzakayaDetail）: 載せている店だけを `batch()` の1回（店・タグの2文）で読む。紹介文は NULL のまま返す（空白の扱いは loader）
//   F23（specs/023-izakaya-reviews の data-model.md の 3.1、research.md R-03）: 同じ batch() にクチコミの件数と一覧の2文を足し（4文）、reviews を返す。
//   見ている人の番号は loader が userContext から取って渡す（要求の値から取らない。ログインしていなければ 0）
// - F24（specs/024-izakaya-checkins の data-model.md の 3.1・4、research.md R-07〜R-09）: ログイン中だけ、同じ batch() に本人の来店回数の1文を足す。
//   一覧は visitCounts（出す店のうち1回以上の店だけ）、詳細は checkin（店の有効な座標と本人の回数）。ログインしていなければ文を足さない
import { checkinCountsStatement, checkinVisitStatement, toVisitCounts, toVisitSummary, type VisitSummary } from "./checkins.server";
import { visitDayJst } from "./checkins/rules";
import { isLocationValid } from "./izakaya-rules";
import { likePattern, type IzakayaQuery, type IzakayaSearch } from "./izakaya-search";
import { reviewListStatements, toReviewListData } from "./reviews.server";
import type { ReviewListData } from "./reviews/rules";
import { seededShuffle } from "./seeded-shuffle";

/** 一覧の loader の値（ブラウザに渡るもの。秘密の値・ユーザーの番号・Google アカウントの ID・セッション ID は入れない） */
export type IzakayaListData = {
  shops: {
    id: number;
    /** 自前の店名 */
    name: string;
    /** 写真の部品に渡す */
    placeId: string;
    /** 表示順。名前は tags から引く（値を小さくする） */
    tagIds: number[];
    /** 有効な座標だけ（FR-019） */
    location: { lat: number; lng: number } | null;
    /** ログイン中だけ意味がある */
    favoriteId: number | null;
  }[];
  /** すべてのタグ（表示順。1回だけ） */
  /** 全タグ（表示順）。category は見出し（NULL は「その他」。app/lib/tag-categories.ts、差分台帳 C-054） */
  tags: { id: number; name: string; category: string | null }[];
  /** 今の条件（読み取った後の値） */
  query: IzakayaQuery;
  isLoggedIn: boolean;
  maps: { browserKey: string; mapId: string | null } | null;
  /** 並びの種（F13。URL の random。無ければ loader が決めた値）。リンクとフォームに付ける種は、いつもこの値 */
  seed: number;
  /** 本人の店ごとの来店回数（店の番号 → 回数。出す店のうち1回以上の店だけ）。ログインしていなければ {}（F24） */
  visitCounts: Record<number, number>;
};

type ShopRow = {
  id: number;
  name: string;
  place_id: string;
  lat: number | null;
  lng: number | null;
  location_fetched_at: string | null;
};
type TagLinkRow = { izakaya_id: number; tag_id: number };
type TagRow = { id: number; name: string; category: string | null };
type FavoriteRow = { id: number; izakaya_id: number };

/** 店の文と、その引数（条件に応じて足す） */
function buildShopsStatement(db: Pick<D1Database, "prepare">, search: IzakayaSearch): D1PreparedStatement {
  let sql = `SELECT id, name, place_id, lat, lng, location_fetched_at FROM izakayas WHERE hidden = 0 AND place_id IS NOT NULL`;
  const binds: (string | number)[] = [];
  if (search.name !== "") {
    sql += ` AND name LIKE ? ESCAPE '\\'`;
    binds.push(likePattern(search.name));
  }
  // 重ねは除いて数える（HAVING COUNT(*) は、選んだ違うタグの数と合わせる）
  const tagIds = [...new Set(search.tagIds)];
  if (tagIds.length > 0) {
    const marks = tagIds.map(() => "?").join(", ");
    sql += ` AND id IN (SELECT izakaya_id FROM izakaya_tags WHERE tag_id IN (${marks}) GROUP BY izakaya_id HAVING COUNT(*) = ?)`;
    binds.push(...tagIds, tagIds.length);
  }
  // 番号の順に並べてから種で混ぜる（F13 の research.md S-02。表示順は取り込みで変わりうるので使わない）
  sql += ` ORDER BY id`;
  return db.prepare(sql).bind(...binds);
}

/**
 * 一覧に出す店・タグ・今の条件を読む（loader が isLoggedIn と maps を足す）。
 * `batch()` の1回（店・載せている店のタグ・すべてのタグ。ログイン中だけ、そのユーザーのお気に入りを足した4文。旅程表のプルダウンの文は F15 で外した）。
 */
export async function listIzakayas(
  db: Pick<D1Database, "prepare" | "batch">,
  search: IzakayaSearch,
  userId: number | null,
  now: Date,
  /** 並びの種（F13）。渡したときは、番号の順の店を seededShuffle で混ぜる。渡さなければ番号の順（テスト用） */
  seed?: number,
): Promise<Pick<IzakayaListData, "shops" | "tags" | "query" | "visitCounts">> {
  const query: IzakayaQuery = { name: search.name, tagIds: search.tagIds };
  const tagsStatement = db.prepare(`SELECT id, name, category FROM tags ORDER BY sort_order, id`);
  // 「0 件」の印: どの店にも当たらない条件。店・店のタグ・お気に入りは読まず、タグの欄のためにすべてのタグだけを読む
  if (search.none) {
    const [tagResult] = await db.batch([tagsStatement]);
    const tagRows = tagResult!.results as TagRow[];
    return { shops: [], tags: tagRows.map((tag) => ({ id: tag.id, name: tag.name, category: tag.category })), query, visitCounts: {} };
  }

  const statements = [
    buildShopsStatement(db, search),
    db.prepare(
      `SELECT it.izakaya_id, it.tag_id FROM izakaya_tags it JOIN tags t ON t.id = it.tag_id JOIN izakayas i ON i.id = it.izakaya_id WHERE i.hidden = 0 AND i.place_id IS NOT NULL ORDER BY t.sort_order, t.id`,
    ),
    tagsStatement,
  ];
  // ログイン中だけ、そのユーザーのお気に入りを足す。同じ batch() の中（往復は1回のまま）。旅程表は F15 で詳細へ移したので読まない
  // 本人の来店回数（F24）も同じ batch() に足す（5文目）
  if (userId !== null) {
    statements.push(db.prepare(`SELECT id, izakaya_id FROM favorites WHERE user_id = ?`).bind(userId));
    statements.push(checkinCountsStatement(db, userId));
  }

  const results = await db.batch(statements);
  const shopRows = results[0]!.results as ShopRow[];
  const tagLinkRows = results[1]!.results as TagLinkRow[];
  const tags = results[2]!.results as TagRow[];
  const favoriteRows = userId === null ? [] : (results[3]!.results as FavoriteRow[]);
  // 来店回数は出す店の分だけ返す（載せていない店の番号を画面に渡さない）
  const visitCounts = userId === null ? {} : toVisitCounts(results[4]!, new Set(shopRows.map((row) => row.id)));

  // 店ごとのタグの番号（タグの表示順。文 2 の並びのまま）
  const tagIdsByShop = new Map<number, number[]>();
  for (const row of tagLinkRows) {
    const list = tagIdsByShop.get(row.izakaya_id);
    if (list) list.push(row.tag_id);
    else tagIdsByShop.set(row.izakaya_id, [row.tag_id]);
  }
  const favoriteIdByShop = new Map(favoriteRows.map((row) => [row.izakaya_id, row.id]));

  const ordered = seed === undefined ? shopRows : seededShuffle(shopRows, seed, (row) => row.id);
  const shops = ordered.map((row) => ({
    id: row.id,
    name: row.name,
    placeId: row.place_id,
    tagIds: tagIdsByShop.get(row.id) ?? [],
    location: validLocation(row, now),
    favoriteId: favoriteIdByShop.get(row.id) ?? null,
  }));
  return {
    shops,
    tags: tags.map((tag) => ({ id: tag.id, name: tag.name, category: tag.category })),
    query,
    visitCounts,
  };
}

/** 座標が有効（取得から 30 日以内。isLocationValid）で、緯度経度がそろうときだけ返す */
function validLocation(row: Pick<ShopRow, "lat" | "lng" | "location_fetched_at">, now: Date): { lat: number; lng: number } | null {
  if (row.lat === null || row.lng === null) return null;
  const fetchedAt = row.location_fetched_at === null ? null : new Date(row.location_fetched_at);
  return isLocationValid({ locationFetchedAt: fetchedAt }, now) ? { lat: row.lat, lng: row.lng } : null;
}

/** 詳細の loader の値（ブラウザに渡るもの。秘密の値・ユーザーの番号・座標は入れない。maps の Map ID も渡さない） */
export type IzakayaDetailData = {
  shop: { id: number; name: string; description: string | null; placeId: string; tags: { id: number; name: string }[] };
  links: { googleMap: string; directions: string; youtube: string };
  maps: { browserKey: string } | null;
};

type DetailRow = {
  id: number;
  name: string;
  description: string | null;
  place_id: string;
  lat: number | null;
  lng: number | null;
  location_fetched_at: string | null;
};

/** 詳細のチェックインの値（F24。data-model.md の 4.1）。ログインしていなければ null */
export type CheckinDetail = {
  /** 店の有効な座標（取得から 30 日以内）。無ければ null（ボタンを押せない形にする。FR-013） */
  location: { lat: number; lng: number } | null;
  visits: VisitSummary;
};

/**
 * 店の詳細を読む（data-model.md の 3「詳細」）。載せている店（hidden = 0 かつ place_id あり）だけ。
 * 非表示・place_id の無い店・無い番号は null（呼ぶ側は同じ 404 にする。クチコミの文の結果は使わない）。タグは表示順（sort_order、同じなら番号）。
 * `batch()` の1回（店・タグ・クチコミの件数・クチコミの一覧の4文。F23。ログイン中はお気に入りの1文を足して5文。A-010）。値は bind で渡す。
 * viewerId は見ている人の番号（ログインしていなければ 0）。その人のクチコミにだけ mine（消すのに使う番号）を付ける。
 * favoriteId は、見ている人がこの店をお気に入りに入れていれば、そのお気に入りの番号（入れていない・ログインしていなければ null。A-010）
 * checkin（F24）は、ログイン中だけ店の有効な座標（now で決める）と本人の回数（ログイン中は6文目）。ログインしていなければ null で、座標を返さない
 */
export async function getIzakayaDetail(
  db: Pick<D1Database, "prepare" | "batch">,
  id: number,
  viewerId = 0,
  now: Date = new Date(),
): Promise<(IzakayaDetailData["shop"] & { reviews: ReviewListData; favoriteId: number | null; checkin: CheckinDetail | null }) | null> {
  const [reviewCount, reviewList] = reviewListStatements(db, id, viewerId);
  const statements = [
    db
      .prepare(`SELECT id, name, description, place_id, lat, lng, location_fetched_at FROM izakayas WHERE id = ? AND hidden = 0 AND place_id IS NOT NULL`)
      .bind(id),
    db
      .prepare(`SELECT t.id, t.name FROM izakaya_tags it JOIN tags t ON t.id = it.tag_id WHERE it.izakaya_id = ? ORDER BY t.sort_order, t.id`)
      .bind(id),
    reviewCount,
    reviewList,
  ];
  // 見ている人のお気に入り（A-010）。ログインしていない（0）ときは文を足さない（読み込みを省く）
  // 本人の来店回数（F24）も同じ。ログインしていないときは足さない
  if (viewerId > 0) {
    statements.push(db.prepare(`SELECT id FROM favorites WHERE user_id = ? AND izakaya_id = ? LIMIT 1`).bind(viewerId, id));
    statements.push(checkinVisitStatement(db, viewerId, id, visitDayJst(now)));
  }
  const [shopResult, tagResult, countResult, listResult, favoriteResult, visitResult] = await db.batch(statements);
  const row = (shopResult!.results as DetailRow[])[0];
  if (row === undefined) return null;
  const tags = (tagResult!.results as TagRow[]).map((tag) => ({ id: tag.id, name: tag.name }));
  const reviews = toReviewListData(countResult!, listResult!);
  const favoriteId = favoriteResult === undefined ? null : ((favoriteResult.results as { id: number }[])[0]?.id ?? null);
  const checkin = visitResult === undefined ? null : { location: validLocation(row, now), visits: toVisitSummary(visitResult) };
  return { id: row.id, name: row.name, description: row.description, placeId: row.place_id, tags, reviews, favoriteId, checkin };
}
