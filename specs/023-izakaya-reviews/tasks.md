---

description: "Task list for F23 居酒屋のクチコミと詳細の操作の整理"
---

# Tasks: 居酒屋のクチコミと詳細の操作の整理（F23）

**Input**: Design documents from `specs/023-izakaya-reviews/`

**Prerequisites**: plan.md, spec.md（clarify 済み）, research.md（S-01〜S-05 と関門1の決定、文言の案、R-01〜R-17。R-18 は取り消し）, data-model.md, contracts/http.md・screens.md, quickstart.md

**Tests**: 憲法 VI と spec の FR-022 がテストを求めている。ドメインロジック（本文の整え方・検証・表示する名前・日付の形・件数と上限の決まり）の単体テスト、ローカルの D1 の結合テスト（一覧と件数・書く文の上限と二重送信・消す文の持ち主）、2つの口の経路のテスト（contracts/http.md の状態のすべて）、サーバーの描画の単体テスト、US ごとの E2E（合成データ）を、実装の前に書き、失敗することを確かめる。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）: 済み（2026-12-23 Nao「推しどおりでok」）**
>
> - [x] `/speckit-analyze` を、CRITICAL と HIGH が無くなるまで回す（ROADMAP の F23 の欄・差分台帳・`docs/architecture.md` も読み、対応表の抜け・承認されていない差分・architecture.md との食い違いを報告させる）。MEDIUM は直すか、見送る理由を下書きの PR の本文に書く。
> - [x] 設計に関わっていないサブエージェントのレビュー（plan と tasks）を反映する。
> - [x] （Nao）plan の選択 S-01〜S-05・文言の案（research.md）・「Nao に知らせること」（シートと写真の部品の解釈、失敗の知らせの場所、匿名の説明と名前を残す説明の一文、マージの時期）を承認する（S-01 は B、S-03 は D〈物理削除〉、ほかは A。2026-12-23 Nao「推しどおりでok」）。
> - [x] （Nao）`checklists/review.md` の 23 項目に印を付ける（Claude が Nao の答えの印をファイルに写す。項目の文と根拠は関門1の決定に合わせて直した）。
> - 関門1の決定（S-01 は B〈JavaScript が無いと「旅程表追加」と「書く」は押せない〉、S-03 は D〈本人も運営も行ごと消し、1日の数は残っている行で数える〉、S-02・S-04・S-05 は A）は、2026-12-23 にこの文書と spec・plan・research.md・data-model.md・contracts・quickstart・checklist に反映した（この文書の最後の「関門1の決定で直したこと」）。
>
> **共通の決まり**
>
> - 依存を足さない・外さない（R-13）。シートは今の `app/components/ui/sheet.tsx`、確認は `ui/alert-dialog.tsx`、ラジオはブラウザの `<input type="radio">`。`ui/sheet.tsx` の既定の高さ（おぢのシートが使う）は変えず、F23 のシートは `className` で `h-auto max-h-[75svh]` を渡す。依存が要りそうなら、止めて報告する。
> - マイグレーションは `migrations/0005_izakaya_reviews.sql` の1つだけ（足すだけ）。生成した SQL に `DROP` があったら止めて報告する（CLAUDE.md の「作業の分担」）。
> - D1 に書く処理は1つの文か `env.DB.batch`。要求の中で Prisma の client を使わない（`env.DB` の文）。持ち主の確かめは書く文の条件の中。連鎖削除を使わない（憲法 II）。書く文は1つ（`batch()` の2・3つ目は読むだけ）、消す文も1つの `DELETE`（S-03 の D）なので、「`batch()` の途中の失敗で巻き戻る」テストの対象は無い（data-model.md の 3.2・3.3）。2つ目の書く文を足すことになったら、止めて報告する。
> - 画面と応答のデータに、書いた人のユーザーの番号・Google の ID・セッションの値・作った時刻・他人のクチコミの番号・匿名の人の名前を入れない（FR-009。research.md R-06）。ログ（`console` の行）にクチコミの本文・表示名・番号・`request_id` を出さない（FR-019）。
> - FR-009 の確かめ方（research.md R-06 の「確かめ方」。T1）: 経路と loader のテストでは、値の欄の名前の一覧を `toStrictEqual` で固定する（他人として見たとき・匿名・本人・ログインしていないとき）。経路と loader と D1 の結合テストでは、テストの中で一意の値の人（番号 990001〜、Google の ID の印 `zz-review-author-sub-`、匿名だけを書く人の名前の印 `zz-review-author-anon-`）を作り、それが値と応答に無いことを探す（番号は前後に数字が続かない形で探す）。E2E では、合成データの値（合成のクチコミの番号 700001〜、Google の ID の印 `synthetic-user-`、匿名だけを書く合成ユーザー3 の名前「合成ユーザー3」）が、HTML・`.data`・口の応答に無いことを探す。合成のクチコミを書く人は合成データにすでにいるユーザー（1〜3）で、高い番号のユーザーを足さない（ユーザーの番号は `AUTOINCREMENT` なので、足すと後でログインで作られる人の番号が変わる。`test/db/login.test.ts`）。ユーザーの番号は小さく、ほかの値に紛れるので E2E では探さず、欄の一覧の `toStrictEqual` が担う（2026-12-23 に T006・T011 で決めた）。他人として見た `.data` には、`"mine"` の文字と、書いた人が送った `request_id` も無いことを確かめる。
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
>     | `REVIEW_SHOP_MIXED` | 合成のクチコミ（名前・匿名・旧ユーザーの名前と匿名・改行と HTML のような文字）のある店 | US3 の場面 1・2・5、SC-004 の確かめ、JavaScript を切った文脈で「書く」が押せない確かめ（S-01 の B）、`e2e/detail-actions.spec.ts`（「クチコミ X」）、`e2e/contrast.spec.ts`（節と書くシートを開くだけ）、`e2e/screenshots.spec.ts`（`@f23`） | 読むだけ（シートを開いても送らない） |
>     | `REVIEW_SHOP_EMPTY` | クチコミの無い店（誰も書かない） | US3 の場面 3（「クチコミ 0」）、US4 の場面 4（ログインの案内） | 読むだけ |
>     | `REVIEW_SHOP_MANY` | 合成のクチコミが 51 件以上ある店 | US3 の場面 4（「もっと見る」・50 件で止まる）、JavaScript を切って 50 件まで読める確かめ | 読むだけ |
>     | `REVIEW_SHOP_W1` | クチコミの無い店 | US4 の場面 1・2（匿名と名前で書く。成功の帯が `aria-hidden` の中に無い〈A1〉。ja と en は1本の中で順に確かめる〈US5 の場面 1 と同じ〉） | 書く |
>     | `REVIEW_SHOP_W2` | 同上 | US4 の場面 3（空・長すぎ。送らない）と、画面の高さを縮めて「投稿する」に届く確かめ（M1） | 送らない（誤って送っても、ほかを揺らさない） |
>     | `REVIEW_SHOP_W3` | 同上 | US4 の場面 5（上限） | 書く（11件） |
>     | `REVIEW_SHOP_W4` | 同上 | US4 の場面 6（通信の失敗とログイン切れ・同じ `request_id` で送り直して1件・本文を直すと新しい `request_id`〈U6〉）。この4本は `test.describe.configure({ mode: "serial" })` のまとまりで順に流す（店は増やさない） | 書く |
>     | `REVIEW_SHOP_W5` | 同上 | 二重押しで1件 | 書く |
>     | `REVIEW_SHOP_W6` | 同上 | US5 の場面 1（消す・「…」を Esc で閉じる） | 書いて消す |
>     | `REVIEW_SHOP_W7` | 同上 | US5 の場面 2（別の人とログインしていない人には出ず、`DELETE` は 404） | 書く |
>     | `REVIEW_SHOP_W8` | 同上 | US5 の場面 3（匿名で書いた本人。他人の `.data` に `"mine"`・書いた人が送った `request_id` が無い） | 書く |
>     | `REVIEW_SHOP_W9` | 同上 | 失敗の後に閉じて開き直すと書きかけが戻る・送っている途中で閉じても結果が帯に出る（U2） | 書く |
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
- 「（S-01 の B）」「（S-03 の D）」などは、関門1の決定による中身（最後の「関門1の決定で直したこと」）。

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

- [X] T001 `.specify/feature.json` が `{"feature_directory":"specs/023-izakaya-reviews"}` であることを確かめ（無ければ作る）、`pnpm install`・`pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm typecheck`・`pnpm test`・`pnpm test:scripts` が通ることを確かめる（通らなければ止めて報告する）。

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: クチコミの決まり（純粋な関数）、テーブルとマイグレーション、D1 の文、詳細の loader の値（件数と一覧と `viewer`）、合成データ。US1 の「クチコミ X」と US3〜US5 のすべてが使う。

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### テスト（先に書き、失敗することを確かめる）

- [X] T002 [P] ドメインロジックの単体テスト `test/reviews-rules.test.ts`（新しい）。読む: research.md の R-07・R-08・R-10・R-14、data-model.md の 6、S-02。触る: `test/reviews-rules.test.ts`。
  - `normalizeReviewBody`（research.md R-07。S1）: `\r\n`・`\r`・U+2028・U+2029 → `\n`、`/[\p{Cc}\p{Cf}]/u` に当たる文字を除く（C0〈`\n` を除く。タブも除く〉・U+007F・C1・U+200B・U+2060・U+FEFF・U+00AD・向きの制御〈U+200E・U+200F・U+202A〜U+202E・U+2066〜U+2069・U+061C〉・U+FFF9〜U+FFFB・U+180E など、一覧に無い Cf の文字も1つ）、U+200C・U+200D・異体字セレクタ（U+FE0F・U+E0100）は残す（家族の絵文字・国旗・異体字の付いた文字が壊れない）、タグ文字は黒旗 U+1F3F4 に続く旗の並び（イングランドの旗）の中だけ残し、旗の並びの外（文の途中・黒旗の無い所・U+E007F で終わらない並び）では除く、行末の空白と空白だけの行、`\n` が4つ以上続くと3つに、前後の空白と全角の空白を除く。NFC にしない。
  - `validateReviewForm`: 空・空白だけ・残した見えない文字だけ・見た目が空白の文字（U+3164・U+115F・U+1160・U+FFA0・U+2800）だけ（空白と混ぜたものも）は `blank`、見た目が空白の文字にほかの文字が付いていれば通り、その文字は除かずに残る、整えた後の書記素 200 は通り 201 は `too_long`、書記素を数える前に UTF-16 の長さ 2,000 を超えると `too_long`、`display` が `named`・`anonymous` 以外か無いと `display`、理由は重ねて返す。通ったときの値は整えた後の本文（`data-model.md` の `IzakayaReview.body`・`IzakayaReview.display`）。
  - `reviewAuthorLabel`（匿名は渡した「匿名」の文言、名前は表示名のまま）、`formatReviewDate`（ja「2026年12月22日」・en "Dec 22, 2026"、月末・年の境、時刻を使わない）、`visibleReviewCount`（最初 5・10 ずつ・50 まで。S-02 の A）、`isReviewSubmission`（`POST` で `^/izakaya_reviews(\?|$)`、`DELETE` で `^/izakaya_reviews/[1-9][0-9]{0,8}(\?|$)`、`?locale=` つき、ほかの方法と経路は偽）。
  - 定数（`REVIEW_BODY_MAX_GRAPHEMES` など data-model.md の 6 のテーブルの8つ）の値。`request_id` の形の判定（小文字の UUID だけ。大文字・波かっこ・長さ違いは偽。`data-model.md` の `IzakayaReview.requestId`）。
  - `newReviewRequestId`（M1。research.md R-05）: `randomUUID` がある偽の `crypto` ではその値を返す。`randomUUID` が無く `getRandomValues` だけの偽の `crypto` でも、`request_id` の形の判定に合う小文字の UUID（版 4・変種のビット）を返し、2回呼ぶと違う値になる。
- [X] T003 [P] D1 の文の結合テスト `test/db/izakaya-reviews.test.ts`（新しい。テストの D1 にマイグレーション 0005 まで当てる。今の `test/db/oji-consultations.test.ts` の作りに倣う）。読む: data-model.md の 1・3・7、research.md の R-03・R-05・R-06・R-14、S-03。触る: `test/db/izakaya-reviews.test.ts`。
  - 消すテーブルの並びに `izakaya_reviews` を `users`・`izakayas` より前に置き、`sqlite_sequence` も消す（番号の記録の確かめのため）。
  - 一覧と件数（3.1）: 新しい順（番号の大きい順）、50 件まで（`LIMIT ?3`）、件数は 50 件を超えても実際の数、見ている人の行だけ `mine_id` が数でほかは NULL、ログインしていない（`0`）ときはどれも NULL、選んだ列に `user_id`・`created_at`・`request_id` が無い。`EXPLAIN QUERY PLAN` が `izakaya_reviews_izakaya_id_id_idx` を使う。
  - 書く（3.2）: 行の値（`display_name` は `named` のとき投稿したときの `users.name`、`anonymous` のとき NULL。要求の名前は使わない）、後で `users.name` を変えても行の名前は変わらない（FR-015）、非表示の店・place_id の無い店・無い店は0行で `not_found`、同じ人の同じ `request_id` の2回目は行を作らず `duplicate` で、その後に別の `request_id` で作った行の番号が1つだけ進む、同じ `request_id` で違う店は `conflict`、1回目の行を消した後に同じ `request_id` で送ると新しい行として作れる、ほかの人の同じ `request_id` は別の行として作れる、その日に残っている行が9件なら10件目を作れ、10件あれば `limited`、そのうち1件を消すと（残っている行で数えるので）また作れる、店を問わず数える、前の日（`day_jst` が違う）の行とほかの人の行は数えない（S-03 の D）。
  - 消す（3.3）: 本人の行は行ごと無くなる（`RETURNING` の1行。S-03 の D）。他人の行・無い番号・もう消した番号は0行（どれも同じ `not_found`）で、ほかの行は変わらない。載せていない店の自分の行は消せる。消した後は一覧と件数に出ず、1日の数にも入らない。消した番号は使い直されない（次に作った行の番号が進む）。
  - 列（FR-009・FR-019。SC-004）: `PRAGMA table_info('izakaya_reviews')` に、メール・Google の ID・IP・セッション・Cookie・緯度経度に当たる列が無い。
- [X] T004 [P] 詳細の読み取りの結合テスト `test/db/izakaya-detail.test.ts` に足す。読む: data-model.md の 3.1・4、research.md の R-03、contracts/http.md の 3。触る: `test/db/izakaya-detail.test.ts`。
  - 詳細の読み取り（今の `getIzakayaDetail` を広げたもの）が、`batch()` の1回（店・タグ・件数・一覧の4文）で、店とタグに加えて `reviews`（`total`・`items`・`capped`）を返す。引数に見ている人の番号（無ければ `0`）。
  - `items` の写し方: `named` で表示名があれば `{ anonymous: false, name }`、ほかは `{ anonymous: true }` で `name` の欄が無い、`mine` は見ている人の行だけ（ほかの値には `mine` の欄自体が無い）、`date` は `day_jst` の文字。欄の名前の一覧を `toStrictEqual` で固定する（`reviews` は `capped`・`items`・`total`、他人の1件は `author`・`body`・`date`、本人の1件はそれに `mine`〈中は `id` だけ〉、`author` は `anonymous` か `anonymous`・`name`。T1）。
  - 載せていない店は今どおり `null`（クチコミの文の結果を使わない）。消すテーブルの並びに `izakaya_reviews` を足す。
- [X] T005 [P] 詳細の loader の値のテスト `test/izakaya-route.test.ts` に足す。読む: data-model.md の 4、research.md の R-06、contracts/http.md の 3。触る: `test/izakaya-route.test.ts`。
  - ログイン中は `viewer: { name }`（本人の今の名前。`requestId` は持たない。S-01 の B）、ログインしていないときは `viewer: null`。
  - 欄の一覧の固定（T1。research.md R-06 の確かめ方）: loader の値の `reviews`・`items` の各1件・`author`・`viewer` の欄の名前の一覧を `toStrictEqual` で確かめ、余分な欄が無い。他人として見たとき（どの1件にも `mine` が無い）・匿名のクチコミ（`author` は `anonymous` だけ）・本人として見たとき（本人の1件だけ `mine`）・ログインしていないとき（`viewer` が null で、どの1件にも `mine` が無い）のそれぞれ。
  - loader の値を `JSON.stringify` した文字に、テストで作ったクチコミを書く人の番号・Google の ID・匿名で書いた人の名前・他人のクチコミの番号が無い（FR-009。他人として見たとき・ログインしていないとき・本人として見たとき）。番号は前後に数字が続かない形で探し、Google の ID と名前は一意の印（`zz-review-author-sub-`・`zz-review-author-anon-`）を付けた値で、テストの中で番号 990001〜 の人として作る。他人として見たときは `"mine"` の文字も無い。
  - D1 の往復は今のまま（店の `batch()` の1回と、ログイン中だけ旅程表の1文）。
- [X] T006 [P] 合成データのテスト `scripts/seed/test/synthetic.test.ts` と `test/db/seed.test.ts` に足す。読む: research.md の R-14 の「合成データ」、data-model.md の 1。触る: `scripts/seed/test/synthetic.test.ts`・`test/db/seed.test.ts`。
  - 合成のクチコミに、名前で出したもの・匿名のもの・旧ユーザー（`synthetic-user-0001`）のもの（名前と匿名。E2E の「自分」の印を読むだけで確かめる用）・本文に改行と HTML のような文字がある。51 件以上ある店（S-02 の A の確かめ。`REVIEW_SHOP_MANY`）と、クチコミの無い店（「E2E の決まり」のテーブルの `REVIEW_SHOP_EMPTY` と `REVIEW_SHOP_W1`〜`REVIEW_SHOP_W9` の 10 店。どれも載せている店）がある。名前と本文は合成の値で、`example.invalid` 以外のメールや実在の店名の形が無い。
  - 一意の値（T1。research.md R-06 の確かめ方）: 合成のクチコミの番号は 700001 から（ほかの合成データの番号と重ならない）。書く人は合成データにすでにいるユーザーだけ（合成ユーザー1〈旧ユーザー〉は名前と匿名、合成ユーザー2 は名前で出すだけ、合成ユーザー3 は匿名だけ。高い番号のユーザーを足さない）。匿名だけを書く人の名前は、どのクチコミの値にも無い。合成データを入れてもユーザーの行と番号の記録は変わらない。
  - 合成データを2回入れても同じ結果（クチコミの行の数・番号が変わらない。upsert）。`test/db/seed.test.ts` の `DATA_TABLES` に `izakaya_reviews` を足す。

### 実装

- [X] T007 テーブルとマイグレーション。読む: data-model.md の 1・2、CLAUDE.md の「D1 のマイグレーション」。触る: `prisma/schema.prisma`・`migrations/0005_izakaya_reviews.sql`。
  - `prisma/schema.prisma` に `IzakayaReview` を足し、`User` と `Izakaya` に `izakayaReviews IzakayaReview[]` を足す（`data-model.md` の `IzakayaReview.id`・`IzakayaReview.izakayaId`・`IzakayaReview.userId`・`IzakayaReview.requestId`・`IzakayaReview.display`・`IzakayaReview.displayName`・`IzakayaReview.body`・`IzakayaReview.dayJst`・`IzakayaReview.createdAt`・`IzakayaReview.updatedAt`、索引2つ〈`(izakaya_id, id)`・`(user_id, day_jst)`〉と一意の索引1つ。消した印の列は無い〈S-03 の D〉。参照は `onDelete: NoAction`）。
  - 今の `prisma/schema.prisma` を一時のファイルに写してから直し、`pnpm exec prisma migrate diff --from-schema <写し> --to-schema prisma/schema.prisma --script > migrations/0005_izakaya_reviews.sql`。出力が空でない（`CREATE TABLE "izakaya_reviews"` と `CREATE INDEX` 2つ・`CREATE UNIQUE INDEX` 1つがある）こと、`DROP` が無いこと、参照が `ON DELETE NO ACTION` だけであることを確かめる。`PRISMA_SCHEMA_ENGINE_BINARY` を付けない。
  - `pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm db:reset` が通る。作り直しは無いので `test/helpers/migrate-to.ts` のテストは足さない。
- [X] T008 [P] クチコミの決まり `app/lib/reviews/rules.ts`（新しい。純粋な関数。何もサーバーの部品を import しない）。読む: data-model.md の 6、research.md の R-07・R-08・R-10、S-02。触る: `app/lib/reviews/rules.ts`。
  - 定数8つ（`REVIEW_LIST_INITIAL`・`REVIEW_LIST_STEP`・`REVIEW_LIST_MAX` は S-02 の A）、`normalizeReviewBody`・`validateReviewForm`（書記素は今の `app/lib/auth/name-rules.ts` の `countGraphemes`。I4）・`reviewAuthorLabel`・`formatReviewDate`・`visibleReviewCount`・`isReviewSubmission`・`request_id` の形の判定・`newReviewRequestId`（M1）。本文の整え方は research.md R-07 の文字の種類で決める形（`/[\p{Cc}\p{Cf}]/u` と残す文字。S1）。型 `ReviewItem`・`ReviewListData`（data-model.md の 4）もここに置く（部品と loader の両方が使う）。T002 が通る。
- [X] T009 D1 の文 `app/lib/reviews.server.ts`（新しい）。読む: data-model.md の 3.1〜3.3・3.5、research.md の R-05・R-06。触る: `app/lib/reviews.server.ts`。
  - 一覧と件数の2文を返す関数（詳細の `batch()` に入れるため `D1PreparedStatement` を返す）、行から `ReviewItem` への写し（`data-model.md` の `IzakayaReview.displayName`・`IzakayaReview.dayJst`。他人の行に番号を付けない）、`createReview`（`batch()` の1回に3文。`?8` は `REVIEW_DAILY_LIMIT`。結果は `created`・`duplicate`・`conflict`・`not_found`・`limited`。1日の数はその日に残っている行で数える〈S-03 の D〉）、`removeOwnReview`（持ち主の条件を持つ1つの `DELETE`。行ごと消す。S-03 の D）。日付は `app/lib/oji/day-jst.ts` の `dayJst`、日時は今の `toDbDateTime`（経路が `new Date()` を1回だけ取って渡す）。D1 の失敗は捕まえずに投げる。T003 が通る（T007 の後）。
- [X] T010 詳細の読み取りと loader。読む: data-model.md の 3.1・4、research.md の R-03・R-06、contracts/http.md の 3。触る: `app/lib/izakaya-list.server.ts`・`app/routes/izakaya.tsx`。
  - `getIzakayaDetail` の `batch()` に T009 の2文を足し、見ている人の番号を引数で受ける（loader は `userContext` から取る。要求の値から取らない）。loader の値に `reviews` と `viewer`（ログイン中だけ。`{ name }`。S-01 の B）を足す。画面の並びはまだ変えない（US1）。
  - T004・T005 が通る。今の `test/db/izakaya-detail.test.ts`・`test/izakaya-route.test.ts` の F15 の確かめも変えずに通る。
- [X] T011 [P] 合成のクチコミ。読む: research.md の R-14 の「合成データ」、data-model.md の 1。触る: `scripts/seed/synthetic.ts`・`scripts/seed/seed-sql.ts`（取り込みの `scripts/migrate/lib/import-sql.ts` には触らず、`seed-sql.ts` の中で番号をキーにした upsert の文を足す）。`day_jst` と日時は決まった過去の値（今日の上限に数えられない）。消したクチコミは行ごと無いので、合成データには入れない（S-03 の D）。合成のクチコミ（700001〜）と書く人（合成データにすでにいるユーザー）は T006 のとおり。「E2E の決まり」のテーブルの店（`REVIEW_SHOP_*`）の番号を今の合成の店から決め、`e2e/helpers/reviews.ts`（新しい。番号の定数だけ）に写す（足りなければ止めて報告する）。高い番号のユーザーは足さない（後でログインして作られるユーザーの番号が変わり、`test/db/login.test.ts` が落ちるため）。合成のクチコミの upsert の文は `buildSeedStatements` に入れず、`syntheticReviewStatements()`（`scripts/seed/seed-sql.ts`）にして、`pnpm db:seed`・`db:reset`（`scripts/seed/lib/run.ts`）と workerd のテストの種入れ（0001・0002 だけを当てる `test/db/migrations.test.ts` を除く）で後ろに足す。`pnpm db:seed` の件数の1行にクチコミの件数を出す。T006 が通る（T007 の後）。触る: 上に加えて `e2e/helpers/reviews.ts`。

**Checkpoint**: 決まり・文・詳細の loader の値が、単体と D1 の結合テストで通る（画面はまだ今のまま）。

---

## Phase 3: User Story 1 - 詳細の操作が店名の下の1列にまとまる (Priority: P1) 🎯 MVP

**Goal**: 店名とタグのすぐ下に丸いボタンの列（ログイン中は4つ、ログインしていないときは3つ）。今の「行き方を調べる」「YouTubeで検索」の行をやめ、F15 の枠をクチコミの節の後へ移す（枠は US2 の T023 で外す。S-01 の B）。

**Independent Test**: spec の US1 の Independent Test（ログインの前と後で、丸いボタンの数・名前・順・移動先を、サーバーの描画の単体テストと E2E で確かめる）。

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [X] T012 [P] [US1] 丸いボタンの列のサーバーの描画のテスト `test/detail-actions.test.tsx`（新しい）。読む: contracts/screens.md の 2、research.md の R-01・「文言の案」。触る: `test/detail-actions.test.tsx`。
  - `role="group"` と名前「この店の操作」／"Actions for this izakaya"。ログイン中は「旅程表追加」「経路検索」「YouTube検索」「クチコミ X」の順、ログインしていないときは後ろの3つ（ja と en）。
  - 「経路検索」「YouTube検索」は `izakayaLinks()` の `directions`・`youtube` への `<a target="_blank" rel="noopener noreferrer">` で、名前の後ろに見えない文字「（新しいタブで開きます）」。「クチコミ X」は `href="#reviews"` で X は `reviews.total`（0 も出す）。
  - 「旅程表追加」は、サーバーの描画では `<button type="button" disabled>`（JavaScript が無いと押せない。S-01 の B）。`#detail-add-to-plan` へのリンクは無い。アイコンは `aria-hidden`。
- [X] T013 [P] [US1] 詳細の画面のサーバーの描画のテスト `test/izakaya-page.test.tsx` を直す。読む: contracts/screens.md の 1・4・7、spec の FR-001。触る: `test/izakaya-page.test.tsx`。
  - 並び: h1 → タグ → 丸いボタンの列 → 写真の部品 → 紹介文 → クチコミの節（見出し `h2#reviews`・`tabIndex=-1`・件数）。紹介文が無い店でも並びが崩れない。
  - 「行き方を調べる」「YouTubeで検索」の行が無い。F15 の「旅程表に追加」の枠（ログイン中）はクチコミの節より後ろにある（この Phase の間だけ。US2 の T019・T023 で詳細から外す。S-01 の B）。
- [X] T012a [P] [US1] 丸の中のアイコンの色のコントラストのテスト `test/node/contrast.test.ts` に足す（X2）。読む: contracts/screens.md の 2、`docs/design.md` の 1・10。触る: `test/node/contrast.test.ts`。アイコンの色 `--primary` が丸の地 `--button-surface` の上で 3:1 以上（部品の見分け。今の組で確かめてあれば、その組を指すだけにして足さない）。
- [X] T014 [US1] E2E `e2e/detail-actions.spec.ts`（新しい）の US1 の場面 1〜5。読む: spec の US1、contracts/screens.md の 2・9、research.md の R-09・R-14。触る: `e2e/detail-actions.spec.ts`。
  - ログインしていない・している（`uniqueGoogleSub`）で、ボタンの数・名前・順、2つの行が見えない（場面 1・2）。「旅程表に追加」の枠が無いことは、ログインしていないときはここで、ログイン中は枠を外す US2 の T020 で確かめる（US1 の間は節の後ろに残る。T017）。2つのリンクの `href`・`target`・`rel`（新しいタブは開かずに属性で確かめる。場面 3）。
  - 「クチコミ X」を押すと節の見出しにフォーカスが移り、URL に `#` が付かず、「戻る」1回で前の画面へ（場面 4。R-09）。
  - 390px で4つが1列（各ボタンの上端が同じ）、名前が折り返さない（1行の高さ）、押せる大きさ 44px 以上（場面 5）。拡大 200%（CSS の幅 195px）ではみ出さない。日本語と英語。390×844 で、店名と丸いボタンの列がスクロールせずに見える（SC-001）。丸いボタンの列が写真の部品の箱と重ならない。
  - 「クチコミ X」の件数を読む店は `REVIEW_SHOP_MIXED`（「E2E の決まり」のテーブル。書かない）。

### Implementation for User Story 1

- [X] T015 [US1] 辞書に US1 の文言を足し、使わなくなる文言を外す。読む: research.md の「文言の案」（丸いボタンの列の行・新しいタブ・節の見出しと件数）と「やめる文言」。触る: `app/i18n/ja.ts`・`app/i18n/en.ts`。
  - 足す: `izakayas.show.actions`・`action_add_to_plan`・`action_directions`・`action_youtube`・`action_reviews`・`opens_new_tab`、`izakaya_reviews.heading`・`izakaya_reviews.count`。外す: `izakayas.show.direction_search`・`youtube_search`（`izakayas.show.add_to_plan`・`no_plans`・`google_map` は残す）。`test/i18n.test.ts` が通る。
- [X] T016 [US1] 丸いボタンの列 `app/components/detail-actions.tsx`（新しい）。読む: contracts/screens.md の 2、research.md の R-01・R-09。触る: `app/components/detail-actions.tsx`。
  - 等しい幅の格子（ログイン中4列・ほか3列、間 8px）。1つのボタンは丸いアイコン（直径 52px・`--button-surface`・lucide の `ListPlus`／`Navigation`／`SquarePlay`／`MessageSquareText` 24px 線 1.75・`--primary`）と下の名前（13px・1行・中央）。押せる所は縦長の全体（高さ 76px 以上）、フォーカスの輪は角 16px、指したときは副のボタンと同じ色の足し方、光なし、`overflow-wrap: anywhere`。
  - 「旅程表追加」はログイン中だけ。サーバーの描画と動き出す前は `<button type="button" disabled>`（`disabled:opacity-50`）、動き出したら（`useHydrated`）押せる `<button type="button" aria-haspopup="dialog">`（押したときのシートは US2。ここでは押しても何もしない形でよい。US2 の T022 で `SheetTrigger asChild` で包む。S-01 の B）。アイコンの色の組は T012a で確かめたもの。
  - 「クチコミ X」は動き出した後、既定の動きを止め、`#reviews` の見出しを `scrollIntoView`（動きを減らす設定ではすぐ）してから `focus({ preventScroll: true })`（R-09）。T012 が通る。
- [X] T017 [US1] 詳細の並びを変える。読む: contracts/screens.md の 1・4、research.md の R-01、plan の Project Structure。触る: `app/routes/izakaya.tsx`・`app/components/review-section.tsx`（新しい。この Phase では見出しと件数だけ。一覧は US3）。
  - `ExternalRow` と2つの行を消す（「Googleマップで見る」の行のコメント〈#64〉は詳細の画面のコメントとして残す）。h1・タグの下に `DetailActions`、写真の部品と紹介文は今のまま、その下にクチコミの節（`<section aria-labelledby="reviews">`、`h2#reviews`・`tabIndex={-1}`・`scroll-margin-top`、件数 `--muted-foreground`）。節の上は 32px。
  - F15 の `DetailAddToPlan` の枠は、クチコミの節の後ろへ移す（この Phase では今のまま見えて、旅程表に足せる。US2 の T023 で詳細から外す。S-01 の B）。T013 が通り、T014 を手元で流す。

**Checkpoint**: 丸いボタンの列で、経路・YouTube・クチコミの節へ移れる。旅程表への追加は、節の後ろの F15 の枠からまだできる。

---

## Phase 4: User Story 2 - 旅程表への追加を下から出るシートで (Priority: P1)

**Goal**: 「旅程表追加」で下からシートが出て、自分の旅程表を選んで足せる。足した後も詳細から移らない。JavaScript が無いとき（動き出す前を含む）は「旅程表追加」を押せず、F15 の枠も無い（S-01 の B。C-037 の JavaScript 無しの追加をやめる）。

**Independent Test**: spec の US2 の Independent Test。

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [X] T018 [P] [US2] 旅程表追加のシートの中身のテスト `test/add-to-plan-form.test.tsx` に足す。読む: contracts/screens.md の 3、research.md の R-02・S-04。触る: `test/add-to-plan-form.test.tsx`。
  - シートの中身の部品（Radix はサーバーの描画で中身を出さないので、中身を export した部品で確かめる）: 旅程表を選ぶ欄（隠した名前「旅程表を選択」、1つなら選んだ状態）、「追加」、旅程表が無い人の案内と `/plans/new` へのリンク。
  - 結果の出し方の新しい型（S-04 の A）: シートが開いているときは、成功の値は帯（シートを閉じる合図を返し、帯は閉じ終えた合図の後に出す。A1）、失敗の値（通信・サーバー・ログイン切れ・追加に失敗）は `InlineActionNotice` に出す。シートが閉じているとき（送っている途中で閉じた）は、成功も失敗も帯（U2）。送信の状態（`useFetcher`・選んだ旅程表）を中身の部品の外から渡せる（中身の部品は状態を持たない。U2）。今の `bar`・`inline`（おぢのシート）の動きは変えずに通る。
- [X] T019 [P] [US2] F15 の枠が無いことのテスト `test/izakaya-page.test.tsx` を直す（S-01 の B。T013 の「枠はクチコミの節より後ろ」を置き換える）。読む: contracts/screens.md の 1・7。触る: `test/izakaya-page.test.tsx`。
  - サーバーの描画で、ログイン中でも、F15 の「旅程表に追加」の枠（`id="detail-add-to-plan"`・見出し「旅程表に追加」・旅程表を選ぶ欄・「追加」）と `#detail-add-to-plan` へのリンクが無く、丸いボタンの「旅程表追加」は `disabled` の `<button>`。詳細の画面が「旅程表を選んでいない」の Cookie の知らせ（`izakaya_plans_plan_required`）を受けても、詳細に欄の下の理由を出さない（欄が無い）。
- [X] T020 [US2] E2E `e2e/detail-actions.spec.ts` に US2 の場面 1〜4 を足す。読む: spec の US2、contracts/screens.md の 3・9、research.md の R-02・R-09・S-04。触る: `e2e/detail-actions.spec.ts`。
  - 旅程表を2つ作った新しい人で「旅程表追加」→ `dialog`（題「旅程表に追加」）に新しい順の旅程表、開いたときのフォーカスはシートそのもの（2026-12-23 に欄から変えた。場面 1）。選んで「追加」→ シートが閉じ、帯「旅程表に追加しました。」と「旅程表を見る」、URL が変わらない、その旅程表に店が入る（場面 2）。旅程表の無い人は案内と「旅程表を作成」（場面 3）。閉じるボタン・背景・Esc のそれぞれで閉じると「旅程表追加」にフォーカスが戻り、開いている間は Tab でシートの外に出ない（場面 4）。
  - ログイン中の詳細に、F15 の「旅程表に追加」の枠（欄と「追加」）が無い（spec の US1 の場面 2。S-01 の B。T023 の後）。
  - 足した後に、写真の部品の要素（`gmp-place-details` などの今の E2E が数える要素）の数が増えない（plan の Constraints）。
  - 失敗（通信・ログイン切れ）でシートが開いたまま、「追加」の上に帯と同じ見た目の知らせが出る（S-04 の A。`e2e/helpers/error-notices.ts` の差し替えの作りで）。
  - 成功の帯（`role="status"`）が、`aria-hidden="true"` の祖先の中に無い（A1。閉じ終えてから出す）。帯を `getByRole("status")` で見つけられる。
  - 送っている途中で閉じる（応答を遅らせる差し替えで、送った後すぐに Esc）と、送信は続き、結果が画面の下の帯に出る。開き直すと、選んだ旅程表が残っている（U2）。

### Implementation for User Story 2

- [X] T021 [US2] F15 のフォームをシートの中身にする（`DetailAddToPlan` の section はやめる。S-01 の B）。読む: research.md の R-02、contracts/screens.md の 3・7、S-04。触る: `app/components/add-to-plan-form.tsx`。
  - シートの中身の部品（見出しはシートの `SheetTitle` に任せ、欄・「追加」・案内だけ。送信の状態は引数で受け、自分では持たない。U2）を export する。`useAddToPlanSubmit` の結果の出し方に「シートが開いていれば、成功は帯とシートを閉じる合図〈帯は閉じ終えてから。A1〉・失敗は欄の下。閉じていれば、どちらも帯」の型を足す（S-04 の A）。おぢのシート（`AddToPlanForm`・`noticeIn="inline"`）の動きは変えない。`DetailAddToPlan` の section（JavaScript が無いときのふつうのフォームの枠と、`planRequiredFlashId` で欄の下に理由を出す道）は、ほかで使っていなければ消す（使っていれば止めて報告する）。T018 が通る。
- [X] T022 [US2] 丸いボタンの列にシートを持たせる。読む: research.md の R-02・R-09、contracts/screens.md の 3。触る: `app/components/detail-actions.tsx`・`app/i18n/ja.ts`・`app/i18n/en.ts`。
  - `DetailActions` が `open` と送信の状態（`useAddToPlanSubmit` の `useFetcher`・選んだ旅程表）を持ち（U2。シートの中身は閉じると外れるため）、`Sheet`（`side="bottom"`、`className` で `h-auto max-h-[75svh]`）に T021 の中身を入れる。「旅程表追加」は動き出した後、`SheetTrigger asChild` で包んだ `<button type="button">`（閉じたら Radix がこのボタンへフォーカスを戻す。U1）。閉じるボタン（44×44、読み上げ「閉じる」）。開いたときのフォーカスはシートそのもの（2026-12-23 に欄・「旅程表を作成」から変えた。`onOpenAutoFocus`）。成功の合図でシートを閉じ、閉じ終えてから（`SheetContent` の `onCloseAutoFocus` の後）帯を出す（A1）。送っている途中で閉じたら、結果は帯に出す（U2）。辞書に `izakayas.show.sheet_close` を足す（今の文言で足りれば使い回し、足さない）。
- [X] T023 [US2] 詳細から F15 の枠を外す（S-01 の B）。読む: contracts/screens.md の 1・7、contracts/http.md の 3・4、research.md の S-01・R-02。触る: `app/routes/izakaya.tsx`。
  - T017 で節の後ろへ移した F15 の枠（`DetailAddToPlan`）を描かない。詳細が root の loader のフラッシュ（`izakaya_plans_plan_required`）を読んで枠に渡す道（`planRequiredFlashId`）を消す。旅程表に足す口（`app/routes/izakaya-plans.tsx`。R17）は触らない（`inline` の無い要求の 303 も残る。contracts/http.md の 4）。`app/app.css` は触らない（`@media (scripting: none)` の出し分けは作らない。6 件目から隠す class は US3 の T026）。T019 が通り、T020 を手元で流す。

**Checkpoint**: 詳細の縦に並ぶ操作が丸いボタンの1列になった（SC-002）。旅程表への追加はシートから（JavaScript が無いときは押せない。S-01 の B）。

---

## Phase 5: User Story 3 - クチコミを読む (Priority: P1)

**Goal**: 誰でも、紹介文の下でその店のクチコミを新しい順に読める（名前か「匿名」・日付・本文だけ）。

**Independent Test**: spec の US3 の Independent Test（合成のクチコミで、節と応答のデータに書いた人の値が無いことを、単体テストと E2E で確かめる）。

### Tests for User Story 3（先に書き、失敗することを確かめる）

- [X] T024 [P] [US3] クチコミの節のサーバーの描画のテスト `test/review-section.test.tsx`（新しい）。読む: contracts/screens.md の 4・8、research.md の R-06・R-07・R-10、S-02。触る: `test/review-section.test.tsx`。
  - 見出し「クチコミ」と件数「3件」（en "Reviews" と "3"）、`<ol>` の中の `<article>` に名前（匿名は「匿名」/"Anonymous"）・`<time dateTime="2026-12-22">`（ja・en の形）・本文。
  - 本文の改行が `white-space: pre-line` で保たれ、`<b>` や URL のような文字が文字のまま（要素やリンクにならない）。本文と名前に `lang` が付かない。
  - 0 件は「まだクチコミはありません」。サーバーの描画は 50 件までを全部描き、6 件目より後の `<li>` に JavaScript があるときだけ隠す class が付き、最初の 5 件には付かない（U4）。サーバーの描画には「もっと見る」が無い（動き出してから出す。S-02 の A）。`capped` のとき「新しい50件を表示しています」がサーバーの描画にあり、隠す class が付いている（JavaScript が無いときは見える）。動き出した後の件数の絞り方（状態の件数だけを描く・全部を出し終えたときだけ capped の文）は、部品の状態を渡して確かめる。
  - ログインしていないときは「ログインするとクチコミを書けます」と、`/login?locale=<言語>&return_to=/izakayas/<番号>?locale=<言語>` の「ログイン」（`return_to` は符号化した形）。ほかの人のクチコミには「自分」の印も「…」も無い。
- [X] T025 [US3] E2E `e2e/izakaya-reviews.spec.ts`（新しい）の US3 の場面 1〜5。読む: spec の US3、contracts/screens.md の 4・9、research.md の R-06・R-14、S-02。触る: `e2e/izakaya-reviews.spec.ts`。
  - 使う店は「E2E の決まり」のテーブル（`REVIEW_SHOP_MIXED`・`REVIEW_SHOP_EMPTY`・`REVIEW_SHOP_MANY`。どれも書かない）。合成のクチコミのある店で、節に件数と新しい順の5件（場面 1）。匿名のクチコミは「匿名」（場面 2）。クチコミの無い店は「まだクチコミはありません」と「クチコミ 0」（場面 3）。51 件以上ある店で「もっと見る」が10件ずつ足し、足した最初のクチコミにフォーカス、50 件で止まって「新しい50件を表示しています」（場面 4。S-02 の A）。改行と HTML のような文字（場面 5）。
  - 応答のデータ（SC-004。T1）: ログインしていない・他人としてログインしたときの詳細の HTML と `/izakayas/<番号>.data` の応答の文字に、合成データの値（合成のクチコミの番号 700001〜〈前後に数字が続かない形で探す〉・Google の ID の印 `synthetic-user-`・匿名だけを書く合成ユーザー3 の名前「合成ユーザー3」。`e2e/helpers/reviews.ts` の定数）と、`"mine"` の文字が無い。旧ユーザー（`LEGACY_GOOGLE_SUB`）として見たときは、その人の合成のクチコミの番号だけがあり、ほかの合成のクチコミの番号は無い。日本語と英語（日付の形）。
  - JavaScript を切った文脈で、`REVIEW_SHOP_MANY` の節に 50 件が全部見え、「もっと見る」が無く、「新しい50件を表示しています」が見える（U4。S-02 の A。読むのは JavaScript 無しでもできる。S-01 の B）。

### Implementation for User Story 3

- [X] T026 [US3] クチコミの1件と節。読む: contracts/screens.md の 4・8、research.md の R-03・R-07・R-09・R-10、S-02。触る: `app/components/review-item.tsx`（新しい）・`app/components/review-section.tsx`・`app/routes/izakaya.tsx`・`app/app.css`・`app/i18n/ja.ts`・`app/i18n/en.ts`。
  - `app/app.css` に「JavaScript があるときだけ隠す」class（`@media (scripting: enabled)` で `display: none`。6 件目より後のクチコミと capped の文。U4）を足す（display は `app/app.css` に書き、要素の class に Tailwind の display を書かない。utilities の層が勝って `display: none` が効かなくなるため。今の `app/app.css` の写真の束の前後のボタンと同じ書き方。X1）。`@media (scripting: none)` の class は作らない（S-01 の B）。
  - `ReviewItem`（`--card` の地・`--border` の線・角 20px・余白 16px、1行目に名前と日付、2行目から本文。`overflow-wrap: anywhere`。`dangerouslySetInnerHTML` を使わない）。`key` は本人の行は `m-<番号>`、ほかは `p-<並びの位置>`（R-06。U3）。
  - `ReviewSection` に一覧・「もっと見る」（動き出してから。10 件ずつ、足した最初の `<article tabIndex={-1}>` へフォーカス、店が替われば戻す。S-02 の A）・`capped` の文・無いときの文・ログインの案内。サーバーの描画と動き出した最初の描画は 50 件まで全部（6 件目より後と capped の文に、上で足した「JavaScript があるときだけ隠す」class）、`useHydrated` の後は状態の件数だけを描く（U4）。
  - 辞書に `izakaya_reviews.empty`・`more`・`capped`・`login_prompt`・`anonymous` を足す（ログインのボタンは今の `nav.login`）。T024 が通り、T025 を手元で流す。

**Checkpoint**: 誰でもクチコミを読め、応答のデータに書いた人の値が無い。

---

## Phase 6: User Story 4 - クチコミを書く (Priority: P1)

**Goal**: ログインしている人が、節の「書く」から下から出るシートで、200 文字までのクチコミを名前か匿名で投稿できる。JavaScript が無いとき（動き出す前を含む）は「書く」を押せない（S-01 の B）。

**Independent Test**: spec の US4 の Independent Test。

### Tests for User Story 4（先に書き、失敗することを確かめる）

- [X] T027 [P] [US4] 書く口の経路のテスト `test/izakaya-reviews-route.test.ts`（新しい。今の `test/izakaya-plans-route.test.ts` の作りに倣う）。読む: contracts/http.md の 0・1、data-model.md の 3.2・5・6、research.md の R-04・R-05・R-14、S-01 の B。触る: `test/izakaya-reviews-route.test.ts`。
  - 確かめる順: `GET`・`PUT` は 404（未ログインでも。ログインの確かめより前）、loader は 404。本文が `REVIEW_FORM_MAX_BYTES` を超える・申告の長さが数でないときは値が無いのと同じ扱い（`inline` も無いので 400）。`inline` の無い要求は、ログインの確かめより前に 400 を投げ（未ログインでも 400。`/login` へ移さない）、行を作らない（S-01 の B）。未ログインの `inline=1` は 401 `unauthenticated` で行を作らない（302 で移さない）。
  - `inline=1` の状態（contracts/http.md の 1 のテーブルの全部）: 200 `{ ok: true }`（作った・同じ `request_id` の二重送信。二重送信では行が増えない）、400 `invalid`（`request_id` の形）、404 `not_found`（店の番号の形・無い店・非表示・place_id なし）、409 `conflict`、422 `validation` と `reasons`（`blank`・`too_long`・`display`）、429 `limited`（その日に残っている行が10件あるとき。1件消した後はまた 200）。
  - `inline` なし（S-01 の B）: 正しい本文でもログイン中でも 400（投げる。値の `invalid` の 400 とは形が違う）、行を作らず、`Set-Cookie` の知らせも付けない。
  - 読む名前は決めた5つだけ（`izakaya_review[user_id]`・`user_id`・`izakaya_review[display_name]` などを送っても、書いた人・表示名は変わらない）。書いた人はセッションのユーザー。`named` の表示名は DB の今の名前（要求の値ではない）。
  - 応答の欄の一覧を `toStrictEqual` で固定する（成功は `ok` だけ、失敗は `ok`・`error`、`validation` は加えて `reasons`。T1）。応答の文字に、テストで作ったクチコミを書く人の番号・Google の ID（`zz-review-author-sub-` の印）・匿名の名前（`zz-review-author-anon-` の印）・クチコミの番号（前後に数字が続かない形で探す）が無い（FR-009）。`console.log`・`console.error` を捕まえ、本文・表示名・`request_id` が出ない（FR-019）。
- [X] T028 [P] [US4] 入口の CSRF のテスト `test/handler.test.ts` に足す。読む: contracts/http.md の 0、`docs/architecture.md` の 7 の CSRF。触る: `test/handler.test.ts`。
  - よそのオリジンの `POST /izakaya_reviews` と `DELETE /izakaya_reviews/1` が、入口で 403 `Forbidden`（口まで届かない）。`Origin` が無く `Sec-Fetch-Site: same-origin` なら通る（US5 の口も先にここで確かめる）。
- [X] T029 [P] [US4] 失敗の種類・帯の文・欄の下の知らせのテスト。読む: data-model.md の 5、research.md の「文言の案」（flash と field_errors の行）。触る: `test/action-failure.test.ts`・`test/action-notice.test.ts`・`test/field-errors.test.ts`。
  - data-model.md の 5 の「操作 × 結果 → 知らせ」のテーブルの行をすべて確かめる（C1）: `review_create` の `validation`（`reasons` が `display` だけ → `izakaya_reviews_create_failure`、`blank`・`too_long` がある → 出さない）・`invalid`・`not_found`・`conflict`（→ `izakaya_reviews_create_failure`）・`limited`（→ `izakaya_reviews_limited`）・`unauthenticated`（→ 今の `session_expired` のログインのボタン付き）、`review_destroy` の `not_found`（→ `izakaya_reviews_destroy_not_found`）・`unauthenticated`、両方の `network`・`server`、成功（`noticeForActionSuccess`: 書くは `notice:izakaya_reviews_create_success`、消すは `success:izakaya_reviews_destroy_success`）。`noticeForActionResult` が `limited` を失敗の種類として受ける（`ACTION_FAILURES` に `limited`）こと、2つの操作が画面を移らない操作（`IN_PAGE`）として 401 でログインのボタンを出すこと、ほかの操作の `limited` は null。今の操作の結果は変わらない。
  - `ActionFailure` に `limited`。`FIELD_FLASH_KEYS` は変えない（JavaScript 無しの書くフォームは作らない。S-01 の B）。欄の下の理由 `review_body_blank`・`review_body_too_long`（`{max}`）。
- [X] T030 [P] [US4] 読み直しの決まりのテスト。読む: contracts/http.md の 3、research.md の R-04。触る: `test/izakaya-route.test.ts`・`test/izakayas-revalidate.test.ts`（root の `shouldRevalidate` を確かめている今のファイル）。
  - 詳細の `shouldRevalidate`: クチコミの送信（`isReviewSubmission`）の後は真（既定）、ただし送った結果が失敗の値（`isFailedActionResult`）なら偽。消す口（方法が `DELETE`）の 404 の値（`{ ok: false, error: "not_found" }`。`isGoneActionResult`）なら真（既定の読み直しが無い 4xx でも読み直す。C2）。書く口（`POST`）の 404・409・422・429 の値では既定のまま（偽）。店の追加の後は今どおり偽。root の `shouldRevalidate`: クチコミの送信の後は偽（消す口の 404 でも偽）。
- [X] T031 [US4] 書くフォームのサーバーの描画のテスト `test/review-section.test.tsx` に足す（T024 の後）。読む: contracts/screens.md の 4・5・7、research.md の R-05・R-08、S-01 の B・S-04。触る: `test/review-section.test.tsx`。
  - ログイン中は見出しの行に「書く」（サーバーの描画では `<button type="button" disabled>`。`#review-write` へのリンクは無い。S-01 の B）。
  - 書くフォームの部品（シートの中身。Radix はサーバーの描画で中身を出さないので、export した部品で確かめる）: `<label>`「クチコミ」と `<textarea name="izakaya_review[body]" rows="5">`（`maxLength` 無し）、残りの文字数（200）と動き出す前の「必須・200文字まで」、`<fieldset>`・`<legend>`「名前の出し方」と2つのラジオ（`named` の名前は「ユーザー名で出す（{今の名前}）」で今の名前に `lang` が無い、書きかけを渡さないときは `anonymous` が選ばれている）、匿名の説明と、そのすぐ下の「名前は投稿したときのまま残ります。」（どちらも fieldset の `aria-describedby`。D2）、隠し欄 `izakaya_review[izakaya_id]`・`izakaya_review[request_id]`、「投稿する」。
  - 欄の下の理由（`blank`・`too_long`）を渡すと、欄の下に理由・`aria-invalid`・`aria-describedby`（理由 → 残りの文字数）。失敗の値を渡すと「投稿する」の上に `InlineActionNotice`（S-04 の A。ログイン切れはログインのボタン付き）。
  - ログイン中でも、節の後ろに書くフォームの枠（`id="review-write"`）が無い（S-01 の B）。
  - 書くフォームの部品が、書きかけ（本文・名前の出し方・`request_id`）を引数で受けて出す（部品の中に持たない。U2）。名前の出し方を `named` で渡すと、そちらが選ばれている。
- [X] T032 [P] [US4] ラジオの丸の見分けのコントラストのテスト `test/node/contrast.test.ts` に足す。読む: contracts/screens.md の 5、`docs/design.md` の 1・10。触る: `test/node/contrast.test.ts`。`accent-color: var(--primary)` のラジオの枠が `--card` の上で 3:1 以上（今の組で確かめてあれば、その組を指すだけにして足さない）。
- [X] T033 [US4] E2E `e2e/izakaya-reviews.spec.ts` に US4 の場面 1〜6 を足す（T025 の後）。読む: spec の US4、contracts/screens.md の 5・7・9、contracts/http.md の 1、research.md の R-05・R-14、S-01・S-04。触る: `e2e/izakaya-reviews.spec.ts`。
  - 使う店は「E2E の決まり」のテーブルのとおり（場面 1・2 は `REVIEW_SHOP_W1`、場面 3 は `W2`、場面 4 は `REVIEW_SHOP_EMPTY`、場面 5 は `W3`、場面 6 は `W4`、二重押しは `W5`、JavaScript を切った確かめは `REVIEW_SHOP_MIXED`〈書かない〉、書きかけの確かめ〈U2〉は `W9`）。件数は書く前との差で、自分の行は本文に入れた一意の印で確かめる。
  - 新しい人で「書く」→ `dialog`（題「クチコミを書く」）、シートそのものにフォーカス（本文の欄ではない。2026-12-23 に変えた）、「匿名で出す」が選ばれている（場面 1）。匿名で投稿 → シートが閉じ、帯「クチコミを投稿しました。」（帯が `aria-hidden="true"` の祖先の中に無く、`getByRole("status")` で見つかる。A1）、節の一番上に「匿名」と「自分」の印で出て、件数と「クチコミ X」が1つ増える、URL が変わらない、閉じた後のフォーカスは「書く」。もう一度「書く」→ 匿名に戻っている → 「ユーザー名で出す」で投稿 → 自分の名前で出る（場面 2）。
  - 空・空白だけ・201 文字で「投稿する」→ 送らずに（要求が出ない）欄の下に理由・欄にフォーカス、入れた文字が残る（場面 3）。同じテストで、画面の高さを 390×400 に縮めて（キーボードが出たときの代わり）シートの中を送ると、「投稿する」が画面の中に入って押せる（M1）。ログインしていない人は「ログインするとクチコミを書けます」→「ログイン」→ 戻り先が同じ店の詳細（場面 4）。
  - 上限（場面 5）: 新しい人で、`page.request` から口へ10件（`Origin` を付けて、`REVIEW_SHOP_W3` へ。それぞれ別の `request_id`）を、その場で続けて送り、10件とも 200 であることを確かめた後、シートから11件目を書くと、シートの中に「今日はもう書けません（1日10件まで）。明日またどうぞ。」、入れた文字が残る（S-04 の A）。日付（日本時間）を確かめる所は口の結果（200 と 429）だけで見て、画面の日付の文字は比べない（E1。10件と11件目の間に UTC の 15 時〈日本時間の日付の境〉をまたぐと11件目が通るので、11件目の前に、10件目を送った時と同じ日本時間の日付であることを `Date` で確かめ、違えば10件から送り直す）。
  - 失敗（場面 6）: 通信の失敗とログイン切れ（`e2e/helpers/error-notices.ts` の差し替えの作り）で、シートが開いたまま帯と同じ見た目の知らせ、入れた文字が残る、もう一度押すと同じ `request_id` で1件だけできる（S-04 の A）。通信の失敗の後に本文を直してから押すと、新しい `request_id` で送られる（送った要求の本文で確かめる。U6）。
  - 書きかけ（U2。`REVIEW_SHOP_W9`）: 通信の失敗の後にシートを閉じて開き直すと、本文と名前の出し方が戻る。応答を遅らせる差し替えで、送った後すぐに Esc で閉じると、送信は続き、結果（成功）が画面の下の帯に出て、節の一番上に出る。
  - 二重押し（「投稿する」を続けて押す）で1件だけ。JavaScript を切った文脈（ログインした新しい人の Cookie を写した文脈。`e2e/plan-add.spec.ts` の作りに倣う）で、`REVIEW_SHOP_MIXED` の節が読めて、「書く」が `disabled`、書くフォームの枠が無い（S-01 の B）。
  - 書いた口の応答の文字に、合成データの一意の値（T1。クチコミを書く合成のユーザーの番号・Google の ID の印）が無い。

### Implementation for User Story 4

- [X] T034 [US4] 書く本文の読み方 `app/lib/reviews-request.server.ts`（新しい）。読む: contracts/http.md の 0・1、data-model.md の 6。触る: `app/lib/reviews-request.server.ts`。
  - 決めた名前だけを読む（`izakaya_review[izakaya_id]`・`[body]`・`[display]`・`[request_id]`・`inline`）。今の `readLimitedBody` で `REVIEW_FORM_MAX_BYTES` まで、消す口の `inline` は `REVIEW_DESTROY_MAX_BYTES` まで（US5 が使う）。番号は今の `parseId`、`request_id` は T008 の判定（`data-model.md` の `IzakayaReview.requestId`）。
- [X] T035 [US4] 失敗の種類・帯の文・欄の下の知らせ。読む: data-model.md の 5、research.md の「文言の案」。触る: `app/lib/action-failure.ts`・`app/lib/action-notice.ts`・`app/lib/field-errors.ts`・`app/i18n/ja.ts`・`app/i18n/en.ts`。
  - `limited`（`ActionFailure` と、`app/lib/action-notice.ts` の `ACTION_FAILURES`）、操作 `review_create`・`review_destroy`（`ActionOperation`・`IN_PAGE`・`NOT_FOUND_KEYS`、`noticeKeyFor` の `validation`・`conflict`・`limited`、`noticeForActionResult` の `reasons` の見方、`noticeForActionSuccess`。data-model.md の 5 のテーブルのとおり。C1）。`FIELD_FLASH_KEYS`（`app/lib/flash.ts`）は変えない（S-01 の B）。辞書に `flash.messages.izakaya_reviews_create_success`・`izakaya_reviews_limited`・`izakaya_reviews_create_failure`・`izakaya_reviews_destroy_success`・`izakaya_reviews_destroy_not_found`、`field_errors.review_body_blank`・`review_body_too_long`。T029 が通る。
- [X] T036 [US4] 書く口。読む: contracts/http.md の 0・1、research.md の R-04・R-05、data-model.md の 3.2。触る: `app/routes.ts`・`app/routes/izakaya-reviews.tsx`（新しい）。
  - `izakaya_reviews` の経路（loader は 404、部品は null、action、`clientAction` は `runServerAction`）。確かめる順は contracts/http.md の 1 のとおり。`new Date()` を1回だけ取り `dayJst` と `toDbDateTime` を作って `createReview` に渡す。`inline` が無ければ、本文を読んだすぐ後・ログインの確かめより前に 400 を投げる（`throw new Response(null, { status: 400 })`。S-01 の B。contracts/http.md の 0）。未ログインは 401 の値（`requireUser` で `/login` へ移さない）。結果を値の応答に写す（303 と Cookie の知らせは使わない）。ログの項目を足さない。T027 が通る（T028 も通る）。
- [X] T037 [US4] 読み直しの決まり。読む: contracts/http.md の 3、research.md の R-04。触る: `app/root.tsx`・`app/routes/izakaya.tsx`。
  - root の `shouldRevalidate` に `isReviewSubmission` を足して偽。詳細の `shouldRevalidate` は、クチコミの送信の後は既定（失敗の値なら偽。今の `isFailedActionResult`）、消す口（`formMethod` が `DELETE`）の 404 の値なら `isGoneActionResult` で真（C2。今の `app/routes/plans.tsx`・`plan.tsx` と同じ前例）、店の追加の後は今どおり偽。T030 が通る。
- [X] T038 [US4] 書くフォームとシート。読む: contracts/screens.md の 4・5・7、research.md の R-05・R-07・R-08・R-09、S-01 の B・S-04。触る: `app/components/review-form.tsx`（新しい）・`app/components/review-section.tsx`・`app/routes/izakaya.tsx`・`app/i18n/ja.ts`・`app/i18n/en.ts`。
  - `ReviewForm`（`<form method="post" action="/izakaya_reviews?locale=<言語>">`、欄・今の `CharCounter`〈整えた後の値で数える〉・`FieldError`・ラジオ〈`accent-color: var(--primary)`、ラベル全体で高さ 44px 以上〉・匿名の説明・隠し欄・「投稿する」）。動き出した後は `onSubmit` で `validateReviewForm` を流し、通らなければ送らずに欄の下に理由と欄へフォーカス、通れば `inline=1` を足して `useFetcher` で送り、送っている間は `aria-disabled` で2回目を止める。`ActionRoutePreload`（`routes/izakaya-reviews`）。
  - 書きかけの持ち方（U2）: 送信の `useFetcher` と、書きかけ（本文・名前の出し方・`request_id`）は `ReviewSection` が持ち、`ReviewForm` には引数で渡す（Radix は閉じると中身を外すため）。`request_id` は T008 の `newReviewRequestId()` で作り、成功したとき（書きかけを空にし、名前の出し方を匿名に戻す）と、送った後に本文か名前の出し方を変えたとき（U6）に作り直す。同じまま送り直すときは同じ値。本文が空のまま閉じたら名前の出し方を匿名に戻す。
  - シート（`Sheet`、`className` で `h-auto max-h-[75svh]`）: 題の下から「投稿する」までを1つの縦に送れる領域（`overflow-y: auto`・`overscroll-behavior: contain`・`min-height: 0`）にし、「投稿する」はその最後に置く（下に貼り付けない。M1）。成功でシートを閉じ、閉じ終えてから（`SheetContent` の `onCloseAutoFocus` の後）帯を出す（A1。詳細の loader が読み直して節の一番上に出る）。失敗はシートの中に `InlineActionNotice`（S-04 の A）で入れた文字と選択を残す。送っている途中で閉じたら、結果は帯に出す（U2。知らせのキーは data-model.md の 5）。開いたときのフォーカスは本文の欄、閉じたら「書く」へ。
  - 「書く」はサーバーの描画と動き出す前は `<button type="button" disabled>`（`disabled:opacity-50`。S-01 の B）、動き出したら `SheetTrigger asChild` で包んだ押せる `<button type="button">`（閉じたら Radix がこのボタンへフォーカスを戻す。U1）。JavaScript が無いときの書くフォームの枠は作らない（S-01 の B）。`form.body_hint` は `CharCounter` の引数に渡す（シートの中は動き出した後なので画面には出ない）。
  - 辞書に `izakaya_reviews.write`・`izakaya_reviews.form.title`・`form.body`・`form.body_hint`・`form.display`・`form.display_named`・`form.display_anonymous`・`form.anonymous_note`・`form.name_kept_note`（D2）・`form.submit` を足す。T031 と T032 が通り、T033 を手元で流す。

**Checkpoint**: ログインした人が、名前か匿名でクチコミを書け、1日10件（残っている行で数える）・空・長すぎ・ログイン切れを断る。JavaScript が無いときは「書く」を押せない（S-01 の B）。

---

## Phase 7: User Story 5 - 自分のクチコミを消す (Priority: P2)

**Goal**: 書いた本人だけが、自分のクチコミの「…」から画面の中の確認を通して消せる。

**Independent Test**: spec の US5 の Independent Test。

### Tests for User Story 5（先に書き、失敗することを確かめる）

- [X] T039 [P] [US5] 消す口の経路のテスト `test/izakaya-review-route.test.ts`（新しい。今の `test/izakaya-plan-route.test.ts` の作りに倣う）。読む: contracts/http.md の 0・2、data-model.md の 3.3・5、research.md の R-14、S-01 の B・S-03 の D。触る: `test/izakaya-review-route.test.ts`。
  - `GET`・`POST`・`PUT` は 404（ログインの確かめより前）。`inline` の無い `DELETE` は 400（投げる。ログインの確かめより前・未ログインでも 400・行が変わらない。S-01 の B）。未ログインの `inline=1` は 401（`/login` へ移さない）。
  - 番号の形が違う・他人の番号・無い番号・もう消した番号は、どれも 404 `{ ok: false, error: "not_found" }`（本文が同じ）で行が変わらない。本人の番号は 200 `{ ok: true }` で、行が行ごと無くなる（物理削除。S-03 の D）。
  - 応答の欄の一覧を `toStrictEqual` で固定する（`ok` と `error` だけ。T1）。応答の文字とログに、本文・表示名・番号が出ない。
- [X] T040 [P] [US5] 削除のボタンのテスト `test/delete-button.test.tsx` に足す。読む: research.md の R-15・R-09、contracts/screens.md の 6。触る: `test/delete-button.test.tsx`。操作 `review_destroy` の確認の題「このクチコミを削除しますか？」・「キャンセル」と「削除」、消えた後のフォーカスの先を呼ぶ側が渡せる（渡さなければ今の `focusTargetAfterRemoval`。今の旅程表の削除の確かめは変えずに通る）。
- [X] T041 [P] [US5] 「自分」の印のコントラストのテスト `test/node/contrast.test.ts` に足す（T032 の後）。読む: contracts/screens.md の 6。触る: `test/node/contrast.test.ts`。`--secondary-foreground` の文字が `--secondary` の地の上で 4.5:1 以上（今の組で確かめてあれば、足さない）。
  - 2026-12-23: 今の組「タグの文字（タグの地の上）」が同じ組なので、行は足さず、その組がこの印も確かめることを注記した。
- [X] T042 [US5] 自分のクチコミの描画のテスト `test/review-section.test.tsx` に足す（T031 の後）。読む: contracts/screens.md の 6、research.md の R-06・R-15。触る: `test/review-section.test.tsx`。`mine` のあるクチコミだけ、名前の後ろに「自分」/"You" の印と、`<details>` の `<summary>`（44×44、見えない文字「{日付}の自分のクチコミの操作」）、中に「削除」（送り先 `/izakaya_reviews/<番号>?locale=…`）。匿名の自分のクチコミも同じ。`mine` の無いクチコミには、どちらも無い。
- [X] T043 [US5] E2E `e2e/izakaya-reviews.spec.ts` に US5 の場面 1〜3 を足す（T033 の後）。読む: spec の US5、contracts/screens.md の 6、research.md の R-09・R-14・R-15。触る: `e2e/izakaya-reviews.spec.ts`。
  - 使う店は「E2E の決まり」のテーブルのとおり（場面 1 は `REVIEW_SHOP_W6`、場面 2 は `W7`、場面 3 は `W8`）。
  - 新しい人が書いたクチコミの「…」→「削除」→ 確認（開いたときのフォーカスは「キャンセル」）→「削除」→ 帯「クチコミを削除しました。」、消えて件数と「クチコミ X」が1つ減り、節の見出しにフォーカス、URL が変わらない（場面 1）。「…」を開いて Esc で閉じると「…」にフォーカスが戻る。
  - 別の新しい人とログインしていない人には、そのクチコミに「自分」も「…」も無く、`page.request` で `DELETE` を送っても 404（場面 2）。
  - 匿名で書いた本人には「自分」と「…」が出て、ほかの人の画面と `.data` の応答には、本人のものかの印もクチコミの番号も無い（場面 3）。ほかの人の `.data` に、`"mine"` の文字と、書いた人が送った `request_id` が無い（T1 の (c)）。旧ユーザー（`LEGACY_GOOGLE_SUB`）で合成の自分のクチコミの印を見る（消さない）。

### Implementation for User Story 5

- [X] T044 [US5] 消す口。読む: contracts/http.md の 0・2、data-model.md の 3.3。触る: `app/routes.ts`・`app/routes/izakaya-review.tsx`（新しい）。`izakaya_reviews/:id` の経路（loader は 404、部品は null、`DELETE` だけ、`clientAction` は `runServerAction`）。`inline` は T034 の読み方。`inline` が無ければ、ログインの確かめより前に 400 を投げる（S-01 の B。contracts/http.md の 0・2）。未ログインは 401 の値（`requireUser` で移さない）。`removeOwnReview`（行ごと消す。S-03 の D）の結果を値の応答に写す（303 と Cookie の知らせは使わない）。T039 が通る（T028 の `DELETE` も通る）。
- [X] T045 [US5] 削除のボタン。読む: research.md の R-15。触る: `app/components/delete-button.tsx`・`app/i18n/ja.ts`・`app/i18n/en.ts`。操作 `review_destroy` を足し、消えた後のフォーカスの先を渡せる引数を足す。辞書に `izakaya_reviews.confirm_delete` を足す（「削除」「キャンセル」は今の `plans.index.delete`・`plans.confirm_cancel`）。T040 が通る。
- [X] T046 [US5] 自分の印と「…」。読む: contracts/screens.md の 6、research.md の R-15、`docs/design.md` の 5（F22 の旅程表のカードの「…」）。触る: `app/components/review-item.tsx`・`app/i18n/ja.ts`・`app/i18n/en.ts`。
  - `mine` のあるクチコミだけ、「自分」の印（`--secondary` の地・`--secondary-foreground`・13px・丸い札）と、F22 と同じ `<details>`（`summary` は 44×44 の丸・透明の地・開くとシアンの枠・iOS の三角を消す、開くと本文の下に `DeleteButton` の行、Esc で閉じて `summary` へ）。消えた後のフォーカスは節の見出し（R-09）。
  - 辞書に `izakaya_reviews.mine`・`izakaya_reviews.actions` を足す。T041・T042 が通り、T043 を手元で流す。

**Checkpoint**: US1〜US5 がそろう。

---

## Phase 8: 今のテストの直し

**Purpose**: 詳細の追加を枠からシートに移し、2つの行をやめたことで落ちる今の E2E と単体テストを、確かめる中身を変えずに直す（SC-005）。例外は、関門1の S-01 の B で中身が変わる `e2e/plan-add.spec.ts` の JavaScript を切った1本（「押せない」の確かめに直す）。

- [X] T047 今の E2E を直す（確かめる中身は変えない。S-01 の B の1本を除く）。読む: research.md の R-14 の「今の E2E の直し」、contracts/screens.md の 3・7。触る:
  - `e2e/plan-add.spec.ts`（詳細の枠から足す → 「旅程表追加」のシートから足す。JavaScript を切った1本「JavaScript を切った文脈でも、詳細から足せる…」は、「JavaScript が無いと『旅程表追加』は押せない」に直す〈ログインした新しい人の Cookie を写した JavaScript の無い文脈で、詳細の「旅程表追加」が `disabled` で、F15 の枠〈欄と「追加」〉が無い〉。S-01 の B。C-037 の JavaScript 無しの追加をやめる。口〈`/izakaya_plans`〉へ直に送る確かめ〈他人の旅程表・失敗の 303・未ログインの 302 など〉は、口を変えないので直さない）
  - `e2e/izakaya-detail.spec.ts`（2つのボタンの名前と置き場所）、`e2e/opening-hours.spec.ts`（ボタンの名前の定数）
  - `e2e/in-page-actions.spec.ts`・`e2e/plan-journey.spec.ts`・`e2e/back-cache.spec.ts`・`e2e/error-notices.spec.ts`・`e2e/helpers/error-notices.ts`・`e2e/helpers/f5-screens.ts`（詳細から足す所をシートから。シートの中は `dialog` から探す）
  - R-14 に無いが同じ直しが要るもの: `e2e/error-notices-a11y.spec.ts`（「旅程表を選んでいない」の場面）と `e2e/helpers/f7-screens.ts`（撮影の `izakayas-plan-required`）。どちらも詳細の「追加」を `main` の中で押している
  - `e2e/contrast.spec.ts`（詳細の2つのシート〈旅程表追加・書く〉とクチコミの節〈名前・匿名・自分の印と「…」を開いた〉の場面を足す。axe の違反 0）
  - `e2e/screenshots.spec.ts`（F15 の枠を撮る所をシートに。撮影の名前は今のまま）
  - おぢのシートから足す E2E（`e2e/oji-*.spec.ts`・`e2e/helpers/oji.ts`）は変えない。ほかに詳細の「追加」・2つの行を使う所が見つかったら、同じ直しをしてこの一覧に書き足す。
  - 2026-12-23 に書き足したもの: シートを開いて探す部品を `e2e/helpers/detail-add-sheet.ts`（新しい）にまとめた。`e2e/error-notices.spec.ts` の JavaScript を切った1本（「選ばずに押すと同じ店の詳細に戻って欄の下に理由」）も、S-01 の B で道が無くなったので「『旅程表追加』は押せず、欄も『追加』も無い」に直した。`e2e/izakaya-detail.spec.ts` と `e2e/opening-hours.spec.ts` は、タグの一覧を `<ul>` で探す（合成のクチコミのある店〈5〉はタグが無く、クチコミの節の `<ol>` を数えてしまうため）。`e2e/helpers/f5-screens.ts` の `izakayas-select` は、シートを開いて選んだところで終わる（`e2e/contrast.spec.ts`・`e2e/screenshots.spec.ts` がそのまま使う）。`e2e/helpers/error-notices.ts` は文言だけで、直す所は無かった。
- [X] T048 今の単体テストのうち、ここまでの Phase で直していないもので落ちるもの（`pnpm test` の全体）を直す（確かめる中身は変えない。直したファイルと理由を報告に書く）。読む: このファイルの Phase 3〜7。触る: 落ちたテストのファイルだけ。

---

## Phase 9: 文書と文案

**Purpose**: 決まりの写し・運営の手順書・規約とプライバシーポリシーの文案・撮影。

- [X] T049 [P] `docs/architecture.md` を直す（plan の「architecture.md と design.md の変える所」のテーブルの architecture.md の8行）。読む: plan.md のそのテーブル、data-model.md、contracts/。触る: `docs/architecture.md`。2 節（新しいファイル）・3 節（詳細の loader の値と読み直し）・4 節（URL の互換表に `POST /izakaya_reviews`・`DELETE /izakaya_reviews/:id`。A-008）・5 節（詳細の並び・丸いボタン・2つのシート・節・JavaScript が無いときは「旅程表追加」と「書く」を押せないこと〈S-01 の B。C-037 の JavaScript 無しの追加をやめる〉）・6 節・7 節（書く・消すの口は `inline=1` が無ければ 400、未ログインは 401）・8 節・14 節（`izakaya_reviews`・文・1日の上限〈残っている行で数える〉・消したクチコミは行ごと消すこと〈S-03 の D〉・`0005`・`docs/operations/review-removal.md` へのリンク。ユーザーを消す機能は今は無く、作るときは先にその人のクチコミの行を消すか書いた人の結び付けを外す要ること〈参照は NO ACTION。plan の「見送ったこと」の D1〉の一言）と変更の履歴。定期の処理は足さない（S-03 の D）。
- [X] T050 [P] `docs/design.md` を直す（同じテーブルの design.md の2行）。読む: plan.md のそのテーブル、contracts/screens.md の 2〜6。触る: `docs/design.md`。4 節（丸いボタンのアイコンの丸・クチコミの1件の角 20px）・5 節（丸いボタンの列、シートの高さを中身に合わせる、クチコミの1件、「自分」の印、ラジオ）と変更の履歴。
- [X] T051 [P] 差分台帳 `docs/deviations.md` の C-043・A-008 に、実装で決まった細部を書き足す。読む: research.md の S-01〜S-04（関門1の決定）、data-model.md。触る: `docs/deviations.md`。
  - 関門1の決定のうち S-01（JavaScript が無いと「旅程表追加」と「書く」は押せない。C-037 の JavaScript 無しの追加をやめる）と S-03（本人も運営も行ごと消す・1日10件は残っている行で数える）は、2026-12-23 の設計の直しで C-043・A-008 と v0.52 の行に書き足した（C-037 はマージ済みの記録なので直さない）。ここでは残り（C-043 に S-04〈シートの中の失敗の知らせ〉、A-008 に S-02〈最初 5 件・10 件ずつ・新しい 50 件まで〉・S-04・口の URL・匿名の説明と名前を残す説明の一文）を書き足し、冒頭の版の行（v0.53）を足す。
  - 実装の記録（2026-12-23）: 版は上げず（v0.53 の行は足さない。メインの指示）、v0.52 の改訂履歴の行に書き足した。A-008 の「二度押しを見分ける本人の送信の値」を出す、は S-01 の B（`request_id` は書くシートが画面の中で作り、サーバーは出さない）と食い違うので外した。
- [X] T052 [P] 運営がクチコミを消す手順書 `docs/operations/review-removal.md`（新しい。新しいディレクトリ）。読む: research.md の R-12、data-model.md の 3.4、S-03。触る: `docs/operations/review-removal.md`。いつ使うかと判断する人、見つけ方（書いた人の列を選ばない `SELECT`）、乱用の調べに要るときだけ消す前に記録する件数と日付（書いた人の番号そのものは選ばない。本文・名前は写さない。data-model.md の 3.4）、消す文（`DELETE FROM izakaya_reviews WHERE id = <番号>`。行ごと消し、何も残らない。S-03 の D）、確かめ、守ること（見た本文を記録に写さない、記録は Nao の手元にだけ置く、staging で試すときは `--env staging`）。実データの値を書かない。
- [X] T053 [P] 規約とプライバシーポリシーの追記の文案。読む: research.md の R-11、spec の FR-018、S-03。触る: `app/content/terms.tsx`・`app/content/privacy-policy.tsx`・`e2e/static-pages.spec.ts`。
  - 利用規約の「第13条（クチコミ）」を第12条の後に（R-11 の (1)〜(5)）、プライバシーポリシーの節「クチコミ」を「西成おぢに相談」の後に（R-11 の (1)〜(5)。(4) は S-03 の D の書き方で、本人が削除しても当社が削除しても、そのクチコミを行ごと消すこと〈当社が削除の前に件数と日付を記録することがあること〉を書く）。日本語だけ（Q-006）。ファイルの頭のコメントに「文案で、F23 の関門2で Nao が承認する（承認の前）」。第6条・第7条と「お客様から取得する情報」は直さない（文案のときに Nao と確かめる点として PR の本文に書く）。
  - `e2e/static-pages.spec.ts` の `DOCUMENTS` の見出しに「第13条（クチコミ）」と「クチコミ」を足す。
- [X] T054 [P] 撮影 `@f23` を `e2e/screenshots.spec.ts` に足す（S-05 の A の7枚）。読む: research.md の S-05、contracts/screens.md の 9。触る: `e2e/screenshots.spec.ts`（場面の手順が長ければ `e2e/helpers/f23-screens.ts` を新しく作る）。スマホ・日本語の5枚（詳細〈ログインしていない〉、詳細〈ログイン中〉、旅程表追加のシート、クチコミの節〈名前・匿名・自分の印と「…」を開いた〉、書くシート〈匿名を選んだ状態〉）、スマホ・英語の1枚（詳細〈ログイン中〉）、パソコン・日本語の1枚（詳細〈ログイン中〉）。合成データだけ。T047 の `e2e/screenshots.spec.ts` の直しの後。
- [X] T055 `ROADMAP.md`（F23 の行と節。状態はマージの PR で完了）と `docs/STATUS.md`（T 番号の行に今の段階と次の一手）を写す。読む: このファイルの進み具合。触る: `ROADMAP.md`・`docs/STATUS.md`。

---

## Phase 10: 確かめと関門2

> **関門2（マージの前）**
>
> - [X] `/speckit-converge` が Converged（または残りが LOW だけで、その一覧と見送る理由を PR の本文に書いた）。
> - [X] （CI）CI で、型チェック・禁止パターンの検査・テスト（E2E を含む）・ビルドが通った。
> - [X] （Nao）実装の中で出した文案（規約とプライバシーポリシーの追記、新しい文言）を承認した。
> - [X] 独立したサブエージェントがコードをレビューし、（Nao）PR を承認した（PR の説明・CI の結果・主な画面の撮影を見る）。

- [X] T056 手元の検査（共通の決まりのすべて）を流し、変えた E2E のファイルを手元で流す。quickstart の 1 と、この作業環境でできる 2 の確かめをする。
- [X] T057 設計に関わっていないサブエージェント（Opus）にコードをレビューさせる（安全に関わる所〈口の確かめる順・持ち主の条件・FR-009 の値・ログ・CSRF〉は全部、ほかはテストと要所）。直したことをこの文書の最後に書く。
- [X] T058 `/speckit-converge` を Converged まで回す（足す作業があればこの文書に足して実装する）。T056 の後にコードが変わったら T056 を流し直す。
- [X] T059 （CI）PR の最後のコミットで、Actions の「CI」を1回動かす（Claude が gh で起こす。起こせなければ Nao に頼む）。流したコミットと run と結果を PR の説明に書く。 結果: run 51302223093（`bb472c5`）で成功、E2E 1,313 件。
- [X] T060 （CI）Actions の「Screenshots」を `@f23` で1回動かす（S-05 の A）。T059 と同じコミット。 結果: run 51284654309（`a07f92d`）で成功、7枚。
- [X] T061 下書きの PR の本文に、関門2で Nao が見るもの（撮影、新しい文言の日英、規約とプライバシーポリシーの文案、運営の手順書、converge の残り、「お客様から取得する情報」を直さない理由）をまとめる。
- [X] T062 （Nao）関門2: 撮影・文言・規約とプライバシーポリシーの文案を見て承認し、PR を承認する。マージの PR で `ROADMAP.md` の F23 の状態を完了にする。 結果: 2026-12-23 Nao「99マージおけ」（セキュリティレビューは低1・低2だけ直すと決めた）。

---

## Phase 11: マージの後（staging の確認）

**Purpose**: D1 のマイグレーションを含むので、main に入れてから staging に出す（CLAUDE.md の「デプロイ」）。

- [ ] T063 （Nao）「Deploy staging」を main で動かし（`0005` が staging の D1 に当たる）、quickstart の 3 の 1〜6 を確かめる（テーブルがある・iPhone の Safari での見た目とシートと書く・消す・旅程表への追加・キーボードが出ている間も「投稿する」が押せる・詳細の CPU 時間〈1102 が0件・中央値 5ms 以下〉・写真の部品の要求が増えない・手順書で合成のクチコミを1件行ごと消す・Workers Logs に本文と名前が無い）。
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
- **US5（Phase 7）**: US4 の後（E2E で自分が書いたクチコミを消す。`review-item.tsx` を広げる）。
- **今のテストの直し（Phase 8）**: US2 の後なら始めてよい（詳細の追加に関わる E2E は US2 の後に落ちる）。手元で流せない E2E は、T059 の CI の1回でまとめて確かめる。
- **文書と文案（Phase 9）**: T049〜T053 は US5 の後（中身がそろってから）。T054 は T047 の後。T055 は最後。
- **確かめと関門2（Phase 10）**: すべての後。**Phase 11**: マージの後。

### Within Each User Story

- テストを先に書き、失敗することを確かめてから実装する（憲法 VI）。
- 同じファイル（`app/i18n/ja.ts`・`en.ts`・`app/routes/izakaya.tsx`・`app/components/detail-actions.tsx`・`review-section.tsx`・`review-item.tsx`・`app/routes.ts`・`test/review-section.test.tsx`・`test/izakaya-page.test.tsx`・`test/node/contrast.test.ts`〈T012a → T032 → T041〉・`app/app.css`・`e2e/detail-actions.spec.ts`・`e2e/izakaya-reviews.spec.ts`・`e2e/helpers/reviews.ts`）を触るタスクは順に行う。

### Parallel Opportunities

- Phase 2: T002〜T006（別のファイル）、T008 と T011（T007 の後）。
- US1: T012・T012a・T013。US2: T018 と T019。US4: T027〜T030 と T032。US5: T039〜T041。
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
- 安全に関わる所（T009・T010・T034・T036・T044 の口と文、FR-009 の値、ログ）は、Opus が差分を全部読む。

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
| FR-007・FR-008 | T002・T004・T024〜T026 |
| FR-009・SC-004 | T003〜T006・T011・T025・T027・T033・T039・T043 |
| FR-010・FR-012・FR-013・SC-003 | T029・T030・T031・T033・T035・T037・T038 |
| FR-011 | T002・T008・T027・T028・T034・T036 |
| FR-014 | T003・T009・T027・T033 |
| FR-015 | T003・T009 |
| FR-016 | T003・T009・T030・T037・T039〜T046 |
| FR-017 | T052、T063 |
| FR-018 | T053（消したクチコミは行ごと消すことを含む）、T062 |
| FR-019 | T027・T039、T063 |
| FR-020 | T014・T020・T047、T063 |
| FR-021 | T012a・T015・T022・T026・T032・T035・T038・T041・T045・T046 |
| FR-022・SC-005 | 各 Phase のテスト、T047・T048 |
| SC-006 | T054・T060・T062 |

---

## 関門1の決定で直したこと（2026-12-23）

関門1（2026-12-23 Nao「推しどおりでok」）で、S-01 は B、S-03 は D（物理削除）、S-02・S-04・S-05 は推しの A に決まった。実装の前に、この文書を次のとおり直した（spec・plan・research.md・data-model.md・contracts・quickstart・checklist も同じ日に直した）。

- **S-01 の B（JavaScript が無いと「旅程表追加」と「書く」は押せない）**
  - 直した: T005・T010（`viewer` は `{ name }` だけ。`requestId` を外した）、T012・T016（動き出す前は `disabled` の `<button>`）、T013・T017（F15 の枠を節の後ろへ移すのは US1 の間だけ）、T019（JavaScript が無いときの枠のテスト → F15 の枠が無いことのテスト）、T021（F15 のフォームをシートの中身にし、`DetailAddToPlan` の枠をやめる）、T023（JavaScript が無いときだけの枠にする → 詳細から F15 の枠と `planRequiredFlashId` を外す）、T026（6 件目から隠す class を T023 から移した）、T027・T036・T039・T044（`inline` の無い要求は 400。未ログインは 401 だけ。303 と Cookie の知らせを外した）、T029・T035（`FIELD_FLASH_KEYS` の2つと辞書の2つを外した）、T031・T038（「書く」は動き出す前 `disabled`。書くフォームの枠を外した）、T033（JavaScript を切った確かめを「読めて『書く』は押せない」に）、T047（`e2e/plan-add.spec.ts` の JavaScript を切った1本を「押せない」に）、T049・T051、E2E の店のテーブル（`REVIEW_SHOP_W6` を外し、W7〜W10 を W6〜W9 に詰めた。書く店は 10 店）。
  - 旅程表に足す口（R17。`/izakaya_plans`）は変えない（contracts/http.md の 4）。
- **S-03 の D（本人も運営も行ごと消し、1日の数は残っている行で数える）**
  - 消した: T041a（本人が消した行の定期の削除のテスト）、T044a（定期の削除。`workers/review-cleanup.ts`）。
  - 直した: T003・T009・T039（消すは1つの `DELETE`。消すと枠が戻る）、T006・T011（合成の消したクチコミは作らない）、T007（`removed_at`・`removed_by` の列を外し、索引は `(izakaya_id, id)`）、T049（定期の処理のログの行を外した）、T052（手順書は `DELETE`。乱用の調べに要るときだけ件数と日付を記録）、T053（プライバシーポリシーの (4)）、T063（定期の処理の確かめを外した）、依存の順・並べてよいもの・要件との対応。
- 足したタスクは無い。番号は振り直していない（T041a・T044a は欠番）。

## Phase 12: Convergence

- [x] T065 `e2e/izakaya-reviews.spec.ts` の書く（US4 の場面 2）と消す（US5 の場面 1）の1本ずつで、送る前と、詳細の loader を読み直した後に、写真の部品（`gmp-place-details`）が作り直されていないこと（同じ要素のまま・数が増えない）を確かめる per plan: Constraints「書いた・消した後の読み直しで写真の部品は作り直されない（E2E で確かめる）」 (partial)

## Phase 13: 関門2の前のセキュリティレビュー（Nao の判断で低1・低2だけ）

- [x] T066 クチコミのカード（`app/components/review-item.tsx` の `<article>`）に `overflow-clip` を付け、重ねた飾りの文字（結合文字）がカードの外に出ないようにする（低1）。単体テストで確かめる。
- [x] T067 書くフォームの名前の案内 `izakaya_reviews.form.name_kept_note` に「名前はマイページで変えられます。」（en "You can change your name on My Page."）を足す（低2。名前の初期値が Google の表示名＝本名のことが多いため）。単体テストを直す。
- 直さないもの（Nao の判断）: 中1（名前の整え方と「匿名」を名前に使えなくする）、中2（1人1店1日の上限）、低3（書く・消すの繰り返し）。
