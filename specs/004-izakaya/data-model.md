# Data Model: 居酒屋（F4）

**Date**: 2026-12-07 | **Plan**: [plan.md](plan.md) | **Research**: [research.md](research.md)

F4 は**テーブルも列も足さない**（マイグレーションは無い。作り直しも無い）。F2 の `izakayas`・`tags`・`izakaya_tags`・`favorites` と、F3 の `users`（セッションの持ち主）を使う。列の正は `prisma/schema.prisma`、列ごとの根拠は `specs/002-data-migration/data-model.md`。

## 1. 使うテーブルと、F4 がすること

| テーブル | F4 がすること | 使う列 |
| --- | --- | --- |
| `izakayas` | 読むだけ | `id`・`name`・`description`（詳細だけ）・`sort_order`・`hidden`・`place_id`・`lat`・`lng`・`location_fetched_at` |
| `tags` | 読むだけ | `id`・`name`・`sort_order` |
| `izakaya_tags` | 読むだけ | `izakaya_id`・`tag_id`（主キーは組。`tag_id` に索引） |
| `favorites` | 作る・消す・読む | `id`・`user_id`・`izakaya_id`・`created_at`（組は一意。`izakaya_id` に索引。一意の組の索引が `user_id` で始まるので、ユーザーごとの読み取りにも使える） |
| `users` | 変えない | お気に入りの持ち主（セッションのユーザーの番号） |

- 索引は足さない。一覧は約 190 店を全部読むので、索引の有無で変わらない。お気に入りはユーザーごとに数件〜数十件。
- `favorites` に更新日時は無い（作って消すだけ。architecture.md 14 節の「行を変える処理は更新日時を今に」は当たらない）。作成日時は `toDbDateTime(now)`（`+00:00` 付きの ISO 8601、ミリ秒まで）。

## 2. 決まり

| 決まり | 中身 | 置き場 |
| --- | --- | --- |
| 載せている店 | `hidden = 0 AND place_id IS NOT NULL`（F2 の `isListed`） | `app/lib/izakaya-rules.ts`（既にある） |
| 座標が有効 | `location_fetched_at` が今から 30 日前より新しい（F2 の `isLocationValid`） | 同上 |
| 検索のパラメータ | `locale`・`q[name_cont]`（最後の値）・`q[tags_id_all][]` だけ。店名は前後の空白を除き、空なら条件なし、200 文字を超えたら0件。タグは空の値を除き、`^[1-9][0-9]{0,8}$` に合わない値が1つでもあれば0件、重ねを除き、50 個を超えたら0件（R-01・S-09） | `app/lib/izakaya-search.ts` |
| LIKE の語 | `\` → `\\`、`%` → `\%`、`_` → `\_` にして `%…%` で囲み、`ESCAPE '\'` | 同上 |
| 番号 | 店とお気に入りの番号は `^[1-9][0-9]{0,8}$` だけ（`01`・`1-x` などほかは 404。S-09） | 同上 |
| 近い10件 | 有効な座標のある店から、半径 6378.137km の球の大円の距離で近い順に10件（同じ距離なら表示順） | `app/lib/nearby.ts` |
| ボタンの URL | research.md R-08 | `app/lib/izakaya-links.ts` |
| 計測の URL | 許可したクエリ（`locale`・`q[name_cont]`・`q[tags_id_all][]`）だけ（FR-028） | `app/lib/analytics-location.ts` |

### 関数の名前と型（tasks はこの名前を使う。Phase ごとに別のサブエージェントが作っても、名前がずれないように）

```ts
// app/lib/izakaya-search.ts（純粋。サーバーとブラウザの両方で使う）
type IzakayaQuery = { name: string; tagIds: number[] };      // name は前後の空白を除いた語（条件なしは ""）。tagIds は重ねを除いた、読んだ順
type IzakayaSearch = IzakayaQuery & { none: boolean };      // none: 「0件」の印（長すぎる語・誤ったタグの値・50 個を超えるタグ。店・店のタグ・お気に入りは読まない。タグの欄のために、すべてのタグを表示順に読む1文だけは流す〈2026-12-07 T061 のレビュー〉）
function parseIzakayaSearch(params: URLSearchParams): IzakayaSearch;
function parseId(value: string | undefined | null): number | null;   // ^[1-9][0-9]{0,8}$ だけ
function likePattern(name: string): string;                          // `\`・`%`・`_` を逃がし、`%…%` で囲む
function toggleTag(tagIds: number[], tagId: number, orderedTagIds: number[]): number[]; // 足すか外し、表示順（orderedTagIds の順）に並べる
function izakayasHref(query: IzakayaQuery, locale: Locale): string; // `/izakayas?…`。tagIds は渡した順。locale は F1 の決まり

// app/lib/nearby.ts（純粋）
type LatLng = { lat: number; lng: number };
type MapMarker = { id: number; title: string; lat: number; lng: number };
function distanceKm(a: LatLng, b: LatLng): number;
function selectNearest<T extends { location: LatLng | null }>(shops: T[], position: LatLng, limit: number): T[];
function toMapMarkers(shops: { id: number; name: string; location: LatLng | null }[]): MapMarker[];

// app/lib/izakaya-links.ts（純粋）
function izakayaLinks(shop: { name: string; placeId: string }): { googleMap: string; directions: string; youtube: string };

// app/lib/analytics-location.ts（純粋）
function analyticsPageLocation(url: string): string;   // 許可したクエリだけを元の順で残す

// workers/legacy-location.ts
function stripLocationParams(request: Request): Response | null; // 当たらなければ null。ほかのクエリは元の文字のまま（組み直さない）

// app/lib/google/maps-config.server.ts
type MapsConfig = { browserKey: string; mapId: string | null };
function readMapsConfig(env: { MAPS_BROWSER_KEY?: string; MAPS_MAP_ID?: string }): MapsConfig | null;

// app/lib/google/maps-loader.ts（と maps-loader.e2e.ts。同じ名前で出す）
function buildMapsScriptUrl(options: { browserKey: string; locale: Locale }, callbackName: string): string;
function loadGoogleLibraries(options: { browserKey: string; locale: Locale }, libraries: ("maps" | "marker" | "places")[]): Promise<void>;

// app/lib/izakaya-list.server.ts
function listIzakayas(db: D1Database, search: IzakayaSearch, userId: number | null, now: Date): Promise<Pick<IzakayaListData, "shops" | "tags" | "query">>;
function getIzakayaDetail(db: D1Database, id: number): Promise<IzakayaDetailData["shop"] | null>;

// app/lib/favorites.server.ts
function addFavorite(db: D1Database, userId: number, izakayaId: number, now: Date): Promise<number | null>;   // お気に入りの番号。作れなければ null
function removeFavorite(db: D1Database, userId: number, favoriteId: number): Promise<number | null>;          // 消した行の店の番号。見つからなければ null
function listProfileFavorites(db: D1Database, userId: number): Promise<ProfileData["favorites"]>;
```

## 3. 文（`env.DB`。Prisma は要求の中で使わない。S-05）

`?` の番号は引数の順。どれも `prepare().bind()` で値を渡す（文に値を埋め込まない）。

### 一覧（`app/lib/izakaya-list.server.ts`。1回の `batch()`）

1. 店: `SELECT id, name, place_id, lat, lng, location_fetched_at FROM izakayas WHERE hidden = 0 AND place_id IS NOT NULL` ＋（店名があれば）`AND name LIKE ? ESCAPE '\'` ＋（タグがあれば）`AND id IN (SELECT izakaya_id FROM izakaya_tags WHERE tag_id IN (?, …) GROUP BY izakaya_id HAVING COUNT(*) = ?)` ＋ `ORDER BY sort_order, id`
2. 載せている店のタグ（番号だけ。名前は 3 から引く）: `SELECT it.izakaya_id, it.tag_id FROM izakaya_tags it JOIN tags t ON t.id = it.tag_id JOIN izakayas i ON i.id = it.izakaya_id WHERE i.hidden = 0 AND i.place_id IS NOT NULL ORDER BY t.sort_order, t.id`
3. すべてのタグ: `SELECT id, name FROM tags ORDER BY sort_order, id`
4. （ログイン中だけ）`SELECT id, izakaya_id FROM favorites WHERE user_id = ?`

### 詳細（`app/lib/izakaya-list.server.ts`。1回の `batch()`）

1. `SELECT id, name, description, place_id FROM izakayas WHERE id = ? AND hidden = 0 AND place_id IS NOT NULL`
2. `SELECT t.id, t.name FROM izakaya_tags it JOIN tags t ON t.id = it.tag_id WHERE it.izakaya_id = ? ORDER BY t.sort_order, t.id`

### お気に入り（`app/lib/favorites.server.ts`）

- 登録（1回の `batch()`）:
  1. `INSERT INTO favorites (user_id, izakaya_id, created_at) SELECT ?1, id, ?2 FROM izakayas WHERE id = ?3 AND hidden = 0 AND place_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM favorites WHERE user_id = ?1 AND izakaya_id = ?3) ON CONFLICT (user_id, izakaya_id) DO NOTHING`
  2. `SELECT f.id FROM favorites f JOIN izakayas i ON i.id = f.izakaya_id WHERE f.user_id = ?1 AND f.izakaya_id = ?3 AND i.hidden = 0 AND i.place_id IS NOT NULL`
  - 2 が空なら、存在しない店か載せていない店（404）。行は作っていない。
  - `NOT EXISTS` で、既にあるときに番号の記録（`sqlite_sequence`）を進めない。同時の要求ですり抜けた分は `ON CONFLICT` が受ける（research.md R-09）。
  - 書き込みは 1 の1文だけ（2 は読み取り）。途中で失敗しても、書きかけの状態は残らない。
- 解除（1文）: `DELETE FROM favorites WHERE id = ?1 AND user_id = ?2 RETURNING izakaya_id`（返る行が無ければ「見つからない」）
- マイページ（1文）: `SELECT f.id AS favorite_id, i.id, i.name, i.place_id FROM favorites f JOIN izakayas i ON i.id = f.izakaya_id WHERE f.user_id = ? AND i.hidden = 0 AND i.place_id IS NOT NULL ORDER BY f.created_at DESC, f.id DESC`

持ち主の条件: お気に入りを変える文と、ユーザーのお気に入りを読む文は、どれもログイン中のユーザーの番号（`userContext`）だけで行を指す（要求の値で指定させない。憲法 III、architecture.md 14 節）。

## 4. loader と action の値（ブラウザに渡るもの）

秘密の値・Google アカウントの ID・セッション ID・ユーザーの番号は渡さない。

```ts
// 一覧（/izakayas）
type IzakayaListData = {
  shops: {
    id: number;
    name: string;                       // 自前の店名
    placeId: string;                    // 写真の部品に渡す
    tagIds: number[];                   // 表示順。名前は下の tags から引く（値を小さくする。R-02・S-08）
    location: { lat: number; lng: number } | null; // 有効な座標だけ（FR-019）
    favoriteId: number | null;          // ログイン中だけ意味がある
  }[];
  tags: { id: number; name: string }[];   // すべてのタグ（表示順。1回だけ）
  query: { name: string; tagIds: number[] }; // 今の条件（読み取った後の値）
  isLoggedIn: boolean;
  maps: { browserKey: string; mapId: string | null } | null; // S-07
};

// 詳細（/izakayas/:id）
type IzakayaDetailData = {
  shop: { id: number; name: string; description: string | null; placeId: string; tags: { id: number; name: string }[] };
  links: { googleMap: string; directions: string; youtube: string };
  maps: { browserKey: string } | null;
};

// マイページ（/profile。F3 の { name } に足す）
type ProfileData = {
  name: string;
  favorites: { favoriteId: number; id: number; name: string; placeId: string }[];
  maps: { browserKey: string } | null;
};

// お気に入りの action（JavaScript があるとき。inline=1）。404 も投げずに data() で返す（research.md R-09）
type FavoriteResult = { favoriteId: number | null; notFound?: true };
// お気に入りの loader（GET・HEAD）: いつも 404 を投げる（画面の経路。部品は null）
```

## 5. 辞書に足すキー（`app/i18n/ja.ts`・`en.ts`）

| キー | 日本語 | 英語 | 出どころ |
| --- | --- | --- | --- |
| `izakayas.index.search_by_name` | 店名で検索する | Search by Name | 現行の訳語 |
| `izakayas.index.hide_search_by_name` | 店名検索を隠す | Hide Name Search | 同上 |
| `izakayas.index.search_by_tags` | タグで検索する | Search by Tags | 同上 |
| `izakayas.index.hide_search_by_tags` | タグで検索を隠す | Hide Tag Search | 同上 |
| `izakayas.index.search` | 検索 | Search | 同上 |
| `izakayas.index.clear_search` | 検索解除 | Clear Search | 同上 |
| `izakayas.index.clear_narrow_down` | 絞り込み解除 | Clear Narrow Down | 同上 |
| `izakayas.index.show_map` | Googleマップを表示 | Show Google Map | 同上 |
| `izakayas.index.hide_map` | Googleマップを隠す | Hide Google Map | 同上 |
| `izakayas.index.search_nearby` | 現在地から近い10件を表示 | Show 10 Nearby from Current Location | 同上 |
| `izakayas.show.google_map` | Google Mapで見る | View on Google Map | 同上 |
| `izakayas.show.direction_search` | 行き方を調べる | Search Directions | 同上 |
| `izakayas.show.youtube_search` | YouTubeで検索 | Search on YouTube | 同上 |
| `profiles.show.favorite_izakaya` | お気に入り居酒屋 | Favorite Izakayas | 同上 |
| `izakayas.favorite` | お気に入り | Favorite | 新しい文言（S-06。関門1で承認） |
| `izakayas.photo_alt` | （実装の中で出す） | （実装の中で出す） | 現行の alt「izakaya」（D-007） |
| `flash.messages.favorites_not_found` | （実装の中で出す） | Favorite not found | 現行の直書き（D-007） |
| `flash.messages.geolocation_unsupported` | （実装の中で出す） | Geolocation is not supported by this browser. | 同上 |
| `flash.messages.geolocation_failed` | 現在地を取得できませんでした。位置情報の利用を許可してください | （実装の中で出す） | 新しい文言（D-030。日本語は 2026-12-07 に承認） |

- 現行の `izakayas.index.title`・`select_plan`・`add_izakaya` は F4 で使わない（題名はサイト名だけ〈F1〉、旅程表は F5）。使わないキーは置かない（F1 の決まり）。
- 「実装の中で出す」の文言は、実装の Phase で日英の案を出し、Nao が承認する（FR-029）。

## 6. 設定（S-07）

| 名前 | 置き場 | 値 |
| --- | --- | --- |
| `MAPS_BROWSER_KEY` | Workers の secret（`workers/env.d.ts` に別の型 `MAPS_BROWSER_KEY?: string`。F3 の `FIREBASE_API_KEY` と同じ）。`e2e` は `vars` の合成の値 | staging はマージの後に Nao、本番は T26 |
| `MAPS_MAP_ID` | `wrangler.jsonc` の `vars`（最上位〈手元〉・`staging`・`production`・`e2e`） | staging・本番は T11 で Nao が作った値。e2e は `e2e-dummy-map-id`。最上位（手元）は `DEMO_MAP_ID`（Google が開発用に用意した値。新しいピンが出る） |

## 7. ブラウザの中の状態

| 状態 | 置き場 | 消えるとき |
| --- | --- | --- |
| 店名検索・タグの欄の開閉 | `<details>` の `open`（DOM） | 一覧から出たとき・読み直したとき |
| 地図の欄の開閉と、作った地図 | 一覧の部品の状態と `useRef` | 同上 |
| 現在地の座標 | 一覧の部品の `useRef`（メモリだけ） | 同上。`history.state`・URL・保存には入れない |
| 近い10件の印 | `history.state`（`{ nearby: true }`。座標は入れない） | 条件を変えて移ったとき（印の無い履歴になる） |
| ハートの状態 | loader の `favoriteId` と、最後の action の応答 | 一覧を読み直したとき |
| Maps の読み込み | `maps-loader.ts` の `Promise`（ページで1つ） | ページを読み込み直したとき |

## 8. 合成データ（`scripts/seed/synthetic.ts`。R-16）

- **F2 の移行のテストが使う `SYNTHETIC_DATASET` と `SYNTHETIC_IZAKAYA_EXTRAS` は変えない**。F2 の移行のテスト（`test/db/import.test.ts`・`test/db/places-import.test.ts`・`scripts/migrate/test/` の下）は、次の番号（`izakayas: 9` など）と件数を直に書いているため（tasks のレビューの 1）。
- F4 の分は、手元の D1 に入れる合成データ（`pnpm db:seed`・`pnpm db:reset`。`scripts/seed/seed-sql.ts` の `buildSeedStatements`）だけに足す。`SYNTHETIC_SEED_DATASET`（`SYNTHETIC_DATASET` に F4 の店・店とタグの組・お気に入りを足したもの）と `SYNTHETIC_SEED_EXTRAS`（同じく店の place_id・座標）を作り、`buildSeedStatements` はこの2つと `syntheticDatasetReport(SYNTHETIC_SEED_DATASET)` を使う。`write-synthetic-dataset.ts` は `SYNTHETIC_DATASET` のまま。
- 足すもの: 有効な座標のある載せている店を 10 店ほど（番号は今の最大の続き、座標は西成の範囲の合成の値、店名に `100%`・`a_b`・`c\d`・`Bar ABC`・`ＡＢＣ` を含む）と、そのタグの組。合成のユーザー1のお気に入りに、非表示の店（8）と place_id の無い店（7）を足す。
- 数の決まり（E2E の前提）: 有効な座標のある載せている店は 11 以上（条件なしの近い10件で、10 件に切ることを確かめる）。タグの1つ（例: 番号の小さいタグ）は、有効な座標のある載せている店のうち 2〜9 店にだけ付ける（タグで絞った近い10件が 10 件未満になる）。
- 実データの値（店名・place_id・座標）は使わない（place_id は F2 の `placeId(n)` の合成の形）。
- E2E は合成のユーザー1のお気に入りを変えない（読むだけ）。ハートのテストは、テストごとに一意の `googleSub` の新しい人で行う（research.md R-16）。
- 件数を見ているテスト（合成データ・F3 の E2E）を直す。
