# Quickstart: 西成おぢの変化（F11）の確かめ方

1〜5 はマージの前（作業環境と CI）、6〜7 はマージの後（staging。Nao の作業と実機）。中身の約束は [contracts/http.md](contracts/http.md)・[contracts/gemini.md](contracts/gemini.md)・[contracts/screens.md](contracts/screens.md)・[data-model.md](data-model.md)。F10 の確かめ方（`specs/010-oji-consult/quickstart.md`）はそのまま通ること。

## 0. 準備

```sh
pnpm install
pnpm exec prisma generate
pnpm db:reset        # 手元の D1 を作り直し、マイグレーション 0004 まで入れる
```

- 新しいセッションでは、作業の前に `.specify/feature.json` を `{"feature_directory":"specs/011-oji-variety"}` で作る。
- 手元で本物の Gemini を試すときだけ、`.dev.vars` に `GEMINI_API_KEY` を書く（値をチャットやリポジトリに書かない）。

## 1. 検査

```sh
pnpm typecheck
pnpm test
```

- 単体（乱数の種と時刻を固定）: 題材・選択肢の数・おまかせ・つまみ・近況のお題の選び方、時の重みでどの題材も選ばれうること、前回の1問目の題材を除くこと、時間帯・季節・祝日（2026〜2028 年の祝日の一覧）、店の並びの混ぜ方、紹介文なしの印、反応の検査（合わない反応だけ捨てる）、おまかせの文の重なり、文書（`oji-topics.md`・`oji-voice.md`）の読み解き、関西弁・半角カタカナ・長さを揺らさないこと、要求に口調の見本の質問とユーザーの値が無いこと（SC-002）。
- D1 の結合（workerd のローカル D1）: 前回の質問の読み、`variety_json` と反応の記録、きまぐれの持ち分（二重送信・答えとの取り合い）、「ほかの店も」の回の持ち分（二重送信・3回目・回の飛ばし）、すすめた店を除くこと、失敗でも `recommended` のまま、回数に数えないこと、`batch` の途中の失敗で何も残らないこと。
- 経路: `/oji/pick` と `/oji/others` の状態の一覧（contracts/http.md）、未ログインの 401、ほかの人の相談の 404。

## 2. E2E

```sh
pnpm e2e -- e2e/oji-consult.spec.ts e2e/oji-variety.spec.ts
```

- Gemini を差し替えたビルドで US1〜US6（反応の吹き出し、反応を捨てても続くこと、きまぐれ、「ほかの店も」の2回と `none`、待つ間の一言、フォーカスと読み上げの順）を、390px とパソコンの幅、日本語と英語で。

## 3. ビルドの検査

```sh
pnpm build && pnpm exec tsx scripts/check-build-artifacts.ts
```

- F10 の検査のまま（差し替えの目印、ブラウザ向けの出力に Gemini の宛先とキーの名前が無いこと）。足すものは無い。

## 4. CPU の目安（手元）

- `test/node/oji-cpu-estimate.test.ts` に、混ぜた店の一覧と時の情報・つまみ入りの要求の組み立ての時間を足して記録する（research.md R-12）。

## 5. 撮影

- `specs/011-oji-variety/screenshots/` に contracts/screens.md の撮影を撮る（撮影専用の CI。合成データと差し替えの Gemini）。

## 6. マイグレーション（マージの後。Nao）

- staging に `0004_oji_variety.sql` を入れる。入れ方は F10 の 0003 と同じで、Nao が手で動かすデプロイ（`scripts/deploy.sh`）が Worker の前に `wrangler d1 migrations apply` で当てる。足すだけの変更で、入れたら戻せない。本番はリリースのとき。

## 7. staging での確かめ（Nao の実機。結果は `docs/staging-checks.md` の F11 の節）

1. 同じ人で10回続けて相談し、記録の `variety_json` と質問の文で、1問目の題材が同じになるのが3回以下、1問目と2問目の文がまったく同じ相談が0回（SC-001）。
2. 20回以上の相談で、すすめた店のうち一覧の先頭35店の割合が約46%以下（SC-003）。
3. 反応の吹き出し・きまぐれ・「ほかの店も」が動くこと。
4. 考える量 low での待ち時間（最後の答えからおすすめまで 10 秒以内。SC-006a）と時間切れの数、1相談の費用（Google AI Studio の使用量と記録のトークン数。約0.01ドル以下。SC-006）。
5. Workers Logs で `/oji/answers`（おすすめ）と `/oji/others` の CPU 時間（FR-024）。
