# Contract: Google の地図と写真の部品（F4）

research.md の S-03・S-04・S-07、R-05〜R-07・R-15。Google の値は保存もキャッシュもしない（FR-025）。

## 読み込み口（`app/lib/google/maps-loader.ts`）

```ts
type MapsConfig = { browserKey: string; locale: "ja" | "en" };
// ページで1回だけ <script> を足し、要るライブラリを読む。失敗は reject（呼ぶ側が表示を落とす）。
// 失敗した後は、同じページでは <script> を足し直さず、以後の呼び出しもすぐに reject（2026-12-07、T061 のレビュー）
function loadGoogleLibraries(config: MapsConfig, libraries: ("maps" | "marker" | "places")[]): Promise<GoogleLibraries>;
```

- `<script src="https://maps.googleapis.com/maps/api/js?key=<キー>&v=weekly&language=<ja|en>&region=JP&loading=async&callback=<名前>">` を1回だけ足し、`google.maps.importLibrary` でライブラリを読む（Google の推奨の動的なライブラリの読み込み）。2回目からは同じ `Promise` を返す。
- **固定する値**: 版の経路は `v=weekly`、`language` は表示中の言語、`region=JP`、`loading=async`。実装のときに、Places UI Kit の文書が Place Details Compact を `weekly` で使えると書いていることを確かめる。`alpha`・`beta` の経路が要るなら、止めて報告する（research.md R-07）。
- Place Details Compact は pre-GA（Experimental）として扱う（予告なく変わりうる。SLA の外）。表示できないときは代替の画像に替わる（research.md R-06 のリスク）。
- 呼ぶのはブラウザだけ（サーバーの描画では呼ばない）。
- E2E のビルドでは `maps-loader.e2e.ts` に替わる（下）。

## 写真の部品（`app/components/place-photo.tsx`）

- 入力: `placeId`、`href`（代替の画像のリンク先。省けば代替の画像はリンクにしない。詳細の画面）、`maps`（設定。無ければ代替の画像）。
- 枠が画面に入ったら（`IntersectionObserver`、`rootMargin: "200px"`）、`places` を読み込み、次の要素を作って入れる（1つの枠に1回だけ）。**画面に入る前には作らない**（課金は要素ごと。全店で作ると無料枠を超える。research.md R-18）:

```html
<gmp-place-details-compact orientation="vertical">
  <gmp-place-details-place-request place="<place_id>"></gmp-place-details-place-request>
  <gmp-place-media></gmp-place-media>
  <gmp-place-rating></gmp-place-rating>
  <gmp-place-type></gmp-place-type>
  <gmp-place-price></gmp-place-price>
  <gmp-place-open-now-status></gmp-place-open-now-status>
  <gmp-place-attribution></gmp-place-attribution>
</gmp-place-details-compact>
```

- `gmp-place-name` は入れない（S-03）。`gmp-place-media` に `lightbox-preferred` を付けない（S-04。写真の拡大をしない）。部品は `<a>` で囲まない（S-04）。部品の上に何も重ねない（帰属を隠さない。FR-027）。明暗と帰属の色は部品の既定のまま。
- 代替の画像に替える: 設定が無い、読み込みの `reject`、要素の `gmp-error`。

## 地図（一覧の部品の中）

- 初めて開いたときに `maps` と `marker` を読み込み、`new Map(要素, { center: { lat: 34.6492213, lng: 135.5033723 }, zoom: 16, mapId })` を1回だけ作る。閉じても消さない。Map ID が無い・読み込みの失敗は、地図の場所を出さない。
- ピン: 表示中の結果のうち `location` のある店ごとに `new AdvancedMarkerElement({ map, position, title: 自前の店名, gmpClickable: true })`（`gmpClickable: true` が無いと、押せない・キーボードで選べないおそれがある。2026-12-07 T061 のレビュー）。`gmp-click` で詳細へ（`navigate`、言語を保つ）。結果が変わったら、古いピンの `map` を `null` にして立て直す。
- 改善2（差分台帳 C-047。2026-12-24）: `gmp-click` は地図の下に札（店名・近い10件なら歩く距離・「詳細」「経路（徒歩）」・閉じる）を出すだけにし、移動は札の「詳細」で行う。近い10件のときは、ピンに `content`（近い順の番号の丸）を渡し、現在地の点を `new AdvancedMarkerElement({ map, position: 現在地, title: "現在地", gmpClickable: false, content, zIndex: 1000 })` で1つ立て、欄を開いているときに `map.fitBounds({ north, south, east, west }, 48)`（現在地とピンが全部入る範囲。core を読まずに LatLngBoundsLiteral で渡す）で寄せる。近い10件でなくなったら `map.setCenter(上の中心)`・`map.setZoom(16)` で戻す。地図は作り直さない（Dynamic Maps の件数は変わらない）。

## 位置情報

- `navigator.geolocation.getCurrentPosition(成功, 失敗, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 })`。座標は部品のメモリだけに置く（data-model.md の 7）。
- 改善1・8 の(1)（差分台帳 A-009。2026-12-24）: 呼び出しは `requestCurrentPosition`（`app/lib/current-position.ts`。投げずに成功か失敗の理由を返す。理由は GeolocationPositionError の code で `denied`〈1〉・`unavailable`〈2・知らない値・呼び出しが投げた〉・`timeout`〈3〉と、geolocation の無い `unsupported`。一覧は今までどおり `unsupported` だけを geolocation_unsupported、ほかを geolocation_failed にする）にした。取れた座標は、タブのメモリの置き場（同じモジュールの変数。保存・送信しない。読み直すと消える）にも入れ、15分の間だけ、おぢのおすすめの距離に使う。

## E2E の差し替え（`app/lib/google/maps-loader.e2e.ts`）

`vite.config.ts` が、E2E のビルド（`CLOUDFLARE_ENV=e2e`）だけ `~/lib/google/maps-loader` をこれに替える。Google に通信しない。

- 目印の値 `E2E_FAKE_GOOGLE_MAPS`（このファイルと `scripts/check-build-artifacts.ts` の2か所に文字のまま置く）。値は実行時に使う（`window.__e2eGoogle.marker` に入れる。使わない値は、ビルドで縮めるときに消えうるため。F3 の目印と同じ）。
- `window.__e2eGoogle`:

```ts
{
  marker: string;         // 目印の値（実行時に使うため）
  loads: number;          // loadGoogleLibraries が <script> の読み込みに当たる回数（ページで 0 か 1。写真が見えれば一覧を開いた時点で 1）
  libraries: string[];    // importLibrary に渡したライブラリの名前（呼んだ順。"maps"・"marker"・"places"）
  maps: number;           // 地図を作った回数
  mapOptions: { center: { lat: number; lng: number }; zoom: number; mapId: string | null }[]; // 地図を作ったときの引数
  markers: { title: string; lat: number; lng: number }[]; // 今立っている押せるピン
  staticMarkers: { title: string; lat: number; lng: number }[]; // 今立っている押せないピン（現在地の点。C-047）
  markerRanks: { title: string; rank: number }[]; // 今立っている番号の丸のピン（content の data-rank。C-047）
  views: ({ kind: "fit"; bounds: { north: number; south: number; east: number; west: number }; padding: number | null } | { kind: "center"; center: { lat: number; lng: number } } | { kind: "zoom"; zoom: number })[]; // 表示の変え方（呼んだ順。C-047）
  placeElements: string[]; // 作った写真の要素の place_id（作った順）
}
```

- 偽の `Map` は、渡された要素に「E2E 地図」の箱を描く。偽の `AdvancedMarkerElement` は、箱の中に `title` を名前にしたボタンを出し、押すと `gmp-click` を出す。渡された `gmpClickable` は、ピンの要素の属性 `data-gmp-clickable` に出す（E2E が確かめる）。`gmpClickable: false` のピンのボタンは押せず、印は `e2e-static-marker`（`e2e-marker` の数に入らない）。渡された `content` は描かず、番号の丸の `data-rank` だけを記録する。偽の `Map` は `fitBounds`・`setCenter`・`setZoom` を `views` に記録する（C-047）。
- 偽の写真の要素（`gmp-place-details-compact` などの名前のカスタム要素）は、中に place_id を書いた箱を出し、`gmp-load` を出す。
- `localStorage` の `e2e.google` が `fail` なら、`loadGoogleLibraries` は `reject`（失敗の表示の確かめ）。`photo-error` なら、読み込みは通り、偽の写真の要素が `gmp-load` の代わりに `gmp-error` を出す（部品のエラーの確かめ）。
- E2E は、`maps.googleapis.com`・`maps.gstatic.com`・`places.googleapis.com` への要求を止め、起きたら失敗にする（`e2e/fixtures.ts` の自動のフィクスチャで要求を記録し、テストの終わりに0件であることを確かめる）。
- E2E は、一覧を開いた直後（スクロールの前）の `placeElements` の数が、スマホ（390×844）で 4 以下、パソコン（1280×800）で 12 以下であることを確かめる（遅れて作ることの確かめ。費用の要）。

## ビルドの検査

- `scripts/check-build-artifacts.ts`: `E2E_FAKE_GOOGLE_MAPS` が、staging・本番・手元のビルドの出力（`.map` を含むすべての文字のファイル）に無いこと。`--expect-present` では E2E のビルドにあること（F3 の目印と同じ扱い。目印は共有のコードのコメントに書かない）。

## 設定

- `MAPS_BROWSER_KEY`（secret。e2e は `vars` の合成の値）、`MAPS_MAP_ID`（`vars`。手元〈最上位〉は `DEMO_MAP_ID`、e2e は合成の値）。読むのは `app/lib/google/maps-config.server.ts` の1か所（無ければ `null`）。一覧・詳細・マイページの loader だけが返す。
- ブラウザ用キーはページに入ってブラウザに渡る。守るのはキーの制限（HTTP リファラーを staging と本番のホストだけに、API を Maps JavaScript API と Places UI Kit だけに）。Google Cloud で Places UI Kit を有効にする（quickstart の 7。Nao）。
- `test/node/wrangler-config.test.ts`: e2e の2つが合成の値、どの環境の `vars` にも `AIza` の形が無い。
