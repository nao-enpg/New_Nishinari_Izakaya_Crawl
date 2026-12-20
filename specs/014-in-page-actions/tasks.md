---

description: "Task list for F14 保存・削除で画面を移らない土台"
---

# Tasks: 保存・削除で画面を移らない土台（F14）

**Input**: Design documents from `specs/014-in-page-actions/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-03、R-01〜R-07）, quickstart.md

**Tests**: 憲法 VI と spec の FR-013 がテストを求めている。単体テストと E2E を実装の前に書き、失敗することを確かめてから実装する。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - 済み: `/speckit-analyze` の観点で照らした（2026-12-20）: CRITICAL 0・HIGH 0・MEDIUM 0・LOW 1（FR-006〈作成・編集〉は S-02 の A なら変える所が無いのでタスクが無い。B になったらタスクを足す）。FR-001〜FR-013・SC-001〜SC-005 は、どれもタスクに対応がある。
> - 済み: plan の選択 S-01〜S-03 と C-036 は、どれも推しどおりで承認（2026-12-20 Nao「推しどおりでOK」）。
> - 済み: `checklists/review.md` の 8 項目は、同じ答えで OK として写した（一覧そのものは関門2の PR の本文で Nao に見せる）。
> - 関門1を通った（2026-12-20）。
>
> **実装の後（2026-12-20）**
>
> - 単体テスト（Vitest 3,332 件・scripts 693 件）・型チェック・禁止パターン・マイグレーションの検査・本番向けのビルドとその検査が手元で通った。
> - この作業環境には Chromium が無く（`/opt/pw-browsers` も無く、`playwright install` も届かない）、E2E と撮影は手元で流せないので、CI の1回に任せた（T031）。
> - 実装の中で決めたこと: おぢのシートの中の結果は、帯でなくシートの中の欄の下に出す（research.md R-08。帯がモーダルのシートに隠れるため）。削除の「すでに無い」（404）の後は、React Router の既定（4xx の後は読み直さない）に代えて読み直す（`isGoneActionResult`）。
> - #74 の続き（PR #81）の後の main に乗せ直した（重なりなし）。
>
> **共通の決まり**
>
> - 依存を足さない・外さない。マイグレーションを足さない。必要が出たら止めて報告する。
> - push の前に、`pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm check:forbidden`・`pnpm typecheck`・`pnpm test`・`CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts` を流す。
> - CI（E2E 込み）は PR を見せる前に1回だけ流す（2026-12-20 Nao「ci減らして」）。E2E は、この作業環境の Chromium で、変えた所の spec を先に流して確かめる。
> - テストと撮影は合成データだけ。本文とコメントは日本語で、「表」と言わず「テーブル」と言う。
> - マージ済みの spec（`specs/005-plans/`・`specs/007-error-notices/` など）は直さない（flow-forward）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1〜US5)

## Phase 1: Setup

- [X] T001 `.specify/feature.json` を `{"feature_directory":"specs/014-in-page-actions"}` にする（git 管理外）。
- [X] T002 差分台帳に C-036 を足し（v0.39）、ROADMAP に F14 の行と節を足す（関門1の答えを写す）。

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: 3つの操作が使う、帯の知らせと本文の読み方。

### テスト（先に書き、失敗することを確かめる）

- [X] T003 [P] `test/action-notice.test.ts` に、`plan_item_add` の扱い、`plan_item_destroy`・`plan_destroy` の unauthenticated が帯のログインのボタンになること、not_found の新しいキー、`noticeForActionSuccess` の3つの成功（追加にはリンク）を足す（R-03）。
- [X] T004 [P] `test/plans-request.test.ts` に、`readAddItemForm` が `inline=1` だけを真として読むこと（`inline=0`・無い・ほかの値は偽）を足す（R-02）。
- [X] T005 [P] `test/action-notice-bar.test.tsx` に、行き先のリンク（S-01 の A）の文字・行き先・見た目の高さを足す。

### 実装

- [X] T006 `app/lib/action-notice.ts`: `plan_item_add` を足し、3つを `IN_PAGE` に移す。not_found の新しいキー、`noticeForActionSuccess`、`NoticeSpec` の `link`。
- [X] T007 `app/lib/plans-request.server.ts`: `readAddItemForm` が `inline` も返す。
- [X] T008 `app/components/action-notice-bar.tsx`・`app/lib/auth/client-flash.tsx`: 行き先のリンク（S-01 の A）。
- [X] T009 [P] `app/i18n/ja.ts`・`app/i18n/en.ts`: `izakaya_plans_destroy_not_found`・`plans_destroy_not_found`、`action_notice.view_plan`（案）。

## Phase 3: User Story 1 - 店を旅程表に足しても、一覧やおぢのシートに留まれる (Priority: P1) 🎯 MVP

**Goal**: 「追加」を画面を移らずに送り、帯で知らせる（FR-001・FR-002・FR-004・FR-005）。

**Independent Test**: E2E で、居酒屋一覧の2ページ目まで出した後に2店を足し、URL・履歴・スクロールの位置・件数が変わらず、帯が出て、一覧の `.data` の要求が0件。おぢのシートが開いたまま。

### テスト（先に書き、失敗することを確かめる）

- [X] T010 [P] [US1] `test/izakaya-plans-route.test.ts` に、`inline=1` の成功（200 `{ ok: true, planId }`、Cookie なし、最後に入る）、失敗（401・422・404。何も足さない）、`inline` なしは今のままを足す（R-02）。
- [X] T011 [P] [US1] `test/plans-revalidate.test.ts` に、`POST /izakaya_plans` の後は居酒屋一覧と root を読み直さないことを足す（R-04）。
- [X] T012 [P] [US1] `test/add-to-plan-form.test.tsx` に、動き出した後は fetcher で `inline=1` を足して送ること、送っている間は送らないこと、成功・失敗の帯を足す。
- [X] T013 [US1] `e2e/in-page-actions.spec.ts`（新しい）に US1 の受け入れのシナリオ（居酒屋一覧とおぢのシート、ja・en の代表）を書く。

### 実装

- [X] T014 [US1] `app/routes/izakaya-plans.tsx`: `inline` の応答と `clientAction`（`runServerAction`）。
- [X] T015 [US1] `app/components/add-to-plan-form.tsx`: fetcher で送る、送っている間は押せない、帯（成功・失敗）。
- [X] T016 [US1] `app/routes/izakayas.tsx`・`app/root.tsx`: `shouldRevalidate`。`app/routes/izakayas.tsx`・`app/components/oji-sheet.tsx`: 追加の経路の `ActionRoutePreload`。

## Phase 4: User Story 2・3 - 店を外す・旅程表を削除しても、同じ場所に留まれる (Priority: P1・P2)

**Goal**: 「削除」を画面を移らずに送り、読み直してカードを外し、帯で知らせ、フォーカスを次のカードへ（FR-001〜FR-003・FR-005）。

**Independent Test**: E2E で、店6件の旅程表の下の方の店を外し、URL・履歴・スクロールの位置が保たれ、帯が出て、フォーカスが次のカードの見出しにある。旅程表一覧でも同じ。

### テスト（先に書き、失敗することを確かめる）

- [X] T017 [P] [US2] `test/izakaya-plan-route.test.ts` に、`inline=1` の成功（200 `{ ok: true }`、Cookie なし）、失敗（401・404 の値。投げない）、`inline` なしは今のままを足す。
- [X] T018 [P] [US3] `test/plans-route.test.ts` に、削除の `inline=1` の同じ確かめを足す。
- [X] T019 [P] [US2] `test/delete-button.test.tsx` に、`inline=1` を送ること、成功の帯、送っている間は押せないことを足す。
- [X] T020 [US2] `e2e/in-page-actions.spec.ts` に US2・US3 の受け入れのシナリオ（スクロールの位置、フォーカス、続けて並べ替え、写真の部品が作り直されないこと）を書く。

### 実装

- [X] T021 [US2] `app/routes/izakaya-plan.tsx`: `inline` の応答。
- [X] T022 [US3] `app/routes/plan.tsx`: 削除の `inline` の応答。
- [X] T023 [US2] `app/components/delete-button.tsx`: `inline=1`、成功の帯、送っている間は押せない、成功を呼ぶ側に知らせる口（フォーカスのため）。
- [X] T024 [US2] `app/components/plan-item-list.tsx`: 外した後のフォーカス（S-03）。
- [X] T025 [US3] `app/routes/plans.tsx`・`app/components/plan-card.tsx`: 削除の後のフォーカス（S-03）。

## Phase 5: User Story 4・5 - 失敗とログイン切れ、JavaScript が無いとき (Priority: P1・P2)

- [X] T026 [US4] `e2e/in-page-actions.spec.ts` に、3つの操作の通信の失敗・サーバーの失敗・ログインの切れ・相手が無いときの帯を書く（F7 の `e2e/helpers/error-notices.ts` の作りを使う）。
- [X] T027 [US5] JavaScript を止めた追加の E2E（F5 の既にあるもの）が今のまま通ることを確かめる。

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T028 既にある E2E を R-06 のとおり直す（`plan-add`・`plan-journey`・`izakaya-list-more`・`oji-consult`・`oji-variety`・`plans`・`plan-reorder`・`plan-edit`・`error-notices`・`e2e/helpers/f5-screens.ts`・`e2e/helpers/error-notices.ts`）。
- [X] T029 `e2e/screenshots.spec.ts` に `@f14` の撮影（居酒屋一覧で足した後の帯 ja・en、旅程表の詳細で外した後、おぢのシートで足した後。スマホ）を足す。
- [X] T030 `docs/architecture.md`（経路の応答と帯の操作の一覧）と、ファイルの冒頭の説明を直す。
- [X] T031 手元の検査（共通の決まり）と、変えた所の E2E を流す。
- [X] T032 main に乗せ直し、CI を流して、関門2の PR を開く（PR #82。関門2は 2026-12-20 Nao「ok」。ROADMAP の F14 と STATUS は、マージの直前に docs だけのコミットで「完了」にした）。

## Dependencies & Execution Order

- Phase 1 → Phase 2 → Phase 3（MVP）→ Phase 4 → Phase 5 → Phase 6。
- Phase 3 と Phase 4 は触るファイルが重ならないが、1つずつ進める（E2E のファイルが同じ）。
