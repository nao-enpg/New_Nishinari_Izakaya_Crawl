---

description: "Task list for F6 営業時間と閉業"
---

# Tasks: 営業時間と閉業（F6）

**Input**: Design documents from `specs/006-opening-hours/`

**Prerequisites**: plan.md（S-01〜S-03。S-02 は P2）、spec.md、research.md（R-01〜R-10）、data-model.md、contracts/google.md、quickstart.md

**Tests**: 憲法 VI と spec の FR-013〜FR-015 がテストを求めている。実装の前に書いて失敗を確かめる。子の要素の組の単体テストは、モジュールが無いので失敗する。写真の部品のサーバーの描画の単体テストは、描画が今と同じなので Vitest では失敗せず、`variant` の属性が無いので `pnpm typecheck` で失敗する。US1・US2 の主な受け入れシナリオごとに E2E（偽の Google の部品。日本語と英語）を書く。E2E は、実装の前に失敗するもの（部品の種類・`placeElementKinds`・直下の子）と、実装の前後どちらでも通る守りの確かめ（代替の画像・自前の文字が無いこと・ブラウザの保存など）を、タスクごとに書き分けた。失敗を求めるのは前者だけ。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - **済み**:
>   - plan は、設計に関わっていないサブエージェントのレビュー（高 0・中 5・低 9）を受けて、全部を反映した（2026-12-12）。
>   - S-02 は、`poc/staging` の試作で Nao が **P2（A1）** を選んだ（2026-12-12）。文書を P2 に直した（直したところの再レビューは Nao の判断で飛ばした）。
>   - `checklists/review.md`（21 項目）を作った。
>   - `/speckit-analyze`（CRITICAL 0・HIGH 0。MEDIUM 2・LOW 1 を直した）。
>   - tasks の独立したレビュー（高 0・中 3・低 9）を受けて、全部を反映した（2026-12-12）。
>   - 下書きの PR #29 を開いた。Nao が S-01〜S-03 を承認し、チェックリストの 21 項目を全部 OK にした（2026-12-12。関門1を通った）。staging は main で出し直した。
>
> **共通の決まり**
>
> - 依存を足さない。D1・マイグレーション・Worker の入口と loader・ログは変えない（research.md R-09）。必要が出たら、止めて報告する。
> - 自前の文言（辞書のキー）を足さない（FR-012）。足す必要が出たら、止めて報告する。
> - 部品は `gmp-place-details-compact` と `gmp-place-details` だけ。Advanced 版を使わない（contracts/google.md）。
> - 作業環境の外でする作業（Nao の実機・staging・承認、CI の実行）は、説明の頭に「（Nao）」「（CI）」と書いた。そこで止まり、頼むことを Nao に伝える。
> - push の前に、次を流す（CLAUDE.md）。
>   - `pnpm exec prisma generate`
>   - `node scripts/check-migrations.ts`（F6 はマイグレーションを足さないので、今のまま通る）
>   - `pnpm check:forbidden`
>   - `pnpm typecheck`
>   - `pnpm test`
>   - `CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts`
> - E2E は、その Phase で足した・直した spec のファイルと、変えた部品・道具を使う spec のファイル（各タスクに書いた）を流す（例: `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e e2e/opening-hours.spec.ts`）。全部を流すのは T020。
>   - E2E の前に `pnpm db:reset` で手元の D1 を作り直す。
>   - E2E は合成のユーザー1（`LEGACY_GOOGLE_SUB`）のお気に入りと旅程表を変えない（読むだけ）。お気に入りや旅程表を作るテストは、`e2e/helpers/login.ts` の `uniqueGoogleSub(testInfo)` で、テストごとに新しい人としてログインして作る。
>   - E2E は Google の3つのホストへの要求を止め、起きたら失敗にする（F4 の contracts/google.md。今の E2E の作りのまま）。
> - テストとスクリーンショットは合成データだけを使う。実データの値（店名・place_id・API キー）は、コード・テスト・コミット・PR に書かない。
> - 関数・型・属性の名前は、data-model.md の 1 と contracts/google.md と、この文書の各タスクに書いた名前のとおりにする（Phase ごとに別のサブエージェントが作るため）。変える必要が出たら、止めて報告する。
> - 本文とコメントは日本語で書き、「表」と言わず「テーブル」と言う。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2)
- Include exact file paths in descriptions

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）。
  - 部品: `app/components/place-photo.tsx`、子の要素の組（純粋なデータと関数）: `app/lib/google/place-elements.ts`、偽の Google: `app/lib/google/maps-loader.e2e.ts`
  - 画面: `app/routes/izakaya.tsx`（詳細）。ほかの画面（`app/components/izakaya-card.tsx`・`plan-card.tsx`・`plan-item-card.tsx`）は変えない
- テストの置き場所:
  - workerd 上のテスト: `test/`（`test/place-elements.test.ts`、`test/place-photo.test.tsx`）
  - E2E: `e2e/`（共通の部品は `e2e/helpers/`）

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 関門1の決定を台帳に写し、作業の土台を確かめる

- [X] T001 （関門1の後）差分台帳と spec に、Nao が承認した S-01〜S-03 を写す。`docs/deviations.md` の A-001 の「（Places API、費用の上限つき）」を「Places UI Kit の詳しい版〈Place Details〉。詳細の写真の場所の部品を替え、写真・曜日ごとの営業時間・帰属を出す。営業中かどうかの子は入れない〈P2〉。費用の上限は新しく付けない」の趣旨に直す。C-003 の冒頭の「Places UI Kit（Place Details Compact 要素）」に、詳細の写真の場所は詳しい版（Place Details 要素）を使うことを書き足す。C-003 の (5) の「部品が出すのは、写真・営業中かどうか…・帰属だけにする（詳細ページは A-001 の1週間の営業時間も出す）」を、カードと詳細に分けて直す（カードは写真・営業中かどうか・帰属、詳細は写真・曜日ごとの営業時間・帰属で、営業中かどうかの子は入れない〈P2〉）。版と変更の履歴を上げる。`specs/006-opening-hours/spec.md` の Assumptions の「plan で比べて、関門1で Nao が承認」に、承認の日付を書き足す（plan の「Selections for Gate 1」の「台帳」の列）。
- [X] T002 作業の土台を確かめる: `.specify/feature.json` を `{"feature_directory":"specs/006-opening-hours"}` で作り（無ければ）、`pnpm install`、`pnpm exec prisma generate`、`pnpm db:reset`、`pnpm typecheck`、`pnpm test` が、変更の前に通ることを確かめる（quickstart の 1）。

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: 子の要素の組（純粋なデータ）と、偽の Google の部品と、撮影の道具。どれも画面の見た目を変えない。US1・US2 の両方が使う

**⚠️ CRITICAL**: この Phase が終わるまで、ユーザーストーリーの作業を始めない

- [X] T003 [P] 子の要素の組の単体テストを書く `test/place-elements.test.ts`（FR-013、research.md R-04、data-model.md の 1）。`placeElementSpec(variant: PlaceVariant): PlaceElementSpec` と `PLACE_CHILDREN_ALLOWED: Record<PlaceElementTag, readonly PlaceChildTag[]>` について:
  - `placeElementSpec("card")` は、`tag` が `gmp-place-details-compact`、`orientation` が `"vertical"`、`children` がちょうど `["gmp-place-media", "gmp-place-open-now-status", "gmp-place-attribution"]`（data-model.md の 1 の `PlaceElementSpec.tag`・`PlaceElementSpec.orientation`・`PlaceElementSpec.children`）。
  - `placeElementSpec("detail")` は、`tag` が `gmp-place-details`、`orientation` が無い、`children` がちょうど `["gmp-place-media", "gmp-place-opening-hours", "gmp-place-attribution"]`（`gmp-place-open-now-status` が無い。P2）。
  - どの組の子にも `gmp-place-name`・`gmp-place-rating`・`gmp-place-type`・`gmp-place-price` が無い（文字列として、型の外の値も含めて調べる）。どの組にも `gmp-place-attribution` がある。
  - `gmp-place-opening-hours` は `detail` の組にだけある。
  - どの組の子も、`PLACE_CHILDREN_ALLOWED[spec.tag]` に入っている（`PLACE_CHILDREN_ALLOWED["gmp-place-details-compact"]` に `gmp-place-opening-hours` が無い）。
  - 実装の前に、モジュールが無いために失敗することを確かめる。
- [X] T004 子の要素の組を作る `app/lib/google/place-elements.ts`（T003 を通す）。data-model.md の 1 の型（`PlaceChildTag`・`PlaceElementTag`・`PlaceElementSpec`・`PlaceVariant`）をそのまま export し、`PLACE_CHILDREN_ALLOWED`（Compact: media・open-now-status・attribution、詳しい版: その3つと opening-hours。F6 で使う子だけ）と `placeElementSpec(variant)` を置く。DOM に触らない（workerd のテストで読める純粋なデータ）。冒頭のコメントに、入れてはならない子と、その根拠（C-003 の (5)・F4 の S-03・S-04）を書く。
- [X] T005 偽の Google の部品を変える `app/lib/google/maps-loader.e2e.ts`（contracts/google.md の「E2E の差し替え」、research.md R-05）:
  - `gmp-place-details` の偽の要素を足す。偽の Compact と同じ作り（子を足してから入れる形でも読めるよう1回遅らせる、子を消さない、`photo-error` で `gmp-error`、ほかは `gmp-load`）。箱の印は `data-testid="e2e-place-details"`（Compact は今の `e2e-place-photo` のまま）。
  - 箱の文字は、place_id と、部品の直下の子の名前（`gmp-place-` を除いた名前。`gmp-place-details-place-request` は除く）を「・」でつないだもの（撮影で子の組が見えるように。Compact の箱も同じにする）。
  - 子の要素の名前に `gmp-place-opening-hours` を足して登録する（評価・種類・価格帯の登録は残してよい）。
  - `window.__e2eGoogle.placeElements` は、作った UI Kit の部品すべて（Compact と詳しい版）の place_id を作った順に並べたものにする。種類の記録 `placeElementKinds: { tag: "gmp-place-details-compact" | "gmp-place-details"; placeId: string }[]` を足す（作った順）。`E2eGoogleRecord` の型と `createRecord()` も直す。
  - 今の E2E（写真の部品か偽の記録 `window.__e2eGoogle` を使う `e2e/izakayas.spec.ts`・`e2e/izakaya-detail.spec.ts`・`e2e/plan-reorder.spec.ts`・`e2e/favorites.spec.ts`・`e2e/profile.spec.ts`・`e2e/plans.spec.ts`・`e2e/contrast.spec.ts`・`e2e/nearby.spec.ts`・`e2e/map.spec.ts`）が通ることを確かめる（この時点では画面は F4・F5 のまま）。
- [X] T006 [P] 撮影の道具を直す `e2e/helpers/f4-screens.ts` の `settlePhotos`（contracts/google.md、research.md R-05）: 偽の箱の数え方を、写真の枠（`[data-testid="place-photo"]`）の中の `[data-testid="e2e-place-photo"], [data-testid="e2e-place-details"]` の数が、`[data-testid="place-photo"][data-place-id]` の数と同じになるのを待つ形にする。`pnpm screenshots --grep @f4` の詳細の場面（`detail`）と、`settlePhotos` を使う `e2e/contrast.spec.ts` が、この時点で通ることを確かめる（撮影の保存先は scratchpad。撮った画像はコミットしない）。

**Checkpoint**: 子の組の単体テストが通り、偽の部品が詳しい版を持ち、今の E2E と F4 の撮影が通る

---

## Phase 3: User Story 1 - 店の詳細で、曜日ごとの営業時間と閉業を知る (Priority: P1) 🎯 MVP

**Goal**: 居酒屋の詳細の写真の場所の部品を詳しい版（`gmp-place-details`）に替え、写真・曜日ごとの営業時間・帰属を出す（P2）

**Independent Test**: E2E（偽の部品）で、詳細を開くと写真の場所に `gmp-place-details` が1つでき、直下の子が `gmp-place-details-place-request`・`gmp-place-media`・`gmp-place-opening-hours`・`gmp-place-attribution` だけであること、失敗のときは代替の画像になり、ほかの部分が出ることを、日本語と英語で確かめる

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T007 [P] [US1] 写真の部品のサーバーの描画の単体テストを足す `test/place-photo.test.tsx`（contracts/google.md の「写真の部品」）: `variant="detail"` を渡しても、設定が無ければ今と同じ代替の画像（リンクにしない）、設定があれば最小 180px の空の枠だけで、キーと `gmp-` で始まる要素を出さない。`variant` を省いたときは今のテストのまま。描画は `card` と同じなので Vitest だけでは失敗しない。実装の前に、`variant` の属性が無いために `pnpm typecheck` が失敗することを確かめる。
- [X] T008 [P] [US1] E2E を書く `e2e/opening-hours.spec.ts` の「詳細」の describe（spec の US1 の1〜6、US2 の4、FR-001〜FR-008〈FR-002 の詳細の側〉、FR-014、SC-003・SC-005）。店は、合成データの載せている店で紹介文のある店（`e2e/helpers/f4-screens.ts` の `WITH_DESCRIPTION_ID`）。日本語と英語の両方。
  - **実装の前に失敗するもの**（詳細がまだ Compact なので）:
    - 写真の場所（`[data-testid="place-photo"]`）の中に `gmp-place-details` が1つ、`gmp-place-details-compact` が0。`window.__e2eGoogle.placeElementKinds` が `[{ tag: "gmp-place-details", placeId }]`。
    - 部品の直下の子のうち、名前が `gmp-` で始まるもの（偽の箱は除く）が、ちょうど `gmp-place-details-place-request`・`gmp-place-media`・`gmp-place-opening-hours`・`gmp-place-attribution`（`gmp-place-open-now-status`・`gmp-place-rating`・`gmp-place-type`・`gmp-place-price`・`gmp-place-name` が無い）。
    - 英語の画面で言語を日本語に切り替えると（`e2e/helpers/login.ts` の `reloadedBy` で読み込み直しを待つ）、読み込み直したページで `gmp-place-details` がまた1つ作られる（US1 の6）。部品に渡る言語そのものは、`buildMapsScriptUrl` の単体テスト（F4）に任せる。→ コードのレビュー（T019 の L3）で、偽の読み込み口が受けた言語（`loadLocales`）を記録し、読み直したページで切り替えた後の言語だけであることも確かめる形にした。
  - **実装の前後どちらでも通る守りの確かめ**（失敗を求めない）:
    - `gmp-place-media` に `lightbox-preferred` が無い。部品が `<a>` の中に無い。
    - 写真の場所の中に、自前の枠の div 1つと、`gmp-` で始まる要素とその子孫と、偽の箱（`e2e-place-details` か `e2e-place-photo`）とその中身のほかに要素が無く、文字は偽の箱の中にだけある（US1 の3・4。FR-003・FR-004）。
    - `e2e.google=photo-error` と `fail` のとき、写真の場所が代替の画像（`role="img"`、リンクにしない）になり、店名・タグ・3つのボタン・紹介文が出て、失敗の知らせが無い（本文の `main` の中の `role="alert"` と `role="status"` が0。`e2e/izakayas.spec.ts` に倣う。ヘッダーの下の案内の場所は `main` の外）（US1 の5。FR-005、SC-003）。
    - 部品ができた後、`localStorage`・`sessionStorage` のキーが、`e2e.` で始まるものだけ（SC-005）。最初に開いたページで、移動や読み込み直しの前に確かめる（`ScrollRestoration` が、ページを離れるときに `sessionStorage` に `react-router-scroll-positions` を書くため）。
- [X] T009 [P] [US1] 既にある E2E を直す `e2e/izakaya-detail.spec.ts` の「写真の部品は、画面に入ると作られ、<a> の中に入らない。代替の画像は出さない」（contracts/google.md の「直す既存の E2E」）: `placeElements` が1件のまま、`gmp-place-details` が1つで `gmp-place-details-compact` が0、`a gmp-place-details` が0。ほかの確かめ（`gmp-place-name` が0、`lightbox-preferred` が0、代替の画像が0）はそのまま。実装の前に失敗することを確かめる。

### Implementation for User Story 1

- [X] T010 [US1] 写真の部品に組の名前を足す `app/components/place-photo.tsx`（T007 を通す。contracts/google.md の「写真の部品」）: 属性 `variant?: PlaceVariant`（省けば `"card"`）を足す。`variant === "detail"` のときは、要素を `placeElementSpec("detail")` から作る（`tag` の要素、`orientation` があるときだけ付ける、先頭に `gmp-place-details-place-request`、続けて `children` の順）。**`"card"` のときは、この Phase では今の F4 の子（`CHILD_TAGS`）のまま**（US2 で替える。コメントにそう書く）。画面に入ったときに1回だけ作る・`gmp-error` と読み込みの失敗で代替の画像・効果の依存（`browserKey`・`failed`・`locale`・`placeId`）は今のまま（`variant` も依存に足す）。作る時期の処理（IntersectionObserver・`createdFor`）は `variant` で分けない（分けるのは、作る要素の名前と子だけ）。冒頭のコメントを F6 の決まりに直す。
  - （Opus の補足、2026-12-12）実装の中で、リンクにしない代替の画像（詳細など）では、`gmp-error` の後も失敗した部品の要素が代替の画像の中に残ることが分かった（F4 から。枠と代替の画像が同じ `div` で、React が使い回すため）。T008 の `photo-error` の確かめに「写真の場所に部品の要素と偽の箱が残らない」を足し、直す前に失敗する（日英 2 件）ことを確かめてから、枠と代替の画像の `key` を分けて直した（FR-005。contracts/google.md の「写真の部品」に書いた）。同じ不具合は、リンクにしない代替の画像の F5 の旅程表のカードにもあり、この直しで一緒に直った（T019 の L2 で守りの E2E を足した）。
- [X] T011 [US1] 詳細で詳しい版を使う `app/routes/izakaya.tsx`: `<PlacePhoto key={shop.placeId} placeId={shop.placeId} maps={maps} variant="detail" />`。冒頭のコメントに、写真の場所の部品が詳しい版で営業時間を出すこと（F6 の S-02）を足す。T008・T009 と、`e2e/izakaya-detail.spec.ts` の残り（`fail`・`photo-error` など）と、詳細を撮る `e2e/contrast.spec.ts` を通す。

**Checkpoint**: 詳細の E2E（日英）が通る。カードの画面はまだ F4 のまま

---

## Phase 4: User Story 2 - 写真の部品に、評価・種類・価格帯を出さない (Priority: P2)

**Goal**: 詳細以外の5つの画面のカードの部品を、写真・営業中かどうか・帰属だけにする（C-003 の (5)）

**Independent Test**: E2E（偽の部品）で、居酒屋一覧・マイページのお気に入り・旅程表一覧・旅程表の詳細・マイページの旅程表を開き、カードの部品の直下の子が写真・営業中かどうか・帰属だけで、評価・種類・価格帯・店名・営業時間が無いことを、日本語と英語で確かめる

### Tests for User Story 2 ⚠️

- [X] T012 [US2] E2E を書く `e2e/opening-hours.spec.ts` の「カード」の describe（spec の US2 の1〜3・5、US1 の3〈カードの側〉、FR-002〈カードの側〉・FR-009・FR-010、SC-002）。日本語と英語の両方。
  - 画面は、`e2e/helpers/f4-screens.ts` の `openF4State` の `"list"`（居酒屋一覧。未ログイン）と `"profile-favorites"`（マイページのお気に入り）、`e2e/helpers/f5-screens.ts` の `openF5State` の `"plans-list"`（旅程表一覧）・`"plan-show-owner"`（旅程表の詳細。新しい人で作る）・`"profile-plans"`（マイページの旅程表）を使い回す。どれも `settlePhotos` で画面の中の写真の部品をすべて作らせ、合成のユーザー1は読むだけ（共通の決まり）。足りないときに、要求を直に送って行を作るなら、`e2e/helpers/f5-screens.ts`・`e2e/favorites.spec.ts` の作り方に倣う（Playwright の要求の POST には `Origin` の見出しが要る）。
  - カードの描画はログインによらない（どの画面も、同じ `PlacePhoto` を `variant` を省いて使う）ので、居酒屋一覧はログインした状態では確かめない。
  - **実装の前に失敗するもの**（カードにまだ評価・種類・価格帯があるので）:
    - どの部品も `gmp-place-details-compact` で、直下の子のうち名前が `gmp-` で始まるもの（偽の箱は除く）が、ちょうど `gmp-place-details-place-request`・`gmp-place-media`・`gmp-place-open-now-status`・`gmp-place-attribution`。
  - **実装の前後どちらでも通る守りの確かめ**（失敗を求めない）:
    - どの画面にも `gmp-place-details` と `gmp-place-opening-hours` が無い（FR-010）。
    - `placeElementKinds` の `tag` がすべて `gmp-place-details-compact`。
    - どの写真の場所の中にも、自前の枠の div 1つと、`gmp-` で始まる要素とその子孫と、偽の箱とその中身のほかに要素が無く、文字は偽の箱の中にだけある（US1 の3〈カードの側〉。閉業のための自前の表示を足さない）。

### Implementation for User Story 2

- [X] T013 [US2] カードも子の組から作る `app/components/place-photo.tsx`（T012 を通す）: `"card"` のときも `placeElementSpec("card")` から要素を作り、F4 の `CHILD_TAGS` を消す（作る処理は `variant` によらず1つにする）。冒頭のコメントの「評価・種類・価格帯」を外す。`app/components/izakaya-card.tsx`・`plan-card.tsx`・`plan-item-card.tsx` は変えない（`variant` を省いて `"card"`）。`e2e/izakayas.spec.ts`・`e2e/plan-reorder.spec.ts`・`e2e/favorites.spec.ts`・`e2e/profile.spec.ts`・`e2e/plans.spec.ts`・`e2e/contrast.spec.ts` が通ることを確かめる（スクロールの前に作る部品の数〈スマホ 4・パソコン 12 以下〉も今のまま。FR-015）。

**Checkpoint**: 6つの画面の E2E（日英）が通る

---

## Phase 5: Polish & Cross-Cutting Concerns

**Purpose**: 撮影、設計の文書、レビュー、検査、関門2

- [X] T014 [P] F6 の撮影を足す `e2e/screenshots.spec.ts`（quickstart の 5）: `@f6` の場面として、居酒屋一覧・居酒屋の詳細（紹介文あり）・マイページ（お気に入りと旅程表）・旅程表一覧・旅程表の詳細を、スマホ（全部）とパソコン（一覧と詳細）で、ライト／ダーク × 日本語／英語で撮る。状態は `openF4State`・`openF5State`（`e2e/helpers/f4-screens.ts`・`f5-screens.ts`）を使い回す。足りなければ `e2e/helpers/f6-screens.ts` を足す。冒頭のコメントに、F6 の撮り方（`SCREENSHOTS_DIR=specs/006-opening-hours/screenshots … pnpm screenshots --grep @f6`）を足し、F1 の撮り方の除外を `--grep-invert "@f3|@f4|@f5|@f6"` に直す。
- [X] T015 `pnpm db:reset` の後、`SCREENSHOTS_DIR=specs/006-opening-hours/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f6` で撮り、Opus が見て、崩れ・重なり・帰属の隠れ・部品の上の文字・実データの形が無いことと、偽の箱の子の名前に評価・種類・価格帯が無く、詳細だけに営業時間があることを確かめる。`--grep @f4` も通ることを確かめる（画像は撮り直さない。保存先は scratchpad）。
  - （2026-12-12）32 枚（スマホ 24・パソコン 8）を撮った。Opus が見て、崩れ・重なり・部品の上の文字・実データの形が無く、偽の箱の子の名前が、詳細は `media・opening-hours・attribution`、カードは `media・open-now-status・attribution`（評価・種類・価格帯が無い）であることを確かめた。`--grep @f4` の 56 件も通った（画像は撮り直していない）。
- [X] T016 [P] 設計の文書を写す `docs/architecture.md`（research.md R-10）: 2 節（`app/lib/google/` の行に `place-elements.ts`〈画面ごとの子の組〉を足す）、1 節（Places UI Kit の詳しい版〈Place Details〉を詳細の写真の場所で使う。pre-GA のまま。Advanced 版は使わない）、5 節（写真の部品の子の組〈カードは写真・営業中かどうか・帰属、詳細は写真・曜日ごとの営業時間・帰属〉と `app/lib/google/place-elements.ts`、失敗の扱い）、11 節（偽の部品の `gmp-place-details`・`gmp-place-opening-hours`、`placeElements` の意味と `placeElementKinds`、箱の文字）。版を 0.7 に上げ、変更の履歴に1行足す。
- [X] T017 `specs/006-opening-hours/quickstart.md` の 1〜5 を流し、食い違いがあれば文書か実装を直す。
  - （2026-12-12）1（検査）・3（E2E。Phase ごと）・4（本番のビルドの検査）・5（撮影）は、上のとおり通った。2 は `pnpm dev` で、一覧・詳細（日英）が 200 で、キーが無いのでサーバーの描画に `gmp-` の要素が無いことを確かめた。食い違いは無かった。
- [X] T018 [P] STATUS・ROADMAP を写す（Sonnet、effort medium）: `docs/STATUS.md` の P4 の行の F6 と「今すぐできる」、`ROADMAP.md` の F6 の行（「取り方は F6 の plan で比べる」を、決まった方式に）。
- [X] T019 Opus のサブエージェントに、コードの独立したレビューを頼む（写真の部品の作る時期と回数〈課金〉と、作る時期の処理を `variant` で分けていないこと、子の組と F4 の決まり〈店名・リンク・拡大・重ねない〉、帰属、偽の Google の混入〈staging・本番のビルド〉、ブラウザの保存、ログに出す値、テストが実装の前に失敗したこと）。指摘を直す（直したことを、この文書の最後に足す）。
  - （2026-12-12）レビューの結果は高 0・中 0・低 5。全部を直した。
    - L1: `e2e/opening-hours.spec.ts` の photo-error・fail の確かめに、タグが出ることを足した。
    - L2: key を分けた直しは、F5 の旅程表のカード（`plan-card.tsx`・`plan-item-card.tsx`。代替の画像をリンクにしない）にも効いていた。旅程表一覧の photo-error で、カードの写真の場所に部品の要素と偽の箱が残らない守りの E2E（日英）を足した。key を外すと失敗する（3件残る）ことを確かめた。契約と T010 の補足にも書いた。
    - L3: 偽の読み込み口が受けた言語を `window.__e2eGoogle.loadLocales` に記録し、言語の切り替えの E2E で、読み直したページの言語が切り替えた後の言語だけであることを確かめる（契約の「E2E の差し替え」に足した）。
    - L4: 作った後に `variant` が変わっても作り直さないこと（どの画面も決まった値を渡す）を、`place-photo.tsx` のコメントに書いた。
    - L5: `place-elements.ts` の組を `Object.freeze` で凍らせた。
    - 確かめて問題が無かった観点: 作る時期と回数（`variant` で分けていない。key の直しで課金は増えない）、子の組と F4 の決まり、帰属、偽の Google がビルドに入らないこと（alias は e2e だけ。`place-elements` は型だけ読む）、保存とログ、テストが実装の前に失敗すること（各コミットの直前のコードで確かめた）、守りの確かめが空振りしないこと。
- [X] T020 全部の検査を流す: `pnpm exec prisma generate`、`node scripts/check-migrations.ts`、`pnpm check:forbidden`、`pnpm typecheck`、`pnpm test`、`CLOUDFLARE_ENV=production pnpm build && node scripts/check-build-artifacts.ts`、`pnpm db:reset` と E2E の全部（`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e`）と `node scripts/check-build-artifacts.ts --expect-present`。ステージした差分に実データの形（`ChIJ|AIza|@gmail`）が無いことを確かめる。
  - （2026-12-12）最後のコード（d577bc2）で全部が通った（Node 26.14.0）。`pnpm test` は Workers 上 1,788 件・Node 上 493 件、E2E は 638 件。本番のビルドに目印の値・偽の Google・`__e2e/login` が無く（81 個のファイル）、E2E のビルドにはあった。実データの形は、コミットごとに差分に無いことを確かめた。
- [X] T021 （CI）Actions の「CI」を PR のブランチで手動で動かす（`check` と `e2e`）。流したコミットと結果を PR の本文に書く。
  - （2026-12-12）d577bc2 で実行 48985113905。`check`・`e2e`（638 件）・`legacy-sql` の3つとも成功。PR #29 の本文の A に書いた。
- [X] T022 `/speckit-converge` を Converged まで回す（残りの作業があれば tasks に足して実装する）。
  - （2026-12-12）1回目で Converged（FR 15・SC 5・受け入れシナリオ 11・Edge Cases 8・plan の決定・憲法 I〜VI を確かめ、残りの作業は無かった。SC-001 と本物の営業時間の出方は、マージの後の staging〈T024〉）。
- [X] T023 （Nao）関門2: 下書きの PR で、画面の撮影と CI の結果を見て承認し、PR を Ready にしてマージする。
  - 2026-12-12: Nao が関門2を承認し、PR #29 をマージした（`1c23c15`）。承認には、画面の撮影（32 枚）、PR の本文の D（実装の中で決めたこと。写真の部品が表示できなかったときに、失敗した部品の要素が代替の画像の中に残る F4・F5 からの不具合を、枠と代替の画像の `key` を分けて直したこと）と E（お知らせ。Issue #30 より先にマージすること）を含む。

---

## Phase 6: マージの後（staging の確認）

- [x] T024 （Nao）「Deploy staging」を main で動かし（マイグレーションは無い）、quickstart の 6 の 2〜5 を確かめる（詳細の本物の曜日ごとの営業時間〈日英〉と、拡大しない・帰属が見える・上に文字が重ならないこと、6つの画面に評価・種類・価格帯と店名が出ないこと、詳細の営業時間の部品が営業中かどうかを出すかと、閉業・情報が無い店で部品が出すもの〈記録だけ〉、Places UI Kit の件数）。
  - （2026-12-12）Nao が「Deploy staging」を main（`1c23c15`。run 48986510077）で動かした。2〜4 は合格（Nao）。5（Places UI Kit の件数）は、数日分か月末に見る。
- [x] T025 結果を `docs/staging-checks.md` の F6 に書く（合否と記録だけ。実データの値は書かない）。`specs/006-opening-hours/tasks.md` の T024・T025 に印を付ける。
  - （2026-12-12）2〜4 の結果を `docs/staging-checks.md` の F6 に書いた。5 の結果をもらったら書き足し、T024 とこのタスクに印を付ける。
  - （2026-12-14）5 も合格（P5 の中で Nao が見た）。T024 とこのタスクに印を付けた。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1（Setup）**: T001 は関門1の承認の後。T002 はすぐ始められる。
- **Phase 2（Foundational）**: Phase 1 の後。すべてのユーザーストーリーを止める。
- **Phase 3（US1）**: Phase 2 の後。
- **Phase 4（US2）**: US1 の後（同じ `app/components/place-photo.tsx` と `e2e/opening-hours.spec.ts` を触るので並べない）。
- **Phase 5（Polish）**: すべてのユーザーストーリーの後。
- **Phase 6**: マージの後。

### User Story Dependencies

- **US1（P1）**: Phase 2 の後。ほかに依存しない。MVP。
- **US2（P2）**: 部品の作りは US1 に依存しない（`placeElementSpec("card")` を使うだけ）が、同じファイルを触るので US1 の後に進める。

### Within Each User Story

- テストを先に書き、実装の前に失敗することを確かめる（憲法 VI）。
- 子の組（データ） → 写真の部品 → 画面 → E2E の順。
- 各 Phase の終わりに、検査を流し、Opus が確かめてコミットする。

### Parallel Opportunities

- Phase 2: T003 と T006 は別のファイル。T005 は T003・T004 と別のファイル。
- Phase 3: テストの T007・T008 は別のファイル（T009 は既にある別のファイル）。
- Phase 5: T014・T016・T018 は別のファイル。
- 実装は同じ部品のファイルを触るので、ユーザーストーリーは1つずつ進める（CLAUDE.md「作業の分担」: 同じファイルを触るものを並べて動かさない）。

---

## Parallel Example: User Story 1

```bash
# US1 のテストを同時に書く（別のファイル）:
Task: "写真の部品のサーバーの描画の単体テスト test/place-photo.test.tsx"
Task: "詳細の E2E e2e/opening-hours.spec.ts の「詳細」"
Task: "既にある詳細の E2E を直す e2e/izakaya-detail.spec.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1（T002）と Phase 2（Foundational）を終える。
2. Phase 3（US1）を終え、詳細の E2E で確かめる。
3. ここで止めて、詳細の画面を見られる（ただし、F6 のマージは US2 の後）。

### Incremental Delivery

1. Setup と Foundational → 子の組と偽の部品がそろう（画面は変わらない）。
2. US1 → 詳細に曜日ごとの営業時間（MVP）。
3. US2 → カードから評価・種類・価格帯を外す。
4. Polish → 撮影・設計の文書・レビュー・関門2 → マージ → staging（Phase 6）。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- 実装は Sonnet（effort high）に、Phase を1つずつ渡す（Phase 1 の T002 と Phase 2、US1、US2、Polish の T014・T016）。T018 は Sonnet（effort medium）。「（Nao）」「（CI）」のタスクと、Opus が自分でする T001・T015 の確かめ・T017・T019・T020・T022 は渡さない。
- 依頼文に、対象のタスクの番号、読む文書（この tasks.md、plan.md、contracts/google.md、data-model.md、research.md の番号）、CLAUDE.md と憲法を守ること、テストを先に書いて失敗を確かめること、検査を流すこと、止めて報告する場合（tasks・契約・data-model に無い判断、依存の追加、画面の文言・契約の変更、テストを飛ばさないと通らない）を書く。
- Opus は、検査を自分で流し、テストと要所（写真の部品の作る時期と回数、子の組、帰属、偽の Google がビルドに入らないこと）を全部読み、ステージした差分に実データの形が無いことを確かめてからコミットする。

---

## Notes

- [P] のタスクは別のファイルで、終わっていないタスクに依存しない。
- [Story] のラベルは、タスクとユーザーストーリーの対応を示す。
- 各ユーザーストーリーは、単独で終えて確かめられる。
- 実装の前にテストが失敗することを確かめる。
- タスクか、まとまりごとにコミットする。
- どの Checkpoint でも止めて、そのストーリーを単独で確かめられる。
