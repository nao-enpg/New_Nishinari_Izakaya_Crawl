---

description: "Task list for F19 戻ったときに呼び直さない"
---

# Tasks: 戻ったときに呼び直さない（F19）

**Input**: Design documents from `specs/019-back-cache/`

**Prerequisites**: plan.md, spec.md, research.md（S-01・S-02、R-01〜R-07）, quickstart.md

**Tests**: 憲法 VI と spec の FR-010 がテストを求めている。単体テストと E2E を実装の前に書き、失敗することを確かめてから実装する。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - 済み: `/speckit-analyze` の観点で照らした（2026-12-20）: CRITICAL 0・HIGH 0・MEDIUM 0・LOW 1（S-01 が B になったら、R-03 の `popstate` の印をやめ、`useRevalidator` と送信の後の読み直しを分ける決まりを足す。T002・T004 を直す）。FR-001〜FR-010・SC-001〜SC-005 は、どれもタスクに対応がある。
> - 済み: plan の選択 S-01・S-02 と C-038 は、どれも推しどおりで承認（2026-12-20 Nao「72はおすすめでok」）。
> - 関門1を通った（2026-12-20）。
>
> **実装の後（2026-12-20）**
>
> - 単体テスト（Vitest 3,399 件・scripts 693 件）・型チェック・禁止パターン・マイグレーションの検査・本番のビルドとその検査が手元で通った。この作業環境には Chromium が無いので、E2E は CI に任せた。
> - CI の1回目（run 50662234545）は、新しい E2E の1件がお気に入りの応答の URL（`/favorites.data`）を待ち違えて落ちた（テストの誤り）。テストだけを直した2回目（run 50664374583、`6e5d477`）で check・e2e（1,189 件）・legacy-sql が成功した。
> - 2回目で再試行で通った2件: `oji-return` の「ログアウトすると捨てる」（F16 の PR の CI でも再試行で通っていた）と、`plan-reorder` の「同じ店が2回入った旅程表」。後者は、外した知らせが読み直しの途中で出る（`delete-button.tsx`）のに、テストが1回だけ読んで比べていたため。F19 で旅程表の詳細の読み直しが root と別の要求になり、待ちが少し延びた。テストを待って比べる形に直した（CI の後のコミット。テストだけなので流し直していない）。
> - 実装の中で決めたこと: 詳細の画面にはハートが無いので、US2 の場面 1 は「一覧で登録してから詳細へ移って戻る」にした。送信の終わりにも捨てる（送信の途中で読み直した値も持たない）。

> **共通の決まり**
>
> - 依存を足さない・外さない。マイグレーションを足さない。サーバーの loader と応答のヘッダーは変えない。必要が出たら止めて報告する。
> - push の前に、`pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm check:forbidden`・`pnpm typecheck`・`pnpm test`・`CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts` を流す。
> - CI（E2E 込み）は PR を見せる前に1回だけ流す（2026-12-20 Nao「ci減らして」）。撮影は足さない（見た目が変わらない）。
> - テストは合成データだけ。本文とコメントは日本語で、「表」と言わず「テーブル」と言う。
> - マージ済みの spec は直さない（flow-forward）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)

## Phase 1: Foundational（持つ・使う・捨てる）

- [X] T001 単体テスト `test/back-cache.test.ts`（R-07）: 持った1件を、`popstate` の印・履歴の印・URL・経路が合うときだけ返す。印を忘れた後（送信の後の読み直し・`useRevalidator`）・別の URL・別の経路・決めた長さを過ぎた・10件を超えて捨てた ものは返さない。全部捨てた後は返さず、捨てる前に初めて見た値は持ち直さない（世代）。root の判定（送信が無く、来た先が当たるときだけ読み直さない）。先に流して失敗を確かめる
- [X] T002 `app/lib/back-cache.ts` を作り、T001 を通す（R-01〜R-04）

## Phase 2: User Story 1 - 一覧に戻るとすぐ出る (Priority: P1) 🎯 MVP

- [X] T003 [US1] E2E `e2e/back-cache.spec.ts`（スマホの幅・日本語）: 一覧で20件にして下へ送る → 詳細 → 戻る で、`.data` の要求0件・同じ20件の順・スクロールの位置（SC-001・SC-003）。タグで絞った一覧でも0件。下のナビで開き直すと要求が出る（FR-005）。先に流して失敗を確かめる（手元に Chromium が無ければ CI の1回で確かめる）
- [X] T004 [US1] `app/root.tsx`: `shouldRevalidate` に当たる戻る・進むの判定、送信で全部捨てる、移動が済んだら `popstate` の印を忘れる（R-03・R-04）
- [X] T005 [US1] `app/routes/izakayas.tsx`: `clientLoader` と描いた後に持つ（R-02・R-03）

## Phase 3: User Story 2 - 変えた後に戻ると古い状態が出ない (Priority: P1)

- [X] T006 [US2] E2E: 一覧でお気に入りを登録 →「次の10件」→ 詳細 → 戻る でハートが登録済み（SC-004。場面 1・3）。旅程表の詳細 → 店の詳細でその旅程表に追加 → 戻る で足した店が出る（場面 2）
- [X] T007 [US2] T006 が通らなければ、R-04 の捨てるときを直す（詳細にはハートが無いので、場面 1 は一覧で登録してから詳細へ移る形にした）

## Phase 4: User Story 3 - 旅程表とマイページ (Priority: P2)

- [X] T008 [US3] E2E: 旅程表一覧 → 詳細 → 戻る、旅程表の詳細 → 店の詳細 → 戻る、マイページ → お気に入りの店 → 戻る で、`.data` の要求0件（SC-002）
- [X] T009 [US3] `app/routes/plans.tsx`・`plan.tsx`・`profile.tsx`: `clientLoader` と描いた後に持つ

## Phase 5: Polish

- [X] T010 [P] `docs/deviations.md` に C-038 と改訂履歴、`docs/architecture.md` に1行、ROADMAP の F19 の行と節
- [X] T011 既にある E2E で、戻った後の読み直しを前提にしているものを調べ、spec の動きに合わせて直す（直す要るものは無かった。CI で分かった `plan-reorder` の待ち方だけ直した）（`goBack` を使う `auth`・`error-notices`・`izakaya-list-more`・`izakaya-list-random`・`nearby`・`oji-return`・`plan-edit`・`plan-journey`・`profile`）
- [X] T012 検査を手元で流す（共通の決まり）
- [X] T013（CI）PR の前に CI を1回流す（run 50664374583、`6e5d477` で成功）。関門2で PR #86 を Nao に見せた（2026-12-20 Nao「両方ok」）。main は動いていなかったので乗せ直していない。F18（#71）が先に入っていれば main に乗せ直す（文書の重なりだけなら手元の型チェックと単体テストで確かめ、CI は流し直さない）
- [ ] T014 マージの後（Nao）: quickstart の 3 を staging で確かめ、`docs/staging-checks.md` に書く

## Dependencies

- T001 → T002 → Phase 2 → Phase 3・Phase 4（並べて書ける）→ Phase 5。
