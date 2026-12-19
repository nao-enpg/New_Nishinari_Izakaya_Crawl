# Quickstart: 店の確認のテーブルでタグと紹介文（F12）の確かめ方

1〜3 はマージの前（作業環境と CI。合成データだけ）、4〜6 はマージの後（Nao の PC と staging）。中身の約束は [contracts/places-table.md](contracts/places-table.md)・[contracts/migrate-import.md](contracts/migrate-import.md)・[data-model.md](data-model.md)。F2 の確かめ方（`specs/002-data-migration/quickstart.md`）はそのまま通ること。

## 0. 準備

```sh
pnpm install
pnpm exec prisma generate
```

- 新しいセッションでは、作業の前に `.specify/feature.json` を `{"feature_directory":"specs/012-place-sheet-tags"}` で作る。
- マイグレーションは無い。

## 1. 検査

```sh
pnpm typecheck
pnpm test:scripts      # scripts/migrate の Node のテスト
pnpm test              # workerd のローカルの D1 を含む全部
pnpm check:forbidden
```

- Node: 旧番号の行のタグと紹介文の欄の読み、`tags.csv` の名前の決まり、SQL の文の順と値の書き方、`pnpm migrate:places` の写し、`--check` の見込み、表記違いで当てる前に止まること、出力に合成の店名・タグの名前・紹介文が出ないこと（SC-003）。
- Node の `import-sql.test.ts`: 旧番号の行の欄が全部空で `tags.csv` が無いとき、作る文が F12 の前の基準（`scripts/migrate/test/fixtures/import-sql-baseline.json`。T001 で保存）と文字どおり同じこと（SC-004）。
- workerd（`test/db/places-import.test.ts`）: US1〜US3 の受け入れシナリオ、止まるとき何も残らないこと、2回流して変わらないこと（SC-001）、知らない名前でタグが増えないこと（SC-002）、全部の欄が空で F2 と同じ結果（SC-004）、見込みの数と行の番号と実際が合うこと（SC-005）、`--data --places`。

## 2. 手元の D1 で通しで試す（任意。合成データ）

```sh
node scripts/seed/write-synthetic-dataset.ts       # 合成の移行データ（実データがあるときは止まる）
pnpm migrate:import local --data
```

- 合成のテーブル（`.migration/izakaya-places.csv`）と `.migration/tags.csv` を作り、`pnpm migrate:import local --check` → `pnpm migrate:import local --places` を流す。見込みの数と行の番号、突き合わせの「すべて一致」を見る。同じコマンドをもう一度流し、見込みの変わる行が「無し」で、変わる行が無いことを見る。
- 試した後は `.migration/local-d1` と合成のファイルを消す。

## 3. 撮影

- 画面を変えないので、撮影は無い。

## 4. （マージの後・Nao の PC）テーブルを直す

0. **順番の注意**: 最初の写し（下の 1）は、移行データ `.migration/dataset.json` を読む。P6 の移行のリハーサルの 7 の片付け（`docs/p6/migration-rehearsal.md`）で `dataset.json` を消す前に流す。もう消していたら、先に `pnpm migrate:local` で作り直す（旧 DB が要る。S-04）。
1. `pnpm migrate:places` を流す（列ごとに、旧番号の行の `タグ`・`紹介文` の欄がすべて空のときだけ、今の値が写る。S-07）。画面の「写した欄」の数と、「写さなかった列」が無いことを見る。写した後は、テーブルがその2列の正になる（次からは写し直さない）。
2. `.migration/izakaya-places.csv` を Excel で開いて直す:
   - 旧番号の店のタグ: `タグ` の欄の名前を直す（`、` で区切る）。全部外すなら `なし`。欄を空にすると「変えない」（DB のまま）。写し直したいときだけ、その列の欄を全部空にしてから `pnpm migrate:places` を流す。
   - 旧番号の店の紹介文: `紹介文` の欄を直す。消すなら `なし`（S-01 の案A のとき）。新しい店の行の `紹介文` の `なし` は、F2 のまま「なし」という文になる（S-08 の案A のとき）。
   - Excel は、先頭が `=`・`+`・`-`・`@` の文を式に、`1-2` のような文を日付に変えることがある。保存の前に、直した欄を見直す。
   - place_id・非表示・新しい店は F2 のまま。
3. 新しいタグが要るときは、Excel で新しいブックを作り、A1 に `名前`、A2 から下に足すタグの名前を1つずつ書き、`.migration/tags.csv` として「CSV UTF-8（コンマ区切り）」で保存する（次からは同じファイルに書き足す。書いたままの名前は、2回目からは足されない）。
4. どちらも「CSV UTF-8」で保存して、Excel を閉じる。

## 5. （マージの後・Nao の PC）staging に入れる

```powershell
pnpm migrate:import staging --check     # 何も書かない。最後の「取り込みの見込み」の数と変わる行の番号を見る
pnpm migrate:import staging --places    # 取り込む。当てる前に同じ見込みが出る。突き合わせがすべて「一致」になること
```

- 見込みの数が思ったより多い、変わる行の番号に触っていない行がある（Excel が値を変えた、F12 の前に欄に書いていた、など）ときは、取り込まずにテーブルを見直す。見込みはタグと紹介文だけで、ほかの検査（place_id のぶつかりなど）は取り込みのときに見る。迷ったら、画面の内容（数と行の番号だけ）とテーブル（個人データを含まない）を Claude に渡して相談する。
- `--data` だけは流さない（テーブルで外した組が移行データから戻る）。
- タグを消す・名前を変える（Claude に頼む）ときは、先に `tags.csv` からその名前を消す。
- 足したタグを、おぢの相談の題材に効かせるときは、`app/lib/oji/oji-topics.md` の「関わるタグ」に Nao が足す（文書を直したら `pnpm test`。F11 の決まり）。
- 結果は `docs/staging-checks.md` の F12 の節に、件数と合否だけを書く（Claude がまとめる。SC-006）。
- 本番は、後で同じ手順で対象を `production` にして流す。

## 6. 片付け

- F2 と同じ（`scripts/migrate/README.md` の「4. 片付け」）。`tags.csv` は個人データを含まないので、`izakaya-places.csv` と同じく残してよい。
