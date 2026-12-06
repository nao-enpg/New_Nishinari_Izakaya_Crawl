# Contract: 取り込みの道具（`pnpm migrate:import`）

移行データと店の確認のテーブルを D1 に取り込む。動かすのは Nao の PC（Windows の PowerShell・Mac・Linux）。根拠は spec の FR-017〜FR-023・FR-025・FR-031・FR-050、research.md の S-02〜S-05・R-05〜R-07。

## 呼び方

```powershell
pnpm migrate:import <対象> [--data] [--places [--hide-missing]] [--check | --rehearse-failure]
```

| 対象 | 書く先 | 確かめ |
| --- | --- | --- |
| `local` | 手元で試す D1（`wrangler d1 execute DB --local --persist-to .migration/local-d1`。道具がその場所にマイグレーションも当てる。`pnpm dev` の D1 とは別） | なし |
| `staging` | staging の D1（`--env staging --remote`） | 対象の名前を打ち直す |
| `production` | 本番の D1（`--env production --remote`。P7 で使う） | 対象の名前を打ち直す |

- **何を取り込むかは、はっきり指定する**（ファイルがあるかどうかでは決めない。research.md S-02）。
  - `--data`: 移行データ（`.migration/dataset.json` とそのレポート `.migration/dataset-report.json`）。P7 までだけ使う。
  - `--places`: 店の確認のテーブル（`.migration/izakaya-places.csv`）。公開の後に店を足す・非表示を変えるときは、これだけを使う。
  - 両方を付けると、1つのまとまりで両方を取り込む（T17 と P7）。どちらも無ければ使い方の誤り。
  - 使うファイルを最初に画面に出す。
- `--hide-missing`（`--places` と一緒のときだけ）: テーブルに無い表示中の店を、非表示にしてよいと決めたときに付ける（新しい店の place_id を選び直して、前の店の行が無くなったときなど）。付けないと、テーブルに無い表示中の店があれば、取り込みは止まって店の番号を出す（一部だけのテーブルで、店がまとめて非表示にならないように。2026-12-06 のコードのレビューの MEDIUM-1）。
- staging・production には、合成の移行データ（`scripts/seed/write-synthetic-dataset.ts` が書いたもの。ユーザーの Google アカウントの ID が `synthetic-` で始まる）を取り込まない。書く前の確かめの後、トークンを聞く前に止まる（レビューの LOW-7）。
- `staging`・`production` では、Cloudflare の API トークン（D1 の編集だけ。S-03）とアカウント ID を画面で聞く。トークンは表示しない。環境変数 `CLOUDFLARE_API_TOKEN`・`CLOUDFLARE_ACCOUNT_ID` があればそれを使う。どちらも子のプロセス（wrangler）にだけ渡し、ファイルに書かない。
- 子のプロセスには、ほかに `WRANGLER_LOG_PATH=.migration/logs`（wrangler 自身のデバッグのログを `.migration/` の外に書かせない）と `WRANGLER_SEND_METRICS=false` を渡す（R-07）。
- `--check` を付けると、何も書かずに、読むだけの問い合わせで確かめて終わる（`--data`・`--places` は要らない）:
  - 接続（トークン・アカウント ID）。
  - テーブルを読めるか（`SELECT count(*)`）。
  - 参照の検査の書き方（`SELECT count(*) FROM pragma_foreign_key_check`）。
  - 番号の記録を読めるか（`SELECT count(*) FROM sqlite_sequence`）。
  - DB の印（`db_meta`）。
  - place_id のある店のうち座標の無い店の数。
  - place_id の確認で問題のある店（`place_id_status`）の数と番号。

  T23 の後と、公開の後に時々使う（FR-031 の報告を見る）。
- `--rehearse-failure` を付けると、同じ取り込みの SQL の最後に2つの文を足して当てる:
  - 番号の記録を同じ値で書き直す文。
  - わざと失敗する文（`_import_guard` の検査に違反する行）。

  当てた後に、次を確かめて終わる:
  - 失敗した理由が、わざと入れた検査であること（「権限が無い」なら、番号の記録を書けないと分かる。research.md の Open Questions）。
  - 各テーブルの件数が、当てる前と同じであること（遠隔の D1 の取り込みの API が、途中の失敗で何も残さないことの確かめ）。

  T17 の最初に1回使う。
- 終了コード:

  | コード | 意味 |
  | --- | --- |
  | 0 | 取り込みと突き合わせが、すべて一致 |
  | 1 | 書く前の確かめ・取り込み・突き合わせのどれかで止まった |
  | 2 | 使い方の誤り |

## 流れ

1. **書く前の確かめ**（DB に触らない。research.md R-06）。外れたら「テーブルの名前・行（旧番号かテーブルの行の番号）・理由」を出して止まる。`--data --places` では、移行データの店の行がすべてテーブルにあることも確かめる（無い店の番号を出す。載せない店も、行は消さずに非表示に `1` を書く）。
2. **取り込みの SQL を作る**（R-05。1行に1文）→ `.migration/import-<対象>.sql`。
3. **当てる**: `wrangler d1 execute <DB> [--env <対象>] (--local --persist-to .migration/local-d1|--remote) --file .migration/import-<対象>.sql`。
   - ファイル全体が1つのまとまり（S-02）。
   - wrangler の出力は `.migration/logs/` に残し、画面には出さない（R-07）。
4. 失敗したら、次をして止まる。何も書かれていないので、原因を直して同じコマンドを流し直せばよい。
   - 理由（下のテーブル）を出す。
   - 読むだけの問い合わせで、当たった番号を出す。
   - `import-<対象>.sql` と `logs/` には名前などの値が入っていること、使い終わったら消すことを出す（突き合わせが不一致のとき・失敗の練習が思ったとおりにならなかったときも同じ。レビューの LOW-6）。
5. **突き合わせ**（FR-021。R-06）: 読むだけの問い合わせで数え、テーブルごとに「一致・不一致」を出す。テーブルに無くなって非表示にした店と、place_id の確認で問題のある店の番号も出す。旅程表と旅程表の店は、DB の更新日時が移行データより新しい行（新しいサイトで変えた行。取り込みは上書きしない）を不一致にせず、「新しいサイトで変えた行 N。上書きしていない」と数だけを出す（レビューの LOW-3）。
6. 成功したら、`import-<対象>.sql` と `logs/` を消すか聞く（既定は消す）。

## 止まる理由（SQL のファイルの中の検査。R-05）

| 画面の理由 | 意味 | すること |
| --- | --- | --- |
| 新しいサイトの行と番号がぶつかる | 移行データと同じ番号の行が DB にあり、作成日時が違う（旧 DB の停止後の書き込みか、取り込みの前に新しいサイトで作った行） | Claude に相談（テーブルの名前と番号だけを貼る。spec の Edge Cases） |
| 消した行を生き返らせる | 移行データの行が DB に無く、番号の記録がその番号以上（新しいサイトで消した行） | 同上 |
| 印の無い DB に行がある | `db_meta` が無いのに、どれかのテーブルに行がある（最初の取り込みの前に、ログインした・試しに書いたなど） | 同上（P7 の前の本番で起きうる。その行の扱いを決めてから流し直す） |
| 移行データの前にテーブルだけを取り込もうとした | `--places` だけで、DB の印が `migration` でない。または、テーブルの旧番号の店が DB に無い | 先に `--data` で移行データを取り込む（`--data --places` で一緒でもよい） |
| 新しい店の place_id が既にある店と同じ | テーブルに書き足した店が、既にある店（旧 DB の店か、ほかの新しい店）だった。または、載っている新しい店の行の place_id を、定期の処理が置き換えた ID に書き換えた | テーブルの行を消すか、place_id を直す。載っている新しい店の行の place_id は、最初に選んだ ID のままにする（レビューの LOW-4） |
| 選び直した place_id がほかの店と同じ | テーブルで選び直した place_id を、ほかの店がもう持っている（定期の処理が置き換えた ID と、テーブルから消して非表示になった新しい店の ID を含む） | テーブルを直す（番号を出す）。テーブルから消した新しい店の ID を旧番号の店に付けたいときは、Claude に相談（レビューの LOW-5） |
| 表示中の店がテーブルに無い（取り込むと非表示になる） | DB の表示中の店のうち、番号がテーブルの旧番号の行に無く、`sheet_place_id` が新しい店の行に無い店がある（`--hide-missing` が無いとき。店の番号を出す） | 行を消していないか確かめる（旧番号の店は `pnpm migrate:places` を流し直すと行が戻る。載せないときも、行は消さずに非表示に `1` を書く）。非表示にしてよいなら `--hide-missing` を付けて流し直す |
| 知らないタグの名前 | 新しい店のタグに、DB にも移行データにも無い名前がある（行の番号を出す） | 打ち間違いを直す。新しいタグが要るときは Claude に頼む |
| 同じ名前のタグが DB に2つ以上ある | 新しい店のタグの名前に当たる DB のタグが2つ以上ある（行の番号を出す） | Claude に相談（DB のタグの名前を直す） |
| 合成データの DB | `db_meta` が `synthetic` | `local` なら `.migration/local-d1` を消して流し直す |
| 権限が無い・届かない | トークンの権限、アカウント ID、ネットワーク | quickstart の 6（T23）を見る |

（テーブルの中の place_id の重複、知らない列の値、UTF-8 でないことなどは、1 の書く前の確かめで止まる。）

## 画面に出すもの（FR-022）

出すのは、件数・番号・合否・理由だけ。名前・紹介文・メールアドレス・Google アカウントの ID・place_id の値は出さない。

```text
== 入力: --data  .migration/dataset.json（店 185・タグ 30・ユーザー 18・旅程表 6・旅程表の店 34・お気に入り 28）
         --places .migration/izakaya-places.csv（place_id 180・なし 3・未定 2・非表示 12・新しい店 4）
== 書く前の確かめ: 問題なし
== staging に取り込む: 成功（1 つのまとまり）
== 突き合わせ
   タグ                              移行データ 30  DB 30  一致
   店                                移行データ 185  DB 185  一致（移行データに無い行 4）
   …
   旅程表の店（旅程表・店・並び順）  移行データ 34  DB 34  一致
   DB の印: migration  一致
   旧 DB の件数との差（移さなかった行の数と合うか）
     izakayas         旧 DB 185 − 移さなかった 0 = 移行データ 185  一致
     …
   店の確認のテーブル
     店の数  期待 189（旧番号 185 + 新しい店 4）  DB 189（テーブルに無くなった店を除く）  一致
     旧番号の店（place_id・非表示）  テーブル 185  DB 185  一致
     新しい店（非表示）  テーブル 4  DB 4  一致
     テーブル: place_id 180・なし 3・未定 2・非表示 12
   テーブルに無くなって非表示にした店: なし
   place_id の確認で問題のある店: なし
== 突き合わせの結果: すべて一致
```

（数は例。実データの値は PR・Issue に書かない。）

## 書くもの・書かないもの（FR-017〜FR-019、FR-011）

| テーブル | キー | 書く列 | 触らない |
| --- | --- | --- | --- |
| tags | 旧番号 | name・sort_order・日時 | |
| izakayas（旧 DB の店。`--data`） | 旧番号 | name・description・日時。最初だけ sort_order（=旧番号） | lat・lng・location_*・place_id・sheet_place_id・place_id_status・hidden・既にある sort_order |
| izakayas（テーブルの旧番号の行。`--places`） | 旧番号 | hidden（全部の行）。place_id を決めた行で、テーブルの値が `sheet_place_id` と違うときだけ: place_id・sheet_place_id（「なし」なら NULL）と、lat・lng・location_*・place_id_status を NULL | updated_at。place_id が空（未定）の行の place_id |
| izakayas（テーブルの新しい店。`--places`） | テーブルの place_id（＝`sheet_place_id`） | name・description・hidden（変わったときだけ updated_at）。最初だけ place_id・sheet_place_id・sort_order（最大値の続き）・created_at | lat・lng・location_*・place_id_status（定期の処理が書く） |
| izakayas（テーブルに無くなった店。`--places --hide-missing`。付けないと、表示中の店があれば止まる） | 番号 | hidden を 1 に | ほかの列 |
| izakaya_tags | 組 | 旧 DB の組は足すだけ。新しい店の組はテーブルのとおりにそろえる | 旧 DB の店の組を消さない |
| users | 旧番号 | name・google_sub・日時 | メールアドレスは書かない |
| plans・plan_items | 旧番号 | 移行データの列 | |
| favorites | 旧番号 | user_id・izakaya_id・created_at（組がぶつかれば足さない） | |
| db_meta | `dataset` | `migration` | |
| sqlite_sequence | テーブルの名前 | `--data` で要るときだけ、行を入れる前に、レポートの「新しい番号の振り始め − 1」まで上げる（行が無ければ足す） | 下げない |

- 旧番号の行の更新は、DB の `updated_at` が移行データの値より新しくない行だけ（新しいサイトで変えた行を上書きしない。S-04）。
- 移行データに無い行（取り込みの後に作られた行）は、読みも書きもしない。
- 2つの店の place_id を入れ替えたテーブルも通る（いったん NULL にしてから書く。R-05）。

## テスト（R-13）

- Node:
  - 書く前の確かめの各理由。
  - `--data`・`--places` の指定（無い・片方・両方）。
  - SQL の文字列のエスケープ（`'`・改行・`;`・`--`・絵文字）と、1行1文。
  - wrangler を起こすときのコマンド（Node 自身と wrangler の JS の入口。shell を使わない。research.md R-07）と、引数と環境変数（`--persist-to`・`WRANGLER_LOG_PATH`・`WRANGLER_SEND_METRICS`・トークン）。
  - wrangler の出力から理由を取り出すこと。
  - 画面の出力に値が出ないこと。
- Node（本物の wrangler）: 取り込みの SQL のファイルを `wrangler d1 execute --local --file` に当て、引用符・`;`・`--`・`/* */`・改行（CRLF）・絵文字・`BEGIN TRANSACTION`・`COMMIT;` を含む値がそのまま入ること（`scripts/migrate/test/wrangler-file.test.ts`。レビューの LOW-2）。
- workerd: 作った文を `batch()` で当てた結果。
  - spec の US1・US2 の受け入れシナリオ、SC-001〜SC-003・SC-009。
  - 止まる理由のそれぞれ。
  - 定期の処理が place_id を置き換えた後の取り込み直し。
  - place_id の入れ替え。
  - テーブルに無くなった店（`--hide-missing` が無ければ、表示中の店で止まる。既に非表示なら止まらない）。
