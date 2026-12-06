# Contract: マイグレーションの検査と、合成データ

根拠は spec の US4・US5・FR-014〜FR-016・FR-040〜FR-042・FR-046〜FR-047、research.md の S-01・S-07・R-02〜R-04。

## マイグレーションの検査（`scripts/check-migrations.ts`）

- CI の `check` のジョブで、`scripts/check-migrations.sh` の代わりに `node scripts/check-migrations.ts` を流す（Prisma のエンジンが要る。`pnpm exec prisma generate` の後）。手元でも同じコマンド。
- 1つでも外れたら終了コード 1 と、外れた項目と直し方を出す。

| 項目 | 失敗する場合 | 出すもの |
| --- | --- | --- |
| 1. 道具が動くか | `--from-empty --to-schema` の出力に `CREATE TABLE` が無い | 「SQL を作る道具が動いていない（T27）」 |
| 2. 一時の DB | `migrations/*.sql` が `node:sqlite` で当たらない | ファイルの名前と SQLite のエラー |
| 3. DB を読めるか | `--from-config-datasource --to-empty` の出力に `DROP TABLE` が無い | 「一時の DB を読めていない」 |
| 4. 食い違い | `--from-config-datasource --to-schema --exit-code` が 0 でない、または出力に `-- This is an empty migration.` が無い | 2 なら足りない SQL と「マイグレーションを足す」、それ以外は道具の失敗 |
| 5. 参照の動作 | `REFERENCES` の後が `ON DELETE NO ACTION ON UPDATE NO ACTION` でない | ファイルと行 |
| 6. 作り直しの決まった文 | `DROP TABLE` を含むファイルに、R-04 の決まった文（先頭の `_seq_keep` の1文、後ろの番号の記録を戻す3文と `_fk_guard` の3文）がそろっていない | ファイルと行、research.md R-04 の手順 |

- 一時の DB は OS の一時のディレクトリに作り、終わったら消す。Prisma の設定の `datasource.url` は、環境変数 `PRISMA_DIFF_DATABASE_URL` でその一時の DB を指す（無ければ `file:./prisma/dev.db`）。
- `scripts/check-forbidden.sh` に、`migrations/*.sql` の `ON DELETE CASCADE`・`ON DELETE SET NULL` と、スキーマの `onDelete:`・`onUpdate:` が `NoAction` 以外のものを足す。

### テスト（FR-047）

Node の Vitest（`scripts/test/check-migrations.test.ts`）で、一時のディレクトリのスキーマとマイグレーションを使い: 正しいもので通る、スキーマだけを変えると 4 で失敗、`PRISMA_SCHEMA_ENGINE_BINARY=/bin/true` で 1（と 4）で失敗、`DROP TABLE` だけで決まった文が無いと 6 で失敗（参照の検査だけ・番号の記録の文だけでも失敗）、決まった文がそろえば通る、`ON DELETE CASCADE` で 5 で失敗。決まった文そのものが働くこと（番号の記録が戻らない、参照の壊れで失敗する）は、workerd のテスト（`test/db/migrations.test.ts`）で確かめる。

## デプロイの後の参照の確かめ（`scripts/deploy.sh`）

マイグレーションを当てた後、コードを出す前に、`wrangler d1 execute DB --env <対象> --remote --json --command "PRAGMA foreign_key_check"` を流し、結果が1行でもあれば止まる（何が壊れたかはテーブルの名前と行の番号だけを出す）。

## 合成データ（`pnpm db:seed`）

```sh
pnpm db:migrate:local   # 先にマイグレーションを当てる
pnpm db:seed            # 手元の D1 に合成データを入れる
pnpm db:reset           # 手元の D1 を消して、マイグレーションと合成データを入れ直す（Node で書く。PowerShell でも動く）
```

- 書く先は手元の D1 だけ（wrangler に `--local` だけを付ける。遠隔を指す引数を受け付けない。`CLOUDFLARE_ENV` が `staging`・`production` なら止まる）。`db:reset` が消すのは、`.wrangler/state` の下の最上位（`nishinari-next-local`）の D1 だけ。
- 中身は `scripts/seed/synthetic.ts` の固定のデータ（移行データと同じ形）と、place_id・座標・非表示（合成データ専用）。取り込みと同じ関数で SQL を作り、`.wrangler/tmp/seed.sql` に書いて `wrangler d1 execute DB --local --file` で当てる。
- 座標の取得日時は、入れる時刻から決める（新しい・20 日を過ぎた・30 日を過ぎた）。2回目以降は、緯度・経度が同じで、取得日時が入れる時刻から見て同じ古さの区分なら書き直さない（区分が変わったときと、座標を変えたときだけ入れ直す。3つは1つの文で書く。FR-005）。
- place_id は、店の確認のテーブルで選んだ ID（`sheet_place_id`）にも同じ値を書く（移行データの DB と同じ形にする）。確認の結果（`place_id_status`）と問い合わせの日時は消す。表示順も旧番号に戻す。更新日時は合成データの値（R-01）。
- `db:reset` の手元の D1 のファイルは `.wrangler/state/v3/d1/miniflare-D1DatabaseObject/<ID>.sqlite`（と `-wal`・`-shm`）。ID は miniflare と同じ計算で、最上位の `database_id` から決める（2026-12-06 に wrangler 4.171 で確かめた。`scripts/seed/lib/local-d1.ts`）。
- `db_meta` が `migration` の DB、印が無く行がある DB では、何も書かずに止まる（S-07）。2回入れても同じ結果（座標の日時は2回目で変えない）。
- 合成データでは、消した行の生き返りと番号のぶつかりの検査を外す（E2E や手での試しで合成の行を消したり変えたりしても、`db:seed` で元に戻せる。S-07）。新しいサイトで作った行（合成データに無い番号）は残る。まっさらに戻すときは `db:reset`。

### 合成データが含むもの（FR-040）

| 特徴 | 例（番号は合成） |
| --- | --- |
| 欠番のある店と旅程表 | 店 1・2・4…、旅程表 1・3 |
| 紹介文が空の店 | 1 店以上 |
| タグが複数の店 | 1 店以上（タグは 5 つ） |
| 名前が空の旅程表・店の無い旅程表 | 1 つずつ |
| 公開と非公開の旅程表 | 両方 |
| 旅程表とお気に入りを持つユーザー・持たないユーザー | 両方 |
| place_id の無い店 | 1 店以上 |
| 座標の無い店（place_id あり） | 1 店以上 |
| 取得から 20 日を過ぎた座標の店・30 日を過ぎた座標の店 | 1 店ずつ |
| 非表示の店 | 1 店以上 |
| 同じ店を同じ旅程表に2回入れた行 | 1 つ（D-014 の確かめ用。F5） |

- 実在の人のメールアドレス・Google アカウントの ID は使わない。Google アカウントの ID は `synthetic-user-0001` の形（数字だけの本物と見分けられる）。店名は架空の名前、place_id は `synthetic-place-0001` の形、座標は西成区のあたりの架空の点（FR-041）。
- F4 で Places UI Kit を撮るときの place_id の扱いは F4 で決める（合成の place_id では UI Kit が出ない）。

### テスト

workerd の Vitest で、空の D1 に合成データを入れて特徴がそろうこと、2回で同じこと、合成の行を消したり変えたりしても戻ること、`migration` の印の DB と印が無く行がある DB で止まること、すべてのマイグレーションを当てた後の件数と `foreign_key_check`（FR-046）。Node の Vitest で、`--remote` を作らないこと、`CLOUDFLARE_ENV` で止まること、`db:reset` が最上位の D1 だけを消すこと。

## マイグレーションを途中の版まで当てる道具（`test/helpers/migrate-to.ts`。research.md R-04）

- テストの設定にだけ、マイグレーションを前もって当てない2つ目の D1（`MIGRATION_TEST_DB`）を置く。
- `migrateTo(db, n)` で `migrations/` の n 番目までを当て、`migrateRest(db)` で残りを当てる。
- 作り直しのマイグレーションを足す機能は、直前の版まで当てる → その版の生の SQL で合成の行を入れる（番号を消した行も作る）→ 残りを当てる → 行の数・子の行が指す親・`foreign_key_check`・番号の記録（消した番号を使わない）を確かめる。
- F2 では、決まった文を付けた試しの作り直し（テストの中だけの SQL）で、この流れと決まった文が働くことを確かめる。
