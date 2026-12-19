---

description: "Task list for F13 居酒屋一覧のランダムな並び"
---

# Tasks: 居酒屋一覧のランダムな並び（F13）

**Input**: Design documents from `specs/013-izakaya-list-random/`

**Prerequisites**: plan.md, spec.md, research.md（S-01・S-02、R-01〜R-08）, quickstart.md

**Tests**: 憲法 VI と spec の FR-010 がテストを求めている。単体テストを実装の前に書き、失敗することを確かめてから実装する。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - plan の選択 S-01・S-02 を Nao が承認する。
> - `checklists/review.md` の 12 項目に Nao が印を付ける。
>
> **共通の決まり**
>
> - 依存を足さない。マイグレーションを足さない。必要が出たら止めて報告する。
> - push の前に、`pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm check:forbidden`・`pnpm typecheck`・`pnpm test`・`pnpm test:scripts`・`CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts` を流す。
> - E2E は Chromium のある環境でだけ流す。無ければ回避せず、GitHub Actions の CI に任せる（feat ブランチへの push と CI は、都度の確認は不要と Nao が許可済み）。
> - 関数の名前は、research.md と各タスクに書いた名前のとおりにする: `parseRandom`・`withRandom`・`withoutRandom`・`withoutListParams`（`app/lib/izakaya-search.ts`）、`seededShuffle`・`newListSeed`（`app/lib/seeded-shuffle.ts`）。
> - `random` は計測に送らない（許可リストに足さない）。ログに項目を足さない。
> - テストと撮影は合成データだけ。本文とコメントは日本語で、「表」と言わず「テーブル」と言う。
> - マージ済みの spec（`specs/004-izakaya/`・`specs/008-izakaya-list-more/` など）は直さない（flow-forward）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1〜US3)

## Phase 1: Setup

- [ ] T001 `.specify/feature.json` を `{"feature_directory":"specs/013-izakaya-list-random"}` にする（git 管理外）。

## Phase 2: Foundational（Blocking Prerequisites）

### テスト（先に書き、失敗することを確かめる）

- [ ] T002 [P] `test/seeded-shuffle.test.ts`（新しい。FR-001、R-01・R-02）: `seededShuffle(items, seed)` が、同じ種で同じ並び、元の配列を変えない、組と件数が変わらない（0件・1件も）、種を 1〜2000 で回すと25件の各店が先頭に出る回数がおおよそそろう（期待値 80 回の 0.5〜1.5 倍の内）。`newListSeed(random)` が 1〜999,999,999 の整数を返す（乱数の関数を渡して境の値を確かめる）。
- [ ] T003 [P] `test/izakaya-search.test.ts` に足す（FR-002・FR-004・FR-005、R-02・R-04）: `parseRandom`（`abc`・`0`・`-1`・`012`・空・10桁・複数で最後の値・無い）、`withRandom`（ほかのクエリの文字と順を保つ、`random` が複数あってもすべて置き換える、`shown` と並ぶ）、`withoutRandom`、`withoutListParams`（`shown` と `random` の両方を除く）、`izakayasHref` が種を付け、`shown` を付けない。
- [ ] T004 [P] `test/meta.test.ts` に、`?random=12345&shown=20&locale=ja` の canonical・og:url が `/izakayas?locale=ja` になる（FR-008）。`test/analytics-location.test.ts` に、`random` だけ違う2つの URL で `shouldSendPageView` が偽（FR-009）。
- [ ] T005 [P] `test/nearby.test.ts` に、距離が同じ2店は、渡す順によらず番号の小さい順（R-06）。

### 実装

- [ ] T006 `app/lib/seeded-shuffle.ts`（新しい）: `seededShuffle`（Fisher–Yates、`mulberry32` は `app/lib/oji/random.ts` から）と `newListSeed`。
- [ ] T007 `app/lib/izakaya-search.ts`: `parseRandom`・`withRandom`・`withoutRandom`・`withoutListParams`。`IzakayaQuery` に `seed: number | null` を足し、`izakayasHref` が `seed` があれば `random` を付ける（`locale` の前）。`parseIzakayaSearch` は `seed` を `parseRandom` で読む。
- [ ] T008 `app/lib/meta.ts` を `withoutListParams` に替える。`app/lib/nearby.ts` の同じ距離を番号の順にする（`T` に `id` を足す）。
- [ ] T009 T002〜T005 が通ることを確かめる。

**Checkpoint**: 純粋な関数がそろう。

## Phase 3: User Story 1 - 一覧を開くたびに、店の並びが変わる (Priority: P1) 🎯 MVP

**Goal**: loader が種で混ぜて返し、画面が URL に種を書き込む。

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [ ] T010 [US1] `test/izakayas-route.test.ts` に足す（FR-001・FR-002、S-01・S-02）: 種の付いた要求で、`seed` がその値になり、店の並びが「番号の順に並べて `seededShuffle`」と同じ。種の無い要求で、`seed` が 1〜999,999,999 の数。E2E の環境（`LIST_SEED_FOR_TEST`）があり、`APP_ENV` が `e2e` のときだけ、種の無い要求の `seed` がその値になる（`e2e` 以外の `APP_ENV` では使わない）。
- [ ] T011 [US1] `test/izakayas-page.test.tsx` に足す（FR-002、R-03）: URL に種が無い・形に合わないとき、動き出した後に `random=<seed>` を足した URL に置き換える（`replace`、ほかのクエリと `#` と `location.state` を保つ、loader を呼び直さない）。種が合っているときは移らない。

### Implementation for User Story 1

- [ ] T012 [US1] `app/lib/izakaya-list.server.ts`: 店の文を `ORDER BY id` にし（S-02）、`listIzakayas` が種を受けて `seededShuffle` で混ぜて返す。`IzakayaListData` に `seed` を足す。
- [ ] T013 [US1] `app/lib/env.server.ts` に `getListSeedForTest()`（`APP_ENV` が `e2e` で `LIST_SEED_FOR_TEST` があるときだけその数、ほかは null）。`wrangler.jsonc` の e2e の vars に `LIST_SEED_FOR_TEST`（例: `"20261219"`）を足し、`pnpm exec wrangler types` で型を作り直す。
- [ ] T014 [US1] `app/routes/izakayas.tsx` の loader: 種を読み、無ければ `getListSeedForTest() ?? newListSeed(cryptoRandom())` で決める。画面: R-03 の書き込み（`useEffect`）。
- [ ] T015 [US1] T010・T011 が通ることを確かめる。

## Phase 4: User Story 2 - 段階表示・戻る・条件の変更でも、店が重ならず抜けない (Priority: P1)

**Goal**: 一覧の中のリンク・フォーム・言語の切り替えに種を付ける。

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [ ] T016 [US2] `test/izakayas-page.test.tsx` に足す（FR-003〜FR-005、R-04）: サーバーの描画（URL に種が無い）でも、「次の10件を表示」の href・検索とタグと解除の href・店名検索のフォームの hidden に、loader の種が付く。近い10件と「頼んだ件数」の比べ方が、種の書き込みを条件の変更とみなさない。
- [ ] T017 [US2] `test/locale-link.test.tsx` に、一覧の経路の loader の値に `seed` があり、URL に有効な種が無いとき、JP / EN の href に `random=<seed>` が付く。一覧でない画面では付かない（FR-004）。

### Implementation for User Story 2

- [ ] T018 [US2] `app/routes/izakayas.tsx`: 種を付けた今のクエリ（`withRandom(location.search, seed)`）から「次の10件を表示」の href を作る。`izakayasHref` に `seed` を渡す。店名検索のフォームに `random` の hidden。`withoutShown` での比べ方を `withoutListParams` に替える。
- [ ] T019 [US2] `app/components/locale-link.tsx` の `LocaleSwitcher`: R-04 のとおり、一覧の loader の `seed` で種を足す。
- [ ] T020 [US2] T016・T017 が通ることを確かめる。

## Phase 5: User Story 3 と E2E（Priority: P1〜P2）

- [ ] T021 [US1][US2][US3] E2E `e2e/izakaya-list-random.spec.ts`（新しい。spec の US1〜US3、SC-001〜SC-004）: ヘッダーから開くと URL に `random=20261219` が入り `history.length` が増えない／種の付いた URL を2回開くと同じ並び（`seededShuffle` で作った期待の並び）／JavaScript を止めて「次の10件」を2回押し、出た25件が重なりも抜けも無い／詳細から「戻る」・読み直し・JP / EN で同じ並びと件数／タグで種が残り10件／canonical に `random` が無い／種だけの書き込みで page_view が増えない／近い10件と地図のピンが種によらない。スマホの幅とパソコンの幅、日本語と英語。
- [ ] T022 既にある E2E のうち、一覧の並びと URL に頼るもの（`e2e/izakaya-list-more.spec.ts`・`e2e/izakayas.spec.ts`・`e2e/head-and-analytics.spec.ts` など。`grep` で洗い出す）を、決まった種の並び（`seededShuffle(番号の順, 20261219)`）と `random` の付いた URL に合わせて直す。テストを飛ばさない。
- [ ] T023 `scripts/check-build-artifacts.ts` に、本番のビルドに `LIST_SEED_FOR_TEST` の値が入らないことを足す（S-01、CHK010）。

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T024 [P] `docs/architecture.md`: 4 節の URL の互換表（R05 に `random`）、10 節の計測（`random` は送らない）、版を上げる。
- [ ] T025 [P] `ROADMAP.md` と `docs/STATUS.md` の F13 の状態を写す。
- [ ] T026 画面の撮影（`@f13`。合成データ、決まった種、スマホとパソコンの幅 × 日本語と英語、最初の10件と押した後）。この環境に Chromium が無ければ、手で流す撮影のワークフロー「Screenshots」で撮る（Nao の承認を得てから）。
- [ ] T027 コードの独立したレビュー（Opus のサブエージェント）を受けて直す。
- [ ] T028 全部の検査と、`/speckit-converge`（Converged まで）。
- [ ] T029 （CI）GitHub Actions の CI（`check`・`e2e`・`legacy-sql`）が通る。
- [ ] T030 （Nao）関門2（撮影、PR の説明、CI の結果）。PR の作成とマージは Nao が頼んでから。

## Phase 7: マージの後（staging の確認）

- [ ] T031 （Nao）quickstart の 3 を staging で確かめ、`docs/staging-checks.md` に書く。

## Dependencies & Execution Order

- Phase 2 → Phase 3 → Phase 4 → Phase 5 → Phase 6 → Phase 7。
- T002〜T005 は別のファイルなので並べてよい。T018 と T014 は同じファイルなので、順に。

## Implementation Strategy

- MVP は Phase 3 まで（並びが変わる）。ただし Phase 4 が無いと JavaScript が無いときに重なりが出るので、関門2には Phase 5 まで入れる。
- 小さい機能なので、実装は Opus がまとめて行い、Phase ごとにコミットする（CLAUDE.md の作業の分担のうち、Sonnet への受け渡しは省く。レビューは独立したサブエージェント）。
