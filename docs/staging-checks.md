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

（未記入）

## F4 居酒屋

（未記入）

## F5 旅程表

（未記入）

## F6 追加改修（営業時間と閉業）

（未記入）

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
