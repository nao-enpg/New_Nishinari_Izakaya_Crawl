# P6 移行のリハーサルの手順（P6-2）

P7 の最終移行（[../plan.md](../plan.md) の P7 の 2）を、本番に書く前に一度通しておく。旧 DB から取り出し、本番と同じ手順で D1 に取り込み、件数・関連・並び順を道具に自動で確かめさせる（plan.md の P6「移行のリハーサル」）。

## どこに取り込むか: 手元の D1（`local`）

- 本番の最初の取り込みは、**空の D1** に、**今の main の全部のマイグレーション**（`0001_init.sql`・`0002_sessions.sql`）を当てた後に行う。手元の D1（`.migration/local-d1`）は、道具が空の DB を作って全部のマイグレーションを当てるので、本番の最初の取り込みにいちばん近い。
- staging の D1 には取り込まない。2026-12-06 に取り込み済みで、受け入れテストで書いた行もあるので、「空の DB への最初の取り込み」にならない。本番の D1 は P7 まで触らない。
- 遠隔の D1 に書く部分（トークン、`--remote`、遠隔での失敗の練習）は、2026-12-06 の staging の取り込み（T17）で確かめ済み。取り込みの道具（`scripts/migrate/`）はその日から変わっていない。その後に足したマイグレーション `0002_sessions.sql`（F3）は、このリハーサルで確かめる。
- Claude が、今の main（`2a57391`）で合成の移行データを使って同じ順に流し、失敗の練習・取り込み・流し直し・確かめがすべて通ることを 2026-12-14 に確かめた（実データは使っていない）。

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

- Koyeb の画面で、旧 DB が動いていることを確かめる。
- 前の移行データのレポートを取っておく（あれば）。1 で上書きされるので、件数を比べるのに使う。

  ```powershell
  Copy-Item .migration\dataset-report.json .migration\dataset-report-2026-12-06.json -ErrorAction SilentlyContinue
  ```

- 前の手元の D1 があれば消す（空の DB から始めるため）。

  ```powershell
  Remove-Item -Recurse -Force .migration\local-d1 -ErrorAction SilentlyContinue
  ```

### 1. 旧 DB から書き出し、移行データを作り直す

```powershell
npx pnpm@12.26.0 migrate:local
```

- 旧 DB の接続文字列を聞かれたら、Koyeb の画面からコピーして貼る。
- **見ること**: 画面の件数が、2026-12-06 と同じか。旧サイトは止まっているので、同じはず。違ったら、先に進まず Claude に画面の内容を渡す。

### 2. 店の確認のテーブルは今のまま使う

- `.migration/izakaya-places.csv` を、そのまま使う。place_id が未定の 30 店があってよい（一覧などに出ないまま取り込まれる。C-019）。
- 1 で旧 DB の店が増えていたときだけ、`npx pnpm@12.26.0 migrate:places` を流す（サーバー用の Places API キーを聞かれる）。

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

- **よい結果**: 「取り込む: 成功」と「突き合わせの結果: すべて一致」が出る。旧 DB の件数との差の行も、すべて「一致」。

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
Remove-Item -Recurse -Force .migration\legacy-export, .migration\local-d1
Remove-Item -Force .migration\dataset.json
```

- `dataset-report.json` と `izakaya-places.csv` は P7 まで残す（個人データを含まない）。`dataset-report-2026-12-06.json` は、件数を比べたら消してよい。
- `import-*.sql` と `logs/` は、3〜5 の最後に「消しますか？」で消している。残っていたら消す。

## 合格の条件

| 番号 | 見ること | 結果 |
| --- | --- | --- |
| M1 | 1 の件数が 2026-12-06 と同じ（違えば理由が分かっている） | 未 |
| M2 | 3 の失敗の練習で、件数が当てる前と同じ | 未 |
| M3 | 4 の突き合わせが、すべて一致 | 未 |
| M4 | 5 の流し直しでも、すべて一致 | 未 |
| M5 | 6 で参照の違反 0・問題のある店 0 | 未 |
| M6 | 7 の片付けが済んだ | 未 |

結果は Claude がこの表に書く（件数と合否だけ。数値は書かない）。

## P7 で違うところ

P7 の手順の正は [../../scripts/migrate/README.md](../../scripts/migrate/README.md) の「流す順（本番。P7）」。このリハーサルとの違いは次のとおり。

| | リハーサル（P6） | 本番（P7） |
| --- | --- | --- |
| 書く先 | `local` | `production`（対象の名前を打ち直して確かめる） |
| 先にすること | 前の手元の D1 を消す | 本番の Worker とマイグレーションを main から出す。D1 の編集だけのトークンを作り直す |
| 最初の `--check` | 流さない（テーブルが無い） | 流す。DB の印は「なし」、行は 0 件のはず |
| 流し直し（5） | 流す | 要らない（「すべて一致」なら終わり） |
