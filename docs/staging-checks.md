# マージの後の確認の記録（staging）

各機能をマージした後に、staging で行った確認の結果を書く（憲法「Development Workflow & Quality Gates」）。実機と本物の API での確認（技術検証 d・e・f など）と、Workers の制約の実測（CPU 時間など）が対象。P5 の統合検証で、ここに記録がそろっているかを見る。

- **書かないもの**: 移行データと staging の実データの値（名前、メールアドレス、旅程表名など）。実データでの確認は、件数と合否だけを書く（憲法 III）。画面の撮影は合成データで行う。
- **進め方**: Nao が Actions で「Deploy staging」を main で実行する（実機の試作をまとめて確かめるときは、main を取り込んだ試作のブランチ `poc/staging` で実行する。2026-12-05 の F1 がそう）。Claude が確かめる点を出し、Nao が実機で確かめて結果を伝える。Claude がここに書く。
- **不具合が見つかったら**: spec を作らない小さな修正の PR で直し、PR に元の機能の ID を書く。新しい振る舞いや範囲の変更は、ROADMAP.md に新しい行（F7 以降）を足す。
- このファイルは flow-forward の対象外で、書き足していく。

## F1 基盤と静的ページ

**2026-12-05**（Nao が確かめ、Claude が記録）。出したもの: `poc/staging` の `2644879`（main の F1 `57e13bc` に、試作 T12・T13 を足したもの。F1 の画面と入口の処理は main と同じ）。確かめた点は `specs/001-foundation/quickstart.md` の5。

| 番号 | 確かめたこと | 結果 |
| --- | --- | --- |
| 1 | F1 の画面が手元と同じに出る（日本語と英語、ライトとダーク） | 合格 |
| 2 | 応答に4つのセキュリティヘッダーと `X-Robots-Tag: noindex, nofollow` が付く。画面と画像（`/images/ogp.png`）を http で開くと https に移る | 合格 |
| 3 | 計測のスクリプトを読み込んでいない（ページのソースに `googletagmanager` が無い） | 合格 |
| 4 | Workers Logs: Worker の1行は許可した項目だけで、クエリ・Cookie が無い。Cloudflare の自動の要求のログ（invocation logs）が無い | 合格 |
| 4（付加情報） | その1行の付加情報（Cloudflare が足す項目）に、要求の URL（クエリ）が無い | **不合格**。`/?locale=en&x=1` で開くと、付加情報の `$workers.event.request` に `url`（クエリを含む）と `search`（クエリを項目に分けたもの）が入っていた。invocation logs を切っても、`console.log` で出した行には要求の URL が付く |
| 5 | CPU 時間が 10ms 以内（Workers の metrics） | 合格 |

- Worker の1行の項目は `type`・`method`・`path`・`locale`・`colo`・`country`・`status`・`ms` だけだった（`docs/architecture.md` 8 節のとおり）。付加情報には、ほかに `$workers` の Worker の名前と版・イベントの種類などと、`$metadata` の要求や追跡の ID などが付く（値はここに書かない）。
- `ms` は 0 だった。Workers の時計は I/O（外部への呼び出しや D1）の間しか進まないので、I/O の無い F1 の画面では 0 になる。処理の重さは CPU 時間（metrics）で見る。
- **C-015（F4）への影響**: 「呼び出しのログを止める」案では、URL に載せた座標がログに残る。F1 の research.md（S-07 の C-015 の項）で決めてあったとおり、F4 は「座標を URL に載せない」方式にする（`docs/architecture.md` 8 節、差分台帳 C-015）。F1 の不具合ではない。F1 の URL のクエリは `locale` だけなので、今は困らない。
- **F3 への申し送り**: `/__/auth/*` の中継（試作）は Worker の行を出さないので、中継の URL は残らない見込み。F3 で `/__/auth/*` の URL をログに残してよいかを決めるとき（ROADMAP.md の F3）に、staging で確かめる。

## F2 データ層と移行

**2026-12-06**（Nao が Windows の PC で流し、画面の件数と合否を Claude が確かめて記録）。出したもの: main の `b17edbf`（PR #13 のマージ。Deploy staging の run 47653784489）。確かめた点は `specs/002-data-migration/quickstart.md` の 6。

| 番号 | 確かめたこと | 結果 |
| --- | --- | --- |
| 1 | デプロイ: マイグレーションが当たり、参照の検査（`PRAGMA foreign_key_check`）が空で、Worker と定期の処理（毎時 23 分）が出る | 合格（`0001_init.sql` が当たった。参照の壊れは無し） |
| 2 | T24: サーバー用の Places API キーを、staging の secret `PLACES_SERVER_KEY` に入れる（ダッシュボード） | 済み |
| 3 | T23: D1 の編集だけのトークン（期限つき）で、`pnpm migrate:import staging --check` が読める | 合格。接続でき、8 テーブルを読めた（件数はすべて 0）。参照の検査は違反 0。番号の記録（`sqlite_sequence`）も読めた（1 行。wrangler のマイグレーションの記録）。DB の印は「なし」。作り直しの決まった文（S-01、R-04）は、読む側では遠隔の D1 でも使える |
| 4a | T16: `pnpm migrate:local`（旧 DB の書き出しと移行データ） | 合格。8 種類の件数が旧 DB と移行データで同じ（ユーザー 18・タグ 30・店 185・店とタグの組 599・旅程表 6・旅程表の店 29・お気に入り 26・Google の認証 18）。移さなかった行は無し。空の紹介文を NULL にした店 96。名前が空の旅程表 2（D-015。値を変えずに移す） |
| 4b | T16: `pnpm migrate:places`（店に place_id を付ける） | 合格。Google への問い合わせ 186 件（Text Search Pro。無料の枠〈月 5,000 件〉の中）。確定 155、要確認（CID が一致しない）30 |
| 4c | T17: `--rehearse-failure`（失敗の練習） | 合格（わざと入れた検査で失敗し、件数は前と同じ。何も書かれなかった） |
| 4d | T17: `pnpm migrate:import staging --data --places` | 合格。1つのまとまりで成功し、突き合わせはすべて一致（7 種類の件数と組、DB の印 `migration`、旧 DB の件数との差、店の確認のテーブル: place_id 155・なし 0・未定 30・非表示 0） |
| 5 | 定期の処理: Workers Logs の `job: "location-refresh"` の行で `fetched` が増え、`failed`・`writeFailed`・`stopped` が無い。約1日後の `--check` で「place_id があって座標の無い店」が 0 に近づく | 未（取り込みの 1〜2 時間後と約1日後） |
| 6 | 定期の処理（Cron）の CPU 時間が 10ms に収まる（Workers の metrics。R-11） | 未 |
| 7 | 片付け: `.migration/` の `legacy-export/`・`dataset.json`（メールアドレスを含む）を消す。`import-staging.sql`・`logs/` は取り込みの最後に消す | 済み（4 つとも消した。`dataset-report.json` と店の確認のテーブルは残した） |

- **未定の 30 店**: 要確認の店は、place_id を空（未定）のまま取り込んだ（2026-12-06 Nao）。place_id の無い店は、一覧・地図・近い10件に出ない（C-019）。Nao が店の確認のテーブルで候補から選び、`pnpm migrate:import staging --places` で反映する（本番〈P7〉ではテーブルを使い回す）。
- **Nao の PC で分かったこと**（`scripts/migrate/README.md` に書いた）:
  - 前から入っていた古い pnpm が、`packageManager` の 12.26.0 に自分で切り替えようとして失敗した（`…\pnpm\.tools\pnpm\12.26.0\bin\..\node_modules\pnpm\pnpm` が見つからない）。`npx pnpm@12.26.0 <コマンド>` で 12.26.0 を直接動かして回避した。PC の pnpm は後で入れ直す。
  - Node を入れる前から開いていた VS Code のターミナルでは、`node` が見つからなかった（VS Code を全部閉じて開き直す）。
  - トークンは「Account API Tokens」（アカウントの持ち物）で作り、wrangler で D1 を読めた（デプロイのトークンと同じ種類）。README は「プロフィール」と書いていたので直した。

## F3 認証とマイページ

**2026-12-09**（Nao が確かめ、Claude が記録）。出したもの: main の `8078a88`（F3 と F4 をまとめて出した）。確かめた点は `specs/003-auth-mypage/quickstart.md` の 6。

- 出す前（T083）: staging の Worker に secret `FIREBASE_API_KEY` を入れた。その Web API キーに、HTTP リファラー（staging のホスト）と API（Identity Toolkit API・Token Service API）の制限を付けた。
- マイグレーション `0002_sessions.sql` は、main から出したときに staging の D1 に当たった（T084）。

| 番号 | 確かめたこと | 結果 |
| --- | --- | --- |
| 1 | iPhone の Safari と Android の Chrome で、トップと `/contact` から「Googleログイン」。押した画面に戻り、知らせが出て、ヘッダーが変わる | 合格 |
| 2 | 旧サイトで使っていたアカウントでログインすると、マイページに旧サイトの名前が出る | 合格 |
| 3 | ログアウトして `/profile?locale=en` を開くと英語の `/login` に移り、ログインの後に英語のマイページに戻る | 合格 |
| 4 | マイページで名前を2回変えて元に戻す。2回とも変わり、知らせが出る | 合格 |
| 5 | ログアウトしてブラウザの「戻る」を押しても、ログイン中の画面が出ない | 合格 |
| 5a | Google の画面で取り消してサイトに戻ると、知らせが出ず、もう一度「Googleログイン」を押せる（FR-005） | 合格 |
| 5b | Google の画面でブラウザの「戻る」を押すと、元の画面に戻り、ボタンを押せる（R-09） | 合格 |
| 5c | パソコンの Chrome で、ログインの後の `document.referrer` が空かサイトのオリジンだけ（R-18） | 合格 |
| 6 | Workers Logs に `/__/auth/` を含む行が無い。`type: "auth"` の行に番号・名前・ID・メールアドレスが無い | 合格 |
| 7 | Workers Logs に、毎時 23 分の `job: "session-cleanup"` の行が `ok: true` で出る | 合格 |
| 8 | CPU 時間が 10ms に収まる（`POST /auth/session`、`POST /profile`、ログイン中の画面。Workers の metrics） | 合格 |
| 9 | X のアプリで staging の URL を開いて「Googleログイン」を押すと、外部のブラウザで開く案内が出る | 合格 |
| 10 | iPhone の VoiceOver で、名前を2回続けて同じ名前に変えると、2回とも「プロフィールを更新しました」が読み上げられる（R-16） | 合格 |

- Nao が「すべて OK」と伝えた。CPU 時間などの数値は記録しない（2026-12-09 Nao）。
- F1 の「F3 への申し送り」（`/__/auth/*` の URL がログに残らないか）は、6 で確かめた。

## F4 居酒屋

**2026-12-09**（Nao が確かめ、Claude が記録）。出したもの: main の `8078a88`（F3 と F4 をまとめて出した）。確かめた点は `specs/004-izakaya/quickstart.md` の 7。

- 出す前（T066〜T068）: Maps のプロジェクトで、Maps JavaScript API と Places UI Kit が有効なことを確かめた。Map ID（JavaScript・ベクター）を作り、PR [#21](https://github.com/nao-enpg/New_Nishinari_Izakaya_Crawl/pull/21) で `wrangler.jsonc` の staging に入れた。ブラウザ用キーの制限（HTTP リファラーは staging のホストだけ、API は Maps JavaScript API と Places UI Kit だけ）と、staging の secret `MAPS_BROWSER_KEY` があることを確かめた。

| 番号 | 確かめたこと | 結果 |
| --- | --- | --- |
| 1 | 一覧で本物の写真の部品が出る。部品の中に店名が出ない（S-03）。写真を押しても拡大も移動もしない（S-04）。ブラウザのコンソールに Google の読み込みのエラーが無い | 合格 |
| 2 | 地図に本物の地図とピンが出て、ピンから詳細に移る。マウスとキーボード（Tab と Enter）の両方 | 合格 |
| 3 | 旧ユーザーでログインすると、旧サイトのお気に入りがマイページに出る | 合格 |
| 4 | スマホで近い10件が出る。位置情報を拒否したときに知らせが出る | 合格 |
| 5 | Workers Logs の一覧の要求の行に現在地の座標が無い。`/izakayas?lat=1&lng=1` と `/izakayas/?lat=1&lng=1`（合成の値）が 302 で移り、その要求の行が無い（R-13） | 合格 |
| 6 | CPU 時間（S-08）: デプロイの直後と暖まった後に一覧（条件なし・タグ3つ・ログイン中）を開き、CPU の上限を超えたエラー（1102）が0件で、中央値が 5ms 以下 | 合格 |
| 7 | Google Cloud の Places UI Kit と Dynamic Maps の件数が見積もり（R-18）と大きく違わない | 合格 |
| 8 | 「近い10件」と「戻る」の前後で、写真の部品の問い合わせが、新しく入ったカードの分だけ増える | 合格 |

- Nao が「すべて OK」と伝えた。CPU 時間や件数などの数値は記録しない（2026-12-09 Nao）。
- S-08 が合格なので、「有料プランに入る」か「一覧の作りを変える」かの決定は要らない（T070）。

## F5 旅程表

**2026-12-12**（Nao が確かめ、Claude が記録）。出したもの: main の `94cb5cd`（PR #20〈`b80dfd8`〉と、その記録の PR #26。Deploy staging の run 48955154406）。マイグレーションは無い。確かめた点は `specs/005-plans/quickstart.md` の 7。

| 番号 | 確かめたこと | 結果 |
| --- | --- | --- |
| 2 | 旧ユーザーでログインすると、旧サイトの自分の旅程表が一覧とマイページに出る。名前の無い旅程表に「名前なし」が出る | 合格 |
| 3 | iPhone の Safari と Android の Chrome で、詳細のドラッグ（カードの長押し）と「上へ」「下へ」で並べ替えられ、読み直しても同じ順。スクロールと取り違えない。本物の写真の部品の中のリンク（帰属など）を長押ししても、ドラッグが始まらない（独立したレビューの低-4） | 合格 |
| 4 | 「Xに投稿」で X の投稿の画面が開き、本文が決めた形になる（投稿はしない） | 合格 |
| 5 | 居酒屋一覧の上のプルダウンで旅程表を選び、カードの「追加」で足せる（スマホで、選んでからスクロールして押しても足せる） | 合格 |
| 6 | 旅程表一覧・詳細・マイページで、本物の写真の部品と帰属が出て、部品の上に文字が重ならない。載せていない店は「今は見られない店」と代替の画像 | 合格 |
| 7 | CPU 時間（S-08）: ログイン中で旅程表のある人の居酒屋一覧と、旅程表一覧・詳細で、CPU の上限を超えたエラー（1102）が0件で、中央値が 5ms 以下 | 合格 |
| 8 | Google Cloud の Places UI Kit の件数が見込み（research.md R-13）から大きく外れず、並べ替えの後に増えていない | 合格 |

- Nao が「全部 OK」と伝えた。数値は記録しない（F4 と同じ）。
- S-08 が合格なので、「有料プランに入る」か「一覧の作りを変える」かの決定は要らない（T069）。
- 低-4 が合格なので、写真の部品の要素を押し始めの除外に足す必要は無い。

## F6 追加改修（営業時間と閉業）

**2026-12-12**（Nao が確かめ、Claude が記録）。出したもの: main の `1c23c15`（PR #29 のマージ。Deploy staging の run 48986510077）。マイグレーションは無い。確かめた点は `specs/006-opening-hours/quickstart.md` の 6。

| 番号 | 確かめたこと | 結果 |
| --- | --- | --- |
| 2 | 居酒屋の詳細で、写真の部品の中に、本物の曜日ごとの営業時間が日本語と英語で出る（S-02 の P2）。写真を押しても拡大しない。帰属が見え、部品の上に文字が重ならない | 合格 |
| 3 | 6つの画面（居酒屋一覧・詳細・マイページのお気に入りと旅程表・旅程表一覧・旅程表の詳細）の写真の部品に、評価・種類・価格帯と Google の表記の店名が出ない。カード（詳細以外）には、今までどおり営業中かどうかと次の時刻が出る | 合格 |
| 4 | 詳細の営業時間の部品が、今が営業中かどうかを出すか。営業時間の情報が無い店・臨時休業や閉店の店で、部品が何を出すか（記録だけ。合否にしない。自前では足さない） | 見た（問題なし） |
| 5 | Google Cloud の Places UI Kit の件数が、見積もり（research.md の R-02。月 500 PV で約 3,425 件、無料枠は 10,000 件）から大きく外れない | 未（数日分か月末に Nao が見る） |

- Nao が「2〜4 は全部 OK、5 は後で」と伝えた。4 で部品が出したものの中身と、数値は記録しない（F4・F5 と同じ）。
- 5 の結果をもらったら、この節に書き足し、`specs/006-opening-hours/tasks.md` の T024・T025 に印を付ける。

## 技術検証（P1 の残り。試作のブランチ `poc/staging`）

機能のマージの後の確認ではないが、実機と本物の API での確認なので、ここに書く（STATUS.md の T12〜T14）。

### T12 技術検証 d（Google ログイン）

**2026-12-05**（Nao が確かめ、Claude が記録）。出したもの: `poc/staging` の `2644879` の `/poc/auth`。Firebase は staging 用のプロジェクト（Spark）で、`/__/auth/*` を同じオリジンで中継する。staging は Cloudflare Access の内側。

| 端末 | リダイレクト方式 | ポップアップ方式 |
| --- | --- | --- |
| iPhone の Safari | 成功（サーバーでの ID トークンの検証が 200） | 成功（同じ） |
| Android の Chrome | 成功（同じ） | 成功（同じ） |

- 両方式とも動いたので、F3 の plan では、使い勝手と作りの簡単さで比べる（plan.md 第4章）。
- 確かめていないこと: Access の外（公開後と同じ条件）、X などのアプリ内ブラウザ（A-002 の案内の対象）。F3 で必要なら確かめる。

### T13 技術検証 e（Places UI Kit の部品）

**2026-12-05**（Nao が確かめ、Claude が記録）。出したもの: `poc/staging` の `2644879` の `/poc/maps`（Place Details Compact。ブラウザ用キーは Worker の secret から読み、サーバーが HTML に入れる）。

- 公式の例の place_id と、実際の店の place_id で、部品（写真・店名・評価など）が出た。スマホと PC で、見た目に問題は無かった。
- ブラウザ用キーの API の制限は、Maps JavaScript API と Places UI Kit の2つのままで足りた（Places API (New) は足さない）。
- 残り: Text Search と、テイクアウトの URL の CID での照合（サーバー用キー。T13 の残り）。部品を藍の配色に合わせること（F4）。

### T14 技術検証 f（ドラッグ＆ドロップ）

**2026-12-08**（Nao が確かめ、Claude が記録）。出したもの: `poc/staging` の `cf0b33c`（main と T14 の試作）の `/poc/dnd`。3つのライブラリを同じ見た目で比べるページ。

- 比べたもの: dnd-kit（@dnd-kit/core 6.3.1 + @dnd-kit/sortable 10.0.0 + @dnd-kit/utilities 3.2.2）、SortableJS 1.15.7（現行と同じ）、Pragmatic drag and drop 4.0.0（+ hitbox 3.0.0 + auto-scroll 3.2.1）。合成の店13件だけで、保存は待つだけの偽物（失敗の再現つき）。カード全体をつかむ形と、取っ手（≡）だけをつかむ形を切り替えられる。
- 確かめた点は、すべて OK: 長押しでドラッグが始まり、ふつうのスクロールと取り違えない／端に寄せると自動でスクロールする／離した位置どおりに入る／「詳細」「削除」を押してもドラッグが始まらない／保存の失敗の再現で元の順に戻り、知らせが出る／ライトとダークでドラッグ中のカードが見分けられる／PC で dnd-kit のキーボード操作ができる。
- 決定: ライブラリは dnd-kit（2026-12-08 Nao）。つかみ方（カード全体か取っ手か）は F5 の plan で比べ、関門1で決める。
