---

description: "Task list for F17 旅程表の詳細の店のカードを写真なしにする"
---

# Tasks: 旅程表の詳細の店のカードを写真なしにする（F17）

**Input**: Design documents from `specs/017-plan-card-plain/`

**Prerequisites**: plan.md, spec.md, research.md（S-01・S-02、R-01〜R-06）, quickstart.md

**Tests**: 憲法 VI と spec の FR-006 がテストを求めている。E2E を実装の前に書き、失敗することを確かめてから実装する（判断の処理は無いので、単体テストは足さない。research.md の R-04）。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - 設計に関わっていないサブエージェントのレビューを反映する。
> - `/speckit-analyze` の観点で照らし、CRITICAL と HIGH が無い。
> - plan の選択 S-01・S-02 を Nao が承認する。
> - `checklists/review.md` の 8 項目に Nao が印を付ける。
>
> **共通の決まり**
>
> - 依存を足さない・外さない。マイグレーションを足さない。必要が出たら止めて報告する。
> - push の前に、`pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm check:forbidden`・`pnpm typecheck`・`pnpm test`・`pnpm test:scripts`・`CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts` を流す。
> - E2E は Chromium のある環境でだけ流す。無ければ回避せず、GitHub Actions の CI に任せる（feat ブランチへの push と CI は、都度の確認は不要と Nao が許可済み）。
> - `place-photo.tsx`・`app/lib/google/` と、旅程表の一覧・マイページ・居酒屋の画面の写真は変えない。
> - テストと撮影は合成データだけ。本文とコメントは日本語で、「表」と言わず「テーブル」と言う。
> - マージ済みの spec（`specs/005-plans/`・`specs/009-design-refresh/` など）は直さない（flow-forward）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1〜US3)

## Phase 1: Setup

- [ ] T001 `.specify/feature.json` を `{"feature_directory":"specs/017-plan-card-plain"}` にする（git 管理外）。

## Phase 2: Foundational（Blocking Prerequisites）

無し（共通の土台は F5 のまま。テーブル・文・経路は変えない）。

## Phase 3: User Story 1 - 店名とボタンだけの小さなカードで、多くの店を見渡せる (Priority: P1) 🎯 MVP

**Goal**: 旅程表の詳細の店のカードから写真の部品を外し、Maps を読み込まず、place_id を渡さない（FR-001・FR-002・FR-004）。

**Independent Test**: E2E で、詳細のカードに `place-photo` が無い、偽の Google の記録の `loads`・`placeElements` が0件、HTML に place_id が無い、スマホの最初の1画面にカードが3枚以上丸ごと入る。

### テスト（先に書き、失敗することを確かめる）

- [ ] T002 [US1] `e2e/plans.spec.ts`（FR-001・FR-002・FR-006、SC-001・SC-004、R-04）: 詳細（ほかの人。ja / en）の各カードの `place-photo` の `data-place-id` の確かめを、「カードの中に `place-photo` が0個」に替える。足す: 持ち主とほかの人で詳細を開いて最後までスクロールした後、`window.__e2eGoogle` の `loads` と `placeElements` が0件で `window.google` が無いこと、HTML（`page.content()`）に旅程表の店の place_id（載せている店も）が無いこと。
- [ ] T003 [US1] `e2e/plans.spec.ts` に足す（SC-002、S-01）: スマホの幅（390×844）で、持ち主が店4件の旅程表（合成の店。新しく作る）を開くと、最初の1画面（下のナビの上の端まで）に丸ごと入る店のカードが3枚以上。入った枚数をテストの注記（`testInfo.annotations`）に残す。
- [ ] T004 [US1] T002・T003 を、今のコードで流して失敗することを確かめる（Chromium のある環境。無ければ CI で、実装の前のコミットで確かめる）。

### 実装

- [ ] T005 [US1] `app/components/plan-item-card.tsx`（R-01、S-01 の A）: `PlacePhoto` の入れ物と `maps` の受け取りを外し、`item` の型から `placeId` を外す。冒頭の説明から写真の行を消し、F17 の行を足す（店名 → 印 → ボタンの行。C-033）。
- [ ] T006 [US1] `app/components/plan-item-list.tsx`（R-02）: `PlanItemListProps`・`SortablePlanItems` から `maps` を、`PlanItemListItem` から `placeId` を外す。`startsOnInteractive` の説明の文を直す（動きは変えない）。
- [ ] T007 [US1] `app/routes/plan.tsx`（R-03、S-02 の A）: loader は `getMapsConfig()` を呼ばず、`maps` を返さず、`items` を `id`・`izakayaId`・`name`・`listed` だけにして返す。部品は `maps` を渡さない。冒頭の説明を直す。

**Checkpoint**: T002・T003 が通る。

## Phase 4: User Story 2 - 店名から店の詳細へ移れて、載せていない店の印も今のまま (Priority: P1)

**Goal**: 店名・「詳細」のリンクと載せていない店の印を保ち、載せていない店の代替の画像も無くす（FR-001・FR-003）。

**Independent Test**: E2E で、載せていない店の入った旅程表（F5 の旅程表 6）の印・リンク・ボタンと、写真の場所が無いこと。

- [ ] T008 [US2] `e2e/plans.spec.ts`（FR-001・FR-003、R-04）: 載せていない店の入った旅程表（持ち主。ja / en）の「代替の画像が出る」確かめを、「`place-photo` も代替の画像（`izakayas.photo_alt` の名前の画像）も無い」に替える。印・リンクにしない・「詳細」が無い・持ち主のボタンは今のまま。T004 と一緒に、実装の前に失敗することを確かめる。T005 の後に通る。

**Checkpoint**: T008 が通る。詳細（ほかの人）の店名と「詳細」のリンク先・読み上げの名前の確かめ（今のテスト）が変えずに通る。

## Phase 5: User Story 3 - 並べ替えと削除が今までどおり動く (Priority: P1)

**Goal**: F5・F7 の並べ替え・店を外す・知らせが今のまま動く（FR-005）。

**Independent Test**: `e2e/plan-reorder.spec.ts`・`e2e/plans.spec.ts`・`e2e/error-notices.spec.ts` の旅程表の詳細のテストが通る。

- [ ] T009 [US3] `e2e/plan-reorder.spec.ts`（FR-005・FR-006、R-04）: 「写真の部品の付け直しの回数を数える（報告のため）」を、「並べ替えても部品は作られない」（並べ替えの前後で `gmp-place-details-compact` が0個、`window.__e2eGoogle.placeElements` が0件）に替える。ほかのテストは変えない。T004 と一緒に、実装の前に失敗することを確かめる。

**Checkpoint**: 並べ替え・削除・知らせの E2E が、写真の確かめのほかは変えずに通る（SC-003）。

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T010 [P] `docs/architecture.md`（R-05）: 2 節の `plan-item-card.tsx` の説明、3 節の loader（`/plans/:id` は Maps の設定と place_id を返さない）、5 節の写真の部品の「カード」の画面の一覧から旅程表の詳細を外し、F17 の行を足す。
- [ ] T011 [P] `e2e/screenshots.spec.ts`（R-04）: `@f17` で、旅程表の詳細（`plan-show-owner`・`plan-show-other`・`plan-show-unlisted`）を、スマホとパソコンの幅 × ja / en で撮る（`e2e/helpers/f5-screens.ts` の状態）。F1 の撮り方の除外に `@f17` を足す。
- [ ] T012 検査を流す（共通の決まりのコマンド）。E2E は手元で流せれば流す。
- [ ] T013 （CI）push して、gh で CI を手動で起こし、`check`・`e2e`・`legacy-sql` の結果を PR に書く。撮影は Actions の「Screenshots」を `@f17` で流し、画像を `specs/017-plan-card-plain/screenshots/` に入れる（流せなければ Nao に頼む）。
- [ ] T014 設計に関わっていないサブエージェントがコードをレビューし、指摘を直す。`/speckit-converge` で Converged にする。
- [ ] T015 ROADMAP の F17 の状態と `docs/STATUS.md` は、マージの PR で「完了」にする（マージの後の確認は `docs/staging-checks.md`）。

## Dependencies & Execution Order

- T001 → T002・T003・T008・T009（テスト）→ T004（失敗の確かめ）→ T005 → T006 → T007 → T010・T011 → T012 → T013 → T014 → T015。
- T005〜T007 は型でつながるので、同じ変更の中で行う（1つずつ型チェックが通らない）。

## Parallel Opportunities

- T010 と T011 は別のファイル。
- 並行で進む #64・#67・#69・#74 とは触るファイルが重ならない。`docs/deviations.md`・ROADMAP・撮影の除外の行は重なりうるので、先にマージされたものの後に main に乗せ直す。

## Implementation Strategy

US1〜US3 はどれも P1 で、同じ3ファイルの変更で満たす。テスト（T002・T003・T008・T009）を先にまとめて書き、失敗を確かめてから T005〜T007 をまとめて行う。
