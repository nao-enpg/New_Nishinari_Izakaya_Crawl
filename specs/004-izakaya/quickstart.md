# Quickstart: 居酒屋（F4）の確かめ方

**Plan**: [plan.md](plan.md) | 1〜6 はマージの前（作業環境か手元の PC）、7 はマージの後（staging）。合成データだけを使う。

## 1. 準備

```sh
pnpm install
pnpm exec prisma generate
pnpm db:reset          # 手元の D1 を作り直し、マイグレーションと合成データ（F4 で店とお気に入りを足した）を入れる
```

- F4 はマイグレーションを足さない（`node scripts/check-migrations.ts` は F3 のままで通る）。
- 手元で本物の地図と写真を見るときだけ、`.dev.vars` に `MAPS_BROWSER_KEY` を入れる（コミットしない。リファラーを `localhost` に制限した開発用のキー）。`MAPS_MAP_ID` は `wrangler.jsonc` の最上位に `DEMO_MAP_ID`（Google の開発用の値）がある。キーが無ければ、写真は代替の画像、地図は出ない（それで正しい）。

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

- 一覧: 載せている店だけが表示順に出る。店名検索（前後の空白、`%`・`_`・`\`、英字の大文字・小文字）、タグの AND、組み合わせ、検索解除と絞り込み解除がもう一方の条件を残す、「検索解除」で入力欄が空になる、欄が一覧の中の移動で開いたまま、ほかのパラメータの無視、数でないタグの値で0件、英語の文言と `lang="ja"`。
- 詳細: 3つのボタンの URL と新しいタブ、紹介文の無い店、存在しない番号・`01` の形・載せていない店の 404。
- お気に入り: ハートで登録と解除（ページを移らない）、続けて押しても1件、読み直しても残る、未ログインはハートが無い、JavaScript が無いときのフォーム、`GET /favorites` が 404 のエラーページ。ハートのテストは、テストごとに新しい人でログインする（合成のユーザー1のお気に入りを変えない）。
- マイページ: 見出しとカードの並び（「戻る」が最後）、載せていない店が出ない。
- 地図: 一覧を開いただけでは `__e2eGoogle.maps` が 0 で `libraries` に `maps`・`marker` が無い（写真のための `places` は別）、開くと地図が1つ・ピンが有効な座標の店だけ、閉じて開いても `maps` が 1 のまま、条件を変えるとピンが合う、ピンで詳細へ、`e2e.google=fail` で地図の場所が出ない。
- 写真の部品: 画面に入るまで `placeElements` に入らない、一覧を開いた直後の数が上限以下（スマホ 4、パソコン 12）、失敗で代替の画像。
- 近い10件: 位置情報を合成の座標にして、条件に合う近い10件、要求の URL に座標が無い、押したときに `.data` の要求が出ない、条件を変えるとふつうの一覧、「戻る」で前の一覧（一覧の loader を呼ばない）、拒否と使えないときの知らせ。
- 座標の付いた URL: `/izakayas?lat=…&lng=…&locale=en` と `/izakayas/?lat=…` が 302 で、`lat`・`lng` を外した URL に移る（`http://localhost` のまま）。

## 4. 手元で触る（任意）

```sh
pnpm dev
```

- `http://localhost:5173/izakayas` を開き、検索・タグ・ハート（テスト用ログインは E2E のビルドだけなので、手元では Google ログインの設定が要る）を触る。
- 近い10件は、ブラウザの開発者の道具で位置情報を西成の合成の座標にして確かめる。

## 5. 画面の撮影（関門2）

```sh
pnpm db:reset
SCREENSHOTS_DIR=specs/004-izakaya/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f4
```

- `specs/004-izakaya/screenshots/` に、contracts/screens.md の「撮影」の画面を、ライト／ダーク × 日本語／英語で撮る。合成データと偽の Google の姿。
- F4 の撮影は、テストの名前に `@f4` を付けて分けてある（`e2e/screenshots.spec.ts`）。`SCREENSHOTS_DIR` と `--grep @f4` を付けないと、F1 の既定の保存先（`specs/001-foundation/screenshots/`）にすべての画面を撮り、F1 の画像を上書きする（2026-12-07、T059 で直した）。
- 偽の Google の写真の部品は `place_id`（合成の値）の文字だけ、地図はピンの店名を並べた箱で、本物の見た目ではない。本物の部品と地図の見た目と帰属は、マージの後に staging で確かめる（7）。
- スマホ幅はページ全体を撮るので、マイページの背景の写真（`position: fixed`）は最初の画面の高さの分だけに写る（実際の画面では、スクロールしても背景に残る）。

## 6. CI

- Actions の「CI」を手動で動かす（`check` と `e2e`）。流したコミットと結果を PR の本文に書く。

## 7. マージの後（staging。Nao）

前に済ませること（Nao。値はここにも PR にも書かない）:

1. Google Cloud のコンソールで、Maps JavaScript API と Places UI Kit が有効になっていることを確かめる（無ければ有効にする）。
2. T11 で Map ID（JavaScript・ベクター）を作り、値を Claude に教える。Claude が `wrangler.jsonc` の `env.staging.vars.MAPS_MAP_ID` に入れる PR（小さな修正）を作る。
3. staging 用のブラウザ用キーを作るか選び、制限を付ける: アプリの制限は HTTP リファラー（staging のホストだけ。`https://<staging のホスト>/*`）、API の制限は Maps JavaScript API と Places UI Kit だけ。キーはページに入ってブラウザに渡るので、守るのはこの制限（research.md S-07）。
4. staging の secret `MAPS_BROWSER_KEY` に、そのキーを入れる（`wrangler secret put MAPS_BROWSER_KEY --env staging`）。
5. 「Deploy staging」を main で動かす。

1. 一覧で、本物の写真の部品が出る（写真・評価・種類・価格帯・営業中かどうか・Google の帰属。**部品の中に店名が出ない**。S-03）。写真を押しても拡大しない・詳細に移らない（S-04）。ブラウザのコンソールに、Google の読み込みのエラー（版の経路やキーの制限）が無い。
2. 地図を開くと本物の地図とピン（Map ID の新しいピン）。ピンを押すと詳細へ。**マウスとキーボードの両方**で確かめる（Tab でピンに移り、Enter で詳細へ。`gmpClickable: true`。T061 のレビューの 8）。
3. 旧ユーザーでログインすると、旧サイトのお気に入りがマイページに出る（件数と合否だけを記録する。実データの値は書かない）。
4. 近い10件が、スマホで出る。拒否したときの知らせ。
5. Workers Logs で、一覧の要求の行に現在地の座標が無いこと。`/izakayas?lat=1&lng=1` と `/izakayas/?lat=1&lng=1`（合成の値）を開き、302 で移ること、その要求の行が Workers Logs に無いこと（R-13）。
6. **CPU 時間（S-08 の合否。T25。R-17）**: デプロイの直後（冷えた状態）と、続けて開いた後（暖まった状態）に、一覧（条件なし・タグ3つ・ログイン中）をそれぞれ 5 回ほど開く。Workers の metrics で、CPU の上限を超えたエラー（1102）の数と、CPU 時間の中央値・最大を記録する。**1102 が0件で、中央値が 5ms 以下なら合格**。1102 が1件でもあれば不合格で、本番の前に Nao が「有料プランに入る」か「一覧の作りを変える」を決める。詳細・マイページ・お気に入りの CPU 時間も記録する。
7. Google Cloud のコンソールで、Places UI Kit と Dynamic Maps の件数が見積もり（R-18）と大きく違わないこと。写真だけの画面で Dynamic Maps が数えられていないこと。
8. ブラウザの開発ツールの通信の欄で、一覧の「近い10件」を押す前後と、「戻る」の前後に、写真の部品の問い合わせ（Places の要求）が、画面に新しく入ったカードの分だけ増えること（並べ替えで、残ったカードの部品が問い合わせ直していないこと。T061 のレビューの 9）。増えていれば、件数を記録して Nao に知らせる（R-18 の見積もりの見直し）。

結果は `docs/staging-checks.md` の F4 に書く（実データの値は書かない）。
