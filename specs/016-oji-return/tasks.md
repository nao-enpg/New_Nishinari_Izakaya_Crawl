---

description: "Task list for F16 西成おぢのおすすめに戻れる"
---

# Tasks: 西成おぢのおすすめに戻れる（F16）

**Input**: Design documents from `specs/016-oji-return/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-03、R-01〜R-07）, quickstart.md

**Tests**: 憲法 VI と spec の FR-012 がテストを求めている。単体テストと E2E を実装の前に書き、失敗することを確かめてから実装する。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - 済み: `/speckit-analyze` の観点で照らした（2026-12-20）: CRITICAL 0・HIGH 0・MEDIUM 0・LOW 1（S-02 が B になったら、R-02 の書くときを「詳細を見る」だけに絞り、T005・T010 を直す）。FR-001〜FR-012・SC-001〜SC-005 は、どれもタスクに対応がある。
> - 済み: plan の選択 S-01〜S-03 と A-005 の変更は、どれも推しどおりで承認（2026-12-20 Nao「あとは両方おけ」）。
> - 関門1を通った（2026-12-20）。
>
> **実装の後（2026-12-20）**
>
> - 単体テスト（Vitest 3,367 件・scripts 693 件）・型チェック・禁止パターン・マイグレーションの検査が手元で通った。
> - この作業環境には Chromium が無いので、E2E は CI の1回に任せた（T013）。
> - 実装の中で決めたこと: 「詳細を見る」以外で離れたとき（下のナビなど）に開き直したときのフォーカスは見出し（持った値の `focusShopId` が null）。自分で閉じたときの判定は、Radix の `onOpenChange(false)`（画面の移動で閉じるのは別の道なので捨てない）。新しい相談の部品のテスト（T003・T008 の「口を呼ばない」「捨てる」）は、相談のフック〈root の loader と Radix の Sheet を使う〉を偽の DOM で描けないので、E2E（T007・T010）で確かめる。
>
> **共通の決まり**
>
> - 依存を足さない・外さない。マイグレーションを足さない。必要が出たら止めて報告する。
> - push の前に、`pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm check:forbidden`・`pnpm typecheck`・`pnpm test`・`CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts` を流す。
> - CI（E2E 込み）は PR を見せる前に1回だけ流す（2026-12-20 Nao「ci減らして」）。撮影は足さない（見た目が変わらない）。
> - テストは合成データだけ。本文とコメントは日本語で、「表」と言わず「テーブル」と言う。
> - マージ済みの spec（`specs/010-oji-consult/`・`specs/014-in-page-actions/` など）は直さない（flow-forward）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)

## Phase 1: Foundational（持つ値）

- [X] T001 [P] 単体テスト `test/oji-return-state.test.ts`（R-06）: 作る（鍵の一覧が決めた値だけ。`othersLoading`・`othersError` を除く。SC-005）、読む（壊れた JSON・版の違い・型の違い・範囲の外・店の無い回・余分な鍵を捨てる）、開き直すかの決まり（`location.key`・`pathname + search`・言語・ログイン・`"default"`・ボタンを出す画面）、`sessionStorage` が例外を投げても止まらない。先に流して失敗を確かめる
- [X] T002 `app/lib/oji/return-state.ts` を作り、T001 を通す（R-01・R-03）

## Phase 2: User Story 1 - 戻ると同じ結果に戻れる (Priority: P1)

- [X] T003 [US1] 部品のテスト `test/oji-sheet-return.test.tsx`: 渡した状態で開くと相談の口を呼ばない（`fetch` が0回）・同じ店名と理由が出る・「ほかの店も」の残りの回数が保たれる。おすすめの状態になると書く、「詳細を見る」で `focusShopId` を書く。フォーカスが押したリンク（無ければ見出し）。先に失敗を確かめる
- [X] T004 [US1] 開き直す側の決まりは `shouldReopenOji` の単体テスト（T001）で確かめた。OjiButton そのもの（Radix の Sheet と root の loader）は偽の DOM で描けないので、開き直すことは E2E（T007）で確かめる
- [X] T005 [US1] `app/components/oji-sheet.tsx`: `useOjiConsultation` に渡された状態で始める入口、おすすめの状態で書く（送っている間は書かない）、「詳細を見る」で書く、`onOpenAutoFocus` で R-04 のフォーカス
- [X] T006 [US1] `app/components/oji-button.tsx`: 画面の移動とハイドレーションの後に読み、合えば開いて状態を渡す（R-03）
- [X] T007 [US1] E2E `e2e/oji-return.spec.ts`: US1 の場面 1・2・4（2回続けて）・3（戻ったシートで「追加」が F14 のまま）、戻った後の `/oji/*` の要求が0件（SC-002）、フォーカス（FR-005）。英語の1つ

## Phase 3: User Story 2 - 開き直さないとき (Priority: P1)

- [X] T008 [US2] 部品のテスト: 新しい相談（開いたとき・「もう一度相談する」）で捨てる、自分で閉じたら捨てる、ログインしていなければ捨てる。先に失敗を確かめる
- [X] T009 [US2] `oji-sheet.tsx`・`oji-button.tsx` に捨てるときを入れる（R-02）
- [X] T010 [US2] E2E: US2 の場面 1〜3（自分で閉じた後・下のナビで新しく開いたとき・ログアウトの後。SC-004）

## Phase 4: Polish

- [X] T011 [P] `docs/deviations.md` の A-005 に Issue #68 の変更と改訂履歴、`docs/architecture.md` のおぢの節に1行、ROADMAP の F16 の行と節
- [ ] T012 検査を手元で流し（共通の決まり）、変えた E2E（`oji-return`・`oji-consult`・`oji-variety`・`in-page-actions`）を手元の Chromium で先に流す
- [X] T013（CI）PR の前に CI を1回流す（run 50631514903、`e441f6f` で check・e2e・legacy-sql が成功）。関門2で PR #84 を Nao に見せた（2026-12-20 Nao「ok」）。F15（#83）の後の main に乗せ直した（ROADMAP と差分台帳の重なりだけ。台帳は v0.41 に付け直した。手元の型チェックと単体テストで確かめ、CI は流し直していない）
- [ ] T014 マージの後（Nao）: quickstart の 3 を staging で確かめ、`docs/staging-checks.md` に書く

## Dependencies

- T001 → T002 → Phase 2 → Phase 3 → Phase 4。T003・T004 は T002 の後に並べて書ける。
