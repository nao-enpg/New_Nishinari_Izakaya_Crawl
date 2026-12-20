---

description: "Task list for F15 旅程表への追加を居酒屋の詳細へ移す"
---

# Tasks: 旅程表への追加を居酒屋の詳細へ移す（F15）

**Input**: Design documents from `specs/015-detail-add-to-plan/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-03、R-01〜R-08）, quickstart.md

**Tests**: 憲法 VI と spec の FR-013 がテストを求めている。テストを実装の前に書き、失敗することを確かめてから実装する。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - `/speckit-analyze` の観点で照らす（下の「analyze」）。
> - plan の選択 S-01〜S-03 と C-037 を Nao が承認する。
> - `checklists/review.md` の 8 項目に Nao が印を付ける（Claude が写す）。
> - 済み（2026-12-20）: Nao「66の2はなにも出さない　あとは両方おけ」で、S-01 は A・S-02 は B・S-03 は A、C-037 を承認。review.md の 8 項目は同じ答えで OK として写した。関門1を通った。
>
> **共通の決まり**
>
> - 依存を足さない・外さない。マイグレーションを足さない。必要が出たら止めて報告する。
> - push の前に、`pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm check:forbidden`・`pnpm typecheck`・`pnpm test`・`CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts` を流す。
> - E2E は手元で、変えた spec のファイルだけを流す。全部の E2E は、PR を見せる前の CI の1回だけ（Nao「ci減らして」）。撮影は @f15 の分だけ。
> - おぢのシート（`oji-sheet.tsx`）と F14 の帯の部品は変えない。
> - テストと撮影は合成データだけ。本文とコメントは日本語で、「表」と言わず「テーブル」と言う。
> - マージ済みの spec は直さない（flow-forward）。

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Setup

- [X] T001 `.specify/feature.json` を `{"feature_directory":"specs/015-detail-add-to-plan"}` にする（git 管理外）。

## Phase 2: Foundational（Blocking Prerequisites）

- [X] T002 [P] 辞書（`app/i18n/ja.ts`・`en.ts`）に R-06 の文言を足す。
- [X] T003 `app/components/add-to-plan-form.tsx` の送り方（fetcher・帯・二重送信・`nextPlanRequired`）を共通のフックに切り出す（おぢのシートの動きは変えない。今の `test/add-to-plan-form.test.tsx` が変えずに通る）。

## Phase 3: User Story 1 - 店の詳細で、旅程表を選んで足せる (Priority: P1) 🎯 MVP

### テスト（先に書き、失敗することを確かめる）

- [X] T004 [P] [US1] 詳細の loader の単体テスト: ログイン中は `isLoggedIn: true` と自分の旅程表（新しい順、番号と名前だけ、他人の旅程表を含まない）、未ログインは `isLoggedIn: false`・`plans: []` で旅程表の文を流さない（FR-007）。`shouldRevalidate` が追加の後に偽（FR-003）。
- [X] T005 [P] [US1] `DetailAddToPlan` の部品の単体テスト: 欄・隠し欄（店の番号）・「追加」の名前と送り先、S-03 の最初の値、旅程表を選ばずに送ると理由とフォーカス、`planRequiredFlashId` で理由と autofocus。
- [X] T006 [US1] E2E（`e2e/detail-add-to-plan.spec.ts`。新しい）: US1 の 1〜5（URL・履歴・スクロール・帯と「旅程表を見る」・続けて足す・二重送信・詳細の `.data` が0件・旅程表の中身）、SC-005（44px）。日本語と英語。

### 実装

- [X] T007 [US1] `app/routes/izakaya.tsx` の loader（R-02）と `shouldRevalidate`。
- [X] T008 [US1] `DetailAddToPlan` を作り、詳細の S-01 の場所に置く（R-01）。

## Phase 4: User Story 2 - 居酒屋一覧には、旅程表の追加が出ない (Priority: P1)

- [X] T009 [P] [US2] 一覧の loader の単体テストを、旅程表を返さない・ログイン中の文が4つ、に直す（先に失敗を確かめる）。
- [X] T010 [US2] `listIzakayas` から旅程表の文と `plans` を外し、`izakayas.tsx` から欄と「追加」を外す（R-03）。
- [X] T011 [US2] E2E: 旅程表を持つ人の一覧に欄と「追加」が0個（SC-001）。

## Phase 5: User Story 3 - 旅程表が無い人・ログインしていない人 (Priority: P2)

- [X] T012 [P] [US3] 部品の単体テストと E2E: 旅程表0件の案内と「旅程表を作成」、未ログインで枠も案内も無い（S-02 の B）。
- [X] T013 [US3] 案内の実装（R-05）。

## Phase 6: User Story 4 - 失敗とログイン切れ (Priority: P1)

- [X] T014 [US4] E2E: 詳細の「追加」の通信・サーバー・ログイン切れ・消えた旅程表（`e2e/helpers/error-notices.ts` の作りで。今の一覧の分を詳細へ移す）。

## Phase 7: User Story 5 - JavaScript が無くても足せる (Priority: P2)

- [X] T015 [P] [US5] `test/izakaya-plans-route.test.ts`: `inline` なしの失敗と未ログインの戻り先が店の詳細（番号の形が合わなければ一覧）（FR-010）。先に失敗を確かめる。
- [X] T016 [US5] `app/routes/izakaya-plans.tsx` の戻り先（R-04）。詳細で root のフラッシュを部品に渡す（FR-011）。
- [X] T017 [US5] E2E: JavaScript を止めた詳細から足す・選ばずに送る（SC-004）。

## Phase 8: 既にある E2E と文書

- [X] T018 一覧から足していた E2E を直す（research.md の R-07 の一覧）。
- [X] T019 [P] 撮影 @f15（詳細の枠 ja・en、足した後の帯、旅程表0件、一覧）を `e2e/screenshots.spec.ts` に足す。
- [X] T020 [P] `docs/architecture.md`（一覧と詳細の loader の値）、`docs/deviations.md`（C-037 の状態）、`ROADMAP.md`（F15 の状態）を直す。
- [X] T021 手元の検査（共通の決まり）と、CI の1回（PR を見せる前）。

## 実装の記録（2026-12-20）

- 単体テストを先に書き、36 件が失敗することを確かめてから実装した。実装の後、`pnpm typecheck`・`pnpm check:forbidden`・`pnpm test`（3,342 件と 693 件）が通った。
- T006・T011・T012・T014・T017 の E2E は、新しいファイルを作らず、今の `e2e/plan-add.spec.ts`（F5 US2）を詳細から足す形に書き直して入れた（一覧の欄の確かめは、一覧に無いことの確かめに替えた）。失敗とログイン切れは `e2e/in-page-actions.spec.ts` の US4 を詳細へ移した。
- 旅程表が1つだと欄が選んである（S-03 の A）ので、「選ばずに押す」を確かめる E2E（`error-notices.spec.ts`・`error-notices-a11y.spec.ts`・撮影の `izakayas-plan-required`）は旅程表を2つ作る形にした。
- この作業環境には Chromium が無く入れられないので、E2E と撮影は CI の1回で流す。

- CI（`94aad1c`、run 50631732428）: `check`・`e2e`・`legacy-sql` がすべて成功。撮影 @f15 は Screenshots の run 50631734548。関門2は 2026-12-20 Nao「ok」（文言を含む）。

## analyze（2026-12-20）

spec・plan・research・tasks を照らした。CRITICAL 0・HIGH 0・MEDIUM 1・LOW 1。

- MEDIUM: S-02 の答えで FR-006 の中身（案内を出すか）と R-06 の文言の数が変わる → 関門1の答え（S-02 は B）を spec の Clarifications・FR-006・US3 と R-06 に書き戻した（2026-12-20）。
- LOW: SC-002 のスクロールの ±50px は、足した後に帯が出るだけなので、実質は「動かない」の確かめ。そのまま。
- FR-001〜FR-013・SC-001〜SC-005 は、どれもタスクに対応がある。
