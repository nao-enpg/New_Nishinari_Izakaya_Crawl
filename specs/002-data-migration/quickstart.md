# Quickstart: データ層と移行（F2）の確かめ方

**Feature**: F2 | **Plan**: [plan.md](plan.md)

F2 ができたことを確かめる手順。中身の約束は [contracts/](contracts/) と [data-model.md](data-model.md) を見る。実データは使わない（1〜4）。実データを扱う 5 は Nao の PC と staging だけ。

## 前提

- Node 26 と pnpm 12（`packageManager` で固定）。クラウドのセッションでは Node 22 でも動く（`node:sqlite` も使える。CLAUDE.md）。
- `pnpm install` と `pnpm exec prisma generate` 済み。Prisma のエンジンを取りに `binaries.prisma.sh` に届くこと（T27。`PRISMA_SCHEMA_ENGINE_BINARY` は付けない）。
- Google への通信は要らない（テストでは `fetch` を差し替える）。

## 1. 検査（push の前に毎回）

```sh
node scripts/check-migrations.ts   # スキーマとマイグレーションの食い違い・参照の動作・作り直しの検査
pnpm check:forbidden
pnpm typecheck
pnpm test                          # workerd（取り込み・定期の処理・決まり・マイグレーション・合成データ）と Node（道具・検査）
pnpm build
```

期待: すべて成功。`check-migrations.ts` は6項目に「OK」を出す（[contracts/checks-and-seed.md](contracts/checks-and-seed.md)）。

## 2. マイグレーションと合成データを手元の D1 に入れる

```sh
rm -rf .wrangler/state        # 手元の D1 を空にする（任意）
pnpm db:migrate:local
pnpm db:seed
pnpm db:seed                  # 2回目も同じ結果
pnpm exec wrangler d1 execute DB --local --command "SELECT count(*) AS n FROM izakayas"
pnpm exec wrangler d1 execute DB --local --command "PRAGMA foreign_key_check"
```

期待: 合成データの件数が出る。`foreign_key_check` は空。合成データの特徴（FR-040）はテストが確かめる。

## 3. 取り込みの道具を合成の移行データで試す（任意。手元だけ）

```sh
rm -rf .wrangler/state && pnpm db:migrate:local
node scripts/seed/write-synthetic-dataset.ts .migration/dataset.json   # 合成の移行データ（実データではない）
pnpm migrate:import local
pnpm migrate:import local     # 2回目: 「変わった行 0」と「一致」
pnpm db:seed                  # 移行データの印の DB なので止まる（S-07）
```

期待: 突き合わせがすべて「一致」。合成データは止まる。試した後は `.migration/dataset.json` を消す。

## 4. 定期の処理を手元で呼ぶ（任意）

```sh
pnpm db:seed
pnpm dev
# 別の端末で
curl "http://localhost:5173/cdn-cgi/handler/scheduled?cron=23+*+*+*+*"
```

期待: キーが無いので、30 日を過ぎた座標（合成データに1店）だけが消え、`"keyMissing":true` のログが1行出る（座標・店名は出ない）。

## 5. マージの後（spec の Assumptions。`docs/staging-checks.md` に件数と合否だけを書く）

実装の前に済ませること（tasks の最初に入れる）:

- **T13 の残り**（Claude。Nao はキーを登録のフォームに入れる）: Claude の作業環境から数件の Text Search を呼び、`googleMapsUri` に `cid=` が入るかを確かめる。結果は research.md S-05 と STATUS.md に書く。

マージして main で Deploy staging を動かした後（Nao が行い、結果の件数と合否を Claude に渡す）:

1. **デプロイ**: マイグレーションが当たり、`PRAGMA foreign_key_check` が空で、Worker が出ること（Actions の画面）。
2. **T24**: サーバー用の Places API キーを staging の secret `PLACES_SERVER_KEY` に入れる（Cloudflare のダッシュボードか `wrangler secret put PLACES_SERVER_KEY --env staging`）。
3. **T23**: Cloudflare で D1 の編集だけの API トークン（期限つき）を作る（手順は `scripts/migrate/README.md`）。PC で、読むだけの確かめを流す（トークンとアカウント ID は画面で聞かれる）:

   ```powershell
   pnpm migrate:import staging --check
   ```

   期待: 「接続: OK」「表を読める: OK」「参照の検査の書き方（`pragma_foreign_key_check`）: OK」。3つ目が通れば、作り直しの検査（S-01）は遠隔の D1 でも使える。通らなければ画面の内容を Claude に渡す（別の書き方にする）。
4. **T17**: `git pull` → `pnpm migrate:local`（旧 DB の書き出しと移行データ。テイクアウトの CSV は要らなくなった）→ `pnpm migrate:import staging --rehearse-failure`（「失敗した。件数は前と同じ」と出る）→ `pnpm migrate:import staging`。突き合わせがすべて「一致」（店の件数は、表に書き足した新しい店の分だけ移行データより多くてよい）。
5. **T16**: `pnpm migrate:places`（キーは T24 と同じものを入力）→ 表を Excel で確かめる（要確認の店の place_id、非表示の印、新しい店の行）→ もう一度 `pnpm migrate:places`（足した新しい店のリンクを探す）→ `pnpm migrate:import staging`。
6. **定期の処理**: T16 の取り込みの1〜2時間後に、Workers Logs で `job: "location-refresh"` の行を見る（`fetched` が増え、`failed`・`stopped` が無い）。約1日で、place_id のある店の座標がそろう（`SELECT count(*) FROM izakayas WHERE place_id IS NOT NULL AND lat IS NULL` が 0 に近づく）。
7. **CPU 時間**: Workers の metrics の画面で、定期の処理（Cron）の CPU 時間が 10ms に収まっていること（R-11）。
8. 使い終わった `.migration/` のファイルを消す（`izakaya-places.csv` は店を足すときに使うので残してよい。個人データを含まない）。
