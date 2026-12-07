# Quickstart: 居酒屋（F4）の確かめ方

**Plan**: [plan.md](plan.md) | 1〜6 はマージの前（作業環境か手元の PC）、7 はマージの後（staging）。合成データだけを使う。

## 1. 準備

```sh
pnpm install
pnpm exec prisma generate
pnpm db:reset          # 手元の D1 を作り直し、マイグレーションと合成データ（F4 で店とお気に入りを足した）を入れる
```

- F4 はマイグレーションを足さない（`node scripts/check-migrations.ts` は F3 のままで通る）。
- 手元で本物の地図と写真を見るときだけ、`.dev.vars` に `MAPS_BROWSER_KEY` を入れ、`wrangler.jsonc` の最上位に `MAPS_MAP_ID` を一時的に足す（コミットしない）。無ければ、写真は代替の画像、地図は出ない（それで正しい）。

## 2. 検査

```sh
pnpm typecheck
pnpm test                  # 単体・結合（ローカルの D1）・Node の設定の約束
pnpm check:forbidden
node scripts/check-migrations.ts
CLOUDFLARE_ENV=production pnpm build && node scripts/check-build-artifacts.ts   # 偽の Google とテスト用ログインが入っていない
```

期待: すべて通る。結合テストは D1 をモックにしない。

## 3. E2E（偽の Google と位置情報の差し替え）

```sh
pnpm db:reset
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e   # この作業環境。CI と手元の PC では変数を付けない
node scripts/check-build-artifacts.ts --expect-present
```

確かめること（spec の US1〜US6。research.md R-19）:

- 一覧: 載せている店だけが表示順に出る。店名検索（前後の空白、`%`・`_`・`\`、英字の大文字・小文字）、タグの AND、組み合わせ、検索解除と絞り込み解除がもう一方の条件を残す、欄が一覧の中の移動で開いたまま、ほかのパラメータの無視、英語の文言と `lang="ja"`。
- 詳細: 3つのボタンの URL と新しいタブ、紹介文の無い店、存在しない番号と載せていない店の 404。
- お気に入り: ハートで登録と解除（ページを移らない）、続けて押しても1件、読み直しても残る、未ログインはハートが無い、JavaScript が無いときのフォーム。
- マイページ: 見出しとカードの並び、載せていない店が出ない。
- 地図: 一覧を開いただけでは `__e2eGoogle.loads` が 0、開くと地図が1つ・ピンが有効な座標の店だけ、閉じて開いても `maps` が 1 のまま、条件を変えるとピンが合う、ピンで詳細へ、`e2e.google=fail` で地図の場所が出ない。
- 写真の部品: 画面に入るまで `placeElements` に入らない、失敗で代替の画像。
- 近い10件: 位置情報を合成の座標にして、条件に合う近い10件、要求の URL に座標が無い、条件を変えるとふつうの一覧、「戻る」で前の一覧、拒否と使えないときの知らせ。
- 現行の形の URL: `/izakayas?lat=…&lng=…&locale=en` が 302 で `/izakayas?locale=en` に移る。

## 4. 手元で触る（任意）

```sh
pnpm dev
```

- `http://localhost:5173/izakayas` を開き、検索・タグ・ハート（テスト用ログインは E2E のビルドだけなので、手元では Google ログインの設定が要る）を触る。
- 近い10件は、ブラウザの開発者の道具で位置情報を西成の合成の座標にして確かめる。

## 5. 画面の撮影（関門2）

```sh
pnpm db:reset
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots
```

- `specs/004-izakaya/screenshots/` に、contracts/screens.md の「撮影」の画面を、ライト／ダーク × 日本語／英語で撮る。合成データと偽の Google の姿。

## 6. CI

- Actions の「CI」を手動で動かす（`check` と `e2e`）。流したコミットと結果を PR の本文に書く。

## 7. マージの後（staging。Nao）

前に済ませること: T11 で Map ID を作り、`wrangler.jsonc` の `env.staging.vars.MAPS_MAP_ID` に入れる PR（小さな修正）、staging の secret `MAPS_BROWSER_KEY` を入れる（そのキーに、HTTP リファラー〈staging のホストだけ〉と API〈Maps JavaScript API・Places UI Kit〉の制限が付いていること）。「Deploy staging」を main で動かす。

1. 一覧で、本物の写真の部品が出る（写真・評価・種類・価格帯・営業中かどうか・Google の帰属。**部品の中に店名が出ない**。S-03）。
2. 地図を開くと本物の地図とピン（Map ID の新しいピン）。ピンを押すと詳細へ。
3. 旧ユーザーでログインすると、旧サイトのお気に入りがマイページに出る（件数と合否だけを記録する。実データの値は書かない）。
4. 近い10件が、スマホで出る。拒否したときの知らせ。
5. Workers Logs で、一覧の要求の行に現在地の座標が無いこと。`/izakayas?lat=1&lng=1`（合成の値）を開き、302 で移ること、その要求の行が Workers Logs に無いこと（R-13）。
6. Workers の metrics で、一覧・詳細・マイページ・お気に入りの CPU 時間（中央値と遅いほう。T25。R-17）。
7. Google Cloud のコンソールで、Places UI Kit と Dynamic Maps の件数が見積もり（R-18）と大きく違わないこと。写真だけの画面で Dynamic Maps が数えられていないこと。

結果は `docs/staging-checks.md` の F4 に書く（実データの値は書かない）。
