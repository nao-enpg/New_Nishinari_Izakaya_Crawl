# Quickstart: 戻ったときに呼び直さない（F19）

## 1. 手元の検査（マージの前）

```sh
pnpm typecheck
pnpm test
pnpm check:forbidden
CLOUDFLARE_ENV=production pnpm build && pnpm check:build
pnpm test:e2e
```

## 2. 手元の画面（`pnpm dev`、合成データ。スマホの幅。開発者ツールのネットワークで `.data` を見る）

1. 居酒屋一覧で「次の10件を表示」を押して下へ送る → 店の詳細 → 戻る → 同じ20件・同じ位置。`.data` の要求が出ない。
2. 一覧でハートを押して登録 → 店の詳細 → 戻る → 一覧のハートが登録済み（`.data` が出る）。
3. 下のナビの「さがす」で一覧を開き直す → `.data` が出て、新しい並び。
4. ログインして旅程表一覧 → 旅程表の「見る」 → 戻る → `.data` が出ない。旅程表の詳細 → 店の「詳細」 → 戻る → 出ない。
5. マイページ → お気に入りの店 → 戻る → 出ない。

## 3. マージの後（staging。結果は `docs/staging-checks.md`）

1. 2 の 1・2 を staging で確かめる（Nao のスマホ。iPhone の Safari の戻るの身ぶり）。
2. P7 の C-3-2 の確かめ（一覧の HTML の `cf-cache-status` が `HIT` でない）は、P7 の手順のまま。
