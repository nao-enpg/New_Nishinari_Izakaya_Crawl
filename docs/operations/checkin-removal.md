# 運営がチェックインを消す手順

居酒屋のチェックイン（F24。差分台帳 A-012、`specs/024-izakaya-checkins/` の research.md R-14、data-model.md の 3.3）を、運営が D1 から消す手順。本人が取り消す機能も管理の画面も作らない（FR-010）ので、本人から問い合わせが来たら、Nao の PC から `wrangler d1 execute` で消す。Claude が書き、Nao が確かめる。公開の後も、この手順をそのまま使う。

- 消すと、その行がすぐ丸ごと無くなる（店・日付・作った日時・本人との結び付け。物理削除）。戻す手段は無い。来店回数と「最終来店」は、残った行から数え直される。
- チェックインの行を参照するテーブルは無いので、連鎖も参照の壊れも起きない。
- この文書の番号は、どれも合成の例。実データの値（ユーザーや店の番号・メールアドレス・Google アカウントの ID）は、この文書にも、PR・Issue・リポジトリの記録にも書かない（リポジトリは public。憲法 III）。

## 1. いつ使うか・誰が決めるか

- 使うのは、本人から「チェックインを消してほしい」と問い合わせが来たとき（全部、または特定の店だけ）。プライバシーポリシーの「チェックイン」の節の「削除」に当たる。
- 消すかどうかを決めるのは Nao。Claude は決めない。
- ほかの人からの申し出では消さない（チェックインは本人にしか見えないので、ほかの人が困ることは無い）。

## 2. 用意

- Cloudflare の API トークンは、`scripts/migrate/README.md` の「Cloudflare の API トークンを作る」と同じ作り方にする（権限は「アカウント」・「D1」・「編集」の1行だけ、期限つき。`wrangler login` は使わない）。
- トークンとアカウント ID は、端末で入れて環境変数にだけ置く（画面に出さない。ファイル・チャットに貼らない）。

  ```sh
  read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN
  read -r CLOUDFLARE_ACCOUNT_ID && export CLOUDFLARE_ACCOUNT_ID
  ```

- 下の文は本番（`--env production`）の形。staging で試すときは `--env staging` に替える。
- 端末の出力（番号が出る）を、Claude とのチャット・PR・Issue に貼らない。

## 3. 本人を確かめ、ユーザーの番号を引く

D1 の `users` はメールアドレスを持たない（Google アカウントの ID〈`google_sub`〉と名前だけ）。問い合わせのメールアドレスから、Firebase の Authentication でその人の Google アカウントの ID を引き、`users` の番号に結ぶ。

1. 問い合わせが来たメールアドレスと、ログインに使っている Google アカウントのメールアドレスが同じことを、本人に確かめる（違うアドレスからの問い合わせなら、ログインに使っているアドレスから送り直してもらう）。
2. Firebase のコンソール（Authentication のユーザーの一覧）でそのメールアドレスのユーザーを探し、Google のプロバイダの ID（Google アカウントの ID。数字の並び）を見る。見方が分からないときは、Identity Toolkit API の `accounts:lookup`（本文 `{"email": ["<アドレス>"]}`）の応答の `providerUserInfo` のうち `providerId` が `google.com` のものの `rawId` が同じ値（Nao が確かめてから使う）。値は端末の環境変数にだけ置く。

   ```sh
   read -r GOOGLE_SUB && export GOOGLE_SUB
   ```

3. ユーザーの番号を引く（`--command` の文に値が入るので、端末の履歴に残さないよう、先頭に空白を入れて流すか、流した後に履歴から消す）。

   ```sh
    pnpm exec wrangler d1 execute DB --env production --remote --command "SELECT id FROM users WHERE google_sub = '${GOOGLE_SUB}'"
   ```

   - 1行出れば、その `id` がユーザーの番号（例では `42`）。0 行なら、その人はまだ一度もログインしていない（チェックインも無い）。
   - 番号をメモ・記録に残さない。終わったら `unset GOOGLE_SUB`。

## 4. 件数を数える

```sh
pnpm exec wrangler d1 execute DB --env production --remote --command "SELECT COUNT(*) AS n FROM izakaya_checkins WHERE user_id = 42"
```

- `42` は合成の例。3 で引いた番号に替える。
- 特定の店だけを消すときは、店の詳細の URL（`/izakayas/<店の番号>`）の番号で `AND izakaya_id = 123` を足して数える（`123` は合成の例）。
- 0 なら消すものは無い。本人にそう返事する。

## 5. 消す

全部を消すとき:

```sh
pnpm exec wrangler d1 execute DB --env production --remote --command "DELETE FROM izakaya_checkins WHERE user_id = 42 RETURNING id"
```

特定の店だけを消すとき:

```sh
pnpm exec wrangler d1 execute DB --env production --remote --command "DELETE FROM izakaya_checkins WHERE user_id = 42 AND izakaya_id = 123 RETURNING id"
```

- `42` と `123` は合成の例。番号を間違えると別の人の行が消えて戻せないので、流す前に番号をもう一度見る。
- 結果に出た行の数が、4 で数えた件数と同じなら消えた。
- 消すと、その人のその日の数（30 店まで）も減る（その日に残っている行で数えるため）。

## 6. 確かめて返事する

1. 行が無いこと（0 が出る）:

   ```sh
   pnpm exec wrangler d1 execute DB --env production --remote --command "SELECT COUNT(*) AS n FROM izakaya_checkins WHERE user_id = 42"
   ```

2. 本人に、消したことを返事する。消した後も、障害に備えた復元の記録（Cloudflare の機能）に最大30日残ることも添える（プライバシーポリシーと同じ）。
3. 終わったらトークンを消す（期限を待たずに Cloudflare のダッシュボードで削除する）。端末の環境変数も消す（`unset CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID GOOGLE_SUB`）。

## 7. 守ること

- 見たメールアドレス・Google アカウントの ID・番号を、PR・Issue・リポジトリの記録・Claude とのチャットに写さない。記録に残すのは、消した件数と合否だけ（`docs/staging-checks.md` と同じ書き方）。
- 消す文は、いつもユーザーの番号で指す（`WHERE user_id = <番号>`）。店や日付だけの条件で消さない。
- この手順のほかに、チェックインの行を変える文を流さない（行は作ったら変えない。FR-010）。
- ユーザーの行は消さない。ユーザーを消す機能は今は無く、作るときは先にその人のチェックインの行を消す（`docs/architecture.md` の 14 節）。
