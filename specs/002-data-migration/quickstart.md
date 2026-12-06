# Quickstart: データ層と移行（F2）の確かめ方

**Feature**: F2 | **Plan**: [plan.md](plan.md)

F2 ができたことを確かめる手順。

- 中身の約束は [contracts/](contracts/) と [data-model.md](data-model.md) を見る。
- 1〜4 は実データを使わない。
- 5 は実装の前に済ませること。
- 6 は実データを扱うので、Nao の PC と staging だけで行う。

## 前提

- Node 26 と pnpm 12（`packageManager` で固定）。クラウドのセッションでは Node 22 でも動く（`node:sqlite` も使える。CLAUDE.md）。
- `pnpm install` と `pnpm exec prisma generate` 済み。
- Prisma のエンジンを取りに `binaries.prisma.sh` に届くこと（T27。`PRISMA_SCHEMA_ENGINE_BINARY` は付けない）。
- Google への通信は要らない（テストでは `fetch` を差し替える）。

## 1. 検査（push の前に毎回）

```sh
node scripts/check-migrations.ts   # スキーマとマイグレーションの食い違い・参照の動作・作り直しの決まった文
pnpm check:forbidden
pnpm typecheck
pnpm test                          # workerd（取り込み・定期の処理・決まり・マイグレーション・合成データ・旅程表の削除）と Node（道具・検査）
pnpm build
```

期待: すべて成功。`check-migrations.ts` は6項目に「OK」を出す（[contracts/checks-and-seed.md](contracts/checks-and-seed.md)）。

## 2. マイグレーションと合成データを手元の D1 に入れる

```sh
pnpm db:reset                 # 手元の D1 を消して、マイグレーションと合成データを入れる
pnpm db:seed                  # 2回目も同じ結果
pnpm exec wrangler d1 execute DB --local --command "SELECT count(*) AS n FROM izakayas"
pnpm exec wrangler d1 execute DB --local --command "PRAGMA foreign_key_check"
```

期待:

- 合成データの件数が出る。
- `foreign_key_check` は空。
- 合成データの特徴（FR-040）は、テストが確かめる。

## 3. 取り込みの道具を合成の移行データで試す（任意。手元だけ）

```sh
node scripts/seed/write-synthetic-dataset.ts   # 合成の移行データとレポートを .migration/ に（実データではない。既にあれば止まる）
pnpm migrate:import local --data
pnpm migrate:import local --data   # 2回目も「一致」
```

期待:

- 突き合わせがすべて「一致」。
- 書く先は `.migration/local-d1`（`pnpm dev` の D1 とは別）。
- 試した後は、`.migration/` の `dataset.json`・`dataset-report.json`・`local-d1/` を消す。

## 4. 定期の処理を手元で呼ぶ（任意）

```sh
pnpm db:reset
pnpm dev
# 別の端末で
curl "http://localhost:5173/cdn-cgi/local/scheduled?cron=23+*+*+*+*"
```

期待:

- キーが無いので、30 日を過ぎた座標（合成データに1店）だけが消える。
- `"keyMissing":true` のログが1行出る（座標・店名は出ない）。

## 5. 実装の前（tasks の最初に入れる）

- **T13 の残り**（Claude。Nao はキーを作業環境の設定の Network secrets に入れる。tasks の T001）:
  - Claude の作業環境から、数件の Text Search を呼ぶ。
  - `googleMapsUri` に `cid=` が入るかを確かめる。
  - 結果は research.md S-05 と STATUS.md に書く。
  - **結果（2026-12-06）**: 入る。候補 10 件のすべてが `https://maps.google.com/?cid=<10 進の数字>&g_mp=<…>` の形だった。
  - 実装のときに、`scripts/migrate/lib/google-maps-url.ts` のコメント（`googleMapsUri` に `cid=` が入ると言い切っている）に、確かめた日と形を書き足す（tasks の T048）。

## 6. マージの後（spec の Assumptions。`docs/staging-checks.md` に件数と合否だけを書く）

マージして main で Deploy staging を動かした後に行う。Nao が行い、結果の件数と合否を Claude に渡す。コマンドは Nao の PC の PowerShell で、リポジトリのフォルダで打つ。

1. **デプロイ**（Actions の画面）:
   - マイグレーションが当たる。
   - `PRAGMA foreign_key_check` が空。
   - Worker が出る。
2. **T24**: サーバー用の Places API キーを、staging の secret `PLACES_SERVER_KEY` に入れる。
   - Cloudflare のダッシュボードの、Worker の「設定 → 変数とシークレット」で入れる。
   - D1 の編集だけのトークンでは入れられない。
3. **T23**: Cloudflare で D1 の編集だけの API トークン（期限つき）を作る（手順は `scripts/migrate/README.md`）。PC で、読むだけの確かめを流す（トークンとアカウント ID は画面で聞かれる）:

   ```powershell
   git pull
   pnpm install
   pnpm migrate:import staging --check
   ```

   期待: 画面に次のように出る（手元の D1 で試したときの形。staging は移行の前なので、件数は 0 で、DB の印は「なし」）。
   - 「接続: できた」。
   - 「テーブルを読める: 8 テーブル（…）」。
   - 「参照の検査（pragma_foreign_key_check）: 違反 0」。
   - 「番号の記録（sqlite_sequence）: 読める（… 行）」。

   後ろの2つが通れば、作り直しの決まった文（S-01、R-04）は、読む側では遠隔の D1 でも使える。通らなければ、画面の内容を Claude に渡す（別の書き方にする）。
4. **T16・T17**（place_id の付与と取り込み。T24 のキーが要るので、1つの流れにまとめた）: 次を順に流す。

   ```powershell
   pnpm migrate:local
   pnpm migrate:places
   ```

   - `migrate:local` は、旧 DB の書き出しと、移行データ・レポートを作る。テイクアウトの CSV は要らなくなった。
   - `migrate:places` で、店の確認のテーブルを作る（キーは T24 と同じものを入力）。
   - テーブルを Excel で確かめる。見るのは、要確認の店の place_id、非表示の印、新しい店の行。
   - 保存したら Excel を閉じる。
   - 新しい店を足したら、もう一度 `pnpm migrate:places` を流す（足した店のリンクから place_id を探す）。

   続けて、取り込みを試してから本当に取り込む。

   ```powershell
   pnpm migrate:import staging --data --places --rehearse-failure
   pnpm migrate:import staging --data --places
   ```

   期待:
   - 1つ目は「失敗した。理由はわざと入れた検査。件数は前と同じ」と出る。
   - 2つ目は、突き合わせがすべて「一致」になる。店の件数は、テーブルに書き足した新しい店の分だけ、移行データより多くてよい。
5. **定期の処理**: 取り込みの1〜2時間後に、2つを確かめる。
   - Workers Logs で、`job: "location-refresh"` の行を見る。`fetched` が増え、`failed`・`writeFailed`・`stopped` が無いこと。
   - 約1日後に `pnpm migrate:import staging --check` を流す。「place_id のある店のうち座標の無い店」が 0 に近づき、「place_id の確認で問題のある店」が出ないこと。
6. **CPU 時間**: Workers の metrics の画面で、定期の処理（Cron）の CPU 時間が 10ms に収まっていること（R-11）。
7. **片付け**: 使い終わった `.migration/` のファイルを消す。
   - 消すもの: `legacy-export/`・`dataset.json`・`import-*.sql`・`logs/`・`local-d1/`。
   - `dataset-report.json` は P7 の突き合わせで使うので、P7 まで残してよい（件数だけで、個人データを含まない）。
   - `izakaya-places.csv` は店を足すときに使うので残す（個人データを含まない）。

## 7. 公開の後に店を足す・非表示を変える（P8 の手順の下書き）

```powershell
pnpm migrate:places                           # 新しい店の行を足したテーブルから place_id を探す（移行データが無くても動く）
pnpm migrate:import production --places       # テーブルだけを取り込む（移行データは使わない）
pnpm migrate:import production --check        # 時々: place_id の確認で問題のある店を見る
```

- 新しい店の place_id を選び直した（前の店の行が無くなった）ときは、取り込みが「表示中の店がテーブルに無い」で止まり、前の店の番号を出す。前の店を非表示にしてよければ、`pnpm migrate:import production --places --hide-missing` で流し直す。
- 本番の D1 への最初の取り込み（P7）は、6 の T17 と同じ手順を `production` で行う。
- そのとき「印の無い DB に行がある」で止まったら、取り込みの前に本番でログインした・試しに書いた行がある。Claude に相談する。
