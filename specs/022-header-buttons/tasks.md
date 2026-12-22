---

description: "Task list for F22 ヘッダーとボタンの管理画面らしさを抜く"
---

# Tasks: ヘッダーとボタンの管理画面らしさを抜く（F22）

**Input**: Design documents from `specs/022-header-buttons/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-06、文言の案、R-01〜R-07）, quickstart.md

**Tests**: 憲法 VI と spec の FR-014 がテストを求めている。単体テストを実装の前に書き、失敗することを確かめてから実装する。E2E も先に書く（この作業環境には Chromium が無いので、失敗の確かめは CI の1回に任せる）。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - 済み: `/speckit-analyze` の観点で照らし、設計に関わっていないサブエージェントのレビューを受けた（2026-12-22）: HIGH 2（「…」の置き方の具体化、E2E の直しの漏れ）と MEDIUM 5（ボタンの共通化で変わる画面、絵の色と FR-012、C-042 の S-06 と C-040、タグとボタンの見分け、この欄）は research.md・plan.md・spec.md・この tasks に直した。残りは CRITICAL 0・HIGH 0・MEDIUM 0・LOW 1（S-03 が B か C、S-06 が B になったら、T009・T010・T012 の中身を選んだ案に合わせて直す）。FR-001〜FR-014・SC-001〜SC-005 は、どれもタスクに対応がある。
> - 済み: plan の選択 S-01〜S-06・文言の案・C-042 は、どれも推しどおりで承認（2026-12-22 Nao「推しどおりでok」）。
> - 関門1を通った（2026-12-22）。

> **共通の決まり**
>
> - 依存を足さない・外さない。マイグレーションを足さない。サーバーの loader・action と応答のヘッダーは変えない。必要が出たら止めて報告する。
> - push の前に、`pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm check:forbidden`・`pnpm typecheck`・`pnpm test`・`CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts` を流す。
> - CI（E2E 込み）は PR を見せる前に1回だけ流す（2026-12-20 Nao「ci減らして」）。撮影は S-05 のとおり。
> - テストは合成データだけ。本文とコメントは日本語で、「表」と言わず「テーブル」と言う。
> - マージ済みの spec は直さない（flow-forward）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)

## Phase 1: Foundational（決まりと辞書）

- [X] T001 `docs/design.md` の 2（光を付ける所に看板）・4（角の丸み。S-02）・5（ボタンのテーブル、カードのボタン、「…」）・6（ヘッダーの看板と言語の切り替え、下の線をやめる）を先に直す（FR-013）
- [X] T002 `app/i18n/ja.ts`・`en.ts` に research.md の文言（`header.locale_label`・`plans.index.actions`）を足す。使わなくなる文言は T015 で外す
- [X] T003 [P] コントラストの単体テスト（`test/node/contrast.test.ts`）: `--foreground`・`--destructive`・`--accent-neon` を `--button-surface` の上で、`--primary-strong` を `--secondary` の上で 4.5:1（FR-012）。先に流して失敗（変数が無い）を確かめ、`app/app.css` に `--button-surface` を足して通す

## Phase 2: User Story 1 - 上の帯が看板に見える (Priority: P1) 🎯 MVP

- [X] T004 [US1] 単体テスト `test/site-header.test.tsx`（新しい。サーバーの描画）: 看板のリンク（トップ・言語つき・読み上げの名前はサイト名だけ）、ジョッキの絵の `aria-hidden`、ヘッダーに下の線の class が無い（S-01）、言語の枠の名前（`言語`／`Language`）と今の言語の `aria-current`（日本語と英語の両方）。先に流して失敗を確かめる
- [X] T005 [US1] E2E `e2e/header-buttons.spec.ts`（新しい。スマホの幅）: US1 の場面 1・2（看板を押すとトップ、「EN」で英語になり `aria-current` が移る）。パソコンの幅でナビが今のまま（場面 3）
- [X] T006 [US1] `app/components/neon-jug.tsx`（新しい）、`site-header.tsx`、`locale-link.tsx` の `LocaleSwitcher`（R-01・R-02）。T004 を通す

## Phase 3: User Story 2 - カードの下に枠のボタンが並ばない (Priority: P1)

- [X] T007 [US2] 単体テスト（`test/card-link-cards.test.tsx` に足す）: 居酒屋のカードに「詳細」のリンクが無い・ハートが 44px の丸いボタン、旅程表のカードの名前が詳細へのリンクで「見る」が無い、旅程表の詳細の店のカードに「詳細」が無い（S-06 の A）、カードを押したときの移動の元（`linkRef`）が名前のリンク。ボタンの種類の class（`ui/button.tsx`）に枠の線の色（`border-input`）と `font-medium` が無い。先に流して失敗を確かめる
- [X] T008 [US2] E2E（`e2e/header-buttons.spec.ts` に足す）: US2 の場面 1・2（「詳細」「見る」が無い、店名・カードを押して詳細へ、Tab で名前のリンクに止まる）
- [X] T009 [US2] `ui/button.tsx`（R-03。S-02。Google のログインのボタンは今の見た目を直に書いて残す）、`izakaya-card.tsx`・`favorite-button.tsx`・`plan-card.tsx`（名前のリンク）・`plan-item-card.tsx`（S-06）・`izakaya-list-toolbar.tsx`（S-04）。T007 を通す

## Phase 4: User Story 3 - 旅程表の「編集」「削除」は「…」の中 (Priority: P2)

- [X] T010 [US3] 単体テスト: 持ち主のカードだけに「…」（`<details>` の `summary`、読み上げの名前「{name}の操作」）、中に「編集」のリンク（`/plans/:id/edit`、言語つき）と「削除」、持ち主でないときは無い。先に流して失敗を確かめる
- [X] T011 [US3] E2E: US3 の場面 1〜4（「…」で開閉・カードの詳細へ移らない、「編集」、「削除」の確認とキャンセル、持ち主でないときは無い）。JavaScript を止めても「…」が開き「編集」へ移れる
- [X] T012 [US3] `plan-card.tsx` の持ち主の「…」（R-05。S-03 の A。`summary` は右上に absolute、中身は見出しと写真の間に流す、Esc で閉じる、旅程表一覧の格子は `items-start`）。T010 を通す

## Phase 5: 今のテストの直し

- [X] T013 今の E2E を新しい形に合わせて直す（確かめる中身は変えない）: `card-link`・`plans`・`plan-edit`・`plan-reorder`・`plan-journey`・`profile`・`izakayas`・`izakaya-detail`・`izakaya-list-more`・`izakaya-list-random`・`back-cache`・`opening-hours`・`error-notices`・`in-page-actions`（店のカードの「詳細 店名 n番目」、一覧の「削除」は「…」を開いてから）・`screenshots`（既存の「削除」）・`contrast`（旅程表一覧は「…」を開いた形も）、`e2e/helpers/f4-screens.ts`・`oji.ts`
- [X] T014 今の単体テストのうち、「詳細」「見る」・ボタンの class を見るもの（`test/card-link-cards.test.tsx`・`test/izakayas-page.test.tsx` ほか）を直す

## Phase 6: Polish

- [X] T015 [P] 使わなくなった文言（`izakayas.index.details`・`plans.index.show`、S-06 が A なら `plans.show.show`）を辞書から外す。`docs/deviations.md` に C-042 と改訂履歴、ROADMAP の F22 の行と節、`docs/STATUS.md`
- [X] T016 [P] `e2e/screenshots.spec.ts` に `@f22` の6枚（S-05 の A のとき）
- [X] T017 検査を手元で流す（共通の決まり）
- [X] T018（CI）PR の前に CI を1回流す（run 50967029543、`0bbae73` で成功）。撮影のワークフローを `@f22` で1回（run 50967032758）。関門2で PR #98 を Nao に見せた（2026-12-22 Nao「ok」）
- [ ] T019 マージの後（Nao）: quickstart の 3 を staging で確かめ、`docs/staging-checks.md` に書く

## Dependencies

- Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5 → Phase 6。T009 のボタンの種類の直しで画面全部の見た目が変わるので、Phase 3 の後に Phase 5 の E2E の直しをまとめる。T005・T008・T011・T013 の E2E は、手元で流せないので CI の1回でまとめて確かめる。
