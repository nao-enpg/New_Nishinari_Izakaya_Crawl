---

description: "Task list for F5 旅程表"
---

# Tasks: 旅程表（F5）

**Input**: Design documents from `specs/005-plans/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-10、R-01〜R-16）, data-model.md, contracts/（http・screens）, quickstart.md

**Tests**: 憲法 VI と spec の FR-032 がテストを求めている。決まり（検証・名前の表示・番号と並べ替えの本文・上へ下へ・X の URL）の単体テストと、D1 の結合テスト（ローカルの D1。モックにしない）と、経路のテスト（loader・action を直接呼ぶ）を、実装の前に書き、失敗することを確かめる。各ユーザーストーリーに E2E（テスト用ログイン、偽の Google、要求の失敗の再現）を置く。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - **済み**:
>   - 2026-12-08 に Nao が plan の選択 **S-01〜S-10** を全部おすすめどおり承認した。差分台帳 v0.16 に写した（C-022・C-023 を足し、C-001・C-003・C-021・D-004・D-032・Q-005 に書き足した）。
>   - plan は、設計に関わっていないサブエージェントのレビュー（高 2・中 6・低 16）を受けて、全部を反映した（research.md の最後）。
>   - tasks は、設計に関わっていないサブエージェントのレビュー（高 5・中 9・低 18）を受けて、全部を反映した（この文書の最後）。
>   - `/speckit-analyze`: 1回目は CRITICAL 0・HIGH 1・MEDIUM 4・LOW 1。HIGH と MEDIUM を直し、直した後は CRITICAL 0・HIGH 0（LOW の見送りの理由は PR の本文）。
>   - 下書きの PR [#20](https://github.com/nao-enpg/Nishinari_Izakaya_Crawl_Forever_With_You/pull/20) を開いた（2026-12-08）。
>   - 2026-12-08 に Nao が `checklists/review.md` の 23 項目をすべて ok とした（チャットで「すべておけ」。Claude が印を写した）。**関門1を通った**。
>
> **共通の決まり**
>
> - 依存は `@dnd-kit/core` 6.3.1・`@dnd-kit/sortable` 10.0.0・`@dnd-kit/utilities` 3.2.2 の3つだけを足す（research.md R-15）。ほかを足す必要が出たら、止めて報告する。shadcn/ui の部品は足さない（`app/components/ui/` に `alert`・`button`・`card`・`input`・`label`・`textarea` がある。2026-12-08 に確かめた。公開のチェックボックスはふつうの `<input type="checkbox">`）。
> - 作業環境の外でする作業（Nao の PC・ダッシュボード、Nao の承認、CI の実行）は、説明の頭に「（Nao）」「（CI）」と書いた。そこで止まり、頼むことを Nao に伝える。
> - push の前に、次を流す（CLAUDE.md）。
>   - `pnpm exec prisma generate`
>   - `node scripts/check-migrations.ts`（F5 はマイグレーションを足さないので、F4 のまま通る）
>   - `pnpm check:forbidden`
>   - `pnpm typecheck`
>   - `pnpm test`
>   - `CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts`
> - E2E は、その Phase で足した spec のファイルだけを流す（例: `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e e2e/plans.spec.ts`）。全部を流すのは T064。
>   - E2E の前に `pnpm db:reset` で手元の D1 を作り直す（T012 の合成データの後）。
>   - Playwright の `request` で GET・HEAD 以外を送るときは、`Origin`（サイトのオリジン）を付ける（付けないと入口の CSRF の確かめで 403。F3）。
>   - E2E は合成のユーザー1（`LEGACY_GOOGLE_SUB`）の旅程表を変えない（読むだけ）。旅程表を作る・変えるテストは、`e2e/helpers/login.ts` の `uniqueGoogleSub(testInfo)` で、テストごとに新しい人としてログインし、その人の旅程表を作ってから使う。
>   - E2E は `maps.googleapis.com` への要求を止め、起きたら失敗にする（F4 の contracts/google.md）。
>   - E2E は X（`x.com`）に通信しない。リンクの `href` を確かめるだけ。
> - 要求の中で Prisma の client を使わない。D1 は `env.DB` の文（`prepare().bind()`）で読み書きする（research.md R-02）。`$transaction`・ネストした書き込み・`onDelete: Cascade` を使わない。文の番号は `?1`・`?2`… で、使う番号を飛ばさない（data-model.md の 3 の冒頭）。
> - 行を変える・消す文は、どれも文の中に持ち主の条件を持つ（research.md R-03）。先に読んで確かめてから書く形にしない。新しい行の持ち主はログイン中のユーザー（要求の値から読まない）。
> - ログに項目を足さない。旅程表名・説明・X の投稿の本文・並べ替えの本文をログに出さない。D1 の失敗のログは F3 の `type: "error"` の行で、D1 のエラーの文と値を出さない（FR-030）。
> - テストとスクリーンショットは合成データだけを使う。実データの値（店名・place_id・API キー）は、コード・テスト・コミット・PR に書かない。
> - 関数の名前と型は、data-model.md の 2 と、この文書の各タスクに書いた名前のとおりにする（Phase ごとに別のサブエージェントが作るため）。変える必要が出たら、止めて報告する。
> - 文言は辞書のキー（data-model.md の 5）。T013 の案の文言は、下書きの PR で Nao が承認する（承認が変われば辞書だけを直す）。
> - 本文とコメントは日本語で書き、「表」と言わず「テーブル」と言う。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）。
  - 画面: `app/routes/`・`app/components/`、文言: `app/i18n/ja.ts`・`app/i18n/en.ts`
  - 決まり（純粋な関数）: `app/lib/plans/rules.ts`、D1: `app/lib/plans.server.ts`、要求の本文: `app/lib/plans-request.server.ts`
  - 合成データ: `scripts/seed/`
- テストの置き場所:
  - workerd 上のテスト: `test/`（単体と経路。経路は loader・action を直接呼ぶ。`test/favorites-route.test.ts`・`test/db/profile-update.test.ts` に倣う）、D1 は `test/db/`
  - Node 上のテスト: `test/node/` と `scripts/seed/test/`
  - E2E: `e2e/`（共通の部品は `e2e/helpers/`）

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 依存を足し、F1 の 404 の一覧を直す（経路の一覧のテストは、経路を足す Phase ごとに足す。各 Phase の終わりに `pnpm test` が通るように）。

- [X] T001 dnd-kit の3つを足す: `pnpm add @dnd-kit/core@6.3.1 @dnd-kit/sortable@10.0.0 @dnd-kit/utilities@3.2.2`。`package.json` の版に `^` が付いていないこと（完全固定）と、`pnpm-lock.yaml` が変わったことを確かめる。`pnpm install` の警告（公開からの日数〈`minimumReleaseAge`〉など）が出たら、止めて報告する（research.md R-15）。
- [X] T002 [P] F1 の 404 の一覧を直す `e2e/errors.spec.ts`: `/plans` と `/plans/1` を外し、存在しない旅程表の `/plans/999999` に替える（F5 で作るため。コメントも直す）。

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: どのユーザーストーリーも使う、決まり・本文の読み取り・合成データ・文言・写真の部品の代替。

**⚠️ CRITICAL**: このフェーズの後でなければ、ユーザーストーリーを始めない。

### テスト（先に書き、失敗することを確かめる）

- [X] T003 [P] 決まりの単体テスト `test/plans-rules.test.ts`（data-model.md の 2、research.md R-05・R-08・R-09・R-10、D-032）:
  - `validatePlanForm`（`plans.name`・`plans.description`・`plans.is_public` の決まり。data-model.md の 2）: 空・空白だけ（全角の空白を含む）の名前は `blank`。50 書記素はよく 51 は `name_too_long`（家族の絵文字などの合字を1つと数える）。UTF-16 で 1,000 を超えても `name_too_long`。保存する名前は入力どおり（前後の空白を残す）。説明は前後の空白を除いて空なら `null`、ほかは入力どおり（改行を残す）。500 書記素はよく 501 は `description_too_long`。公開は `"1"` だけが真。理由は複数を返せる（名前と説明の両方が通らないとき）。
  - `planDisplayName(name, untitledLabel)`: `null`・`""`・空白だけは `{ text: untitledLabel, untitled: true }`、ほかは `{ text: name, untitled: false }`（訳語は呼ぶ側が渡す。data-model.md の 2）。
  - `parseAddItem({ planId, izakayaId })`（本文の2つの文字列か `null`）: どちらも `parseId` に通れば `{ ok: true, planId, izakayaId }`、ほかは `{ ok: false, failure: "validation" }`（旅程表を選んでいない＝空を含む。FR-031）。
  - `parseReorderBody(json, movedId)`: `order` が配列で、要素が JSON の数か数字だけの文字列で `parseId` に通り、重ならず、1 件以上で、`movedId` を含むときだけ `ok`。`order` が無い・配列でない・`0`・`01`・`1.5`・負の数・重なり・空・`movedId` を含まないは `ok: false`。7,000 件の並びも通る（件数の上限は無い）。
  - `moveItem`: 隣と入れ替える。先頭の `up`・最後の `down`・無い番号は `null`。`moveItemTo`: 前へ・後ろへ・同じ番号・無い番号。
  - `buildXShareUrl`: `https://x.com/intent/tweet?text=` に「<名前> <x_message> <origin>/plans/<番号>?locale=<言語>」をエンコードして付ける（空白・`&`・`#`・日本語・改行）。名前が無いときは「名前なし」の訳語を渡す形。
- [X] T004 [P] 本文の読み取りのテスト `test/plans-request.test.ts`（research.md R-05・R-08、contracts/http.md の「作成」「店の追加」「並べ替え」）:
  - `readPlanForm(request)`: `application/x-www-form-urlencoded` と `multipart/form-data` から `plan[name]`・`plan[public]`（最後の値）・`plan[description]` だけを読む。ほかの項目（`plan[user_id]` など）は無視。131,072 バイト（`PLAN_FORM_MAX_BYTES`）を超えたら、どれも値が無い（空の文字列）として返す。日本語 10,000 文字の説明（URL エンコードで約 90,000 バイト）は読める。
  - `readAddItemForm(request)`: `izakaya_plan[plan_id]`・`izakaya_plan[izakaya_id]` だけを文字列か `null` で返す。1,024 バイト（`ADD_ITEM_FORM_MAX_BYTES`）を超えたら両方 `null`。
  - `readReorderJson(request)`: `Content-Type` の種類が `application/json`（`; charset=utf-8` などの付け足しは許す）で、65,536 バイト（`REORDER_BODY_MAX_BYTES`）以内の JSON なら値を返す。ほかは `null`。
  - 戻り値の型: `readPlanForm` は `{ name: string; isPublic: string | null; description: string }`（無い・大きすぎるときは `""` と `null`）、`readAddItemForm` は `{ planId: string | null; izakayaId: string | null }`、`readReorderJson` は `unknown | null`。
- [X] T005 [P] 合成データのテストを直す `scripts/seed/test/synthetic.test.ts`・`test/db/seed.test.ts`（data-model.md の 7）: `SYNTHETIC_SEED_DATASET` に、合成のユーザー2の公開中の旅程表（店 1 件以上）、合成のユーザー1の「載せていない店（非表示の店 8 と place_id の無い店 7）と載せている店が入った旅程表」（先頭は載せていない店）、合成のユーザー1の「店が 6 件以上の旅程表」がある。`SYNTHETIC_DATASET`（F2）は変わらない。旅程表名・説明は合成の文字（「合成の旅程表」の形）で、実在の店名・人名が無い。何度入れても同じ結果。
- [X] T006 [P] 訳語の差し込みのテスト `test/i18n-fill.test.ts`（data-model.md の 5。`plans.show.position`・`plans.show.moved` は差し込み口 `{n}`・`{name}` を持つ文字の訳語にする。辞書は文字列だけのまま〈`Shape` と `leafPaths` を変えない〉）: `fillMessage(template, values)` が `{name}`・`{n}` を値で置き換え、同じ差し込み口が2回あれば両方、値の無い差し込み口はそのまま、値の中の `{` は置き換えない。
- [X] T007 [P] 写真の部品のテストに足す `test/place-photo.test.tsx`（plan.md の Source Code、contracts/screens.md の「詳細」）: `placeId` が `null` のとき、部品の要素を作らず、代替の画像を出し、リンクにしない。今までの `placeId` が文字列のときの動きは変わらない。

### 実装

- [X] T008 `app/lib/plans/rules.ts` を作る（data-model.md の 2。純粋な関数。サーバーとブラウザの両方で使う）。`validatePlanForm` は data-model.md の `plans.name`・`plans.description`・`plans.is_public` の決まり（NULL 可・長さの上限・`"1"` だけが公開）のとおりにする。決まりの数は `PLAN_NAME_MAX_GRAPHEMES = 50`・`PLAN_NAME_MAX_CODE_UNITS = 1000`・`PLAN_DESCRIPTION_MAX_GRAPHEMES = 500`・`PLAN_DESCRIPTION_MAX_CODE_UNITS = 10000` として書き出す。書記素は `app/lib/auth/name-rules.ts` の `countGraphemes`、番号は `app/lib/izakaya-search.ts` の `parseId` を使う。失敗の種類の型 `PlanFailure`（data-model.md の 2）もここに置く。T003 を通す。
- [X] T009 `app/lib/plans-request.server.ts` を作る（`readLimitedBody` を使う。research.md R-05・R-08）。T004 を通す。
- [X] T010 [P] `app/i18n/fill.ts` に `fillMessage` を作る（純粋な関数）。T006 を通す。
- [X] T011 [P] `app/components/place-photo.tsx` の `placeId` を `string | null` にし、`null` なら部品を作らずに代替の画像（リンクにしない）を出す。T007 を通す。
- [X] T012 `scripts/seed/synthetic.ts` の `SYNTHETIC_SEED_DATASET` に T005 の旅程表と旅程表の店を足す（番号は今の最大の続き。位置は 0 からの順。作った日時は一覧の並びが分かるようにずらす）。T005 を通し、F2 の移行のテストと F4 のテスト（`pnpm test`）が通ることを確かめる。旅程表の番号の全体を比べている `test/db/plan-deletion.test.ts`（`expect(await planIds()).toEqual([…])` の2か所）は、合成データの旅程表が増えると通らなくなるので、「消した旅程表が無く、残すはずの旅程表が有る」を確かめる形に直す（確かめる中身は変えない）。`pnpm db:reset` の後、F3・F4 の E2E（`e2e/profile.spec.ts`・`e2e/izakayas.spec.ts` など）で件数を見ている所があれば直す。
- [X] T013 フラッシュの訳語を足す `app/i18n/ja.ts`・`app/i18n/en.ts`（data-model.md の 5 のフラッシュのテーブル。`flash.messages` の下。フラッシュは「使われていない訳語」のテストの外〈`test/i18n.test.ts` の `LOOKED_UP_BY_KEY`〉なので、ここで全部足せる）。**画面の訳語（`plans.*`・`activerecord.attributes.plan.*`・`izakayas.index.select_plan`・`add_izakaya`・`profiles.show.plan_list`）は、使う Phase のタスクで足す**（使う前に足すと、使われていない訳語のテストが通らないため。現行の訳語はそのまま写し、使わない現行の訳語〈`plans.index.title` など〉は足さない。research.md R-14）。「実装の中で出す」文言は、次の案で入れる（**（Nao）下書きの PR で承認**。変われば辞書だけを直す）:
  - `plans.show.description`（en）: Press and hold a card, then drag it into the order you want to visit.
  - `izakaya_plans_create_success`（en）: Added to the itinerary. / `izakaya_plans_create_failure`（en）: Failed to add. / `izakaya_plans_destroy_success`（en）: Removed from the itinerary.
  - `plans_reorder_danger`: 並び順を保存できませんでした。元の順に戻しました。 / Could not save the order. The previous order has been restored.
  - `plans_create_danger`: 旅程表を作成できませんでした。 / Could not create the itinerary. / `plans_update_danger`: 旅程表を更新できませんでした。 / Could not update the itinerary.
  - `plans.untitled`: 名前なし / Untitled
  - `plans.show.unavailable`: 今は見られない店 / Currently unavailable
  - `plans.show.move_up`・`move_down`: 上へ・下へ / Move up・Move down
  - `plans.show.position`: `{n} 番目` / `No. {n}`（`fillMessage` で埋める）
  - `plans.show.moved`: `{name}を {n} 番目に動かしました` / `Moved {name} to position {n}`（同じ）
  - `plans.form.name_hint`: 必須・50 文字まで / Required. Up to 50 characters. / `plans.form.description_hint`: 500 文字まで / Up to 500 characters.
  - `test/i18n.test.ts` の日英のキーがそろうことと、使われていない訳語の確かめが通ること（このタスクと、各 Phase の訳語を足すタスクの両方で）。

**Checkpoint**: 決まり・本文の読み取り・合成データ・文言がそろった。

---

## Phase 3: User Story 1 - 旅程表を作り、一覧と詳細で見る (Priority: P1) 🎯 MVP

**Goal**: ログイン中の人が旅程表を作り、旅程表一覧と詳細で見られる。未ログインは公開中の旅程表だけを見る。非公開の旅程表は持ち主だけが開ける。

**Independent Test**: 新しい人でログインして旅程表を作り、詳細に移って知らせが出る。一覧に自分の旅程表と公開中の旅程表が作った日時の新しい順に並ぶ。他人の非公開の旅程表を開くと一覧に移る。

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [X] T014 [P] [US1] 旅程表の文の結合テスト `test/db/plans.test.ts`（data-model.md の 3「一覧」「詳細」「作成」、`plans.user_id`・`plans.name`・`plans.is_public`・`plans.description`・`plans.created_at`、`plan_items.position`）:
  - `listPlans(db, userId)`: 未ログイン（`null`）は公開中だけ。ログイン中は公開中と自分の旅程表（非公開を含む）を重ねずに。他人の非公開は出ない。並びは `plans.created_at` の新しい順、同じなら番号の大きい順。`mine` は真偽。`coverPlaceId` は並べた順（`position`、同じなら番号）で載せている店の1件目の place_id。先頭が載せていない店なら次の載せている店。載せている店が無い・店が無いなら `null`。
  - `getPlanDetail(db, planId)`: 旅程表と、旅程表の店を並び順で、`batch()` の1回で返す。載せていない店は `listed: false`・`placeId: null`。無い番号は `null`。
  - `createPlan(db, userId, value, now)`: 持ち主は渡した `userId`。`created_at`・`updated_at` は `toDbDateTime(now)`。`is_public` は 1/0。新しい番号を返す。
- [X] T015 [P] [US1] 旅程表の経路のテスト `test/plans-route.test.ts`（contracts/http.md の R10〜R13、research.md R-01・S-04・S-07・S-10）:
  - `/plans` の loader: `plans`（`PlanListItem[]`）・`isLoggedIn`・`maps`（env を上書きした文脈で、キーがある・無いの両方）。`locale` 以外のクエリを読まない。
  - `/plans` の action（POST）: 未ログインは 302 `/login?locale=<言語>&return_to=/plans/new?locale=<言語>` で、行が増えない。検証に通らないと 422 の `{ failure: "validation", values, reasons }`。通ると 303 `/plans/<新しい番号>?locale=<言語>` と Cookie の知らせ（`notice`・`plans_create_success`）。持ち主はログイン中のユーザー（本文に `plan[user_id]` があっても無視）。POST 以外の方法は 404 を投げる（ログインの確かめより前）。
  - `/plans/new` の loader: 未ログインは `requireUser` の 302（戻り先は `/plans/new?locale=<言語>`）。
  - `/plans/:id` の loader: `:id` が `0`・`01`・`1-x`・`1234567890` なら 404。無い番号は 404。公開中は誰でも 200。非公開は持ち主だけ 200。持ち主でない（未ログインを含む）と 302 `/plans?locale=<言語>` と Cookie の知らせ（`alert`・`plans_public_false`）。`mine`・`isPublic` は真偽。
  - 応答の `Cache-Control` はログイン中なら `private, no-store`（F3 の決まりのまま）。
  - `return_to` の値は `requireUser`・`loginRedirect` のとおり `encodeURIComponent` で符号化された形で比べる。
  - 経路の一覧のテストに足す `test/node/routes-config.test.ts`: `plans`・`plans/new`・`plans/:id` があり、どれも `caseSensitive`。`/plans/new` が詳細（`plans/:id`）に当たらない。
- [X] T016 [P] [US1] 旅程表の E2E `e2e/plans.spec.ts`（spec の US1、quickstart の 3、contracts/screens.md の「旅程表一覧」「作成と編集」「詳細」）:
  - 未ログインで `/plans`: 公開中の旅程表のカード（見出しは旅程表名でリンクでない、写真の場所、「見る」）だけで、「編集」「削除」が無い。「旅程表を作成(Googleログイン)」を押すとログインが始まり、ログインの後は `/plans/new?locale=<言語>` に移る（S-04。英語の画面でも言語を保つ）。
  - 新しい人でログインして作る: 「旅程表を作成」→ 作成の画面（1行の説明の欄、公開は外れた状態、決まりの説明）→ 入れて「作成」→ 詳細に移り「旅程表を作成しました」。空の名前で「作成」→ `/plans` のまま作成のフォームと失敗の知らせ、入れた値が残り、名前の欄に `aria-invalid="true"`。JavaScript を切った文脈でも作成できる。
  - 一覧: 自分の旅程表と公開中の旅程表が、作った日時の新しい順に並ぶ（「編集」「削除」は US4 で足すので、ここでは確かめない）。名前の無い旅程表は「名前なし」（斜体）。
  - 詳細: 見出し（`h1`）が旅程表名、説明（改行を保つ。無ければ枠なし）、店のカードの並び（店名は店の詳細へのリンクで、英語の画面では `lang="ja"`）。合成のユーザー1の「載せていない店の入った旅程表」で、「今は見られない店」の印、店名がリンクでない、代替の画像、「詳細」が無い。
  - 合成のユーザー2の非公開の旅程表を、未ログイン・新しい人で開く → `/plans` に移り「この旅程表は非公開です」（英語の画面は「This plan is private」）。
  - 旅程表名に `<b>` などを入れても HTML として解釈されない。

### Implementation for User Story 1

- [X] T017 [US1] `app/lib/plans.server.ts` に `listPlans`・`getPlanDetail`・`createPlan` を作る（data-model.md の 3 の文のまま。data-model.md の `plans.user_id`〈ログイン中のユーザー〉・`plans.is_public`〈1/0〉・`plans.created_at`・`plans.updated_at`〈`toDbDateTime`〉・`plan_items.position`〈並び〉のとおり。`cover_place_id` は副問い合わせ。`listed`・`mine`・`is_public` は真偽に直す）。型 `PlanListItem`（`{ id, name, mine, coverPlaceId }`）と `PlanDetail`（`{ plan: { id, userId, name, description, isPublic }, items: { id, izakayaId, name, listed, placeId }[] }`。`userId` は loader の中だけで使い、ブラウザに渡さない）を書き出す。T014 を通す。
- [X] T018 [P] [US1] 「旅程表を作成(Googleログイン)」を作る `app/components/login-button.tsx`（research.md S-04、contracts/screens.md の「旅程表一覧」の 1）。中の `useLoginStart` を使い、戻り先（`/plans/new?locale=<言語>`）を渡せるボタン（`LoginStartButton`。文言は呼ぶ側が渡す）を書き出す。JavaScript が動くまでは `/login?locale=<言語>&return_to=…` へのリンク（C-001）。アプリ内ブラウザの知らせ（`InAppBrowserNotice`）は `placement="inline"`。ヘッダーの `LoginButton` の動きは変えない。
- [X] T019 [P] [US1] 旅程表のカードを作る `app/components/plan-card.tsx`（contracts/screens.md の「旅程表一覧」、research.md S-09）。`<article aria-labelledby>`、見出し（`h2`。`planDisplayName` で「名前なし」は斜体）、`PlacePhoto`（`coverPlaceId`。`null` なら代替の画像）、操作の列（「見る」）。持ち主の操作（「編集」「削除」）の差し込み口は US4 で使う（`ownerActions?: boolean`。マイページは渡さない）。ボタンの読み上げの名前は「ボタンの文字 + 見出し」（`aria-labelledby`）。名前は `planDisplayName(name, t.plans.untitled)`。写真の代替の画像の文言は F4 の `PlacePhoto` のまま（店の写真）。
- [X] T020 [P] [US1] 作成と編集のフォームを作る `app/components/plan-form.tsx`（contracts/screens.md の「作成と編集」、research.md R-07・R-08）。欄は `plan[name]`（`<input>`、下に `plans.form.name_hint`）、`plan[public]`（ふつうの `<input type="checkbox" value="1">`。隠し欄なし）、`plan[description]`（作成は `<input>`、編集は4行の `<textarea>`、下に `plans.form.description_hint`）。`maxlength` を付けない。失敗の値（`values`・`reasons`）があれば、フォームの上に F1 の `FlashMessage`（`type="danger"`、文言は `plans_create_danger`・`plans_update_danger`。`app/components/ui/alert.tsx` には `danger` の形が無いので使わない）を `tabIndex={-1}` の枠で包んで出し、JavaScript があるときはその枠にフォーカス。通らなかった欄に `aria-invalid="true"`。フォームは `method="post"`、`action` は呼ぶ側が渡す。
- [X] T021 [US1] 旅程表の店のカード（読むだけの形）を作る `app/components/plan-item-card.tsx`（contracts/screens.md の「詳細」の店のカード、research.md S-09）。`<article aria-labelledby>`、見出し（`h2`。載せている店は店の詳細へのリンク、載せていない店はリンクにしない）。載せていない店は、見出しの下に「今は見られない店」の印（アイコンと文字。見出しの外に置き、ボタンの読み上げの名前には入れない）、`PlacePhoto`（載せていない店は `null`）、「詳細」（載せている店だけ）。英語の画面では店名に `lang="ja"`。持ち主の操作の差し込み口（US3 で使う）。見た目は隠した位置の文字（`fillMessage(t.plans.show.position, { n })`）を置く。
- [X] T022 [US1] 経路を作る `app/routes/plans.tsx`（一覧の loader と作成の action。actionData が失敗なら `PlanForm` の作成の形を描く。research.md R-01）・`app/routes/plan-new.tsx`（`requireUser`。`PlanForm` の作成の形、`action="/plans?locale=<言語>"`）・`app/routes/plan.tsx`（詳細の loader。非公開の転送。この Phase では action は無い〈US4 で足す〉）。`app/routes.ts` に `plans`・`plans/new`・`plans/:id` を `caseSensitive` で足す（`plans/new` を先に）。一覧は1〜3列のカード、0 件なら何も出さない。詳細は `<ol>` に `PlanItemCard`。この Phase で使う画面の訳語（`plans.index.create_plan`・`create_plan_login`・`show`、`plans.new.submit`・`back`、`activerecord.attributes.plan.*`、`plans.form.*`、`plans.untitled`、`plans.show.show`・`unavailable`・`position`）を `app/i18n/ja.ts`・`en.ts` に足す（T013 の案と現行の訳語）。T015・T016 を通す。

**Checkpoint**: 旅程表を作り、一覧と詳細で見られる（MVP）。

---

## Phase 4: User Story 2 - 居酒屋一覧から旅程表に店を足す (Priority: P1)

**Goal**: ログイン中の人が、居酒屋一覧の上のプルダウンで旅程表を選び、カードの「追加」で店を最後に足せる（プルダウンを一覧の上に1つにしたのは 2026-12-12。C-024）。

**Independent Test**: 旅程表のある人で居酒屋一覧を開き、一覧の上のプルダウンで旅程表を選んでカードの「追加」→ 詳細に移り、最後に店が入り、知らせが出る。選ばずに押すと一覧に戻り、失敗の知らせが出る。

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [X] T023 [P] [US2] 店の追加の結合テスト `test/db/plan-items.test.ts`（data-model.md の 3「店の追加」、`plan_items.plan_id`・`plan_items.izakaya_id`・`plan_items.position`、D-014）: `addPlanItem(db, userId, planId, izakayaId, now)` が、自分の旅程表の最後（今の最大 + 1、店が無ければ 0）に足して旅程表の番号を返す。同じ店をもう一度足すと、もう1件として最後に入る。他人の旅程表・無い旅程表・無い店・非表示の店・place_id の無い店は `null` で、行が増えない。外した後の間の空いた位置でも最後に入る。
- [X] T024 [P] [US2] 追加の経路のテスト `test/izakaya-plans-route.test.ts`（contracts/http.md の R17、research.md S-05・S-10・R-01。経路の一覧のテスト `test/node/routes-config.test.ts` に `izakaya_plans` の `caseSensitive` を足す）: loader はいつも 404。未ログインの POST は 302 `/login`（戻り先 `/izakayas?locale=<言語>`）で行が増えない。足せたら 303 `/plans/<旅程表の番号>?locale=<言語>` と知らせ（`notice`・`izakaya_plans_create_success`）。選んでいない（空）・番号の形が合わない・他人の旅程表・無い店・載せていない店は、どれも 303 `/izakayas?locale=<言語>` と知らせ（`alert`・`izakaya_plans_create_failure`）で行が増えない（コードの中の失敗の種類: 本文の形は T003 の `parseAddItem` の `validation`、文が0行は `not_found`。無い店と載せていない店は1つの文の0行なので分けない）。POST 以外は 404。
- [X] T025 [P] [US2] 居酒屋一覧の経路のテストに足す `test/izakayas-route.test.ts`（data-model.md の 3「居酒屋一覧のプルダウン」・4）: ログイン中は loader に自分の旅程表 `plans: { id, name }[]`（`plans.created_at` の新しい順。他人の旅程表は入らない）、未ログインは空の配列。D1 への往復は1回のまま（`batch()` に1文を足す）。今のテストの期待を直す: `test/db/izakaya-list.test.ts` の「ログイン中は 4 文」（`batchSizes` が `[4]` → `[5]`）、`test/izakayas-route.test.ts` の loader の値のキーの一覧（2か所。`plans` を足す）。
- [X] T026 [P] [US2] 追加の E2E `e2e/plan-add.spec.ts`（spec の US2、quickstart の 3、contracts/screens.md の「居酒屋一覧」）: 新しい人で旅程表を2つ作り、居酒屋一覧の各カードにプルダウン（最初は「旅程表を選択」、続けて新しい順）と「追加」がある。旅程表を選んで「追加」→ 詳細に移り最後に店が入り「旅程表に追加しました。」。同じ店をもう一度足すと2件になる。選ばずに「追加」→ 一覧に戻り「追加に失敗しました。」。プルダウンの読み上げの名前が「旅程表を選択 + 店名」、「追加」が「追加 + 店名」。詳細の「居酒屋を追加」で居酒屋一覧に移る。旅程表の無い人と未ログインにはプルダウンが無い。居酒屋の詳細とマイページのお気に入りのカードにも無い。JavaScript を切った文脈でも足せる。英語の画面で言語を保つ。

### Implementation for User Story 2

- [X] T027 [US2] `app/lib/plans.server.ts` に `addPlanItem` と、居酒屋一覧のプルダウンの文を返す `ownPlanOptionsStatement(db, userId)` を作る（data-model.md の 3 の文のまま。`RETURNING`。data-model.md の `plan_items.plan_id`〈自分の旅程表だけ〉・`plan_items.izakaya_id`〈載せている店だけ〉・`plan_items.position`〈最大 + 1、無ければ 0〉・`plan_items.created_at`・`plan_items.updated_at` のとおり）。T023 を通す。
- [X] T028 [US2] `app/lib/izakaya-list.server.ts` の `listIzakayas` に、ログイン中だけ `ownPlanOptionsStatement` を `batch()` に足し、`plans: { id, name }[]` を返す（`IzakayaListData` に `plans` を足し、`listIzakayas` の戻り値の型の `Pick` にも `"plans"` を足す。0 件の条件のときは空の配列でよい）。T025 を通す。
- [X] T029 [P] [US2] `app/components/izakaya-card.tsx` の差し込み口に見出しの id を渡せるようにする（`action` に、ReactNode のほか `(headingId: string) => ReactNode` も受ける。今のハートの使い方は変えない）。`test/izakaya-page.test.tsx` などの今のテストが通ることを確かめる。
- [X] T030 [US2] 追加のフォームを作る `app/components/add-to-plan-form.tsx`（contracts/screens.md の「居酒屋一覧」）。`<form method="post" action="/izakaya_plans?locale=<言語>">`、隠し欄 `izakaya_plan[izakaya_id]`、`<select name="izakaya_plan[plan_id]">`（最初の項目は値が空の「旅程表を選択」、続けて旅程表。名前が無いものは `planDisplayName` の「名前なし」）、「追加」（`type="submit"`）。読み上げの名前は、見た目は隠した「旅程表を選択」の要素とカードの見出しを `aria-labelledby` で指す（`option` を指さない）。「追加」も見出しを指す。ふつうのフォームの送信（JavaScript が無くても動く）。
- [X] T031 [US2] 追加の経路を作る `app/routes/izakaya-plans.tsx`（画面の経路。loader はいつも 404、部品は `null`、action は POST だけ。F4 の `app/routes/favorites.tsx` に倣う）と、`app/routes.ts` に `izakaya_plans`（`caseSensitive`）を足す。`app/routes/izakayas.tsx` の各カードの差し込み口に、ログイン中で `plans` が1つ以上のときだけ `AddToPlanForm` を、ハートの後に置く。`app/routes/plan.tsx` の詳細の持ち主の欄に「居酒屋を追加」（`plans.show.add_izakaya`。`/izakayas?locale=<言語>` へのリンク。US2 の受け入れの導線）を足す。この Phase で使う訳語（`izakayas.index.select_plan`・`add_izakaya`、`plans.show.add_izakaya`）を足す。T024・T026 を通す。
- [X] T032 [US2] 居酒屋一覧の CPU を計る（research.md R-12・S-08、quickstart の 5。**Opus が自分で計る**）。F4 の R-17 と同じやり方（Node 22、本番用の React、合成の 185 店。使い捨てのスクリプトは scratchpad に置き、コミットしない）で、「未ログイン」「ログイン中・旅程表 3 件」「10 件」「30 件」（名前はどれも 50 文字）の居酒屋一覧を、loader の値の書き出しを含めて描き、中央値・遅い1割・HTML の大きさを記録する。結果を research.md の R-12 に書く。**10 件で、暖まった状態の中央値が未ログイン + 2ms を超えるか、遅い1割が 10ms を超えたら、ここで止めて Nao に報告する**（S-08。「有料プランに入る」か「一覧の作りを変える」を決めてもらう）。**2026-12-11 に計った**: 10 件で、workerd の見込みが中央値 +2.6〜4.0ms・遅い1割 約 12〜17ms で、止める基準を超えた（research.md R-12 の「計り直しの結果」）。**2026-12-12 に Nao が「一覧の作りを変える」（C の変形）と決めた**（S-08、差分台帳 C-024。有料プランには最終的に入るが、時期は Nao）。作り直しは T070〜T074。


### 居酒屋一覧のプルダウンを一覧の上に1つにする（2026-12-12 の Nao の決定。C-024）

spec の FR-011・US2、contracts/screens.md の「居酒屋一覧」、research.md の S-08・R-12。要求の形（contracts/http.md の R17）・経路（`app/routes/izakaya-plans.tsx`）・D1 の文・loader の値・文言は変えない。

- [X] T070 [P] [US2] 部品のテストを直す `test/add-to-plan-form.test.tsx`（contracts/screens.md の「居酒屋一覧」）: 共有のフォームの部品は、`id` の付いた `<form method="post" action="/izakaya_plans?locale=<言語>">` の中に、`<select name="izakaya_plan[plan_id]">`（最初の項目は値が空の「旅程表を選択」、続けて渡された順の旅程表、名前が無いものは「名前なし」）だけを持ち、読み上げの名前は「旅程表を選択」。店の番号の隠し欄と `required` は無い。カードの「追加」の部品は、`type="submit"`・`form` が共有のフォームの `id`・`name="izakaya_plan[izakaya_id]"`・`value` が店の番号で、読み上げの名前が「追加 + 店名」（自分の文字とカードの見出しを `aria-labelledby` で指す）。英語の画面でも同じ（訳語と `locale=en`）。
- [X] T071 [P] [US2] E2E を直す `e2e/plan-add.spec.ts`（spec の US2 の 1〜4・10）: ログイン中で旅程表のある人の居酒屋一覧で、プルダウン（読み上げの名前「旅程表を選択」）が**1つだけ**で、カードの並びより前にある。各カードに「追加 + 店名」がある。プルダウンで旅程表を選び、一覧の後ろのほうのカードの「追加」を押す → その旅程表の詳細に移り、最後にその店が入る。選ばずに押す → 一覧に戻り「追加に失敗しました。」。JavaScript を切った文脈でも足せる。旅程表の無い人・未ログイン・カードが0件の条件（店名で0件になる検索）では、プルダウンも「追加」も無い。今のテストの残り（同じ店を2回、英語の言語を保つ、詳細の「居酒屋を追加」、居酒屋の詳細とマイページに無い）はそのまま通す。
- [X] T072 [US2] `app/components/add-to-plan-form.tsx` を作り直す（T070 を通す）: 共有のフォームの部品（`formId` と `plans` を受け、`<form id={formId}>` と `<label>`〈見た目は隠す〉と `<select>`）と、カードの「追加」の部品（`formId`・`izakayaId`・`headingId` を受ける）に分ける。ふつうのフォームの送信のまま（React Router の `Form` にしない）。
- [X] T073 [US2] `app/routes/izakayas.tsx` で、ログイン中で `plans` が1つ以上、かつカードが1件以上のとき、共有のフォームをカードの並びの直前（地図の後）に1つ置き（`useId` で id を作る）、各カードの差し込み口（ハートの後）には「追加」の部品だけを置く（T071 を通す）。`test/izakayas-route.test.ts`・`test/izakaya-page.test.tsx` などの今のテストが通ることを確かめる。
- [X] T074 [US2] 居酒屋一覧の CPU を計り直す（**Opus が自分で計る**。T032 と同じ道具とやり方で、Node 22 と Node 26、「ログイン中・旅程表 0 件」「10 件」「30 件」）。結果を research.md の R-12 に書き足す。10 件で、workerd の見込みの中央値が F4 の一覧 + 2ms を超えるか、遅い1割が 10ms を超えたら、止めて Nao に報告する。**2026-12-12 に計った**: 10 件で、workerd の見込みが中央値 F4 + 0.4〜1.1ms・遅い1割 約 4〜8ms で、基準の内（research.md R-12 の「作り直した後の計り直し」）。
**Checkpoint**: 居酒屋一覧から旅程表に店を足せる。

---

## Phase 5: User Story 3 - 旅程表の店を並べ替える・外す (Priority: P2)

**Goal**: 持ち主が、旅程表の詳細で店をドラッグと「上へ」「下へ」で並べ替え、確認の後に外せる。保存に失敗したら元の順に戻り、知らせが出る。

**Independent Test**: 店が3つ以上ある自分の旅程表で、ドラッグと「上へ」「下へ」で並べ替え、読み直しても同じ順。保存の要求を失敗させると元の順に戻り、知らせが出て、エラーページにならない。店を外すと確認が出て、確かめると消える。

### Tests for User Story 3（先に書き、失敗することを確かめる）

- [X] T033 [P] [US3] 外す・並べ替えの結合テスト `test/db/plan-items.test.ts` に足す（data-model.md の 3「店を外す」「並べ替え」、`plan_items.position`・`plan_items.updated_at`、research.md R-04）:
  - `removePlanItem(db, userId, itemId)`: 自分の旅程表の行を消して旅程表の番号を返す。他人の旅程表の行・無い行は `null` で、何も消えない。残りの位置は変わらない。
  - `reorderPlanItems(db, userId, movedId, order, now)`: 組がちょうど同じなら位置を 0 からの連番に書き換え `"ok"`（`updated_at` も今に）。1件足りない・1件多い・ほかの旅程表の行を含むは `"conflict"` で何も変わらない。`movedId` が他人の旅程表の行・無い行は `"not_found"` で何も変わらない。同じ店が2回入った旅程表も並べ替えられる。ローカルの D1（workerd）で `json_each` が使えることを、このテストで確かめる（使えなければ止めて報告する）。
  - 同時の操作（SC-004）: `addPlanItem` と、追加の前の組での `reorderPlanItems` を `Promise.all` で同時に出す。どちらの順に流れても、店が消えたり位置が重なったりせず、並べ替えは `"ok"`（追加が後）か `"conflict"`（追加が先）になる。
  - 巻き戻し: テストの中で `plan_items` に一時的なトリガー（`BEFORE UPDATE … WHEN NEW.id = <ある番号> BEGIN SELECT RAISE(ABORT, 'test'); END`）を置き、`reorderPlanItems` が失敗して、どの行の位置も変わらないことを確かめる（トリガーはテストの後に消す。research.md R-04）。
- [X] T034 [P] [US3] 外すの経路のテスト `test/izakaya-plan-route.test.ts`（contracts/http.md の R18、research.md R-01・S-05。経路の一覧のテスト `test/node/routes-config.test.ts` に `izakaya_plans/:id`・`izakaya_plans/:id/reorder` の `caseSensitive` を足す）: loader はいつも 404。DELETE だけを受け、POST・PATCH などは 404（何も消えない）。未ログインは 302 `/login`（戻り先 `/plans?locale=<言語>`）。外せたら 303 `/plans/<旅程表の番号>?locale=<言語>` と知らせ（`notice`・`izakaya_plans_destroy_success`）。他人の行・無い行・形の合わない番号は 404 を投げ、何も消えない。本文は読まない。
- [X] T035 [P] [US3] 並べ替えの経路のテスト `test/izakaya-plan-reorder-route.test.ts`（contracts/http.md の「並べ替え」、research.md R-05）:
  - action: PATCH だけ（ほかは 404）。未ログインは 401 `{ ok: false, error: "unauthenticated" }`（転送しない）。本文が JSON でない・`Content-Type` が違う・大きすぎる・形が合わないは 400 `invalid`。`:id` が他人の行・無い行は 404 `not_found`。組が合わないは 409 `conflict`。書き換えたら 200 `{ ok: true }`。D1 が例外を投げる（経路は `cloudflare:workers` の `env.DB` を使うので、偽の DB は渡せない。テストの中で `plan_items` に一時的なトリガー〈`BEFORE UPDATE … RAISE(ABORT)`〉を置いて起こす。テストの後に消す）と 500 `{ ok: false, error: "server" }` を返し、投げない。そのとき出るログ（`console.error` を見張る）は `type: "error"` の1行で、旅程表名・番号の並び・D1 のエラーの文を含まない。どの失敗も位置が変わらない。
  - `clientAction`: `serverAction()` の値をそのまま返す。`serverAction()` が状態 500 以上の React Router のエラーの応答を投げたら `{ ok: false, error: "server" }`、ほかの例外（`TypeError` など）は `{ ok: false, error: "network" }` を返し、投げない。
  - loader はいつも 404。
- [X] T036 [P] [US3] 読み直しの条件のテスト `test/plans-revalidate.test.ts`（research.md R-06、contracts/http.md の「並べ替え」）: `app/routes/plan.tsx` と `app/root.tsx` の `shouldRevalidate` が、`formMethod` が `PATCH` で `formAction` が `/izakaya_plans/5/reorder?locale=ja`・`/izakaya_plans/5/reorder` のときだけ `false`。`/izakaya_plans/5`（DELETE。外すの後の転送を含む）・`/izakaya_plans`・送信なし（`revalidate()`）・同じ URL では `defaultShouldRevalidate` を返す。root の `/favorites` の決まり（F4）は変わらない。
- [X] T037 [P] [US3] 並べ替えと外すの E2E `e2e/plan-reorder.spec.ts`（spec の US3、quickstart の 3、contracts/screens.md の「詳細」の並べ替え）。新しい人で旅程表を作り、居酒屋一覧から（または `request` で）店を4つ足してから:
  - マウスでカードをドラッグして離す → 画面の順が変わり、読み直しても同じ順。ボタン・リンクで押し始めたときはドラッグが始まらない。
  - 「上へ」「下へ」をキーボードだけ（Tab と Enter）で押せる → 同じ順で保存。先頭の「上へ」と最後の「下へ」は `aria-disabled="true"` で、押しても順が変わらない。押した後のフォーカスが、動かした店の同じボタンにある。読み上げの名前が「上へ 店名 n 番目」。読み上げの領域に「店名を n 番目に動かしました」が出る。
  - 保存の失敗（どれも元の順に戻り、「並び順を保存できませんでした…」の知らせ、エラーページにならない）: 409（2つ目のページで、これから動かす店とは別の店を1つ外してから、1つ目のページで並べ替える。画面の値が読み直され、外した店が消える。動かす店そのものを外すと 404 になる）、401（Cookie を消してから並べ替える）、通信の失敗（`page.route` の `abort()`）、500（`page.route` で状態 500 を返す）。`page.route` の型は single fetch の URL（`/izakaya_plans/*/reorder.data*`）に合わせる。
  - 素早く続けて2回動かすと、最後の順が保存される（要求は1つずつ）。
  - 並べ替えの後に、詳細と root の loader の要求（`.data` の GET）が出ない。
  - 外す: 「削除」で確認が出る（Playwright はダイアログを自動で取り消すので、進めるときは `page.once("dialog", (d) => d.accept())`）。取り消すと何も消えない。確かめると消え、詳細に戻って「旅程表から削除しました。」、画面の順が作り直され、残りの順は変わらない。
  - dnd-kit の既定の英語（読み上げの `Picked up draggable item` など、隠れた説明の `To pick up a draggable item`）が DOM に無い。
  - 写真の部品の付け直し（research.md R-13）: 偽の Google の部品は作った回数しか数えないので、並べ替えの前に `MutationObserver` を仕掛け、並べ替えで写真の部品の要素（`gmp-place-details-compact`）が DOM から外されて付け直された回数を数え、結果を報告する（増えても失敗にしない。本物の部品が取り直すかは staging で見る〈quickstart の 7〉。Opus が research.md の R-13 に書く）。**2026-12-12 に数えた**: 「下へ」で1つ動かしたとき（店 4 件）、部品の要素が外された回数 1・付けられた回数 1（動かした `<li>` 1つ分）、新しく作られた回数 0（`window.__e2eGoogle.placeElements` が増えない）。
  - 他人の公開中の旅程表（合成のユーザー2）を開くと、ドラッグ・「上へ」「下へ」・「削除」が無い。

### Implementation for User Story 3

- [X] T038 [US3] `app/lib/plans.server.ts` に `removePlanItem`・`reorderPlanItems` を作る（data-model.md の 3 の文のまま。data-model.md の `plan_items.position`〈0 からの連番に書き換える〉・`plan_items.updated_at`〈今〉のとおり。並べ替えの 0 行のときは、続けて読む1文で `not_found` と `conflict` を分ける）。T033 を通す。
- [X] T039 [P] [US3] 確認つきの削除のボタンを作る `app/components/delete-button.tsx`（research.md S-03、contracts/screens.md の「共通」）。React Router の `<Form method="delete" action=…>` の中の `<button type="submit">`。画面が動き出すまで `disabled`（`useHydrated`）。押すと `window.confirm(表示中の言語の確認の文言)`、取り消したら送らない。読み上げの名前は呼ぶ側が渡す `aria-labelledby`。
- [X] T040 [US3] 外すの経路を作る `app/routes/izakaya-plan.tsx`（画面の経路。action は DELETE だけ）と、並べ替えの経路を作る `app/routes/izakaya-plan-reorder.tsx`（画面の経路。action は PATCH。`requireUser` を使わず userContext を見て 401。D1 の例外を捕まえて、`logError(formatErrorLog(buildDetaillessErrorLog(request, error)))`〈`workers/request-log.ts`。F3 の `session.server.ts` と同じ〉を出し、500 の `data()`。`clientAction` で `serverAction()` を包む。research.md R-05）。`app/routes.ts` に `izakaya_plans/:id`・`izakaya_plans/:id/reorder`（`caseSensitive`）を足す。T034・T035 を通す。
- [X] T041 [US3] 並べ替えの並びを作る `app/components/plan-item-list.tsx`（research.md S-01・S-02・R-06、data-model.md の 6、contracts/screens.md の「並べ替え」）:
  - dnd-kit の `DndContext`・`SortableContext`（縦の並び）。センサーは `MouseSensor`（`distance: 5`）と `TouchSensor`（`delay: 250`、`tolerance: 5`）だけ（`KeyboardSensor` は付けない）。カードには `listeners` だけを付け、`attributes` は付けない。受け口を包み、`event.nativeEvent.composedPath()` に `a`・`button`・`input`・`select`・`textarea` があれば呼ばない。
  - `accessibility.announcements` はどれも `undefined` を返す関数、`screenReaderInstructions.draggable` は `plans.show.description` の訳語。画面の端の自動のスクロールは dnd-kit の既定のまま。
  - カードの CSS: `select-none`・`[-webkit-touch-callout:none]`・`touch-manipulation`・`cursor-grab`。ドラッグ中は破線の枠・影・不透明度。
  - **2026-12-12 の実装の注記**: 並べ替えの計算は、詳細の格子（画面の幅で 1〜3 列）に合わせて `rectSortingStrategy`（格子向け。1 列でも同じ動き）にした。`verticalListSortingStrategy` は縦 1 列の並びの前提で、2 列以上で動きがずれるため。検出は `closestCenter`。
  - 状態: `order`・`confirmed`（`useRef`）・`pending`（`useRef`）・`source`（loader の `items`。描画の中で今の `items` と違えば作り直し、`pending` を捨てる）。動かしたらすぐ `order` を変え、`useFetcher` で `PATCH /izakaya_plans/<動かした行>/reorder?locale=<言語>`（`encType: "application/json"`、本文 `{ order }`）。要求は1つずつ。結果が `{ ok: true }` なら `confirmed` を送った順に、`ok: false` なら `order` を `confirmed` に戻し `useClientFlash().show({ type: "danger", key: "plans_reorder_danger" })`、`pending` を捨て、`conflict` なら `revalidator.revalidate()`。
  - 「上へ」「下へ」: `<button type="button">`（矢印のアイコンは飾り、文字あり、高さ 44px 以上）。端は `aria-disabled="true"`（押しても何もしない）。動き出すまで `disabled`。押した後、動かした店の同じボタンにフォーカスを戻す。読み上げの名前は「ボタンの文字・見出し・位置の文字」の `aria-labelledby`。
  - 読み上げの領域（`aria-live="polite"`、見た目は隠す）に `plans.show.moved`。いったん空にしてから入れる。
  - 持ち主でないときは、dnd-kit を使わずに `PlanItemCard` を並べるだけ（ボタンも出さない）。
- [X] T042 [US3] `app/components/plan-item-card.tsx` の持ち主の操作の列に「削除」（`DeleteButton`、`action="/izakaya_plans/<行の番号>?locale=<言語>"`、確認は `plans.show.confirm_delete`）と「上へ」「下へ」を入れる（載せていない店も同じ）。`app/routes/plan.tsx` の詳細を `PlanItemList` にし、持ち主にだけ並べ替えの説明（`plans.show.description`）を出す（説明はここだけで足す。US5 では足さない）。この Phase で使う訳語（`plans.show.delete`・`confirm_delete`・`move_up`・`move_down`・`moved`・`description`）を足す。`app/routes/plan.tsx` と `app/root.tsx` に `shouldRevalidate` の条件を足す（research.md R-06。root は F4 の `/favorites` の決まりを残す）。T036・T037 を通す。

**Checkpoint**: 持ち主が並べ替え・外すことができ、失敗しても画面が壊れない。

---

## Phase 6: User Story 4 - 旅程表を編集する・削除する (Priority: P2)

**Goal**: 持ち主が旅程表の名前・説明・公開を変え、確認の後に旅程表を削除できる。本人以外は 404。

**Independent Test**: 自分の旅程表を編集して更新すると詳細に戻り知らせが出る。一覧の「削除」で確認の後に消え、一覧に戻る。他人の旅程表の編集の画面・更新・削除は 404 で何も変わらない。

### Tests for User Story 4（先に書き、失敗することを確かめる）

- [X] T043 [P] [US4] 更新の結合テスト `test/db/plans.test.ts` に足す（data-model.md の 3「更新」、`plans.name`・`plans.is_public`・`plans.description`・`plans.updated_at`）: `getOwnPlan(db, userId, planId)` は自分の旅程表だけ（他人・無い番号は `null`）。`updatePlan(db, userId, planId, value, now)` は自分の旅程表だけを変えて `true`、他人・無い番号は `false` で何も変わらない。`created_at` は変わらない。削除は F2 の `deletePlan` のテスト（`test/db/plan-deletion.test.ts`）のまま。
- [X] T044 [P] [US4] 編集・更新・削除の経路のテストを `test/plans-route.test.ts` に足す（contracts/http.md の R14〜R16、research.md R-01・S-05。経路の一覧のテスト `test/node/routes-config.test.ts` に `plans/:id/edit` の `caseSensitive` を足す）:
  - `/plans/:id/edit` の loader: 未ログインは 302 `/login`（戻り先はこの URL）。他人・無い番号・形の合わない番号は 404。持ち主は今の値（名前が無ければ空の欄）。
  - `/plans/:id` の action: PATCH・PUT・POST は更新、DELETE は削除、ほかは 404（ログインの確かめより前）。未ログインの更新は 302 `/login`（戻り先 `/plans/<番号>/edit?locale=<言語>`）、削除は 302 `/login`（戻り先 `/plans?locale=<言語>`）で、何も変わらない。他人・無い番号は 404 を投げ、何も変わらない（検証に通らない値でも 404 が先）。更新の検証に通らないと 422 の失敗の値。通ると 303 `/plans/<番号>?locale=<言語>` と知らせ（`notice`・`plans_update_success`）。削除は旅程表と旅程表の店が消え、303 `/plans?locale=<言語>` と知らせ（`success`・`plans_destroy_success`）。
- [X] T045 [P] [US4] 編集と削除の E2E `e2e/plan-edit.spec.ts`（spec の US4、quickstart の 3）: 新しい人で旅程表を作り、一覧の「編集」→ 編集の画面（今の値、4行の説明の欄）→ 変えて「更新」→ 詳細に戻り「更新しました」と新しい値。空の名前で「更新」→ `/plans/<番号>` のまま編集のフォームと失敗の知らせ。合成のユーザー1でログインし、名前の無い旅程表の編集の画面を開くと、名前の欄が空（読むだけで、更新しない）。一覧で、自分のカードにだけ「編集」「削除」があり、他人の公開中のカードには無い。一覧の「削除」→ 確認を取り消すと消えない、確かめると（`page.once("dialog", (d) => d.accept())`）消えて一覧に戻り「削除しました」。消した旅程表の `/plans/<番号>` は 404 のエラーページ（US4 の 7）。JavaScript を切った文脈では、一覧の「削除」と詳細の店の「削除」が押せない（C-022）。他人の旅程表（合成のユーザー2）の `/plans/<番号>/edit` は 404 のエラーページ。

### Implementation for User Story 4

- [X] T046 [US4] `app/lib/plans.server.ts` に `getOwnPlan`・`updatePlan` を作る（data-model.md の 3「更新」の文のまま。data-model.md の `plans.name`・`plans.is_public`・`plans.description`・`plans.updated_at`〈今〉を変え、`plans.created_at` は変えない）。T043 を通す。
- [X] T047 [US4] 編集の画面を作る `app/routes/plan-edit.tsx`（`requireUser`。`getOwnPlan` で無ければ 404。`PlanForm` の編集の形、`action="/plans/<番号>?locale=<言語>"`）と、`app/routes.ts` に `plans/:id/edit`（`caseSensitive`）を足す。`app/routes/plan.tsx` に action（方法 → ログイン → 番号の形と持ち主 → 検証 → 書く文の順。更新は `updatePlan`、削除は F2 の `deletePlan`）と、actionData が失敗のときに編集のフォームを描く形を足す。`app/components/plan-card.tsx` の持ち主の操作（「編集」と `DeleteButton`。確認は `plans.index.confirm_delete`）を、一覧で `mine` のときに出す。この Phase で使う訳語（`plans.index.edit`・`delete`・`confirm_delete`、`plans.edit.submit`・`back`）を足す。T044・T045 を通す。

**Checkpoint**: 持ち主が編集・削除でき、本人以外は何も変えられない。

---

## Phase 7: User Story 5 - 旅程表を公開して X で共有する (Priority: P2)

**Goal**: 持ち主が旅程表を公開にし、公開中なら「Xに投稿」で X の投稿の画面を開ける。

**Independent Test**: 作成か編集で「他の人に公開する」に印を付けると、詳細の公開設定が「公開」になり、「Xに投稿」のリンクが出る。未ログインでも開ける。非公開に戻すとリンクが消え、他人は開けない。

### Tests for User Story 5（先に書き、失敗することを確かめる）

- [X] T048 [P] [US5] 公開と X の E2E `e2e/plan-share.spec.ts`（spec の US5、quickstart の 3、contracts/screens.md の「詳細」の 2、research.md R-10）: 新しい人で公開の旅程表を作る → 詳細に「他の人に公開する」と「公開」、「Xに投稿」（`target="_blank"`・`rel="noopener noreferrer"`）の `href` が `https://x.com/intent/tweet?text=` で、本文を戻すと「<旅程表名> を企画しました！ #西成泥酔旅行 <オリジン>/plans/<番号>?locale=ja」（英語の画面は英語の本文と `locale=en`）。「居酒屋を追加」が `/izakayas?locale=<言語>` へのリンク。未ログインの別の文脈で同じ詳細が開け、公開設定・X・並べ替え・「削除」が無い。編集で公開を外す → 詳細に「非公開」、X が無い。未ログインで開くと一覧に移る。JavaScript を切った文脈でも公開の切り替えができる。詳細の `<head>`（FR-010）: 題名と `og:title` は表示中の言語のサイト名、`og:url` と `canonical` は開いた URL で、旅程表名・説明が `<head>` に入らない。

### Implementation for User Story 5

- [X] T049 [US5] `app/routes/plan.tsx` の詳細の持ち主の欄（contracts/screens.md の「詳細」の 2）に足す: 公開設定（`plans.show.public` と `public_true`・`public_false`）、公開中なら「Xに投稿」（`buildXShareUrl`。オリジンは root の loader の値、名前は `planDisplayName(name, t.plans.untitled).text`）。「居酒屋を追加」（US2）と並べ替えの説明（US3）は済み。持ち主でない人には出さない。この Phase で使う訳語（`plans.show.public`・`public_true`・`public_false`・`x_share`・`x_message`）を足す。T048 を通す。

**Checkpoint**: 公開と X での共有ができる。

---

## Phase 8: User Story 6 - マイページで自分の旅程表を見る (Priority: P3)

**Goal**: マイページに、お気に入りの下に「作成した旅程表」と自分の旅程表のカード（写真・旅程表名・「見る」）が出る。

**Independent Test**: 旅程表のある人でマイページを開くと、見出しと自分の旅程表（公開・非公開とも）のカードが新しい順に並び、「編集」「削除」が無い。旅程表が無い人は見出しだけ。

### Tests for User Story 6（先に書き、失敗することを確かめる）

- [X] T050 [P] [US6] マイページの一覧の結合テスト `test/db/profile-plans.test.ts`（data-model.md の 3「マイページの旅程表」、`plans.user_id`・`plans.created_at`）: `listProfileLists(db, userId)` が `{ favorites, plans }` を `batch()` の1回で返す。`favorites` は F4 の `listProfileFavorites` と同じ値（`test/db/profile-favorites.test.ts` がそのまま通る）。`plans` は自分の旅程表だけ（公開・非公開とも。他人の公開中は入らない）を新しい順で、`coverPlaceId` は一覧と同じ決まり。
- [X] T051 [P] [US6] マイページの loader のテストに足す `test/db/profile-update.test.ts`: loader が `plans`（`{ id, name, coverPlaceId }[]`）を返す（data-model.md の 4）。今の期待「`{ name, favorites, maps }` だけを返す」（`toEqual` とキーの順）を `{ name, favorites, plans, maps }` に直す（番号・Google アカウントの ID を含まないことの確かめは残す）。名前の更新の action は変わらない。
- [X] T052 [P] [US6] マイページの E2E に足す `e2e/profile.spec.ts`（spec の US6）: 合成のユーザー1で、お気に入りの後に見出し「作成した旅程表」（`h2`）と自分の旅程表のカード（名前の無い旅程表は「名前なし」、載せている店の無い旅程表は代替の画像〈US6 の 3〉）、カードに「見る」だけで「編集」「削除」が無い、「戻る」が最後。新しい人では見出しだけ。英語の画面（Created Itineraries）。今の `favoriteCards`（`main` の中の `article` を全部数える）は旅程表のカードも数えてしまうので、お気に入りの見出しの節に絞る（お気に入りの節と旅程表の節を `section aria-labelledby` で分ける。T054）。

### Implementation for User Story 6

- [X] T053 [US6] `app/lib/favorites.server.ts` を、お気に入りの文と値の直し方を分けて書き出す形にし（`listProfileFavorites` の振る舞いは変えない）、`app/lib/plans.server.ts` に `listProfileLists` を作る（お気に入りの文と旅程表の文を1つの `batch()`。旅程表は data-model.md の `plans.user_id`〈自分だけ〉・`plans.created_at`〈新しい順〉のとおり）。T050 を通す。
- [X] T054 [US6] `app/routes/profile.tsx` の loader を `listProfileLists` にし、お気に入りの後・「戻る」の前に見出しと `PlanCard`（持ち主の操作なし、1〜3列）を出す（contracts/screens.md の「マイページ」）。お気に入りと旅程表を、それぞれ見出しを指す `section aria-labelledby` で分ける。訳語 `profiles.show.plan_list` を足す。T051・T052 を通す。

**Checkpoint**: マイページで自分の旅程表を見られる。

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: 文書・撮影・束の確かめ・レビュー・全部の検査。

- [X] T055 [P] `docs/architecture.md` を直す（plan.md の Constitution Check の Technology & Platform）: 2 節に `app/lib/plans/`・`plans.server.ts`・`plans-request.server.ts`、4 節に R10〜R19 の中身（方法・応答・画面の経路・`clientAction`）、14 節に旅程表の書く文（追加・外す・並べ替えの1文と持ち主の条件、削除の `batch()`）。変更の履歴に足す。
- [X] T056 [P] dnd-kit が旅程表の詳細の経路にだけ入ることを確かめる E2E `e2e/plans-bundle.spec.ts`（quickstart の 4、research.md R-15）: `/`・`/izakayas`・`/plans`・`/profile` で読み込んだ JavaScript の応答の本文に dnd-kit の印の文字（`DndLiveRegion`。束に残らなければ、dnd-kit の別の文字の値を選んで報告する。推測: 最小化の後も文字の値は残る）が無く、持ち主の `/plans/<番号>` では有る。あわせて、ビルドの出力（`build/client/assets/`）の dnd-kit の入ったファイルの gzip の大きさを記録し、research.md の R-15 に書く（Opus）。
- [X] T057 [P] 通しの流れの E2E `e2e/plan-journey.spec.ts`（SC-009、quickstart の 3）: 新しい人でログイン → 旅程表を作る → 居酒屋一覧から店を3つ足す → 詳細で並べ替える → 編集で公開にする → 「Xに投稿」のリンクの `href`。画面の案内（ボタンとリンク）だけで進める（URL を直接開かない）。
- [X] T058 [P] 他のオリジンからの書き込みの E2E `e2e/plans-csrf.spec.ts`（US2 の 8、SC-001、F3 の入口の CSRF）: `request` で、他のサイトの `Origin` を付けた POST `/plans`・PATCH と DELETE `/plans/<番号>`・POST `/izakaya_plans`・DELETE `/izakaya_plans/<番号>`・PATCH `/izakaya_plans/<番号>/reorder` が、どれも 403 で、D1 の行が変わらない（F3・F4 の E2E の形に倣う）。
- [X] T059 [P] `e2e/contrast.spec.ts` に旅程表一覧・作成（失敗の知らせ）・詳細（持ち主・載せていない店の印・並べ替えの失敗の知らせ）・居酒屋一覧のプルダウン・マイページの旅程表を足す（C-008 の 4.5:1。F4 の T057 に倣う）。画面の撮影を足す `e2e/screenshots.spec.ts`（`e2e/helpers/f5-screens.ts`。contracts/screens.md の「撮影」）。合成データと偽の Google で、ライト／ダーク × 日本語／英語。持ち主の画面は新しい人（旅程表を作ってから）と合成のユーザー1（読むだけ）で撮る。
- [X] T060 `pnpm db:reset` の後、`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots` で `specs/005-plans/screenshots/` に撮り、Opus が見て、崩れ・重なり・帰属の隠れ・部品の上の文字・実データの形が無いことを確かめる。
  - 2026-12-12: 68 枚（11 の状態）を Opus が見た。崩れ・重なり・部品の上の文字・実データの形は無かった。直したのは2つ: 旅程表のカードの「見る」「編集」の高さが「削除」（h-11）より低かった（`h-11 px-4` にそろえた）。マイページの PC 幅の撮影に旅程表の節が写っていなかった（見出しまでスクロールしてから撮る）。直した後に撮り直した。
- [X] T061 `specs/005-plans/quickstart.md` の 1〜6 を流し、食い違いがあれば文書か実装を直す。
  - 2026-12-12: 1・3・4 は T064 で流した。2 は `pnpm dev` で、未ログインの `/plans` に公開中の旅程表（合成データの3件）だけと「旅程表を作成(Googleログイン)」が出た。5 は T074、6 は T060。食い違いは1つ: 6 の `pnpm screenshots` だけでは保存先が F1 のディレクトリになる。`SCREENSHOTS_DIR` と `--grep @f5` を付ける形に直した。
- [X] T062 [P] STATUS・ROADMAP を写す（Sonnet、effort medium）。`docs/STATUS.md` の F5 の行と「今すぐできる」、`ROADMAP.md` の F5 の状態。
- [X] T063 Opus のサブエージェントに、コードの独立したレビューを頼む（認証・持ち主の確認〈すべての書く文〉・Cookie・ログに出す値・許可した項目だけを読むこと・並べ替えの失敗の扱い・dnd-kit の読み上げと入れ子・偽の Google の混入・写真の部品の作る時期）。指摘を直す（直したことを、この文書の最後に足す）。
- [X] T064 全部の検査を流す: `pnpm exec prisma generate`、`node scripts/check-migrations.ts`、`pnpm check:forbidden`、`pnpm typecheck`、`pnpm test`、`CLOUDFLARE_ENV=production pnpm build && node scripts/check-build-artifacts.ts`、`pnpm db:reset` と E2E の全部（`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e`）と `node scripts/check-build-artifacts.ts --expect-present`。ステージした差分に実データの形（`ChIJ|AIza|@gmail`）が無いことを確かめる。
  - 2026-12-12（3a87019。Node 26.14.0）: 全部通った。マイグレーションの検査 6 項目、Vitest 1775 件と 493 件、ビルドの出力の検査（本番用・E2E 用の両方）、E2E 587 件。
- [X] T065 （CI）Actions の「CI」を PR のブランチで手動で動かす（`check` と `e2e`）。流したコミットと結果を PR の本文に書く。
  - 2026-12-12: 3a87019 で実行 48950497748。`check`・`e2e`・`legacy-sql` の3つとも成功。PR の本文の A に書いた。
- [X] T066 `/speckit-converge` を Converged まで回す（残りの作業があれば tasks に足して実装する）。
  - 2026-12-12 の1回目: 残りが1件（FR-016 の一部。独立したレビューの中-1）。Phase 11 の T075 に足した。直し方は関門2で Nao が決める。T075 を済ませてから、もう一度回す。
  - 2026-12-12 の2回目（T075 の後。0b06615）: **Converged**（残りは無い）。
- [X] T067 （Nao）関門2: 下書きの PR で、画面の撮影と T013 の文案と T032・T074 の CPU の結果（と C-024）を見て承認し、PR を Ready にしてマージする。
  - 2026-12-12: Nao が関門2を承認し、PR #20 をマージした（`b80dfd8`）。承認には、画面の撮影、T013 の文案、PR の本文の D（実装の中で決めたこと。T075 で `UNSAFE_` の文脈を使ったことを含む）と E（お知らせ）を含む。決めてほしいこと3つは、マージの前にチャットで「おすすめどおりでok」（T075 は案 B、詳細の区切り「: 」と名前の無い旅程表の見分け方は今のまま）。

---

## Phase 10: マージの後（staging の確認）

**Purpose**: 実機と本物の Google で確かめる（quickstart の 7）。

- [X] T068 （Nao）「Deploy staging」を main で動かし（マイグレーションは無い）、quickstart の 7 の 2〜8 を確かめる（旧ユーザーの旅程表と「名前なし」、iPhone の Safari と Android の Chrome での長押しのドラッグとスクロールの区別と「上へ」「下へ」、X の投稿の画面、居酒屋一覧からの追加、本物の写真の部品と帰属、CPU 時間〈S-08。F4 の Phase 10 と一緒でよい〉、Places UI Kit の件数）。
- [X] T069 結果を `docs/staging-checks.md` の F5 に書く（件数と合否だけ。実データの値は書かない）。S-08 が不合格なら、Nao が「有料プランに入る」か「一覧の作りを変える」を決め、`docs/STATUS.md` の決定の記録に書く。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1（Setup）**: すぐ始められる。
- **Phase 2（Foundational）**: Phase 1 の後。すべてのユーザーストーリーを止める。
- **Phase 3〜8（ユーザーストーリー）**: Phase 2 の後。下の順に1つずつ（同じファイル〈`app/routes/plan.tsx`・`app/routes.ts`・`app/lib/plans.server.ts`・`test/db/plan-items.test.ts`・`test/plans-route.test.ts`〉を触るので並べない）。
- **Phase 9（Polish）**: すべてのユーザーストーリーの後。
- **Phase 10**: マージの後。

### User Story Dependencies

- **US1（P1）**: Phase 2 の後。ほかに依存しない。MVP。
- **US2（P1）**: US1 の後（足した先の詳細を見る。`plans.server.ts` を同じく触る）。
- **US3（P2）**: US1 の後（詳細の店のカードに入る）。E2E は店を足すのに US2 を使う。
- **US4（P2）**: US3 の後（`DeleteButton` を使う。`plan.tsx` に action を足す）。
- **US5（P2）**: US4 の後（編集で公開を切り替える）。
- **US6（P3）**: US1 の後（`PlanCard` を使う）。

### Within Each User Story

- テストを先に書き、実装の前に失敗することを確かめる（憲法 VI）。
- 決まり → D1 の文 → 経路 → 画面 → E2E の順。
- 各 Phase の終わりに、検査を流し、Opus が確かめてコミットする。

### Parallel Opportunities

- Phase 1: T001・T002 は別のファイル。
- Phase 2: テストの T003〜T007 は別のファイル。T010・T011 は T008・T009 と別のファイル（T012・T013 はテストの T005 の後、1つずつ）。
- 各ユーザーストーリーのテスト（[P]）は別のファイルで、同時に書ける（ただし T033 と T023、T043 と T014 は同じファイルなので、Phase の順に足す）。
- 実装は同じ画面のファイルを触るので、ユーザーストーリーは1つずつ進める（CLAUDE.md「作業の分担」: 同じファイルを触るものを並べて動かさない）。

---

## Parallel Example: User Story 1

```bash
# US1 のテストを同時に書く（別のファイル）:
Task: "旅程表の文の結合テスト test/db/plans.test.ts"
Task: "旅程表の経路のテスト test/plans-route.test.ts"
Task: "旅程表の E2E e2e/plans.spec.ts"

# US1 の部品を同時に作る（別のファイル）:
Task: "旅程表を作成(Googleログイン) app/components/login-button.tsx"
Task: "旅程表のカード app/components/plan-card.tsx"
Task: "作成と編集のフォーム app/components/plan-form.tsx"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1（Setup）と Phase 2（Foundational）を終える。
2. Phase 3（US1）を終え、旅程表の E2E で確かめる。
3. ここで止めて、画面を見られる（ただし、F5 のマージは全部のユーザーストーリーの後）。

### Incremental Delivery

1. Setup と Foundational → 土台がそろう。
2. US1 → 作成・一覧・詳細（MVP）。
3. US2 → 居酒屋一覧からの追加（ここで CPU を計る。T032。基準を超えたので、一覧の上に1つのプルダウンに作り直して計り直す。T070〜T074）。
4. US3 → 並べ替えと外す。US4 → 編集と削除。US5 → 公開と X。
5. US6 → マイページ。
6. Polish → 撮影・レビュー・関門2 → マージ → staging（Phase 10）。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- 実装は Sonnet（effort high）に、Phase を1つずつ渡す（Phase 1、Phase 2、US1、US2、…）。「（Nao）」「（CI）」のタスクと、Opus が自分でする T032・T074・T056 の記録・T060 の確かめ・T063 は渡さない。
- 依頼文に、対象のタスクの番号、読む文書（この tasks.md、plan.md、contracts、data-model.md、research.md の番号）、CLAUDE.md と憲法を守ること、テストを先に書いて失敗を確かめること、検査を流すこと、止めて報告する場合（tasks・契約・data-model に無い判断、依存の追加、CLI の引数・画面の文言・契約の変更、テストを飛ばさないと通らない）を書く。
- Opus は、検査を自分で流し、テストと要所（持ち主の確認〈すべての書く文〉・Cookie・ログ・許可した項目・並べ替えの失敗の扱い）を全部読み、ステージした差分に実データの形が無いことを確かめてからコミットする。

---

## Notes

- [P] のタスクは別のファイルで、終わっていないタスクに依存しない。
- [Story] のラベルは、タスクとユーザーストーリーの対応を示す。
- 各ユーザーストーリーは、単独で終えて確かめられる。
- 実装の前にテストが失敗することを確かめる。
- タスクか、まとまりごとにコミットする。
- どの Checkpoint でも止めて、そのストーリーを単独で確かめられる。

## 独立したレビューで直したこと

2026-12-08、設計に関わっていない Opus のサブエージェントが、この文書（直す前の T001〜T066）と今のコードを突き合わせてレビューした。指摘は高 5・中 9・低 18 で、全部を直した。直した後に番号を振り直したので、下の「直したこと」の番号は今の番号。

| ID | 指摘 | 直したこと |
| --- | --- | --- |
| H1 | 画面の訳語を Phase 2 で全部足すと、「使われていない訳語」のテスト（`test/i18n.test.ts`）が US6 まで通らない | T013 はフラッシュの訳語と文案だけにし、画面の訳語は使う Phase のタスク（T022・T031・T042・T047・T049・T054）で足す |
| H2 | 関数の訳語（`plans.show.position`・`moved`）が、辞書の型 `Shape` と `leafPaths` に合わない | 辞書は文字列のままにし、差し込み口（`{n}`・`{name}`）を `fillMessage`（`app/i18n/fill.ts`）で埋める。テスト T006・実装 T010 を足した（data-model.md の 5） |
| H3 | 経路の一覧のテストを Phase 1 で全部足すと、US4 まで通らない | 経路を足す Phase ごとに分けた（T015・T024・T034・T044） |
| H4 | 合成データに旅程表を足すと、`test/db/plan-deletion.test.ts` の番号の全体の比べ方が通らなくなる | T012 に、「消した旅程表が無く、残すはずの旅程表が有る」形に直すことを書いた |
| H5 | US1 の E2E が、US4 で作る「編集」「削除」を確かめている | T016 から外し、T045 に移した |
| M1 | 居酒屋一覧に `plans` を足すと、`batchSizes` の `[4]` と loader の値のキーの一覧と、`listIzakayas` の型の `Pick` が合わなくなる | T025・T028 に、3か所を直すことを書いた |
| M2 | マイページに旅程表を足すと、`test/db/profile-update.test.ts` の期待と `e2e/profile.spec.ts` の `favoriteCards` が合わなくなる | T051・T052 に書き、節を `section aria-labelledby` で分ける（T054） |
| M3 | 偽の Google の部品は作った回数しか数えないので、写真の部品の取り直しを数えられない | T037 で `MutationObserver` で部品の要素の付け直しを数え、本物の取り直しは staging で見る（quickstart の 7） |
| M4 | 並べ替えの経路のテストで、D1 の失敗を起こす偽の DB を渡せない | T035 で、一時的なトリガーの `RAISE(ABORT)` で起こす |
| M5 | 通しの流れ（SC-009）の E2E が無い | T057 を足した |
| M6 | 他のオリジンからの書き込み（403）の E2E が無い | T058 を足した |
| M7 | 詳細の `<head>`（FR-010）の確かめが無い | T048 に足した |
| M8 | `planDisplayName(name)` では訳した「名前なし」を返せない | `planDisplayName(name, untitledLabel)` にした（T003・data-model.md の 2） |
| M9 | `Alert` に `danger` の形が無い | フォームの失敗の知らせは F1 の `FlashMessage`（`type="danger"`）を `tabIndex={-1}` の枠で包む（T020・contracts/screens.md） |
| L1 | 「居酒屋を追加」が US5 にだけあり、US2 の終わりで導線を確かめられない | T031（US2）に移した |
| L2 | 並べ替えの説明が US3 と US5 の両方にある | T042（US3）だけにした |
| L3 | JavaScript を切った画面で削除が押せないこと（C-022）の E2E が無い | T045 に足した |
| L4 | 削除した旅程表を開くと 404（US4 の 7）の E2E が無い | T045 に足した |
| L5 | マイページで、載せている店が無い旅程表のカードが代替の画像になること（US6 の 3）が無い | T052 に足した |
| L6 | Playwright はダイアログを自動で取り消す | T037・T045 に `page.once("dialog", (d) => d.accept())` を書いた |
| L7 | `page.route` の型が single fetch の URL（`.data`）に合っていない | T037 に書いた |
| L8 | dnd-kit の既定の英語は、読み上げのほかに隠れた説明（`To pick up a draggable item`）もある | T037 で両方が無いことを確かめる |
| L9 | 並べ替えの 500 のログの出し方と、値が出ないことの確かめが無い | T040 に `buildDetaillessErrorLog`・`formatErrorLog`・`logError` を、T035 に `console.error` を見張る確かめを書いた |
| L10 | `readPlanForm` などの戻り値の型が決まっていない | T004 に型を書いた |
| L11 | JSON の `Content-Type` の付け足し（`; charset=utf-8`）を許すかが無い | T004 に許すと書いた |
| L12 | `return_to` は `encodeURIComponent` で符号化される | T015 に書いた |
| L13 | 追加の経路で「無い店」と「載せていない店」を分けても、画面と応答から見分けられない | 分けない（1つの文の 0 行で `not_found`）と決め、選んでいない・形が合わないの `validation` と分けた（T003 の `parseAddItem`・T024・data-model.md の 2） |
| L14 | 旅程表のカードの写真の代替の画像の名前 | F4 の `PlacePhoto` のまま（店の写真）と T019 に書いた |
| L15 | 「旅程表を作成(Googleログイン)」のアプリ内ブラウザの知らせの置き場所 | T018 に `placement="inline"` を書いた |
| L16 | 「今は見られない店」の印が読み上げの名前に入るか | 見出しの外に置き、ボタンの読み上げの名前に入れない（T021） |
| L17 | 追加と並べ替えを同時に出すテスト（SC-004）が無い | T033 に `Promise.all` のテストを足した |
| L18 | プルダウンの文を `listIzakayas` の中に書くと `izakaya-list.server.ts` が大きくなる（推測） | `ownPlanOptionsStatement` を `plans.server.ts` に置き、`batch()` に足す（T027・T028） |

### コードの独立したレビュー（T063、2026-12-12）

設計と実装に関わっていない Opus のサブエージェントが、`main` からの差分（`app/` と `workers/` を中心に）とテストを突き合わせた。高の指摘は無かった（持ち主の確かめ・他人のデータの見え方・ログ・D1 の決まりは契約どおり）。中 2・低 8・推測 1 のうち、直せるものは直し、Nao の判断が要るものは関門2（T067）で相談する。

| ID | 指摘 | 直したこと |
|----|------|------------|
| 中-1 | 詳細を開いてから最初の並べ替えで、経路の一覧（`/__manifest`）か並べ替えの経路のモジュールの読み込みが通信の失敗になると、元の順に戻す扱いの前に止まる | 直していない（Nao の判断）。使い捨ての E2E で確かめた: `/__manifest` の失敗では画面全体がエラーページ（500）に替わり、読み直すしかない。モジュールの失敗では React Router がページを1回読み直し、詳細は元の順で出る（知らせは出ず、押した操作が無かったことになる）。直し方の案は2つ: `react-router.config.ts` に `routeDiscovery: { mode: "initial" }` を足す、または持ち主の画面で並べ替えの経路を先に読んでおく。2026-12-12 の関門2で Nao が後者（案 B）に決めた。T075 で直す |
| 中-2 | 保存中に続けて動かしたときの失敗（1つ目の失敗・1つ目の成功の後の2つ目の失敗）を E2E が確かめていない | `e2e/plan-reorder.spec.ts` に2つ足した（1つ目の応答を Promise の門で止める `routeReorderByCount`）。1つ目が失敗すると、最初の順に戻り、2つ目は送られない。1つ目が成功し2つ目が失敗すると、1つ目の後の順に戻る |
| 低-3 | 保存に失敗して元の順に戻したとき、キーボードのフォーカスが外れうる | 最後に「上へ」「下へ」で動かしたボタンのキーを、応答を扱い終えるまで持ち、戻した後にそのボタンへフォーカスを戻す（`plan-item-list.tsx`）。ただし、フォーカスが外れている（body）か一覧の中にあるときだけ戻す（応答を待つ間に一覧の外へ移ったら奪わない。Opus が足した）。E2E を2つ（戻す・奪わない）。この Chromium では React がフォーカスを保つので、戻す方のテストは応答の前に `blur()` して外れた形を作る |
| 低-4 | 本物の写真の部品が closed の shadow root なら、中の帰属のリンクを長押ししてもドラッグが始まりうる（推測） | E2E の偽の部品では確かめられない。staging の実機の確認（quickstart の 7 の 3、T068）で見る。→ 2026-12-12 に staging で合格（長押ししてもドラッグは始まらない） |
| 低-5 | 保存中に別の旅程表の詳細へ移ると、古い応答が確定した順を書き換えうる | `plan.tsx` の `<PlanItemList>` に `key={plan.id}` |
| 低-6 | `PlacePhoto` の place_id が「ある → null → 同じもの」と替わると、空の枠のままになる | 代替の画像に替わったときに、作った記録（`createdFor`）を消す |
| 低-7 | 詳細の「公開: true」の区切り「: 」を直書きしている | 現行と同じ形なので変えていない。2026-12-12 の関門2で Nao が今のままと決めた |
| 低-8 | 同じ持ち主に名前の無い旅程表が複数あると、一覧のボタンの読み上げの名前と居酒屋一覧のプルダウンで見分けられない（旧データに2件ある。D-015） | 文言が要るので変えていない。2026-12-12 の関門2で Nao が今のままと決めた（持ち主が名前を付ければ見分けられる） |
| 低-9 | `app/i18n/ja.ts` に古いコメント（各カードのプルダウン、キーは後で足す） | 直した |
| 低-10 | `listProfileFavorites` がアプリから使われなくなった | テストでまとめた読み取りと比べるために残すことを、コメントに書いた |
| 推測-11 | 居酒屋一覧の「追加」を二度押すと、同じ店が2行入る | D-014（同じ店の重なりを許す）で壊れはしないので、変えていない。PR に書く |

## Phase 11: Convergence

2026-12-12 の converge（T066 の1回目）で見つけた残り。

- [X] T075 詳細を開いてから最初の並べ替えで、経路の一覧（`/__manifest`）か並べ替えの経路のモジュールの読み込みが通信の失敗になったときも、エラーページや読み直しにせず、元の順に戻して失敗の知らせを出す。直し方（`routeDiscovery: { mode: "initial" }` にするか、持ち主の詳細で並べ替えの経路を先に読んでおくか、今のままにして差分台帳に書くか）は関門2（T067）で Nao が決めてから実装し、E2E で、最初の操作の前に `/__manifest` と経路の JavaScript を失敗させて確かめる per FR-016（partial。T063 の中-1）
  - 2026-12-12: 関門2で Nao が案 B（持ち主の詳細で、画面が動き出した後に、並べ替えの経路の情報と JavaScript を先に読んでおく）に決めた。
  - 2026-12-12 に実装した（`app/components/plan-item-list.tsx`。作り方と、`PrefetchPageLinks` を使わない理由は research.md の R-06 の最後）。
    - 足した E2E は3つ（`e2e/plan-reorder.spec.ts`）。
      - 先読みの後に通信が切れても、最初の並べ替えでエラーページや読み直しにならず、元の順に戻して知らせを出す。
      - 持ち主の詳細で `GET …/reorder.data` の要求が出ない。
      - 持ち主でない人は、並べ替えの経路を読まない。
    - 検査: 全部通った（Vitest 1775 件と 493 件、本番用と E2E 用のビルドの出力の検査、E2E 590 件、並べ替えの spec を3回続けて 84 件）。
