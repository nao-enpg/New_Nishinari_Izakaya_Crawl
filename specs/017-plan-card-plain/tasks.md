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
> - 済み: plan・research・tasks は、設計に関わっていないサブエージェントのレビュー（高 3・中 4・低 5）を受けて全部を反映した（research.md の最後）。
> - 済み: `/speckit-analyze` の観点で照らした（2026-12-20）: CRITICAL 0・HIGH 0・MEDIUM 0・LOW 1（FR-004〈見た目は今のまま〉を確かめるのは撮影と既にある E2E〈`contrast.spec.ts`・`dark-theme.spec.ts`〉だけで、新しいテストは無い。見た目の class を変えないので見送る）。FR-001〜FR-006・SC-001〜SC-004 は、どれもタスクに対応がある。
> - 済み: plan の選択 S-01・S-02 と C-035 の細部は、どれも推しどおりで承認（2026-12-20 Nao「推しどおりでOK」）。
> - 済み: `checklists/review.md` の 8 項目は、同じ答えで OK として写した（一覧そのものは関門2の PR の本文で Nao に見せる）。
> - 関門1を通った（2026-12-20）。
>
> **実装の後（2026-12-20）**
>
> - コードの独立したレビュー（高 1・中 2・低 4）を、低の2つのほかは反映した（research.md の最後）。
> - converge: spec・plan・tasks と今のコードを照らし、残りは無い（Converged）。FR-001〜FR-006・SC-001〜SC-004 は、どれもコードとテストに対応がある。
> - #64（PR #76）と #69（PR #78）の後の main に乗せ直し、差分台帳の項目を C-035（v0.36）に付け直した。
> - CI（`22a888d`、run 50598547879）: `check`・`e2e`（1192 件）・`legacy-sql` がすべて成功。スマホの1画面に丸ごと入るカードは、日本語で3枚以上・英語で2枚以上（今の形では1枚）。撮影 @f17 は Screenshots の run 50598549538（12 枚。この作業環境からは成果物を取り出せないので、リポジトリには入れていない）。
> - T012 の手元の検査は、この作業環境に依存を入れていないので、同じ検査を流す CI に任せた。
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

- [X] T001 `.specify/feature.json` を `{"feature_directory":"specs/017-plan-card-plain"}` にする（git 管理外）。

## Phase 2: Foundational（Blocking Prerequisites）

無し（共通の土台は F5 のまま。テーブル・文・経路は変えない）。

## Phase 3: User Story 1 - 店名とボタンだけの小さなカードで、多くの店を見渡せる (Priority: P1) 🎯 MVP

**Goal**: 旅程表の詳細の店のカードから写真の部品を外し、Maps を読み込まず、place_id を渡さない（FR-001・FR-002・FR-004）。

**Independent Test**: E2E で、詳細のカードに `place-photo` が無い、偽の Google の記録の `loads`・`placeElements` が0件、HTML に place_id が無い、スマホの最初の1画面にカードが3枚以上丸ごと入る。

### テスト（先に書き、失敗することを確かめる）

- [X] T001a [US1] `test/plans-route.test.ts`（FR-002・FR-006、SC-004、R-04）: 詳細の loader の値のキーを `["items","plan"]`、items の各行のキーを `["id","izakayaId","listed","name"]` にし、Maps のキー（`MAPS_BROWSER_KEY`）を設定しても `maps` が無いこと、載せている店の place_id も `JSON.stringify` の結果に無いことを確かめる。今の「値は plan・items・maps だけ」「載せていない店は … placeId は null」「maps: キーがあれば { browserKey } だけ」を書き直す。`pnpm test` で失敗することを確かめる。
- [X] T002 [US1] `e2e/plans.spec.ts`（FR-001・FR-002・FR-006、SC-001・SC-004、R-04）: 詳細（ほかの人。ja / en）の各カードの `place-photo` の `data-place-id` の確かめを、「カードの中に `place-photo` が0個」に替える。足す: 持ち主とほかの人で詳細を直接開いて（ページ全体を読み込む）最後までスクロールした後、`window.__e2eGoogle` が無いか、あっても `loads` と `placeElements` が0件、`window.google` が無い、`main` の中に `gmp-` で始まる要素が0であること、HTML（`page.content()`）に旅程表の店の place_id（載せている店も）が無いこと。
- [X] T003 [US1] `e2e/plans.spec.ts` に足す（SC-002、S-01）: スマホの幅（390×844）で、`openF5State(page, "plan-show-owner", { locale, colorScheme: "dark" })`（`e2e/helpers/f5-screens.ts`。知らせを使い切った後で、公開・説明2行・「Xに投稿」のある形）を開くと、最初の1画面に丸ごと入る店のカード（下の端が下のナビの `boundingBox().y` 以下）が日本語で3枚以上・英語で2枚以上。入った枚数をテストの注記（`testInfo.annotations`）に残す。
- [X] T004 [US1] T001a・T002・T003 を、今のコードで流して失敗することを確かめる（Chromium のある環境。無ければ CI で、実装の前のコミットで確かめる）。
  - 2026-12-20: 実装の前のコミット `4bdf52b` の CI（run 50595708943）で、単体テスト3件と、E2E の新しいテスト・書き直したテストの9件（T002・T003・T008・T009）だけが落ちた（ほかは成功）。スマホの1画面に丸ごと入るカードは、写真のある今の形で1枚。

### 実装

- [X] T005 [US1] `app/components/plan-item-card.tsx`（R-01、S-01 の A）: `PlacePhoto` の入れ物と `maps` の受け取りを外し、`item` の型から `placeId` を外す。冒頭の説明から写真の行を消し、F17 の行を足す（店名 → 印 → ボタンの行。C-035）。
- [X] T006 [US1] `app/components/plan-item-list.tsx`（R-02）: `PlanItemListProps`・`SortablePlanItems` から `maps` を、`PlanItemListItem` から `placeId` を外す。`startsOnInteractive` の説明の文を直す（動きは変えない）。
- [X] T007 [US1] `app/routes/plan.tsx`（R-03、S-02 の A）: loader は `getMapsConfig()` を呼ばず、`maps` を返さず、`items` を `id`・`izakayaId`・`name`・`listed` だけにして返す。部品は `maps` を渡さない。冒頭の説明を直す。

**Checkpoint**: T002・T003 が通る。

## Phase 4: User Story 2 - 店名から店の詳細へ移れて、載せていない店の印も今のまま (Priority: P1)

**Goal**: 店名・「詳細」のリンクと載せていない店の印を保ち、載せていない店の代替の画像も無くす（FR-001・FR-003）。

**Independent Test**: E2E で、載せていない店の入った旅程表（F5 の旅程表 6）の印・リンク・ボタンと、写真の場所が無いこと。

- [X] T008 [US2] `e2e/plans.spec.ts`（FR-001・FR-003、R-04）: 載せていない店の入った旅程表（持ち主。ja / en）の「代替の画像が出る」確かめを、「`place-photo` も代替の画像（`izakayas.photo_alt` の名前の画像）も無い」に替える。印・リンクにしない・「詳細」が無い・持ち主のボタンは今のまま。T004 と一緒に、実装の前に失敗することを確かめる。T005 の後に通る。

**Checkpoint**: T008 が通る。詳細（ほかの人）の店名と「詳細」のリンク先・読み上げの名前の確かめ（今のテスト）が変えずに通る。

## Phase 5: User Story 3 - 並べ替えと削除が今までどおり動く (Priority: P1)

**Goal**: F5・F7 の並べ替え・店を外す・知らせが今のまま動く（FR-005）。

**Independent Test**: `e2e/plan-reorder.spec.ts`・`e2e/plans.spec.ts`・`e2e/error-notices.spec.ts` の旅程表の詳細のテストが通る。

- [X] T009 [US3] `e2e/plan-reorder.spec.ts`（FR-005・FR-006、R-04）: 「写真の部品の付け直しの回数を数える（報告のため）」を、「並べ替えても部品は作られない」（並べ替えの前後で `gmp-place-details-compact` が0個、`window.__e2eGoogle.placeElements` が0件）に替える。ほかのテストは変えない。T004 と一緒に、実装の前に失敗することを確かめる。
- [X] T009a [US3] `e2e/oji-consult.spec.ts`（SC-003、R-04）: 「旅程表の詳細（持ち主。並べ替え）」のテストから、写真の部品の帰属を隠さないことの確かめ（`photoFrames`）を外し、テストの名前から「写真の部品の帰属」を除く（写真が無いと必ず落ちるため）。並行の #67 がこのテストを外していれば、乗せ直しで合わせる。
- [X] T009b [US3] `e2e/opening-hours.spec.ts`（FR-006。コードのレビューで見つけた漏れ）: カードの写真の場所を確かめる画面の一覧（`CARD_SCREENS`）から旅程表の詳細を外し、「5つの画面」を「4つ」にする（旅程表の詳細で部品が0件であることは `plans.spec.ts` で確かめる）。

**Checkpoint**: 並べ替え・削除・知らせの E2E が、写真の確かめのほかは変えずに通る（SC-003）。

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T010 [P] `docs/architecture.md`（R-05。版の履歴に 0.15）・`docs/design.md`（7 節の幅の呼ぶ側から `plan-item-card.tsx` を外す）: 2 節の `plan-item-card.tsx` の説明、3 節の loader（`/plans/:id` は Maps の設定と place_id を返さない）、4 節の R13、5 節の写真の部品の「カード」の画面の一覧から旅程表の詳細を外し、14 節の詳細（`getPlanDetail`）の行と「一覧などに出す店」の行に、loader で全店の place_id を外すことを足す。F17 の行を足す。`e2e/helpers/f5-screens.ts` の冒頭の説明（写真の場所）も直す。
- [X] T011 [P] `e2e/screenshots.spec.ts`（R-04）: `@f17` で、旅程表の詳細（`plan-show-owner`・`plan-show-other`・`plan-show-unlisted`）を、スマホとパソコンの幅 × ja / en、暗い配色（`colorScheme: "dark"`）で撮る（`e2e/helpers/f5-screens.ts` の状態）。F1 の撮り方の除外に `@f17` を足す。
- [X] T012 検査を流す（共通の決まりのコマンド）。E2E は手元で流せれば流す。
- [X] T013 （CI）push して、gh で CI を手動で起こし、`check`・`e2e`・`legacy-sql` の結果を PR に書く。撮影は Actions の「Screenshots」を `@f17` で流し、画像を `specs/017-plan-card-plain/screenshots/` に入れる（流せなければ Nao に頼む）。
- [X] T014 設計に関わっていないサブエージェントがコードをレビューし、指摘を直す。`/speckit-converge` で Converged にする。
- [X] T015 ROADMAP の F17 の状態と `docs/STATUS.md` は、マージの PR で「完了」にする（関門2の後、マージの直前に docs だけのコミットで足した。2026-12-20 Nao「おけ」）（マージの後の確認は `docs/staging-checks.md`）。

## Dependencies & Execution Order

- T001 → T001a・T002・T003・T008・T009・T009a（テスト）→ T004（失敗の確かめ）→ T005 → T006 → T007 → T010・T011 → T012 → T013 → T014 → T015。
- T005〜T007 は型でつながるので、同じ変更の中で行う（1つずつ型チェックが通らない）。

## Parallel Opportunities

- T010 と T011 は別のファイル。
- 並行で進む #64・#67・#69・#74 とは触るファイルが重ならない。`docs/deviations.md`・ROADMAP・撮影の除外の行は重なりうるので、先にマージされたものの後に main に乗せ直す。

## Implementation Strategy

US1〜US3 はどれも P1 で、同じ3ファイルの変更で満たす。テスト（T001a・T002・T003・T008・T009・T009a）を先にまとめて書き、失敗を確かめてから T005〜T007 をまとめて行う。
