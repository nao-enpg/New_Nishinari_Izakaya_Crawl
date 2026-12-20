# Quickstart: 居酒屋一覧の上の操作の整理（F20）

## 1. 手元の検査（マージの前）

```sh
pnpm typecheck
pnpm test
pnpm check:forbidden
CLOUDFLARE_ENV=production pnpm build && pnpm check:build
pnpm test:e2e
```

## 2. 手元の画面（`pnpm dev`、合成データ。スマホの幅）

1. 一覧を開く → 何も押さずに、店名の欄・「タグ」「近くの10件」「地図」・件数が見える。
2. 「タグ」→ タグを2つ選ぶ → 欄は開いたまま、件数の横にタグが2つ、「タグ」に 2。
3. 店名を入れて「検索」→ 件数の横に店名も出て、「すべて解除」が出る。タグを1つ外す → そのタグだけ外れる。「すべて解除」→ 条件が無くなり、並びは同じ種のまま。
4. 「地図」→ 地図が開き、ボタンが光る。もう一度で閉じる。「近くの10件」→ 近い順の10件、件数の所が「現在地から近い10件」。
5. 「次の10件を表示」→ 店の詳細 → 戻る → 同じ20件（F19）。

## 3. マージの後（staging。結果は `docs/staging-checks.md`）

1. 2 の 1〜4 を staging で確かめる（Nao のスマホ。iPhone の Safari）。
