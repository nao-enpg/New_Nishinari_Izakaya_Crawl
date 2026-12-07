# Research: 居酒屋（F4）

**Date**: 2026-12-07 | **Plan**: [plan.md](plan.md) | **Spec**: [spec.md](spec.md)

F4 の plan で決めることを、比べた案と理由つきで並べる。

- **S-01〜S-07**（選択）は、関門1で Nao が承認するもの。おすすめを付けた。
  - S-02 は spec の Assumptions の「plan で比べて、関門1で Nao が承認」に当たる（近い10件の後に条件を変えたとき）。
  - S-01・S-03・S-04・S-06 は、差分台帳（C-015・C-003・D-031）を書き足すか足すので、ここに入れた。
  - S-05 は技術の選定（要求の中で Prisma を使うか）、S-07 は設定の置き場（`docs/architecture.md` 7 節・9 節を直す）。
- **R-01〜R-21**（技術の決定）は、Nao の判断が要らないもの。変えるときは、この文書と `docs/architecture.md` を同じ PR で直す。
- Google の文書は、2026-12-07 に developers.google.com で読んだ（Places UI Kit の概要と Place Details の要素、参照〈places-widget・子の要素〉、課金、読み込み方、AdvancedMarker、規約）。読んだページに最終更新日の表示は無かった。

## Selections for Gate 1（関門1で Nao が承認するもの）

### S-01 現在地の座標の扱い（C-015。FR-021〜FR-023）

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A. ブラウザの中で選ぶ（おすすめ）** | 一覧の loader は、表示中の結果の店ごとに、有効な座標（番号・店名・座標だけ。FR-019）を返す。ボタンを押すと、ブラウザが現在地を取り、表示中の結果から近い10件を選んで並べ直す。現在地はサーバーに送らない | 現在地の座標が、要求の URL・本文・ログ・D1 のどこにも届かない（C-015 を作りで守れる）。サーバーの CPU と D1 の読み取りが増えない。条件（Q-008）は、表示中の結果がそのまま条件に合う店なので、組み合わせが自然に成り立つ | 有効な座標を、地図を開かなくてもページに入れる（約 185 店で 7KB ほど）。ただし地図のピンにも同じ値が要り、現行も全列を埋め込んでいた |
| B. サーバーに本文で送る | `POST /izakayas`（その場の送信）の本文に座標を入れ、サーバーが近い10件を選ぶ | URL には載らない | 座標がサーバーに届くので、失敗のログ・例外の文に紛れ込まないよう守る所が増える。要求が1回増え、CPU と D1 の読み取りが増える |
| C. URL のクエリ（現行） | `/izakayas?lat=…&lng=…` | 現行どおり | Workers Logs が URL をクエリごと記録する（architecture.md 8 節）。C-015 に合わない。採らない |

**現行の形の URL**（`/izakayas?lat=…&lng=…`。旧サイトのブックマークや履歴）は、Worker の入口のいちばん初めで、`lat` と `lng` を外した同じ URL へ 302 で移し、**要求のログの行も失敗のログも出さない**（R-13）。ログの行を出さなければ、Workers Logs に URL が残らない見込み（`/__/auth/*` の中継と同じ。マージの後に staging で確かめる）。移った先は、ふつうの一覧（店名・タグ・言語の条件は残す）。

- 承認の後に、差分台帳 C-015 に「近い10件はブラウザの中で選び、座標をサーバーに送らない。現行の形の URL は入口で座標を外した URL に移し、ログの行を出さない」を書き足す。

### S-02 近い10件を出した後に、店名やタグの条件を変えたとき（spec の Edge Cases、FR-021）

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| A. 近い10件のまま選び直す | 現在地をメモリに持ち、新しい条件の結果から近い10件を選び直す。「検索解除」「絞り込み解除」も同じ | 「現在地の近くで、立ち飲みの店」のように、近い10件を続けて絞れる | ふつうの一覧に戻る操作が要る（新しいボタンと文言）。今が近い10件なのかが分かりにくい |
| **B. ふつうの一覧に戻る（おすすめ）** | 条件を変えると、新しい条件のふつうの一覧（表示順）に戻る。近い10件をもう一度出すには、ボタンを押し直す | 現行と同じ（現行のタグのリンクと検索のフォームは `lat`・`lng` を引き継がない）。新しいボタンや文言が要らない。条件を先に選んでから近い10件を押せば、Q-008 の組み合わせになる | 条件を変えるたびに、近い10件を押し直す |

- どちらでも、近い10件を出すと履歴を1つ足す（URL は変えず、`history.state` に「近い10件」の印だけを入れる。座標は入れない。R-04）。ブラウザの「戻る」で、近い10件を出す前の一覧に戻る（現行も、近い10件はページを移るので「戻る」で戻れた）。
- ページを読み直したときは、どちらでもふつうの一覧（座標を URL にも保存にも置かないため）。

### S-03 写真の部品の中に、Google の表記の店名を出すか（C-003。FR-008・FR-031）

2026-12-07 の clarify で「部品は部品のまま出す。部品の中の店名を消せるかは plan で確かめる」と決めた。Google の文書で確かめた結果:

- Place Details Compact の要素（`gmp-place-details-compact`）は、中に置いた子の要素（`gmp-place-media`・`gmp-place-rating`・`gmp-place-type`・`gmp-place-price`・`gmp-place-open-now-status`・`gmp-place-attribution`・`gmp-place-name` など）だけを出す。「店名を出すには `gmp-place-name` を入れる」と書いてあるので、入れなければ店名は出ないと読める。項目の決め方の要素（`gmp-place-content-config`）は「非推奨」。
- 店名を出す義務は、規約に見当たらなかった。帰属（Google のロゴと撮影者）は、隠したり変えたりしてはいけない。

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A. 店名を出さない（おすすめ）** | 子の要素は、写真・評価・種類・価格帯・営業中かどうか・帰属（2026-11-14 に決めた部品の標準の項目から、店名だけを除く） | カードに店名が2つ並ばない（見出しの自前の店名と、部品の Google の表記）。表記が違う店で、別の店に見えない | C-003 の「部品の標準のまま出す」を変える（差分台帳に書き足す）。部品の中の店名が出ないことは、本物の部品で staging で確かめる |
| B. 部品の標準のまま | clarify の答えのまま（中に Google の表記の店名も出る） | C-003 を変えない | 1枚のカードに店名が2つ出る |

- 承認の後に、差分台帳 C-003 に「部品の中の Google の表記の店名は出さない（自前の店名は見出しに出す）」を書き足す。営業中かどうか（部品が出すもの）は、2026-11-14 の決定どおり出す。

### S-04 写真（部品）を押したときの動き（screens.md S02・S07、spec の US2 の1）

現行は、カードの写真が詳細へのリンクだった。部品の中には、Google の帰属のリンクと、写真を大きく見せる操作がある。

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A. 部品は詳細へのリンクにしない（おすすめ）** | 詳細へは、カードの店名（見出しのリンク）で移る。部品が表示できないときに出す代替の画像は、現行どおり詳細へのリンクにする | 部品の中のリンク（帰属）とリンクが入れ子にならない。帰属の上に重ねない（FR-027）。読み上げで同じリンクが2回続かない | 写真を押しても詳細に移らない（現行との違い。差分台帳に書き足す） |
| B. 部品をリンクで囲む | `<a>` の中に部品を置く | 現行に近い | 部品の中の帰属のリンクと入れ子になり、押した所でどちらが動くかが定まらない。部品の中は閉じた作り（shadow DOM）で、押した場所を確かめられない |
| C. 部品の上に透明のリンクを重ねる | 写真の場所だけを覆う | 写真を押すと移る | 帰属を覆うおそれがあり、規約（帰属を隠さない）に当たりうる。採らない |

- 承認の後に、差分台帳 C-003 に「写真の部品は詳細へのリンクにしない（店名のリンクで移る。代替の画像はリンク）」を書き足し、spec の US2 の受け入れシナリオ 1 を「店名を押す（部品が表示できないときは代替の画像も）」に直す。

### S-05 D1 の読み書きの道具（architecture.md 14 節。FR-001・FR-013〜FR-016）

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A. `env.DB` の文だけ（おすすめ。F3 と同じ）** | 一覧・詳細・マイページ・お気に入りを、`env.DB.prepare()` と `env.DB.batch()` の文で書く。Prisma はスキーマとマイグレーションを作るためだけに使う | Worker が小さいまま（約 0.2MB。F3 の実験）。冷えた isolate の起動と最初の要求の CPU が増えない（Free の 10ms）。一覧の4つの読み取りを1回の往復にできる。原子性の要る書き込み（お気に入りの登録）は、どのみち1文で書く | SQL を手で書く（文の数は 7 ほど。結合テストで確かめる） |
| B. 要求の中で Prisma の client を使う | 読み取りを Prisma で書く | 型つきで書ける | Worker が約 1.4MB（gzip）と wasm 約 3.3MB になる（F3 のレビューの実験）。起動と冷えた状態の CPU が増え、Free の 10ms に近づく。`contains` はワイルドカードをエスケープしないので、店名検索は結局 SQL の断片が要る。タグの AND は Prisma では文が増える |

### S-06 ハートの読み上げの名前と状態（FR-012。差分台帳に D-031 を足す）

現行のハートは、アイコンだけのボタンで、読み上げの名前が無い（`legacy/behaviors.md`「お気に入り」）。

- **おすすめ**: ハートのボタンに、名前「お気に入り」（英語の画面では「Favorite」）と、押されているか（`aria-pressed`。お気に入りに入っていれば `true`）を付ける。名前はどちらの状態でも同じで、読み上げソフトは「お気に入り、切り替えボタン、押されている」のように読む。どの店のハートかは、カードの見出し（店名）の中にあることで分かる（同じ名前のボタンが並ぶので、カードを `<article>` にし、見出しをその名前にする〈`aria-labelledby`〉）。
- 文言（「お気に入り」「Favorite」）は、ここで承認を受ければ、実装の中で改めて聞かない（FR-029 の「ハートの読み上げの名前」）。
- 承認の後に、差分台帳の D 表に D-031 を足す（現行: ハートのボタンに名前が無い → 名前と押されているかを付ける。F4）。

### S-07 Maps の設定の置き場（FR-026。architecture.md 7 節・9 節）

| 名前 | 置き場 | 環境 |
| --- | --- | --- |
| `MAPS_BROWSER_KEY` | Workers の secret（2026-12-05 の決定どおり。手元は `.dev.vars`） | `staging`（マージの後に Nao が入れる）、`production`（T26）。`e2e` だけは `vars` の合成の値（`e2e-dummy-maps-key`） |
| `MAPS_MAP_ID` | **`wrangler.jsonc` の `vars`（秘密ではない）**。おすすめ | `staging`・`production`（Nao が T11 で作った値。1つを両方に使ってよい）。`e2e` は合成の値（`e2e-dummy-map-id`）。最上位（手元）には置かない（地図の場所は表示を落とす） |

- 比べた案: Map ID も secret にする（秘密ではないのに、置き場が増える。採らない）。コードに直書きする（環境ごとに変えられない。採らない）。
- サーバーは、2つを、要る画面（一覧・詳細・マイページ）の loader だけで返す（root の loader には入れない）。キーが無い環境では、写真の部品と地図の場所が表示を落とすだけで、ページは動く（FR-026）。
- 費用の守り: 2026-11-14 の決定（写真の日次の上限は設けない。C-003）に合わせ、architecture.md 7 節の「日次クォータで守る」を「リファラーと API の種類の制限で守る。日次の上限は設けない（予算のアラートは任意）」に直す。

## Technical Decisions（Nao の判断が要らないもの）

### R-01 一覧の問い合わせ（FR-001・FR-003〜FR-005・FR-007、D-024・D-X04、Q-009）

- **読むパラメータ**（`app/lib/izakaya-search.ts`。純粋な関数。単体テスト）: `locale`（F1 の決まり）、`q[name_cont]`（複数あれば最後の値）、`q[tags_id_all][]`（すべて）だけ。ほかは読まない（`q[s]`・ほかの `q[…]`・`lat`・`lng` を含む。エラーにしない）。
  - 店名: 前後の空白（`String.prototype.trim` が除くもの。全角の空白を含む）を除く。空なら条件を付けない。**200 文字（コードポイント）を超える語**は、どの店名にも含まれえない（店名は長くても数十文字）ので、D1 に問い合わせずに0件とする（意味は同じで、文の大きさを抑える）。
  - タグ: `^[1-9][0-9]{0,8}$` に合う値だけを数にし、重ねは1つにまとめ、**数でない値・0・負の数は無視する**。存在しないタグの番号は残す（どの店も持たないので0件。現行の ransack の `_all` と同じ結果）。違う番号は **20 個まで**（タグは約 20 個。超えた分は無視する。D1 の1文の引数の上限〈100〉の内に収める）。
- **文**（`app/lib/izakaya-list.server.ts`。`env.DB.batch()` の1回の往復で4文。結合テスト）:
  1. 店: `SELECT id, name, place_id, lat, lng, location_fetched_at FROM izakayas WHERE hidden = 0 AND place_id IS NOT NULL [AND name LIKE ?1 ESCAPE '\'] [AND id IN (SELECT izakaya_id FROM izakaya_tags WHERE tag_id IN (…) GROUP BY izakaya_id HAVING COUNT(*) = ?n)] ORDER BY sort_order, id`。
  2. 店のタグ: 載せている店のすべての組（`izakaya_tags` と `tags` の結合。タグの表示順）。1 の結果の店だけを、関数の中で拾う（文を短く保つ）。
  3. すべてのタグ（表示順）。タグの欄に出す。
  4. ログイン中だけ: そのユーザーのお気に入り（`id`・`izakaya_id`）。
- **店名の LIKE**: 検索語の `\`・`%`・`_` を `\` で逃がし、`%…%` で囲んで `ESCAPE '\'` で渡す（CLAUDE.md、architecture.md 14 節）。SQLite の LIKE は、半角英字（ASCII）の大文字と小文字だけを同じに扱い、全角英字・半角カナ・全角カナは区別する。これが Q-009（現行の Postgres の ILIKE と C ロケール）と同じ結果になることを、結合テストで確かめる（D1 の `case_sensitive_like` は既定のまま）。
- 「載せている店」と「座標が有効」は、`app/lib/izakaya-rules.ts` の決まり（`isListed`・`isLocationValid`）と同じ条件にする。SQL の条件は `hidden = 0 AND place_id IS NOT NULL`、座標の有効は関数の中で `isLocationValid` で判定する（決まりを1か所に保つ。SQL と関数が同じ結果になることを結合テストで確かめる）。
- 返す値（R-02）は、問い合わせの結果から組み立てる。並び順は表示順（`sort_order`、同じなら番号）。

### R-02 一覧の loader の返す値（FR-001・FR-012・FR-019）

- 店ごとに: 番号・自前の店名・`place_id`（写真の部品に渡す）・タグ（番号と名前、表示順）・**有効な座標**（`{ lat, lng }`。期限切れと無い店は `null`）・ログイン中は、その店のお気に入りの番号（無ければ `null`）。紹介文・表示順・取得日時などは返さない（FR-019）。
- ほかに: すべてのタグ、今の条件（店名の語・選んだタグの番号）、ログイン中か、Maps の設定（`{ browserKey, mapId } | null`。S-07）。
- 座標は Google から取った値だが、地図に出すために 30 日まで持てる値（C-007）。ページに入るのは表示のためで、保存はしない（ブラウザの保存にも置かない）。

### R-03 開閉の欄と Q-002（FR-002・FR-004・FR-006・FR-017、spec の Edge Cases の「JavaScript が無効」「戻る・進む」）

- **店名検索とタグの欄は `<details>` と `<summary>`**（ブラウザの標準の開閉）。`<summary>` をボタンの見た目にし、中に開いたときと閉じたときの2つの文言を置き、CSS（`details[open]`）でどちらかだけを見せる（読み上げも見えているほうだけ）。JavaScript が無くても開閉できる。読み上げでは、開いているかが伝わる（ブラウザの標準）。
- **Q-002**: React は `<details>` の `open` を指定しない（ブラウザに任せる）。一覧の中で条件を変えて移っても（React Router のサイト内の移動）、同じ画面の部品が残るので、開いた欄は開いたまま。ほかの画面から来たとき・読み直したときは、新しく作るので閉じている。
- **地図と近い10件のボタン**は、JavaScript が要るので、画面が動き出すまで `disabled` で出す（既にある `useHydrated`）（JavaScript が無ければ押せないまま。動き出した後に押せる）。地図の欄の開閉は React の状態で持ち（地図を読み込む合図に使う）、同じく一覧の中の移動で保たれる。
- **ブラウザの「戻る」「進む」**で一覧の中を移ったときも、開閉はそのまま（部品が残るため）。一覧の外から「戻る」で来たときは閉じている。

### R-04 近い10件（FR-021〜FR-024、S-01・S-02、D-030）

- 現在地は `navigator.geolocation.getCurrentPosition`（`enableHighAccuracy: false`・`timeout: 10000`〈10 秒〉・`maximumAge: 60000`）。取っている間はボタンを `aria-busy` にして、二重に押せないようにする。
- 距離は、地球を半径 6378.137km の球とした大円の距離（haversine）。`app/lib/nearby.ts`（純粋な関数。単体テスト）: `distanceKm(a, b)` と、表示中の結果のうち有効な座標のある店から近い順に 10 件（距離が同じなら表示順）を選ぶ `selectNearest(shops, position, 10)`。
- 取れたら、現在地を一覧の部品のメモリ（`useRef`）にだけ置き、React Router の `navigate`（同じ URL・`state: { nearby: true }`）で履歴を1つ足す。部品は、`location.state` に印があり、メモリに現在地があるときだけ、近い10件を出す。座標は `history.state`・URL・ブラウザの保存に入れない。
  - この移動では loader を呼ばない（一覧の経路の `shouldRevalidate` が、同じ URL への、送信の無い移動では `false` を返す。要求も CPU も増えない）。
  - S-02 の B: 条件を変える移動は印の無い新しい履歴になるので、ふつうの一覧に戻る。「戻る」で近い10件の前に戻る。読み直したとき（印はあるがメモリに現在地が無い）はふつうの一覧。
- 失敗（D-030）: `navigator.geolocation` が無いときは `geolocation_unsupported`、拒否・取得の失敗・時間切れ（`PERMISSION_DENIED`・`POSITION_UNAVAILABLE`・`TIMEOUT`）は `geolocation_failed` を、F3 のブラウザ側の知らせ（`useClientFlash`。種類は `alert`）で出す。ページは移らない。
- 計測: URL が変わらないので、page_view は増えない（F1 の `Analytics` は、パスとクエリが変わったときだけ送る）。

### R-05 地図（FR-017〜FR-020、C-006）

- 初めて「Googleマップを表示」を押したときに、Maps JavaScript API（`maps` と `marker` のライブラリ。R-07）を読み込み、`new Map(要素, { center: { lat: 34.6492213, lng: 135.5033723 }, zoom: 16, mapId })` を1つ作る。地図は一覧の部品の `useRef` に持ち、閉じても消さず（欄を隠すだけ）、開き直しと、一覧の中の移動（条件の変更・近い10件）で作り直さない。一覧から出て戻ったときは、新しく作る（新しいページなので閉じた状態から。Dynamic Maps の課金は、地図を作るごとに1件）。
- ピンは `AdvancedMarkerElement`（Map ID が要る）。表示中の結果のうち有効な座標のある店に1本ずつ、`title` に自前の店名を入れる（Google の文書では、`gmp-click` に応じるピンは、キーボードで選べる）。`gmp-click` で、その店の詳細へ、表示中の言語のまま React Router で移る。結果が変わったら、古いピンを外して立て直す（ピンは課金されない）。
- 地図の欄の高さは 500px（現行どおり。スマホでは画面の高さの 60% までに抑える）。
- 失敗（設定が無い、読み込みの失敗、`importLibrary` の失敗）は、地図の場所を出さない（ボタンと一覧はそのまま使える。新しい文言は足さない）。
- 地図の権利の表示と Google のロゴは、地図が出すまま（FR-027）。

### R-06 写真の部品（FR-008・FR-027・FR-031、S-03・S-04、C-003・C-011）

- 部品 `app/components/place-photo.tsx`。サーバーの描画では、部品と同じ高さの枠（最小 180px）だけを出す（読み込んだ後に高さがあまり変わらないように）。
- 画面が動き出した後、枠が画面に入ったら（`IntersectionObserver`。少し手前〈200px〉から）、Maps JavaScript API の `places` のライブラリを読み込み（ページで1回。R-07）、その場で要素を作って枠に入れる:
  `gmp-place-details-compact`（`orientation="vertical"`）の中に、`gmp-place-details-place-request`（`place` に place_id）、`gmp-place-media`、`gmp-place-rating`、`gmp-place-type`、`gmp-place-price`、`gmp-place-open-now-status`、`gmp-place-attribution`（S-03。`gmp-place-name` は入れない）。
  - 課金は要素を作るごとに1件（Places UI Kit Query）なので、画面に入るまで作らない。一度作った要素は、一覧の中の移動で作り直さない（カードの `key` を店の番号にし、結果に残った店は同じ要素を使い続ける）。
  - 明暗は、要素の既定（`color-scheme: light dark`。OS の設定に従う）のまま。サイトの配色（C-008）と同じく OS で切り替わる。帰属の色は既定のまま（規約の色）。
- **代替の画像**: 設定（キー）が無いとき、読み込みの失敗、要素の `gmp-error` のときは、同じ枠に、薄い地の上にアイコン（lucide）を置いた代替の画像（`role="img"`、説明は辞書の `izakayas.photo_alt`。現行の alt「izakaya」の訳語。D-007）を出し、詳細へのリンクにする（S-04）。店名・タグ・ハートはそのまま使える。
- 写真と URL は、D1 にもブラウザの保存にも置かない（部品が自分で取って出す）。
- 詳細とマイページも同じ部品を使う。

### R-07 Maps JavaScript API の読み込み口（C-006、FR-026）

- 読み込みは `app/lib/google/maps-loader.ts` の1か所だけ（`loadGoogleLibraries(config, ["places"])` のような関数。読み込みの `Promise` を1つだけ持ち、同じページで2回読み込まない）。Google の文書の推奨（動的なライブラリの読み込み〈`importLibrary`〉と、`loading=async`）に従い、`<script>` を1回だけ足す。URL の引数は `key`・`v=weekly`・`language`（表示言語 `ja`・`en`）・`region=JP`・`loading=async`。
- **依存は足さない**（`@googlemaps/js-api-loader` も `@types/google.maps` も使わない）。使う型（`importLibrary`・`Map`・`AdvancedMarkerElement` の一部）は、自前の小さな宣言（`app/lib/google/maps-types.ts`）に置く。理由: 使う所が少なく、Google の週ごとの版に型を追わせるより、使う所だけを宣言するほうが軽い。
- **言語の切り替え**: Maps JavaScript API は、読み込んだ後に言語を変えられない（文書に変える方法が無い）。Maps を読み込んだページで JP/EN を押したときは、サイト内の移動でなく、ページを読み込み直す（`app/components/locale-link.tsx` の `LocaleSwitcher` で、`window.google?.maps` があれば `reloadDocument`）。写真の部品と地図の文言も、新しい言語になる。
- E2E のビルドでは、この部品を差し替える（R-15）。

### R-08 店の詳細（FR-009〜FR-011、C-004・C-005、D-X02）

- `/izakayas/:id`（`app/routes/izakaya.tsx`）。`id` は `^[1-9][0-9]{0,8}$` だけを受ける（`favorites`・数でない値・先頭の 0 は 404）。1回の `batch()` で、載せている店（`hidden = 0 AND place_id IS NOT NULL`）とそのタグを読む。無ければ、載せていない店でも、F1 の 404 のエラーページ（同じ応答。FR-009）。
- ボタンの URL（`app/lib/izakaya-links.ts`。純粋な関数。単体テスト）。どれも `target="_blank"`・`rel="noopener noreferrer"`。
  - 「Google Mapで見る」: `https://www.google.com/maps/search/?api=1&query=<自前の店名>&query_place_id=<place_id>`（Google マップの URL の決まり。place_id があれば、その店を開く。C-004）。
  - 「行き方を調べる」: `https://www.google.com/maps/dir/?api=1&destination=<自前の店名>&destination_place_id=<place_id>`（出発は利用者の現在地。座標を使わない。C-005）。
  - 「YouTubeで検索」: `https://www.youtube.com/results?search_query=<「西成 」+ 自前の店名>`（現行と同じ形。値は `encodeURIComponent`）。
- 紹介文が無い店（`NULL` か、前後の空白を除いて空）は、紹介文の要素を出さない（FR-011）。紹介文は文字のまま出す（改行は表示で保つ。HTML として解釈しない）。

### R-09 お気に入りの登録と解除（FR-012〜FR-015、D-013、R08・R09）

- 経路: `favorites`（`app/routes/favorites.ts`。action だけ。`POST` だけを受け、ほかの方法は 404）と `favorites/:id`（`app/routes/favorite.ts`。action だけ。`POST`・`DELETE` を受け、ほかは 404。`POST` は JavaScript が無いときのフォームの送信で、解除の意味。`/logout` と同じ扱い）。GET は、action しか無い経路なので React Router の 405 → F1 の決まりで 404。
- 要ログイン: `requireUser(context, request, "/izakayas?locale=<言語>")`。未ログインは何も変えずに `/login` へ誘導（戻り先は一覧。FR-015）。他のオリジンからは、入口の CSRF の確かめで 403（F3）。
- **登録**（`app/lib/favorites.server.ts`。1回の `batch()`）:
  1. `INSERT INTO favorites (user_id, izakaya_id, created_at) SELECT ?1, id, ?2 FROM izakayas WHERE id = ?3 AND hidden = 0 AND place_id IS NOT NULL ON CONFLICT (user_id, izakaya_id) DO NOTHING`
  2. `SELECT f.id FROM favorites f JOIN izakayas i ON i.id = f.izakaya_id WHERE f.user_id = ?1 AND f.izakaya_id = ?3 AND i.hidden = 0 AND i.place_id IS NOT NULL`
  - 持ち主はログイン中のユーザー（要求の値で指定させない）。同じ組は一意制約（F2）と `ON CONFLICT DO NOTHING` で1件に限り、続けて押しても同時に届いても、エラーにしない（冪等。D-013）。存在しない店・載せていない店では行を作らず、2 が空なので 404。
  - `izakaya_id` は、現行どおりクエリから読む（`^[1-9][0-9]{0,8}$` だけ。ほかは 404）。
- **解除**: `DELETE FROM favorites WHERE id = ?1 AND user_id = ?2 RETURNING izakaya_id`（1文。本人の行だけ。載せていない店のお気に入りも消せる）。消えた行が無ければ、「Favorite not found」の知らせ（`favorites_not_found`、種類は `alert`）。
- **応答**:
  - JavaScript があるとき（ハートは `useFetcher` で送り、本文に `inline=1` を付ける。F3 の名前の編集と同じ）: 登録は 200 `{ favoriteId }`、解除は 200 `{ favoriteId: null }`、見つからない解除は 404 `{ favoriteId: null, notFound: true }`（ブラウザ側の知らせを出す）、存在しない店の登録は 404 `{ favoriteId: null }`。ハートは、応答のサーバーの今の状態に合わせる（ほかのタブで変えていても、ずれたままにしない）。送っている間はボタンを `disabled` にする。
  - JavaScript が無いとき（ふつうのフォームの送信）: 303 で `/izakayas?locale=<言語>`（現行の HTML の応答と同じ移り先）。見つからない解除は、Cookie のフラッシュ（`alert`・`favorites_not_found`）を付ける。存在しない店の登録は 404 のエラーページ。
- **読み直しを抑える**: お気に入りの送信の後は、一覧の loader と root の loader を呼び直さない（それぞれの `shouldRevalidate` が、`formAction` が `/favorites` で始まるときに `false`。ハートの表示は応答で決まるので要らない。要求1回分の CPU と D1 を省く）。

### R-10 マイページのお気に入り（FR-016、Q-004、C-012・C-019）

- `/profile` の loader に1文を足す: `SELECT f.id, i.id, i.name, i.place_id FROM favorites f JOIN izakayas i ON i.id = f.izakaya_id WHERE f.user_id = ? AND i.hidden = 0 AND i.place_id IS NOT NULL ORDER BY f.created_at DESC, f.id DESC`（`app/lib/favorites.server.ts`）。ログイン中のユーザーの番号だけで行を指す。
- 載せていない店の行は出さないが消さない（店が表示に戻れば出る）。
- 画面は、名前の枠の下に見出し「お気に入り居酒屋」と、カード（写真の部品・自前の店名〈詳細へのリンク〉）。カードは1〜3列。お気に入りが無ければ見出しだけ。
- 名前の更新の action は変えない（F3）。

### R-11 文言と言語（FR-029〜FR-031、Q-006、D-007、D-030）

- 辞書に足すキー（`app/i18n/ja.ts`・`en.ts`。現行のキーと文言を引き継ぐ。一覧は data-model.md の 3）。
  - 現行の訳語: `izakayas.index.*`（10 個）、`izakayas.show.*`（3 個）、`profiles.show.favorite_izakaya`。
  - 現行の直書きを訳語にするもの（D-007）: `flash.messages.favorites_not_found`（英語は現行の「Favorite not found」、日本語は実装の中で出す）、`flash.messages.geolocation_unsupported`（英語は現行の文、日本語は実装の中で出す）、`izakayas.photo_alt`（現行の alt「izakaya」。両方の言語を実装の中で出す）。
  - 新しい文言: `flash.messages.geolocation_failed`（日本語は 2026-12-07 に承認済み。英語は実装の中で出す。D-030）、`izakayas.favorite`（S-06 で承認を受ける）。
- 店名・タグ名・紹介文は、英語の画面でも日本語のまま、その要素に `lang="ja"`（日本語の画面では付けない。`<html lang="ja">` のため）。地図のピンの `title` も店名のまま。
- 言語を保つ: リンクは `LocaleLink`、フォームには `locale` の隠し欄、転送の URL には `?locale=`（FR-030）。

### R-12 計測の URL（FR-028、architecture.md 10 節）

- `Analytics` が送る `page_location` を、許可したクエリだけに絞る（`app/lib/analytics-location.ts`。純粋な関数。単体テスト）。許可するのは `locale`・`q[name_cont]`・`q[tags_id_all][]`・`return_to`（F3 の `/login`）だけで、順は元のまま。ほかの値（`lat`・`lng`・`q[s]` など）は送らない。
- 入口の 302（R-13）があるので、`lat`・`lng` は画面に届かないが、二重に守る。

### R-13 現行の形の URL（`lat`・`lng`）の入口での扱い（S-01、C-015）

- `workers/handler.ts` の `handleRequest` のいちばん初め（HTTPS への転送より前）に、`legacyLocationRedirect`（`workers/legacy-location.ts`）を足す: 方法が GET・HEAD、パスが `/izakayas` か `/izakayas.data`、クエリに `lat` か `lng` のキーがあれば、その2つだけを外した URL（HTTP なら HTTPS に）へ 302。セキュリティヘッダーを付け、**要求のログの行を出さない**（失敗のログも出さない。`console` を呼ばない）。
- ほかのパスの `lat`・`lng` は、許可していないパラメータとして無視されるだけ（現行の URL ではないので、入口では扱わない）。
- architecture.md 3 節の入口の順序に「0. 現行の形の URL の座標を外す」を足す。

### R-14 ログ（FR-023、architecture.md 8 節）

- 新しいログの項目は無い。要求のログはパスだけ（クエリを出さない）。一覧の店名の語・タグは、クエリにあるのでログに出ない（Workers Logs の付加情報の URL には残るが、検索語とタグは出してよい値〈憲法 III の禁止に当たらない〉）。
- 現在地の座標は、サーバーに届かない（S-01）。届く唯一の形（現行の形の URL）は、ログの行を出さない（R-13）。
- お気に入りの登録・解除はログの行を足さない（失敗は F1 の `type: "error"`。D1 の失敗は、値を含みうるので `buildDetaillessErrorLog` の形）。

### R-15 E2E の差し替えとビルドの検査（FR-032・FR-033、憲法 VI）

- **Google の差し替え**: `vite.config.ts` の E2E の alias に、`~/lib/google/maps-loader` → `app/lib/google/maps-loader.e2e.ts` を足す（F3 の Firebase と同じやり方。読み込みの書き方は1つだけ）。偽の読み込み口は、Google に通信せず、偽の `Map`・`AdvancedMarkerElement`・写真の部品の要素（`gmp-place-details-compact` などの名前で、中に place_id を書いた箱を出し、`gmp-load` を出す）を用意し、`window.__e2eGoogle` に数を記録する（読み込みの回数、地図を作った回数、立てたピン〈番号・名前・座標〉、作った写真の要素の数）。ピンは押せる（`gmp-click` を出す）。`localStorage` の `e2e.google` が `fail` なら読み込みを失敗させる（失敗の表示を確かめる）。
- **位置情報**: Playwright の `context.setGeolocation` と `grantPermissions`（許すとき）、許さないとき、`addInitScript` で `navigator.geolocation` を消す（使えないとき）。
- **e2e の設定**: `wrangler.jsonc` の `env.e2e.vars` に `MAPS_BROWSER_KEY`（`e2e-dummy-maps-key`）と `MAPS_MAP_ID`（`e2e-dummy-map-id`）。`test/node/wrangler-config.test.ts` に、e2e の2つが合成の値であることを足す（どの環境の `vars` にも `AIza` の形が無いことは既にある）。
- **ビルドの検査**: 偽の読み込み口の目印の値（`E2E_FAKE_GOOGLE_MAPS`。偽の部品と検査の2か所に文字のまま置く）が、staging・本番・手元のビルドに無いこと、E2E のビルドにあること（`--expect-present`）を、`scripts/check-build-artifacts.ts` で確かめる（そのテストも足す）。
- E2E では、Google の地図と部品への通信は起きない（偽物は通信しない）。念のため、Playwright で `maps.googleapis.com` への要求を止め、起きたら失敗にする。

### R-16 合成データの足し（FR-032、architecture.md 14 節）

E2E の近い10件（11 店以上の有効な座標が要る）、店名検索（`%`・`_`・`\`、英字の大文字と小文字、全角英字）、マイページ（載せていない店のお気に入り、並び順）を確かめるため、`scripts/seed/synthetic.ts` に足す（合成の値だけ。番号は今の最大の続き）。

- 有効な座標のある、載せている店を 10 店ほど（西成の範囲の合成の座標。店名に `100%`・`a_b`・`c\d`・`Bar ABC`・`ＡＢＣ` などを含める）。タグの組も足す。
- 合成のユーザー1のお気に入りに、非表示の店と place_id の無い店を足し、作成日時を並び順の確かめに使える値にする。
- 件数が変わるので、合成データのテスト（`scripts/seed/test/`・`test/db/seed.test.ts`）と、F3 の E2E で件数を見ている所を直す。

### R-17 Workers Free の上限と CPU の見積もり（T7、憲法 Technology & Platform Constraints）

**実験**（2026-12-07、このコンテナの Node 22、本番用の React 19。`renderToString` で、合成の 185 店のカード〈見出しのリンク・写真の枠・タグ 0〜3 個・ハートのフォーム〉とタグ 20 個を描く）:

| 状態 | 時間 |
| --- | --- |
| 暖まった状態（50 回） | 中央値 1.5ms、遅い1割 3.0ms、最小 1.3ms |
| 冷えた状態（最初の1回） | 10.5ms |
| loader の値（185 店）の JSON 化 | 0.1ms（約 29KB） |

- HTML は約 154KB（圧縮の前）。開発用の React では中央値 6.3ms だった（本番のビルドは本番用）。
- **見積もり**: 一覧の1回の要求は、暖まった isolate で 3〜5ms（描画 1.5〜3ms、React Router の値の書き出し、root とヘッダー、D1 の結果の組み立て）。冷えた isolate の最初の要求は 10ms を超えうる（F1〜F3 の画面も同じ。描くものが多い分、一覧は超えやすい）。
- 詳細・マイページは描くものが少なく、1〜2ms の見込み。お気に入りの登録・解除は、描画が無く 1ms 未満。近い10件はサーバーを使わない（S-01）。
- D1: 一覧の1回で、読む行は約 1,000（店 約 190、店とタグの組 約 500、タグ 約 20、お気に入り）。Free の1日 500 万行に対して、1日 5,000 回まで余裕がある。D1 への往復は1回（`batch()`）。
- Prisma を要求の中で使わない（S-05）ので、Worker の大きさは F3 と変わらない（約 0.2MB）。
- **Nao に知らせること**: 暖まった状態では 10ms に収まる見込みだが、冷えた状態の最初の一覧は超えうる。マージの後に staging の metrics で一覧・詳細・マイページの CPU を測る（T25。quickstart の 7）。超えることが多ければ、(1) 有料プランへの加入（T7）か、(2) 一覧のカードの一部をブラウザで描く作りを、F4 の後の小さな修正で検討する。

### R-18 Google の費用の見積もり（憲法 IV、`docs/poc/2026-11-14-cost-estimate.md` v0.2）

月 500 PV（Nao の見込み）。画面の割合は試算 v0.2 の仮定（一覧 40%、詳細 30%、マイページ 5%）。

| SKU | 1回の数え方 | 月の件数の見込み | 月の無料枠 | 費用 |
| --- | --- | --- | --- | --- |
| Places UI Kit Query | 写真の部品を1つ作るごと（画面に入ったときだけ。R-06） | 一覧 200 PV × 12 枚 + 詳細 150 × 1 + マイページ 25 × 4 ≒ 2,650 | 10,000 | $0 |
| Dynamic Maps | 地図を1つ作るごと（開いたときだけ。開き直し・一覧の中の移動では作らない。R-05） | 一覧の 1〜2 割で開く ≒ 20〜40 | 10,000 | $0 |
| Place Details Essentials（座標の取り直し。F2） | 変わらない | 約 200 | 10,000 | $0 |

- Places UI Kit Query は、1分に 6,000 件まで（プロジェクトごと）。1ページで多くても 185 件なので当たらない。
- 写真の部品の中に、地図は作らないので、写真だけの画面で Dynamic Maps は数えない見込み（文書では確定できなかった。マージの後に、Google Cloud のコンソールの件数で確かめる。quickstart の 7）。
- 日次の上限は設けない（2026-11-14 の決定。S-07）。

### R-19 テストの作り（FR-032、憲法 VI）

| 種類 | 置き場 | 中身 |
| --- | --- | --- |
| 単体（workerd の Vitest） | `test/izakaya-search.test.ts`・`test/nearby.test.ts`・`test/izakaya-links.test.ts`・`test/analytics-location.test.ts`・`test/legacy-location.test.ts` | パラメータの読み取り（許可したものだけ、店名の空白・長さ、タグの誤った値・重ね・上限）、LIKE のエスケープ、タグの足し外しと解除の URL（もう一方の条件と言語を保つ。Q-001）、距離と近い10件（条件と座標の無い店・期限切れ・10件に満たない・同じ距離）、詳細のボタンの URL、地図に渡す値、計測の URL、入口の 302 とログの行を出さないこと |
| 結合（workerd のローカルの D1） | `test/db/izakaya-list.test.ts`・`test/db/izakaya-detail.test.ts`・`test/db/favorites.test.ts`・`test/db/profile-favorites.test.ts` | 一覧（載せない店を除く、表示順、店名の部分一致、`%`・`_`・`\`、Q-009 の大文字・小文字、タグの AND、組み合わせ、存在しないタグ）、詳細（載せていない店は無い）、お気に入りの登録（1件に限る、同時の要求、載せていない店で作らない、持ち主）と解除（本人だけ、他人の番号で消えない、載せていない店も消せる）、マイページ（本人だけ、新しい順、載せていない店を出さない） |
| 経路（workerd） | `test/favorites-route.test.ts`・`test/izakayas-route.test.ts` | 未ログインの 302 と行が変わらないこと、方法ごとの 404、JavaScript の有無の応答、`shouldRevalidate`、詳細の 404 |
| Node の Vitest | `test/node/wrangler-config.test.ts`・`scripts/test/check-build-artifacts.test.ts` | e2e の Maps の合成の値、偽の読み込み口の目印の検査 |
| E2E（Playwright） | `e2e/izakayas.spec.ts`・`e2e/izakaya-detail.spec.ts`・`e2e/favorites.spec.ts`・`e2e/nearby.spec.ts`・`e2e/map.spec.ts`、`e2e/profile.spec.ts` に足す | US1〜US6 の主な受け入れシナリオごとに1つ以上（日本語と英語、合成データ、偽の Google、テスト用ログイン、位置情報の差し替え）。要求の URL に座標が無いこと、地図の読み込みが開くまで起きず開き直しで増えないこと、写真の要素が画面に入るまで作られないこと |

- ドメインロジックのテスト（単体と結合）を、tasks で実装の前に置く。D1 はモックにしない。
- 撮影（関門2）は `e2e/screenshots.spec.ts` に、一覧（検索・タグ・地図を開いた状態）・詳細・ハート・マイページのお気に入りを、ライト／ダーク × 日本語／英語で足す（偽の Google の姿で撮る）。

### R-20 依存

- 足さない。Maps の読み込みと型は自前（R-07）。アイコンは既にある lucide（ハート・代替の画像）。
- 地図・部品・位置情報は、ブラウザの標準と Google が配るものだけ。

### R-21 `docs/architecture.md` と差分台帳への写し

実装の中で、同じ PR で直す（architecture.md は v0.5 にする）。

- 2 節: 新しいファイル（`app/routes/izakayas.tsx`・`izakaya.tsx`・`favorites.ts`・`favorite.ts`、`app/lib/izakaya-search.ts`・`izakaya-list.server.ts`・`izakaya-links.ts`・`nearby.ts`・`favorites.server.ts`・`analytics-location.ts`、`app/lib/google/`、`app/components/place-photo.tsx` など、`workers/legacy-location.ts`）。
- 3 節: 入口の 0 番（R-13）。「ログインしていない訪問者には D1 に問い合わせない」を「セッションの読み取りは問い合わせない。F4 の一覧・詳細は、誰にでも D1 の読み取りが1回（`batch()`）」に直す。
- 4 節: R05〜R09 の新しい扱い。
- 5 節: 店のカード、ハート、写真の部品と代替の画像、地図の欄、ブラウザ側の知らせに位置情報とお気に入りを足す。
- 6 節: 店名・タグ名・紹介文は日本語のまま `lang="ja"`（Q-006）。Maps を読み込んだページの言語の切り替えは読み込み直す。
- 7 節: Maps のキーの守り（S-07。日次の上限は設けない）。9 節: `MAPS_BROWSER_KEY`・`MAPS_MAP_ID` のテーブル。
- 8 節: 現行の形の URL はログの行を出さない。10 節: `page_location` の絞り込み（R-12）。11 節: Google の差し替えとビルドの検査（R-15）。14 節: F4 も要求の中で Prisma を使わない（S-05）、お気に入りの書き込みの文。
- 差分台帳（承認の後）: C-015（S-01）、C-003（S-03・S-04）、D-031（S-06）。

## Open Questions

無し（spec の「plan で決める」は、上の S と R で決めた）。マージの後に staging で確かめること（本物の部品の中に店名が出ないこと、地図の課金の数え方、Workers Logs に現行の形の URL が残らないこと、CPU 時間）は quickstart の 7。
