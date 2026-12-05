# Implementation Plan: 基盤と静的ページ（F1）

**Branch**: `claude/busy-turing-qetrqu` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-foundation/spec.md`（Parent roadmap: ROADMAP.md → entry F1）

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

どの画面にも共通の枠（ヘッダー、フラッシュの表示場所、本文、トップだけのフッター）と、DB を使わない画面（トップ・問い合わせ・利用規約・プライバシーポリシー・404/500 のエラーページ）を、日本語と英語、藍の配色のライト／ダークで作る。

作り方の要点:

- 雛形（React Router 8 のフレームワークモード、SSR、Cloudflare Workers）を土台に、試作（poc/local の型付き辞書と Worker の入口、poc/ui の藍の配色と shadcn/ui の設定）を取り込む。
- 表示言語は URL の `?locale=` だけで決め（要求ごと）、サイト内のリンクは部品で言語を保つ。訳語は自前の型付き辞書で、抜けは型チェックで分かる。
- Worker の入口で、HTTPS への転送、セキュリティヘッダー、許可した項目だけの要求のログを1か所で扱う。Cloudflare の自動の要求のログは切る。
- 計測（GA4）は本番だけで、page_view を自前で1回ずつ送る。staging は noindex。
- テストの基盤（Workers 上と Node 上の Vitest、Playwright の E2E と画面の撮影、axe と配色の計算によるコントラストの検査）を作り、CI に E2E を足す。
- F1 の plan はシステム全体の設計を兼ね、`docs/architecture.md` に写す（FR-030）。スキーマ・認証・CSRF は方針だけ。

技術の比較と決定は [research.md](research.md)。**関門1で Nao が承認する選択は S-01〜S-08**（下の「Selections for Gate 1」）。

## Technical Context

**Language/Version**: TypeScript 6.0（`package.json` で固定）。実行は workerd（Cloudflare Workers）。Node 26（CI と手元の道具）

**Primary Dependencies**: React Router 8.5（フレームワークモード、SSR）、React 19.3、Vite 8 と `@cloudflare/vite-plugin`、Tailwind CSS v4、shadcn/ui（F1 で `radix-ui`・`class-variance-authority`・`cn`・`lucide-react`・`tw-animate-css`・`shadcn` を足す。research.md R-16）

**Storage**: なし（F1 は D1 を使わない。`DB` のバインディングは雛形のまま残す）。フラッシュは Cookie（research.md R-08）

**Testing**: Vitest 5.1 と `@cloudflare/vitest-plugin`（Workers 上）、Vitest（Node 上。設定と配色の計算。`jsonc-parser` で `wrangler.jsonc` を読む）、Playwright 1.65（Chromium。E2E と画面の撮影）、`@axe-core/playwright`（コントラスト）

**Target Platform**: Cloudflare Workers。Free プラン（CPU 10ms／要求）。有料プランへの加入の時期は Nao が決める（STATUS.md T7）。ブラウザは今の主なもの（AVIF と `image-set()` を読めるもの。読めないときは JPEG）

**Project Type**: Web アプリ（SSR の1つのプロジェクト。フロントとサーバーを分けない）

**Performance Goals**: 4G の回線でトップの見出しとカードが3秒以内に見える（SC-006。遅い 4G 相当の模擬で E2E が測る。research.md R-18）。Worker の CPU 時間が1要求 10ms 以内（Free プラン）

**Constraints**: F1 の画面は D1 にも外部にも問い合わせない（research.md R-15）。静的ファイルは1ファイル 25MiB まで（最大は背景の AVIF で 1MB 未満の見込み）。秘密を `VITE_` に入れない。ログに憲法 III の禁じる値を出さない

**Scale/Scope**: 画面5つ（エラーページは2種類）× 2言語 × ライト／ダーク。月 500 PV の見込み（費用の試算）

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. Legacy Parity | 合格 | spec の Legacy Coverage で、F1 の台帳の項目をすべて要件か差分台帳の ID に対応させた。差分（D-007〜D-009、D-019〜D-023、D-026、C-008、C-010、C-013、C-014、C-016、C-017）はすべて承認・承認済み。Q-003・Q-006・Q-007 は clarify で決定済み。X 表（D-X03・D-X06・D-X07）は作らない（FR-018、R-14）。URL は現行のまま（[contracts/routes.md](contracts/routes.md)） |
| II. Data Integrity on D1 | 対象外 | F1 は D1 を使わない。方針だけ research.md R-17 と `docs/architecture.md` に書く |
| III. Security & Privacy | 合格 | セキュリティヘッダー（R-03）、HTTPS の転送（R-02）、ログの項目を許可制にし invocation logs を切る（S-07）、CSRF の方式を決めた（R-17。作るのは F3）、秘密を使わない（R-07）、撮影は合成データ（F1 はデータが無い）。フラッシュの Cookie は文言を持たず、許可した値だけを読む（R-08） |
| IV. Google Terms & External APIs | 合格 | F1 は Maps を使わない。外部（GA・Google Fonts・Google フォーム）が失敗しても画面は止まらない（FR-028、R-10、S-01） |
| V. Bilingual ja/en | 合格 | 型付き辞書（R-04）、要求ごとの言語と言語を保つリンク（S-05・R-05、[contracts/locale.md](contracts/locale.md)）、`<html lang>`、規約・プライバシーは Q-006 のとおり日本語だけ |
| VI. Test Coverage | 合格 | 受け入れシナリオごとの E2E（FR-032）、HTTP の応答のテスト（FR-033）、フラッシュの部品のテスト（FR-034）、コントラストの自動の検査（FR-035、R-13）。テストの差し替え（偽の測定 ID、`/__e2e/server-error`）は e2e の環境だけで効き、staging と本番で効かないことをテストする（R-07・R-11） |
| Technology & Platform | 合格（注記あり） | 構成は憲法の表のまま。ライブラリを足す理由は R-16。自前の層は型付き辞書（T1 で決定）と `LocaleLink`（D-008 を防ぐ最小の部品。R-05）だけ。Workers の制約の見積もりは R-15。Free で動かすこと（T7。2026-12-05 決定）は、憲法 v1.0.2（この PR で改定。Nao が承認）の「有料プランへの加入の時期は Nao が決め、それまでは Free」に合う。F1 は Free の CPU 10ms に収まる作りにした（R-15） |
| Workflow & Gates | 合格 | spec の `Input` に ROADMAP の ID がある。関門1の選択（S-01〜S-08）を Nao の承認に回す。チェックリストの印は Nao が付ける |

**Post-design re-check（Phase 1 の後）**: 合格。contracts・data-model で新しく決めたこと（Cookie `flash`、要求のログの項目、E2E 用の経路と環境）は、上の III と VI の根拠に含めた。違反は無い。

## Selections for Gate 1

関門1で Nao が承認する。中身と比べた案は [research.md](research.md)。

| ID | 選択 | おすすめ |
| --- | --- | --- |
| S-01 | フォント | BIZ UDPGothic を続ける（Google Fonts、`display=swap`。CSS は描画を止めない読み方。独立レビューの R8 で追記） |
| S-02 | アイコン | Font Awesome をやめ、lucide にする（X と Google のロゴは現行の画像） |
| S-03 | 計測 | 本番だけで送る。page_view は自前で送り、P7 の前に GA の「ブラウザの履歴イベントに基づくページの変更」を Nao がオフにする |
| S-04 | staging の noindex | staging の応答に `X-Robots-Tag: noindex, nofollow`。`robots.txt` は全環境で全許可 |
| S-05 | 言語の指定の規則 | 小文字の `ja`・`en` だけ有効、ほかは日本語。重複は最後の値。リンクにはいつも `?locale=` |
| S-06 | apple-touch-icon | OGP 画像のジョッキを切り出して 180×180 |
| S-07 | Workers Logs | 自動の要求のログを切り、許可した項目だけを1行出す |
| S-08 | 背景画像 | 幅 1280・2560 の AVIF と JPEG を1回だけ作って置く |

## Project Structure

### Documentation (this feature)

```text
specs/001-foundation/
├── spec.md
├── plan.md              # この文書
├── research.md          # 比較と決定（S-01〜S-08、R-01〜R-18）
├── data-model.md        # 表示言語・辞書・フラッシュ・ログの形
├── quickstart.md        # 確かめ方
├── contracts/
│   ├── routes.md        # URL の互換表（R01〜R37）と F1 の経路
│   ├── locale.md        # 表示言語の決め方とリンク
│   ├── http.md          # Worker の入口・ヘッダー・Cookie・ログ
│   └── head.md          # <head> の中身と計測
├── checklists/
│   ├── requirements.md  # spec の自己点検
│   └── review.md        # /speckit-checklist で作る（Nao が印を付ける）
├── screenshots/         # pnpm screenshots で作る
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
app/
├── root.tsx                    # Layout（<html lang>・<head>・ヘッダー・フラッシュ）、loader、middleware（フラッシュ）、ErrorBoundary、meta・links
├── entry.server.tsx            # 失敗のログ（handleError・onError）、405 を 404 に（R-11）
├── routes.ts                   # 経路の表（contracts/routes.md）
├── app.css                     # Tailwind と藍の配色（ライト／ダーク）
├── routes/
│   ├── home.tsx                # /（フッターはここだけ）
│   ├── contact.tsx             # /contact
│   ├── terms.tsx               # /terms
│   ├── privacy-policy.tsx      # /privacy_policy
│   ├── e2e-server-error.tsx    # /__e2e/server-error（e2e だけ 500）
│   └── not-found.tsx           # *（404）
├── components/
│   ├── ui/                     # shadcn/ui（button・card・input・textarea・label・alert）
│   ├── site-header.tsx
│   ├── site-footer.tsx
│   ├── flash-message.tsx
│   ├── locale-link.tsx         # LocaleLink と言語の切り替え
│   ├── analytics.tsx           # GA4 の読み込みと page_view
│   ├── error-page.tsx          # 404・500 の本文
│   ├── photo-background.tsx    # トップと問い合わせの写真の背景（実装で足した）
│   └── legal-document.tsx      # 規約とプライバシーポリシーの本文の枠（lang="ja"。実装で足した）
├── content/
│   ├── terms.tsx               # 利用規約の本文（日本語だけ。C-010 の追記を含む）
│   └── privacy-policy.tsx      # プライバシーポリシーの本文（同上）
├── i18n/
│   ├── index.ts                # Locale・Messages・getLocale・withLocale・useLocale・useT
│   ├── ja.ts                   # 正
│   └── en.ts                   # satisfies Messages
└── lib/
    ├── utils.ts                # cn
    ├── meta.ts                 # buildMeta（<head> の中身）
    ├── flash.server.ts         # Cookie の読み書き
    ├── e2e-route.server.ts     # /__e2e/server-error の判定（APP_ENV を引数で受ける。実装で足した）
    └── env.server.ts           # cloudflare:workers の env を読む（APP_ENV・GA_MEASUREMENT_ID）

workers/
├── app.ts                      # 入口: handler.ts の handleRequest に、APP_ENV と React Router を渡すだけ
├── handler.ts                  # 入口の順序: HTTPS → (/__/auth/* は F3) → React Router → ヘッダーとログ（実装で app.ts から分けた。テストしやすくするため）
├── security-headers.ts         # ヘッダーを付ける・HTTPS への転送
└── request-log.ts              # 許可した項目だけのログ

public/
├── _headers                    # 静的ファイルのセキュリティヘッダー
├── robots.txt
├── favicon.ico
├── apple-touch-icon.png
└── images/                     # 背景（AVIF・JPEG）、カード、ogp.png、x-logo.svg、Google のボタン、README.md（変換の手順）

test/                           # Vitest（Workers 上）
├── i18n.test.ts
├── i18n-typecheck.ts           # en のキーの欠けが型エラーになることの確認
├── locale-link.test.tsx
├── security-headers.test.ts
├── request-log.test.ts
├── flash.test.tsx
├── meta.test.ts                # buildMeta（US4）
├── e2e-route-guard.test.ts
└── node/                       # Vitest（Node 上）
    ├── wrangler-config.test.ts
    └── contrast.test.ts

e2e/                            # Playwright
├── fixtures.ts                 # 外部への通信を止める・言語と配色の切り替え
├── top.spec.ts                 # US1
├── locale.spec.ts              # US1（切り替えとリンク）
├── static-pages.spec.ts        # US2
├── errors.spec.ts              # US3
├── head-and-analytics.spec.ts  # US4
├── performance.spec.ts         # SC-006（遅い 4G 相当で3秒以内）
├── headers.spec.ts             # セキュリティヘッダー（静的ファイルを含む）
├── contrast.spec.ts            # axe（ライト／ダーク）
└── screenshots.spec.ts         # pnpm screenshots（ふだんは流さない）

playwright.config.ts
components.json                 # shadcn/ui の設定（poc/ui と同じ）
wrangler.jsonc                  # env.e2e を足す（手元の D1 も）。vars と invocation_logs を環境ごとに書く
tsconfig.test.json              # test/node/ を外す（Node の型で別に検査する）
vitest.config.ts                # include に *.test.tsx
vitest.scripts.config.ts        # include に test/node/
.github/workflows/ci.yml        # e2e のジョブを足す
docs/architecture.md            # システム全体の設計（この plan から写す）
```

**Structure Decision**: 1つのプロジェクトのまま（雛形と同じ）。画面は `app/`、Worker の入口とその周りは `workers/`、Workers 上のテストは `test/`、Node 上のテストは `test/node/`、ブラウザのテストは `e2e/`。全体の設計の正は `docs/architecture.md` に置き、F2 以降の plan はそれに合わせる（憲法）。

### CI に足すもの（FR-031）

- `ci.yml` に `e2e` のジョブを足す: 依存のインストール → `pnpm exec playwright install --with-deps chromium` → `pnpm test:e2e`。失敗したら Playwright の報告を artifact に残す。CI を動かす時（手動）は変えない（T19 で扱う）。
- `package.json` に `test:e2e`・`screenshots`・`build:e2e`（`CLOUDFLARE_ENV=e2e react-router build`）を足す。
- `check` のジョブは、Node 上のテスト（`test/node/`）を `pnpm test` の中で流すので変えない。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反は無い。憲法の SHOULD から外れる候補として、自前の部品を次の表に記録する。

| 項目 | なぜ要るか | より簡単な案を採らない理由 |
| --- | --- | --- |
| 型付き辞書（`app/i18n/`） | 訳の抜けを型で防ぐ（FR-011） | ライブラリは版が衝突した（技術検証 g）。T1 で決定 |
| `LocaleLink` | すべての内部リンクに言語の指定を付ける（D-008） | `Link` に毎回 `withLocale` を書くと、付け忘れを防げない |
| 要求のログの関数（`workers/request-log.ts`） | 憲法 III の禁止を確実に守る（S-07） | 自動のログは Cookie などを記録しうる |
