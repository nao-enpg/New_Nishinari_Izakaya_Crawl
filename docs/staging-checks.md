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

（未記入）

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

（未着手。F5 の plan の前に `poc/staging` に試作を足す）
