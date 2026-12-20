---

description: "Task list for F20 居酒屋一覧の上の操作の整理"
---

# Tasks: 居酒屋一覧の上の操作の整理（F20）

**Input**: Design documents from `specs/020-izakaya-list-toolbar/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-05、文言の案、R-01〜R-06）, quickstart.md

**Tests**: 憲法 VI と spec の FR-011 がテストを求めている。単体テストを実装の前に書き、失敗することを確かめてから実装する。E2E も先に書く（この作業環境には Chromium が無いので、失敗の確かめは CI の1回に任せる）。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - 済み: `/speckit-analyze` の観点で照らした（2026-12-20）: CRITICAL 0・HIGH 0・MEDIUM 0・LOW 1（S-02 が B になったら、FR-005 の「やめる」を外し、T004・T007 の条件の行から「すべて解除」を外す）。FR-001〜FR-011・SC-001〜SC-004 は、どれもタスクに対応がある。
> - 済み: plan の選択 S-01〜S-05・文言の案・C-040 は、どれも推しどおりで承認（2026-12-20 Nao「推しでok」）。
> - 関門1を通った（2026-12-20）。

> **共通の決まり**
>
> - 依存を足さない・外さない。マイグレーションを足さない。サーバーの loader と応答のヘッダーは変えない。必要が出たら止めて報告する。
> - push の前に、`pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm check:forbidden`・`pnpm typecheck`・`pnpm test`・`CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts` を流す。
> - CI（E2E 込み）は PR を見せる前に1回だけ流す（2026-12-20 Nao「ci減らして」）。撮影は S-05 のとおり。
> - テストは合成データだけ。本文とコメントは日本語で、「表」と言わず「テーブル」と言う。
> - マージ済みの spec は直さない（flow-forward）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)

## Phase 1: Foundational（辞書）

- [X] T001 `app/i18n/ja.ts`・`en.ts` に research.md の文言を足す（関門1で決まった形）。使わなくなる文言は T010 で外す

## Phase 2: User Story 1 - 開いてすぐ何ができるか分かる (Priority: P1) 🎯 MVP

- [X] T002 [US1] 単体テスト（`test/izakayas-page.test.tsx`）: 並び（入力欄 → タグ → 近く → 地図 → 件数の行 → カード。S-01）、店名のフォームが開閉の欄の中に無いこと、0件の「0件」、件数「25件」（S-03）、タグのボタンの選んだ数。先に流して失敗を確かめる
- [X] T003 [US1] E2E `e2e/izakaya-list-toolbar.spec.ts`（スマホの幅・日本語）: US1 の場面 1〜4（390×844 で入力欄・3つのボタン・件数が画面の中。SC-001）
- [X] T004 [US1] `app/components/izakaya-list-toolbar.tsx` を作り、`app/routes/izakayas.tsx` の上の部分を替える（R-01〜R-04）。T002 を通す

## Phase 3: User Story 2 - 今の条件が見えて1つずつ外せる (Priority: P1)

- [X] T005 [US2] 単体テスト: 条件の行（条件なし・店名だけ・タグ2つ・店名とタグ）、外すリンクと「すべて解除」の href（種あり・`shown` なし・`locale=en`）、「すべて解除」は条件1つでは出ない、読み上げ「{name}を外す」。先に流して失敗を確かめる
- [X] T006 [US2] E2E: US2 の場面 1〜4。JavaScript を止めても外す・「すべて解除」・タグの開閉が動く
- [X] T007 [US2] T004 の部品に条件の行を足し、T005 を通す

## Phase 4: User Story 3 - 地図と近くの10件は今までどおり (Priority: P2)

- [X] T008 [US3] 今の E2E を新しい形に合わせて直す（確かめる中身は変えない）: `izakayas`・`izakaya-list-more`・`map`・`nearby`・`bottom-nav`・`contrast`・`dark-theme`・`error-notices`・`error-notices-a11y`・`head-and-analytics`、`e2e/helpers/f4-screens.ts`・`f8-screens.ts`。「地図」の `aria-expanded`、近い10件の件数の所（US3 の場面 1・2）を足す
- [X] T009 [US3] 今の単体テスト（`test/izakayas-page.test.tsx` の種のリンク、`test/favorites-route.test.ts` ほか、古い文言を使うもの）を直す

## Phase 5: Polish

- [X] T010 [P] 使わなくなった文言を辞書から外す。`docs/deviations.md` に C-040 と改訂履歴、`docs/design.md` の光を付ける所、ROADMAP の F20 の行と節、`docs/STATUS.md`
- [X] T011 [P] `e2e/screenshots.spec.ts` に `@f20` の4枚（S-05 の A のとき）
- [X] T012 検査を手元で流す（共通の決まり）
- [X] T013（CI）PR の前に CI を1回流す（run 50693890035、`d832ab8` で成功）。撮影のワークフローを `@f20` で1回（run 50696621090。先に投げた run 50693891906 は GitHub の順番待ちで止まった）。関門2で PR #88 を Nao に見せた（2026-12-20 Nao「ok」）
- [ ] T014 マージの後（Nao）: quickstart の 3 を staging で確かめ、`docs/staging-checks.md` に書く

## Dependencies

- T001 → Phase 2 → Phase 3 → Phase 4 → Phase 5。T003・T006・T008 の E2E は、手元で流せないので CI の1回でまとめて確かめる。
