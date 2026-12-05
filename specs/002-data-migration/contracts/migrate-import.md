# Contract: 取り込みの道具（`pnpm migrate:import`）

移行データと店の確認の表を D1 に取り込む。動かすのは Nao の PC（Windows の PowerShell・Mac・Linux）。根拠は spec の FR-017〜FR-023・FR-025・FR-050、research.md の S-02〜S-04・R-05〜R-07。

## 呼び方

```powershell
pnpm migrate:import <対象>
```

| 対象 | 書く先 | 確かめ |
| --- | --- | --- |
| `local` | 手元の D1（`wrangler d1 execute DB --local`。最上位の設定） | なし |
| `staging` | staging の D1（`--env staging --remote`） | 対象の名前を打ち直す |
| `production` | 本番の D1（`--env production --remote`。P7 で使う） | 対象の名前を打ち直す |

- 入力は決まった場所のファイル: `.migration/dataset.json`（移行データ）と `.migration/izakaya-places.csv`（店の確認の表）。**どちらか一方だけでもよい**（表だけのときは、店の place_id・非表示と新しい店だけを書く）。使うファイルを最初に画面に出す。
- `staging`・`production` では、Cloudflare の API トークン（D1 の編集だけ。S-03）とアカウント ID を画面で聞く。トークンは表示しない。環境変数 `CLOUDFLARE_API_TOKEN`・`CLOUDFLARE_ACCOUNT_ID` があればそれを使う。どちらも子のプロセス（wrangler）にだけ渡し、ファイルに書かない。
- `--check` を付けると、何も書かずに、読むだけの問い合わせで確かめて終わる: 接続（トークン・アカウント ID）、表を読めるか（`SELECT count(*)`）、参照の検査の書き方（`SELECT count(*) FROM pragma_foreign_key_check`）。T23 の後に使う。
- `--rehearse-failure` を付けると、同じ SQL の最後にわざと失敗する文（`_import_guard` の検査に違反する行）を足して当て、失敗した後に各表の件数が当てる前と同じことを確かめて終わる（遠隔の D1 の取り込みの API が、途中の失敗で何も残さないことの確かめ。T17 の最初に1回）。
- 終了コード: 0（取り込みと突き合わせがすべて一致）、1（書く前の確かめ・取り込み・突き合わせのどれかで止まった）、2（使い方の誤り）。

## 流れ

1. **書く前の確かめ**（DB に触らない。research.md R-06）。外れたら「表の名前・行（旧番号か表の行の番号）・理由」を出して止まる。
2. **取り込みの SQL を作る**（R-05）→ `.migration/import-<対象>.sql`。
3. **当てる**: `wrangler d1 execute <DB> [--env <対象>] (--local|--remote) --file .migration/import-<対象>.sql`。ファイル全体が1つのまとまり（S-02）。wrangler の出力は `.migration/logs/` に残し、画面には出さない（R-07）。
4. 失敗したら、理由（下の表）を出し、読むだけの問い合わせで当たった番号を出して止まる。何も書かれていない。同じコマンドを、原因を直して流し直せばよい。
5. **突き合わせ**（FR-021）: 読むだけの問い合わせで数え、表ごとに「一致・不一致」を出す。
6. 成功したら、`import-<対象>.sql` と `logs/` を消すか聞く（既定は消す）。

## 止まる理由（SQL のファイルの中の検査。R-05）

| 画面の理由 | 意味 | すること |
| --- | --- | --- |
| 消した行を生き返らせる | 移行データの行が DB に無く、番号の記録がその番号以上（新しいサイトで消した行） | Claude に相談（番号だけを貼る） |
| 新しいサイトの行と番号がぶつかる | 旧 DB の行が増えていて、その番号がもう新しいサイトで使われている | 同上（停止後の書き込みを調べる。spec の Edge Cases） |
| 移行データの前に表だけを取り込もうとした | 表の旧番号の店が DB に無い | 先に移行データを取り込む |
| 新しい店の place_id が既にある店と同じ | 表に書き足した店が、既にある店だった | 表の行を消すか、place_id を直す |
| place_id が2つの店で同じ | 表か DB で、同じ place_id が2つの店に付く | 表を直す（番号を出す） |
| 合成データの DB | `db_meta` が `synthetic` | 手元なら `.wrangler/state` を消して作り直す |
| 権限が無い・届かない | トークンの権限、アカウント ID、ネットワーク | quickstart の 5（T23）を見る |

## 画面に出すもの（FR-022）

出すのは、件数・番号・合否・理由だけ。名前・紹介文・メールアドレス・Google アカウントの ID・place_id の値は出さない。

```text
== 入力: .migration/dataset.json（店 185・タグ 30・ユーザー 18・旅程表 6・旅程表の店 34・お気に入り 28）
         .migration/izakaya-places.csv（place_id 180・なし 3・未定 2・非表示 12・新しい店 4）
== 書く前の確かめ: 問題なし
== staging に取り込む: 成功（1 つのまとまり）
== 突き合わせ
   店         期待 189（移行データ 185 + 新しい店 4）  DB 189  一致
   タグ       期待 30   DB 30   一致
   …
   店とタグの組・旅程表の店（並び順を含む）・お気に入りの組: 一致
   place_id の付いた店 184・非表示 12: 一致
```

（数は例。実データの値は PR・Issue に書かない。）

## 書くもの・書かないもの（FR-017〜FR-019、FR-011）

| 表 | キー | 書く列 | 触らない |
| --- | --- | --- | --- |
| tags | 旧番号 | name・sort_order・日時 | |
| izakayas（旧 DB の店） | 旧番号 | name・description・日時。最初だけ sort_order（=旧番号） | lat・lng・location_*・既にある sort_order。place_id と hidden は表からだけ |
| izakayas（表の旧番号の行） | 旧番号 | place_id（空なら変えない。「なし」なら NULL）・hidden | updated_at |
| izakayas（表の新しい店） | place_id | name・description・hidden（変わったときだけ updated_at）。最初だけ sort_order（最大値の続き）・created_at | lat・lng・location_* |
| izakaya_tags | 組 | 旧 DB の組は足すだけ。新しい店の組は表のとおりにそろえる | 旧 DB の店の組を消さない |
| users | 旧番号 | name・google_sub・日時 | メールアドレスは書かない |
| plans・plan_items | 旧番号 | 移行データの列 | |
| favorites | 旧番号 | user_id・izakaya_id・created_at（組がぶつかれば足さない） | |
| db_meta | `dataset` | `migration` | |

- 旧番号の行の更新は、DB の `updated_at` が移行データの値より新しくない行だけ（新しいサイトで変えた行を上書きしない。S-04）。
- 移行データに無い行（取り込みの後に作られた行）は、読みも書きもしない。

## テスト（R-13）

- Node: 書く前の確かめの各理由、SQL の文字列のエスケープ（`'`・改行・`;`・`--`・絵文字）、wrangler の出力から理由を取り出すこと、画面の出力に値が出ないこと。
- workerd: 作った文を `batch()` で当てた結果（spec の US1・US2 の受け入れシナリオ、SC-001〜SC-003・SC-009）。
