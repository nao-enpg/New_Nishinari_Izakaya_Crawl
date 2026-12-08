# Research: 居酒屋（F4）

**Date**: 2026-12-07 | **Plan**: [plan.md](plan.md) | **Spec**: [spec.md](spec.md)

F4 の plan で決めることを、比べた案と理由つきで並べる。

- **S-01〜S-09**（選択）は、関門1で Nao が承認するもの。おすすめを付けた。**2026-12-07 に、全部おすすめどおりに承認を受けた**（差分台帳 v0.14）。
  - S-02 は spec の Assumptions の「plan で比べて、関門1で Nao が承認」に当たる（近い10件の後に条件を変えたとき）。
  - S-01・S-03・S-04・S-06・S-09 は、差分台帳（C-015・C-003・D-031・C-021）を書き足すか足すので、ここに入れた。
  - S-05 は技術の選定（要求の中で Prisma を使うか）、S-07 は設定の置き場（`docs/architecture.md` 7 節・9 節を直す）。
  - S-08 は Workers Free の CPU の上限（STATUS.md の T7。Free の上限に当たりそうなので、関門1で Nao に決めてもらう）。
- **R-01〜R-21**（技術の決定）は、Nao の判断が要らないもの。変えるときは、この文書と `docs/architecture.md` を同じ PR で直す。
- Google の文書は、2026-12-07 に developers.google.com で読んだ（Places UI Kit の概要と Place Details の要素、参照〈places-widget・子の要素〉、課金、読み込み方、AdvancedMarker、規約）。
- 独立したレビュー（Opus のサブエージェント。2026-12-07）の指摘 21 件を反映した。直したことは、この文書の最後の「レビューで直したこと」。

## Selections for Gate 1（関門1で Nao が承認するもの）

### S-01 現在地の座標の扱い（C-015。FR-021〜FR-023）

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A. ブラウザの中で選ぶ（おすすめ）** | 一覧の loader は、表示中の結果の店ごとに、有効な座標（番号・店名・座標だけ。FR-019）を返す。ボタンを押すと、ブラウザが現在地を取り、表示中の結果から近い10件を選んで並べ直す。現在地はサーバーに送らない | 現在地の座標が、要求の URL・本文・ログ・D1 のどこにも届かない（C-015 を作りで守れる）。サーバーの CPU と D1 の読み取りが増えない。条件（Q-008）は、表示中の結果がそのまま条件に合う店なので、組み合わせが自然に成り立つ | 有効な座標を、地図を開かなくてもページに入れる（約 185 店で 7KB ほど）。ただし地図のピンにも同じ値が要り、現行も全列を埋め込んでいた |
| B. サーバーに本文で送る | `POST /izakayas`（その場の送信）の本文に座標を入れ、サーバーが近い10件を選ぶ | URL には載らない | 座標がサーバーに届くので、失敗のログ・例外の文に紛れ込まないよう守る所が増える。要求が1回増え、CPU と D1 の読み取りが増える |
| C. URL のクエリ（現行） | `/izakayas?lat=…&lng=…` | 現行どおり | Workers Logs が URL をクエリごと記録する（architecture.md 8 節）。C-015 に合わない。採らない |

**現行の形の URL**（`/izakayas?lat=…&lng=…`。旧サイトのブックマークや履歴）は、Worker の入口のいちばん初めで、`lat` と `lng` を外した同じ URL へ 302 で移し、**要求のログの行も失敗のログも出さない**（R-13）。ログの行を出さなければ、Workers Logs に URL が残らない見込み（`/__/auth/*` の中継と同じ。マージの後に staging で確かめる）。移った先は、ふつうの一覧（店名・タグ・言語の条件は残す）。

- 入口のこの扱いは、`/izakayas` だけでなく**どのパスにも**当てる（`/__/auth/*` の中継を除く）。経路の照合は末尾の `/` を許す（`/izakayas/?lat=…` も一覧に届く）ので、パスで絞ると抜けが出る。F4 から F7 まで、`lat`・`lng` を読む画面は無い。
- 承認の後に、差分台帳 C-015 に「近い10件はブラウザの中で選び、座標をサーバーに送らない。`lat`・`lng` の付いた URL は、どのパスでも入口で2つを外した URL に移し、ログの行を出さない」を書き足す。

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

### S-04 写真（部品）を押したときの動きと、マイページのカード（screens.md S02・S07、spec の US2 の1・US5）

現行は、カードの写真が詳細へのリンクだった。マイページ（S07）のお気に入りのカードは、背景に写真を敷き、その上に店名を置いた、詳細へのリンクだった。部品の中には、Google の帰属のリンクと、写真を大きく見せる操作（`gmp-place-media` の `lightbox-preferred`）がある。

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A. 部品は詳細へのリンクにしない（おすすめ）** | 詳細へは、カードの店名（見出しのリンク）で移る。部品が表示できないときに出す代替の画像は、現行どおり詳細へのリンクにする | 部品の中のリンク（帰属）とリンクが入れ子にならない。帰属の上に重ねない（FR-027）。読み上げで同じリンクが2回続かない | 写真を押しても詳細に移らない（現行との違い。差分台帳に書き足す） |
| B. 部品をリンクで囲む | `<a>` の中に部品を置く | 現行に近い | 部品の中の帰属のリンクと入れ子になり、押した所でどちらが動くかが定まらない。部品の中は閉じた作り（shadow DOM）で、押した場所を確かめられない |
| C. 部品の上に透明のリンクを重ねる | 写真の場所だけを覆う | 写真を押すと移る | 帰属を覆うおそれがあり、規約（帰属を隠さない）に当たりうる。採らない |

- A では、写真を大きく見せる操作も付けない（`lightbox-preferred` を付けない。押しても何も起きない）。
- **マイページのカード**も、一覧と同じカード（見出しの店名がリンク、その下に写真の部品）にする。背景に写真を敷いて店名を重ねる形は、部品の上に文字を重ねることになり、帰属を隠しうる（FR-027）ので採らない。「戻る」（`profiles.show.back`）は、現行どおり画面の最後（お気に入りのカードの後）に置く（F3 では名前の枠の後にある）。
- 承認の後に、差分台帳 C-003 に「写真の部品は詳細へのリンクにしない（店名のリンクで移る。代替の画像はリンク）。マイページのお気に入りも、背景の写真のカードでなく一覧と同じカードにする」を書き足し、spec の US2 の受け入れシナリオ 1 を「店名を押す（部品が表示できないときは代替の画像も）」に直す。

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
| `MAPS_MAP_ID` | **`wrangler.jsonc` の `vars`（秘密ではない）**。おすすめ | `staging`・`production`（Nao が T11 で作った値。1つを両方に使ってよい）。`e2e` は合成の値（`e2e-dummy-map-id`）。最上位（手元）は `DEMO_MAP_ID`（Google が開発用に用意した値。手元でキーを入れたときに新しいピンが出る） |

- 比べた案: Map ID も secret にする（秘密ではないのに、置き場が増える。採らない）。コードに直書きする（環境ごとに変えられない。採らない）。
- サーバーは、2つを、要る画面（一覧・詳細・マイページ）の loader だけで返す（root の loader には入れない）。キーが無い環境では、写真の部品と地図の場所が表示を落とすだけで、ページは動く（FR-026）。
- 費用の守り: 2026-11-14 の決定（写真の日次の上限は設けない。C-003）に合わせ、architecture.md 7 節の「日次クォータで守る」を「リファラーと API の種類の制限で守る。日次の上限は設けない」に直す。予算のアラートは、2026-12-05 の決定（`docs/STATUS.md` の決定の記録と T11）のとおり必須（2026-12-07、architecture.md v0.5 を書くときに、ここが「任意」と食い違っていたのを直した）。
- ブラウザ用キーは secret に置いても、ページに入ってブラウザに渡る。実際に守るのは、キーの制限（HTTP リファラーを staging と本番のホストに、API を Maps JavaScript API と Places UI Kit に）。この手順は quickstart の 7（Nao の作業）。

### S-08 Workers Free の CPU の上限（10ms）と一覧（STATUS.md の T7、R-17）

一覧は約 185 店のカードをサーバーで描くので、F1〜F3 の画面より CPU を使う。レビューの実験（Node 22・本番用の React、タグ 30・店とタグの組 約 600、loader の値の書き出し〈turbo-stream〉を含む）では:

- 暖まった isolate: 中央値 4〜6ms、遅い1割で最大 約 8.7ms。
- 冷えた isolate の最初の1回: 22〜44ms。
- workerd ではないので絶対値はずれるが、10ms への余裕は小さい。月 500 PV では isolate が冷えていることが多く、**一覧の最初の表示が CPU の上限を超え、エラー（1102）になりうる**。
- loader の値は減らす（R-02。タグの名前は1回だけ渡し、店にはタグの番号だけを持たせる）。どの案でもこれは行う。

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A. Free のまま、staging で測って決める（おすすめ）** | F4 をマージして staging に出し、T25 で一覧を測る（下の合否の基準）。合格しなければ、本番に出す前（P5）に、B か C を Nao が決める | 本番はまだ公開していないので、利用者に影響が出ない。workerd での本当の値で決められる。有料プランの時期を Nao が決める（T7）のまま | staging で不合格なら、F4 の後に手が要る（B なら設定だけ、C なら作りの直し） |
| B. 今、有料プランに入る | Workers Paid（月 $5。CPU は1回 30 秒まで） | 上限の心配が無くなる | 月の費用がかかる。T7 の「時期は Nao が決める」を前に倒す |
| C. 一覧の作りを変える | サーバーで描くカードを減らす（例: 最初の 24 件だけをサーバーで描き、残りはブラウザで描く。またはページに分ける） | Free のまま | 作りが複雑になる。ページに分けると現行（全店が1ページ）と違う（差分台帳に足す）。JavaScript が無いときに全店が出ない |

- **A の合否の基準**（quickstart の 7 の 6）: デプロイの直後（冷えた状態）と、続けて開いた後（暖まった状態）に、一覧（条件なし・タグ3つ・ログイン中）をそれぞれ 5 回ほど開く。Workers の metrics で、**CPU の上限を超えたエラー（1102）が0件**で、CPU 時間の中央値が 5ms 以下なら合格。1102 が1件でもあれば不合格（Nao が B か C を決める）。結果は `docs/staging-checks.md` の F4 に書く。

### S-09 URL の番号とタグの値の読み方（差分台帳に C-021 を足す。spec の Edge Cases、FR-009・FR-013）

現行の Rails は、URL の番号（`/izakayas/:id`・`?izakaya_id=`・`/favorites/:id`）を整数に直してから使う（先頭の空白を除き、先頭の数字だけを読む）。`/izakayas/01` と `/izakayas/1-x` は店 1 を出す。タグの値（`q[tags_id_all][]`）も ransack が整数に直すので、`abc` は 0 番（どの店も持たない）になり0件、空の値は条件から除く（推定。現行のコードは手元に無く、動かして確かめてはいない）。サイトが作るリンクは、どれも `/izakayas/1` のような数字だけの形（`legacy/routes.md`・`behaviors.md`）。

| 案 | 中身 | 良い点 | 悪い点 |
| --- | --- | --- | --- |
| **A. 数字だけの形を読む（おすすめ）** | 番号は `^[1-9][0-9]{0,8}$` に合う値だけを読む。ほかの値は「どの店にも当たらない番号」として扱う（詳細・お気に入りは 404、タグは0件）。空のタグの値は除く（現行どおり） | 同じ店が別の URL で出ない。決まりが1つで、テストしやすい。サイトが作るリンク（現行も新しい実装も）は全部この形なので、ふつうの利用者には違いが出ない | 手で書いた `01`・`1-x` の形の URL は、現行と違って 404（タグは0件） |
| B. 現行に合わせる | 先頭の空白を除き、先頭の数字を読む（`01`・`1-x` は 1、`abc` は 0） | 現行と同じ | 同じ店が多くの URL で出る。決まりが現行の Rails の実装に寄る |

- タグの値は、A でも B でも「数でない値で条件が外れて全件になる」ことは無い（どちらも0件）。前の案の「無視する」は、条件を黙って広げるので改めた。
- 承認の後に、差分台帳に C-021（現行: URL の番号とタグの値を整数に直して読む → 数字だけの形を読み、ほかは当たらない番号として扱う。F4）を足す。

## Technical Decisions（Nao の判断が要らないもの）

### R-01 一覧の問い合わせ（FR-001・FR-003〜FR-005・FR-007、D-024・D-X04、Q-009）

- **読むパラメータ**（`app/lib/izakaya-search.ts`。純粋な関数。単体テスト）: `locale`（F1 の決まり）、`q[name_cont]`（複数あれば最後の値）、`q[tags_id_all][]`（すべて）だけ。ほかは読まない（`q[s]`・ほかの `q[…]`・`lat`・`lng` を含む。エラーにしない）。
  - 店名: 前後の空白（`String.prototype.trim` が除くもの。全角の空白を含む）を除く。空なら条件を付けない。**200 文字（コードポイント）を超える語**は、どの店名にも含まれえない（店名は長くても数十文字）ので、店を読まずに0件とする（意味は同じで、文の大きさを抑える）（店・店のタグ・お気に入りは読まない。タグの欄のために、すべてのタグを読む1文だけを流す。2026-12-07、T061 のレビューで直した）。
  - タグ: 空の値（前後の空白を除いて空）は除く。`^[1-9][0-9]{0,8}$` に合う値は数にし、重ねは1つにまとめる。**合わない値（数でない値・0・負の数・`01` など）が1つでもあれば、どの店も当たらない条件として0件にする**（S-09。条件を黙って広げない）。存在しないタグの番号は残す（どの店も持たないので0件。現行の ransack の `_all` と同じ結果）。
  - 違う番号が **50 個を超えたら**、店を読まずに0件とする（タグの欄のために、すべてのタグを読む1文だけは流す。タグは 30 個で、1店が持つのは最大 7 個〈`legacy/db-survey.md`〉。50 を超える選び方は、どの店にも当たらない。D1 の1文の引数の上限〈100〉の内に収める）。番号を捨てて条件を広げることはしない。
- **文**（`app/lib/izakaya-list.server.ts`。`env.DB.batch()` の1回の往復で4文。結合テスト）:
  1. 店: `SELECT id, name, place_id, lat, lng, location_fetched_at FROM izakayas WHERE hidden = 0 AND place_id IS NOT NULL [AND name LIKE ?1 ESCAPE '\'] [AND id IN (SELECT izakaya_id FROM izakaya_tags WHERE tag_id IN (…) GROUP BY izakaya_id HAVING COUNT(*) = ?n)] ORDER BY sort_order, id`。
  2. 店のタグ: 載せている店のすべての組（`izakaya_id`・`tag_id` だけ。タグの表示順）。1 の結果の店だけを、関数の中で拾う（文を短く保つ）。
  3. すべてのタグ（表示順）。タグの欄に出し、カードのタグの名前もここから引く。
  4. ログイン中だけ: そのユーザーのお気に入り（`id`・`izakaya_id`）。
- **店名の LIKE**: 検索語の `\`・`%`・`_` を `\` で逃がし、`%…%` で囲んで `ESCAPE '\'` で渡す（CLAUDE.md、architecture.md 14 節）。SQLite の LIKE は、半角英字（ASCII）の大文字と小文字だけを同じに扱い、全角英字・半角カナ・全角カナは区別する。これが Q-009（現行の Postgres の ILIKE と C ロケール）と同じ結果になることを、結合テストで確かめる（D1 の `case_sensitive_like` は既定のまま）。
- 「載せている店」と「座標が有効」は、`app/lib/izakaya-rules.ts` の決まり（`isListed`・`isLocationValid`）と同じ条件にする。SQL の条件は `hidden = 0 AND place_id IS NOT NULL`、座標の有効は関数の中で `isLocationValid` で判定する（決まりを1か所に保つ。SQL と関数が同じ結果になることを結合テストで確かめる）。
- 返す値（R-02）は、問い合わせの結果から組み立てる。並び順は表示順（`sort_order`、同じなら番号）。

### R-02 一覧の loader の返す値（FR-001・FR-012・FR-019）

- 店ごとに: 番号・自前の店名・`place_id`（写真の部品に渡す）・**タグの番号だけ**（表示順。名前はすべてのタグから引く）・**有効な座標**（`{ lat, lng }`。期限切れと無い店は `null`）・ログイン中は、その店のお気に入りの番号（無ければ `null`）。紹介文・表示順・取得日時などは返さない（FR-019）。
- ほかに: すべてのタグ（番号と名前。1回だけ）、今の条件（店名の語・選んだタグの番号）、ログイン中か、Maps の設定（`{ browserKey, mapId } | null`。S-07）。
- 値を小さくするのは、loader の値の書き出し（single fetch の turbo-stream。文書の要求では HTML に入り、`.data` の要求では本体になる）の CPU を減らすため（S-08）。タグの名前を店ごとに持たせると、組 約 600 個分の名前が入る。
- 座標は Google から取った値だが、地図に出すために 30 日まで持てる値（C-007）。ページに入るのは表示のためで、保存はしない（ブラウザの保存にも置かない）。

### R-03 開閉の欄と Q-002（FR-002・FR-004・FR-006・FR-017、spec の Edge Cases の「JavaScript が無効」「戻る・進む」）

- **店名検索とタグの欄は `<details>` と `<summary>`**（ブラウザの標準の開閉）。`<summary>` をボタンの見た目にし、中に開いたときと閉じたときの2つの文言を置き、CSS（`details[open]`）でどちらかだけを見せる（読み上げも見えているほうだけ）。JavaScript が無くても開閉できる。読み上げでは、開いているかが伝わる（ブラウザの標準）。
- **Q-002**: React は `<details>` の `open` を指定しない（ブラウザに任せる）。一覧の中で条件を変えて移っても（React Router のサイト内の移動）、同じ画面の部品が残るので、開いた欄は開いたまま。ほかの画面から来たとき・読み直したときは、新しく作るので閉じている。
- **地図と近い10件のボタン**は、JavaScript が要るので、画面が動き出すまで `disabled` で出す（既にある `useHydrated`）（JavaScript が無ければ押せないまま。動き出した後に押せる）。地図の欄の開閉は React の状態で持ち（地図を読み込む合図に使う）、同じく一覧の中の移動で保たれる。
- **ブラウザの「戻る」「進む」**で一覧の中を移ったときも、開閉はそのまま（部品が残るため）。一覧の外から「戻る」で来たときは閉じている。
- 画面が動き出す前に `<details>` を開くと、**開発用のビルドだけ**、React が `open` の属性の食い違いを警告する（レビューで Chromium と React 19.3 で確かめた。開閉の状態は残り、本番用のビルドでは何も出ない）。E2E と撮影は本番用のビルド（`vite preview`）なので当たらない。開発のサーバーでコンソールのエラーを見るテストは作らない。
- **店名の入力欄**は制御しない（`defaultValue`）。サイト内の移動では値が戻らないので、検索のフォームの `key` を今の店名の語にし、語が変わったら作り直す（「検索解除」で欄が空になる。E2E で確かめる）。

### R-04 近い10件（FR-021〜FR-024、S-01・S-02、D-030）

- 現在地は `navigator.geolocation.getCurrentPosition`（`enableHighAccuracy: false`・`timeout: 10000`〈10 秒〉・`maximumAge: 60000`）。取っている間はボタンを `aria-busy` にして、二重に押せないようにする。
- 距離は、地球を半径 6378.137km の球とした大円の距離（haversine）。`app/lib/nearby.ts`（純粋な関数。単体テスト）: `distanceKm(a, b)` と、表示中の結果のうち有効な座標のある店から近い順に 10 件（距離が同じなら表示順）を選ぶ `selectNearest(shops, position, 10)`。
- 取れたら、現在地を一覧の部品のメモリ（`useRef`）にだけ置き、履歴を1つ足す。部品は、`location.state` に印があり、メモリに現在地があるときだけ、近い10件を出す。座標は `history.state`・URL・ブラウザの保存に入れない。
  - 書き方: `navigate({ pathname: location.pathname, search: location.search }, { state: { nearby: true }, defaultShouldRevalidate: false })`。`navigate(".")` は検索のクエリを落とすので使わない（レビューの実験）。
  - 同じ URL への移動は、既定ではすべての経路（root を含む）の loader を呼び直す。呼び出し側の `defaultShouldRevalidate: false`（React Router 8.5 で安定）で、root と一覧のどちらも呼ばない（どの経路も外れるので、`.data` の要求そのものが出ない）。一覧の `shouldRevalidate` は、ほかの決まり（下の R-09）に当たらなければ `defaultShouldRevalidate` をそのまま返す。
  - ブラウザの「戻る」「進む」（同じ URL の間の移動）では、呼び出し側の指定が効かない。一覧の `shouldRevalidate` は「URL（パスとクエリ）が同じで、送信〈`formMethod`〉が無い」ときに `false` を返し、一覧の loader は呼ばない。root の loader は呼び直す（セッションの読み取りだけで軽い。F3 の root の決まりを変えない）。
  - E2E で、近い10件を押したときに `.data` の要求が0件、「戻る」で一覧の loader を含む要求が無い（要求の `_routes` に一覧が無い）ことを数える。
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
  - 画面に入るまで作らないことが費用の要（全 185 店で最初に作ると、月 500 PV で約 9 万件になり、無料枠〈10,000〉を超える）。E2E で、一覧を開いた直後（スクロールの前）に作った要素の数（`__e2eGoogle.placeElements`）が、画面の大きさで見える枚数と手前の分（スマホ 4、パソコン 12）以下であることを確かめる。
  - `gmp-place-media` に `lightbox-preferred` を付けない（S-04）。
  - 明暗は、要素の既定（`color-scheme: light dark`。OS の設定に従う）のまま。サイトの配色（C-008）と同じく OS で切り替わる。帰属の色は既定のまま（規約の色）。
- **代替の画像**: 設定（キー）が無いとき、読み込みの失敗、要素の `gmp-error` のときは、同じ枠に、薄い地の上にアイコン（lucide）を置いた代替の画像（`role="img"`、説明は辞書の `izakayas.photo_alt`。現行の alt「izakaya」の訳語。D-007）を出し、一覧とマイページのカードでは詳細へのリンクにする（S-04。詳細の画面では同じ画面なのでリンクにしない）。店名・タグ・ハートはそのまま使える。
- 写真と URL は、D1 にもブラウザの保存にも置かない（部品が自分で取って出す）。
- 詳細とマイページも同じ部品を使う。
- **リスク（pre-GA）**: Place Details Compact の要素とその子の要素は、pre-GA（Experimental）として扱う（2026-11-14 の試算 `docs/poc/2026-11-14-cost-estimate.md` と、2026-12-07 のレビューで読んだ文書）。pre-GA は、予告なく変わることがあり、SLA の外。備え:
  - 部品が表示できないときは代替の画像に替わる（ページは動く）。部品の要素名や属性が変わって表示が崩れたら、F4 の後の小さな修正で直す（急ぐときは、設定から `MAPS_BROWSER_KEY` を外せば、写真は全部が代替の画像になる。地図も出なくなる）。
  - 部品が GA になる前に廃止されたときは、写真を出さない形（店名とタグだけのカード）に戻すかを、その時点で Nao が決める（写真の保存とキャッシュは規約で使えないので、自前の写真には戻せない）。

### R-07 Maps JavaScript API の読み込み口（C-006、FR-026）

- 読み込みは `app/lib/google/maps-loader.ts` の1か所だけ（`loadGoogleLibraries(config, ["places"])` のような関数。読み込みの `Promise` を1つだけ持ち、同じページで2回読み込まない）。Google の文書の推奨（動的なライブラリの読み込み〈`importLibrary`〉と、`loading=async`）に従い、`<script>` を1回だけ足す。URL の引数は `key`・`v=weekly`・`language`（表示言語 `ja`・`en`）・`region=JP`・`loading=async`（contracts/google.md で固定する）。
  - 版の経路は `weekly`（Google の推奨。`quarterly` は新しい部品が遅れて入る）。実装のときに、Places UI Kit の文書が Place Details Compact を `weekly` で使えると書いていることを確かめる。`alpha`・`beta` の経路が要るなら、自分で決めずに止めて報告する（S を出し直す）。
- **依存は足さない**（`@googlemaps/js-api-loader` も `@types/google.maps` も使わない）。使う型（`importLibrary`・`Map`・`AdvancedMarkerElement` の一部）は、自前の小さな宣言（`app/lib/google/maps-types.ts`）に置く。理由: 使う所が少なく、Google の週ごとの版に型を追わせるより、使う所だけを宣言するほうが軽い。
- **言語の切り替え**: Maps JavaScript API は、読み込んだ後に言語を変えられない（文書に変える方法が無い）。Maps を読み込んだページで JP/EN を押したときは、サイト内の移動でなく、ページを読み込み直す（`app/components/locale-link.tsx` の `LocaleSwitcher` で、`window.google?.maps` があれば `reloadDocument`）。写真の部品と地図の文言も、新しい言語になる。
  - 読み込み直すので、開いていた欄（店名検索・タグ・地図）は閉じ、近い10件はふつうの一覧に戻る（条件の URL は残る）。Maps を読み込んでいないとき（キーの無い手元の環境など）は、サイト内の移動のままで、欄は開いたまま。contracts/screens.md に書く。
- E2E のビルドでは、この部品を差し替える（R-15）。

### R-08 店の詳細（FR-009〜FR-011、C-004・C-005、D-X02）

- `/izakayas/:id`（`app/routes/izakaya.tsx`）。`id` は `^[1-9][0-9]{0,8}$` だけを受ける（`favorites`・数でない値・先頭の 0・`1-x` は 404。S-09）。1回の `batch()` で、載せている店（`hidden = 0 AND place_id IS NOT NULL`）とそのタグを読む。無ければ、載せていない店でも、F1 の 404 のエラーページ（同じ応答。FR-009）。
- ボタンの URL（`app/lib/izakaya-links.ts`。純粋な関数。単体テスト）。どれも `target="_blank"`・`rel="noopener noreferrer"`。
  - 「Google Mapで見る」: `https://www.google.com/maps/search/?api=1&query=<自前の店名>&query_place_id=<place_id>`（Google マップの URL の決まり。place_id があれば、その店を開く。C-004）。
  - 「行き方を調べる」: `https://www.google.com/maps/dir/?api=1&destination=<自前の店名>&destination_place_id=<place_id>`（出発は利用者の現在地。座標を使わない。C-005）。
  - 「YouTubeで検索」: `https://www.youtube.com/results?search_query=<「西成 」+ 自前の店名>`（現行と同じ形。値は `encodeURIComponent`）。
- 紹介文が無い店（`NULL` か、前後の空白を除いて空）は、紹介文の要素を出さない（FR-011）。紹介文は文字のまま出す（改行は表示で保つ。HTML として解釈しない）。

### R-09 お気に入りの登録と解除（FR-012〜FR-015、D-013、R08・R09）

- 経路: `favorites`（`app/routes/favorites.tsx`）と `favorites/:id`（`app/routes/favorite.tsx`）。どちらも**画面の経路**（loader・action・何も描かない部品）にする。
  - loader は、いつも 404 を投げる（`app/routes/e2e-login.ts` と同じ形）。GET・HEAD は、文書の要求なら F1 の 404 のエラーページ（表示中の言語）、`.data` の要求なら 404 になる。
  - 部品は `null` を返す（描かれることは無い。画面の経路にするためだけに置く）。
  - action は、`favorites` が `POST` だけ、`favorites/:id` が `POST`・`DELETE` だけを受け、ほかの方法は 404 を投げる。`POST /favorites/:id` は JavaScript が無いときのフォームの送信で、解除の意味（現行の `_method` と同じ扱い）。
  - 画面の経路にする理由: action だけの経路（リソースの経路）は、GET に React Router が 400（JSON。「loader が無い」）を返し、`entry.server.tsx` の 405 → 404 の読み替えも通らない。投げた 404 は本文の無い 404 になり、エラーページが出ない（F3 のレビューの実験と、今回のレビューの再現。契約 C-013 の「受けない方法は 404」に合わない）。
  - テスト: `GET /favorites`・`GET /favorites/1` が 404 の HTML（エラーページ）、`GET /favorites.data` が 404、`PUT` などが 404。
- 要ログイン: `requireUser(context, request, "/izakayas?locale=<言語>")`。未ログインは何も変えずに `/login` へ誘導（戻り先は一覧。FR-015）。他のオリジンからは、入口の CSRF の確かめで 403（F3）。
- **登録**（`app/lib/favorites.server.ts`。1回の `batch()`）:
  1. `INSERT INTO favorites (user_id, izakaya_id, created_at) SELECT ?1, id, ?2 FROM izakayas WHERE id = ?3 AND hidden = 0 AND place_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM favorites WHERE user_id = ?1 AND izakaya_id = ?3) ON CONFLICT (user_id, izakaya_id) DO NOTHING`
  2. `SELECT f.id FROM favorites f JOIN izakayas i ON i.id = f.izakaya_id WHERE f.user_id = ?1 AND f.izakaya_id = ?3 AND i.hidden = 0 AND i.place_id IS NOT NULL`
  - 持ち主はログイン中のユーザー（要求の値で指定させない）。同じ組は一意制約（F2）と `ON CONFLICT DO NOTHING` で1件に限り、続けて押しても同時に届いても、エラーにしない（冪等。D-013）。存在しない店・載せていない店では行を作らず、2 が空なので 404。
  - `NOT EXISTS` は、既にあるときに番号の記録（`sqlite_sequence`）を進めないため（`ON CONFLICT DO NOTHING` だけでは、重なるたびに番号が1つ進む。レビューの実験で、重なりを3回入れると次の行の番号が 5 になった）。F3 のユーザーの作成と同じ形。同時の要求で `NOT EXISTS` をすり抜けた分は `ON CONFLICT` が受ける。結合テストで、重ねて登録しても番号の記録が進まないことを確かめる。
  - `INSERT … SELECT … ON CONFLICT` は、SELECT に WHERE が無いと構文エラーになる（SQLite の決まり）。この文は WHERE があるので当たらない。
  - `izakaya_id` は、現行どおりクエリから読む（`^[1-9][0-9]{0,8}$` だけ。ほかは 404。S-09）。
- **解除**: `DELETE FROM favorites WHERE id = ?1 AND user_id = ?2 RETURNING izakaya_id`（1文。本人の行だけ。載せていない店のお気に入りも消せる）。消えた行が無ければ、「Favorite not found」の知らせ（`favorites_not_found`、種類は `alert`）。
- **応答**:
  - JavaScript があるとき（ハートは `useFetcher` で送り、本文に `inline=1` を付ける。F3 の名前の編集と同じ）: 登録は 200 `{ favoriteId }`、解除は 200 `{ favoriteId: null }`、見つからない解除は 404 `{ favoriteId: null, notFound: true }`（ブラウザ側の知らせを出す）、存在しない店の登録は 404 `{ favoriteId: null }`。404 は投げずに `return data({ … }, { status: 404 })` で返す（fetcher には種類 `data`・状態 404 で届く。レビューで `router.js` を読んで確かめた）。ハートは、応答のサーバーの今の状態に合わせる（ほかのタブで変えていても、ずれたままにしない）。送っている間はボタンを `disabled` にする。
  - JavaScript が無いとき（ふつうのフォームの送信）: 303 で `/izakayas?locale=<言語>`（現行の HTML の応答と同じ移り先）。見つからない解除は、Cookie のフラッシュ（`alert`・`favorites_not_found`）を付ける。存在しない店の登録は 404 を投げる（F1 の 404 のエラーページ）。
- **読み直しを抑える**: お気に入りの送信の後は、一覧の loader と root の loader を呼び直さない（それぞれの `shouldRevalidate` が、`formAction` が `/favorites` で始まるときに `false`。ハートの表示は応答で決まるので要らない。要求1回分の CPU と D1 を省く）。ほかの場合は `defaultShouldRevalidate` を返す（action が 400 以上を返したときは、React Router が既定で呼び直さない）。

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

- `Analytics` が送る `page_location` を、許可したクエリだけに絞る（`app/lib/analytics-location.ts`。純粋な関数。単体テスト）。許可するのは FR-028 のとおり `locale`・`q[name_cont]`・`q[tags_id_all][]` の3つだけで、順は元のまま。ほかの値（`lat`・`lng`・`q[s]`、F3 の `/login` の `return_to` など）は送らない（`return_to` は計測に要らない。spec と合わせる）。
- 計測に URL を渡すのは、この関数を通した値だけ。gtag の `config` は `send_page_view: false` のままで、最初の `page_view` も自前で送る（F1 の `app/components/analytics.tsx` の決まりのまま）ので、絞っていない URL が送られる口は無い。
- 入口の 302（R-13）があるので、`lat`・`lng` は画面に届かないが、二重に守る。

### R-13 `lat`・`lng` の付いた URL の入口での扱い（S-01、C-015）

- `workers/handler.ts` の `handleRequest` のいちばん初め（HTTPS への転送より前）に、`stripLocationParams`（`workers/legacy-location.ts`）を足す: 方法が GET・HEAD で、実際に中継する `/__/auth/` の要求でなく（Firebase の設定があり `isAuthProxyRequest` が真の要求。入口の 2 番と同じ判定。クエリに Google の認可の値が入るので、そのまま中継に渡す）（2026-12-07、T071 で、中継しない `/__/auth/` の要求も外すように直した）、クエリに `lat` か `lng` のキーがあれば、その2つ（すべての値）だけを外した URL へ 302。**どのパスでも**当てる（S-01。経路の照合が末尾の `/` を許すので、パスで絞ると抜けが出る）。セキュリティヘッダーを付け、**要求のログの行を出さない**（失敗のログも出さない。`console` を呼ばない）。
- 移り先は、要求と**同じスキームとホスト**（HTTPS には変えない）。HTTP の要求なら、移った先の要求が次の段（F3 の 1 番の HTTPS への転送）で HTTPS に移る（手元のホスト〈`localhost`・`127.0.0.1`〉は `workers/security-headers.ts` の決まりで HTTP のまま。`vite preview` の E2E が壊れない）。座標の無い2回目の要求は、ふつうにログの行が出る。
- GET・HEAD 以外の方法は扱わない（現行も新しい実装も、`lat`・`lng` を付けて送るフォームは無い）。
- 単体テスト: `/izakayas?lat=…`、`/izakayas/?lat=…`、`/Izakayas?lng=…`（どれも 302）、`/izakayas.data?lat=…`、ほかのパス、中継する `/__/auth/…?lat=…`（扱わない）と中継しない `/__/auth/…?lat=…`（外す）、`http://localhost:…`（HTTP のまま）、ほかのキーと順が残ること、`console` が呼ばれないこと。
- architecture.md 3 節の入口の順序に「0. URL の `lat`・`lng` を外す（どのパスでも。実際に中継する `/__/auth/` の要求を除く）」を足す。

### R-14 ログ（FR-023、architecture.md 8 節）

- 新しいログの項目は無い。要求のログはパスだけ（クエリを出さない）。一覧の店名の語・タグは、クエリにあるのでログに出ない（Workers Logs の付加情報の URL には残るが、検索語とタグは出してよい値〈憲法 III の禁止に当たらない〉）。
- 現在地の座標は、サーバーに届かない（S-01）。届く唯一の形（`lat`・`lng` の付いた URL）は、ログの行を出さない（R-13）。
- お気に入りの登録・解除はログの行を足さない（失敗は F1 の `type: "error"`。D1 の失敗は、値を含みうるので `buildDetaillessErrorLog` の形）。

### R-15 E2E の差し替えとビルドの検査（FR-032・FR-033、憲法 VI）

- **Google の差し替え**: `vite.config.ts` の E2E の alias に、`~/lib/google/maps-loader` → `app/lib/google/maps-loader.e2e.ts` を足す（F3 の Firebase と同じやり方。読み込みの書き方は1つだけ）。偽の読み込み口は、Google に通信せず、偽の `Map`・`AdvancedMarkerElement`・写真の部品の要素（`gmp-place-details-compact` などの名前で、中に place_id を書いた箱を出し、`gmp-load` を出す）を用意し、`window.__e2eGoogle` に数を記録する（読み込みの回数、地図を作った回数、立てたピン〈番号・名前・座標〉、作った写真の要素の数）。ピンは押せる（`gmp-click` を出す）。`localStorage` の `e2e.google` が `fail` なら読み込みを失敗させる（失敗の表示を確かめる）。
- **位置情報**: Playwright の `context.setGeolocation` と `grantPermissions`（許すとき）、許さないとき、`addInitScript` で `navigator.geolocation` を消す（使えないとき）。
- **e2e の設定**: `wrangler.jsonc` の `env.e2e.vars` に `MAPS_BROWSER_KEY`（`e2e-dummy-maps-key`）と `MAPS_MAP_ID`（`e2e-dummy-map-id`）。`test/node/wrangler-config.test.ts` に、e2e の2つが合成の値であることを足す（どの環境の `vars` にも `AIza` の形が無いことは既にある）。
- **ビルドの検査**: 偽の読み込み口の目印の値（`E2E_FAKE_GOOGLE_MAPS`。偽の部品と検査の2か所に文字のまま置く）が、staging・本番・手元のビルドに無いこと、E2E のビルドにあること（`--expect-present`）を、`scripts/check-build-artifacts.ts` で確かめる（そのテストも足す）。F3 の目印と同じく、`.map` を含むすべての文字のファイルで探す（目印は E2E のビルドだけのファイルにしかないので、共有のコードのコメントには書かない）。
- E2E では、Google の地図と部品への通信は起きない（偽物は通信しない）。念のため、Playwright で `maps.googleapis.com` への要求を止め、起きたら失敗にする。

### R-16 合成データの足し（FR-032、architecture.md 14 節）

E2E の近い10件（11 店以上の有効な座標が要る）、店名検索（`%`・`_`・`\`、英字の大文字と小文字、全角英字）、マイページ（載せていない店のお気に入り、並び順）を確かめるため、`scripts/seed/synthetic.ts` に足す（合成の値だけ。番号は今の最大の続き）。

- 有効な座標のある、載せている店を 10 店ほど（西成の範囲の合成の座標。店名に `100%`・`a_b`・`c\d`・`Bar ABC`・`ＡＢＣ` などを含める）。タグの組も足す。
- 合成のユーザー1のお気に入りに、非表示の店と place_id の無い店を足し、作成日時を並び順の確かめに使える値にする。
- F2 の移行のテストは、`SYNTHETIC_DATASET` の次の番号と件数を直に書いている。そのため `SYNTHETIC_DATASET` は変えず、手元の D1 に入れる合成データ（`SYNTHETIC_SEED_DATASET`）だけに足す（data-model.md の 8。tasks のレビューで直した）。手元の D1 の件数を見ているテスト（`test/db/seed.test.ts`）と、F3 の E2E で件数を見ている所を直す。
- **E2E は合成データのお気に入りを変えない**。E2E は並べて動き（`fullyParallel`）、同じ D1 を使う。ハートで登録・解除をするテストは、テストごとに一意の `googleSub` で新しい人としてテスト用ログインする（F3 の `specs/003-auth-mypage/contracts/test-login.md` の決まりと同じ）。合成のユーザー1（旧ユーザー）は、マイページの並びと載せていない店を確かめるために読むだけにする。

### R-17 Workers Free の上限と CPU の見積もり（T7、S-08、憲法 Technology & Platform Constraints）

**実験**（2026-12-07、このコンテナの Node 22、本番用の React 19.3。合成の 185 店のカード〈見出しのリンク・写真の枠・タグ・ハートのフォーム〉を描く）。初めの実験はタグ 20 個・組 約 500 で、描画だけを計った。独立したレビューが、タグ 30 個・組 約 600（`legacy/db-survey.md` のとおり）にし、loader の値の書き出し（single fetch の turbo-stream）と組み立てを含めて計り直した:

| 状態 | 初めの実験（描画だけ） | レビューの実験（描画・値の書き出し・組み立て） |
| --- | --- | --- |
| 暖まった状態 | 中央値 1.5ms、遅い1割 3.0ms | 中央値 4〜6ms、遅い1割で最大 約 8.7ms |
| 冷えた状態（最初の1回） | 10.5ms | 22〜44ms |
| loader の値の書き出し | JSON で 0.1ms（約 29KB） | turbo-stream で、暖まった状態 1.3〜2.6ms、冷えた状態 7〜11ms（約 48KB） |

- HTML は約 154KB（圧縮の前）。開発用の React では描画の中央値が 6.3ms だった（本番のビルドは本番用）。
- Node での値なので、workerd での絶対値はずれる。それでも、**暖まった状態で 10ms への余裕は小さく、冷えた状態の最初の一覧は上限を超えうる**。月 500 PV では、isolate が冷えていることが多い。
- 減らすこと（どの案でも行う）: loader の値を小さくする（R-02。タグの名前は1回だけ、店にはタグの番号だけ。約 600 個の名前が入らない）。描画で、タグの名前は番号から引く。
- 詳細・マイページは描くものが少なく、1〜2ms の見込み。お気に入りの登録・解除は、描画が無く 1ms 未満。近い10件はサーバーを使わない（S-01）。
- D1: 一覧の1回で、読む行は約 1,000（店 約 190、店とタグの組 約 600、タグ 30、お気に入り）。Free の1日 500 万行に対して、1日 5,000 回まで余裕がある。D1 への往復は1回（`batch()`）。
- Prisma を要求の中で使わない（S-05）ので、Worker の大きさは F3 と変わらない（約 0.2MB）。
- **Nao に知らせること**: S-08（Free のまま staging で測るか、今有料プランに入るか、一覧の作りを変えるか）。おすすめは、Free のまま staging で測り、合否の基準（1102 のエラーが0件、CPU 時間の中央値 5ms 以下）で、本番の前に決めること。

### R-18 Google の費用の見積もり（憲法 IV、`docs/poc/2026-11-14-cost-estimate.md` v0.2）

月 500 PV（Nao の見込み）。画面の割合は試算 v0.2 の仮定（一覧 40%、詳細 30%、マイページ 5%）。

| SKU | 1回の数え方 | 月の件数の見込み | 月の無料枠 | 費用 |
| --- | --- | --- | --- | --- |
| Places UI Kit Query | 写真の部品を1つ作るごと（画面に入ったときだけ。R-06） | 一覧 200 PV × 12 枚 + 詳細 150 × 1 + マイページ 25 × 4 ≒ 2,650 | 10,000 | $0 |
| Dynamic Maps | 地図を1つ作るごと（開いたときだけ。開き直し・一覧の中の移動では作らない。R-05） | 一覧の 1〜2 割で開く ≒ 20〜40 | 10,000 | $0 |
| Place Details Essentials（座標の取り直し。F2） | 変わらない | 約 200 | 10,000 | $0 |

- 見積もりは、写真の部品を画面に入った枚数だけ作る前提（R-06）。一覧を開いたときに全 185 店で作ると、月 500 PV で約 9 万件になり、無料枠を超える。遅れて作ることは契約（contracts/google.md）に書き、E2E で最初の表示の枚数を確かめる。
- Places UI Kit Query は、1分に 6,000 件まで（プロジェクトごと）。1ページで多くても 185 件なので当たらない。
- 写真の部品の中に、地図は作らないので、写真だけの画面で Dynamic Maps は数えない見込み（文書では確定できなかった。マージの後に、Google Cloud のコンソールの件数で確かめる。quickstart の 7）。
- 日次の上限は設けない（2026-11-14 の決定。S-07）。

### R-19 テストの作り（FR-032、憲法 VI）

| 種類 | 置き場 | 中身 |
| --- | --- | --- |
| 単体（workerd の Vitest） | `test/izakaya-search.test.ts`・`test/nearby.test.ts`・`test/izakaya-links.test.ts`・`test/analytics-location.test.ts`・`test/legacy-location.test.ts` | パラメータの読み取り（許可したものだけ、店名の空白・長さ、タグの空の値は除く・合わない値で0件・重ね・50 個を超えたら0件、番号の形〈S-09〉）、LIKE のエスケープ、タグの足し外しと解除の URL（もう一方の条件と言語を保つ。Q-001）、距離と近い10件（条件と座標の無い店・期限切れ・10件に満たない・同じ距離）、詳細のボタンの URL、地図に渡す値、計測の URL（3つだけ。`return_to` も送らない）、入口の 302（どのパスでも、末尾の `/`・大文字、`/__/auth/` は扱わない、`localhost` は HTTP のまま）とログの行を出さないこと |
| 結合（workerd のローカルの D1） | `test/db/izakaya-list.test.ts`・`test/db/izakaya-detail.test.ts`・`test/db/favorites.test.ts`・`test/db/profile-favorites.test.ts` | 一覧（載せない店を除く、表示順、店名の部分一致、`%`・`_`・`\`、Q-009 の大文字・小文字、タグの AND、組み合わせ、存在しないタグ）、詳細（載せていない店は無い）、お気に入りの登録（1件に限る、重ねても番号の記録が進まない、同時の要求、載せていない店で作らない、持ち主）と解除（本人だけ、他人の番号で消えない、載せていない店も消せる）、マイページ（本人だけ、新しい順、載せていない店を出さない） |
| 経路（workerd） | `test/favorites-route.test.ts`・`test/izakayas-route.test.ts` | 未ログインの 302 と行が変わらないこと、`GET /favorites`・`GET /favorites/1` が 404 のエラーページ（HTML）・`.data` が 404、受けない方法の 404、JavaScript の有無の応答（JavaScript があるときの 404 はデータで返る）、`shouldRevalidate`（お気に入りの送信・同じ URL の「戻る」で `false`、ほかは既定の値）、詳細の 404 |
| Node の Vitest | `test/node/wrangler-config.test.ts`・`scripts/test/check-build-artifacts.test.ts` | e2e の Maps の合成の値、偽の読み込み口の目印の検査 |
| E2E（Playwright） | `e2e/izakayas.spec.ts`・`e2e/izakaya-detail.spec.ts`・`e2e/favorites.spec.ts`・`e2e/nearby.spec.ts`・`e2e/map.spec.ts`、`e2e/profile.spec.ts` に足す | US1〜US6 の主な受け入れシナリオごとに1つ以上（日本語と英語、合成データ、偽の Google、テスト用ログイン、位置情報の差し替え）。要求の URL に座標が無いこと、近い10件で `.data` の要求が出ないこと、地図の読み込みが開くまで起きず開き直しで増えないこと、写真の要素が画面に入るまで作られず最初の表示で上限以下であること、「検索解除」で入力欄が空になること。ハートのテストは、テストごとに新しい人でログインする（R-16） |

- ドメインロジックのテスト（単体と結合）を、tasks で実装の前に置く。D1 はモックにしない。
- 撮影（関門2）は `e2e/screenshots.spec.ts` に、一覧（検索・タグ・地図を開いた状態）・詳細・ハート・マイページのお気に入りを、ライト／ダーク × 日本語／英語で足す（偽の Google の姿で撮る）。

### R-20 依存

- 足さない。Maps の読み込みと型は自前（R-07）。アイコンは既にある lucide（ハート・代替の画像）。
- 地図・部品・位置情報は、ブラウザの標準と Google が配るものだけ。

### R-21 `docs/architecture.md` と差分台帳への写し

実装の中で、同じ PR で直す（architecture.md は v0.5 にする）。

- 1 節: 外部サービスに Places UI Kit（pre-GA。R-06 のリスク）を足す。
- 2 節: 新しいファイル（`app/routes/izakayas.tsx`・`izakaya.tsx`・`favorites.tsx`・`favorite.tsx`、`app/lib/izakaya-search.ts`・`izakaya-list.server.ts`・`izakaya-links.ts`・`nearby.ts`・`favorites.server.ts`・`analytics-location.ts`、`app/lib/google/`、`app/components/place-photo.tsx` など、`workers/legacy-location.ts`）。
- 3 節: 入口の 0 番（R-13。どのパスでも `lat`・`lng` を外す。`/__/auth/` を除く。同じスキームに移す）。「ログインしていない訪問者には D1 に問い合わせない」を「セッションの読み取りは問い合わせない。F4 の一覧・詳細は、誰にでも D1 の読み取りが1回（`batch()`）」に直す。
- 4 節: R05〜R09 の新しい扱い。
- 5 節: 店のカード、ハート、写真の部品と代替の画像、地図の欄、ブラウザ側の知らせに位置情報とお気に入りを足す。
- 6 節: 店名・タグ名・紹介文は日本語のまま `lang="ja"`（Q-006）。Maps を読み込んだページの言語の切り替えは読み込み直す。
- 7 節: Maps のキーの守り（S-07。日次の上限は設けない）。9 節: `MAPS_BROWSER_KEY`・`MAPS_MAP_ID` のテーブル。
- 8 節: `lat`・`lng` の付いた要求はログの行を出さない（入口の 0 番）。10 節: `page_location` の絞り込み（R-12。`locale`・`q[name_cont]`・`q[tags_id_all][]` だけ。F3 の `return_to` も送らなくなる）。11 節: Google の差し替えとビルドの検査（R-15）。14 節: F4 も要求の中で Prisma を使わない（S-05）、お気に入りの書き込みの文。
- 13 節: お気に入りの経路は要ログイン（`requireUser`）で、loader が 404 を投げる画面の経路（R-09）。
- 差分台帳（承認の後）: C-015（S-01）、C-003（S-03・S-04）、D-031（S-06）、C-021（S-09）。S-08 は台帳に当たらない（決まったことを STATUS.md の決定の記録に書く）。

## Open Questions

無し（spec の「plan で決める」は、上の S と R で決めた）。マージの後に staging で確かめること（本物の部品の中に店名が出ないこと、地図の課金の数え方、Workers Logs に現行の形の URL が残らないこと、CPU 時間と S-08 の合否）は quickstart の 7。

## レビューで直したこと（2026-12-07）

Opus のサブエージェントの独立したレビュー（コミット eda826b に対して。高 2・中 7・低 12）を受けて、次のように直した。

| # | 重さ | 指摘 | 直したところ |
| --- | --- | --- | --- |
| 1 | 高 | お気に入りの経路が action だけ（リソースの経路）で、GET が 400 の JSON になり、404 のエラーページにならない | R-09: loader が 404 を投げ、部品が `null` の画面の経路にした。JavaScript があるときの 404 は `data()` で返す。テストを足した。contracts/http.md、plan.md の構成 |
| 2 | 高 | CPU の見積もりが、値の書き出しを含まず、タグの数も少ない | R-17 を計り直しの値に直し、R-02 で loader の値を減らした。S-08（Free の上限）を足し、合否の基準を書いた。plan.md の Nao に知らせること |
| 3 | 中 | 近い10件の `navigate` の書き方では、クエリが落ち、root も呼び直す | R-04: `navigate({ pathname, search }, { state, defaultShouldRevalidate: false })`。「戻る」の扱いと、`.data` の要求を数える E2E。contracts/http.md |
| 4 | 中 | 入口の 0 番が、末尾の `/` などで抜け、手元の HTTP を HTTPS に変えてしまう | R-13: どのパスでも（`/__/auth/` を除く）、同じスキームに移す。テストの場合を足した。S-01 に書き足した |
| 5 | 中 | お気に入りの登録で、重なると番号の記録が進む | R-09・data-model.md: `NOT EXISTS` を足した（F3 と同じ形）。テストを足した |
| 6 | 中 | ハートの E2E が、共有の合成データを書き換える | R-16: テストごとに新しい人でログインする |
| 7 | 中 | タグは 30 個（20 個でない）。数でない値の扱いに根拠が無い | R-01: 50 個を超えたら0件、合わない値は0件（条件を広げない）。S-09 を足した |
| 8 | 中 | マイページのお気に入りのカードが変わるのに、記録が無い | S-04 にマイページのカードと「戻る」の位置を足した。contracts/screens.md |
| 9 | 中 | Places UI Kit が pre-GA であることへの備え、読み込み方の固定、有効化とキーの制限の手順が無い | R-06 のリスク、R-07 の版の経路、contracts/google.md、quickstart の 7 |
| 10 | 低 | 計測の URL の許可に `return_to` があり、FR-028 と食い違う | R-12: FR-028 のとおり3つだけにした |
| 11 | 低 | 番号を数字だけの形で読むのは、現行と違う | S-09 に入れた（C-021） |
| 12 | 低 | 原子性の途中の失敗のテストが当たらない理由が無い | plan.md の Constitution Check II |
| 13 | 低 | 偽の Google の目印の検査の範囲が F3 と違う | R-15・contracts/google.md: `.map` も探す |
| 14 | 低 | `<details>` を水和の前に開くと、開発用のビルドだけ警告が出る | R-03 |
| 15 | 低 | 「検索解除」で入力欄の文字が残りうる | R-03: フォームの `key` を語にする。E2E |
| 16 | 低 | 写真の拡大（lightbox）を出さないことが契約に無い | S-04・R-06・contracts/google.md |
| 17 | 低 | 手元の開発で Map ID が無い | contracts/google.md・quickstart の 1: 手元は `DEMO_MAP_ID` |
| 18 | 低 | 言語を切り替えたときの Google の表示の言語 | R-07・contracts/screens.md: 読み込み直し、欄は閉じる |
| 19 | 低 | architecture.md の更新の一覧に節が足りない | R-21: 1 節・13 節を足し、3 節・8 節・10 節を詳しくした |
| 20 | 低 | UI Kit の費用は、部品をいくつ作るかで大きく変わる | R-06・R-18・contracts/google.md: 遅れて作ることと、最初の表示の枚数を E2E で確かめる |
| 21 | 低 | 「Google のページに最終更新日の表示は無かった」は事実と違う | この文書の初めの一文を消した |

