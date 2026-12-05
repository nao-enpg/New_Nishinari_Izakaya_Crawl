---

description: "Task list for F1 基盤と静的ページ"
---

# Tasks: 基盤と静的ページ（F1）

**Input**: Design documents from `specs/001-foundation/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/（routes・locale・http・head）, quickstart.md

**Tests**: 憲法 VI と spec の FR-032〜FR-035 がテストを求めている。ドメインのロジックのテスト（Phase 2）と各ユーザーストーリーの E2E は、その実装のタスクより前に置く。テストは先に書き、失敗することを確かめてから実装する。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **⚠️ 始める条件**: 関門1で Nao が plan の選択 **S-01〜S-08** を承認し、`checklists/review.md` の項目に印を付けるまで、Phase 1 を始めない。選択が変わったら、このファイルを直してから始める。
>
> **共通の決まり**
>
> - 依存の版は、実装のときに公開から1日以上たった版を選び、`package.json` に `^` なしで書く（CLAUDE.md。候補は research.md R-16）。
> - 作業環境の外でする作業（Nao の PC、Nao の承認、CI の実行）は、説明の頭に「（Nao）」「（CI）」と書いた。そこで止まり、頼むことを Nao に伝える。
> - push の前に、`pnpm typecheck`・`pnpm check:forbidden`・`pnpm test`・`pnpm build` を流す（CLAUDE.md）。
> - マージの後の staging の確認は、このファイルに入れない。quickstart.md の5を見る。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）: 画面は `app/`、Worker の入口は `workers/`、Workers 上のテストは `test/`、Node 上のテストは `test/node/`、ブラウザのテストは `e2e/`、静的ファイルは `public/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 依存・設定・静的ファイル・テストの土台をそろえる

- [X] T001 依存を足す（research.md R-16）: `radix-ui`・`class-variance-authority`・`cn`・`lucide-react`・`tw-animate-css`（dependencies）と `shadcn`（CSS をビルドのときに読むだけなので devDependencies。poc/ui と同じ）・`@axe-core/playwright`・`jsonc-parser`（devDependencies）を、公開から1日以上たった版で `package.json` に固定し、`pnpm install` で `pnpm-lock.yaml` を更新する
- [X] T002 [P] shadcn/ui の設定を置く: `components.json`（poc/ui と同じ。style `radix-nova`、`iconLibrary` lucide、別名 `~/components` など）と `app/lib/utils.ts`（`cn` を `cn` パッケージから再輸出）。`tsconfig.json` の最上位に `compilerOptions.paths`（`~/*` → `./app/*`）が要るかを確かめ、要れば足す
- [X] T003 shadcn/ui の部品（button・card・input・textarea・label・alert）を `app/components/ui/` に足す。`ui.shadcn.com` に届けば `pnpm exec shadcn add` で、届かなければ poc/ui のブランチの部品（button・card・input）を写し、足りない部品を T004 に回す
- [X] T004 （Nao）T003 で足りなかった部品があれば、手元の PC で `pnpm exec shadcn add <部品>` を実行して、このブランチに push する（T003 で全部そろったら、不要として閉じる） **→ 2026-12-05: T003 で6つともそろったので不要**
- [X] T005 [P] テストの設定を直す: `vitest.config.ts` の `include` に `test/**/*.test.tsx` を足し（`test/node/` は除く）、`vitest.scripts.config.ts` の `include` に `test/node/**/*.test.ts` を足す。`test/node/` と `e2e/`・`playwright.config.ts` を型チェックの対象に入れる（Node と Playwright の型。`tsconfig.scripts.json` に足すか、`tsconfig.e2e.json` を作って `tsconfig.json` の references に足す）。`tsconfig.test.json` の `include` から `test/node/` を外す（Workers の型で検査しない）
- [X] T006 設定の約束のテストを先に書き、失敗することを確かめる `test/node/wrangler-config.test.ts`: `wrangler.jsonc` を `jsonc-parser` で読み、`GA_MEASUREMENT_ID` が production（`G-9MPR30BKGN`）と e2e だけにあり、`APP_ENV` が各環境で research.md R-07 の表どおり、すべての環境で `invocation_logs` が `false`、`env.e2e` に手元の D1（`d1_databases`）がある。`scripts/deploy.sh` が `e2e` を受け付けないこと（使い方の行）も確かめる（憲法 VI）
- [X] T007 `wrangler.jsonc` を直す（research.md R-07）: `env.e2e` を足し（`d1_databases` は最上位と同じ手元の D1。wrangler は引き継がない）、すべての環境に `vars`（`APP_ENV`、production と e2e だけ `GA_MEASUREMENT_ID`）と `observability`（`enabled: true`、`logs.invocation_logs: false`）を書く。`pnpm cf-typegen` で `worker-configuration.d.ts` を作り直し、T006 が通ることを確かめる
- [X] T008 [P] 背景とカードの画像を作る（research.md S-08）: `docs/legacy/source/images/top_small.jpg` から幅 1280・2560 の AVIF と JPEG、`beer.jpg`・`cheers.jpg` から AVIF と JPEG を作り、`public/images/` に置く。変換に使った道具・設定・できたファイルの大きさを `public/images/README.md` に書く（1280 の AVIF は 200KB 以下、2560 は 500KB 以下を目安）
- [X] T009 [P] そのほかの静的ファイルを置く（research.md R-14・S-06）: `docs/legacy/source/images/` の `ogp.png`・`x-logo.svg`・`web_dark_rd_na.svg` を `public/images/` に写し、`favicon.ico` で `public/favicon.ico` を置き換え、`ogp.png` のジョッキを切り出した 180×180 の `public/apple-touch-icon.png` を作る。`public/robots.txt`（全許可。contracts/http.md）を置く（`public/_headers` は、そのテストの後の T023 で置く）
- [X] T010 Playwright の土台を作る（research.md R-12）: `playwright.config.ts`（`testDir: "e2e"`、`webServer` は `pnpm build:e2e && pnpm exec vite preview --port 4173 --strictPort`、`baseURL`、環境変数 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` があれば `launchOptions.executablePath` に使う、project は `chromium` と `screenshots`（`screenshots` はふだん流さない）、`trace` は `on-first-retry`）。`package.json` に `build:e2e`（`CLOUDFLARE_ENV=e2e react-router build`）・`test:e2e`（`playwright test --project=chromium`）・`screenshots`（`playwright test --project=screenshots`）を足す
- [X] T011 [P] E2E の共通の部品を作る `e2e/fixtures.ts`: 外部への通信（`fonts.googleapis.com`・`fonts.gstatic.com`・`www.googletagmanager.com`・`*.google-analytics.com`・`docs.google.com`）を止める、言語（`?locale=`）と配色（`colorScheme`）を切り替えて開く、`dataLayer` の page_view を数える関数、F1 の画面の一覧 `F1_PAGES`（まずトップ。各ストーリーで画面を足す。ヘッダーとコントラストの E2E が使う）
- [X] T012 この作業環境で E2E が動くかを確かめる: 入っている Chromium（`/opt/pw-browsers`）を `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` で指定し、`vite preview`（workerd）で雛形のトップを開く仮のテストが通ることを確かめる（仮のテストは T030 以降の本物に置き換える）。あわせて、`vite preview` で `public/_headers` が効くこと（仮の `_headers` で、静的ファイルの応答にヘッダーが1つ付くこと）を確かめる。効かなければ research.md R-03 を直してから進める。結果を T063 で CLAUDE.md に書く

**Checkpoint**: 依存・設定・静的ファイル・E2E の土台がそろった

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべての画面が使う、言語・リンク・Worker の入口・フラッシュ・配色・共通の枠

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Tests for Foundational（先に書き、失敗することを確かめる）

- [X] T013 [P] 言語の規則と辞書のテストを書く `test/i18n.test.ts`: `getLocale` が contracts/locale.md の「表示言語の決め方」の表のすべての行のとおりになる（data-model.md の `Locale.値`）、`withLocale` が「言語の切り替え」の表のとおりになる、`messages.ja` と `messages.en` のキーの形が同じ（data-model.md の `Messages.en`）、辞書のすべての葉のキーが `app/` の画面のコードで使われている（`import.meta.glob` で `app/**/*.{ts,tsx}` を文字列として読み、`.<キーの道筋>` を探す。`t.<道筋>` と `messages[locale].<道筋>` の両方に当たる。種類で引く `flash.types` は、許可の一覧に理由つきで入れる。data-model.md の Messages。FR-013）
- [X] T014 [P] 訳語の欠けが型エラーになることの確認を書く `test/i18n-typecheck.ts`（`@ts-expect-error` で、en にキーが欠けた `Messages` を作る。`pnpm typecheck` で確かめる。FR-011）
- [X] T015 [P] 言語を保つリンクのテストを書く `test/locale-link.test.tsx`: `LocaleLink` を HTML に描き（`react-dom/server` と `createMemoryRouter` など）、contracts/locale.md の「サイト内のリンク」の表どおりの `href` になる。JP / EN の切り替えのリンクが、ほかのクエリを残す
- [X] T016 [P] Worker の入口のテストを書く `test/security-headers.test.ts`: 応答に4つのヘッダーが contracts/http.md の値で付く（同じ名前のヘッダーがあっても上書きする）、`APP_ENV=staging` で `X-Robots-Tag: noindex, nofollow` が付き、ほかの環境では付かない、`http://example.com/x?y=1` の GET は `https://example.com/x?y=1` へ 301、POST は 308、301・308 の応答にも4つのヘッダーが付く、`http://localhost` と `http://127.0.0.1` は転送しない。入口の関数に `APP_ENV` を引数で渡し、local・e2e・staging・production の4つで試す（Workers 上の Vitest では `env` が手元の値に固定されるため）
- [X] T017 [P] 要求のログのテストを書く `test/request-log.test.ts`: クエリ・Cookie・Authorization を含む要求と応答を渡し、出力が data-model.md の `RequestLog`（`RequestLog.type`・`RequestLog.method`・`RequestLog.path`・`RequestLog.locale`・`RequestLog.status`・`RequestLog.ms`・`RequestLog.colo`・`RequestLog.country`）の項目だけで、`path` にクエリが無く、Cookie の値も Authorization の値も文字列のどこにも出ない。失敗のログ（data-model.md の `ErrorLog`。`ErrorLog.type`・`ErrorLog.path`・`ErrorLog.status`・`ErrorLog.name`・`ErrorLog.message`・`ErrorLog.stack`）: クエリを含む URL の 405 の `ErrorResponse` を渡すと `type`・`path`・`status` だけでクエリが出ない、メッセージとスタックに `?a=1` を含む `Error` を渡すと `?…` に伏せられる（FR-027）
- [X] T018 [P] フラッシュのテストを書く `test/flash.test.tsx`: Cookie の読み書き（data-model.md の `Flash.type`・`Flash.key`。読む関数に許すキーの一覧を渡して試す。contracts/http.md の属性）、知らない種類・キー・壊れた値は「なし」になる、読んだ応答で Cookie を消す、4種類を描いた HTML で役割（`status` / `alert`）・印・色のクラスが種類ごとに違う（FR-003・FR-034）
- [X] T019 [P] 配色のコントラストのテストを書く `test/node/contrast.test.ts`: `app/app.css` の藍の CSS 変数（OKLCH）を読んで sRGB に直し（CSS Color 4 の式をテストの中に書く。依存を足さない）、ライトとダークのそれぞれで、使う文字と地の組（research.md R-13 の表を、このテストの中に定義する）が 4.5:1 以上（大きな文字だけの組は 3:1 以上）、写真の上の半透明の地は写真が白と黒の両方の場合で 4.5:1 以上になる（FR-005・FR-035）
- [X] T020 [P] 応答のヘッダーと静的ファイルの E2E を書く `e2e/headers.spec.ts`: `F1_PAGES` の画面・存在しない URL（`/__/auth/x` を含む）・静的ファイル（`public/images/` の画像、`favicon.ico`、`apple-touch-icon.png`、`/assets/*` の JS と CSS、`robots.txt`）の応答に4つのセキュリティヘッダーがある（SC-005）、e2e の環境では `X-Robots-Tag` が無い、`robots.txt` が全許可、favicon・apple-touch-icon・画像が 200 で中身があり（0バイトでない。C-014）、画像の種類（`Content-Type`）が正しい（FR-024・FR-025）

### Implementation for Foundational

- [X] T021 辞書と言語の関数を作る `app/i18n/index.ts`・`app/i18n/ja.ts`・`app/i18n/en.ts`（research.md R-04、data-model.md の `Locale.値`・`Messages.ja`・`Messages.en`・`Messages.messages`）: poc/local の `Shape<T>`・`getLocale`・`withLocale` を土台に、重複は最後の値（contracts/locale.md）にし、`useLocale()`（`useLocation()` から決める）と `useT()` を足す。F1 の共通の枠のキー（`layouts.application`・`header`・`flash.types`・空の `flash.messages`）を、文言は `docs/legacy/source/locales/views.*.yml` から入れる（画面ごとのキーは各ストーリーで足す）
- [X] T022 言語を保つリンクを作る `app/components/locale-link.tsx`（`LocaleLink` と JP / EN の切り替え。research.md R-05）
- [X] T023 Worker の入口と静的ファイルのヘッダーを作る `workers/security-headers.ts`・`workers/request-log.ts`・`workers/app.ts`・`public/_headers`（`/*` に4つのセキュリティヘッダー。contracts/http.md）（contracts/http.md の順序。HTTP の GET・HEAD は 301、それ以外は 308。入口の関数は `APP_ENV` を引数で受ける。data-model.md の `RequestLog.type`・`RequestLog.method`・`RequestLog.path`・`RequestLog.locale`・`RequestLog.status`・`RequestLog.ms`・`RequestLog.colo`・`RequestLog.country` だけを `console.log` に JSON で出す。失敗のログの関数 `logError`（data-model.md の `ErrorLog.type`・`ErrorLog.path`・`ErrorLog.status`・`ErrorLog.name`・`ErrorLog.message`・`ErrorLog.stack`）も作り、入口で捕まえた失敗はそれで出して 500 を返す。`/__/auth/*` の分岐は作らない。中継と CSRF の確認を入れる場所に、F3 で入れることをコメントで書く）（実装メモ: 入口の順序は、テストしやすいよう `workers/handler.ts` に分けた。`workers/app.ts` はそれを呼ぶだけ。T064 で plan の構成と docs/architecture.md に足す）
- [X] T024 フラッシュを作る `app/lib/flash.server.ts`・`app/components/flash-message.tsx`（data-model.md の `Flash.type`・`Flash.key`。読む関数は許すキーの一覧を受ける。種類の読み上げの名前は `t.flash.types[type]`。lucide の印、`role`。research.md R-08）
- [X] T025 配色とフォントを作る `app/app.css`（poc/ui の藍の値をライトとダークの CSS 変数に。ダークは `@media (prefers-color-scheme: dark)`、`color-scheme: light dark`、`@custom-variant dark` も同じ条件。フォントは `"BIZ UDPGothic"` と端末の日本語フォントの並び。写真の上の地の色を変数で持つ。雛形の Inter を消す。research.md R-06・S-01）
- [X] T026 サーバーの設定を読む関数を作る `app/lib/env.server.ts`（`cloudflare:workers` の `env` から `APP_ENV` と `GA_MEASUREMENT_ID` を読む。research.md R-07）
- [X] T027 ヘッダーを作る `app/components/site-header.tsx`（FR-002: サイト名の `LocaleLink`、JP / EN、Google のロゴの画像つきのログインのボタン（`type="button"` の表示だけで、F1 では押しても何も起きない。`header.login`、`header.google_logo_alt`）。背景つき。research.md R-06）
- [X] T028 共通の枠を作る `app/root.tsx`: `Layout`（`<html lang={locale}>`、`<head>` に charset・viewport・`<Meta />`・`<Links />`、ヘッダー、フラッシュの表示場所、本文）、loader（data-model.md の `RootLoaderData.origin`・`RootLoaderData.gaMeasurementId`・`RootLoaderData.flash`）、middleware（フラッシュを読み、応答で Cookie を消す）、`links`（Google Fonts の preconnect、favicon、apple-touch-icon）、Google Fonts の CSS（BIZ UDPGothic 400・700、`display=swap`）を描画を止めずに読む `<head>` の小さなスクリプトと `<noscript>` の `<link>`（research.md S-01）、仮の `ErrorBoundary`（US3 で仕上げる）
- [X] T029 Phase 2 の検査を流す: `pnpm typecheck`・`pnpm test`（T013〜T019 が通る）・`pnpm build`・`pnpm test:e2e`（T020 が通る）

**Checkpoint**: 共通の枠ができた。ユーザーストーリーを始められる

---

## Phase 3: User Story 1 - トップでサイトを知り、言語を選ぶ (Priority: P1) 🎯 MVP

**Goal**: トップ（`/`）を、日本語と英語、ライト／ダークで、台帳どおりに出す。言語の切り替えとリンクで言語を保つ

**Independent Test**: トップを日本語と英語、ライトとダークで開き、台帳（screens.md S00・S01、views の訳語）の文言とリンク先、JP / EN の切り替え、切り替えた後のリンクで言語が保たれることを確かめる（spec の US1）

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [X] T030 [P] [US1] トップの E2E を書く `e2e/top.spec.ts`: US1 のシナリオ1・2・6（日本語と英語の見出し・説明・カード2枚の文言と `href`（`/izakayas?locale=…`・`/plans?locale=…`）、カードの aria-label、`<html lang>`、日本語の画面の見出しの `lang="en"`、ヘッダーのサイト名・JP / EN・ログインのボタン、フッターの3つのリンク・X の共有の URL（screens.md S01 の形。`https://x.com/intent/tweet?text=` に `footer.tag` と `https://nishinari-izakaya.net`）と `target`・`rel`・©）。文言は台帳（`docs/legacy/source/locales/views.*.yml`、screens.md S01）から起こす
- [X] T031 [P] [US1] 言語の E2E を書く `e2e/locale.spec.ts`: US1 のシナリオ2〜5（EN を押すと英語、サイト名・カード・フッターのリンクをたどっても英語のまま、`/?foo=1` で切り替えても `foo=1` が残る、`?locale=fr`・`?locale=EN`・`?locale=` で日本語かつ 200）。JavaScript を切った状態でも、表示・切り替え・リンクの移動ができる（spec の Edge Cases）
- [X] T032 [P] [US1] コントラストの E2E を書く `e2e/contrast.spec.ts`: `e2e/fixtures.ts` の `F1_PAGES`（まずトップ）を、ライトとダーク × 日本語と英語で開き、`@axe-core/playwright` の `color-contrast` の違反が0件（US1 のシナリオ6、FR-035）。画面は US2・US3 で `F1_PAGES` に足す
- [X] T033 [P] [US1] 速さの E2E を書く `e2e/performance.spec.ts`: スマホ幅、キャッシュなし、遅い 4G 相当（下り 1.6Mbps、遅延 150ms。Chromium の通信の模擬）でトップを開き、見出しとカード2枚が見えるまで3秒以内（GA への通信は止め、Google Fonts の CSS には空の CSS を返してその時間も含める。SC-006、research.md R-18）

### Implementation for User Story 1

- [X] T034 [US1] トップとフッターの訳語を足す `app/i18n/ja.ts`・`app/i18n/en.ts`（data-model.md の `Messages` の `footer`・`static_pages.top`。`welcome` は両方とも「Welcome to DEEP OSAKA」、`footer.x_logo_alt` などの直書きを訳語に。D-007・Q-007）
- [X] T035 [P] [US1] フッターを作る `app/components/site-footer.tsx`（FR-004: お問い合わせ・利用規約・プライバシーポリシーの `LocaleLink`、X の共有のリンク（screens.md S01 と `docs/legacy/source/shared/_footer.html.erb` のとおり。本文は `URLSearchParams` で作る）と X のロゴの画像（alt は `footer.x_logo_alt`）、`footer.title`）
- [X] T036 [US1] トップを作る `app/routes/home.tsx`（FR-014: 画面いっぱいの背景（`image-set()` で AVIF と JPEG、幅で 1280 と 2560 を選ぶ）、見出し（日本語の画面では `lang="en"`）、説明の半透明の帯、カード2枚（背景つき、`LocaleLink`、aria-label は `izakaya`・`plan` の訳語）、`SiteFooter`。写真の上の文字は T025 の地の変数に載せる）（実装メモ: 写真は `app/app.css` の `bg-photo-top`・`bg-photo-beer`・`bg-photo-cheers`。トップの写真は画面に固定した層に敷き、ヘッダーの下にも続く。遅い 4G の模擬で見出しとカードが出るまで約 1.6 秒）
- [X] T037 [US1] US1 の検査を流す: `pnpm typecheck`・`pnpm test`・`pnpm test:e2e`（T030〜T033 が通る）

**Checkpoint**: トップが日本語と英語、ライト／ダークで出る（MVP）

---

## Phase 4: User Story 2 - 問い合わせ・規約・プライバシーポリシーを見る (Priority: P2)

**Goal**: 問い合わせ（Google フォームへ直接送る）、利用規約、プライバシーポリシー（日本語の本文と C-010 の追記）を出す

**Independent Test**: フッターから3つの画面を日本語と英語で開き、台帳（screens.md S08〜S10）の文言・項目・送信先、C-010 の追記を確かめる（spec の US2）

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [X] T038 [P] [US2] 問い合わせ・規約・プライバシーの E2E を書く `e2e/static-pages.spec.ts`: US2 のシナリオ1〜5（見出し・項目名・ボタンの文言（日本語と英語）、`form` の送信先と方法と項目の名前が `docs/legacy/source/static_pages/contact.html.erb` と同じ（送信は止め、送ろうとした要求の URL と項目を確かめる）、空の欄では送られない（`required`）、JavaScript を切っても送信の要求が作られる（spec の Edge Cases）、`getByLabel` で項目名から入力欄に移れる（D-026）、メールの欄が `type="text"`（現行の `text_field_tag`）、規約とプライバシーポリシーの本文が英語の画面でも日本語で、本文を囲む要素に `lang="ja"`、C-010 の追記の見出しがある）。3つの画面にフッターが無い（US1 のシナリオ7）
- [X] T039 [US2] `e2e/fixtures.ts` の `F1_PAGES` に、問い合わせ・利用規約・プライバシーポリシーを足す（コントラストとヘッダーの E2E が使う）

### Implementation for User Story 2

- [X] T040 [P] [US2] 問い合わせの訳語を足す `app/i18n/ja.ts`・`app/i18n/en.ts`（data-model.md の `Messages` の `static_pages.contact`。`e-mail` は `e_mail`、placeholder の直書きは `email_placeholder`）
- [X] T041 [US2] 問い合わせを作る `app/routes/contact.tsx`（FR-015: 背景、枠、見出し、`Label` と `Input`・`Textarea` を `id` で結び付ける、ふつうの `<form method="post">`（送信先は外のオリジンなので、React Router の `Form` は使わない）、送信先と項目の名前（`entry.1932653243`・`entry.1841024108`）は現行と同じ、メールの欄は `type="text"`（現行どおり）、`required`、送信のボタン。言語の指定は送信先に付けない）と、経路を足す `app/routes.ts`（`route("contact", …, { caseSensitive: true })`）
- [X] T042 [US2] 規約とプライバシーポリシーの本文を写す `app/content/terms.tsx`・`app/content/privacy-policy.tsx`（`docs/legacy/source/static_pages/*.html.erb` の本文をそのまま。見た目は藍の配色に合わせる）
- [X] T043 [US2] C-010 の追記（Google Maps の条項、Firebase、Cloudflare）の文案を作り、PR の本文に載せる（`app/content/terms.tsx`・`app/content/privacy-policy.tsx` に下書きとして入れる）
- [X] T044 [US2] （Nao）T043 の文案を承認するか、直してほしいところを PR に書く。Claude が反映する（結果: 2026-12-05、Nao がチャットで承認（全部おすすめどおり）。範囲の外で足した Google フォームの記載も残す。コードの「文案」の注記を外した）
- [X] T045 [US2] 規約とプライバシーポリシーの画面を作る `app/routes/terms.tsx`・`app/routes/privacy-policy.tsx`（FR-016: 本文を `lang="ja"` の要素で囲む。英語の画面でも本文は日本語）と、経路を足す `app/routes.ts`（`caseSensitive: true`）
- [X] T046 [US2] US2 の検査を流す: `pnpm typecheck`・`pnpm test`・`pnpm test:e2e`

**Checkpoint**: 問い合わせ・規約・プライバシーポリシーが出る

---

## Phase 5: User Story 3 - 迷ったときにエラーページから戻れる (Priority: P2)

**Goal**: 404 と 500 を、サイトの枠とデザイン、表示言語で出し、トップへ戻れるようにする

**Independent Test**: 存在しない URL と、わざと失敗させた要求を開き、状態コード、サイトの枠のエラーページ、トップへのリンクを確かめる（spec の US3）

### Tests for User Story 3（先に書き、失敗することを確かめる）

- [X] T047 [P] [US3] エラーページの E2E を書く `e2e/errors.spec.ts`: US3 のシナリオ1〜3（`/no-such-page`・`/up`・`/izakayas`・`/plans`・`/__/auth/x`・`/Contact` が 404、`POST /contact` が 405 ではなく 404、`/__e2e/server-error` が 500、どちらもヘッダーと、言語を保つトップへの戻るリンクがあり、英語の画面では英語の文言、500 の画面に失敗のメッセージとスタックが出ない）。フッターが無い（US1 のシナリオ7）
- [X] T048 [P] [US3] E2E 用の経路が閉じていることのテストを書く `test/e2e-route-guard.test.ts`: `/__e2e/server-error` の判定の関数（`APP_ENV` を引数で受ける）が、`e2e` のときだけ失敗を投げ、`local`・`staging`・`production` では 404 を投げる（research.md R-11、憲法 VI）
- [X] T049 [US3] `e2e/fixtures.ts` の `F1_PAGES` に、404 と 500 を足す（コントラストとヘッダーの E2E が使う）

### Implementation for User Story 3

- [X] T050 [P] [US3] エラーページの訳語を足す `app/i18n/ja.ts`・`app/i18n/en.ts`（data-model.md の `Messages` の `errors`。文言は Claude が案を出し、PR の撮影で Nao が見る）
- [X] T051 [US3] エラーページを作る `app/components/error-page.tsx` と、`app/root.tsx` の `ErrorBoundary` を仕上げる（404 と 405 は `t.errors.not_found.*`、それ以外は `t.errors.server_error.*` で書き分け、表示言語で出し、`LocaleLink` でトップへ。本番のビルドでは詳細を出さない。research.md R-11）。`pnpm exec react-router reveal entry.server` で `app/entry.server.tsx` を作り、`handleError` と描画の `onError` から `logError`（T023。data-model.md の `ErrorLog`）で失敗のログを出し、`handleRequest` で 405 を 404 にする
- [X] T052 [US3] 経路を足す `app/routes/not-found.tsx`（`*`。404 を投げる）・`app/routes/e2e-server-error.tsx`（T048 のとおり）と `app/routes.ts`（`*` は最後。パスのある経路はすべて `caseSensitive: true`）
- [X] T053 [US3] US3 の検査を流す: `pnpm typecheck`・`pnpm test`・`pnpm test:e2e`

**Checkpoint**: エラーページが出る。F1 のすべての画面がそろった

---

## Phase 6: User Story 4 - 共有・検索・計測で正しく扱われる (Priority: P3)

**Goal**: 各画面の `<head>` を正しく1つずつにし、本番だけで GA4 の page_view を1回ずつ送る

**Independent Test**: 各画面の HTML の `<head>` の中身と、page_view の回数を確かめる（spec の US4）

### Tests for User Story 4（先に書き、失敗することを確かめる）

- [X] T054 [P] [US4] `<head>` を作る関数のテストを書く `test/meta.test.ts`: `buildMeta` が contracts/head.md の表のとおりの要素を1つずつ返す（日本語と英語、canonical と og:url は `?locale=` を含む開いた URL、og:image は絶対 URL、og:locale は `ja_JP`）
- [X] T055 [P] [US4] `<head>` と計測の E2E を書く `e2e/head-and-analytics.spec.ts`: US4 のシナリオ1〜3（F1 の全画面で、contracts/head.md の要素が `<head>` の中に1つずつあり `<body>` に無い、英語の画面で題名と og のサイト名が英語、e2e の環境で、最初の表示・サイト内の移動・言語の切り替えのたびに `dataLayer` の page_view がちょうど1つ増え、同じ URL への移動では増えない、エラーページ（404・500）では `gtag.js` を読み込まず送らない（現行の静的なエラーページと同じ。research.md R-10）、`gtag.js` を止めても画面が動く、Google Fonts の CSS が返ってこない（応答を保留したまま）ときも見出しが表示される（FR-028、research.md S-01））

### Implementation for User Story 4

- [X] T056 [US4] `<head>` を作る関数を作る `app/lib/meta.ts`（`buildMeta`。オリジンは root の loader の `RootLoaderData.origin`（data-model.md）から、パスとクエリは `location` から）と、各画面（`app/root.tsx`・`app/routes/*.tsx`）の `meta` で使う。`meta.description` の訳語を足す（`app/i18n/ja.ts`・`app/i18n/en.ts`）
- [X] T057 [US4] 新しく作る文言の文案（日本語と英語）を PR の本文に載せる: D-022 の description、エラーページの文言（T050）、フラッシュの種類の読み上げの名前（`flash.types`）、X と Google のロゴの alt（`footer.x_logo_alt`・`header.google_logo_alt`）
- [X] T058 [US4] （Nao）T057 の文案を承認するか、直してほしいところを PR に書く。Claude が反映する（結果: 2026-12-05、Nao がチャットで承認（全部おすすめどおり）。おすすめどおり Google のロゴを飾りにして alt を空にし、`header.google_logo_alt` を消した（D-028）。同じ返事で D-027 も承認）
- [X] T059 [US4] 計測を作る `app/components/analytics.tsx` と `app/root.tsx`（`Layout` は、`RootLoaderData.gaMeasurementId`（data-model.md）があり、エラーページでない（`useRouteError()` が無い）ときだけ `gtag.js` を `async` で読み、`send_page_view: false` の config を出す。`Analytics` は `App`（root の既定の書き出し。エラーページでは描かれない）に置き、場所が変わるたびに page_view を1回。research.md R-10、contracts/head.md）
- [X] T060 [US4] US4 の検査を流す: `pnpm typecheck`・`pnpm test`・`pnpm test:e2e`

**Checkpoint**: すべてのユーザーストーリーができた

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: CI・撮影・文書・確認

- [X] T061 [P] 画面の撮影を作る `e2e/screenshots.spec.ts`（project `screenshots`。research.md R-12 の画面・幅・配色・言語。保存先は環境変数で変えられ、既定は `specs/001-foundation/screenshots/`、JPEG）
- [X] T062 CI に E2E を足す `.github/workflows/ci.yml`（`e2e` のジョブ: 依存のインストール、`pnpm exec playwright install --with-deps chromium`、`pnpm test:e2e`、失敗したら `playwright-report/` を artifact に。動かす時（手動）は変えない。plan.md「CI に足すもの」）
- [X] T063 [P] CLAUDE.md に E2E の動かし方を書く（この作業環境での `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` の値と、T012 で確かめた結果。`pnpm test:e2e`・`pnpm screenshots`。FR-031）
- [X] T064 [P] `docs/architecture.md` を実装と突き合わせて直し、版を 0.2 に上げ、状態を「F1 で確かめ済み」にする（違いがあれば、research.md と同じ PR で直す）
- [X] T065 [P] Worker の大きさと CPU の見積もりを確かめる: `pnpm exec wrangler deploy --dry-run --outdir <作業用のディレクトリ>`（`CLOUDFLARE_ENV=staging` でビルドしたもの）でバンドルの大きさを見て、PR に書く（research.md R-15。CPU の実測はマージの後に quickstart.md の5）（結果: 2026-12-05、アップロードの合計 886.52 KiB、gzip 197.08 KiB。Free の上限 3 MB の内）
- [X] T066 雛形の残りを片づける（`app/routes/home.tsx` の仮の文言、Inter のフォントの読み込み、雛形の `ErrorBoundary` の英語の文言が残っていないこと）。`docs/deviations.md` に無い現行との違いを作っていないかを見直し、見つかったら台帳に足して Nao に聞く（結果: 雛形の残りは無し。問い合わせの見出しを h1 に、メールの欄に autocomplete を付けたことを D-027 として承認待ちで足し、PR で聞く）
- [X] T067 quickstart.md の1〜3を流す（`pnpm typecheck`・`pnpm check:forbidden`・`pnpm test`・`pnpm build`・`pnpm test:e2e`・`pnpm screenshots`）
- [X] T068 撮影を PR に貼る: `specs/001-foundation/screenshots/` をコミットし、PR の説明に画面ごとの表で貼る（SC-008）（結果: 2026-12-05、32枚をコミット `c07b7b6` に入れた。本文に画像を32枚入れると GitHub への書き込みが拒まれたため、表は PR のコメント3つに分けて貼り、本文の10から案内した）
- [X] T069 （CI）gh で CI の手動の実行（ワークフロー「CI」、このブランチ）を起こし、流したコミットと結果（check・e2e・legacy-sql）を PR の説明に書く。起こせなければ Nao に Actions の画面での実行を頼む（結果: 2026-12-05、`c07b7b6` で run 47523264636 が3つとも成功。PR の本文の6に書いた）
- [X] T070 ROADMAP.md の F1 の行と、docs/STATUS.md の P4 の行を更新する（マージの PR で F1 の「状態」を完了にする）（結果: 2026-12-05、ROADMAP の F1 を「完了」にした。main に入るのはこの PR のマージのとき。STATUS の P4 は「実装が済み、関門2の待ち」）

---

## Dependencies & Execution Order

### Phase Dependencies

- **関門1**（Nao の承認）→ **Setup（Phase 1）** → **Foundational（Phase 2）** → ユーザーストーリー（Phase 3〜6）→ **Polish（Phase 7）**
- T004 は T003 で部品が足りなかったときだけ。T012 は T010 の後
- Phase 1 の中: T006（設定の約束のテスト）は T007（`wrangler.jsonc`）より前。Phase 2 の中: T020（ヘッダーの E2E）は T023（`public/_headers`）より前
- Phase 2 は Phase 1 のすべてに依存する（特に T007 の型、T005 のテストの設定）

### User Story Dependencies

- **US1（P1）**: Phase 2 の後に始められる。ほかのストーリーに依存しない
- **US2（P2）**: Phase 2 の後に始められる。フッターからの移動の確認（T038 の一部）は US1 の `SiteFooter` を使うが、画面そのものは独立している
- **US3（P2）**: Phase 2 の後に始められる。独立
- **US4（P3）**: `meta` を各画面に付けるので、US1〜US3 の画面の後に行う

### Within Each User Story

- テスト（E2E・Vitest）を先に書いて失敗を確かめる → 訳語 → 部品 → 画面 → 経路 → 検査
- （Nao）の承認のタスク（T044・T058）は、文案のタスク（T043・T057）の後。承認を待つ間は、次のストーリーを進めてよい

### Parallel Opportunities

- Phase 1: T002・T005・T008・T009・T011 は別のファイルなので並べられる
- Phase 2 のテスト: T013〜T020 はすべて並べられる
- 各ストーリーの E2E（T030〜T033、T038、T047・T048、T054・T055）は並べられる
- US1・US2・US3 は Phase 2 の後に並べられる（US4 は最後）

---

## Parallel Example: User Story 1

```text
# テストを同時に書く:
T030 e2e/top.spec.ts
T031 e2e/locale.spec.ts
T032 e2e/contrast.spec.ts
T033 e2e/performance.spec.ts

# 訳語の後、フッターとトップは別のファイル:
T035 app/components/site-footer.tsx
T036 app/routes/home.tsx（T035 の SiteFooter を使うので、T035 の後に仕上げる）
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. 関門1の承認を受ける
2. Phase 1（Setup）と Phase 2（Foundational）を終える
3. Phase 3（US1）を終え、トップが日本語と英語、ライト／ダークで出ることを確かめる
4. ここで止めて撮影を見てもよい（F1 は1つの PR なので、マージは全部の後）

### Incremental Delivery

1. Setup と Foundational → 共通の枠
2. US1 → トップ（MVP）
3. US2 → 問い合わせ・規約・プライバシーポリシー（文案の承認を待つ間に US3 を進める）
4. US3 → エラーページ
5. US4 → `<head>` と計測（すべての画面に付ける）
6. Polish → CI・撮影・文書・関門2（`/speckit-converge`、サブエージェントのレビュー、Nao の承認）

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- 各ストーリーは、単独で確かめられる
- テストは先に書き、失敗を確かめてから実装する（憲法 VI）
- 各タスクかまとまりごとにコミットする
- （Nao）（CI）のタスクで止まり、頼むことを Nao に伝える
- マージの後の確認（staging）は quickstart.md の5

## Phase 8: Convergence

- [X] T071 `e2e/static-pages.spec.ts` の問い合わせの確認に、メールアドレスの欄の `autocomplete="email"` を確かめる行を足す（D-027。2026-12-05 に承認） per FR-015 (partial)（結果: 2026-12-05、足した。属性を外すと失敗することを確かめた）

## Phase 9: 独立したコードのレビューへの対応（関門2）

2026-12-05 に、作っていないサブエージェントがコードをレビューした（HIGH 0、MEDIUM 1、LOW 6）。結果と対応は PR の本文に書く。テストを先に書き、失敗を確かめてから直した。

- [X] T072 トップのカードのフォーカスの輪を、写真の上でも見える二色にする（MEDIUM-1。WCAG 2.4.7・1.4.11、技法 C40）: テスト `test/node/contrast.test.ts`（2色の間が 9:1 以上）と `e2e/top.spec.ts`（キーボードで移ると二色の輪）→ `app/app.css`（`--photo-focus`・`--photo-focus-shadow`）、`app/routes/home.tsx`
- [X] T073 最初にエラーページを開いてから移ったとき、gtag.js の `<script>` が2つにならないようにする（LOW-2）: テスト `e2e/head-and-analytics.spec.ts` → `app/components/analytics.tsx`
- [X] T074 ページ全体を読み込んだときも、JP / EN のリンクに `#` を残す（LOW-3。ブラウザで動き出した後に付ける。JavaScript が無いときは消える）: テスト `e2e/locale.spec.ts` → `app/components/locale-link.tsx`、`contracts/locale.md`
- [X] T075 失敗のログに、サーバーの失敗でないもの（405 などの 4xx と、他のオリジンからの要求の拒否）を出さない（LOW-5）: テスト `test/request-log.test.ts` → `workers/request-log.ts`、`contracts/http.md`、`data-model.md` の `ErrorLog.status`
- [X] T076 React Router の仕組みによる違い（他のオリジンからの要求の 400、画面のデータの URL。LOW-4・LOW-6）を、`contracts/http.md` と差分台帳 D-029（承認待ち）に書き、400 にもセキュリティヘッダーが付くことを `e2e/headers.spec.ts` で確かめる。直すのは F3（入口の CSRF の確認と action を作るとき）
- [X] T077 雛形と途中の残りを片づける（LOW-7）: `test/i18n.test.ts` の早く抜ける行、`react-router.config.ts` の雛形のコメント。`app/components/ui/card.tsx`・`alert.tsx` は、F3 以降で使うので残す
- [X] T078 `docs/architecture.md` に、計測の `page_location` がクエリ全体を送ること（F4 以降で絞る）と、サイト内の移動ごとに Worker への要求が1回あることを書く（レビューの注記）
- [X] T079 （Nao）D-029 を承認するか、直してほしいところを PR に書く（結果: 2026-12-05、Nao がチャットで承認し、マージも承認した（関門2））
- [X] T080 （CI）gh で CI の手動の実行を起こし、流したコミットと結果を PR の説明に書く（結果: 2026-12-05、`35ce51d` で run 47546401900 が3つとも成功。PR の本文の6に書いた）
