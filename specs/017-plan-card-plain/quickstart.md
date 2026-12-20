# Quickstart: 旅程表の詳細の店のカードを写真なしにする（F17）

## 1. 手元の検査（マージの前）

```sh
pnpm typecheck
pnpm test
pnpm check:forbidden
CLOUDFLARE_ENV=production pnpm build && pnpm check:build
pnpm test:e2e
```

## 2. 手元の画面（`pnpm dev`、合成データ）

1. 合成のユーザーでログインし、店の入った自分の旅程表を開く（スマホの幅）→ 店のカードに写真が無く、店名と「詳細」「削除」「上へ」「下へ」だけ。1画面に3枚以上のカードが入る。
2. 開発者ツールの「ネットワーク」で、`maps.googleapis.com` への要求が無い。
3. ドラッグ（長押し）と「上へ」「下へ」で並べ替え、読み直しても並びが保たれる。「削除」で店が外れる。
4. 載せていない店の入った旅程表 → 店名がリンクでなく「今は見られない店」の印、「詳細」が無い、写真の場所の画像も無い。
5. 旅程表の一覧（`/plans`）とマイページの旅程表のカードには、写真が今までどおり出る。

## 3. マージの後（staging。結果は `docs/staging-checks.md`）

1. 2 の 1〜5 を staging で確かめる（Nao のスマホ）。
2. 任意: Google Cloud のコンソールで、旅程表の詳細だけを開いた時間に Places UI Kit の件数が増えないこと。
