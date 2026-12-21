---

description: "Task list for F21 ホーム画面に追加（PWA）の導線とアイコン"
---

# Tasks: ホーム画面に追加（PWA）の導線とアイコン（F21）

**Input**: Design documents from `specs/021-pwa-install/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-04、R-01〜R-09）, quickstart.md

**Tests**: 憲法 VI と spec の FR-011 がテストを求めている。判定の関数と manifest の単体テスト、E2E を実装の前に書き、失敗することを確かめてから実装する（E2E の失敗は、この作業環境に Chromium が無いので CI で確かめる）。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - 済み: 関門1で Nao が S-01〜S-04 と A-006 を推しどおり承認（2026-12-21 Nao「両方ok」）。手元に依存を入れることも同じ答えで承認。
> - CI（E2E を含む）と撮影は、流す前に毎回 Nao の許可を取る（2026-12-21 Nao「CIは許可制にしてください。無料枠がなくなる。」）。PR を見せる前に1回にまとめる。
>
> **実装の後（2026-12-21）**
>
> - 手元の検査（T014）: `pnpm typecheck`・`pnpm test`（Vitest 3,465 件と 699 件）・`pnpm check:forbidden`・`CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts` が通った（Node 22.24.0。この作業環境の Node）。E2E と撮影は、この作業環境に Chromium が無いので CI で流す（Nao の許可を取って1回）。
> - テストを先に書き、実装の前に単体テストが失敗すること（判定の関数と置き場・manifest が無い）を確かめた。
>
> **共通の決まり**
>
> - 依存を足さない。マイグレーションを足さない。必要が出たら止めて報告する。
> - テストと撮影は合成データだけ。本文とコメントは日本語で、「表」と言わず「テーブル」と言う。
> - マージ済みの spec は直さない（flow-forward）。辞書・差分台帳・ROADMAP・撮影の除外の行は、マージの前に main に乗せ直す。

## Phase 1: Setup

- [X] T001 差分台帳に A-006（ホーム画面に追加の manifest・アイコン・導線。service worker なし）を足し、v0.45 にする（`docs/deviations.md`）。ROADMAP に F21 の行と詳細を足し（`ROADMAP.md`）、STATUS の T28 を F21 に替える（`docs/STATUS.md`）
- [X] T002 アイコンを作る: RocknRoll One と Pillow で、S-04 の決まりの `public/icons/icon-192.png`・`icon-512.png`・`icon-maskable-512.png` と、`public/apple-touch-icon.png`（180px）を作る。作り方（スクリプトと設定）と古いジョッキの履歴を `public/images/README.md` に書く

## Phase 2: Tests first（US1・US2）

- [X] T003 [P] [US1] 単体テスト `test/pwa-install-guide.test.ts`: `decideInstallGuide` が、standalone・アプリ内ブラウザ（A-002 の一覧）・確認あり・iPhone・iPad（`Macintosh` と `maxTouchPoints > 1` を含む）・iPhone の Chrome・Android・パソコンで、`hidden`・`prompt`・`ios`・`android` を正しく返す
- [X] T004 [P] [US2] Node のテスト `test/node/pwa-manifest.test.ts`: `public/manifest.webmanifest` の値が FR-001 どおりで、書いたアイコンのファイルがあり、PNG の大きさが書いた大きさと合い、`apple-touch-icon.png` が 180px である
- [X] T005 [P] [US2] E2E: `e2e/head-and-analytics.spec.ts` に、どの画面の head にも manifest のリンク（`crossorigin="use-credentials"`）と `apple-mobile-web-app-title` があることを足す。`e2e/headers.spec.ts` の静的ファイルの型の表に `/manifest.webmanifest`（`application/manifest+json`）と `/icons/*.png`（`image/png`）を足す
- [X] T006 [P] [US1] E2E `e2e/pwa-install.spec.ts`: iPhone の UA と 390×844 でトップとマイページ（合成データのログイン）にカード、押すと iPhone の手順のシート、閉じるとボタンにフォーカス（ja・en）。Android の UA で Android の手順。偽の `beforeinstallprompt` で `prompt` が1回呼ばれ、`appinstalled` でカードが消え、2回目は Android の手順。standalone の形とアプリ内ブラウザの UA と JavaScript なしでカードが無い。どの画面でも service worker の登録が0件

## Phase 3: US2 manifest と head（P1）

- [X] T007 [US2] `public/manifest.webmanifest` を FR-001 どおりに作る
- [X] T008 [US2] `app/root.tsx`: links に manifest（`crossOrigin: "use-credentials"`）、head に `apple-mobile-web-app-title`、`install-prompt.ts` の読み込み

## Phase 4: US1 導線（P1）

- [X] T009 [US1] `app/lib/pwa/install-guide.ts`（`decideInstallGuide`。R-03）と `app/lib/pwa/install-prompt.ts`（イベントの置き場と購読。R-04）
- [X] T010 [US1] 辞書 `app/i18n/ja.ts`・`app/i18n/en.ts` に `pwa_install`（カードの説明・ボタン・シートの見出し・手順・注意・閉じる）。文案は関門2で Nao が承認
- [X] T011 [US1] `app/components/install-guide-card.tsx`（カードとシート。R-05）と、`app/routes/home.tsx`（入口のカードの下）・`app/routes/profile.tsx`（LegalLinks の直前）に置く

## Phase 5: 仕上げ

- [X] T012 文書: `docs/architecture.md`（PWA の節。静的ファイル・head・service worker なし）、`docs/design.md`（導線のカードとアイコン）
- [X] T013 撮影 `e2e/screenshots.spec.ts` に `@f21`（トップ・マイページのカード、iPhone と Android のシート。スマホ × ja・en）。ほかの機能の撮影の除外の行に `@f21` を足す
- [X] T014 手元の検査（`pnpm typecheck`・`pnpm test`・`pnpm test:scripts`・`pnpm check:forbidden`・`CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts`）
- [X] T015 コードの独立したレビュー（サブエージェント）と converge
- [X] T016 (Nao) CI（`check`・`e2e`・`legacy-sql`）と撮影 `@f21` を、Nao の許可を取って1回流す（2026-12-21 Nao「CIだけ流して」。run 50803476984 で head のテスト12件のほかは通過。撮影は流さない。テストの直しの後の CI は Nao「2 CIなしでマージ」で流さない）
- [X] T017 (Nao) 関門2: PR を見せ、文言・撮影・アイコンの見本の承認をもらってマージ。Issue #7 を閉じる（2026-12-21 Nao「2 CIなしでマージ」。文言は推しどおり承認）
- [ ] T018 (Nao) マージの後の staging での確認（quickstart の 3）

## Dependencies

- T001・T002 → T003〜T006（テスト）→ T007〜T011（実装）→ T012〜T018。
- T003・T004・T005・T006 は別のファイルなので並べてよい。
