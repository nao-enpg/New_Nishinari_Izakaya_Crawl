# Implementation Plan: ホーム画面に追加（PWA）の導線とアイコン（F21）

**Branch**: `feat/f21-pwa-install` | **Date**: 2026-12-21 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/021-pwa-install/spec.md`（Parent roadmap: ROADMAP.md → entry F21。Issue #7）

## Summary

manifest（`public/manifest.webmanifest`）とアイコン（案C のネオン文字「西成泥酔」）を足し、head にリンクを出す。トップの入口のカードの下とマイページの一番下に「ホーム画面に追加」のカードを置き、押すとブラウザの追加の確認、出せないときは端末ごとの手順を下から出るシートで見せる。service worker は入れない（S-01 の A）。

## Technical Context

**Language/Version**: TypeScript 6.0。実行は workerd とブラウザ。CI は Node 26

**Primary Dependencies**: React Router 8.5、radix-ui（今の Sheet）。**依存は足さない**

**Storage**: なし（D1 は触らない。マイグレーションなし。ブラウザにも何も保存しない）

**Testing**: Vitest 5.1（判定の関数と manifest）と Playwright（UA・表示の形・偽の `beforeinstallprompt`）

**Target Platform**: Cloudflare Workers（Free）と静的ファイルの配信。スマホ優先（iPhone の Safari を重く見る）

**Performance Goals**: Worker の CPU は増えない（manifest とアイコンは静的ファイル）。画面ごとに増えるのは head のリンク3つと、カードの小さな部品だけ

**Constraints**: CSP（A-003）を変えない。一覧の HTML をキャッシュしない方針（P7）を変えない。押せる大きさ 44px

**Scale/Scope**: 新しいファイルは manifest、アイコン4つ、判定の関数、確認のイベントの置き場、カードの部品。変えるファイルは `root.tsx`・`home.tsx`・`profile.tsx`・辞書（ja・en）・テスト・文書

## Constitution Check

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | 現行に無い追加なので、差分台帳に A-006 を足す（関門1で承認）。apple-touch-icon は C-014 のまま、絵を替える |
| II. Data Integrity on D1 | 触らない |
| III. Security & Privacy | CSP・セキュリティヘッダーは変えない（manifest は `default-src 'self'` で取れる。静的ファイルには `_headers` が付く）。利用者のデータを送らない・保存しない。UA の判定はブラウザの中だけ |
| IV. Google の規約 | 関係なし |
| V. Bilingual | カードとシートの文言は ja・en の辞書。manifest の名前は両方の言語で同じサイト名 |
| VI. Test Coverage | 判定の関数と manifest の単体テスト、E2E（head・配信・カード・シート・偽の確認・表示の形・アプリ内ブラウザ・service worker なし）を先に書く |
| Platform Constraints | 依存を足さない。Free の CPU の内 |

違反なし。Complexity Tracking は無し。

## Selections for Gate 1

[research.md](research.md) の S-01〜S-04。

- **S-01 service worker**: A（おすすめ。入れない）／B（何もキャッシュしない最小のものを入れる）
- **S-02 パソコン**: A（おすすめ。ブラウザが確認を出せるときだけ）／B（出さない）
- **S-03 ファビコン**: A（おすすめ。今のジョッキのまま）／B（アイコンC の1文字に替える）
- **S-04 アイコンC の作り方**: A（おすすめ。文字を大きく・芯を明るく・光を細く）／B（最初の案のまま）

### Nao に知らせること

- iPhone のホーム画面から開くと、Safari とログインが別になる（最初の1回はログインし直し）。シートにも一文で書く。
- Android の Chrome が自分から確認を出すかは版による（S-01 の A のとき）。出ないときもカードから手順を出す。
- 文言（カードの説明・ボタン・シートの見出し・手順・注意）は実装の中で ja・en の文案を出し、関門2で承認をもらう。
- CI（E2E と撮影）は、PR を見せる前に1回だけ、Nao の許可を取って流す。
- P7 の1日目と2日目の間は main にアプリの変更を入れないので、マージの時期はその決まりに合わせる。

## Project Structure

### Documentation (this feature)

```text
specs/021-pwa-install/
├── spec.md
├── plan.md
├── research.md
├── quickstart.md
├── checklists/
│   └── requirements.md
└── tasks.md
```

軽めの spec なので、data-model.md と contracts/ は作らない（manifest の中身は spec の FR-001 と research.md の R-01）。

### Source Code (repository root)

```text
public/manifest.webmanifest                 # 新規。FR-001
public/icons/icon-192.png                   # 新規。案C（ふつう）
public/icons/icon-512.png                   # 新規。案C（ふつう）
public/icons/icon-maskable-512.png          # 新規。案C（切り抜き用）
public/apple-touch-icon.png                 # 絵を案C に替える（URL は同じ）
public/images/README.md                     # アイコンの作り方（R-06）
app/root.tsx                                # manifest のリンク・iPhone の名前・確認のイベントの置き場の読み込み
app/lib/pwa/install-guide.ts                # 新規。decideInstallGuide（R-03）
app/lib/pwa/install-prompt.client.ts        # 新規。beforeinstallprompt・appinstalled の置き場（R-04）
app/components/install-guide-card.tsx       # 新規。カードとシート（R-05）
app/routes/home.tsx                         # 入口のカードの下に置く
app/routes/profile.tsx                      # LegalLinks の直前に置く
app/i18n/ja.ts・app/i18n/en.ts              # pwa_install の文言
test/pwa-install-guide.test.ts              # 新規。判定の関数
test/node/pwa-manifest.test.ts              # 新規。manifest の中身とアイコンの大きさ
e2e/pwa-install.spec.ts                     # 新規。カード・シート・偽の確認・表示の形・アプリ内ブラウザ・JS なし・service worker なし
e2e/head-and-analytics.spec.ts              # head のリンクを足す
e2e/headers.spec.ts                         # 静的ファイルの型の表に manifest とアイコンを足す
e2e/screenshots.spec.ts                     # @f21 の撮影
docs/deviations.md                          # A-006（v0.45）
docs/architecture.md・docs/design.md        # PWA の節、導線のカードとアイコン
ROADMAP.md・docs/STATUS.md                  # F21 の行、T28
```

### CI に足すもの

無し（今の `check`・`e2e` に入る）。

## Complexity Tracking

無し。
