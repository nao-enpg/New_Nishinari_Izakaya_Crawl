---

description: "Task list for F18 カード全体を押して詳細へ"
---

# Tasks: カード全体を押して詳細へ（F18）

**Input**: Design documents from `specs/018-card-link/`

**Prerequisites**: plan.md, spec.md, research.md（S-01・S-02、R-01〜R-06）, quickstart.md

**Tests**: 憲法 VI と spec の FR-008 がテストを求めている。単体テストと E2E を実装の前に書き、失敗することを確かめてから実装する。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - 済み: `/speckit-analyze` の観点で照らした（2026-12-20）。結果は下の「analyze」。
> - 済み: plan の選択 S-01（A に加えて、居酒屋のカードに「詳細」のボタン。R-07）・S-02（A）と C-039 は承認（2026-12-20 Nao「推しに加え、…そこに　詳細　ボタンを追加して明確な動線も置いておく」「2はok」）。
> - 済み: `checklists/review.md` の 8 項目は、同じ答えで OK として写した（一覧そのものは関門2の PR の本文で Nao に見せる）。
> - 関門1を通った（2026-12-20）。
>
> **実装の後（2026-12-20）**
>
> - 手元（Node 26）で `pnpm typecheck`・`pnpm test`（3408 件と scripts の 693 件）・`pnpm check:forbidden` が通った。Chromium が無いので E2E と撮影は CI で1回だけ流す。
> - T010: STATUS.md と ROADMAP は関門2の後に「完了」にした。
> - T011: CI 1回目（run 50663125208）は、送っている間のハートを押すと押しが下のカードに抜けて詳細へ移る不具合で落ちた（research.md R-02 の 7 で直した）。2回目（run 50666358197、`04e4238`）で `check`・`e2e` 1,201 件・`legacy-sql` が成功。撮影 @f18 は run 50663126706（3枚）。
> - T012 converge: spec・plan・tasks と今のコードを照らし、残りは無い（Converged）。
> - 関門2（2026-12-20 Nao「両方ok」）。F19（#86）の後に main へ乗せ直し、差分台帳の項目を C-039（v0.43）に付け直した。重なりは `izakayas.tsx` の別の所と台帳・ROADMAP・STATUS だけなので、手元の型チェックと単体テストで確かめ、CI は流し直していない。
>
> **共通の決まり**
>
> - 依存を足さない・外さない。マイグレーションを足さない。辞書の文言は「詳細」（`izakayas.index.details`）だけ足す。必要が出たら止めて報告する。
> - push の前に、`pnpm typecheck`・`pnpm test`・`pnpm check:forbidden` を流す。E2E は Chromium のある環境でだけ流し、無ければ GitHub Actions の CI に任せる（CI は PR を見せる前に1回だけ。2026-12-20 Nao「ci減らして」）。
> - `place-photo.tsx`・`app/lib/google/`・`plan-item-list.tsx` の並べ替えの処理は変えない。
> - テストと撮影は合成データだけ。本文とコメントは日本語で、「表」と言わず「テーブル」と言う。
> - マージ済みの spec は直さない（flow-forward）。

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Foundational（判断とフック）

- [X] T001 [P] 単体テスト `test/card-link.test.ts` を書く（research.md の R-06 の単体テスト。`shouldFollowCardClick` の R-02 の 1〜6 と、移る場合）。実装の前に、モジュールが無いので失敗することを確かめる
- [X] T002 `app/lib/card-link.ts` に `shouldFollowCardClick` と、並びの要素の型を作る（R-02）。T001 を通す
- [X] T003 `app/components/card-link.ts` に `useCardLink({ dragging? })` を作る（R-01・R-03）。`linkRef`・カードに付ける `onClick`・`onPointerDown` と、押せるか（`enabled`）を返す。`composedPath()` の押した所から `<article>`（`currentTarget`）の手前までを並びにし、文字の選択を見て判断に渡し、true ならリンクの `click()` を呼ぶ

**Checkpoint**: `pnpm typecheck`・`pnpm test` が通る

## Phase 2: User Story 1〜4（3つのカード） 🎯 MVP

- [X] T004 [US1][US2][US3][US4] E2E `e2e/card-link.spec.ts` を書く（R-06 の E2E）。実装の前に、移る確かめが失敗することを確かめる（手元に Chromium があれば。無ければ型チェックまで）
- [X] T005 [US1] `app/components/izakaya-card.tsx`: フックを使い、店名のリンクへ回す。タグの下の行に「詳細」のボタンと差し込み口を並べる（R-07）。辞書 `app/i18n/ja.ts`・`en.ts` に `izakayas.index.details` を足す。`app/routes/izakayas.tsx` の差し込み口の入れ物を外す。`<article>` に `onClick`・`onPointerDown` と `cursor-pointer hover:border-primary` を足す（R-04・R-05）。冒頭の説明に F18 の行を足す
- [X] T006 [US2] `app/components/plan-card.tsx`: 同じく「見る」へ回す
- [X] T007 [US3] `app/components/plan-item-card.tsx`: 載せている店だけ、店名のリンクへ回す。`dragging` をフックに渡す。ドラッグできるカードは `cursor-grab` のまま `hover:border-primary` だけ足す
- [X] T008 [P] `docs/design.md` の 5 のカードの行に、押せるカードの指したときの見た目（R-04）と F18 を足す。変更の記録に1行

**Checkpoint**: `pnpm typecheck`・`pnpm test`・`pnpm check:forbidden` が通る。E2E は CI で

## Phase 3: Polish

- [X] T009 撮影 `e2e/screenshots.spec.ts` に `@f18`（パソコンの幅・ja、居酒屋一覧と旅程表一覧の1枚目のカードを指した状態。2枚）。冒頭の撮り方の説明と F1 の除外に `@f18` を足す
- [X] T010 `docs/deviations.md` の C-039 の状態を関門1の答えで直し、ROADMAP の F18 の状態を直す。STATUS.md の該当の行があれば直す
- [X] T011（CI）PR を見せる前に、CI（E2E 込み）と撮影 @f18 を1回だけ流す
- [X] T012 converge: spec・plan・tasks と今のコードを照らす

## analyze（2026-12-20）

- CRITICAL 0・HIGH 0・MEDIUM 0・LOW 1（SC-004〈部品の作成の数が増えない〉は E2E で居酒屋一覧だけを数える。旅程表一覧の部品は F5 の E2E で数えているので足さない）。
- FR-001〜FR-008・SC-001〜SC-004 は、どれもタスクに対応がある（FR-001〜FR-004: T001〜T007、FR-005: T005〜T008、FR-006: T004、FR-007: T004 と既にある E2E、FR-008: T001・T004）。
- 憲法: I〜VI と Platform Constraints に反するものは無い（plan の Constitution Check）。

## Dependencies

- Phase 1 → Phase 2 → Phase 3。T005〜T007 は別のファイルなので並べられるが、1つずつ確かめる。
