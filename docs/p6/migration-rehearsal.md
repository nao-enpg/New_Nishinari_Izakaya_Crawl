# P6 移行のリハーサルの手順（P6-2）

P7 の最終移行（[../plan.md](../plan.md) の P7 の 2）を、本番に書く前に一度通しておく。本番と同じ手順で D1 に取り込み、件数・関連・並び順を道具に自動で確かめさせる（plan.md の P6「移行のリハーサル」）。

**旧 DB（Koyeb）には、もうつながない**（2026-12-20 Nao「koyebはもう不要」「いまローカルにあるlegacy-exportとizakaya-places.csvがそのまま使える」）。旧サイトは止まっていて旧 DB は変わらないので、staging に入れたのと同じ手元のファイル（`.migration/dataset.json`・`izakaya-places.csv`・`tags.csv`）を、リハーサルでも P7 の本番でも使う。取り込みが読むのはこの3つだけで、staging の D1 は読まないので、staging のテストの行（相談の記録・旅程表・お気に入り・セッション）は入らない。`--data --places` は1回の取り込みで、移行データの行 → `tags.csv` のタグ → 店の確認のテーブル（place_id・非表示・新しい店・タグと紹介文）の順に当てるので、2026-12-06 と 2026-12-19 の2回で staging に入れた中身が1回で入る（店の座標は、取り込みの後に定期の処理が取る）。

## どこに取り込むか: 手元の D1（`local`）

- 本番の最初の取り込みは、**空の D1** に、**今の main の全部のマイグレーション**（`0001_init.sql`〜`0004_oji_variety.sql`）を当てた後に行う。手元の D1（`.migration/local-d1`）は、道具が空の DB を作って全部のマイグレーションを当てるので、本番の最初の取り込みにいちばん近い。
- staging の D1 には取り込まない。2026-12-06 に取り込み済みで、受け入れテストで書いた行もあるので、「空の DB への最初の取り込み」にならない。本番の D1 は P7 まで触らない。
- 遠隔の D1 に書く部分（トークン、`--remote`、遠隔での失敗の練習）は、2026-12-06 の staging の取り込み（T17）で確かめ済み。取り込みの道具（`scripts/migrate/`）は、その日から F12 のマージまでは変わっていない。その後に足したマイグレーション `0002_sessions.sql`（F3）・`0003_oji_consult.sql`（F10）・`0004_oji_variety.sql`（F11）は、このリハーサルで確かめる（手元の D1 には、道具が全部を当てる）。
- **F12（[../../specs/012-place-sheet-tags/](../../specs/012-place-sheet-tags/spec.md)）は 2026-12-19 にマージした**（PR #51、`ddd8ceb`）。店の確認のテーブルの旧番号の行の `タグ`・`紹介文` が効き、`.migration/tags.csv` でタグを足せ、`--check` が取り込みの見込みを出す。遠隔に当てる部分（`scripts/migrate/lib/wrangler.ts`）は変えていない。今の main で行うので、**このリハーサルの結果は F12 の道具（旧番号の行のタグと紹介文・`tags.csv`）を含む**。
- Claude が、今の main（`2a57391`）で合成の移行データを使って同じ順に流し、失敗の練習・取り込み・流し直し・確かめがすべて通ることを 2026-12-14 に確かめた（実データは使っていない）。F12 の後の道具は、F12 の合成データの単体テストとローカルの D1 のテスト（CI。2026-12-19）で確かめた。

## 実行するのは Nao の PC

個人データを手元から出さない（[../../scripts/migrate/README.md](../../scripts/migrate/README.md)）。PowerShell で、リポジトリのフォルダで行う。古い pnpm のままなら、`pnpm` の代わりに `npx pnpm@12.26.0` と打つ（[../STATUS.md](../STATUS.md) の「PC の pnpm」）。

**Claude に渡してよいもの**: 画面に出た件数・番号・合否・理由だけ。エラーの文にホスト名や DB のユーザー名が入っていたら `***` に置き換える。`.migration/` の中のファイルは渡さない。

## 手順

### 0. 準備

```powershell
git switch main
git pull
npx pnpm@12.26.0 install
```

- 店の確認のテーブル（と `tags.csv`）を、念のため取っておく。P7 の本番でもこの2つを使うため。

  ```powershell
  Copy-Item .migration\izakaya-places.csv .migration\izakaya-places-before-rehearsal.csv
  Copy-Item .migration\tags.csv .migration\tags-before-rehearsal.csv -ErrorAction SilentlyContinue
  ```

- 前の手元の D1 があれば消す（空の DB から始めるため）。

  ```powershell
  Remove-Item -Recurse -Force .migration\local-d1 -ErrorAction SilentlyContinue
  ```

### 1. 移行データは手元のものを使う

- `.migration/dataset.json` があれば、そのまま使う（作り直さない）。
- 無いときだけ、手元の旧 DB の書き出しから作り直す（旧 DB にはつながない）。

  ```powershell
  node scripts/migrate/build-dataset.ts --legacy .migration/legacy-export --out .migration/dataset.json
  ```

### 2. 店の確認のテーブルは今のまま使う

- `.migration/izakaya-places.csv` と `.migration/tags.csv`（Nao が直したもの。2026-12-19 に staging に取り込んだのと同じ）を、そのまま使う。place_id が未定の店が残っていてもよい（一覧などに出ないまま取り込まれる。C-019）。
- `migrate:places` は流さない（テーブルは 2026-12-19 に staging に入れたときのまま）。

### 3. 失敗の練習

```powershell
npx pnpm@12.26.0 migrate:import local --data --places --rehearse-failure
```

- **よい結果**: 「わざと入れた検査で止まった」と「件数は当てる前と同じ: 一致」が出る。
- 最後に「消しますか？」と聞かれたら、`Y`（取り込みの SQL とログを消す）。

### 4. 取り込む

```powershell
npx pnpm@12.26.0 migrate:import local --data --places
```

- **よい結果**: 「取り込む: 成功」と「突き合わせの結果: すべて一致」が出る。旧 DB の件数との差の行も、すべて「一致」。店の数・非表示の数・place_id の未定の数は、テーブルを 2026-12-19 から直していなければ staging の取り込み（[../staging-checks.md](../staging-checks.md) の F12）と同じになる。

### 5. もう一度流す

4 と同じコマンドを、もう一度流す。

- **よい結果**: 4 と同じく「すべて一致」。P7 で途中から流し直しても、行が増えたり壊れたりしないことの確かめ。

### 6. 取り込んだ DB を確かめる

```powershell
npx pnpm@12.26.0 migrate:import local --check
```

- **よい結果**: 参照の検査の違反が 0、DB の印が `migration`、place_id の確認で問題のある店が 0。
- 「place_id があって座標の無い店」は、place_id のある店の数と同じでよい（座標は取り込みの後に定期の処理が取る。手元の D1 では動かない）。
- 先に `--check` を流さないのは、手元の D1 は取り込みのときに作られるので、空のうちはテーブルが無く「接続: できない」になるため（本番では、Worker とマイグレーションを先に出すので、最初に `--check` を流す）。

### 7. 片付け

```powershell
Remove-Item -Recurse -Force .migration\local-d1
```

- **`legacy-export\`・`dataset.json`・`izakaya-places.csv`・`tags.csv` は消さない**。旧 DB にはもうつながないので、P7 の本番の取り込みはこの手元のファイルで行う。消すのは P7 の取り込みと突き合わせが済んでから（[../../scripts/migrate/README.md](../../scripts/migrate/README.md) の「4. 片付け」）。
- 0 で取っておいたテーブルの写し（`*-before-rehearsal.csv`）は、中身が変わっていなければ消してよい。
- `import-*.sql` と `logs/` は、3〜5 の最後に「消しますか？」で消している。残っていたら消す（名前などを含みうる）。

## 合格の条件

| 番号 | 見ること | 結果 |
| --- | --- | --- |
| M1 | 4 の店の数・非表示の数・place_id の未定の数が、2026-12-19 の staging の取り込み（[../staging-checks.md](../staging-checks.md) の F12）と同じ（違えば理由が分かっている） | 合格（店 226・非表示 26・place_id の未定 24。staging と同じ） |
| M2 | 3 の失敗の練習で、件数が当てる前と同じ | 合格（「わざと入れた検査で止まった」「件数は当てる前と同じ: 一致」） |
| M3 | 4 の突き合わせが、すべて一致 | 合格（移行データ・旧 DB の件数との差・店の確認のテーブルの行が、すべて一致） |
| M4 | 5 の流し直しでも、すべて一致 | 合格 |
| M5 | 6 で参照の違反 0・問題のある店 0 | 合格（DB の印は `migration`） |
| M6 | 7 の片付けが済んだ | 未（手元の D1 を消すだけ。`legacy-export\`・`dataset.json`・テーブルは P7 まで残す） |

結果は Claude がこの表に書く（件数と合否だけ。個人データの値は書かない）。

**2026-12-20 の結果**（Nao が PC で流し、Claude が記録）。main の `ad785a4`（PR #58 のマージ）で、0〜6 を手順どおりに流した。旧 DB にはつないでいない（手元の `dataset.json`。`tags.csv` は無い）。M1〜M5 は合格。

- 取り込みの前の見込み: 旧番号の店のタグが変わる店 7（足す組 8・外す組 0）、紹介文が変わる店 22（消す 0）。2026-12-19 に staging に入れたテーブルの直しが、1回の取り込みで入った。
- 6 の「place_id があって座標の無い店」は 202（place_id のある店 161 と新しい店 41）。手元の D1 では座標を取る定期の処理が動かないためで、問題ない（本番では取り込みの後に定期の処理が取る）。
- 5 の画面の写しに「旅程表（持ち主・公開設定）」の行が無かったが、道具は突き合わせの行を必ず全部出し（`scripts/migrate/lib/import-verify.ts`）、「すべて一致」は全部の行が一致のときだけ出るので、写しの抜けと見た。6 でも旅程表は 6 件。

## P7 で違うところ

P7 の手順の正は [../../scripts/migrate/README.md](../../scripts/migrate/README.md) の「流す順（本番。P7）」。このリハーサルとの違いは次のとおり。

| | リハーサル（P6） | 本番（P7） |
| --- | --- | --- |
| 書く先 | `local` | `production`（対象の名前を打ち直して確かめる） |
| 使うファイル | 手元の `dataset.json`・`izakaya-places.csv`・`tags.csv` | 同じ（リハーサルの後に直していなければ、同じ結果になる） |
| 先にすること | 前の手元の D1 を消す | 本番の Worker とマイグレーションを main から出す。D1 の編集だけのトークンを作り直す |
| 最初の `--check` | 流さない（テーブルが無い） | 流す。DB の印は「なし」、行は 0 件のはず |
| 流し直し（5） | 流す | 要らない（「すべて一致」なら終わり） |

- F12 のマージの後は、P7 の最初の取り込みの `--data --places` で、テーブルの旧番号の行のタグと紹介文と `tags.csv` のタグも入る（突き合わせは、テーブルで変えた店の組を移行データとの比べから外す）。**`--data` だけは流さない**（テーブルで外した組が、移行データから戻る）。
