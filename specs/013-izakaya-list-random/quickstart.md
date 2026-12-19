# Quickstart: 居酒屋一覧のランダムな並び（F13）

## 1. 手元の検査（マージの前）

```sh
pnpm typecheck
pnpm test
pnpm check:forbidden
CLOUDFLARE_ENV=production pnpm build && pnpm check:build
pnpm test:e2e
```

## 2. 手元の画面（`pnpm dev`、合成データ）

1. ヘッダーの「店を探す」で一覧を開く → URL に `random=<数>` が入り、「戻る」で前の画面に戻る（履歴が増えていない）。
2. もう一度ヘッダーから開く → 種と並びが変わる。
3. 「次の10件を表示」を2回押す → 出た店に重なりが無い。読み直し・言語の切り替え・詳細から「戻る」で、同じ並びと件数。
4. タグを押す → 種が残り、10件に戻る。
5. `<head>` の canonical に `random` と `shown` が無い。

## 3. マージの後（staging。結果は `docs/staging-checks.md`）

1. 2 の 1〜4 を staging で確かめる（スマホ）。
2. 一覧の CPU（F4 の S-08 の基準）が合格のまま。
