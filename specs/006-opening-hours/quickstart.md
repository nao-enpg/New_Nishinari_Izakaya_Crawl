# Quickstart: 営業時間と閉業（F6）の確かめ方

0 は関門1の前（試作。Nao の実機）、1〜5 はマージの前（作業環境と CI）、6 はマージの後（staging。Nao の実機）。中身の約束は [contracts/google.md](contracts/google.md)・[data-model.md](data-model.md)。

## 0. 試作で詳細の組み方を決める（関門1の前。research.md の R-06・plan の S-02。済み）

- 2026-12-12: Claude が `poc/staging` に main を取り込み（済んだ F5 の T14 の試作を外した）、`/poc/hours` を足した。Nao が staging でスマホとパソコンで P1〜P4 を見て、**P2（A1）を選んだ**。文書を P2 に合わせて直した（直したところの独立したレビューは、Nao の判断で飛ばした）。
- 残り（Nao）: 「Deploy staging」を main で実行し直す（staging を試作から main に戻す）。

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

- 6つの画面（居酒屋一覧・詳細・マイページのお気に入り・旅程表一覧・旅程表の詳細・マイページの旅程表）で、写真の部品の直下の子に `gmp-place-rating`・`gmp-place-type`・`gmp-place-price`・`gmp-place-name` が無く、カードの部品（`gmp-place-details-compact`）の直下に `gmp-place-media`・`gmp-place-open-now-status`・`gmp-place-attribution` がある。詳細の部品（`gmp-place-details`）の直下に `gmp-place-media`・`gmp-place-opening-hours`・`gmp-place-attribution` があり、`gmp-place-open-now-status` が無い（US2）。
- 詳細だけに `gmp-place-opening-hours` を持つ部品がある。詳細以外の画面には無く、`gmp-place-details` も作らない（FR-010）。詳細の `gmp-place-details-compact` は0。
- 詳細で、部品が失敗したとき（`photo-error`・`fail`）、写真の場所は代替の画像になり（営業時間も出ない）、店名・タグ・3つのボタン・紹介文が出る。知らせは出ない（FR-005）。
- どの画面でも、`gmp-place-details-compact` の直下に `gmp-place-opening-hours` が無い。
- 写真の場所の中が、自前の枠の div 1つと、Google の要素（`gmp-` で始まる要素とその子孫）と偽の箱だけで、自前の文言や要素が無い（詳細は US1 の3・4、カードは US1 の3）。
- 詳細を開いて部品ができた後に、`localStorage`・`sessionStorage` のキーが、E2E の指示（`e2e.` で始まるキー）だけ（SC-005）。最初に開いたページで、移動や読み込み直しの前に確かめる（アプリが今まで使っているキーのうち、`ScrollRestoration` の `react-router-scroll-positions` はページを離れるときに `sessionStorage` に書かれ、ログインの途中の `firebase:` で始まる値はログインのときだけ書かれる）。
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

- `e2e/screenshots.spec.ts` に F6 の撮影（テストの名前に `@f6`）を足してから流す。
- 居酒屋一覧・詳細・マイページ・旅程表一覧・旅程表の詳細を、ライト／ダーク × 日本語／英語で撮る。Google の部品は偽の姿（子の要素の名前が分かる形）で撮る。本物の営業時間は 6 で見る。
- F4 の撮影（`--grep @f4`）が、`settlePhotos` の直しの後も通ることを確かめる。

## 6. マージの後（staging。Nao が実機で。結果は docs/staging-checks.md の F6）

1. Actions で「Deploy staging」を main で実行する（マイグレーションは無い）。
2. 居酒屋の詳細で、写真の部品の中に、本物の曜日ごとの営業時間が、日本語と英語で出る（S-02 の P2。試作で見たのと同じ形）。写真を押しても拡大しない。帰属が見え、部品の上に文字が重ならない。
3. 6つの画面の写真の部品に、評価・種類・価格帯と Google の表記の店名が出ない。カード（詳細以外の5つの画面）には、今までどおり営業中かどうかと次の時刻が出る。
4. 詳細の営業時間の部品が、今が営業中かどうかを出すか。営業時間の情報が無い店、臨時休業・閉店の店があれば、部品が何を出すか（どれも記録だけ。合否にしない。自前では足さない〈FR-002〜FR-004〉）。
5. Google Cloud で、Places UI Kit の件数が見積もり（research.md の R-02）から大きく外れない（数日分か月末）。
