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
pnpm db:reset && pnpm build:e2e && pnpm test:e2e
```

- 相談する E2E は、テストごとに新しい人でログインする（1人1日20回に当たらない）。サイト全体の1日500回に当たらないよう、流す前に `pnpm db:reset` する（日に何度も流すとき）。
- Gemini は差し替え（外に通信しない）。相談の流れ、失敗・時間切れ・形の崩れの知らせ、上限、未ログイン、フォーカス、コントラスト、ボタンの位置。

## 3. ビルドの検査

```sh
CLOUDFLARE_ENV=staging pnpm build && pnpm check:build
```

- 差し替えのモジュールと、ブラウザ向けの出力の Gemini の参照が無いこと。

## 4. CPU の目安（手元）

- 手元の `wrangler dev` は、このプロジェクトでは CPU の時間を出さない。単体テスト（`test/node/oji-cpu-estimate.test.ts`。Node の上で動き、`pnpm test` の2つ目の Vitest か `pnpm test:scripts` で流れる。値はテストの出力に出る）で、おすすめの要求の組み立て（155 店分の店の一覧の文字列と答えの検査）にかかる時間を測り、目安として tasks の記録に書く。本当の CPU 時間はマージの後に staging で見る（8。research.md R-08）。

## 5. 撮影

```sh
pnpm db:reset
SCREENSHOTS_DIR=specs/010-oji-consult/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f10
```

- `--grep @f10` を付けないと、ほかの機能の撮影も流れ、既定の保存先（`specs/001-foundation/screenshots/`）に撮る（`e2e/screenshots.spec.ts` の頭の書き方）。撮る画面は contracts/screens.md の 3（tasks.md の T041）。

- 絵は本物の絵（`public/images/oji.png`。S-05）。

## 6. staging の Gemini の設定（マージの後。Nao）

> 2026-12-16 に Nao が前倒しで済ませた（Nao の知らせ）: staging の secret `GEMINI_API_KEY` を入れた。Google AI Studio の支払いは前払いのクレジットで、月の上限 ¥800（約5ドルのハードリミット）、残高が ¥1 を下回ると ¥800 を補充する設定。コードが staging に出るまで、キーは使われない。

1. Google AI Studio で、このプロジェクトの月の支払いの上限が5ドルになっていることを確かめる。
2. staging の Worker に secret を入れる（値は画面に出さない）:

   ```sh
   pnpm exec wrangler secret put GEMINI_API_KEY --env staging
   ```

3. 本番は公開の準備（P7）のときに同じ手順で入れる。

## 7. リポジトリのプライベート化（Nao。時期は Nao が決める）

- 前に plan の「Nao に知らせること」の確かめ（Actions の無料枠・ブランチの保護・公開だけ無料の機能）を見る。

## 8. staging での確かめ（Nao の実機）

- iPhone の Safari と Android の Chrome で: ボタンの位置（下のナビ・帰属を隠さない）、相談の流れ、おすすめの質、「旅程表に追加」。
- 3問目の答えからおすすめまで 10 秒以内（SC-003）。
- Workers Logs（またはダッシュボード）で、`/oji/answers` のおすすめの要求の CPU 時間が 10ms に収まること（R-08）。`docs/staging-checks.md` に結果を書く。
- Workers Logs の `type: "oji"` の行に、ユーザーの番号・相談の番号・質問や答えの文が無いこと（R-10）。
- D1 に記録が残り、メール・Google の ID などが無いこと（SC-006）:

  ```sh
  pnpm exec wrangler d1 execute DB --env staging --remote --command "SELECT status, counted, day_jst, gemini_calls, input_tokens, output_tokens FROM oji_consultations ORDER BY id DESC LIMIT 5"
  ```

- 数日後に Google AI Studio の使用量で、1相談あたりの費用（見積もり約0.009ドル）を確かめる。
- 月の支払いの上限に達したときに Gemini が返す応答（状態の番号と中身）を、分かった時点で `docs/staging-checks.md` に書く（contracts/gemini.md の 4。今は 429 として「おぢは休み」にしている）。
