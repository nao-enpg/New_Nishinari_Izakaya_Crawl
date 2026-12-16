# Quickstart: 西成おぢに相談（F10）の確かめ方

1〜5 はマージの前（作業環境と CI）、6〜8 はマージの後（staging。Nao の作業と実機）。中身の約束は [contracts/http.md](contracts/http.md)・[contracts/gemini.md](contracts/gemini.md)・[contracts/screens.md](contracts/screens.md)・[data-model.md](data-model.md)。

## 0. 準備

```sh
pnpm install
pnpm exec prisma generate
pnpm db:reset        # 手元の D1 を作り直し、マイグレーション 0003 と合成データを入れる
```

- 新しいセッションでは、作業の前に `.specify/feature.json` を `{"feature_directory":"specs/010-oji-consult"}` で作る。
- 手元で本物の Gemini を試すときだけ、`.dev.vars` に `GEMINI_API_KEY` を書く（git は無視する。値をチャットやリポジトリに書かない）。無ければシートは「おぢは休み」になる。

## 1. 検査

```sh
pnpm typecheck
pnpm test                  # 単体と D1 の結合（回数の上限・二重送信・持ち主・選択肢に無い答え・Gemini の答えの検査・要求にユーザーの値が無いこと）
pnpm check:forbidden
node scripts/check-migrations.ts
```

## 2. E2E

```sh
pnpm build:e2e && pnpm test:e2e
```

- Gemini は差し替え（外に通信しない）。相談の流れ、失敗・時間切れ・形の崩れの知らせ、上限、未ログイン、フォーカス、コントラスト、ボタンの位置。

## 3. ビルドの検査

```sh
CLOUDFLARE_ENV=staging pnpm build && pnpm check:build
```

- 差し替えのモジュールと、ブラウザ向けの出力の Gemini の参照が無いこと。

## 4. CPU（手元）

- `wrangler dev` で、おすすめまでの相談を流し、各要求の CPU が 10ms に収まることを見る（research.md R-08）。

## 5. 撮影

```sh
pnpm screenshots
```

- 絵は仮の絵で撮る（S-05）。

## 6. staging の Gemini の設定（マージの後。Nao）

1. Google AI Studio で、このプロジェクトの月の支払いの上限が5ドルになっていることを確かめる。
2. staging の Worker に secret を入れる（値は画面に出さない）:

   ```sh
   pnpm exec wrangler secret put GEMINI_API_KEY --env staging
   ```

3. 本番は公開の準備（P7）のときに同じ手順で入れる。

## 7. おぢの絵（S-05 がおすすめのとおりなら。Nao、PC で1回）

1. いらすとやの絵を、高さ 124px の PNG に縮める（例: `sips --resampleHeight 124 stand1_front07_ojisan.png --out oji.png`）。
2. GitHub の secret に入れる（リポジトリには入れない）:

   ```sh
   base64 -i oji.png | gh secret set OJI_IMAGE_PNG_BASE64 --repo nao-enpg/New_Nishinari_Izakaya_Crawl
   ```

3. 次のデプロイ（Deploy staging）から本物の絵が出る。手元から `scripts/deploy.sh` を流すときは、同じ値を環境変数 `OJI_IMAGE_PNG_BASE64` に入れる。

## 8. staging での確かめ（Nao の実機）

- iPhone の Safari と Android の Chrome で: ボタンの位置（下のナビ・帰属を隠さない）、相談の流れ、おすすめの質、「旅程表に追加」。
- 最後の答えからおすすめまで 10 秒以内（SC-003）。
- D1 に記録が残り、メール・Google の ID などが無いこと（SC-006）:

  ```sh
  pnpm exec wrangler d1 execute DB --env staging --remote --command "SELECT status, counted, day_jst, gemini_calls, input_tokens, output_tokens FROM oji_consultations ORDER BY id DESC LIMIT 5"
  ```

- 数日後に Google AI Studio の使用量で、1相談あたりの費用（見積もり約0.009ドル）を確かめる。
