# 旧 DB の調査（工程計画 P1-4）と、移行用の書き出し（P2-1）

旧 DB（Rails 版、Koyeb の PostgreSQL）を**読み取り専用**で調べ、移行の設計に要る数字を集める。
出力は件数・最大値・長さなどの集計だけで、メールアドレス・名前・uid などの値そのものは出さない。

| ファイル | 内容 |
| --- | --- |
| `survey.sql` | 調査の SQL。READ ONLY のトランザクションで実行し、最後に ROLLBACK する |
| `survey.sh` | `LEGACY_DATABASE_URL` を読んで `survey.sql` を実行する |
| `fixture.sql` | 確認用の合成データ（実データではない）。調べたい異常をわざと入れてある |
| `survey.expected.txt` | 合成データに対する期待値（1節以降） |
| `test-survey.sh` | 合成データで `survey.sql` を確かめる（手元の PostgreSQL が必要） |
| `export.sql` / `export.ts` | 移行用に、必要な列だけを CSV に書き出す（**個人データを含む**。使い方は [../migrate/README.md](../migrate/README.md)）。`export.ts` は Node だけで動き（psql は要らない）、`export.sql` の `\o` だけを解釈する。読み取り専用の形の文（`BEGIN … READ ONLY`・`SET LOCAL`・`COPY … TO STDOUT`・`ROLLBACK`）以外があれば、接続する前に止まる |
| `test-export.sh` | 合成データで `export.sql` と `export.ts` を確かめる（期待値は `../migrate/test/fixtures/legacy-export/`） |

## 調べること

| 節 | 内容 | 使い道 |
| --- | --- | --- |
| 0 | PostgreSQL の版、DB のロケール、全角英字の大文字・小文字の扱い（実際の ILIKE の結果） | Q-009 |
| 1 | テーブルと列、適用済みのマイグレーション | `db/schema.rb` と一致しているかの確認 |
| 2 | テーブルごとの件数、番号の最小・最大、シーケンスの値、最終作成日・最終更新日 | 新しい番号の振り始め（P2-4）、停止後に書き込みが無いことの確認（P7） |
| 3 | パスワードを持つユーザー、`authentications` を持たないユーザー（そのうちデータを持つ人）、uid の形式、`(provider, uid)` の重複、`user_id` の孤立 | 旧ユーザーの紐付け（F3）、移行するユーザーの範囲 |
| 4 | 店名・紹介文・URL の欠け、前後の空白、同じ店名、URL の形（CID を含むか） | 店の突き合わせ（P2-2）、C-004 |
| 5 | タグの重複、店とタグの組の重複 | 移行での重複の除去 |
| 6 | 公開設定の NULL、空の旅程表名、`row_order` の NULL と同じ値の組、同じ店の重複 | 並び順の振り直し（P2-3）、D-014、D-015 |
| 7 | お気に入りの重複と孤立 | 一意制約の追加（D-013） |

## 実行のしかた

GitHub Actions のワークフロー（旧 A）は、旧 DB を使わなくなったので 2026-12-26 に消した（Issue #2）。環境 `legacy-db` と secret `LEGACY_DATABASE_URL` も、同じ日に GitHub の設定から消した。

### Nao の PC

```sh
read -rs LEGACY_DATABASE_URL && export LEGACY_DATABASE_URL   # 接続文字列を貼り付けて Enter（画面と履歴に残らない）
scripts/legacy-db/survey.sh > survey.txt
unset LEGACY_DATABASE_URL
```

`psql`（PostgreSQL のクライアント）と bash が必要（Mac・Linux 向け。Windows の PowerShell では動かない）。

### 調査 SQL を変えたとき

```sh
TEST_DATABASE_URL='postgres://user:pass@localhost:5432/postgres' scripts/legacy-db/test-survey.sh
```

期待値を変える場合は、`fixture.sql` のコメントと `survey.expected.txt` を一緒に直す。

## 読み取り専用にしている仕組みと、残る注意

- SQL 全体を `BEGIN TRANSACTION READ ONLY` で囲み、最後に `ROLLBACK` する。途中で失敗したときは接続が切れ、何も確定しない。
- 1文あたり30秒で打ち切る（`statement_timeout`）。ロックは5秒で諦める（`lock_timeout`）。
- さらに安全にするなら、旧 DB に読み取り専用のロール（`SELECT` 権限だけ）を作り、その接続文字列を登録する。ロールを作る操作だけは書き込みになるので、Nao が Koyeb の画面か手元で行う。

`test-survey.sh` と `test-export.sh` は、CI（`ci.yml` の `legacy-sql`）でも PostgreSQL 16 のコンテナで動く。
Claude のクラウドの作業環境にも PostgreSQL 16 が入っている。`pg_ctlcluster 16 main start` で起動し、`su postgres -c "psql -c \"ALTER USER postgres PASSWORD 'postgres'\""` のあと、`TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres` で流せる。
