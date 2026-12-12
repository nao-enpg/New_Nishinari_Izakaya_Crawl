# Quickstart: 居酒屋一覧の段階表示（F8）の確かめ方

1〜5 はマージの前（作業環境と CI）、6 はマージの後（staging。Nao の実機）。中身の約束は [contracts/http.md](contracts/http.md)・[contracts/screens.md](contracts/screens.md)・[contracts/head.md](contracts/head.md)・[data-model.md](data-model.md)。

## 0. 準備

```sh
pnpm install
pnpm exec prisma generate
pnpm db:reset        # 手元の D1 を作り直し、合成データ（F8 で足した10店を含む。data-model.md の 6）を入れる
```

- 新しいセッションでは、作業の前に `.specify/feature.json` を `{"feature_directory":"specs/008-izakaya-list-more"}` で作る。
- マイグレーションは無い（`node scripts/check-migrations.ts` は変わらず通ること）。

## 1. 検査

```sh
pnpm typecheck
pnpm test                  # 単体（parseShown・withShown・withoutShown・izakayasMoreHref・listMoreState・buildMeta・shouldSendPageView）
pnpm test:scripts          # 合成データ（載せている店 25、座標とタグの前提）
pnpm check:forbidden
node scripts/check-migrations.ts
```

## 2. E2E

```sh
pnpm build:e2e && pnpm test:e2e
```

期待（`e2e/izakaya-list-more.spec.ts` と直した既存の E2E）:

- 最初は10件と「25件中10件を表示」「次の10件を表示」。押すと20件、「残りの5件を表示」。押すと25件、ボタンが消え、「25件中25件を表示」。
- 押しても `.data` の要求が出ず、page_view の数が増えない。URL は `shown=20` → `shown=30`（`#` なし）で、履歴の数が増えない。言語の指定の無い `/izakayas` で開いて押しても同じ（変わるのは `shown` だけ）。素早く2回押すと30件（同じ店が重ならない）。
- 押しても地図のピンを立て直さない。
- ボタンと件数の文の色のコントラスト（ライトとダーク、日本語と英語）。
- 押した後のフォーカスは、足した最初の店の見出しのリンク。
- 写真の部品: スマホの幅で最後までスクロールしても 10 個以下、押した後も 20 個以下。前の部品は作り直さない。
- 読み直し・詳細から「戻る」・言語の切り替えで件数が残り、検索・タグ・解除で10件に戻る。
- JavaScript を止めると、ボタンは `#izakaya-<番号>` 付きのリンクとして動く。
- 地図のピンは最初から座標のある全店。近い10件は今のまま（ボタンと件数の文が無い）。
- canonical と og:url に `shown` が無い。

Chromium を取れない環境では E2E を流さず、GitHub Actions の CI に任せる。

## 3. 撮影

```sh
SCREENSHOTS_DIR=specs/008-izakaya-list-more/screenshots pnpm screenshots --grep @f8
```

## 4. CPU（手元）

- F5 の R-12 と同じ手元の計り方で、`shown` なしの一覧と、全件（`shown=30`）の一覧を比べ、F4 の全店の一覧より下がることを記録する（research.md R-08）。

## 5. 文書

- `docs/architecture.md` の 3 節（loader を呼ばない移動に「次の10件を表示」を足す）・4 節（R05 の `shown`）・5 節（一覧のカードと写真の要素の数）・7 節（日次の上限）・10 節（page_view を送る時、canonical）、`docs/poc/2026-11-14-cost-estimate.md`（一覧の写真の部品）を直したこと。

## 6. マージの後（staging。Nao）

- 実機（iPhone の Safari、Android の Chrome）で、「次の10件を表示」、詳細から「戻る」で位置と件数が戻ること、読み直し、言語の切り替え。
- 読み上げ（iPhone の VoiceOver。できれば NVDA も）で、押した後に件数の文の変化（「25件中20件を表示」など）が読まれること。フォーカスの移動の読み上げに飲まれて読まれなければ、フォーカスを1フレーム遅らせる修正の PR を出す（コードのレビューの低-2）。
- F4 の S-08 と同じ基準で CPU を測る（1102 が0件、中央値 5ms 以下）。
