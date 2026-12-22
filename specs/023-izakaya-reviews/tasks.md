---

description: "Task list for F23 居酒屋のクチコミと詳細の操作の整理"
---

# Tasks: 居酒屋のクチコミと詳細の操作の整理（F23）

**Input**: Design documents from `specs/023-izakaya-reviews/`

**Prerequisites**: plan.md, spec.md（clarify 済み）, research.md（S-01〜S-05、文言の案、R-01〜R-18）, data-model.md, contracts/http.md・screens.md, quickstart.md

**Tests**: 憲法 VI と spec の FR-022 がテストを求めている。ドメインロジック（本文の整え方・検証・表示する名前・日付の形・件数と上限の決まり）の単体テスト、ローカルの D1 の結合テスト（一覧と件数・書く文の上限と二重送信・消す文の持ち主）、2つの口の経路のテスト（contracts/http.md の状態のすべて）、サーバーの描画の単体テスト、US ごとの E2E（合成データ）を、実装の前に書き、失敗することを確かめる。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - [ ] `/speckit-analyze` を、CRITICAL と HIGH が無くなるまで回す（ROADMAP の F23 の欄・差分台帳・`docs/architecture.md` も読み、対応表の抜け・承認されていない差分・architecture.md との食い違いを報告させる）。MEDIUM は直すか、見送る理由を下書きの PR の本文に書く。
> - [ ] 設計に関わっていないサブエージェントのレビュー（plan と tasks）を反映する。
> - [ ] （Nao）plan の選択 S-01〜S-05（S-03 の中の小さな選択〈運営が消した行〉を含む）・文言の案（research.md）・「Nao に知らせること」（シートと写真の部品の解釈、失敗の知らせの場所、匿名の説明と名前を残す説明の一文、定期の処理が1つ増えること、マージの時期）を承認する。
> - [ ] （Nao）`checklists/review.md` の 23 項目に印を付ける（Claude が下書きの PR の本文の印をファイルに写す）。
> - S-01〜S-05 が推し（S-03 は A'〈小さな選択は a〉、ほかは A）と違う答えになったら、この文書の最後の「S が推しと違ったときに直す所」の印の付いたタスクと、data-model.md・contracts・research.md を、関門1の後・実装の前に直す。
>
> **共通の決まり**
>
> - 依存を足さない・外さない（R-13）。シートは今の `app/components/ui/sheet.tsx`、確認は `ui/alert-dialog.tsx`、ラジオはブラウザの `<input type="radio">`。`ui/sheet.tsx` の既定の高さ（おぢのシートが使う）は変えず、F23 のシートは `className` で `h-auto max-h-[75svh]` を渡す。依存が要りそうなら、止めて報告する。
> - マイグレーションは `migrations/0005_izakaya_reviews.sql` の1つだけ（足すだけ）。生成した SQL に `DROP` があったら止めて報告する（CLAUDE.md の「作業の分担」）。
> - D1 に書く処理は1つの文か `env.DB.batch`。要求の中で Prisma の client を使わない（`env.DB` の文）。持ち主の確かめは書く文の条件の中。連鎖削除を使わない（憲法 II）。書く文は1つ（`batch()` の2・3つ目は読むだけ）、消す文も1つ、定期の処理で本人が消した行を物理的に消す文も1つ（S-03 の A'）なので、「`batch()` の途中の失敗で巻き戻る」テストの対象は無い（data-model.md の 3.2・3.3・3.6）。2つ目の書く文を足すことになったら、止めて報告する。
> - 画面と応答のデータに、書いた人のユーザーの番号・Google の ID・セッションの値・作った時刻・他人のクチコミの番号・匿名の人の名前を入れない（FR-009。research.md R-06）。ログ（`console` の行）にクチコミの本文・表示名・番号・`request_id` を出さない（FR-019）。
> - FR-009 の確かめ方（research.md R-06 の「確かめ方」。T1）: 経路と loader のテストでは、値の欄の名前の一覧を `toStrictEqual` で固定する（他人として見たとき・匿名・本人・ログインしていないとき）。結合テストと E2E では、合成データの一意の値（クチコミを書く合成のユーザーの番号 900001〜、合成のクチコミの番号 700001〜、Google の ID の印 `zz-review-author-sub-`、匿名だけを書く人の名前の印 `zz-review-author-anon-`）が、HTML・`.data`・口の応答に無いことを探す（番号は前後に数字が続かない形で探す）。他人として見た `.data` には、`"mine"` の文字と、書いた人の `requestId` も無いことを確かめる。
> - push の前に、次を流す（CLAUDE.md）。
>   - `pnpm exec prisma generate`
>   - `node scripts/check-migrations.ts`
>   - `pnpm check:forbidden`
>   - `pnpm typecheck`
>   - `pnpm test`・`pnpm test:scripts`
>   - `CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts`
>   - `grep -c DROP migrations/0005_izakaya_reviews.sql` が 0。
>   - ステージした差分に実データの形が無いこと（`git diff --cached | grep -E 'ChIJ|AIza|@gmail'` が何も出さない）。
> - E2E は、その Phase で足した・直した spec のファイルだけを手元で流す（この作業環境では `pnpm db:reset` の後に `pnpm build:e2e && PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e <ファイル>`。Chromium が動かなければ流さず、回避もしない。CI に任せる）。全部の E2E は、PR を見せる前の CI の1回だけ（2026-12-20 Nao「ci減らして」。research.md R-17）。撮影は S-05 のとおり。
> - E2E の決まり（並べて動き、同じ D1 を使うため）:
>   - 書く・消す・上限のテストは、どれも `e2e/helpers/login.ts` の `uniqueGoogleSub` の新しい人でログインする。合成の旧ユーザー（`LEGACY_GOOGLE_SUB`）は読むだけ（その人の合成のクチコミで「自分」の印を見る。消さない）。
>   - **テストと合成の店の対応（E1）**: 書くシートを開くテストは、1本ごとに、クチコミの無い合成の店を1つ割り当てる（ほかのテストの書き込みで「一番上」「件数」が揺れないように）。店の番号は T011 で今の合成の店（載せている店）から選んで決め、`e2e/helpers/reviews.ts`（新しい）の定数に写す。今の合成の店で足りなければ合成の店を足す（足すと居酒屋一覧の件数を確かめる今のテストが変わるので、そのときは止めて報告する）。
>
>     | 定数 | 店 | 使うテスト（`e2e/izakaya-reviews.spec.ts`。ほかのファイルは書いてある所） | 書く |
>     | --- | --- | --- | --- |
>     | `REVIEW_SHOP_MIXED` | 合成のクチコミ（名前・匿名・旧ユーザーの名前と匿名・改行と HTML のような文字・消したもの）のある店 | US3 の場面 1・2・5、SC-004 の確かめ、`e2e/detail-actions.spec.ts`（「クチコミ X」）、`e2e/contrast.spec.ts`（節と書くシートを開くだけ）、`e2e/screenshots.spec.ts`（`@f23`） | 読むだけ（シートを開いても送らない） |
>     | `REVIEW_SHOP_EMPTY` | クチコミの無い店（誰も書かない） | US3 の場面 3（「クチコミ 0」）、US4 の場面 4（ログインの案内） | 読むだけ |
>     | `REVIEW_SHOP_MANY` | 合成のクチコミが 51 件以上ある店 | US3 の場面 4（「もっと見る」・50 件で止まる）、JavaScript を切って 50 件まで読める確かめ | 読むだけ |
>     | `REVIEW_SHOP_W1` | クチコミの無い店 | US4 の場面 1・2（匿名と名前で書く。成功の帯が `aria-hidden` の中に無い〈A1〉） | 書く |
>     | `REVIEW_SHOP_W2` | 同上 | US4 の場面 3（空・長すぎ。送らない）と、画面の高さを縮めて「投稿する」に届く確かめ（M1） | 送らない（誤って送っても、ほかを揺らさない） |
>     | `REVIEW_SHOP_W3` | 同上 | US4 の場面 5（上限） | 書く（11件） |
>     | `REVIEW_SHOP_W4` | 同上 | US4 の場面 6（通信の失敗とログイン切れ・同じ `request_id` で送り直して1件・本文を直すと新しい `request_id`〈U6〉） | 書く |
>     | `REVIEW_SHOP_W5` | 同上 | 二重押しで1件 | 書く |
>     | `REVIEW_SHOP_W6` | 同上 | JavaScript を切った文脈で、節の後ろの枠から書く | 書く |
>     | `REVIEW_SHOP_W7` | 同上 | US5 の場面 1（消す・「…」を Esc で閉じる） | 書いて消す |
>     | `REVIEW_SHOP_W8` | 同上 | US5 の場面 2（別の人とログインしていない人には出ず、`DELETE` は 404） | 書く |
>     | `REVIEW_SHOP_W9` | 同上 | US5 の場面 3（匿名で書いた本人。他人の `.data` に `"mine"`・`requestId` が無い） | 書く |
>     | `REVIEW_SHOP_W10` | 同上 | 失敗の後に閉じて開き直すと書きかけが戻る・送っている途中で閉じても結果が帯に出る（U2） | 書く |
>
>   - 件数は書く前の数との差で確かめ（「1つ増えた」）、自分の行は、本文に入れたテストごとに一意の合成の印（テストの名前・`testInfo.retry`・乱数から作る）で見分ける。CI の失敗のやり直し（retries）で同じ店に2回書いても崩れない作りにする。新しい E2E を足して書くシートを開くテストが増えたら、店を足してこのテーブルに書き足す。
>   - Radix のシートは `<main>` の外に描かれる（portal）。シートの中の要素は `main(page)` ではなく、`page.getByRole("dialog", …)` から探す。
> - 辞書のキーは、使う Phase で足す（`test/i18n.test.ts` の「使われていない訳語が無い」のため）。文言は research.md の「文言の案」のとおり（関門1で Nao が承認したもの）。
> - 色は `docs/design.md` の 1 の変数だけ。`dark:` の class を使わない。
> - 関数・部品・型・ファイルの名前は、plan の Project Structure・data-model.md・contracts とこの文書に書いた名前のとおりにする（Phase ごとに別のサブエージェントが作るため）。変える必要が出たら、止めて報告する。
> - テスト・撮影・E2E は合成データだけ。本文とコメントは日本語で、「表」と言わず「テーブル」と言う。
> - マージ済みの spec（F15 の `specs/015-detail-add-to-plan` など）は直さない（flow-forward）。
> - 「（Nao）」は作業環境の外の作業（Nao の承認・staging の実機の確認）、「（CI）」は Actions で動く作業（CI と Screenshots。Claude が gh で起こす）。サブエージェントには渡さない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- 各タスクの「読む:」は、そのタスクで読む契約・data-model・research の番号。「触る:」は作る・直すファイル。
- 「（S-01 の A）」などは、関門1の選択が推しの A のときの中身（最後の「S が推しと違ったときに直す所」）。

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）。
  - クチコミの決まり: `app/lib/reviews/rules.ts`（純粋な関数。サーバーとブラウザの両方）、文: `app/lib/reviews.server.ts`、本文の読み方: `app/lib/reviews-request.server.ts`
  - 口: `app/routes/izakaya-reviews.tsx`（POST）・`app/routes/izakaya-review.tsx`（DELETE）。`app/routes.ts` に足す
  - 詳細: `app/routes/izakaya.tsx`、部品: `app/components/detail-actions.tsx`・`review-section.tsx`・`review-form.tsx`・`review-item.tsx`
  - データ: `prisma/schema.prisma`・`migrations/0005_izakaya_reviews.sql`、合成データ: `scripts/seed/`
  - 文言: `app/i18n/ja.ts`・`en.ts`、規約: `app/content/terms.tsx`・`privacy-policy.tsx`
- テストの置き場所: workerd 上のテストは `test/`（D1 の結合は `test/db/`）、Node 上のテストは `test/node/`、合成データのテストは `scripts/seed/test/`、E2E は `e2e/`（共通の部品は `e2e/helpers/`）。

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 始める前の検査が今のブランチのまま通ることを確かめる。

- [ ] T001 `.specify/feature.json` が `{"feature_directory":"specs/023-izakaya-reviews"}` であることを確かめ（無ければ作る）、`pnpm install`・`pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm typecheck`・`pnpm test`・`pnpm test:scripts` が通ることを確かめる（通らなければ止めて報告する）。

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: クチコミの決まり（純粋な関数）、テーブルとマイグレーション、D1 の文、詳細の loader の値（件数と一覧と `viewer`）、合成データ。US1 の「クチコミ X」と US3〜US5 のすべてが使う。

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### テスト（先に書き、失敗することを確かめる）

- [ ] T002 [P] ドメインロジックの単体テスト `test/reviews-rules.test.ts`（新しい）。読む: research.md の R-07・R-08・R-10・R-14、data-model.md の 6、S-02。触る: `test/reviews-rules.test.ts`。
  - `normalizeReviewBody`（research.md R-07。S1）: `\r\n`・`\r`・U+2028・U+2029 → `\n`、`/[\p{Cc}\p{Cf}]/u` に当たる文字を除く（C0〈`\n` を除く。タブも除く〉・U+007F・C1・U+200B・U+2060・U+FEFF・U+00AD・向きの制御〈U+200E・U+200F・U+202A〜U+202E・U+2066〜U+2069・U+061C〉・U+FFF9〜U+FFFB・U+180E など、一覧に無い Cf の文字も1つ）、U+200C・U+200D・異体字セレクタ（U+FE0F・U+E0100）は残す（家族の絵文字・国旗・異体字の付いた文字が壊れない）、タグ文字は黒旗 U+1F3F4 に続く旗の並び（イングランドの旗）の中だけ残し、旗の並びの外（文の途中・黒旗の無い所・U+E007F で終わらない並び）では除く、行末の空白と空白だけの行、`\n` が4つ以上続くと3つに、前後の空白と全角の空白を除く。NFC にしない。
  - `validateReviewForm`: 空・空白だけ・残した見えない文字だけ・見た目が空白の文字（U+3164・U+115F・U+1160・U+FFA0・U+2800）だけ（空白と混ぜたものも）は `blank`、見た目が空白の文字にほかの文字が付いていれば通り、その文字は除かずに残る、整えた後の書記素 200 は通り 201 は `too_long`、書記素を数える前に UTF-16 の長さ 2,000 を超えると `too_long`、`display` が `named`・`anonymous` 以外か無いと `display`、理由は重ねて返す。通ったときの値は整えた後の本文（`data-model.md` の `IzakayaReview.body`・`IzakayaReview.display`）。
  - `reviewAuthorLabel`（匿名は渡した「匿名」の文言、名前は表示名のまま）、`formatReviewDate`（ja「2026年12月22日」・en "Dec 22, 2026"、月末・年の境、時刻を使わない）、`visibleReviewCount`（最初 5・10 ずつ・50 まで。S-02 の A）、`isReviewSubmission`（`POST` で `^/izakaya_reviews(\?|$)`、`DELETE` で `^/izakaya_reviews/[1-9][0-9]{0,8}(\?|$)`、`?locale=` つき、ほかの方法と経路は偽）。
  - 定数（`REVIEW_BODY_MAX_GRAPHEMES` など data-model.md の 6 のテーブルの8つ）の値。`request_id` の形の判定（小文字の UUID だけ。大文字・波かっこ・長さ違いは偽。`data-model.md` の `IzakayaReview.requestId`）。
  - `newReviewRequestId`（M1。research.md R-05）: `randomUUID` がある偽の `crypto` ではその値を返す。`randomUUID` が無く `getRandomValues` だけの偽の `crypto` でも、`request_id` の形の判定に合う小文字の UUID（版 4・変種のビット）を返し、2回呼ぶと違う値になる。
- [ ] T003 [P] D1 の文の結合テスト `test/db/izakaya-reviews.test.ts`（新しい。テストの D1 にマイグレーション 0005 まで当てる。今の `test/db/oji-consultations.test.ts` の作りに倣う）。読む: data-model.md の 1・3・7、research.md の R-03・R-05・R-06・R-14、S-03。触る: `test/db/izakaya-reviews.test.ts`。
  - 消すテーブルの並びに `izakaya_reviews` を `users`・`izakayas` より前に置き、`sqlite_sequence` も消す（番号の記録の確かめのため）。
  - 一覧と件数（3.1）: 新しい順（番号の大きい順）、消した行を除く、50 件まで（`LIMIT ?3`）、件数は消していない行の数で 50 件を超えても実際の数、見ている人の行だけ `mine_id` が数でほかは NULL、ログインしていない（`0`）ときはどれも NULL、選んだ列に `user_id`・`created_at`・`request_id` が無い。`EXPLAIN QUERY PLAN` が `izakaya_reviews_izakaya_id_removed_at_id_idx` を使う。
  - 書く（3.2）: 行の値（`display_name` は `named` のとき投稿したときの `users.name`、`anonymous` のとき NULL。要求の名前は使わない）、後で `users.name` を変えても行の名前は変わらない（FR-015）、非表示の店・place_id の無い店・無い店は0行で `not_found`、同じ人の同じ `request_id` の2回目は行を作らず `duplicate` で、その後に別の `request_id` で作った行の番号が1つだけ進む、同じ `request_id` で違う店か消した行は `conflict`、ほかの人の同じ `request_id` は別の行として作れる、その日の9件目まで（消した行を含む）なら10件目を作れ、10件あれば `limited`、店を問わず数える、前の日（`day_jst` が違う）の行とほかの人の行は数えない（S-03 の A'）。
  - 消す（3.3）: 本人の行は1行変わり、`body = ''`・`display_name` は NULL・`removed_at` と `updated_at` が今・`removed_by = 'author'`。他人の行・無い番号・もう消した行は0行（どれも同じ `not_found`）。載せていない店の自分の行は消せる。消した後は一覧と件数に出ず、1日の数には入る。
  - 列（FR-009・FR-019。SC-004）: `PRAGMA table_info('izakaya_reviews')` に、メール・Google の ID・IP・セッション・Cookie・緯度経度に当たる列が無い。
- [ ] T004 [P] 詳細の読み取りの結合テスト `test/db/izakaya-detail.test.ts` に足す。読む: data-model.md の 3.1・4、research.md の R-03、contracts/http.md の 3。触る: `test/db/izakaya-detail.test.ts`。
  - 詳細の読み取り（今の `getIzakayaDetail` を広げたもの）が、`batch()` の1回（店・タグ・件数・一覧の4文）で、店とタグに加えて `reviews`（`total`・`items`・`capped`）を返す。引数に見ている人の番号（無ければ `0`）。
  - `items` の写し方: `named` で表示名があれば `{ anonymous: false, name }`、ほかは `{ anonymous: true }` で `name` の欄が無い、`mine` は見ている人の行だけ（ほかの値には `mine` の欄自体が無い）、`date` は `day_jst` の文字。欄の名前の一覧を `toStrictEqual` で固定する（`reviews` は `capped`・`items`・`total`、他人の1件は `author`・`body`・`date`、本人の1件はそれに `mine`〈中は `id` だけ〉、`author` は `anonymous` か `anonymous`・`name`。T1）。
  - 載せていない店は今どおり `null`（クチコミの文の結果を使わない）。消すテーブルの並びに `izakaya_reviews` を足す。
- [ ] T005 [P] 詳細の loader の値のテスト `test/izakaya-route.test.ts` に足す。読む: data-model.md の 4、research.md の R-06、contracts/http.md の 3。触る: `test/izakaya-route.test.ts`。
  - ログイン中は `viewer: { name, requestId }`（`name` は本人の今の名前、`requestId` は小文字の UUID で、読むたびに替わる）、ログインしていないときは `viewer: null`。
  - 欄の一覧の固定（T1。research.md R-06 の確かめ方）: loader の値の `reviews`・`items` の各1件・`author`・`viewer` の欄の名前の一覧を `toStrictEqual` で確かめ、余分な欄が無い。他人として見たとき（どの1件にも `mine` が無い）・匿名のクチコミ（`author` は `anonymous` だけ）・本人として見たとき（本人の1件だけ `mine`）・ログインしていないとき（`viewer` が null で、どの1件にも `mine` が無い）のそれぞれ。
  - loader の値を `JSON.stringify` した文字に、テストで作ったクチコミを書く人の番号・Google の ID・匿名で書いた人の名前・他人のクチコミの番号が無い（FR-009。他人として見たとき・ログインしていないとき・本人として見たとき）。番号は前後に数字が続かない形で探し、Google の ID と名前は合成データと同じ一意の印（`zz-review-author-sub-`・`zz-review-author-anon-`）を付けた値で作る。他人として見たときは `"mine"` の文字も無い。
  - D1 の往復は今のまま（店の `batch()` の1回と、ログイン中だけ旅程表の1文）。
- [ ] T006 [P] 合成データのテスト `scripts/seed/test/synthetic.test.ts` と `test/db/seed.test.ts` に足す。読む: research.md の R-14 の「合成データ」、data-model.md の 1。触る: `scripts/seed/test/synthetic.test.ts`・`test/db/seed.test.ts`。
  - 合成のクチコミに、名前で出したもの・匿名のもの・旧ユーザー（`synthetic-user-0001`）のもの（名前と匿名。E2E の「自分」の印を読むだけで確かめる用）・本文に改行と HTML のような文字・消したものがある。51 件以上ある店（S-02 の A の確かめ。`REVIEW_SHOP_MANY`）と、クチコミの無い店（「E2E の決まり」のテーブルの `REVIEW_SHOP_EMPTY` と `REVIEW_SHOP_W1`〜`REVIEW_SHOP_W10` の 11 店。どれも載せている店）がある。名前と本文は合成の値で、`example.invalid` 以外のメールや実在の店名の形が無い。
  - 一意の値（T1。research.md R-06 の確かめ方）: クチコミを書く合成のユーザー（旧ユーザーを除く）の番号は 900001 から、合成のクチコミの番号は 700001 から（ほかの合成データの番号と重ならない）。その人たちの Google の ID は `zz-review-author-sub-` で始まり、匿名だけを書く人の名前は `zz-review-author-anon-` で始まる（匿名を書く人は名前で出すクチコミを書かない）。名前で出すクチコミを書く人の名前は、その印を持たない。
  - 合成データを2回入れても同じ結果（クチコミの行の数・番号が変わらない。upsert）。`test/db/seed.test.ts` の `DATA_TABLES` に `izakaya_reviews` を足す。

### 実装

- [ ] T007 テーブルとマイグレーション。読む: data-model.md の 1・2、CLAUDE.md の「D1 のマイグレーション」。触る: `prisma/schema.prisma`・`migrations/0005_izakaya_reviews.sql`。
  - `prisma/schema.prisma` に `IzakayaReview` を足し、`User` と `Izakaya` に `izakayaReviews IzakayaReview[]` を足す（`data-model.md` の `IzakayaReview.id`・`IzakayaReview.izakayaId`・`IzakayaReview.userId`・`IzakayaReview.requestId`・`IzakayaReview.display`・`IzakayaReview.displayName`・`IzakayaReview.body`・`IzakayaReview.dayJst`・`IzakayaReview.createdAt`・`IzakayaReview.updatedAt`・`IzakayaReview.removedAt`・`IzakayaReview.removedBy`、索引3つと一意の索引。参照は `onDelete: NoAction`）。
  - 今の `prisma/schema.prisma` を一時のファイルに写してから直し、`pnpm exec prisma migrate diff --from-schema <写し> --to-schema prisma/schema.prisma --script > migrations/0005_izakaya_reviews.sql`。出力が空でない（`CREATE TABLE "izakaya_reviews"` と `CREATE INDEX` 2つ・`CREATE UNIQUE INDEX` 1つがある）こと、`DROP` が無いこと、参照が `ON DELETE NO ACTION` だけであることを確かめる。`PRISMA_SCHEMA_ENGINE_BINARY` を付けない。
  - `pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm db:reset` が通る。作り直しは無いので `test/helpers/migrate-to.ts` のテストは足さない。
- [ ] T008 [P] クチコミの決まり `app/lib/reviews/rules.ts`（新しい。純粋な関数。何もサーバーの部品を import しない）。読む: data-model.md の 6、research.md の R-07・R-08・R-10、S-02。触る: `app/lib/reviews/rules.ts`。
  - 定数8つ（`REVIEW_LIST_INITIAL`・`REVIEW_LIST_STEP`・`REVIEW_LIST_MAX` は S-02 の A）、`normalizeReviewBody`・`validateReviewForm`（書記素は今の `app/lib/auth/name-rules.ts` の `countGraphemes`。I4）・`reviewAuthorLabel`・`formatReviewDate`・`visibleReviewCount`・`isReviewSubmission`・`request_id` の形の判定・`newReviewRequestId`（M1）。本文の整え方は research.md R-07 の文字の種類で決める形（`/[\p{Cc}\p{Cf}]/u` と残す文字。S1）。型 `ReviewItem`・`ReviewListData`（data-model.md の 4）もここに置く（部品と loader の両方が使う）。T002 が通る。
- [ ] T009 D1 の文 `app/lib/reviews.server.ts`（新しい）。読む: data-model.md の 3.1〜3.3・3.5、research.md の R-05・R-06。触る: `app/lib/reviews.server.ts`。
  - 一覧と件数の2文を返す関数（詳細の `batch()` に入れるため `D1PreparedStatement` を返す）、行から `ReviewItem` への写し（`data-model.md` の `IzakayaReview.displayName`・`IzakayaReview.dayJst`。他人の行に番号を付けない）、`createReview`（`batch()` の1回に3文。`?8` は `REVIEW_DAILY_LIMIT`。結果は `created`・`duplicate`・`conflict`・`not_found`・`limited`。1日の数は消した行も数える〈S-03 の A'〉）、`removeOwnReview`（1つの `UPDATE`。`data-model.md` の `IzakayaReview.removedAt`・`IzakayaReview.removedBy`〈`author`〉。行は物理的に消さない。S-03 の A'）。日付は `app/lib/oji/day-jst.ts` の `dayJst`、日時は今の `toDbDateTime`（経路が `new Date()` を1回だけ取って渡す）。D1 の失敗は捕まえずに投げる。T003 が通る（T007 の後）。
- [ ] T010 詳細の読み取りと loader。読む: data-model.md の 3.1・4、research.md の R-03・R-06、contracts/http.md の 3。触る: `app/lib/izakaya-list.server.ts`・`app/routes/izakaya.tsx`。
  - `getIzakayaDetail` の `batch()` に T009 の2文を足し、見ている人の番号を引数で受ける（loader は `userContext` から取る。要求の値から取らない）。loader の値に `reviews` と `viewer`（ログイン中だけ。`requestId` は T008 の `newReviewRequestId()`）を足す。画面の並びはまだ変えない（US1）。
  - T004・T005 が通る。今の `test/db/izakaya-detail.test.ts`・`test/izakaya-route.test.ts` の F15 の確かめも変えずに通る。
- [ ] T011 [P] 合成のクチコミ。読む: research.md の R-14 の「合成データ」、data-model.md の 1。触る: `scripts/seed/synthetic.ts`・`scripts/seed/seed-sql.ts`（取り込みの `scripts/migrate/lib/import-sql.ts` には触らず、`seed-sql.ts` の中で番号をキーにした upsert の文を足す）。`day_jst` と日時は決まった過去の値（今日の上限に数えられない）。合成の消したクチコミは運営が消したもの（`removed_by = 'operator'`）にする（本人が消したものは、手元で定期の処理を呼ぶと消えるため。S-03 の A'）。クチコミを書く合成のユーザー（900001〜）・合成のクチコミ（700001〜）・Google の ID と名前の印は T006 のとおり。「E2E の決まり」のテーブルの店（`REVIEW_SHOP_*`）の番号を今の合成の店から決め、`e2e/helpers/reviews.ts`（新しい。番号の定数だけ）に写す（足りなければ止めて報告する）。ユーザーの番号を 900001 からにすると、後でログインして作られるユーザーの番号もその後になる（`AUTOINCREMENT`）。今の単体テストと E2E がユーザーの番号の値に頼っていないことを確かめ、頼っていれば止めて報告する。T006 が通る（T007 の後）。触る: 上に加えて `e2e/helpers/reviews.ts`。

**Checkpoint**: 決まり・文・詳細の loader の値が、単体と D1 の結合テストで通る（画面はまだ今のまま）。

---

## Phase 3: User Story 1 - 詳細の操作が店名の下の1列にまとまる (Priority: P1) 🎯 MVP

**Goal**: 店名とタグのすぐ下に丸いボタンの列（ログイン中は4つ、ログインしていないときは3つ）。今の「行き方を調べる」「YouTubeで検索」の行をやめ、F15 の枠をクチコミの節の後へ移す。

**Independent Test**: spec の US1 の Independent Test（ログインの前と後で、丸いボタンの数・名前・順・移動先を、サーバーの描画の単体テストと E2E で確かめる）。

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [ ] T012 [P] [US1] 丸いボタンの列のサーバーの描画のテスト `test/detail-actions.test.tsx`（新しい）。読む: contracts/screens.md の 2、research.md の R-01・「文言の案」。触る: `test/detail-actions.test.tsx`。
  - `role="group"` と名前「この店の操作」／"Actions for this izakaya"。ログイン中は「旅程表追加」「経路検索」「YouTube検索」「クチコミ X」の順、ログインしていないときは後ろの3つ（ja と en）。
  - 「経路検索」「YouTube検索」は `izakayaLinks()` の `directions`・`youtube` への `<a target="_blank" rel="noopener noreferrer">` で、名前の後ろに見えない文字「（新しいタブで開きます）」。「クチコミ X」は `href="#reviews"` で X は `reviews.total`（0 も出す）。
  - 「旅程表追加」は、サーバーの描画では `<a href="#detail-add-to-plan">`（S-01 の A）。アイコンは `aria-hidden`。
- [ ] T013 [P] [US1] 詳細の画面のサーバーの描画のテスト `test/izakaya-page.test.tsx` を直す。読む: contracts/screens.md の 1・4・7、spec の FR-001。触る: `test/izakaya-page.test.tsx`。
  - 並び: h1 → タグ → 丸いボタンの列 → 写真の部品 → 紹介文 → クチコミの節（見出し `h2#reviews`・`tabIndex=-1`・件数）。紹介文が無い店でも並びが崩れない。
  - 「行き方を調べる」「YouTubeで検索」の行が無い。F15 の「旅程表に追加」の枠（ログイン中）はクチコミの節より後ろにある（US2 で JavaScript が無いときだけの枠にする。S-01 の A）。
- [ ] T012a [P] [US1] 丸の中のアイコンの色のコントラストのテスト `test/node/contrast.test.ts` に足す（X2）。読む: contracts/screens.md の 2、`docs/design.md` の 1・10。触る: `test/node/contrast.test.ts`。アイコンの色 `--primary` が丸の地 `--button-surface` の上で 3:1 以上（部品の見分け。今の組で確かめてあれば、その組を指すだけにして足さない）。
- [ ] T014 [US1] E2E `e2e/detail-actions.spec.ts`（新しい）の US1 の場面 1〜5。読む: spec の US1、contracts/screens.md の 2・9、research.md の R-09・R-14。触る: `e2e/detail-actions.spec.ts`。
  - ログインしていない・している（`uniqueGoogleSub`）で、ボタンの数・名前・順、「旅程表に追加」の枠と2つの行が見えない（場面 1・2）。2つのリンクの `href`・`target`・`rel`（新しいタブは開かずに属性で確かめる。場面 3）。
  - 「クチコミ X」を押すと節の見出しにフォーカスが移り、URL に `#` が付かず、「戻る」1回で前の画面へ（場面 4。R-09）。
  - 390px で4つが1列（各ボタンの上端が同じ）、名前が折り返さない（1行の高さ）、押せる大きさ 44px 以上（場面 5）。拡大 200%（CSS の幅 195px）ではみ出さない。日本語と英語。390×844 で、店名と丸いボタンの列がスクロールせずに見える（SC-001）。丸いボタンの列が写真の部品の箱と重ならない。
  - 「クチコミ X」の件数を読む店は `REVIEW_SHOP_MIXED`（「E2E の決まり」のテーブル。書かない）。

### Implementation for User Story 1

- [ ] T015 [US1] 辞書に US1 の文言を足し、使わなくなる文言を外す。読む: research.md の「文言の案」（丸いボタンの列の行・新しいタブ・節の見出しと件数）と「やめる文言」。触る: `app/i18n/ja.ts`・`app/i18n/en.ts`。
  - 足す: `izakayas.show.actions`・`action_add_to_plan`・`action_directions`・`action_youtube`・`action_reviews`・`opens_new_tab`、`izakaya_reviews.heading`・`izakaya_reviews.count`。外す: `izakayas.show.direction_search`・`youtube_search`（`izakayas.show.add_to_plan`・`no_plans`・`google_map` は残す）。`test/i18n.test.ts` が通る。
- [ ] T016 [US1] 丸いボタンの列 `app/components/detail-actions.tsx`（新しい）。読む: contracts/screens.md の 2、research.md の R-01・R-09。触る: `app/components/detail-actions.tsx`。
  - 等しい幅の格子（ログイン中4列・ほか3列、間 8px）。1つのボタンは丸いアイコン（直径 52px・`--button-surface`・lucide の `ListPlus`／`Navigation`／`SquarePlay`／`MessageSquareText` 24px 線 1.75・`--primary`）と下の名前（13px・1行・中央）。押せる所は縦長の全体（高さ 76px 以上）、フォーカスの輪は角 16px、指したときは副のボタンと同じ色の足し方、光なし、`overflow-wrap: anywhere`。
  - 「旅程表追加」はログイン中だけ。動き出す前は `<a href="#detail-add-to-plan">`、動き出したら（`useHydrated`）`<button type="button" aria-haspopup="dialog">`（押したときのシートは US2。ここでは押しても何もしない形でよい。US2 の T022 で `SheetTrigger asChild` で包む。S-01 の A）。アイコンの色の組は T012a で確かめたもの。
  - 「クチコミ X」は動き出した後、既定の動きを止め、`#reviews` の見出しを `scrollIntoView`（動きを減らす設定ではすぐ）してから `focus({ preventScroll: true })`（R-09）。T012 が通る。
- [ ] T017 [US1] 詳細の並びを変える。読む: contracts/screens.md の 1・4、research.md の R-01、plan の Project Structure。触る: `app/routes/izakaya.tsx`・`app/components/review-section.tsx`（新しい。この Phase では見出しと件数だけ。一覧は US3）。
  - `ExternalRow` と2つの行を消す（「Googleマップで見る」の行のコメント〈#64〉は詳細の画面のコメントとして残す）。h1・タグの下に `DetailActions`、写真の部品と紹介文は今のまま、その下にクチコミの節（`<section aria-labelledby="reviews">`、`h2#reviews`・`tabIndex={-1}`・`scroll-margin-top`、件数 `--muted-foreground`）。節の上は 32px。
  - F15 の `DetailAddToPlan` の枠は、クチコミの節の後ろへ移す（この Phase では今のまま見える。US2 の T023 で JavaScript が無いときだけにする。S-01 の A）。T013 が通り、T014 を手元で流す。

**Checkpoint**: 丸いボタンの列で、経路・YouTube・クチコミの節へ移れる。旅程表への追加は、節の後ろの F15 の枠からまだできる。

---

## Phase 4: User Story 2 - 旅程表への追加を下から出るシートで (Priority: P1)

**Goal**: 「旅程表追加」で下からシートが出て、自分の旅程表を選んで足せる。足した後も詳細から移らない。JavaScript が無いときは F15 の枠から足せる（S-01 の A）。

**Independent Test**: spec の US2 の Independent Test。

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [ ] T018 [P] [US2] 旅程表追加のシートの中身のテスト `test/add-to-plan-form.test.tsx` に足す。読む: contracts/screens.md の 3、research.md の R-02・S-04。触る: `test/add-to-plan-form.test.tsx`。
  - シートの中身の部品（Radix はサーバーの描画で中身を出さないので、中身を export した部品で確かめる）: 旅程表を選ぶ欄（隠した名前「旅程表を選択」、1つなら選んだ状態）、「追加」、旅程表が無い人の案内と `/plans/new` へのリンク。
  - 結果の出し方の新しい型（S-04 の A）: シートが開いているときは、成功の値は帯（シートを閉じる合図を返し、帯は閉じ終えた合図の後に出す。A1）、失敗の値（通信・サーバー・ログイン切れ・追加に失敗）は `InlineActionNotice` に出す。シートが閉じているとき（送っている途中で閉じた）は、成功も失敗も帯（U2）。送信の状態（`useFetcher`・選んだ旅程表）を中身の部品の外から渡せる（中身の部品は状態を持たない。U2）。今の `bar`・`inline`（おぢのシート）の動きは変えずに通る。
- [ ] T019 [P] [US2] JavaScript が無いときの枠のテスト `test/izakaya-page.test.tsx` に足す（S-01 の A）。読む: contracts/screens.md の 7。触る: `test/izakaya-page.test.tsx`。
  - サーバーの描画で、ログイン中だけ、クチコミの節の後ろに `id="detail-add-to-plan"` の枠があり、JavaScript が無いときだけ見せる class（T023 で作る名前）が付いている。ログインしていないときは枠が無い。
- [ ] T020 [US2] E2E `e2e/detail-actions.spec.ts` に US2 の場面 1〜4 を足す。読む: spec の US2、contracts/screens.md の 3・9、research.md の R-02・R-09・S-04。触る: `e2e/detail-actions.spec.ts`。
  - 旅程表を2つ作った新しい人で「旅程表追加」→ `dialog`（題「旅程表に追加」）に新しい順の旅程表、開いたときのフォーカスは欄（場面 1）。選んで「追加」→ シートが閉じ、帯「旅程表に追加しました。」と「旅程表を見る」、URL が変わらない、その旅程表に店が入る（場面 2）。旅程表の無い人は案内と「旅程表を作成」（場面 3）。閉じるボタン・背景・Esc のそれぞれで閉じると「旅程表追加」にフォーカスが戻り、開いている間は Tab でシートの外に出ない（場面 4）。
  - 足した後に、写真の部品の要素（`gmp-place-details` などの今の E2E が数える要素）の数が増えない（plan の Constraints）。
  - 失敗（通信・ログイン切れ）でシートが開いたまま、「追加」の上に帯と同じ見た目の知らせが出る（S-04 の A。`e2e/helpers/error-notices.ts` の差し替えの作りで）。
  - 成功の帯（`role="status"`）が、`aria-hidden="true"` の祖先の中に無い（A1。閉じ終えてから出す）。帯を `getByRole("status")` で見つけられる。
  - 送っている途中で閉じる（応答を遅らせる差し替えで、送った後すぐに Esc）と、送信は続き、結果が画面の下の帯に出る。開き直すと、選んだ旅程表が残っている（U2）。

### Implementation for User Story 2

- [ ] T021 [US2] F15 のフォームをシートの中身と JavaScript が無いときの枠に分ける。読む: research.md の R-02、contracts/screens.md の 3・7、S-04。触る: `app/components/add-to-plan-form.tsx`。
  - シートの中身の部品（見出しはシートの `SheetTitle` に任せ、欄・「追加」・案内だけ。送信の状態は引数で受け、自分では持たない。U2）を export する。`useAddToPlanSubmit` の結果の出し方に「シートが開いていれば、成功は帯とシートを閉じる合図〈帯は閉じ終えてから。A1〉・失敗は欄の下。閉じていれば、どちらも帯」の型を足す（S-04 の A）。おぢのシート（`noticeIn="inline"`）と今の `DetailAddToPlan` の section の動きは変えない。T018 が通る。
- [ ] T022 [US2] 丸いボタンの列にシートを持たせる。読む: research.md の R-02・R-09、contracts/screens.md の 3。触る: `app/components/detail-actions.tsx`・`app/i18n/ja.ts`・`app/i18n/en.ts`。
  - `DetailActions` が `open` と送信の状態（`useAddToPlanSubmit` の `useFetcher`・選んだ旅程表）を持ち（U2。シートの中身は閉じると外れるため）、`Sheet`（`side="bottom"`、`className` で `h-auto max-h-[75svh]`）に T021 の中身を入れる。「旅程表追加」は動き出した後、`SheetTrigger asChild` で包んだ `<button type="button">`（閉じたら Radix がこのボタンへフォーカスを戻す。U1）。閉じるボタン（44×44、読み上げ「閉じる」）。開いたときのフォーカスは欄（旅程表が無い人は「旅程表を作成」。`onOpenAutoFocus`）。成功の合図でシートを閉じ、閉じ終えてから（`SheetContent` の `onCloseAutoFocus` の後）帯を出す（A1）。送っている途中で閉じたら、結果は帯に出す（U2）。辞書に `izakayas.show.sheet_close` を足す（今の文言で足りれば使い回し、足さない）。
- [ ] T023 [US2] JavaScript が無いときだけの枠にする（S-01 の A）。読む: contracts/screens.md の 7、research.md の S-01。触る: `app/app.css`・`app/routes/izakaya.tsx`。
  - `app/app.css` に `@media (scripting: none)` のときだけ見せる class を足す（display は `app/app.css` に書き、要素の class に Tailwind の display を書かない。utilities の層が勝って `display: none` が効かなくなるため。今の `app/app.css` の写真の束の前後のボタンと同じ書き方。X1）。US3 で使う「JavaScript があるときだけ隠す」class（`@media (scripting: enabled)` で `display: none`。6 件目より後のクチコミと capped の文。U4）も、ここで同じ書き方で足す。詳細は、動き出す前は F15 の枠（`id="detail-add-to-plan"`）をその class で描き、動き出したら（`useHydrated`）描かない。T019 が通り、T020 を手元で流す。

**Checkpoint**: 詳細の縦に並ぶ操作が丸いボタンの1列になった（SC-002）。旅程表への追加はシートから、JavaScript が無ければ節の後ろの枠から。

---

## Phase 5: User Story 3 - クチコミを読む (Priority: P1)

**Goal**: 誰でも、紹介文の下でその店のクチコミを新しい順に読める（名前か「匿名」・日付・本文だけ）。

**Independent Test**: spec の US3 の Independent Test（合成のクチコミで、節と応答のデータに書いた人の値が無いことを、単体テストと E2E で確かめる）。

### Tests for User Story 3（先に書き、失敗することを確かめる）

- [ ] T024 [P] [US3] クチコミの節のサーバーの描画のテスト `test/review-section.test.tsx`（新しい）。読む: contracts/screens.md の 4・8、research.md の R-06・R-07・R-10、S-02。触る: `test/review-section.test.tsx`。
  - 見出し「クチコミ」と件数「3件」（en "Reviews" と "3"）、`<ol>` の中の `<article>` に名前（匿名は「匿名」/"Anonymous"）・`<time dateTime="2026-12-22">`（ja・en の形）・本文。
  - 本文の改行が `white-space: pre-line` で保たれ、`<b>` や URL のような文字が文字のまま（要素やリンクにならない）。本文と名前に `lang` が付かない。
  - 0 件は「まだクチコミはありません」。サーバーの描画は 50 件までを全部描き、6 件目より後の `<li>` に JavaScript があるときだけ隠す class が付き、最初の 5 件には付かない（U4）。サーバーの描画には「もっと見る」が無い（動き出してから出す。S-02 の A）。`capped` のとき「新しい50件を表示しています」がサーバーの描画にあり、隠す class が付いている（JavaScript が無いときは見える）。動き出した後の件数の絞り方（状態の件数だけを描く・全部を出し終えたときだけ capped の文）は、部品の状態を渡して確かめる。
  - ログインしていないときは「ログインするとクチコミを書けます」と、`/login?locale=<言語>&return_to=/izakayas/<番号>?locale=<言語>` の「ログイン」（`return_to` は符号化した形）。ほかの人のクチコミには「自分」の印も「…」も無い。
- [ ] T025 [US3] E2E `e2e/izakaya-reviews.spec.ts`（新しい）の US3 の場面 1〜5。読む: spec の US3、contracts/screens.md の 4・9、research.md の R-06・R-14、S-02。触る: `e2e/izakaya-reviews.spec.ts`。
  - 使う店は「E2E の決まり」のテーブル（`REVIEW_SHOP_MIXED`・`REVIEW_SHOP_EMPTY`・`REVIEW_SHOP_MANY`。どれも書かない）。合成のクチコミのある店で、節に件数と新しい順の5件（場面 1）。匿名のクチコミは「匿名」（場面 2）。クチコミの無い店は「まだクチコミはありません」と「クチコミ 0」（場面 3）。51 件以上ある店で「もっと見る」が10件ずつ足し、足した最初のクチコミにフォーカス、50 件で止まって「新しい50件を表示しています」（場面 4。S-02 の A）。改行と HTML のような文字（場面 5）。
  - 応答のデータ（SC-004。T1）: ログインしていない・他人としてログインしたときの詳細の HTML と `/izakayas/<番号>.data` の応答の文字に、合成データの一意の値（クチコミを書く合成のユーザーの番号 900001〜・合成のクチコミの番号 700001〜〈前後に数字が続かない形で探す〉・Google の ID の印 `zz-review-author-sub-` と `synthetic-user-`・匿名だけを書く人の名前の印 `zz-review-author-anon-`）と、`"mine"` の文字が無い。旧ユーザー（`LEGACY_GOOGLE_SUB`）として見たときは、その人の合成のクチコミの番号だけがあり、ほかの合成のクチコミの番号は無い。日本語と英語（日付の形）。
  - JavaScript を切った文脈で、`REVIEW_SHOP_MANY` の節に 50 件が全部見え、「もっと見る」が無く、「新しい50件を表示しています」が見える（U4。S-01・S-02 の A）。

### Implementation for User Story 3

- [ ] T026 [US3] クチコミの1件と節。読む: contracts/screens.md の 4・8、research.md の R-03・R-07・R-09・R-10、S-02。触る: `app/components/review-item.tsx`（新しい）・`app/components/review-section.tsx`・`app/routes/izakaya.tsx`・`app/i18n/ja.ts`・`app/i18n/en.ts`。
  - `ReviewItem`（`--card` の地・`--border` の線・角 20px・余白 16px、1行目に名前と日付、2行目から本文。`overflow-wrap: anywhere`。`dangerouslySetInnerHTML` を使わない）。`key` は本人の行は `m-<番号>`、ほかは `p-<並びの位置>`（R-06。U3）。
  - `ReviewSection` に一覧・「もっと見る」（動き出してから。10 件ずつ、足した最初の `<article tabIndex={-1}>` へフォーカス、店が替われば戻す。S-02 の A）・`capped` の文・無いときの文・ログインの案内。サーバーの描画と動き出した最初の描画は 50 件まで全部（6 件目より後と capped の文に、`app/app.css` の「JavaScript があるときだけ隠す」class〈T023〉）、`useHydrated` の後は状態の件数だけを描く（U4）。
  - 辞書に `izakaya_reviews.empty`・`more`・`capped`・`login_prompt`・`anonymous` を足す（ログインのボタンは今の `nav.login`）。T024 が通り、T025 を手元で流す。

**Checkpoint**: 誰でもクチコミを読め、応答のデータに書いた人の値が無い。

---

## Phase 6: User Story 4 - クチコミを書く (Priority: P1)

**Goal**: ログインしている人が、節の「書く」から下から出るシートで、200 文字までのクチコミを名前か匿名で投稿できる。JavaScript が無いときは節の後ろの枠から書ける（S-01 の A）。

**Independent Test**: spec の US4 の Independent Test。

### Tests for User Story 4（先に書き、失敗することを確かめる）

- [ ] T027 [P] [US4] 書く口の経路のテスト `test/izakaya-reviews-route.test.ts`（新しい。今の `test/izakaya-plans-route.test.ts` の作りに倣う）。読む: contracts/http.md の 0・1、data-model.md の 3.2・5・6、research.md の R-04・R-05・R-14、S-01。触る: `test/izakaya-reviews-route.test.ts`。
  - 確かめる順: `GET`・`PUT` は 404（未ログインでも。ログインの確かめより前）、loader は 404。本文が `REVIEW_FORM_MAX_BYTES` を超える・申告の長さが数でないときは値が無いのと同じ扱い。未ログインの `inline` は 401 `unauthenticated` で行を作らない、`inline` なしは 302 で `/login?locale=<言語>&return_to=<店の詳細か一覧>`。
  - `inline=1` の状態（contracts/http.md の 1 のテーブルの全部）: 200 `{ ok: true }`（作った・同じ `request_id` の二重送信。二重送信では行が増えない）、400 `invalid`（`request_id` の形）、404 `not_found`（店の番号の形・無い店・非表示・place_id なし）、409 `conflict`、422 `validation` と `reasons`（`blank`・`too_long`・`display`）、429 `limited`（その日の10件目の後。消した行を含む）。
  - `inline` なし（S-01 の A）: 作った・二重送信は 303 で店の詳細と `notice:izakaya_reviews_create_success`、空・長すぎ（`display` が重なっていても）は `alert:izakaya_reviews_body_blank`／`body_too_long`、上限は `danger:izakaya_reviews_limited`、形が違う（`request_id` の形・名前の出し方だけが通らない。I5）・無い店・食い違いは `danger:izakaya_reviews_create_failure` で戻り先（番号の形が合わなければ一覧）。本文全体が `REVIEW_FORM_MAX_BYTES` を超えると、居酒屋一覧へ戻って `danger:izakaya_reviews_create_failure`（U5）。
  - 読む名前は決めた5つだけ（`izakaya_review[user_id]`・`user_id`・`izakaya_review[display_name]` などを送っても、書いた人・表示名は変わらない）。書いた人はセッションのユーザー。`named` の表示名は DB の今の名前（要求の値ではない）。
  - 応答の欄の一覧を `toStrictEqual` で固定する（成功は `ok` だけ、失敗は `ok`・`error`、`validation` は加えて `reasons`。T1）。応答の文字に、テストで作ったクチコミを書く人の番号・Google の ID（`zz-review-author-sub-` の印）・匿名の名前（`zz-review-author-anon-` の印）・クチコミの番号（前後に数字が続かない形で探す）が無い（FR-009）。`console.log`・`console.error` を捕まえ、本文・表示名・`request_id` が出ない（FR-019）。
- [ ] T028 [P] [US4] 入口の CSRF のテスト `test/handler.test.ts` に足す。読む: contracts/http.md の 0、`docs/architecture.md` の 7 の CSRF。触る: `test/handler.test.ts`。
  - よそのオリジンの `POST /izakaya_reviews` と `DELETE /izakaya_reviews/1` が、入口で 403 `Forbidden`（口まで届かない）。`Origin` が無く `Sec-Fetch-Site: same-origin` なら通る（US5 の口も先にここで確かめる）。
- [ ] T029 [P] [US4] 失敗の種類・帯の文・欄の下の知らせのテスト。読む: data-model.md の 5、research.md の「文言の案」（flash と field_errors の行）。触る: `test/action-failure.test.ts`・`test/action-notice.test.ts`・`test/flash.test.tsx`・`test/field-errors.test.ts`。
  - data-model.md の 5 の「操作 × 結果 → 知らせ」のテーブルの行をすべて確かめる（C1）: `review_create` の `validation`（`reasons` が `display` だけ → `izakaya_reviews_create_failure`、`blank`・`too_long` がある → 出さない）・`invalid`・`not_found`・`conflict`（→ `izakaya_reviews_create_failure`）・`limited`（→ `izakaya_reviews_limited`）・`unauthenticated`（→ 今の `session_expired` のログインのボタン付き）、`review_destroy` の `not_found`（→ `izakaya_reviews_destroy_not_found`）・`unauthenticated`、両方の `network`・`server`、成功（`noticeForActionSuccess`: 書くは `notice:izakaya_reviews_create_success`、消すは `success:izakaya_reviews_destroy_success`）。`noticeForActionResult` が `limited` を失敗の種類として受ける（`ACTION_FAILURES` に `limited`）こと、2つの操作が画面を移らない操作（`IN_PAGE`）として 401 でログインのボタンを出すこと、ほかの操作の `limited` は null。今の操作の結果は変わらない。
  - `ActionFailure` に `limited`。`FIELD_FLASH_KEYS` に `izakaya_reviews_body_blank`・`izakaya_reviews_body_too_long`（S-01 の A）。欄の下の理由 `review_body_blank`・`review_body_too_long`（`{max}`）。
- [ ] T030 [P] [US4] 読み直しの決まりのテスト。読む: contracts/http.md の 3、research.md の R-04。触る: `test/izakaya-route.test.ts`・`test/izakayas-revalidate.test.ts`（root の `shouldRevalidate` を確かめている今のファイル）。
  - 詳細の `shouldRevalidate`: クチコミの送信（`isReviewSubmission`）の後は真（既定）、ただし送った結果が失敗の値（`isFailedActionResult`）なら偽。消す口（方法が `DELETE`）の 404 の値（`{ ok: false, error: "not_found" }`。`isGoneActionResult`）なら真（既定の読み直しが無い 4xx でも読み直す。C2）。書く口（`POST`）の 404・409・422・429 の値では既定のまま（偽）。店の追加の後は今どおり偽。root の `shouldRevalidate`: クチコミの送信の後は偽（消す口の 404 でも偽）。
- [ ] T031 [US4] 書くフォームのサーバーの描画のテスト `test/review-section.test.tsx` に足す（T024 の後）。読む: contracts/screens.md の 4・5・7、research.md の R-05・R-08、S-01・S-04。触る: `test/review-section.test.tsx`。
  - ログイン中は見出しの行に「書く」（サーバーの描画では `<a href="#review-write">`。S-01 の A）。
  - 書くフォームの部品（シートの中と枠で同じ）: `<label>`「クチコミ」と `<textarea name="izakaya_review[body]" rows="5">`（`maxLength` 無し）、残りの文字数（200）と動き出す前の「必須・200文字まで」、`<fieldset>`・`<legend>`「名前の出し方」と2つのラジオ（`named` の名前は「ユーザー名で出す（{今の名前}）」で今の名前に `lang` が無い、書きかけを渡さないとき〈JavaScript が無いときの枠を含む〉は `anonymous` が選ばれている）、匿名の説明と、そのすぐ下の「名前は投稿したときのまま残ります。」（どちらも fieldset の `aria-describedby`。D2）、隠し欄 `izakaya_review[izakaya_id]`・`izakaya_review[request_id]`、「投稿する」。
  - Cookie の知らせ（`izakaya_reviews_body_blank`・`body_too_long`）を渡すと、欄の下に理由・`aria-invalid`・`aria-describedby`（理由 → 残りの文字数）・`autoFocus`（S-01 の A）。失敗の値を渡すと「投稿する」の上に `InlineActionNotice`（S-04 の A。ログイン切れはログインのボタン付き）。
  - ログイン中だけ、節の後ろに `id="review-write"` の枠（見出し h2「クチコミを書く」）と JavaScript が無いときだけ見せる class（S-01 の A）。
  - 書くフォームの部品が、書きかけ（本文・名前の出し方・`request_id`）を引数で受けて出す（部品の中に持たない。U2）。名前の出し方を `named` で渡すと、そちらが選ばれている。
- [ ] T032 [P] [US4] ラジオの丸の見分けのコントラストのテスト `test/node/contrast.test.ts` に足す。読む: contracts/screens.md の 5、`docs/design.md` の 1・10。触る: `test/node/contrast.test.ts`。`accent-color: var(--primary)` のラジオの枠が `--card` の上で 3:1 以上（今の組で確かめてあれば、その組を指すだけにして足さない）。
- [ ] T033 [US4] E2E `e2e/izakaya-reviews.spec.ts` に US4 の場面 1〜6 を足す（T025 の後）。読む: spec の US4、contracts/screens.md の 5・7・9、contracts/http.md の 1、research.md の R-05・R-14、S-01・S-04。触る: `e2e/izakaya-reviews.spec.ts`。
  - 使う店は「E2E の決まり」のテーブルのとおり（場面 1・2 は `REVIEW_SHOP_W1`、場面 3 は `W2`、場面 4 は `REVIEW_SHOP_EMPTY`、場面 5 は `W3`、場面 6 は `W4`、二重押しは `W5`、JavaScript を切った確かめは `W6`、書きかけの確かめ〈U2〉は `W10`）。件数は書く前との差で、自分の行は本文に入れた一意の印で確かめる。
  - 新しい人で「書く」→ `dialog`（題「クチコミを書く」）、本文の欄にフォーカス、「匿名で出す」が選ばれている（場面 1）。匿名で投稿 → シートが閉じ、帯「クチコミを投稿しました。」（帯が `aria-hidden="true"` の祖先の中に無く、`getByRole("status")` で見つかる。A1）、節の一番上に「匿名」と「自分」の印で出て、件数と「クチコミ X」が1つ増える、URL が変わらない、閉じた後のフォーカスは「書く」。もう一度「書く」→ 匿名に戻っている → 「ユーザー名で出す」で投稿 → 自分の名前で出る（場面 2）。
  - 空・空白だけ・201 文字で「投稿する」→ 送らずに（要求が出ない）欄の下に理由・欄にフォーカス、入れた文字が残る（場面 3）。同じテストで、画面の高さを 390×400 に縮めて（キーボードが出たときの代わり）シートの中を送ると、「投稿する」が画面の中に入って押せる（M1）。ログインしていない人は「ログインするとクチコミを書けます」→「ログイン」→ 戻り先が同じ店の詳細（場面 4）。
  - 上限（場面 5）: 新しい人で、`page.request` から口へ10件（`Origin` を付けて、`REVIEW_SHOP_W3` へ。それぞれ別の `request_id`）を、その場で続けて送り、10件とも 200 であることを確かめた後、シートから11件目を書くと、シートの中に「今日はもう書けません（1日10件まで）。明日またどうぞ。」、入れた文字が残る（S-04 の A）。日付（日本時間）を確かめる所は口の結果（200 と 429）だけで見て、画面の日付の文字は比べない（E1。10件と11件目の間に UTC の 15 時〈日本時間の日付の境〉をまたぐと11件目が通るので、11件目の前に、10件目を送った時と同じ日本時間の日付であることを `Date` で確かめ、違えば10件から送り直す）。
  - 失敗（場面 6）: 通信の失敗とログイン切れ（`e2e/helpers/error-notices.ts` の差し替えの作り）で、シートが開いたまま帯と同じ見た目の知らせ、入れた文字が残る、もう一度押すと同じ `request_id` で1件だけできる（S-04 の A）。通信の失敗の後に本文を直してから押すと、新しい `request_id` で送られる（送った要求の本文で確かめる。U6）。
  - 書きかけ（U2。`REVIEW_SHOP_W10`）: 通信の失敗の後にシートを閉じて開き直すと、本文と名前の出し方が戻る。応答を遅らせる差し替えで、送った後すぐに Esc で閉じると、送信は続き、結果（成功）が画面の下の帯に出て、節の一番上に出る。
  - 二重押し（「投稿する」を続けて押す）で1件だけ。JavaScript を切った文脈で、節の後ろの枠から書けて、ヘッダーの下に成功の知らせ（空で送ると欄の下に理由。入れた文字は残らない。S-01 の A）。
  - 書いた口の応答の文字に、合成データの一意の値（T1。クチコミを書く合成のユーザーの番号・Google の ID の印）が無い。

### Implementation for User Story 4

- [ ] T034 [US4] 書く本文の読み方 `app/lib/reviews-request.server.ts`（新しい）。読む: contracts/http.md の 0・1、data-model.md の 6。触る: `app/lib/reviews-request.server.ts`。
  - 決めた名前だけを読む（`izakaya_review[izakaya_id]`・`[body]`・`[display]`・`[request_id]`・`inline`）。今の `readLimitedBody` で `REVIEW_FORM_MAX_BYTES` まで、消す口の `inline` は `REVIEW_DESTROY_MAX_BYTES` まで（US5 が使う）。番号は今の `parseId`、`request_id` は T008 の判定（`data-model.md` の `IzakayaReview.requestId`）。
- [ ] T035 [US4] 失敗の種類・帯の文・欄の下の知らせ。読む: data-model.md の 5、research.md の「文言の案」。触る: `app/lib/action-failure.ts`・`app/lib/action-notice.ts`・`app/lib/flash.ts`・`app/lib/field-errors.ts`・`app/i18n/ja.ts`・`app/i18n/en.ts`。
  - `limited`（`ActionFailure` と、`app/lib/action-notice.ts` の `ACTION_FAILURES`）、操作 `review_create`・`review_destroy`（`ActionOperation`・`IN_PAGE`・`NOT_FOUND_KEYS`、`noticeKeyFor` の `validation`・`conflict`・`limited`、`noticeForActionResult` の `reasons` の見方、`noticeForActionSuccess`。data-model.md の 5 のテーブルのとおり。C1）、`FIELD_FLASH_KEYS` の2つ（S-01 の A）。辞書に `flash.messages.izakaya_reviews_create_success`・`izakaya_reviews_limited`・`izakaya_reviews_create_failure`・`izakaya_reviews_destroy_success`・`izakaya_reviews_destroy_not_found`・`izakaya_reviews_body_blank`・`izakaya_reviews_body_too_long`、`field_errors.review_body_blank`・`review_body_too_long`。T029 が通る。
- [ ] T036 [US4] 書く口。読む: contracts/http.md の 0・1、research.md の R-04・R-05、data-model.md の 3.2。触る: `app/routes.ts`・`app/routes/izakaya-reviews.tsx`（新しい）。
  - `izakaya_reviews` の経路（loader は 404、部品は null、action、`clientAction` は `runServerAction`）。確かめる順は contracts/http.md の 1 のとおり。`new Date()` を1回だけ取り `dayJst` と `toDbDateTime` を作って `createReview` に渡す。結果を `inline` のあり・なしで応答に写す（S-01 の A。`inline` なしの名前の出し方だけの失敗・`invalid`・大きすぎる本文の扱いは contracts/http.md の 1。I5・U5）。ログの項目を足さない。T027 が通る（T028 も通る）。
- [ ] T037 [US4] 読み直しの決まり。読む: contracts/http.md の 3、research.md の R-04。触る: `app/root.tsx`・`app/routes/izakaya.tsx`。
  - root の `shouldRevalidate` に `isReviewSubmission` を足して偽。詳細の `shouldRevalidate` は、クチコミの送信の後は既定（失敗の値なら偽。今の `isFailedActionResult`）、消す口（`formMethod` が `DELETE`）の 404 の値なら `isGoneActionResult` で真（C2。今の `app/routes/plans.tsx`・`plan.tsx` と同じ前例）、店の追加の後は今どおり偽。T030 が通る。
- [ ] T038 [US4] 書くフォームとシートと JavaScript が無いときの枠。読む: contracts/screens.md の 4・5・7、research.md の R-05・R-07・R-08・R-09、S-01・S-04。触る: `app/components/review-form.tsx`（新しい）・`app/components/review-section.tsx`・`app/routes/izakaya.tsx`・`app/i18n/ja.ts`・`app/i18n/en.ts`。
  - `ReviewForm`（`<form method="post" action="/izakaya_reviews?locale=<言語>">`、欄・今の `CharCounter`〈整えた後の値で数える〉・`FieldError`・ラジオ〈`accent-color: var(--primary)`、ラベル全体で高さ 44px 以上〉・匿名の説明・隠し欄・「投稿する」）。動き出した後は `onSubmit` で `validateReviewForm` を流し、通らなければ送らずに欄の下に理由と欄へフォーカス、通れば `inline=1` を足して `useFetcher` で送り、送っている間は `aria-disabled` で2回目を止める。`ActionRoutePreload`（`routes/izakaya-reviews`）。
  - 書きかけの持ち方（U2）: 送信の `useFetcher` と、書きかけ（本文・名前の出し方・`request_id`）は `ReviewSection` が持ち、`ReviewForm` には引数で渡す（Radix は閉じると中身を外すため）。`request_id` は T008 の `newReviewRequestId()` で作り、成功したとき（書きかけを空にし、名前の出し方を匿名に戻す）と、送った後に本文か名前の出し方を変えたとき（U6）に作り直す。同じまま送り直すときは同じ値。本文が空のまま閉じたら名前の出し方を匿名に戻す。
  - シート（`Sheet`、`className` で `h-auto max-h-[75svh]`）: 題の下から「投稿する」までを1つの縦に送れる領域（`overflow-y: auto`・`overscroll-behavior: contain`・`min-height: 0`）にし、「投稿する」はその最後に置く（下に貼り付けない。M1）。成功でシートを閉じ、閉じ終えてから（`SheetContent` の `onCloseAutoFocus` の後）帯を出す（A1。詳細の loader が読み直して節の一番上に出る）。失敗はシートの中に `InlineActionNotice`（S-04 の A）で入れた文字と選択を残す。送っている途中で閉じたら、結果は帯に出す（U2。知らせのキーは data-model.md の 5）。開いたときのフォーカスは本文の欄、閉じたら「書く」へ。
  - 「書く」は動き出す前 `<a href="#review-write">`、動き出したら `SheetTrigger asChild` で包んだ `<button type="button">`（閉じたら Radix がこのボタンへフォーカスを戻す。U1）。節の後ろに `id="review-write"` の枠（h2「クチコミを書く」と同じ `ReviewForm`、`request_id` は loader の `viewer.requestId`、Cookie の知らせを欄の下に）を JavaScript が無いときだけ描く（T023 の class。S-01 の A）。
  - 辞書に `izakaya_reviews.write`・`izakaya_reviews.form.title`・`form.body`・`form.body_hint`・`form.display`・`form.display_named`・`form.display_anonymous`・`form.anonymous_note`・`form.name_kept_note`（D2）・`form.submit` を足す。T031 と T032 が通り、T033 を手元で流す。

**Checkpoint**: ログインした人が、名前か匿名でクチコミを書け、1日10件・空・長すぎ・ログイン切れを断る。JavaScript が無くても書ける。

---

## Phase 7: User Story 5 - 自分のクチコミを消す (Priority: P2)

**Goal**: 書いた本人だけが、自分のクチコミの「…」から画面の中の確認を通して消せる。

**Independent Test**: spec の US5 の Independent Test。

### Tests for User Story 5（先に書き、失敗することを確かめる）

- [ ] T039 [P] [US5] 消す口の経路のテスト `test/izakaya-review-route.test.ts`（新しい。今の `test/izakaya-plan-route.test.ts` の作りに倣う）。読む: contracts/http.md の 0・2、data-model.md の 3.3・5、research.md の R-14、S-03。触る: `test/izakaya-review-route.test.ts`。
  - `GET`・`POST`・`PUT` は 404（ログインの確かめより前）。未ログインの `inline` は 401、`inline` なしは 302 で `/login?…&return_to=/izakayas?locale=<言語>`（どの店のクチコミかを明かさない）。
  - 番号の形が違う・他人の番号・無い番号・もう消した番号は、どれも 404 `{ ok: false, error: "not_found" }`（本文が同じ）で行が変わらない。本人の番号は 200 `{ ok: true }` で、行が `body = ''`・`display_name` は NULL・`removed_by = 'author'`（行はまだ残る。S-03 の A'）。`inline` なしの 404 はエラーページ、200 は 303 で一覧と `success:izakaya_reviews_destroy_success`。
  - 応答の欄の一覧を `toStrictEqual` で固定する（`ok` と `error` だけ。T1）。応答の文字とログに、本文・表示名・番号が出ない。
- [ ] T040 [P] [US5] 削除のボタンのテスト `test/delete-button.test.tsx` に足す。読む: research.md の R-15・R-09、contracts/screens.md の 6。触る: `test/delete-button.test.tsx`。操作 `review_destroy` の確認の題「このクチコミを削除しますか？」・「キャンセル」と「削除」、消えた後のフォーカスの先を呼ぶ側が渡せる（渡さなければ今の `focusTargetAfterRemoval`。今の旅程表の削除の確かめは変えずに通る）。
- [ ] T041 [P] [US5] 「自分」の印のコントラストのテスト `test/node/contrast.test.ts` に足す（T032 の後）。読む: contracts/screens.md の 6。触る: `test/node/contrast.test.ts`。`--secondary-foreground` の文字が `--secondary` の地の上で 4.5:1 以上（今の組で確かめてあれば、足さない）。
- [ ] T041a [P] [US5] 本人が消した行の定期の削除のテスト（S-03 の A'。P1）。読む: data-model.md の 3.6・7、research.md の R-18・R-14、S-03（小さな選択）、今の `test/db/session-cleanup.test.ts`・`test/scheduled.test.ts`。触る: `test/db/review-cleanup.test.ts`（新しい）・`test/scheduled.test.ts`。
  - `cleanupRemovedReviews({ db, now })` が、本人が消した行（`removed_by = 'author'`）のうち、投稿した日（`day_jst`）が前の日（日本時間。`now` の `dayJst` の1日前）より前のものだけを消す。今日と前の日に投稿して消した行・消していない行・運営が消した行（小さな選択が a）は残る。日本時間の日付の境（UTC の 15 時の前後の `now`）で、消す行が1日ずれる。
  - 1回に消すのは `REVIEW_CLEANUP_LIMIT`（1,000）行まで、番号の古い順。残りは次の回で消える。消した後も、ほかのテーブル（`izakayas`・`users`）の行は変わらず、`PRAGMA foreign_key_check` が空。消した番号は使い直されない（次に作った行の番号が進む）。
  - D1 の失敗（壊した DB を渡す）で例外を投げず、`ok: false`・`deleted: 0`。ログは1回に1行の `{"type":"scheduled","job":"review-cleanup","ok":…,"deleted":…,"ms":…}`（項目の順も）で、ユーザーの番号・クチコミの番号・本文・D1 のエラーの文が無い。
  - `test/scheduled.test.ts`: `workers/app.ts` の仕事の順が、座標の更新 → 期限切れのセッションの削除 → クチコミの削除で、前の仕事が例外を投げてもクチコミの削除が動く。
- [ ] T042 [US5] 自分のクチコミの描画のテスト `test/review-section.test.tsx` に足す（T031 の後）。読む: contracts/screens.md の 6、research.md の R-06・R-15。触る: `test/review-section.test.tsx`。`mine` のあるクチコミだけ、名前の後ろに「自分」/"You" の印と、`<details>` の `<summary>`（44×44、見えない文字「{日付}の自分のクチコミの操作」）、中に「削除」（送り先 `/izakaya_reviews/<番号>?locale=…`）。匿名の自分のクチコミも同じ。`mine` の無いクチコミには、どちらも無い。
- [ ] T043 [US5] E2E `e2e/izakaya-reviews.spec.ts` に US5 の場面 1〜3 を足す（T033 の後）。読む: spec の US5、contracts/screens.md の 6、research.md の R-09・R-14・R-15。触る: `e2e/izakaya-reviews.spec.ts`。
  - 使う店は「E2E の決まり」のテーブルのとおり（場面 1 は `REVIEW_SHOP_W7`、場面 2 は `W8`、場面 3 は `W9`）。
  - 新しい人が書いたクチコミの「…」→「削除」→ 確認（開いたときのフォーカスは「キャンセル」）→「削除」→ 帯「クチコミを削除しました。」、消えて件数と「クチコミ X」が1つ減り、節の見出しにフォーカス、URL が変わらない（場面 1）。「…」を開いて Esc で閉じると「…」にフォーカスが戻る。
  - 別の新しい人とログインしていない人には、そのクチコミに「自分」も「…」も無く、`page.request` で `DELETE` を送っても 404（場面 2）。
  - 匿名で書いた本人には「自分」と「…」が出て、ほかの人の画面と `.data` の応答には、本人のものかの印もクチコミの番号も無い（場面 3）。ほかの人の `.data` に、`"mine"` の文字と、書いた人が送った `request_id`・書いた人の画面の `viewer.requestId` が無い（T1 の (c)）。旧ユーザー（`LEGACY_GOOGLE_SUB`）で合成の自分のクチコミの印を見る（消さない）。

### Implementation for User Story 5

- [ ] T044 [US5] 消す口。読む: contracts/http.md の 0・2、data-model.md の 3.3。触る: `app/routes.ts`・`app/routes/izakaya-review.tsx`（新しい）。`izakaya_reviews/:id` の経路（loader は 404、部品は null、`DELETE` だけ、`clientAction` は `runServerAction`）。`inline` は T034 の読み方。`removeOwnReview` の結果を応答に写す。T039 が通る（T028 の `DELETE` も通る）。
- [ ] T044a [US5] 本人が消した行の定期の削除（S-03 の A'。P1）。読む: data-model.md の 3.6、research.md の R-18、今の `workers/session-cleanup.ts`。触る: `workers/review-cleanup.ts`（新しい）・`workers/scheduled.ts`・`workers/app.ts`。`cleanupRemovedReviews` は文1つ（data-model.md の 3.6）で、前の日の日付は今の `app/lib/oji/day-jst.ts` の `dayJst` で作る。`REVIEW_CLEANUP_LIMIT` はこのファイルの定数。`ScheduledJob` の `job` に `review-cleanup` を足し、`workers/app.ts` の `runScheduledJobs` の3つ目にする（Cron は変えない。`wrangler.jsonc` は触らない）。例外を投げない・ログの1行はセッションの削除と同じ形。T041a が通る（T007 の後）。
- [ ] T045 [US5] 削除のボタン。読む: research.md の R-15。触る: `app/components/delete-button.tsx`・`app/i18n/ja.ts`・`app/i18n/en.ts`。操作 `review_destroy` を足し、消えた後のフォーカスの先を渡せる引数を足す。辞書に `izakaya_reviews.confirm_delete` を足す（「削除」「キャンセル」は今の `plans.index.delete`・`plans.confirm_cancel`）。T040 が通る。
- [ ] T046 [US5] 自分の印と「…」。読む: contracts/screens.md の 6、research.md の R-15、`docs/design.md` の 5（F22 の旅程表のカードの「…」）。触る: `app/components/review-item.tsx`・`app/i18n/ja.ts`・`app/i18n/en.ts`。
  - `mine` のあるクチコミだけ、「自分」の印（`--secondary` の地・`--secondary-foreground`・13px・丸い札）と、F22 と同じ `<details>`（`summary` は 44×44 の丸・透明の地・開くとシアンの枠・iOS の三角を消す、開くと本文の下に `DeleteButton` の行、Esc で閉じて `summary` へ）。消えた後のフォーカスは節の見出し（R-09）。
  - 辞書に `izakaya_reviews.mine`・`izakaya_reviews.actions` を足す。T041・T042 が通り、T043 を手元で流す。

**Checkpoint**: US1〜US5 がそろう。

---

## Phase 8: 今のテストの直し

**Purpose**: 詳細の追加を枠からシートに移し、2つの行をやめたことで落ちる今の E2E と単体テストを、確かめる中身を変えずに直す（SC-005）。

- [ ] T047 今の E2E を直す（確かめる中身は変えない）。読む: research.md の R-14 の「今の E2E の直し」、contracts/screens.md の 3・7。触る:
  - `e2e/plan-add.spec.ts`（詳細の枠から足す → 「旅程表追加」のシートから足す。JavaScript を切った確かめは節の後ろの枠から。S-01 の A）
  - `e2e/izakaya-detail.spec.ts`（2つのボタンの名前と置き場所）、`e2e/opening-hours.spec.ts`（ボタンの名前の定数）
  - `e2e/in-page-actions.spec.ts`・`e2e/plan-journey.spec.ts`・`e2e/back-cache.spec.ts`・`e2e/error-notices.spec.ts`・`e2e/helpers/error-notices.ts`・`e2e/helpers/f5-screens.ts`（詳細から足す所をシートから。シートの中は `dialog` から探す）
  - R-14 に無いが同じ直しが要るもの: `e2e/error-notices-a11y.spec.ts`（「旅程表を選んでいない」の場面）と `e2e/helpers/f7-screens.ts`（撮影の `izakayas-plan-required`）。どちらも詳細の「追加」を `main` の中で押している
  - `e2e/contrast.spec.ts`（詳細の2つのシート〈旅程表追加・書く〉とクチコミの節〈名前・匿名・自分の印と「…」を開いた〉の場面を足す。axe の違反 0）
  - `e2e/screenshots.spec.ts`（F15 の枠を撮る所をシートに。撮影の名前は今のまま）
  - おぢのシートから足す E2E（`e2e/oji-*.spec.ts`・`e2e/helpers/oji.ts`）は変えない。ほかに詳細の「追加」・2つの行を使う所が見つかったら、同じ直しをしてこの一覧に書き足す。
- [ ] T048 今の単体テストのうち、ここまでの Phase で直していないもので落ちるもの（`pnpm test` の全体）を直す（確かめる中身は変えない。直したファイルと理由を報告に書く）。読む: このファイルの Phase 3〜7。触る: 落ちたテストのファイルだけ。

---

## Phase 9: 文書と文案

**Purpose**: 決まりの写し・運営の手順書・規約とプライバシーポリシーの文案・撮影。

- [ ] T049 [P] `docs/architecture.md` を直す（plan の「architecture.md と design.md の変える所」のテーブルの architecture.md の8行）。読む: plan.md のそのテーブル、data-model.md、contracts/。触る: `docs/architecture.md`。2 節（新しいファイル）・3 節（詳細の loader の値と読み直し）・4 節（URL の互換表に `POST /izakaya_reviews`・`DELETE /izakaya_reviews/:id`。A-008）・5 節（詳細の並び・丸いボタン・2つのシート・節・JavaScript が無いときの枠〈S-01 の A〉）・6 節・7 節・8 節（定期の処理のログに `job: "review-cleanup"` の1行）・14 節（`izakaya_reviews`・文・1日の上限・消したクチコミ〈S-03 の A'。本人が消した行の定期の削除〉・`0005`・`docs/operations/review-removal.md` へのリンク。ユーザーを消す機能は今は無く、作るときは先にその人のクチコミの行を消すか書いた人の結び付けを外す要ること〈参照は NO ACTION。plan の「見送ったこと」の D1〉の一言）と変更の履歴。定期の処理の一覧（`workers/scheduled.ts` の仕事）を書いている節があれば、`review-cleanup` を足す。
- [ ] T050 [P] `docs/design.md` を直す（同じテーブルの design.md の2行）。読む: plan.md のそのテーブル、contracts/screens.md の 2〜6。触る: `docs/design.md`。4 節（丸いボタンのアイコンの丸・クチコミの1件の角 20px）・5 節（丸いボタンの列、シートの高さを中身に合わせる、クチコミの1件、「自分」の印、ラジオ）と変更の履歴。
- [ ] T051 [P] 差分台帳 `docs/deviations.md` の C-043・A-008 に、関門1の決定を書き足す。読む: research.md の S-01〜S-04（Nao が選んだ案）、data-model.md。触る: `docs/deviations.md`。
  - C-043 に S-01（JavaScript が無いときの「旅程表追加」の枠。C-037 を保つ。S-01 の A）・S-04（シートの中の失敗の知らせ。S-04 の A）、A-008 に S-01（書く枠）・S-02（最初 5 件・10 件ずつ・新しい 50 件まで。S-02 の A）・S-03（消しても行を残し本文と名前を空にし、本人が消した行は前の日より前のものを定期の処理で消す。運営が消した行は残す。S-03 の A' と小さな選択の a）・S-04・口の URL・匿名の説明と名前を残す説明の一文。冒頭の版の行（v0.53）を足す。
- [ ] T052 [P] 運営がクチコミを消す手順書 `docs/operations/review-removal.md`（新しい。新しいディレクトリ）。読む: research.md の R-12、data-model.md の 3.4、S-03。触る: `docs/operations/review-removal.md`。いつ使うかと判断する人、見つけ方（書いた人の列を選ばない `SELECT`）、消す文（`UPDATE … removed_by = 'operator'`。手で `DELETE` を使わない。運営が消した行は残る〈S-03 の A' の小さな選択が a〉。S-03 の A'）、確かめ、守ること（見た本文を記録に写さない、staging で試すときは `--env staging`）。実データの値を書かない。
- [ ] T053 [P] 規約とプライバシーポリシーの追記の文案。読む: research.md の R-11、spec の FR-018、S-03。触る: `app/content/terms.tsx`・`app/content/privacy-policy.tsx`・`e2e/static-pages.spec.ts`。
  - 利用規約の「第13条（クチコミ）」を第12条の後に（R-11 の (1)〜(5)）、プライバシーポリシーの節「クチコミ」を「西成おぢに相談」の後に（R-11 の (1)〜(5)。(4) は S-03 の A' の書き方で、消した行を残す期間〈本人が消したものは投稿した日の翌々日まで、当社が消したものは期間を定めずに残す〉を書く）。日本語だけ（Q-006）。ファイルの頭のコメントに「文案で、F23 の関門2で Nao が承認する（承認の前）」。第6条・第7条と「お客様から取得する情報」は直さない（文案のときに Nao と確かめる点として PR の本文に書く）。
  - `e2e/static-pages.spec.ts` の `DOCUMENTS` の見出しに「第13条（クチコミ）」と「クチコミ」を足す。
- [ ] T054 [P] 撮影 `@f23` を `e2e/screenshots.spec.ts` に足す（S-05 の A の7枚）。読む: research.md の S-05、contracts/screens.md の 9。触る: `e2e/screenshots.spec.ts`（場面の手順が長ければ `e2e/helpers/f23-screens.ts` を新しく作る）。スマホ・日本語の5枚（詳細〈ログインしていない〉、詳細〈ログイン中〉、旅程表追加のシート、クチコミの節〈名前・匿名・自分の印と「…」を開いた〉、書くシート〈匿名を選んだ状態〉）、スマホ・英語の1枚（詳細〈ログイン中〉）、パソコン・日本語の1枚（詳細〈ログイン中〉）。合成データだけ。T047 の `e2e/screenshots.spec.ts` の直しの後。
- [ ] T055 `ROADMAP.md`（F23 の行と節。状態はマージの PR で完了）と `docs/STATUS.md`（T 番号の行に今の段階と次の一手）を写す。読む: このファイルの進み具合。触る: `ROADMAP.md`・`docs/STATUS.md`。

---

## Phase 10: 確かめと関門2

> **関門2（マージの前）**
>
> - [ ] `/speckit-converge` が Converged（または残りが LOW だけで、その一覧と見送る理由を PR の本文に書いた）。
> - [ ] （CI）CI で、型チェック・禁止パターンの検査・テスト（E2E を含む）・ビルドが通った。
> - [ ] （Nao）実装の中で出した文案（規約とプライバシーポリシーの追記、新しい文言）を承認した。
> - [ ] 独立したサブエージェントがコードをレビューし、（Nao）PR を承認した（PR の説明・CI の結果・主な画面の撮影を見る）。

- [ ] T056 手元の検査（共通の決まりのすべて）を流し、変えた E2E のファイルを手元で流す。quickstart の 1 と、この作業環境でできる 2 の確かめをする。
- [ ] T057 設計に関わっていないサブエージェント（Opus）にコードをレビューさせる（安全に関わる所〈口の確かめる順・持ち主の条件・FR-009 の値・ログ・CSRF〉は全部、ほかはテストと要所）。直したことをこの文書の最後に書く。
- [ ] T058 `/speckit-converge` を Converged まで回す（足す作業があればこの文書に足して実装する）。T056 の後にコードが変わったら T056 を流し直す。
- [ ] T059 （CI）PR の最後のコミットで、Actions の「CI」を1回動かす（Claude が gh で起こす。起こせなければ Nao に頼む）。流したコミットと run と結果を PR の説明に書く。
- [ ] T060 （CI）Actions の「Screenshots」を `@f23` で1回動かす（S-05 の A）。T059 と同じコミット。
- [ ] T061 下書きの PR の本文に、関門2で Nao が見るもの（撮影、新しい文言の日英、規約とプライバシーポリシーの文案、運営の手順書、converge の残り、「お客様から取得する情報」を直さない理由）をまとめる。
- [ ] T062 （Nao）関門2: 撮影・文言・規約とプライバシーポリシーの文案を見て承認し、PR を承認する。マージの PR で `ROADMAP.md` の F23 の状態を完了にする。

---

## Phase 11: マージの後（staging の確認）

**Purpose**: D1 のマイグレーションを含むので、main に入れてから staging に出す（CLAUDE.md の「デプロイ」）。

- [ ] T063 （Nao）「Deploy staging」を main で動かし（`0005` が staging の D1 に当たる）、quickstart の 3 の 1〜7 を確かめる（テーブルがある・iPhone の Safari での見た目とシートと書く・消す・旅程表への追加・キーボードが出ている間も「投稿する」が押せる・詳細の CPU 時間〈1102 が0件・中央値 5ms 以下〉・写真の部品の要求が増えない・手順書で合成のクチコミを1件消す・Workers Logs に本文と名前が無い・定期の処理 `review-cleanup` の行が出て、本人が消した前の日より前の行が残らない）。
- [ ] T064 T063 の結果を `docs/staging-checks.md` の F23 の節（新しい）と `docs/STATUS.md` に書く（件数と合否だけ。実データの値は書かない）。

---

## Dependencies & Execution Order

### Phase Dependencies

- **関門1** → Setup（Phase 1） → Foundational（Phase 2）。Phase 2 はすべてのストーリーを止める。
  - T002〜T006 を先に書いて失敗を確かめる。T007（テーブル）は T003・T006 を書いた後、T009・T011 の前。T010 は T009 の後。
- **US1（Phase 3）**: Phase 2 の後。MVP。
- **US2（Phase 4）**: US1 の後（`detail-actions.tsx`・`izakaya.tsx` を広げる）。
- **US3（Phase 5）**: US1 の後（`review-section.tsx` を広げる）。US2 と同じ `izakaya.tsx`・辞書を触るので、US2 の後に1つずつ。
- **US4（Phase 6）**: US3 の後（節に「書く」とフォームを足す）。
- **US5（Phase 7）**: US4 の後（E2E で自分が書いたクチコミを消す。`review-item.tsx` を広げる）。定期の削除（T041a・T044a）は画面に関わらないので、T007・T009 の後ならほかの US5 のタスクと別に進めてよい。
- **今のテストの直し（Phase 8）**: US2 の後なら始めてよい（詳細の追加に関わる E2E は US2 の後に落ちる）。手元で流せない E2E は、T059 の CI の1回でまとめて確かめる。
- **文書と文案（Phase 9）**: T049〜T053 は US5 の後（中身がそろってから）。T054 は T047 の後。T055 は最後。
- **確かめと関門2（Phase 10）**: すべての後。**Phase 11**: マージの後。

### Within Each User Story

- テストを先に書き、失敗することを確かめてから実装する（憲法 VI）。
- 同じファイル（`app/i18n/ja.ts`・`en.ts`・`app/routes/izakaya.tsx`・`app/components/detail-actions.tsx`・`review-section.tsx`・`review-item.tsx`・`app/routes.ts`・`test/review-section.test.tsx`・`test/izakaya-page.test.tsx`・`test/node/contrast.test.ts`〈T012a → T032 → T041〉・`app/app.css`・`e2e/detail-actions.spec.ts`・`e2e/izakaya-reviews.spec.ts`・`e2e/helpers/reviews.ts`）を触るタスクは順に行う。

### Parallel Opportunities

- Phase 2: T002〜T006（別のファイル）、T008 と T011（T007 の後）。
- US1: T012・T012a・T013。US2: T018 と T019。US4: T027〜T030 と T032。US5: T039〜T041・T041a。
- Phase 9: T049〜T053（別のファイル）。

## Parallel Example: Phase 2

```text
先に書くテスト（並べてよい）:
  T002 test/reviews-rules.test.ts
  T003 test/db/izakaya-reviews.test.ts
  T004 test/db/izakaya-detail.test.ts
  T005 test/izakaya-route.test.ts
  T006 scripts/seed/test/synthetic.test.ts・test/db/seed.test.ts
T007 の後に並べてよい実装:
  T008 app/lib/reviews/rules.ts
  T011 scripts/seed/synthetic.ts・seed-sql.ts
```

## Implementation Strategy

### MVP First（User Story 1）

1. Phase 1・2 を済ませる（画面はまだ今のまま）。
2. US1 で丸いボタンの列にし、E2E で確かめる（旅程表への追加は節の後ろの枠から）。
3. US2 でシートにし、Phase 8 の E2E の直しのうち詳細の追加に関わるものを進める。
4. US3 → US4 → US5 でクチコミをそろえる。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- 実装は Sonnet（effort high）に、Phase を1つずつ渡す。「（Nao）」「（CI）」のタスクと、Opus が自分でする T057 の確かめ・T058 は渡さない。T049〜T052・T055 の機械的な写しは Sonnet（effort medium）でよい。
- 安全に関わる所（T009・T010・T034・T036・T044 の口と文、T044a の消す文、FR-009 の値、ログ）は、Opus が差分を全部読む。

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Verify tests fail before implementing
- Commit after each task or logical group（件名は `F23: …`・`F23 US1: …`）
- Stop at any checkpoint to validate story independently

---

## 要件との対応

| 要件 | タスク |
| --- | --- |
| FR-001・FR-002・SC-001・SC-002 | T012・T012a・T013・T014・T016・T017 |
| FR-003 | T012・T014・T016 |
| FR-004 | T014・T016・T017 |
| FR-005・FR-006 | T018〜T023（U1 の `SheetTrigger`・U2 の状態の持ち方・A1 の帯の出し方を含む）、T047 |
| FR-007・FR-008 | T002・T004・T023・T024〜T026 |
| FR-009・SC-004 | T003〜T006・T011・T025・T027・T033・T039・T043 |
| FR-010・FR-012・FR-013・SC-003 | T029・T030・T031・T033・T035・T037・T038 |
| FR-011 | T002・T008・T027・T028・T034・T036 |
| FR-014 | T003・T009・T027・T033・T041a・T044a |
| FR-015 | T003・T009 |
| FR-016 | T030・T037・T039〜T046（T041a・T044a を含む） |
| FR-017 | T052、T063 |
| FR-018 | T053（消した行を残す期間を含む）、T062 |
| FR-019 | T027・T039・T041a、T063 |
| FR-020 | T014・T020・T047、T063 |
| FR-021 | T012a・T015・T022・T026・T032・T035・T038・T041・T045・T046 |
| FR-022・SC-005 | 各 Phase のテスト、T047・T048 |
| SC-006 | T054・T060・T062 |

---

## S が推しと違ったときに直す所

関門1で、S-01〜S-05 のどれかが推し（S-03 は A'〈小さな選択は a〉、ほかは A）でない答えになったら、関門1の後・実装の前に、次のタスクと文書を直す。

- **S-01（JavaScript が無いとき）**
  - B（JavaScript が要る機能にする）: T012・T016 の「動き出す前は `<a>`」を「動き出すまで `disabled`」に。T019・T023・T031 と T038 の JavaScript が無いときの枠、T027 と T036 の `inline` なしの 303 と Cookie の知らせ（書く口は `inline` だけにするかを決め直す）、T029・T035 の `FIELD_FLASH_KEYS` の2つ、T005 と T010 の `viewer.requestId` を外す。T033 と T047（`plan-add.spec.ts`）の JavaScript を切った確かめを外す。T051 で C-037 の「JavaScript が無くても足せる」を書き直す。contracts/http.md の 1・screens.md の 7、data-model.md の 4 を直す。
  - C（CSS の `:target`）: T023・T038 の枠を、下に貼り付くシートの形の CSS と `#` へのリンクで閉じる形に。T019・T031 の class の確かめを直す。contracts/screens.md の 7 を直す。
- **S-02（件数と「もっと見る」）**
  - B（口から 10 件ずつ取る）: 新しい `GET /izakaya_reviews` の口のテストと実装のタスクを US3 に足す（`app/routes/izakaya-reviews.tsx` の loader を 404 でなくする）。T003・T004・T009・T010 の `LIMIT 50` と `capped`、T002・T008 の定数、T023・T024〜T026 の「もっと見る」と6件目からを隠す class（JavaScript が無いときに読める件数も決め直す）、T025 の JavaScript を切って 50 件まで読める確かめ、T006・T011 の 51 件以上の店を直す。data-model.md の 3.1・4・6、contracts/http.md を直す。
  - C（URL に件数）: T010 の loader が `reviews` のクエリを読む形（許可した値だけ）に。T024〜T026 の「もっと見る」をリンクに。T014 の「URL が変わらない」の確かめの範囲を見直す。
- **S-03（消したクチコミ）**
  - A（定期の削除をしない）: T041a・T044a を外し、T049 の 8 節の定期の処理のログの行と 14 節の定期の削除を外す。T011 の合成の消したクチコミは本人が消したものでもよい。T053 のプライバシーポリシーの (4) を「本文と名前を消し、記録〈アカウント・店・日時〉が残る」に書き直す。T063 と quickstart の 3 の 7 を外す。research.md の R-18・R-11 の (4)、data-model.md の 3.6・7、plan の Summary と「Nao に知らせること」を直す。
  - 小さな選択が b（運営が消した行も消す）: T041a の「運営が消した行は残る」を「前の日より前のものは消える」に、T044a の文の条件を `removed_at IS NOT NULL` に広げる。T052 の手順書（運営が消した行は残らない。乱用の調べで中身を残すときは、消す前に Nao の手元にだけ写す）、T053 の (4) を書き直す。data-model.md の 3.4・3.6・7、research.md の R-12・R-18 を直す。
  - B（印だけ付けて本文も残す）: T003・T009・T039 の「本文と名前を空にする」を外す。T041a・T044a を外す（または残す期間を決め直す）。T052 の手順書、T053 のプライバシーポリシーの (4) を書き直す。data-model.md の 3.3・3.4・3.6 を直す。
  - C（行を消し、数は別のテーブル）: T007 のマイグレーション（テーブル2つ）、T003・T009 の書く文と消す文（`DELETE` と数の文。`batch()` の2つの書き込みになるので、途中の失敗で巻き戻るテストを T003 に足す）、T041a・T044a（数のテーブルの古い行を消す形に）、T052・T053 を直す。data-model.md の 1〜3・7 を直す。
- **S-04（シートの中の失敗の知らせ）**
  - B（シートを閉じて帯）: T018・T021 の新しい型を「失敗でも帯とシートを閉じる〈閉じ終えてから帯。A1〉」に、T020・T031・T033・T038 の「シートの中に知らせ」を「閉じて帯、開き直すと書きかけが戻る」に直す（書きかけをシートの外に持つ作り〈U2〉はそのまま使える）。T029・T035 の data-model.md の 5 のテーブルの「出す所」を帯だけにする。contracts/screens.md の 3・5、data-model.md の 5 を直す。
- **S-05（撮影）**
  - B（スマホ・日本語の3枚）: T054 の場面を3枚に減らす。
