---

description: "Task list for F4 居酒屋"
---

# Tasks: 居酒屋（F4）

**Input**: Design documents from `specs/004-izakaya/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-09、R-01〜R-21）, data-model.md, contracts/（http・screens・google）, quickstart.md

**Tests**: 憲法 VI と spec の FR-032 がテストを求めている。決まり（検索のパラメータ・番号・LIKE・URL・距離・入口の 302・計測の URL）の単体テストと、D1 の結合テスト（ローカルの D1。モックにしない）を、実装の前に書き、失敗することを確かめる。各ユーザーストーリーに E2E（偽の Google、位置情報の差し替え、テスト用ログイン）を置く。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - **済み**:
>   - 2026-12-07 に Nao が plan の選択 **S-01〜S-09** を全部おすすめどおり承認した。差分台帳 v0.14 に写した（C-003・C-015・D-031・C-021）。
>   - plan は、設計に関わっていないサブエージェントのレビュー（高 2・中 7・低 12）を受けて、全部を反映した（research.md の最後）。
>   - tasks は、設計に関わっていないサブエージェントのレビュー（高 1・中 7・低 9）を受けて、全部を反映した（この文書の最後）。
>   - `/speckit-analyze` の1回目（HIGH 1・MEDIUM 4・LOW 1）の指摘を直した。
>   - `/speckit-analyze` の2回目で CRITICAL 0・HIGH 0。下書きの PR #19 を開いた。
>   - 2026-12-07 に Nao が `checklists/review.md` の 23 項目を全部 ok とした（チャット）。**関門1を通った**。Phase 1 から実装する。
>
> **共通の決まり**
>
> - 依存は足さない（research.md R-20）。Maps の読み込み口と型は自前。足す必要が出たら、止めて報告する。
> - 作業環境の外でする作業（Nao の PC・ダッシュボード・Google Cloud、Nao の承認、CI の実行）は、説明の頭に「（Nao）」「（CI）」と書いた。そこで止まり、頼むことを Nao に伝える。
> - push の前に、次を流す（CLAUDE.md）。
>   - `pnpm exec prisma generate`
>   - `node scripts/check-migrations.ts`（F4 はマイグレーションを足さないので、F3 のまま通る）
>   - `pnpm check:forbidden`
>   - `pnpm typecheck`
>   - `pnpm test`
>   - `CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts`（T011 の後）
> - E2E は、その Phase で足した spec のファイルだけを流す（例: `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e e2e/izakayas.spec.ts`）。全部を流すのは T062。
>   - E2E の前に `pnpm db:reset` で手元の D1 を作り直す（T020 の合成データの後）。
>   - Playwright の `request` で GET・HEAD 以外を送るときは、`Origin`（サイトのオリジン）を付ける（付けないと入口の CSRF の確かめで 403。F3）。
>   - E2E は合成のユーザー1（`LEGACY_GOOGLE_SUB`）のお気に入りを変えない。お気に入りを変えるテストは、`e2e/helpers/login.ts` の `uniqueGoogleSub(testInfo)` で、テストごとに新しい人としてログインする（research.md R-16）。
>   - E2E は `maps.googleapis.com` への要求を止め、起きたら失敗にする（contracts/google.md）。
> - 要求の中で Prisma の client を使わない。D1 は `env.DB` の文で読み書きする（research.md S-05）。`$transaction`・ネストした書き込み・`onDelete: Cascade` を使わない。
> - ログ・応答・テストの出力に、現在地の座標・メールアドレス・Google アカウントの ID・セッション ID・Cookie を出さない。新しいログの項目は足さない（research.md R-14）。
> - テストとスクリーンショットは合成データだけを使う。実データの値（店名・place_id・API キー・Map ID）は、コード・テスト・コミット・PR に書かない。
> - E2E のビルドだけのファイル（`app/lib/google/maps-loader.e2e.ts`）の目印の値 `E2E_FAKE_GOOGLE_MAPS` は、そのファイルと `scripts/check-build-artifacts.ts` の2か所だけに文字のまま置く。共有のコード（`app/`・`workers/` のほかのファイル）のコメントに書かない（`.map` も探すため。research.md R-15）。
> - 関数の名前と型は data-model.md の 2「関数の名前と型」のとおりにする（Phase ごとに別のサブエージェントが作るため）。変える必要が出たら、止めて報告する。
> - 文言は辞書のキー（data-model.md の 5）。T021 の案の文言は、下書きの PR で Nao が承認する（承認が変われば辞書だけを直す）。
> - 本文とコメントは日本語で書き、「表」と言わず「テーブル」と言う。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）。
  - 画面: `app/routes/`・`app/components/`、文言: `app/i18n/ja.ts`・`app/i18n/en.ts`
  - 決まり（純粋な関数）: `app/lib/*.ts`、D1: `app/lib/*.server.ts`、Google の読み込み: `app/lib/google/`
  - 入口の前段: `workers/`、ビルドの検査: `scripts/`、合成データ: `scripts/seed/`
- テストの置き場所:
  - workerd 上のテスト: `test/`（単体と経路。経路は loader・action を直接呼ぶ。`test/db/profile-update.test.ts`・`test/login-route.test.ts` に倣う）、D1 は `test/db/`
  - Node 上のテスト: `test/node/` と `scripts/test/`・`scripts/seed/test/`
  - E2E: `e2e/`（共通の部品は `e2e/helpers/`）

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Maps の設定、読み込み口と E2E の偽物、ビルドの検査をそろえる

- [X] T001 [P] Maps の設定の約束のテストを先に足す `test/node/wrangler-config.test.ts`（data-model.md の 6 `MAPS_BROWSER_KEY`・`MAPS_MAP_ID`、research.md S-07）。
  - 最上位の `vars` の `MAPS_MAP_ID` が `DEMO_MAP_ID`。最上位・staging・production の `vars` に `MAPS_BROWSER_KEY` が無い（secret）。
  - e2e の `vars` の `MAPS_BROWSER_KEY` が `e2e-dummy-maps-key`、`MAPS_MAP_ID` が `e2e-dummy-map-id`。
  - staging・production の `MAPS_MAP_ID` は、まだ無い（マージの後に T067 で足す）。
  - 実装（T002）の前に流し、失敗することを確かめる。`AIza` の形が無いことの既存のテストは残す。
- [X] T002 `wrangler.jsonc` に T001 の `vars` を足し、冒頭のコメントに「ブラウザ用キーは secret、Map ID は vars（秘密ではない）、手元は Google の開発用の値、e2e は合成の値」を足す。`pnpm exec wrangler types` で `worker-configuration.d.ts` を作り直し、T001 が通ることを確かめる。
- [X] T003 [P] secret の型と例を置く（data-model.md の 6 `MAPS_BROWSER_KEY`）。`workers/env.d.ts` に `MapsSecretEnv`（`MAPS_BROWSER_KEY?: string`）を、`FirebaseSecretEnv` と同じ形で足す。`.dev.vars.example` に `MAPS_BROWSER_KEY=` の行（値は空。リファラーを localhost に制限した開発用のキーを入れる、とコメント）を足す。
- [X] T004 [P] 設定の読み取りのテストを先に書く `test/maps-config.test.ts`（contracts/google.md の「設定」）。`readMapsConfig(env)`: キーが無い・空なら `null`。キーがあれば `{ browserKey, mapId }`（Map ID が無い・空なら `mapId: null`）。値をログに出さない。
- [X] T005 `app/lib/google/maps-config.server.ts` に `readMapsConfig` を作り、T004 を通す。
- [X] T006 [P] 使う所だけの型を置く `app/lib/google/maps-types.ts`（research.md R-07）。`google.maps.importLibrary`、`Map`、`AdvancedMarkerElement`（`map`・`position`・`title`・`gmp-click`）、写真の部品の要素。`@types/google.maps` は使わない。
- [X] T007 [P] 読み込みの URL を作る純粋な関数のテストを先に書く `test/maps-loader.test.ts`（contracts/google.md の「読み込み口」の「固定する値」）。`buildMapsScriptUrl({ browserKey, locale }, callbackName)` が、`https://maps.googleapis.com/maps/api/js` に `key`・`v=weekly`・`language`（`ja`・`en`）・`region=JP`・`loading=async`・`callback` を付けた URL を返す。キーは URL エンコードされる。
- [X] T008 `app/lib/google/maps-loader.ts` を作る（contracts/google.md の「読み込み口」、research.md R-07）。
  - `buildMapsScriptUrl` と `loadGoogleLibraries(config, libraries)`。ページで1回だけ `<script>` を足し、`Promise` を1つだけ持つ（2回目からは同じ `Promise`）。`google.maps.importLibrary` で要るライブラリを読む。失敗（`<script>` の `error`・`importLibrary` の失敗）は `reject`。
  - ブラウザだけで呼ぶ（サーバーの描画で呼ばれたら `reject`）。T007 を通す。
  - 実装のときに、Places UI Kit の文書が Place Details Compact を `weekly` で使えると書いていることを確かめる。`alpha`・`beta` が要るなら、止めて報告する。
- [X] T009 [P] E2E のビルドだけの偽物を作る `app/lib/google/maps-loader.e2e.ts`（contracts/google.md の「E2E の差し替え」）。
  - `maps-loader.ts` と同じ名前の関数を出す。Google に通信しない。目印の値 `E2E_FAKE_GOOGLE_MAPS` を文字のまま置き、実行時に使う（`window.__e2eGoogle.marker` に入れる。使わない値はビルドで縮めるときに消えうる。F3 の `firebase-client.e2e.ts` に倣う）。
  - `window.__e2eGoogle`（`marker`・`loads`・`libraries`・`maps`・`mapOptions`・`markers`・`placeElements`。形は contracts/google.md）に記録する。`window.google.maps` も置く（T024 の言語の切り替えの判定に使う）。
  - 偽の `Map` は渡された要素に「E2E 地図」の箱を描く。偽の `AdvancedMarkerElement` は箱の中に `title` を名前にしたボタンを出し、押すと `gmp-click` を出す。`map` を `null` にすると外れ、`markers` から消える。
  - 偽の写真の部品（`gmp-place-details-compact` などの名前のカスタム要素）は、中に place_id を書いた箱を出し、`gmp-load` を出す。作るたびに `placeElements` に place_id を足す。
  - `localStorage` の `e2e.google` が `fail` なら、`loadGoogleLibraries` は `reject`。`photo-error` なら、偽の写真の要素が `gmp-load` の代わりに `gmp-error` を出す。
  - 偽の `Map` は、作ったときの `center`・`zoom`・`mapId` を `mapOptions` に記録する。
- [X] T010 E2E の差し替えをつなぐ。
  - `vite.config.ts` の E2E の alias に、`~/lib/google/maps-loader` → `app/lib/google/maps-loader.e2e.ts` を足す（F3 の `firebase-client` と同じ形。読み込みの書き方は `~/lib/google/maps-loader` の1つだけ）。
  - `e2e/fixtures.ts` の自動のフィクスチャで、`maps.googleapis.com`・`maps.gstatic.com`・`places.googleapis.com` への要求を記録し（止めるのは今のまま）、テストの終わりに0件であることを確かめる（起きたらそのテストを失敗にする。contracts/google.md）。
- [X] T011 ビルドの検査を広げる（research.md R-15、contracts/google.md の「ビルドの検査」）。
  - 先にテストを書く `scripts/test/check-build-artifacts.test.ts`: 既定では、`E2E_FAKE_GOOGLE_MAPS` が `.map` を含むどの文字のファイルにあっても 1。`--expect-present` では、F3 の目印と `__e2e/login` に加えて `E2E_FAKE_GOOGLE_MAPS` がどこかに無ければ 1。目印の値が `scripts/check-build-artifacts.ts` と `app/lib/google/maps-loader.e2e.ts` で同じであること（F3 の `MARKER_FILES` の一致のテストに倣う）。`--expect-present` の既にあるテスト（「目印の値と `__e2e/login` の両方があれば 0」など）は、新しい目印も入れた形に直す。失敗することを確かめる。
  - `scripts/check-build-artifacts.ts` に目印を足し、テストを通す。`CLOUDFLARE_ENV=production pnpm build` の後に流して 0 を確かめる。
  - E2E のビルドでの `--expect-present` の確かめは、偽物を読み込む画面ができた後（T028 の後）に流す。この時点では、偽物はまだどの画面からも読み込まれず、ビルドに入らない。

**Checkpoint**: 設定と読み込み口がそろい、`pnpm typecheck`・`pnpm test`・本番のビルドの検査が通る

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: どのユーザーストーリーも使う決まり（検索のパラメータ・番号・URL）、入口の 0 番、計測の URL、合成データ、文言、写真の部品

**⚠️ CRITICAL**: このフェーズが終わるまで、ユーザーストーリーの作業を始めない

### Tests for Foundational（先に書き、失敗することを確かめる）

- [X] T012 [P] 検索のパラメータと URL の単体テスト `test/izakaya-search.test.ts`（research.md R-01・S-09、data-model.md の 2「検索のパラメータ」「LIKE の語」「番号」）。
  - 読むのは `locale`・`q[name_cont]`（最後の値）・`q[tags_id_all][]` だけ。`q[s]`・ほかの `q[…]`・`lat`・`lng` は無視する。
  - 店名: 前後の空白（全角の空白を含む）を除く。空なら条件なし。200 文字（コードポイント）を超えたら「0件」の印。
  - タグ: 空の値は除く。`^[1-9][0-9]{0,8}$` に合わない値（`abc`・`0`・`-1`・`01`・`1-x`）が1つでもあれば「0件」の印。重ねを除く。違う番号が 50 個を超えたら「0件」の印。存在しない番号は残す。
  - LIKE の語: `\`・`%`・`_` を逃がし、`%…%` で囲む。
  - 番号の読み取り `parseId`: `1`・`123456789` は数、`0`・`01`・`1-x`・`favorites`・`1234567890`・空は `null`。
  - 一覧の URL の組み立て `toggleTag`・`izakayasHref`（Q-001、contracts/http.md の「一覧の画面の中の移動」）: タグを足す・外す（店名と言語を残し、タグは表示順に並べる）、検索解除（タグと言語を残す）、絞り込み解除（店名と言語を残す）、`locale` の扱いは F1 の決まりのまま。
- [X] T013 [P] 入口の 0 番の単体テスト `test/legacy-location.test.ts`（research.md R-13、contracts/http.md の「入口の 0 番」）。
  - `stripLocationParams(request)`: GET・HEAD で `lat` か `lng` があれば 302。`Location` は2つ（すべての値）だけを外した、同じスキーム・ホスト・パス・ほかのクエリの順。ほかのクエリは元の文字のまま残す（`URLSearchParams` で組み直さない。`+`・`%20`・`%5B` などの形を変えない）。例: `?q%5Bname_cont%5D=a+b&lat=1` → `?q%5Bname_cont%5D=a+b`。当たらなければ `null`。
  - 当てる: `/izakayas`、`/izakayas/`、`/Izakayas`、`/izakayas.data`、`/profile`。当てない: `/__/auth/handler?lat=…`、POST、`lat`・`lng` の無い URL。`http://localhost:5173/izakayas?lat=1` は `http://localhost:5173/izakayas` へ（HTTPS に変えない）。
  - `handleRequest` を通したとき、302 にセキュリティヘッダーが付き、`log` と `logError` が一度も呼ばれない（`test/handler.test.ts` に倣う）。
- [X] T014 [P] 計測の URL の単体テスト `test/analytics-location.test.ts`（research.md R-12、data-model.md の 2「計測の URL」）。`analyticsPageLocation(url)`:`locale`・`q[name_cont]`・`q[tags_id_all][]` だけが元の順で残る。`lat`・`lng`・`q[s]`・`return_to` は落ちる。クエリが全部落ちたら `?` を付けない。
- [X] T015 [P] 合成データのテストを直す `scripts/seed/test/synthetic.test.ts`・`test/db/seed.test.ts`（research.md R-16、data-model.md の 8）。
  - F2 の移行のテストが使う `SYNTHETIC_DATASET` と `SYNTHETIC_IZAKAYA_EXTRAS` は変えない（次の番号と件数を直に書いたテストが、`test/db/import.test.ts`・`test/db/places-import.test.ts`・`scripts/migrate/test/` の下にあるため。これらのテストは直さない）。
  - 新しく足すのは、手元の D1 に入れる `SYNTHETIC_SEED_DATASET`・`SYNTHETIC_SEED_EXTRAS` と、それを使う `buildSeedStatements` のテスト。次の各項はこれについて確かめる。
  - 載せている店（`izakayas.hidden`・`izakayas.place_id`）で、有効な座標（`izakayas.location_fetched_at`）のある店が 11 以上。タグの1つは、その店のうち 2〜9 店にだけ付く（data-model.md の 8「数の決まり」）。
  - 店名に `100%`・`a_b`・`c\d`・`Bar ABC`・`ＡＢＣ` を含む店がある。
  - 合成のユーザー1のお気に入りに、非表示の店（8）と place_id の無い店（7）が入り、作成日時（`favorites.created_at`）が並び順の確かめに使える違う値。
  - `SYNTHETIC_DATASET` の件数と次の番号のテスト（`scripts/seed/test/synthetic.test.ts` の `nextIds` など）はそのまま通る。手元の D1 の件数のテスト（`test/db/seed.test.ts`）は、`SYNTHETIC_SEED_DATASET` の件数に直す。実データの形（`ChIJ` など）が無い。

### Implementation for Foundational

- [X] T016 `app/lib/izakaya-search.ts` を作り、T012 を通す（純粋な関数。サーバーとブラウザの両方で使う）。
- [X] T017 `workers/legacy-location.ts` に `stripLocationParams` を作り、`workers/handler.ts` の `handleRequest` のいちばん初め（`httpsRedirect` より前）で呼ぶ。当たれば、セキュリティヘッダーを付けた応答をそのまま返し、要求のログの行を出さない（コメントの番号に「0.」を足す）。T013 を通す。
- [X] T018 `app/lib/analytics-location.ts` を作り、`app/components/analytics.tsx` の `page_location` をこれで絞る（`config` の `send_page_view: false` は変えない）。T014 を通す。
- [X] T019 [P] 位置の値の純粋な関数のテストを先に書く `test/nearby.test.ts`（research.md R-04、data-model.md の 2「近い10件」）。
  - `distanceKm(a, b)`: 半径 6378.137km の球の大円の距離。同じ点で 0、既知の2点で期待の値（小数第3位まで）。
  - `selectNearest(shops, position, 10)`: 座標が `null` の店を除き、近い順に 10 件、同じ距離なら元の順（表示順）。10 件に満たなければある分だけ。
  - `toMapMarkers(shops)`: 座標のある店だけを `{ id, title: 店名, lat, lng }` にする（地図に渡す値。research.md R-05）。
- [X] T020 `scripts/seed/synthetic.ts` に `SYNTHETIC_SEED_DATASET`・`SYNTHETIC_SEED_EXTRAS` を作り、`scripts/seed/seed-sql.ts` の `buildSeedStatements` をそれに替える（`SYNTHETIC_DATASET` は変えない。data-model.md の 8）。足すのは、有効な座標のある載せている店を 10 店ほど（番号は今の最大の続き。座標は西成の範囲の合成の値。店名に T015 の文字）と、そのタグの組（data-model.md の 8「数の決まり」）と、合成のユーザー1のお気に入り（非表示の店・place_id の無い店）（research.md R-16）。T015 を通し、F2 の移行のテスト（`pnpm test`）がそのまま通ることを確かめる。`pnpm db:reset` の後、F3 の E2E（`e2e/profile.spec.ts` など）で件数を見ている所があれば直す。
- [X] T021 辞書にキーを足す `app/i18n/ja.ts`・`app/i18n/en.ts`（data-model.md の 5。現行の訳語はそのまま写す）。「実装の中で出す」文言は、次の案で入れる（**（Nao）下書きの PR で承認**。変われば辞書だけを直す）:
  - `flash.messages.favorites_not_found`: 日本語「お気に入りが見つかりませんでした」、英語「Favorite not found」（現行）
  - `flash.messages.geolocation_unsupported`: 日本語「このブラウザは位置情報に対応していません」、英語「Geolocation is not supported by this browser.」（現行）
  - `flash.messages.geolocation_failed`: 日本語は承認済み、英語「Could not get your current location. Please allow location access.」
  - `izakayas.photo_alt`: 日本語「居酒屋の写真」、英語「Izakaya photo」（現行の alt「izakaya」）
  - `izakayas.favorite`: 「お気に入り」「Favorite」（S-06 で承認済み）
  - （実装で直したこと）`test/i18n.test.ts` の『使われていない訳語が無い』があるので、Phase 2 では、この Phase で使う4つ（`flash.messages` の3つと `izakayas.photo_alt`）だけを足した。ほかのキーは、使う US の Phase（US1〜US6）で、data-model.md の 5 の文言のまま足す。
  - 使わない現行のキー（`izakayas.index.title`・`select_plan`・`add_izakaya`）は置かない。辞書の型のテスト（日英で同じキー）があれば通す。
- [X] T022 `app/lib/nearby.ts` を作り、T019 を通す。
- [X] T023 写真の部品を作る `app/components/place-photo.tsx`（research.md R-06・S-03・S-04、contracts/google.md の「写真の部品」、contracts/screens.md の「共通」）。
  - 入力: `placeId`、`href`（代替の画像のリンク先。省いたら代替の画像をリンクにしない。詳細の画面で使う）、`maps`（設定。`null` なら代替の画像）。`data-testid="place-photo"`・`data-place-id`。
  - サーバーの描画では、最小 180px の枠だけを出す。画面が動き出した後、`IntersectionObserver`（`rootMargin: "200px"`）で枠が画面に入ったら、`loadGoogleLibraries(maps, ["places"])` を呼び、要素を1回だけ作って入れる（`gmp-place-name` を入れない。`lightbox-preferred` を付けない。`<a>` で囲まない。上に何も重ねない）。
  - 設定が無い・読み込みの `reject`・要素の `gmp-error` のときは、代替の画像（lucide のアイコン、`role="img"`、名前は `izakayas.photo_alt`）を `LocaleLink` で `href` へのリンクにする。
  - 写真の値や URL を保存しない。
- [X] T024 `app/components/locale-link.tsx` の `LocaleSwitcher` を直す（research.md R-07、contracts/screens.md の「言語の切り替え」）。押したとき（`onClick`）に `window.google?.maps` を見て、あれば `event.preventDefault()` して `window.location.assign(リンク先)` で文書を読み込み直す。無ければ今のまま（サイト内の移動）。描画の時点では判定しない（Google の読み込みは描画の後に終わり、ヘッダーは一覧の中の移動で描き直されないため）。

**Checkpoint**: 決まり・入口・計測・合成データ・文言・写真の部品がそろい、`pnpm typecheck`・`pnpm test` が通る。ユーザーストーリーを始められる

---

## Phase 3: User Story 1 - 一覧で店を探す（店名検索とタグの絞り込み） (Priority: P1) 🎯 MVP

**Goal**: `/izakayas` で、載せている店を表示順に出し、店名検索（LIKE を逃がす）とタグの AND を組み合わせて絞れる。欄は `<details>` で、一覧の中の移動で開いたまま。写真は画面に入ったときだけ作る

**Independent Test**: 合成データで、一覧・店名検索・タグ・組み合わせ・解除・ほかのパラメータの無視・英語の画面・写真の部品の遅延と代替の画像を、E2E で確かめる（quickstart の 3 の「一覧」「写真の部品」）

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [X] T025 [P] [US1] 一覧の問い合わせの結合テスト `test/db/izakaya-list.test.ts`（research.md R-01・R-02、data-model.md の 3「一覧」・4 `IzakayaListData`）。
  - 載せている店（`izakayas.hidden`・`izakayas.place_id`）だけ。並びは `izakayas.sort_order`、同じなら番号。
  - 店名の部分一致、`%`・`_`・`\` を文字どおりに扱う、前後の空白、Q-009（半角英字の大文字と小文字は同じ、全角英字は区別する）。
  - タグの AND、店名とタグの組み合わせ、存在しないタグで0件、「0件」の印では D1 に問い合わせない（T061 のレビューで、タグを読む1文だけは流すように直した。research.md R-01）。
  - 有効な座標（`izakayas.location_fetched_at`）の判定が `izakaya-rules.ts` の `isLocationValid` と同じ結果（期限切れ・無い店は `location: null`）。
  - 店の値は `tagIds` だけ（表示順）で、タグの名前は `tags` に1回だけ。紹介文・表示順・取得日時を返さない。
  - お気に入りの番号は、渡したユーザーの分だけ（ほかのユーザーの行は混ざらない）。未ログインでは問い合わせない。
  - D1 への往復は `batch()` の1回。
- [X] T026 [P] [US1] 一覧の経路のテスト `test/izakayas-route.test.ts`（contracts/http.md の R05、research.md R-04）。loader が `IzakayaListData` を返す（`isLoggedIn`、`maps` は設定が無ければ `null`）。`maps` は、env を上書きした文脈で、キーがある場合と無い場合の両方を確かめる（手元の `.dev.vars` に `MAPS_BROWSER_KEY` があっても結果が変わらないように）。許可していないパラメータを無視し、エラーにしない。`shouldRevalidate`: URL（パスとクエリ）が同じで `formMethod` が無いときは `false`、ほかは `defaultShouldRevalidate` を返す。
- [X] T027 [P] [US1] 経路の一覧のテストに足す `test/node/routes-config.test.ts`: `izakayas` が `caseSensitive`。あわせて、F1 の `e2e/errors.spec.ts` の 404 の一覧から `/izakayas` を外し、`/izakayas/999999` に替える（F4 で一覧を作るため）。
- [X] T028 [P] [US1] 一覧の E2E `e2e/izakayas.spec.ts`（spec の US1、quickstart の 3）。
  - 載せている店だけが表示順に出る（非表示の店・place_id の無い店が出ない）。0件ではカードも案内の文言も無い。
  - 店名検索（前後の空白、`100%`・`a_b`・`c\d`、`bar abc` で `Bar ABC` が当たり `ＡＢＣ` は当たらない）。
  - タグの AND、店名との組み合わせ、選んだタグの `aria-current="true"` と印、選んだタグをもう一度押すと外れる、「絞り込み解除」がタグを選んだときだけ出る。
  - 「検索解除」でタグが残り、入力欄が空になる。「絞り込み解除」で店名が残る。数でないタグの値（`q[tags_id_all][]=abc`）で0件。`q[s]` などは無視される。
  - 欄は一覧の中の移動で開いたまま、読み直すと閉じている。JavaScript を止めた文脈でも `<details>` が開閉でき、検索のフォームが送れる。
  - 英語の画面: 文言が英語、店名とタグ名に `lang="ja"`、移動で `locale=en` が残る。
  - 写真: `test.use({ viewport })` で大きさを決め、開いた直後の `__e2eGoogle.placeElements` の数がスマホ（390×844）で 1 以上 4 以下、パソコン（1280×800）で 1 以上 12 以下。スクロールで増える。条件を変えても、残った店の要素は作り直さない。`localStorage` の `e2e.google=fail` と `photo-error` で代替の画像が出て、詳細へのリンク。
  - 写真の要素の中に `gmp-place-name` が無く、`gmp-place-media` に `lightbox-preferred` が無く、写真の要素が `<a>` の中に無い（S-03・S-04）。
  - この spec が通った後、E2E のビルドで `node scripts/check-build-artifacts.ts --expect-present` が 0（T011）。
  - `/izakayas/?lat=1&lng=2&locale=en` を開くと、`lat`・`lng` の無い URL に移る（`http://localhost` のまま）。

### Implementation for User Story 1

- [X] T029 [US1] 一覧の問い合わせを作る `app/lib/izakaya-list.server.ts` の `listIzakayas(db, search, userId, now)`（data-model.md の 3「一覧」の4文を `batch()` の1回で。`izakayas.hidden`・`izakayas.place_id`・`izakayas.location_fetched_at` の決まりは `izakaya-rules.ts` に合わせる）。T025 を通す。
- [X] T030 [US1] 店のカードを作る `app/components/izakaya-card.tsx`（contracts/screens.md の「共通」）。`<article aria-labelledby>`、見出し（`h2`）の中に `LocaleLink` の店名、`PlacePhoto`、タグの `<ul>`（名前は `tags` から引く。英語の画面では `lang="ja"`）、ハートの差し込み口（US3 で使う）。
- [X] T031 [US1] 一覧の画面を作る `app/routes/izakayas.tsx`（contracts/screens.md の「一覧」の 1〜4・6、research.md R-03）と、`app/routes.ts` に `route("izakayas", "routes/izakayas.tsx", { caseSensitive: true })` を足す。
  - loader: `parseIzakayaSearch` → `listIzakayas` → `readMapsConfig`。ログイン中かは root の middleware の `userContext`。
  - `shouldRevalidate`（T026 の決まり）。
  - 操作の列: 店名検索とタグの `<details>`（`open` を React で指定しない。`summary` の中に開閉の2つの文言を置き、CSS で片方だけを見せる）。地図と近い10件のボタンは US5・US6 で足す。
  - 店名検索のフォーム（GET、`key` を今の語に、タグと `locale` の隠し欄）、タグのリンク、「検索解除」「絞り込み解除」（T016 の URL の組み立て）。
  - カードの並び（1〜3列）。
  - T026・T027・T028 を通す。

**Checkpoint**: 一覧で探せる。US1 の E2E が通る（MVP）

---

## Phase 4: User Story 2 - 店の詳細を見て、Google マップ・行き方・YouTube を開く (Priority: P1)

**Goal**: `/izakayas/:id` に店名・写真・タグ・紹介文と3つのボタン。載せていない店・誤った番号は 404

**Independent Test**: 合成データで、詳細の中身・ボタンの URL と新しいタブ・紹介文の無い店・404 を E2E で確かめる（quickstart の 3 の「詳細」）

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [X] T032 [P] [US2] ボタンの URL の単体テスト `test/izakaya-links.test.ts`（research.md R-08）。`izakayaLinks(shop)`:3つの URL の形、店名と place_id のエンコード（空白・`&`・`#`・日本語）、YouTube の語が「西成 」+ 店名。
- [X] T033 [P] [US2] 詳細の問い合わせの結合テスト `test/db/izakaya-detail.test.ts`（data-model.md の 3「詳細」、`izakayas.description`）。載せている店だけ（非表示・place_id の無い店・無い番号は `null`）、タグは表示順、紹介文は `NULL` のまま返る、`batch()` の1回。
- [X] T034 [P] [US2] 詳細の経路のテスト `test/izakaya-route.test.ts`（contracts/http.md の R06・R07）。`:id` が `0`・`01`・`1-x`・`favorites`・`1234567890` なら 404 を投げる。載せていない店も 404。紹介文が空白だけなら無いものとして返す。`links` と `maps` の値。経路の一覧のテスト `test/node/routes-config.test.ts` に `izakayas/:id` の `caseSensitive` を足す。
- [X] T035 [P] [US2] 詳細の E2E `e2e/izakaya-detail.spec.ts`（spec の US2、quickstart の 3）。
  - 一覧の店名から移り、言語が残る。見出しは自前の店名、写真の場所、タグ、3つのボタン（`target="_blank"`・`rel="noopener noreferrer"`・URL の形）。
  - 紹介文の改行が保たれ、HTML として解釈されない。紹介文の無い店では紹介文の要素が無い。お気に入りと旅程表への追加が無い。
  - `/izakayas/999999`・`/izakayas/01`・`/izakayas/favorites`・非表示の店・place_id の無い店が、表示中の言語の 404 のエラーページ。
  - 英語の画面（`?locale=en`）: 3つのボタンの文言が英語（data-model.md の 5）、店名・タグ・紹介文の要素に `lang="ja"`（spec の US2 の 7、FR-031）。
  - `localStorage` の `e2e.google=fail` で、写真の場所に代替の画像（リンクでない）が出て、店名・タグ・紹介文・3つのボタンはそのまま使える（SC-010）。

### Implementation for User Story 2

- [X] T036 [P] [US2] `app/lib/izakaya-links.ts` を作り、T032 を通す。
- [X] T037 [US2] `app/lib/izakaya-list.server.ts` に `getIzakayaDetail(db, id)` を足し、T033 を通す。
- [X] T038 [US2] 詳細の画面を作る `app/routes/izakaya.tsx`（contracts/screens.md の「詳細」）と、`app/routes.ts` に `route("izakayas/:id", "routes/izakaya.tsx", { caseSensitive: true })` を足す。loader は `parseId` → `getIzakayaDetail` → 無ければ 404 を投げる。写真の場所は `PlacePhoto` に `href` を渡さない（代替の画像をリンクにしない）。紹介文は文字のまま（`white-space: pre-line`）。T034・T035 を通す。

**Checkpoint**: 一覧と詳細が動く。US1・US2 の E2E が通る

---

## Phase 5: User Story 3 - お気に入りに入れる・外す (Priority: P2)

**Goal**: ログイン中は、一覧のハートでお気に入りを登録・解除できる（ページを移らない）。続けて押しても1件。他人の行は変わらない

**Independent Test**: テストごとに新しい人でテスト用ログインし、ハートの登録・解除・二重の押し・未ログイン・JavaScript が無いときのフォーム・`GET /favorites` の 404 を E2E で確かめる（quickstart の 3 の「お気に入り」）

### Tests for User Story 3（先に書き、失敗することを確かめる）

- [X] T039 [P] [US3] お気に入りの結合テスト `test/db/favorites.test.ts`（research.md R-09、data-model.md の 3「お気に入り」、`favorites.user_id`・`favorites.izakaya_id`〈組は一意〉・`favorites.created_at`〈`toDbDateTime`〉）。
  - 登録で1件でき、番号を返す。続けて登録すると同じ番号で、行が増えず、番号の記録（`sqlite_sequence` の `favorites`）が進まない。
  - 同時の登録（`Promise.all` で2つ）でも1件。
  - 非表示の店・place_id の無い店・無い店では行を作らず、`null`。
  - 解除は本人の行だけ（他人の番号では何も消えず、`null`）。載せていない店のお気に入りも消せる。
- [X] T040 [P] [US3] お気に入りの経路のテスト `test/favorites-route.test.ts`（contracts/http.md の「経路」「登録」「解除」、research.md R-09）。
  - 2つの経路の loader がいつも 404 を投げる。
  - 未ログイン: `/login?locale=…&return_to=/izakayas?locale=…` への転送で、行が変わらない。
  - 受けない方法（`/favorites` の DELETE・PUT・PATCH、`/favorites/:id` の PUT・PATCH）は 404 を投げる。`izakaya_id` が無い・誤った形・`:id` が誤った形は 404。
  - 本文に `inline=1`: 登録 200 `{ favoriteId }`、解除 200 `{ favoriteId: null }`、無い店の登録は 404 のデータ（投げない）、見つからない解除は 404 `{ favoriteId: null, notFound: true }`（投げない）。
  - `inline` なし: 303 で `/izakayas?locale=<言語>`。無い店の登録は 404 を投げる。見つからない解除は Cookie のフラッシュ（`alert`・`favorites_not_found`）付きの 303。本文が 1,024 バイトを超えたら `inline` なしとして扱う。
  - 方法の確かめを、ログインの確かめより先にする（受けない方法は、未ログインでも 404。F3 の `/profile` と同じ順）。
  - 本文やクエリに `user_id` を入れても無視され、行の持ち主はログイン中のユーザー。
  - `inline=1` の 404 は、action の戻り値の `data(…, { status: 404 })` の `init.status` と `data` で確かめる。
- [X] T041 [P] [US3] お気に入りの E2E `e2e/favorites.spec.ts`（spec の US3、quickstart の 3）。テストごとに `uniqueGoogleSub` の新しい人でログインする。
  - ハートで登録すると、URL が変わらず、`aria-pressed` が `true` になり、読み直しても残る。もう一度押すと外れる。
  - すばやく2回押しても1件（読み直しで確かめる）。送っている間はボタンが押せない。
  - ボタンの名前が「お気に入り」（英語は「Favorite」）。未ログインではハートが無い。
  - JavaScript を止めた文脈では、フォームの送信で一覧に戻り、状態が合う。
  - 別のタブで外した後に外すと、画面の中の警告の知らせ（「Favorite not found」の訳語）が出て、ハートが白抜きになる。
  - `GET /favorites`・`GET /favorites/1` が 404 のエラーページ。
  - `request` で、`Origin` を他のサイト（例: `https://evil.example`）にした `POST /favorites?izakaya_id=…` と `DELETE /favorites/:id` が 403 で、その人のお気に入りが変わらない（spec の US3 の 7、SC-004。F3 の入口の確かめ）。

### Implementation for User Story 3

- [X] T042 [US3] `app/lib/favorites.server.ts` に `addFavorite(db, userId, izakayaId, now)` と `removeFavorite(db, userId, favoriteId)` を作る（data-model.md の 3 の文のまま。`NOT EXISTS` と `ON CONFLICT` の両方）。T039 を通す。
- [X] T043 [US3] お気に入りの経路を作る `app/routes/favorites.tsx`・`app/routes/favorite.tsx`（research.md R-09）と、`app/routes.ts` に `favorites`・`favorites/:id`（`caseSensitive`）を足す。
  - loader は 404 を投げ、部品は `null` を返す。action は方法を確かめ、`requireUser(context, request, "/izakayas?locale=<言語>")`、`parseId`、`readLimitedBody`（1,024 バイト）で `inline` を読む。応答は T040 のとおり（JavaScript があるときの 404 は `data(…, { status: 404 })`）。
  - `test/node/routes-config.test.ts` に2つの `caseSensitive` を足す。T040 を通す。
- [X] T044 [US3] ハートを作る `app/components/favorite-button.tsx`（contracts/screens.md の「ハート」、research.md S-06）。`<form method="post" action=…>` の中の `<button type="submit" aria-pressed>`、名前は `izakayas.favorite`、lucide のハート（入っていれば塗り）。JavaScript が動いていれば `useFetcher` で送り（本文に `inline=1`、解除は `method: "delete"`）、送っている間は `disabled`（T061 のレビューで、フォーカスを失わないよう `aria-disabled="true"` に直した。contracts/screens.md）、応答の `favoriteId` に合わせ、`notFound` なら `useClientFlash().show({ type: "alert", key: "favorites_not_found" })`。
- [X] T045 [US3] ハートを一覧に入れる。先に、`test/favorites-route.test.ts` に「一覧と root の `shouldRevalidate` が、`formAction` が `/favorites` で始まるときに `false`、ほかは今のまま」のテストを足し、失敗することを確かめる（T043 の時点では、まだ通らないため T040 から分けた）。`app/components/izakaya-card.tsx` の差し込み口に、ログイン中だけ `FavoriteButton`（`favoriteId`）。`app/routes/izakayas.tsx` と `app/root.tsx` の `shouldRevalidate` に、`formAction` が `/favorites` で始まるときの `false` を足す（root は、ほかは `defaultShouldRevalidate`）。T041 を通す。

**Checkpoint**: お気に入りが動く。US1〜US3 の E2E が通る

---

## Phase 6: User Story 4 - マイページでお気に入りの店を見る (Priority: P2)

**Goal**: `/profile` に、見出し「お気に入り居酒屋」と、一覧と同じカード（ハート無し）を入れた日時の新しい順に出す。「戻る」は最後

**Independent Test**: 合成のユーザー1（読むだけ）と、お気に入りの無い新しい人で、見出し・並び・載せていない店が出ないこと・「戻る」の位置を E2E で確かめる（quickstart の 3 の「マイページ」）

### Tests for User Story 4（先に書き、失敗することを確かめる）

- [X] T046 [P] [US4] マイページのお気に入りの結合テスト `test/db/profile-favorites.test.ts`（research.md R-10、data-model.md の 3「マイページ」、`favorites.created_at`）。本人の分だけ、`favorites.created_at` の新しい順（同じなら番号の大きい順）、非表示の店・place_id の無い店は出さないが行は残る。
- [X] T047 [P] [US4] マイページの loader のテストに足す `test/db/profile-update.test.ts`: loader が `favorites` と `maps` を返す（data-model.md の 4 `ProfileData`）。名前の更新の action は変わらない。
- [X] T048 [P] [US4] マイページの E2E に足す `e2e/profile.spec.ts`（spec の US4）。合成のユーザー1で、見出し「お気に入り居酒屋」とカードの並び、非表示の店と place_id の無い店が出ない、カードの店名が詳細へのリンク、ハートが無い、「戻る」がカードの後。新しい人では見出しだけ。英語の画面。

### Implementation for User Story 4

- [X] T049 [US4] `app/lib/favorites.server.ts` に `listProfileFavorites(db, userId)` を足す（data-model.md の 3 の文のまま）。T046 を通す。
- [X] T050 [US4] `app/routes/profile.tsx` の loader に `favorites` と `maps` を足し、名前の枠の下に見出しとカード（`IzakayaCard`、ハート無し、1〜3列）を出し、「戻る」（`profiles.show.back`）を最後に移す（contracts/screens.md の「マイページ」、research.md S-04）。T047・T048 を通す。

**Checkpoint**: マイページにお気に入りが出る。US1〜US4 の E2E が通る

---

## Phase 7: User Story 5 - 一覧の店を地図で見る (Priority: P2)

**Goal**: 「Googleマップを表示」を初めて押したときに地図を1つ作り、表示中の結果の有効な座標の店にピンを立てる。閉じても、一覧の中の移動でも作り直さない

**Independent Test**: 偽の Google で、読み込みの回数・地図の数・ピン・ピンからの移動・失敗のときを E2E で確かめる（quickstart の 3 の「地図」）

### Tests for User Story 5（先に書き、失敗することを確かめる）

- [X] T051 [P] [US5] 地図の E2E `e2e/map.spec.ts`（spec の US5、research.md R-05、contracts/google.md の「地図」）。
  - 一覧を開いただけでは地図を作らない（`maps` が 0 で、`libraries` に `maps`・`marker` が無い。写真のための `places` は別）。ボタンは画面が動き出すまで `disabled`。
  - 開くと `maps` が 1、`mapOptions` が中心 34.6492213・135.5033723、ズーム 16、Map ID が `e2e-dummy-map-id`。ピンが有効な座標の店だけ（名前は自前の店名）。閉じて開いても `maps` が 1。文言が「隠す」に替わる。
  - タグや店名を変えると、ピンが新しい結果に合い、`maps` は 1 のまま。
  - ピンを押すと、その店の詳細へ、言語を保って移る。
  - `e2e.google=fail` では地図の場所が出ず、一覧はそのまま使える。
  - 写真か地図を読み込んだ後に JP/EN を押すと、ページが読み込み直され、欄が閉じ、表示が新しい言語になる。

### Implementation for User Story 5

- [X] T052 [US5] 地図を作る `app/components/izakaya-map.tsx`（contracts/google.md の「地図」、research.md R-05）。初めて開いたときに `loadGoogleLibraries(maps, ["maps", "marker"])`、`new Map(要素, { center: { lat: 34.6492213, lng: 135.5033723 }, zoom: 16, mapId })` を1回だけ。ピンは `toMapMarkers` の値で `AdvancedMarkerElement`、`gmp-click` で `navigate`（言語を保つ）。結果が変わったら古いピンの `map` を `null` にして立て直す。Map ID が無い・読み込みの失敗は地図の場所を出さない。
- [X] T053 [US5] `app/routes/izakayas.tsx` に「Googleマップを表示」のボタン（`useHydrated` で動き出すまで `disabled`、開いているときは `hide_map`）と地図の欄（高さ 500px、スマホは画面の高さの 60% まで）を足す。開閉は部品の状態で持ち、一覧の中の移動で保つ。T051 を通す。

**Checkpoint**: 地図が動く。US1〜US5 の E2E が通る

---

## Phase 8: User Story 6 - 現在地から近い10件を見る (Priority: P3)

**Goal**: 「現在地から近い10件を表示」で、表示中の結果から近い10件をブラウザの中で選んで出す。座標はサーバーに送らず、URL にも履歴にも保存にも入れない

**Independent Test**: 位置情報を合成の座標にして、近い10件・要求に座標が無いこと・`.data` の要求が無いこと・条件の変更・「戻る」・失敗の知らせを E2E で確かめる（quickstart の 3 の「近い10件」）

### Tests for User Story 6（先に書き、失敗することを確かめる）

- [X] T054 [P] [US6] 近い10件の E2E `e2e/nearby.spec.ts`（spec の US6、research.md R-04・S-02、contracts/http.md の「一覧の画面の中の移動」）。
  - `context.setGeolocation`（合成の座標）と `grantPermissions` で、タグを選んだ状態から押すと、その条件の結果から近い10件だけが近い順に出る。ボタンは取っている間 `aria-busy="true"`。
  - 押してから、すべての要求の URL と本文に、合成の座標の値が無い。押したときに `.data` の要求が0件。
  - 条件（タグ・店名）を変えると、ふつうの一覧に戻る。「戻る」で近い10件の前の一覧に戻り、一覧の loader を含む要求（`_routes` に一覧の経路）が無い。読み直すとふつうの一覧。
  - 地図を開いていれば、ピンが10件に合う。
  - 条件なしで押すと、ちょうど 10 件に切られる（有効な座標の店は 11 以上。T020）。2〜9 店にだけ付いたタグで絞って押すと、その数だけ出る。
  - 押した後に、`history.state`・`localStorage`・`sessionStorage` のどれにも、合成の座標の値（文字として）が無い（`page.evaluate` で読む）。
  - 位置情報の権限を与えない文脈（`grantPermissions` を呼ばない。Chromium は拒否として失敗を返す）で押すと `geolocation_failed` の警告の知らせ、`addInitScript` で `navigator.geolocation` を消すと `geolocation_unsupported` の知らせ。ページは移らない。英語の画面でも英語の知らせ。

### Implementation for User Story 6

- [X] T055 [US6] `app/routes/izakayas.tsx` に近い10件を足す（research.md R-04、contracts/screens.md の「近い10件」）。
  - ボタン（`useHydrated` で動き出すまで `disabled`、取っている間 `aria-busy`）。`navigator.geolocation` が無ければ `geolocation_unsupported` の知らせ。
  - `getCurrentPosition(成功, 失敗, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 })`。失敗はどれも `geolocation_failed` の知らせ（`useClientFlash`、種類は `alert`）。
  - 取れたら座標を `useRef` にだけ置き、`navigate({ pathname, search }, { state: { nearby: true }, defaultShouldRevalidate: false })`。`location.state` の印と `useRef` の座標の両方があるときだけ、`selectNearest(shops, position, 10)` を出す。地図のピンも同じ店にする。
  - 座標を `history.state`・URL・ブラウザの保存・ログに入れない。T054 を通す。

**Checkpoint**: すべてのユーザーストーリーが動く。US1〜US6 の E2E が通る

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: 文書の写し、画面の撮影、全部の検査、レビュー、関門2

- [X] T056 [P] `docs/architecture.md` を v0.5 にする（research.md R-21 の 1・2・3・4・5・6・7・8・9・10・11・13・14 節。7 節の「日次クォータで守る」を「リファラーと API の種類の制限で守る。日次の上限は設けない」に）。変更の履歴に足す。
- [X] T057 [P] `e2e/contrast.spec.ts` に一覧（欄を開いた状態・ハート）・詳細・マイページのお気に入りを足す（C-008 の 4.5:1。F3 の T077 に倣う）。画面の撮影を足す `e2e/screenshots.spec.ts`（必要なら `e2e/helpers/f4-screens.ts`。contracts/screens.md の「撮影」）。合成データと偽の Google で、ライト／ダーク × 日本語／英語。ログイン中の画面は新しい人と合成のユーザー1（読むだけ）で撮る。
- [X] T058 `pnpm db:reset` の後、`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots` で `specs/004-izakaya/screenshots/` に撮り、Opus が見て、崩れ・重なり・帰属の隠れ・実データの形が無いことを確かめる。
- [X] T059 `specs/004-izakaya/quickstart.md` の 1〜6 を流し、食い違いがあれば文書か実装を直す。
- [X] T060 [P] STATUS・ROADMAP を写す（Sonnet、effort medium）。`docs/STATUS.md` の F4 の行と「今すぐできる」、`ROADMAP.md` の F4 の状態。
- [X] T061 Opus のサブエージェントに、コードの独立したレビューを頼む（認証・持ち主の確認・Cookie・ログ・座標の扱い・入口の 0 番・偽の Google の混入・費用の要の遅延の作成）。指摘を直す（直したことを、この文書の最後に足す）。
- [X] T062 全部の検査を流す: `pnpm exec prisma generate`、`node scripts/check-migrations.ts`、`pnpm check:forbidden`、`pnpm typecheck`、`pnpm test`、`CLOUDFLARE_ENV=production pnpm build && node scripts/check-build-artifacts.ts`、`pnpm db:reset` と E2E の全部（`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e`）と `node scripts/check-build-artifacts.ts --expect-present`。ステージした差分に実データの形（`ChIJ|AIza|@gmail`）が無いことを確かめる。
- [X] T063 （CI）Actions の「CI」を PR のブランチで手動で動かす（`check` と `e2e`）。流したコミットと結果を PR の本文に書く。
  - 済み（2026-12-07）。996e30f で実行 47943611757、1e6d22b で実行 47942225986。どちらも `check`・`e2e`・`legacy-sql` が成功。PR #19 の本文の A に書いた。
- [X] T064 `/speckit-converge` を Converged まで回す（残りの作業があれば tasks に足して実装する）。
- [X] T065 （Nao）関門2: 下書きの PR で、画面の撮影と T021 の文案を見て承認し、PR を Ready にしてマージする。
  - 済み（2026-12-08）。Nao がチャットで「マージお願い」と伝えた（T021 の文案、PR の本文の D〈実装の中で決めたこと〉と E〈お知らせ〉を含めて承認）。Claude が PR #19 を Ready にしてマージした。

---

## Phase 10: マージの後（staging の確認）

**Purpose**: 本物の Google と Workers の上での確かめ（quickstart の 7、research.md の Open Questions、S-08）

- [X] T066 （Nao）Google Cloud で Maps JavaScript API と Places UI Kit が有効か確かめる。T11 で Map ID（JavaScript・ベクター）を作り、値を Claude に伝える（チャットで。値はコミットメッセージ・PR の本文に書かない）。
- [X] T067 Map ID を `wrangler.jsonc` の `env.staging.vars.MAPS_MAP_ID` に入れる小さな PR を作る（T001 のテストを「staging にある」に直す）。CI を流し、Nao がマージする。
  - 2026-12-08 に Nao が Maps のプロジェクトで Map ID（JavaScript・ベクター）を作り、ブランチ `chore/f4-staging-map-id` で入れた。production は T26 で足す（テストは「production にはまだ無い」のまま）。
- [X] T068 （Nao）staging 用のブラウザ用キーに制限（HTTP リファラーを staging のホストだけ、API を Maps JavaScript API と Places UI Kit だけ）を付け、`wrangler secret put MAPS_BROWSER_KEY --env staging` で入れる。「Deploy staging」を main で動かす。
- [X] T069 （Nao）quickstart の 7 の 1〜7 を確かめる（部品の中に店名が出ない、写真を押しても移らない、地図とピン、旧ユーザーのお気に入り、スマホの近い10件、Workers Logs に座標の付いた URL が残らない、CPU 時間の合否〈S-08〉、Google の件数）。
- [X] T070 結果を `docs/staging-checks.md` の F4 に書く（件数と合否だけ。実データの値は書かない）。S-08 が不合格なら、Nao が「有料プランに入る」か「一覧の作りを変える」を決め、`docs/STATUS.md` の決定の記録に書く。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1（Setup）**: すぐ始められる。
- **Phase 2（Foundational）**: Phase 1 の後。すべてのユーザーストーリーを止める。
- **Phase 3〜8（ユーザーストーリー）**: Phase 2 の後。下の順に1つずつ（同じファイル〈`app/routes/izakayas.tsx`・`app/routes.ts`・`app/lib/izakaya-list.server.ts`〉を触るので並べない）。
- **Phase 9（Polish）**: すべてのユーザーストーリーの後。
- **Phase 10**: マージの後。

### User Story Dependencies

- **US1（P1）**: Phase 2 の後。ほかに依存しない。MVP。
- **US2（P1）**: US1 の後（一覧の店名から移る。`izakaya-list.server.ts` を同じく触る）。
- **US3（P2）**: US1 の後（ハートは一覧のカードに入る）。
- **US4（P2）**: US3 の後（`favorites.server.ts` に足す）。カードは US1 のもの。
- **US5（P2）**: US1 の後（一覧の画面に足す）。
- **US6（P3）**: US1 の後。地図のピンを合わせる所は US5 の後。

### Within Each User Story

- テストを先に書き、実装の前に失敗することを確かめる（憲法 VI）。
- 決まり → D1 の文 → 経路 → 画面 → E2E の順。
- 各 Phase の終わりに、検査を流し、Opus が確かめてコミットする。

### Parallel Opportunities

- Phase 1: T001・T003・T004・T006・T007・T009 は別のファイル。
- Phase 2: テストの T012〜T015・T019 は別のファイル。
- 各ユーザーストーリーのテスト（[P]）は別のファイルで、同時に書ける。
- 実装は同じ画面のファイルを触るので、ユーザーストーリーは1つずつ進める（CLAUDE.md「作業の分担」: 同じファイルを触るものを並べて動かさない）。

---

## Parallel Example: User Story 1

```bash
# US1 のテストを同時に書く（別のファイル）:
Task: "一覧の問い合わせの結合テスト test/db/izakaya-list.test.ts"
Task: "一覧の経路のテスト test/izakayas-route.test.ts"
Task: "経路の一覧のテスト test/node/routes-config.test.ts"
Task: "一覧の E2E e2e/izakayas.spec.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1（Setup）と Phase 2（Foundational）を終える。
2. Phase 3（US1）を終え、一覧の E2E で確かめる。
3. ここで止めて、画面を見られる（ただし、F4 のマージは全部のユーザーストーリーの後）。

### Incremental Delivery

1. Setup と Foundational → 土台がそろう。
2. US1 → 一覧（MVP）。
3. US2 → 詳細。
4. US3 → お気に入り。US4 → マイページ。
5. US5 → 地図。US6 → 近い10件。
6. Polish → 撮影・レビュー・関門2 → マージ → staging（Phase 10）。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- 実装は Sonnet（effort high）に、Phase を1つずつ渡す（Phase 1、Phase 2、US1、US2、…）。「（Nao）」「（CI）」のタスクは渡さない。
- 依頼文に、対象のタスクの番号、読む文書（この tasks.md、plan.md、contracts、data-model.md、research.md の番号）、CLAUDE.md と憲法を守ること、テストを先に書いて失敗を確かめること、検査を流すこと、止めて報告する場合（tasks・契約・data-model に無い判断、依存の追加、CLI の引数・画面の文言・契約の変更、テストを飛ばさないと通らない）を書く。
- Opus は、検査を自分で流し、テストと要所（持ち主の確認・Cookie・ログ・座標・入口の 0 番・偽の Google）を全部読み、ステージした差分に実データの形が無いことを確かめてからコミットする。

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- 各ユーザーストーリーは、それだけで確かめられる
- テストは実装の前に失敗することを確かめる
- 各 Phase の後にコミットする（件名は `F4 Phase 1:`・`F4 US1:` のように）
- 止めて報告する場面で、自分で決めない

## tasks のレビューで直したこと（2026-12-07）

設計に関わっていないサブエージェント（Opus）が、96f66ab の tasks を読んだ。指摘は高 1・中 7・低 9 で、次のとおり反映した。

| # | 重さ | 指摘 | 直したこと |
| --- | --- | --- | --- |
| 1 | 高 | 合成データに店を足すと、次の番号と件数を直に書いた F2 の移行のテストが落ちる | `SYNTHETIC_DATASET` は変えず、手元の D1 に入れる分だけを `SYNTHETIC_SEED_DATASET` に足す（T015・T020、data-model.md の 8） |
| 2 | 中 | F1 の `e2e/errors.spec.ts` が `/izakayas` を 404 と決めている | T027 で `/izakayas/999999` に替える |
| 3 | 中 | T040 の `shouldRevalidate` のテストは T045 まで通らない | テストを T045 の頭に移した |
| 4 | 中 | 言語の切り替えで `window.google?.maps` を描画の時点で見ると古い | 押したときに見て、文書を読み込み直す（T024） |
| 5 | 中 | 目印の値を実行時に使うこと、ファイルの間の一致のテスト、`--expect-present` の既にあるテストの直し、偽物がビルドに入る時期 | T009・T011・T028、contracts/google.md |
| 6 | 中 | 詳細の E2E に英語の確かめが無い | T035 |
| 7 | 中 | 偽物の記録が、ライブラリごとに分かれていない（写真が見えれば一覧を開いた時点で読み込みが 1） | `libraries` を足し、T051 と quickstart の 3 をそろえた |
| 8 | 中 | E2E が本物の Google への要求を失敗にしていない | T010（`e2e/fixtures.ts`） |
| 9 | 低 | 選んだタグをもう一度押して外す確かめが無い | T028（「絞り込みの要約」は契約に無いので足さない） |
| 10 | 低 | 近い10件の E2E の前提（11 店以上、タグで 10 店未満）、保存先に座標が無いこと、拒否の作り方 | data-model.md の 8、T015・T054 |
| 11 | 低 | 関数の名前と型が tasks の間でそろっていない | data-model.md の 2「関数の名前と型」に1か所で書き、共通の決まりから引いた |
| 12 | 低 | 部品のエラー、部品の中の DOM、地図の引数を確かめられない | 偽物に `photo-error` と `mapOptions`、T028・T051 に確かめ |
| 13 | 低 | 手元の `.dev.vars` でテストの結果が変わる | T026 で env を上書きした文脈を使う |
| 14 | 低 | お気に入りの経路のテストの細部（方法とログインの順、`user_id` の無視、`data()` の読み方） | T040 |
| 15 | 低 | F4 の画面がコントラストの E2E に無い | T057 |
| 16 | 低 | 画面の大きさを決めていない E2E が 0 でも通る | T028 で `viewport` と「1 以上」 |
| 17 | 低 | クエリを組み直すとエンコードが変わる | T013 でほかのクエリを元の文字のまま残す |

## コードのレビューで直したこと（2026-12-07。T061）

設計と実装に関わっていないサブエージェント（Opus）が、F4 の差分（コミット ce9b694 まで）を読んだ。指摘は高 0・中 1・低 6・推測 4 で、次のとおりにした。安全に関わる観点（持ち主の確認、CSRF、Cookie、ログ、座標、入口の 0 番、偽の Google の混入、遅れて作ること、SQL、Google の規約、秘密情報）は、確かめた範囲で穴が無かった。

| # | 重さ | 指摘 | したこと |
| --- | --- | --- | --- |
| 1 | 中 | 近い10件 →「戻る」でカードが作り直され、ハートが loader の古い値に戻る（data-model.md の 7 に反する） | 一覧が店ごとの最後の応答を持ち、カードの初期値にする（`onResult`）。E2E を2件（`e2e/nearby.spec.ts`） |
| 2 | 低 | D1 の失敗のログが、architecture.md 8 節の書き方（メッセージを出さない行）と違う | 実装（F3 の名前の更新と同じ `handleError` の行。値は `bind` で渡すので、エラーの文に禁止の値は入らない）に合わせて architecture.md を直した |
| 3 | 低 | 「0件」の印のときに、タグの欄が空になる（FR-004） | タグを読む1文だけを流す。結合テスト・経路のテスト・E2E を直した。research.md R-01・data-model.md・architecture.md 14 節 |
| 4 | 低 | Maps の読み込みに失敗すると、カードごとに `<script>` を足し直す | 失敗した Promise を持ち続け、やり直さない。contracts/google.md |
| 5 | 低 | 本物の読み込み口の動きのテストが無い | `test/node/maps-loader.test.ts`（偽の `window`・`document`。1回だけ足す・まとめる・callback・失敗の後に足さない・キーを含まない） |
| 6 | 低 | 入口の 0 番が `/__/auth/` を外す範囲が、実際の中継より広い（エンコードした区切りや、Firebase の設定が無い環境で、`lat`・`lng` の付いた URL がログの行に付く） | **直さない**。古いブックマーク（現行の座標の付いた URL）は `/__/auth/` に向かないので、利用者の現在地がここに来ることは無い。わざと作った URL の値だけで、守る値が無い |
| 7 | 低 | 写真の部品の失敗の状態が、place_id が変わっても戻らない | 詳細の `PlacePhoto` に `key={shop.placeId}` |
| 8 | 推測 | 地図のピンに `gmpClickable` が無いと、本物では押せない・キーボードで選べないおそれ | `gmpClickable: true` を渡す。偽物が属性に出し、E2E で確かめる。staging でマウスとキーボードの両方を確かめる（quickstart の 7 の 2） |
| 9 | 推測 | 近い10件の並べ替えで、写真の部品が問い合わせ直すおそれ（課金） | staging で、通信の欄で数える（quickstart の 7 の 8） |
| 10 | 推測 | gtag.js の自動のイベントが、絞っていない URL を送るおそれ（FR-028） | page_view の前に `gtag("set", { page_location })`。E2E（`e2e/head-and-analytics.spec.ts`） |
| 11 | 推測 | ハートを押した後、キーボードの位置が失われるおそれ | E2E で確かめたら、失われた（`disabled` で blur される）。送っている間を `aria-disabled="true"` にし、押しは送らない。contracts/screens.md。E2E を2件（Enter・Space） |

## Phase 11: Convergence

- [X] T071 入口の 0 番で `lat`・`lng` を外さない要求を、実際に中継する `/__/auth/` の要求（Firebase の設定があり、`isAuthProxyRequest` が真）だけにし、中継しない `/__/auth/` の要求（エンコードした区切りを含むパス、Firebase の設定が無い環境）は外して 302 にする（`workers/handler.ts`・`workers/legacy-location.ts`、テスト、research.md R-13） per FR-023 (partial)
  - 済み（2026-12-07）。T061 のレビューの 6 では「直さない」としたが、converge で spec の FR-023 の書き方（「`/__/auth/` の中継を除く」）に合わないとして直した。入口は、2 番の中継と同じ判定（`relayed`）で 0 番を飛ばす。`test/legacy-location.test.ts` に3件（中継する要求はクエリごと中継する、設定が無い環境の `/__/auth/` は外す、中継しない形のパスは外す）。

2 回目の converge（T071 の後、0883bf6）: ✅ Converged。残りは無い（FR-001〜FR-033、SC-001〜SC-011、US1〜US6 の受け入れシナリオ、research・data-model・contracts の決定、憲法 I〜VI を確かめた）。
