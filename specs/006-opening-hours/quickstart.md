# Quickstart: 営業時間と閉業（F6）の確かめ方

0 は関門1の前（試作。Nao の実機）、1〜5 はマージの前（作業環境と CI）、6 はマージの後（staging。Nao の実機）。中身の約束は [contracts/google.md](contracts/google.md)・[data-model.md](data-model.md)。

## 0. 試作で詳細の組み方を決める（関門1の前。research.md の R-06・plan の S-02）

1. Claude: `poc/staging` に main を取り込み、`/poc/hours` を足して push する（Nao の push の許可が要る）。
2. Nao: Actions の「Deploy staging」を `poc/staging` で実行する（マイグレーションは無い）。
3. Nao: スマホ（iPhone の Safari か Android の Chrome）とパソコンで、`/poc/hours?ids=<店の番号を2〜3>` と `?ids=…&locale=en` を開き、P1〜P4 を見比べる。見ること:
   - 曜日ごとの営業時間の出方（最初から開いているか、たためるか、今日が分かるか）。
   - 営業中かどうかが二重にならないか。
   - 写真のコラージュ・枚数のバッジ・ギャラリー・タブ・「Open in Maps」のボタンが出るか。写真を押して拡大するか。
   - 部品の高さと幅、日本語と英語、ライトとダーク（OS の設定）。
4. Nao: P1〜P4 のどれにするか（と、気になった点）を伝える。Claude は S-02 と research.md の R-06 に結果を書く（実データの値は書かない）。
5. Nao: 「Deploy staging」を main で実行し直す。

## 1. 準備と検査

```sh
pnpm install
pnpm exec prisma generate
pnpm db:reset
pnpm typecheck
pnpm test                  # 子の要素の組の単体テスト（test/place-elements.test.ts）を含む
pnpm check:forbidden
node scripts/check-migrations.ts   # マイグレーションは無い（変わらず通ること）
```

- 新しいセッションでは、作業の前に `.specify/feature.json` を `{"feature_directory":"specs/006-opening-hours"}` で作る。
- 期待: すべて通る。単体テストで、どの組にも評価・種類・価格帯・店名が無く、曜日ごとの営業時間が詳細の組にだけあること（FR-013）。

## 2. 画面を手元で見る

```sh
pnpm dev
```

- 手元にブラウザ用のキーが無いときは、どの画面の写真も代替の画像になる（F4 のまま）。部品の中身は 3 の E2E で確かめる。

## 3. E2E

```sh
pnpm test:e2e          # このコンテナでは PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium を付ける
node scripts/check-build-artifacts.ts --expect-present
```

期待（偽の Google の部品。contracts/google.md）:

- 6つの画面（居酒屋一覧・詳細・マイページのお気に入り・旅程表一覧・旅程表の詳細・マイページの旅程表）で、写真の部品の直下の子に `gmp-place-rating`・`gmp-place-type`・`gmp-place-price`・`gmp-place-name` が無く、`gmp-place-media`・`gmp-place-open-now-status`（P4 の詳細の写真は除く）・`gmp-place-attribution` がある（US2）。
- 詳細だけに `gmp-place-opening-hours` を持つ部品がある。詳細以外の画面には無い（FR-010）。
- 詳細で、部品が失敗したとき（`photo-error`。A2 なら `hours-error` も）、店名・タグ・3つのボタン・紹介文が出る。A2 の `hours-error` では、写真は残り、営業時間の枠だけが出ない（FR-005）。
- 日本語と英語で同じ。言語を切り替えると、詳細を読み込み直して部品を作り直す（US1 の6）。
- 一覧のスクロールの前に作る部品の数（スマホ 4・パソコン 12 以下）は、今までどおり。
- Google の3つのホストへの要求が0件。

## 4. ビルドの出力

```sh
CLOUDFLARE_ENV=production pnpm build
node scripts/check-build-artifacts.ts
```

期待: テスト用ログインと偽の Google が入っていない。

## 5. 撮影

```sh
pnpm db:reset
SCREENSHOTS_DIR=specs/006-opening-hours/screenshots pnpm screenshots --grep @f6   # JPEG。合成データだけ。このコンテナでは PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium を付ける
```

- 居酒屋一覧・詳細・マイページ・旅程表一覧・旅程表の詳細を、ライト／ダーク × 日本語／英語で撮る。Google の部品は偽の姿（子の要素の名前が分かる形）で撮る。本物の営業時間は 6 で見る。

## 6. マージの後（staging。Nao が実機で。結果は docs/staging-checks.md の F6）

1. Actions で「Deploy staging」を main で実行する（マイグレーションは無い）。
2. 居酒屋の詳細で、本物の曜日ごとの営業時間と、営業中かどうかが、日本語と英語で出る（S-02 で決めた形）。写真を押しても拡大しない。帰属が見え、部品の上に文字が重ならない。
3. 6つの画面の写真の部品に、評価・種類・価格帯と Google の表記の店名が出ない。
4. 営業時間の情報が無い店、臨時休業・閉店の店があれば、部品が何を出すか（記録だけ。合否にしない）。
5. Google Cloud で、Places UI Kit の件数が見積もり（research.md の R-02）から大きく外れない（数日分か月末）。
