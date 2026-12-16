---

description: "Task list for F9 デザイン刷新"
---

# Tasks: デザイン刷新（F9）

**Input**: Design documents from `specs/009-design-refresh/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-05、R-01〜R-10）, data-model.md, contracts/screens.md, quickstart.md, `docs/design.md`

**Tests**: 憲法 VI と spec の FR-017 がテストを求めている。決まり（ナビの項目の選び方、配色の組のコントラスト）の単体テストと、各ユーザーストーリーの E2E（合成データ。Google への通信は差し替える）を実装の前に書き、失敗することを確かめる。D1 の文は変えないので、D1 の結合テストは足さない。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - **済み**:
>   - ブランチ `feat/f9-design-refresh` の push と、下書きの PR #44（2026-12-14 Nao が許可）。
>   - 見出しの書体（S-02）は RocknRoll One（2026-12-15 Nao が候補 A〜O から選んだ）。
>   - plan は、設計に関わっていないサブエージェントのレビュー（高 2・中 8・低 6）を受けて、全部を反映した（research.md の最後）。
>   - tasks は、設計に関わっていないサブエージェントのレビュー（高 2・中 9・低 6）を受けて、全部を反映した（この文書の最後）。
>   - `/speckit-analyze`（2026-12-15）: CRITICAL 0・HIGH 0・MEDIUM 2・LOW 0。MEDIUM の2つ（FR-002 を指すタスクが無い、data-model.md の 3 の `header.login` の説明が古い）を直した。
>   - plan の選択 **S-01〜S-05** は、すべておすすめの案で承認（2026-12-15 Nao。チャットで答え、Nao の指示で Claude が PR #44 の本文に印を付けた）。
>   - `checklists/review.md` の 21 項目は、すべて OK（2026-12-15 Nao。同上）。
>   - 関門1を通った（2026-12-15）。
>
> **共通の決まり**
>
> - 依存を足さない（アイコンは今ある `lucide-react`。スライドはライブラリを使わない。S-04）。必要が出たら、止めて報告する。shadcn/ui の部品も足さない（今ある部品の見た目を替える）。
> - 作業環境の外でする作業（Nao の承認・実機・Google Cloud の設定、CI の実行）は、説明の頭に「（Nao）」「（CI）」と書いた。そこで止まり、頼むことを Nao に伝える。CI を手で動かす前は、Nao に聞く。
> - push の前に、次を流す（CLAUDE.md）。
>   - `pnpm exec prisma generate`
>   - `node scripts/check-migrations.ts`（F9 はマイグレーションを足さない）
>   - `pnpm check:forbidden`
>   - `pnpm typecheck`
>   - `pnpm test`・`pnpm test:scripts`
>   - `CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts`
> - E2E は、その Phase で足した・直した spec のファイルだけを流す（例: `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e e2e/bottom-nav.spec.ts`）。全部を流すのは T040。
>   - E2E の前に `pnpm db:reset` で手元の D1 を作り直す。
>   - Chromium を取れない環境では、E2E を流さず、回避もしない。GitHub Actions の CI に任せる（その前に Nao に聞く）。
>   - E2E は `maps.googleapis.com` への要求を止め、起きたら失敗にする（F4 の contracts/google.md）。
> - loader・action・D1 の文・URL・`return_to` の確かめ（`app/lib/auth/return-to.ts`）を変えない。
> - 既にある E2E は、確かめる中身を弱めない（SC-005）。セレクタを替えるときは、役割と名前（`getByRole`）で引き直し、確かめる文と数は変えない。
> - 写真の部品（Places UI Kit）は、部品が許す変数と帰属の色だけを替える。上に重ねない、リンクで包まない、最初の画面で作る数を増やさない（FR-013・FR-014）。
> - テスト・スクリーンショット・紹介の絵は合成データと架空の店名だけを使う。実データの値（店名・place_id・API キー）は、コード・テスト・コミット・PR に書かない。
> - 関数・部品・変数の名前は、data-model.md とこの文書に書いた名前のとおりにする（Phase ごとに別のサブエージェントが作るため）。変える必要が出たら、止めて報告する。
> - 辞書のキーは、使う Phase で足す（`test/i18n.test.ts` の「使われていない訳語が無い」のため）。文言は案で、関門2で Nao が承認する（T044）。
> - `dark:` の class を使わない（research.md R-01）。見出しに付いている `font-bold` は、その画面を触る Phase で外す（data-model.md の 1）。
> - 本文とコメントは日本語で書き、「表」と言わず「テーブル」と言う。
> - マージ済みの spec（`specs/001-*`〜`specs/008-*`）と、その撮影の画像は直さない（flow-forward）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）。
  - 配色・書体: `app/app.css`、`app/root.tsx`
  - 部品: `app/components/`（新しい: `bottom-nav.tsx`・`login-intro.tsx`）、`app/components/ui/`
  - 決まり: `app/lib/nav-items.ts`（新しい）
  - 画面: `app/routes/`、文言: `app/i18n/ja.ts`・`app/i18n/en.ts`
- テストの置き場所:
  - workerd 上のテスト: `test/`、Node 上のテスト: `test/node/`
  - E2E: `e2e/`（共通の部品は `e2e/helpers/`）

## ログインへの入口の洗い出し（contracts/screens.md の 7。2026-12-15）

| 入口 | 場所 | 今 | F9 の後 |
| --- | --- | --- | --- |
| ヘッダーの「Googleログイン」 | `app/components/site-header.tsx`（`LoginButton`） | JavaScript があるとその場で Google のログインを始める。無いと `/login?locale&return_to=今の画面` | ヘッダーから消し、ナビの「ログイン」（`/login?locale&return_to=今の画面` へのふつうのリンク）にする |
| 「旅程表を作成(Googleログイン)」 | `app/routes/plans.tsx`（`LoginStartButton`、戻り先 `/plans/new`） | JavaScript があるとその場で始める | `/login?locale&return_to=/plans/new` へのふつうのリンク |
| 帯の知らせのログインのリンク（F7） | `app/components/action-notice-bar.tsx` | `/login?locale&return_to=今の画面` へのリンク | 今のまま |
| 要ログインの画面・操作の誘導 | `app/lib/auth/require-user.server.ts`（302） | `/login?locale&return_to=戻り先` | 今のまま |
| 旧 URL `/oauth/google` | `app/routes/oauth-google.tsx`（302） | `/login?locale` | 今のまま |
| ログインの画面のボタン | `app/routes/login.tsx`（`LoginPageButton`） | その場で Google のログインを始める | 今のまま（紹介の下に置く。T026） |

- その場で始める入口は上の2つだけ。どちらも `/login` へのリンクにし、Google のログインを始めるのは `/login` のボタンだけにする（FR-020、research.md R-04）。
- アプリ内ブラウザの案内（`app/components/in-app-browser-notice.tsx`）の `placement: header` は、ヘッダーのボタンが無くなるので使わなくなる。`/login` の画面の案内は今のまま（T027）。

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 始める前の検査が通ることを確かめる。

- [X] T001 `.specify/feature.json` が `{"feature_directory":"specs/009-design-refresh"}` であることを確かめ、`pnpm install`・`pnpm exec prisma generate`・`pnpm typecheck`・`pnpm test`・`pnpm test:scripts` が main のまま通ることを確かめる（通らなければ止めて報告する）。

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: 配色の変数・書体・暗い地の設定と、ナビの項目の決まり（data-model.md の 1・2）。どの画面もこれを使う。

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### テスト（先に書き、失敗することを確かめる）

- [X] T002 [P] 配色のテストを直す `test/node/contrast.test.ts`（FR-003、data-model.md の 1）: `docs/design.md` の 1 のテーブルの「比」の列の組を全部確かめる（文字は 4.5:1、操作の部品の枠とフォーカスの輪は 3:1。飾りの線は確かめない）。組はテストの中に書き、値は `app/app.css` の `:root` から読む（16進を読めるようにする。oklch の読み方も残す）。ライトの組と `prefers-color-scheme` の分岐を確かめるテストは消す（R-01）。写真の上の組（`--photo-*`）のテストは今のまま。足す: `app/` の `.tsx`・`.ts`・`.css` に `dark:` の class と `@custom-variant dark` が無いこと（R-01）。
- [X] T003 [P] ナビの項目の単体テスト `test/nav-items.test.ts`（新しい。FR-006・FR-007、data-model.md の 2）:
  - 未ログインとログイン中で4つ目が「ログイン」（`/login?locale=…&return_to=…`）と「マイページ」（`/profile`）に替わる。
  - 今いる項目: `/`、`/izakayas`、`/izakayas/12`、`/plans`、`/plans/new`、`/plans/3/edit`、`/profile`、`/profile/edit`、`/login`。規約・プライバシー・問い合わせ・エラーの画面ではどれも今いるとしない。
  - 戻り先は今の `pathname + search`（言語の指定とほかのクエリを含む。例: `/izakayas?locale=en&shown=20`）。`/login` にいるときは、今の `return_to` をそのまま引き継ぎ、無ければ付けない。値の確かめは関数でせず、`/login` の loader に任せる（data-model.md の 2）。href は `/login?locale=<言語>&return_to=<エンコードした値>` の並び。

### 実装

- [X] T004 配色と光の変数 `app/app.css`（data-model.md の 1、`docs/design.md` の 1・2）: `:root` に値を1組だけ置き、`@media (prefers-color-scheme: dark)` の分岐と `@custom-variant dark` を消す（R-01）。今ある `dark:` の class（`app/components/ui/button.tsx`・`input.tsx`・`textarea.tsx`・`app/components/profile-name-form.tsx`・`add-to-plan-form.tsx`・`app/routes/contact.tsx` の10か所）は、暗い側の値をふつうの class に移して `dark:` を消す（残すと OS のライトの設定で効かなくなる）。`color-scheme: dark`。今の変数の名前は残して値を替え、`--input-surface`・`--primary-strong`・`--accent-neon`・`--glow-soft`・`--glow`・`--nav-height` を足す。`@theme` の `--font-heading` を `"RocknRoll One", var(--font-sans)` にし、base の層で h1〜h3 に見出しの決まり（`font-family`・`font-weight: 400`・`font-synthesis: none`、長い名前は折り返す）を付ける。`--nav-offset` を足す（スマホは `calc(var(--nav-height) + env(safe-area-inset-bottom))`、768px 以上は 0）。動きを減らす設定で光の動きと滑らかなスクロールを止める（FR-005）。T002 が通ることを確かめる。
- [X] T005 `app/root.tsx`（FR-001・FR-004、contracts/screens.md の 1）: `<meta name="color-scheme" content="dark">` と `<meta name="theme-color" content="#07091a">`（ライトとダークの2つの `theme-color` があれば1つにする）。viewport の meta に `viewport-fit=cover` を足す（R-03）。Google Fonts の読み込みの URL に `family=RocknRoll+One` を足す（描画を止めない今の読み方のまま。`<noscript>` も）。CSP は変えない（`test/csp-entry.test.tsx` が通るまま）。
- [X] T006 ナビの項目の決まり `app/lib/nav-items.ts`（新しい。`navItems`。data-model.md の 2）。T003 が通ることを確かめる。

**Checkpoint**: 全部の画面が暗い地と新しい配色で出る（形はまだ今のまま）。既にある単体テストが通る。

---

## Phase 3: User Story 1 - どの画面も、落ち着いたネオン風の暗い見た目で読みやすい (Priority: P1) 🎯 MVP

**Goal**: 部品（ボタン・カード・入力欄・フラッシュ・帯の知らせ・フォーカスの輪）が `docs/design.md` の決まりで出る。OS のライトの設定でも暗い。

**Independent Test**: spec の US1 の Independent Test。

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [X] T007 [US1] E2E `e2e/dark-theme.spec.ts`（新しい。FR-001・FR-005、SC-002）: `colorScheme: "light"` と `"dark"` の両方で、範囲に入る全部の画面（plan.md の Scale/Scope）の `<html>` の地の色が同じ暗い色で、`color-scheme` が `dark`。入力欄と outline のボタンの計算後のスタイル（地・枠・文字の色）が、ライトとダークの設定で同じ（`dark:` の取り残しを見つける）。`reducedMotion: "reduce"` のとき、光の動き（`animation`・`transition` の長さ）が 0。
- [X] T008 [US1] `e2e/contrast.spec.ts` を直す（FR-003、SC-001）: 組を、スマホ（390×844）／パソコン（1280×800）× 日本語／英語 × OS のライト／ダークの設定に替え（FR-017・SC-001）、範囲に入る全部の画面（plan.md の Scale/Scope）で、自動の検査（axe の色のコントラスト）の違反が 0。フォーカスの輪（Tab で移したリンク・ボタン・入力欄）の 3:1 も確かめる。

### Implementation for User Story 1

- [X] T009 [P] [US1] shadcn/ui の部品の見た目 `app/components/ui/button.tsx`・`card.tsx`・`input.tsx`・`textarea.tsx`・`label.tsx`・`alert.tsx`（`docs/design.md` の 5、FR-002）: ボタンの主・副・危険、カードの地と枠、入力欄の `--input-surface` と丸い角、フォーカスの輪（R-07。今の `ring-ring/50`・`outline-ring/50` を2色の輪に替える）。光は操作したところだけ（R-06）。
- [X] T010 [P] [US1] フラッシュと帯の知らせの色 `app/components/flash-message.tsx`・`flash-area.tsx`・`action-notice-bar.tsx`・`field-error.tsx`（暗い地の4種類。振る舞いと文言は今のまま）。
- [X] T011 [US1] 写真の背景の画面の上の枠 `app/components/photo-background.tsx`（暗い地。写真は今のまま。contracts/screens.md の 9）。T007・T008 のうち、この Phase の画面の分が通ることを確かめる（ほかは US2〜US4 で通す）。

**Checkpoint**: 形は今のままで、色・書体・部品が新しい決まりになる。

---

## Phase 4: User Story 2 - 画面の下のナビで、どこからでも主な画面へ行ける (Priority: P1)

**Goal**: スマホの下のナビ（4項目）、パソコンのヘッダーのナビ、ヘッダーは言語だけ、ログアウトはマイページへ。

**Independent Test**: spec の US2 の Independent Test。

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [X] T012 [P] [US2] E2E `e2e/bottom-nav.spec.ts`（新しい。FR-006〜FR-009、SC-003、contracts/screens.md の 1・2）:
  - スマホの幅で、トップ・一覧・旅程表の一覧・マイページから、ほかの3つへナビの1回の押下で行ける。今いる項目に `aria-current="page"`。名前が読み上げで伝わる（`getByRole("link", { name })`）。押せる大きさ 48×44px 以上。
  - `?locale=en` で開くと、ナビのリンクが `locale=en` を保つ。JavaScript を止めても、ナビがふつうのリンクで動く。
  - 未ログインは4つ目が「ログイン」で、押すと `/login` の道で、クエリの `locale` と `return_to`（今の道とクエリ。言語の指定を含む）が合う（URL を分けて比べる）。英語の一覧 `/izakayas?locale=en&shown=20` から押してログインすると、同じ URL に戻る。ログイン中は「マイページ」。
  - 一覧の最後のカード・フッター・帯の知らせ（F7）がナビに隠れない（要素の下の端がナビの上の端より上。帯はナビの上に出る）。Tab で移した部品がナビの下に隠れない。
  - 入力欄にフォーカスし、`window.visualViewport` を差し替えて高さを 75% 未満にし `resize` を送ったとき、ナビが見えなくなり `inert` になる。戻すと出る。`scale` が 2 のとき（拡大しただけ）と、フォーカスが入力欄に無いときは隠れない。
  - パソコンの幅（1280）では下のナビが無く、ヘッダーに4項目が文字で並ぶ。名前 `nav.label` の navigation は、どの幅でも見えるのが1つだけ（ナビは `getByRole("navigation", { name })` で引く。フッターの `<nav>` は数えない）。
  - ヘッダーの右上は言語の切り替えだけ。サイト名はトップへのリンク。
- [X] T013 [P] [US2] E2E を直す `e2e/profile.spec.ts`・`e2e/auth.spec.ts`（contracts/screens.md の 8、FR-009）: ログアウトはマイページの最後のボタンで、`/logout` への POST・CSRF の確かめ・ログアウトの後の画面は今のまま。ヘッダーのログアウト・ログインを引いていた確かめは、ナビとマイページに引き直す（確かめる中身は変えない）。`/login` で今の `return_to` を引き継ぐ確かめ（`auth.spec.ts` の LOW-3）は、ナビの「ログイン」で残す。
- [X] T013a [US2] 共通の手順 `e2e/helpers/login.ts` に `loginViaNav(page, locale)`（ナビの「ログイン」→ `/login` → ログインのボタン → ナビの「マイページ」が出るまで待つ）と `logoutViaProfile(page)` を作り、ヘッダーの「Googleログイン」をその場で押してログインする所、`getByRole("banner")` の中のマイページ・ログアウトを引く所を、全部それに替える（research.md R-10。確かめる中身は弱めない）。直すファイル（2026-12-15 に grep した一覧。始める前に `header\.(login|logout|mypage)|getByRole\("banner"\)|loginAtTop|in-app-browser-header` で grep し直し、増えていれば足す）: `e2e/helpers/f3-screens.ts`・`f4-screens.ts`・`f5-screens.ts`・`f7-screens.ts`・`error-notices.ts`、`e2e/auth.spec.ts`・`contrast.spec.ts`・`error-notices-a11y.spec.ts`・`error-notices.spec.ts`・`errors.spec.ts`・`favorites.spec.ts`・`head-and-analytics.spec.ts`・`headers.spec.ts`・`izakaya-detail.spec.ts`・`izakaya-list-more.spec.ts`・`locale.spec.ts`・`map.spec.ts`・`nearby.spec.ts`・`opening-hours.spec.ts`・`plan-add.spec.ts`・`plan-edit.spec.ts`・`plan-journey.spec.ts`・`plan-reorder.spec.ts`・`plan-share.spec.ts`・`plans-bundle.spec.ts`・`plans-csrf.spec.ts`・`plans.spec.ts`・`profile.spec.ts`・`screenshots.spec.ts`・`top.spec.ts`。ヘッダーに出るアプリ内ブラウザの案内（`in-app-browser-header`）の確かめと撮影は、入口が無くなる（C-030）ので消し、`/login` の案内の確かめが残っていることを確かめる。T016 の前に済ませる。

### Implementation for User Story 2

- [X] T014 [US2] 辞書のキー `nav.*`（data-model.md の 3）を `app/i18n/ja.ts`・`app/i18n/en.ts` に足す。
- [X] T015 [US2] ナビの部品 `app/components/bottom-nav.tsx`（新しい。`navItems`、1〜3 とマイページは `LocaleLink`、「ログイン」は組み立てた href のふつうのリンク、lucide のアイコン R-08）。2つの描き方（ヘッダーの中の `hidden md:flex` と、root で `<header>` の外に置く下の `md:hidden`）。どちらも名前 `nav.label`（R-03、contracts/screens.md の 1）。入力中に隠す（3つの条件と `inert`。R-03）。
- [X] T016 [US2] ヘッダー `app/components/site-header.tsx`（FR-009）: 左にサイト名、右に言語の切り替えだけ。`LoginButton`・ログアウト・マイページのリンクを外し、パソコンの幅でナビ（ヘッダーの版）を入れる。`LoginButton` の部品そのものと案内の `placement: header` は T031 で消す。
- [X] T017 [US2] 枠 `app/root.tsx`（下のナビを `<header>` の外に置く。`<main>` の最後の空きと `<html>` の `scroll-padding-bottom` に `var(--nav-offset)`）と帯 `app/components/action-notice-bar.tsx`（`bottom: var(--nav-offset)`。`<html>` に書く `scrollPaddingBottom` を `calc(<帯の高さ>px + var(--nav-offset))` にし、消えたら書いた値を外す。スマホで下の余白を二重に足さない。FR-008、R-03）。単体テスト `test/action-notice-bar.test.tsx`（`bottom-0` と scroll-padding の確かめ）も合わせて直す。画面の高さいっぱいの枠（`min-h-[calc(100svh-3.5rem)]`。`error-page.tsx`・`home.tsx`・`contact.tsx`・`login.tsx`・`profile.tsx`・`profile-edit.tsx`）から `--nav-offset` も引く。
- [X] T018 [US2] マイページの最後にログアウト `app/routes/profile.tsx`（今のヘッダーのフォームを移す。contracts/screens.md の 8）。T012・T013 が通ることを確かめる。

**Checkpoint**: どの画面からでも主な4画面へ1回で行ける。

---

## Phase 5: User Story 3 - トップ・居酒屋一覧・居酒屋詳細が、モックの案2の形になる (Priority: P1)

**Goal**: contracts/screens.md の 3〜5・10 の形。写真の部品の見た目と地図の暗い配色。

**Independent Test**: spec の US3 の Independent Test。

### Tests for User Story 3（先に書き、失敗することを確かめる）

- [X] T019 [P] [US3] E2E を直す `e2e/top.spec.ts`（FR-010）: 今のネオンの写真が出る、見出しと説明、入口の2枚（「呑みに行く」→ `/izakayas`、「呑み計画を立てる」→ `/plans`）と `aria-describedby`。スマホで写真の高さが画面の 55〜75%。ヘッダーのログインのリンクとロゴの確かめは、ヘッダーの新しい中身（サイト名と言語）とナビに直す。
- [X] T020 [P] [US3] E2E を直す `e2e/izakayas.spec.ts`・`e2e/izakaya-detail.spec.ts`（FR-011・FR-012）: カードの中の順（店名のリンク → 写真の部品 → タグ → ハートと追加）、スマホで1列、詳細の順（店名とタグ → 写真の部品 → 3つのリンク → 紹介文）。選んだタグにチェックの印が残る。写真の部品の枠の幅が 390px と 1280px の幅で 180〜300px（詳細は 250〜400px）。写真の部品を包むリンクや、上に重なる要素が無い（部品の枠の中心の `elementFromPoint` が部品か、その子）。
- [X] T021 [US3] 写真の部品の数と見た目 `e2e/izakayas.spec.ts`（写真の要素を数えている今のテストのあたり。T020 と同じファイルなので T020 の後。FR-013・FR-014、SC-004）: 最初の画面で作る写真の部品がスマホ 4・パソコン 12 以下のまま。帰属の要素に `dark-scheme-color="white"`、部品の枠に `color-scheme: dark`。
- [X] T022 [P] [US3] 地図の E2E `e2e/map.spec.ts`（FR-018、contracts/screens.md の 10）: 偽物が記録した `mapOptions` に `colorScheme: "DARK"` がある（今の `toEqual` の確かめに足す）。読むライブラリは `maps`・`marker` のまま（`core` を読まない）。Map ID・読む回数は今のまま。

### Implementation for User Story 3

- [X] T023 [P] [US3] トップ `app/routes/home.tsx`（contracts/screens.md の 3。写真は `public/images/` の今のもの）。
- [X] T024 [US3] 一覧 `app/routes/izakayas.tsx`・`app/components/izakaya-card.tsx`・`app/components/izakaya-list-more.tsx`・`app/components/favorite-button.tsx`（contracts/screens.md の 4。並び・振る舞い・F8 の段階表示は今のまま）。詳細 `app/routes/izakaya.tsx`（contracts/screens.md の 5）。
- [X] T025 [US3] 写真の部品の変数と帰属の色 `app/components/place-photo.tsx`（data-model.md の 5、`docs/design.md` の 7。帰属の `dark-scheme-color="white"` を作った後に付け、単体テスト `test/place-photo.test.tsx` に足す）と、地図 `app/components/izakaya-map.tsx`・`app/lib/google/maps-types.ts`（MapOptions に `colorScheme`）・`app/lib/google/maps-loader.e2e.ts`（受け取った `colorScheme` を記録）。T019〜T022 が通ることを確かめる。

**Checkpoint**: 主な3画面がモックの案2の形になる。

---

## Phase 6: User Story 6 - ログインしていない人に、ログインするとできることを紹介する (Priority: P2)

**Goal**: ログインの画面に紹介のスライド（4枚）。どの入口からもログインの画面へ。

**Independent Test**: spec の US6 の Independent Test。

### Tests for User Story 6（先に書き、失敗することを確かめる）

- [X] T026 [US6] E2E `e2e/login-intro.spec.ts`（新しい。FR-019・FR-020、contracts/screens.md の 6・7）:
  - 未ログインで `/login` を開くと、紹介（`aria-roledescription="carousel"`、4枚、各枚のラベル「1 / 4」など）と、その下の Google のログインのボタン。スマホの幅で、スライドとボタンが最初の画面に入る。
  - 次へ・前へのボタンと、横の並びにフォーカスがあるときの左右の矢印のキー（ブラウザのスクロール）で枚が替わる。並びは `tabindex="0"` と名前を持つ。端では押せない（`aria-disabled`）。勝手には送らない（5秒待っても1枚目）。種別の名前（`aria-roledescription`）が辞書の文言で、絵の SVG は読み上げに出ない。axe の違反が 0。
  - `reducedMotion: "reduce"` で `scroll-behavior` が滑らかにならない。JavaScript を止めると、4枚が縦に積まれ、前後のボタンが無い。
  - ナビの「ログイン」と「旅程表を作成(Googleログイン)」を押すと、Google のログインを始めずに `/login?locale=…&return_to=…`（戻り先は洗い出しのテーブルのとおり）。そこで偽の Google でログインすると、元の画面（旅程表は作成の画面）に戻る。
  - ログイン中に `/login` を開いたときは今の振る舞いのまま。
  - 英語で紹介の文言が英語になる。絵の中の店名は架空のもの。
- [X] T027 [US6] E2E を直す `e2e/auth.spec.ts`・`e2e/plans.spec.ts`・`e2e/error-notices.spec.ts`（アプリ内ブラウザの案内の確かめを含む）: ヘッダーのボタンや「旅程表を作成」で、その場で Google のログインを始めていた確かめを、`/login` を経る形に直す（確かめたいこと〈ログインの後に戻る先、アプリ内ブラウザの案内〉は変えない）。

### Implementation for User Story 6

- [X] T028 [US6] 辞書のキー `login_intro.*`（data-model.md の 3）を `app/i18n/ja.ts`・`app/i18n/en.ts` に足す。
- [X] T029 [US6] 紹介の部品 `app/components/login-intro.tsx`（新しい。data-model.md の 4、research.md の S-04、contracts/screens.md の 6。CSS の scroll-snap、`IntersectionObserver`、`@media (scripting: none)` で縦に積む、絵はアプリの画面を簡単にした SVG〈`aria-hidden`〉で文字は辞書から）。
- [X] T030 [US6] ログインの画面 `app/routes/login.tsx`（紹介 → ボタン → 説明の順。contracts/screens.md の 6）。
- [X] T031 [US6] 入口 `app/components/login-button.tsx`・`app/routes/plans.tsx`（洗い出しのテーブル）: `LoginButton` を消し、`LoginStartButton` を `/login` へのふつうのリンク（ボタンの見た目）にする。`LoginPageButton` と `getLoginFlow` は今のまま。使わなくなった `in-app-browser-notice.tsx` の `placement: header` の分岐を消す。T026・T027 が通ることを確かめる。

**Checkpoint**: 未ログインの人が、どの入口からでも紹介を見てからログインする。

---

## Phase 7: User Story 4 - ほかの画面も、同じ見た目の決まりで読める (Priority: P2)

**Goal**: 範囲に入るほかの画面（contracts/screens.md の 9）を、構成・文言・操作は今のまま、新しい決まりで出す。

**Independent Test**: spec の US4 の Independent Test。

- [X] T032 [US4] 旅程表の画面 `app/routes/plans.tsx`・`plan.tsx`・`plan-new.tsx`・`plan-edit.tsx`・`izakaya-plans.tsx` と部品 `app/components/plan-*.tsx`・`add-to-plan-form.tsx`・`delete-button.tsx`・`char-counter.tsx`（class の替えだけ。FR-015）。
- [X] T033 [P] [US4] マイページ・名前の編集・問い合わせ・規約・プライバシー・エラー・404 `app/routes/profile.tsx`・`profile-edit.tsx`・`contact.tsx`・`terms.tsx`・`privacy-policy.tsx`・`not-found.tsx`、`app/components/legal-document.tsx`・`error-page.tsx`・`profile-name-form.tsx`・`site-footer.tsx`。
- [X] T034 [US4] 既にある E2E の全部（`e2e/plan-*.spec.ts`・`plans*.spec.ts`・`profile.spec.ts`・`static-pages.spec.ts`・`errors.spec.ts`・`error-notices*.spec.ts`・`favorites.spec.ts`）を流し、確かめる中身を弱めずに通す（SC-005）。T008 のコントラストの検査が全部の画面で通ることを確かめる。

**Checkpoint**: 範囲に入る全部の画面が、同じ配色・書体・部品で出る。

---

## Phase 8: User Story 5 - 見た目の決まりを `docs/design.md` に残す (Priority: P3)

**Goal**: 実装で決まった値と決まりを `docs/design.md` に写し、撮影の決まりを改める。

- [X] T035 [P] [US5] `docs/design.md`（FR-016。9 の写真の一覧からトップのカードのビールと乾杯を外す。`public/images/README.md` の用途の欄も直す）を、実装で決まった値（ナビの高さ、光の値、部品の決まり）に合わせて直し、変更の履歴に足す。
- [X] T036 [P] [US5] 憲法の撮影の決まりを改める（S-05。Nao の承認の後）: `.specify/memory/constitution.md` の関門2の撮影を「スマホとパソコンの幅 × 日本語と英語」にし、版を 1.1.0 に（Sync Impact Report は PR の本文に載せる）、`docs/plan.md` の2章も同じに直す。
- [X] T037 [US5] `docs/architecture.md`（plan.md の Constitution Check の Technology & Platform）: 見た目の作り（暗い地だけ、書体、ナビ）、ログインの入口、地図のスタイルの節を直し、変更の履歴に足す。

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: 撮影・レビュー・全部の検査・関門2。

- [X] T038 画面の撮影を足す `e2e/screenshots.spec.ts` と `e2e/helpers/f9-screens.ts`（`@f9`。主な画面〈トップ・一覧・詳細・ログイン・旅程表の一覧・マイページ〉× スマホ／パソコン × 日本語／英語。S-05）。冒頭の注の撮影の命令に `@f9` を足す。T037 の後、`pnpm db:reset` の後、`SCREENSHOTS_DIR=specs/009-design-refresh/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f9` で撮り、Opus が全部を見て、崩れ・重なり・帰属の隠れ・ナビに隠れた中身・実データの形が無いことを確かめる。あわせて、拡大 200%（スマホの幅）でナビとログインのボタンが使えること、長い店名（合成データ）が見出しの書体で折り返すことを、撮影と目で確かめる（spec の Edge Cases）。
- [X] T039 Opus のサブエージェントに、コードの独立したレビューを頼む（コントラスト、写真の部品の決まり、ナビとキーボードと帯、ログインの入口と `return_to`、紹介のスライドの読み上げ、CSP、実データの混入）。指摘を直す（直したことを、この文書の最後に足す）。
- [X] T040 全部の検査を流す: `pnpm exec prisma generate`、`node scripts/check-migrations.ts`、`pnpm check:forbidden`、`pnpm typecheck`、`pnpm test`、`pnpm test:scripts`、`CLOUDFLARE_ENV=production pnpm build && node scripts/check-build-artifacts.ts`、`pnpm db:reset` と E2E の全部（`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e`）と `node scripts/check-build-artifacts.ts --expect-present`。ステージした差分に実データの形（`ChIJ|AIza|@gmail`）が無いことを確かめる。Chromium を取れないときは E2E を流さず、T041 に任せる。
- [X] T041 （CI）Nao に聞いてから、Actions の「CI」を PR のブランチで手動で動かす（`check` と `e2e`）。流したコミットと結果を PR の本文に書く。
- [X] T042 [P] STATUS・ROADMAP を写す（`docs/STATUS.md` の F9 の行、`ROADMAP.md` の F9 の状態）。`specs/009-design-refresh/quickstart.md` の 1〜4 を流し、食い違いがあれば文書か実装を直す。
- [X] T043 `/speckit-converge` を Converged まで回す（残りの作業があれば tasks に足して実装する）。
- [ ] T044 （Nao）関門2: 下書きの PR で、画面の撮影（SC-006）と、ナビと紹介の日英の文言を見て承認し、PR を Ready にしてマージする。

---

## Phase 10: Nao の準備とマージの後（staging の確認）

**Purpose**: Google Cloud の設定と、実機と本物の Google での確認（quickstart の 5・6）。

- [X] T045 （Nao）Google Cloud の「地図のスタイル」でダーク用のスタイルを作り、今の Map ID（staging と本番）に付ける（quickstart の 5、research.md の S-03）。マージの前でも後でもよい。
- [X] T046 （Nao）「Deploy staging」を main で動かし（マイグレーションは無い）、quickstart の 6 を確かめる（iPhone の Safari と Android の Chrome でのナビ・入力中・帯、地図のダーク、写真の部品と帰属、ナビの「ログイン」→ 紹介 → Google → 元の画面、数日後の請求の画面）。
- [X] T047 結果を `docs/staging-checks.md` の F9 に書く（件数と合否だけ。実データの値は書かない）。
- T045〜T047（2026-12-16）: PR #44 のマージ（`00ca3a9`）の後、Nao が staging で確かめて合格とした（結果は `docs/staging-checks.md` の F9）。地図は Map ID に地図のスタイルを付けなくても暗い見た目で出ていたので、T045 の作業は行わないことにした（Nao が確かめた）。請求の画面の確かめ（quickstart の 6 の3つ目）は数日後に残る。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**: すぐ始められる（関門1の後）。
- **Foundational（Phase 2）**: Setup の後。すべてのストーリーを止める。
- **US1（Phase 3）**: Phase 2 の後。MVP。
- **US2（Phase 4）**: US1 の後（ヘッダーと帯の色を US1 で替えた後に、置き場所を替える）。
- **US3（Phase 5）**: US2 の後（ナビの高さを使う）。
- **US6（Phase 6）**: US2 の後（ナビの「ログイン」を使う）。US3 と同じファイルを触らないので、US3 と並べてもよいが、サブエージェントには1つずつ渡す。
- **US4（Phase 7）**: US2・US6 の後（`plans.tsx` を US6 で触るため）。
- **US5（Phase 8）**: US4 の後（T036 は Nao の S-05 の承認の後なら、いつでもよい）。
- **Polish（Phase 9）**: 全ストーリーの後。
- **Phase 10**: T045 は関門1の後ならいつでも。T046・T047 は関門2とマージの後。

### Within Each User Story

- テストを先に書き、失敗することを確かめてから実装する。
- 同じファイル（`app/root.tsx`・`app/components/action-notice-bar.tsx`・`app/routes/plans.tsx`・`app/routes/profile.tsx`・`e2e/auth.spec.ts`・`e2e/izakayas.spec.ts`・`e2e/top.spec.ts`）を触るタスクは順に行う。T013a は多くの E2E を触るので、Phase 4 のほかのタスクと並べない。

### Parallel Opportunities

- T002 と T003。T009 と T010。T012 と T013。T019・T020・T022。T023 と T025。T035 と T036。

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1・2 を済ませる。
2. US1 を済ませ、コントラストの検査で確かめる（形は今のまま、色だけ新しい）。
3. US2（ナビ）と US3（主な3画面）を足す。ここまでで、モックの案2の主な見た目がそろう。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- 実装は Sonnet（effort high）に、Phase を1つずつ渡す。「（Nao）」「（CI）」のタスクと、Opus が自分でする T038 の確かめ・T039 は渡さない。

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Verify tests fail before implementing
- Commit after each task or logical group（件名は `F9: …`）
- Stop at any checkpoint to validate story independently

---

## 独立したレビューで直したこと

2026-12-15、tasks を別のエージェントが読んで確かめた（読むだけ。テストは流していない。高 2・中 9・低 6）。直したこと:

- 高: ヘッダーのログインを使う E2E の洗い出しが足りなかった → T013a を足し、直すファイルを全部並べた。`test/action-notice-bar.test.tsx` と `e2e/map.spec.ts` も、T017・T022 に入れた。
- 高: ナビの「ログイン」の戻り先から言語の指定を除いていた → 今と同じ `pathname + search`、`/login` では今の `return_to` を引き継ぐ（T003、data-model.md の 2）。
- 中: ナビの DOM の置き場所（T015・T017）、href の並びと比べ方（T012）、地図の確かめと変えるファイル（T022・T025）、写真の部品を数えるファイル（T021。[P] を外した）、帯とナビの scroll-padding（T017）、入力中に隠すテストの作り方（T012）、T007・T008 と spec の組み合わせ（両方の OS の設定）、配色のテストの作り方と足りない変数（T002、design.md の 1）、ナビの4つ目の文言（`nav.login`。spec の FR-006）。
- 低: ナビのランドマークの数え方、`placement: header` を消すタスク（T031 だけに）、Parallel の並び、画面の一覧の参照先、アイコンの名前（research.md R-08）、拡大 200% と長い店名（T038）、トップのヘッダーの確かめ（T019）。

---

## テストを先に書いたこと（2026-12-15）

Nao の指示（「テスト終わったら止めて報告して」）で、実装の前に全部の Phase のテストを先に書き、ここで止めた。

- 書いたテスト: T002・T003・T007・T008・T012・T013・T013a・T019〜T022・T026・T027。T017 と T025 のうちテストの部分（`test/action-notice-bar.test.tsx`・`test/place-photo.test.tsx`）も先に書いた（T017・T025 の実装の部分は残る）。単体テストのために、依存を足さない小さな偽の DOM `test/helpers/fake-dom.ts` を足した。
- 今の実装での結果: 単体テストは新しいものだけが失敗（アプリ側 6 件と `test/nav-items.test.ts` の読み込み、Node 側 `test/node/contrast.test.ts` の 14 件）。ほかは全部通る。`pnpm typecheck` は `app/lib/nav-items.ts` が無いことだけで落ちる。E2E はこの環境に Chromium が無く流していない（型は通る）。実装の後に E2E を流し、書き方の誤りがあれば直す。
- tasks に無かった判断:
  - トップの入口のカードは「アイコン・名前・説明」（contracts/screens.md の 3）なので、ビールと乾杯の写真を確かめるのをやめ、カードのフォーカスの輪は写真の上の輪ではなく `--ring` の2色の輪（R-07）を確かめる形にした。
  - ログアウトがマイページへ移るので、`auth.spec.ts` の「戻る」の確かめは、マイページへ戻り `/login` へ送られる形にした。Google のロゴの `alt=""` の確かめは `/login` のボタンへ移した。
- T011 の補い（2026-12-15、実装のとき）: 写真の上の枠（`bg-photo-scrim`。問い合わせ・ログイン・マイページ・名前の編集）は既に暗い半透明の地で、`--photo-scrim` は design.md の 1 で「今の値のまま」。T011 では写真の層に暗い地を足すだけにし、枠の角・影などの見た目の直しは、ログインを T030、ほかを T033 でする。
- US2 の実装のとき（2026-12-15）に直したテスト: `e2e/profile.spec.ts` のヘッダーにマイページが無いという確かめは、パソコンの幅ではヘッダーの版のナビにマイページがある（contracts/screens.md の 1）ので、「ナビの中にだけ1つ」に直した。`e2e/izakaya-detail.spec.ts` の「旅程表への追加は無い」は、ナビの「旅程表」と当たるので、本文（main）の中だけを見る形にした。ナビの下の空きは `<body>` の下の空き1か所にまとめた（本文の最後もトップのフッターも隠れない）。
- US6 の実装のとき（2026-12-15）: 紹介の本文と絵の中の架空の店名の文言は data-model.md に無かったので Claude が作った（`login_intro.*.body`・`login_intro.illustration.*`。関門2で Nao が日英の文言を見る）。アプリ内ブラウザの案内は `LoginPageButton` の中（ボタンのすぐ下）のままで、contracts/screens.md の 6 の「説明 → 案内」と順が少し違う（「LoginPageButton は今のまま」に合わせた）。
- US4 の実装のとき（2026-12-15）: 削除のボタン（`delete-button.tsx`）は、design.md の 1 の「`--destructive` … 削除の文字」に合わせて `variant="destructive"`（透明の地・`--input` の枠・失敗の色の文字）にした（Claude が決めた）。T034 の E2E はこの環境で流せず、読んで確かめただけ（T040・T041 で流す）。
- 実装の注意: トップのフッターは `<main>` の外にある。`--nav-offset` を `<main>` の最後の空きにだけ足すとフッターがナビに隠れ、T012 のフッターの確かめが落ちる（T017 でフッターの下にも空きを足す）。
- US3 の実装のとき（2026-12-15）に決めたこと:
  - 写真の部品の枠の幅（カード 180〜300px、詳細 250〜400px）は、`place-photo.tsx` の中ではなく、呼ぶ側（`izakaya-card.tsx`・`izakaya.tsx`）の入れ物で決めた。`test/place-photo.test.tsx` の「variant="detail" のサーバーの描画は card と同じ」を保つため。部品の CSS の変数と `color-scheme: dark` は、両方に共通の枠の class（`app/app.css` の `.place-photo-frame`）に置いた。
  - 詳細の3つのリンクの行のアイコンと外へ出る印は、`<a>` の外に重ねて置いた（`test/izakaya-page.test.tsx` がリンクの中身を文言だけと確かめているため。読み上げの名前も今のまま）。
  - トップの入口のカードが写真を使わなくなったので、`app/app.css` の `.bg-photo-beer`・`.bg-photo-cheers` を消した。`public/images/` の `beer.*`・`cheers.*` は残した（`e2e/headers.spec.ts` が配信の型を確かめている。`public/images/README.md` の用途の欄と `docs/design.md` の 9 は、まだ「トップのカードの背景」「ビール、乾杯」のまま）。
- US4 の実装のとき（2026-12-15）に決めたこと:
  - 旅程表のカード（`plan-card.tsx`・`plan-item-card.tsx`）は、一覧のカードと同じく角 20px・中の余白 16px・影なしにし、写真の部品の枠の幅（180〜300px）は入れ物の div で決めた（`izakaya-card.tsx` と同じ）。
  - 並べ替えの「落とす場所はシアンの 2px の線」（docs/design.md の 5）: dnd-kit の並べ替えは、つかんだカードそのものが落とす場所へ動き、別の落とす場所の要素は描かない。構成を変えないため、つかんでいるカードにシアンの 2px の破線の枠と中の光（`--glow`）を付けて、その両方を兼ねた（影と不透明度はやめた。破線の形で色だけに頼らない）。
  - トップのフッター（`site-footer.tsx`）は、F9 から写真の下に置かれ写真に重ならないので、写真の上の半透明の地（`bg-photo-scrim`）をやめ、暗い地（`--background`）と上の飾りの線にした。文字は 12px から 13px に（docs/design.md の 3 の「小さい文字 13px より小さくしない」）。`app/app.css` の `--photo-scrim` のコメントから「トップのフッターの地も今はこれ」を消した。
  - 写真の上の枠の中の入力欄（問い合わせ・名前の入力欄）の `bg-background` を外し、部品の `--input-surface` の地にした（docs/design.md の 5）。
  - 削除のボタン（`delete-button.tsx`）は、実装の担当は `variant="outline"` のまま残したが、その後 Claude が `destructive` にした（上の行）。
- US5 の文書のとき（2026-12-15）: `docs/design.md` を実装に合わせた。5 の並べ替えは、US4 の記録のとおり「つかんでいる店は破線の枠と中の光、落とす場所はつかんだカードそのものが動いて示す（別の線は描かない）」に直した。削除のボタンは、今のコードのとおり `destructive` と書いた（US4 の記録に「`destructive` にした」と「`outline` のまま」の2行があり、後の行は古い）。下のナビの文字は 12px（`text-xs`）だったので、design.md の 3 の「小さい文字 13px より小さくしない」に合わせて 13px に直した（Claude）。`public/images/` のビールと乾杯の画像のファイルは消さず、README の用途の欄を「使っていない」にした。
- T039 のレビューで直したこと（2026-12-15。Opus のレビューの指摘を、実装の担当が直した）:
  - `app/app.css` の `--nav-offset` を 0 にする media と、トップの写真を 2560 幅に替える media の 768px を、Tailwind の md と同じ `@media (width >= 48rem)` にそろえた（ナビの `md:hidden`・`md:flex` と境目が同じ）。
  - 横向きの iPhone の左右の安全域: `<body>` に `padding-inline: env(safe-area-inset-left) env(safe-area-inset-right)`（`app/app.css`）。ヘッダー（sticky）は `<body>` の中で余白を受ける。受けない下のナビ（`bottom-nav.tsx`）と帯（`action-notice-bar.tsx`。fixed）に同じ左右の余白を付けた。写真の背景（`photo-background.tsx`。飾りで画面全体を覆う）には付けていない。
  - フォーカスの輪の隙間を地の色に固めた: base の層の `:focus-visible` に `box-shadow: 0 0 0 2px var(--background), var(--glow-soft)`（輪と offset は今のまま。光は輪の外側）。`e2e/contrast.spec.ts` に、写真の上の枠の中の `/login` の Google のログインのボタンの輪の確かめ（`/izakayas` と同じ測り方で 3:1 以上）を足した。
  - トップの見出しと説明（`home.tsx`）を、写真の上の absolute をやめ、通常の流れで写真の下側に負のマージン（`-mt-36`）で重ねた。ぼかしの高さに最小（`min-h-80`。写真の最小の高さと同じ）を付け、文字が重なる所がいつも地の色の 85% 以上の濃さになるようにした。文字が伸びたら写真の下へ伸びる。写真の高さ（65svh）は今のまま。
  - 紹介の横の並び（`login-intro.tsx`）の名前を、section と別のキー `login_intro.track`（ja「スライドの一覧（左右の矢印のキーで移ります）」、en「Slides (use the left and right arrow keys)」）にした。`role="group"` は付けていない（`e2e/login-intro.spec.ts` が紹介の中の group を4枚だけと数え、今の枚を group の順で決めているため。止めた点として報告）。data-model.md の 3 に足した。
  - 写真の部品の帰属に `light-scheme-color="white"` も付けた（`place-photo.tsx`。OS がライトの設定でも暗い地で読める白）。`test/place-photo.test.tsx` に確かめを足した。
  - 下のナビの入力中の判定を、文字を打つ input だけに絞った（checkbox・radio・button・submit・reset・range・color・file を除く。textarea・select・contenteditable は今のまま）。画面の向きが変わったら（`orientationchange` か `innerWidth` の変化）、`innerHeight` の最大をそのときの値に取り直す（`bottom-nav.tsx`）。
  - 紹介の絵の中の架空の店名を、明らかに作り物と分かる名前にした（ja「立ち呑み みほん」「串かつ ためし」「おでん サンプル」、en「Sample Standing Bar」「Kushikatsu Tameshi」「Oden Sample」）。`e2e/login-intro.spec.ts` はこの文字を持っていない（合成データの店名が入っていないことだけを確かめる）ので、直していない。data-model.md の 4 の例も直した。
  - 帯（F7）が入力中に浮く件は、見た目だけなので直していない（メインの判断）。
  - `docs/design.md`（5・6・7 と履歴）と `docs/architecture.md`（帰属の色）を、上に合わせた。
  - レビューの低5の続き（Claude）: 横の並びに `role="group"` を付け、E2E の「各枚」は種別の名前（`aria-roledescription` が `login_intro.slide`）を持つ group だけを数える形にした（並びの group を数えない）。
- T040（2026-12-15）: E2E のほかは全部通った（prisma generate・check-migrations・check:forbidden・typecheck・単体 2436 件と Node の 505 件・本番のビルドと check-build-artifacts）。この環境に Chromium が無いので E2E は流さず、T041（CI）に任せる。
- CI の 1 回目（2026-12-15）で落ちた 29 件と直し方（原因はメインが調べた。直した後、この環境では E2E を流せないので型チェック・単体で確かめ、T041 で流し直す）:
  - 実装を直したもの:
    - フォーカスの輪の比 1.04（`e2e/contrast.spec.ts` の一覧の「検索」の主なボタン）: `button.tsx` の `transition-all` が輪（outline・box-shadow）も動かし、Tab の直後の輪が currentColor から始まっていた。動かす性質を輪に関わらないもの（`transition-[color,background-color,border-color,opacity,translate,transform]`）に絞った。テストは変えていない。
    - JavaScript が無いときの前後のボタン（`e2e/login-intro.spec.ts`）: `.login-intro-controls` の `display: none`（components の層）が要素の class の `flex`（utilities の層）に負けていた。class から `flex` を外し、`app/app.css` の `.login-intro-controls` に `display: flex` を置いた。`login-intro.tsx` の冒頭のコメントも、並びは `role="group"`（種別の名前は無い）の今の形に直した。
  - テストを直したもの（確かめる中身は弱めず、F9 の見た目・配置に合わせた）:
    - 帯とフォーカス（`e2e/error-notices.spec.ts`）: 最後のハートの次の Tab の先は下のナビのリンク（帯より下）。「帯に隠れない」を、フォーカスの要素の矩形が帯の矩形と重ならない（帯より上か下）として確かめる形にした。
    - viewport の meta（`e2e/head-and-analytics.spec.ts`）: 期待に `viewport-fit=cover` を足した（T005、research.md R-03）。
    - 紹介の矢印のキー（`e2e/login-intro.spec.ts`）: 滑らかなスクロールの途中で次のキーを押すと、scroll-snap-stop: always で同じ枚に戻る。並びのスクロールが今の枚の位置に止まるのを待つ関数（`waitForSnapSettled`）を足し、2回目・3回目のキーの前に呼ぶ。
    - マイページの最後のフォーカス（`e2e/profile.spec.ts` の2つ）: 「戻る」はログアウトのフォームを除いた中で最後、ログアウトのボタンが main の最後、の2つを確かめる形にした（contracts/screens.md の 8、FR-009）。
    - トップのナビの「ログイン」の戻り先（`e2e/top.spec.ts`）: 期待を `/?locale=…` の決め打ちから、今の画面のパスとクエリにした（`app/lib/nav-items.ts`、data-model.md の 2）。実装は変えていない。
- T041（2026-12-15、Nao の「CI を流して」）: 1 回目（f220c51）は check 通過・E2E 1052 通過 29 落ち。上の7つを直して 2 回目（cd6df77）は check・旧 SQL・E2E（1081 件）とも全部通過。
- T038（2026-12-15）: この環境では Chromium を取れないので、撮影は main に入れた手動のワークフロー「Screenshots」（PR #45）で撮った（aed272e、26枚）。Nao の指示で、画像はリポジトリに入れず Figma にまとめ、PR にはリンクだけを貼る（これまでの `specs/*/screenshots` とは違う）。Opus が全部を見て、崩れ・重なり・ナビに隠れた中身・実データの形が無いことを確かめた。写真の部品は E2E の偽物なので文字だけが出る（本物の見え方は staging）。拡大 200%（195 幅）では、ナビとログインのボタンは覆われずに押せるが、紹介の右の矢印でページが約 6px 横にはみ出し、「Googleログイン」の G の丸がボタンの左端から少し出る（軽微。直すかは関門2で決める）。長い店名は見出しの書体で折り返す。
- T048（2026-12-15）: 拡大 200%（CSS の幅 195px）のログインの画面のはみ出しを直した。紹介の前後のボタンの行（`login-intro.tsx`）は `gap-3` を `gap-2` にし、点の欄に `min-w-0 flex-wrap justify-center` を足した（狭い幅では点が縮んで折り返し、前後のボタンは 44×44px のまま枠の中に収まる。ふつうの幅は `justify-between` なので見た目が変わらない）。Google のログインのボタン（`login-button.tsx` の `BUTTON_CLASS`）に `h-auto min-h-11 max-w-full py-1 whitespace-normal` を足し、G の印の img に `shrink-0`、文字を `break-keep` の span で包み、欧文の後に和文が続く所に `<wbr>` を入れた（「Google」と「ログイン」の境目でだけ折り返す。読み上げの名前と textContent は変わらない）。ふつうの幅（390px・1280px）では今までどおり1行・高さ 44px。`e2e/login-intro.spec.ts` に、日英の幅 195px で `scrollWidth` が `clientWidth` 以下・前後のボタンが画面と紹介の中・G の印がボタンの中・ボタンが画面の中の確かめを足した（この環境では流していない。CI で流す）。`docs/design.md` の 5 の紹介のスライドの行と履歴に足した。JavaScript が無いときの形（`@media (scripting: none)`）は変えていない。

## Phase 11: Convergence

`/speckit-converge`（T043。2026-12-15）で見つかった残りの作業。FR-001〜FR-020・SC-001〜SC-006・US1〜US6 の受け入れの場面・Edge Cases・plan の決定（S-01〜S-05）・憲法 I〜VI を、今のコードと CI の 2 回目（cd6df77。E2E 1081 件通過）の結果に照らした。CRITICAL 0・HIGH 0・MEDIUM 0・LOW 2（partial 1・contradicts 1）。

- [X] T048 [US6] ログインの画面を拡大 200%（スマホの幅 390px の半分、CSS の幅 195px）で開いたとき、紹介の前後のボタンの行（`app/components/login-intro.tsx`）と Google のログインのボタンの G の印（`app/components/login-button.tsx` の `LoginPageButton`）が枠からはみ出さず、横のスクロールが出ないようにする。先に `e2e/login-intro.spec.ts` に、幅 195px で `scrollWidth` が `clientWidth` 以下であること・次へのボタンが画面の中にあること・G の印がボタンの矩形の中にあることの確かめを足す per Edge Cases（文字を大きくする設定〈拡大 200%〉） (partial)
- [X] T049 [US3] トップの入口のカード（「呑みに行く」「呑み計画を立てる」）に、今までのビールと乾杯の写真（`public/images/beer.*`・`cheers.*`）を戻す（2026-12-15 Nao が関門2の撮影を見て「今まで使っていた画像をそのまま継続利用」と決めた）。カードの写真の上の文字は半透明の地に載せ、フォーカスの輪は写真の上でも見える2色の輪にする。先に `e2e/top.spec.ts` に2枚の写真の確かめを戻す。`app/routes/home.tsx`・`app/app.css`、contracts/screens.md の 3・`docs/design.md` の 5・9・`public/images/README.md` も合わせる per spec Assumptions（今の写真はそのまま使う）。実装（写真を使わないアイコンのカード）が spec と食い違っていた (contradicts)
- [X] T050 [US4] フッターをやめる E2E を先に直す（FR-021、C-031。関門2で 2026-12-15 Nao が決めた）: `e2e/top.spec.ts` のフッターの確かめ（3つのリンク・X の共有・©）を「トップに `contentinfo` が無い、X の共有のリンクと © がどの画面にも無い」に替える。`e2e/static-pages.spec.ts`（または近いファイル）に、ログインの画面とマイページの一番下に、お問い合わせ・利用規約・プライバシーポリシーの3つのリンク（言語の指定を保つ。日英）があり、ナビに隠れず押せることを足す。`e2e/head-and-analytics.spec.ts` のフッターのリンクを押す所は、ログインの画面の一番下のリンクに引き直す（確かめる中身は弱めない）。`e2e/bottom-nav.spec.ts` のフッターがナビに隠れない確かめは、ログインの画面とマイページの一番下のリンクに引き直す。`e2e/profile.spec.ts` の「ログアウトのボタンが main の最後」は、ログアウトの後に3つのリンクが来る形に直す
- [X] T051 [US4] フッターをやめ、3つのリンクを置く（FR-021）: `app/routes/home.tsx` から `SiteFooter` を外し、`app/components/site-footer.tsx` を消す（`xShareUrl` を使う所が無ければ一緒に消す）。小さな部品（例 `app/components/legal-links.tsx`。言語を保つ `LocaleLink` の3つ、13px 以上、押せる大きさ 24px 以上）を作り、`app/routes/login.tsx` の一番下と `app/routes/profile.tsx` の一番下（ログアウトのボタンの下）に置く。使わなくなった訳語（`footer.tag`・`footer.x_logo_alt`・`footer.title` など）を `app/i18n/ja.ts`・`en.ts` から外す。`public/images/x-logo.svg` は、ほかに使う所が無く `e2e/headers.spec.ts` も見ていなければ残す（ファイルは消さない）。`--nav-offset` のフッターの分の余白（T017）を見直す。T050 が型と単体で通ることを確かめる
- [X] T052 [US5] 文書を写す（FR-021）: contracts/screens.md（1・3・6・8・9 のフッターとリンクの所）、`docs/design.md`（フッターの決まりと変更の履歴）、`docs/architecture.md` の 5 節、`public/images/README.md`（x-logo の用途）、data-model.md の 3（辞書のキー）。T038 の撮影はやり直さない（関門2の撮り直しは CI と同じく Nao に聞いてから）
- [X] T053 [US3] CI（0709b91）の E2E で落ちた2つを直す: (1) トップの入口のカードの写真のクラス（`bg-photo-beer`・`bg-photo-cheers`）が `cn`（tailwind-merge と同じ合わせ方）で `bg-card` とぶつかるとして落ち、写真が出ていなかった。`app/routes/home.tsx` の `TopCard` で写真のクラスを `cn` に通さずにつなぎ、`test/home-page.test.tsx` で日英のカードに写真のクラスと `bg-card` が両方あることを確かめる。(2) `e2e/locale.spec.ts` の「英語のまま、フッターのリンクをたどっても英語」の3つを、ログインの画面の一番下のリンク（FR-021）から始める。
- T043 の2回目（2026-12-15）: T048〜T053 の後のコード（fdebb64）を、FR-001〜FR-021・SC-001〜SC-006・US1〜US6・Edge Cases・S-01〜S-05・憲法 I〜VI と、CI の 4 回目（fdebb64。型・単体・旧 SQL・E2E 1093 件すべて通過）に照らした。残りの作業は無い（Converged）。1 回目の LOW 2 つは T048・T049 で、関門2の決定（フッターをやめる）は T050〜T052 で、CI の 3 回目（0709b91）で落ちたカードの写真と英語のリンクのテストは T053 で済んだ。
- T049（2026-12-15）: トップの入口のカードを、今までのビール（呑みに行く）と乾杯（呑み計画を立てる）の写真のカードに戻した（Nao の関門2の決定）。`app/app.css` に `.bg-photo-beer`・`.bg-photo-cheers`（main と同じ `image-set()` の AVIF と JPEG）を戻し、`home.tsx` の `TopCard` を写真のカードにした（写真は CSS の背景で `bg-cover bg-center`、届く前は `--card` の地。名前〈h2、見出しの書体〉と説明はカードの下側の `bg-photo-scrim` の地〈角 12px〉に `text-photo-foreground` で載せる。角 20px・`--border` の線・最小の高さ 176px〈パソコンの幅 224px〉。光と影は付けない。指したときは線をシアンにし、`motion-safe:` のときだけ少し上へ動かす〈transition は transform だけ〉。アイコンと矢印はやめた）。フォーカスの輪は、今の写真の上の枠と同じ base の層の輪（シアンの 2px と、地の色に固めた 2px の隙間）で、`--photo-focus` は使っていない（輪の隙間が地の色に固まるので写真の明るさに左右されない）。リンクの名前・`aria-describedby`・行き先・並び（スマホは縦、パソコンは横）は今のまま。`e2e/top.spec.ts` に、2枚の写真（カードの CSS の背景がビールと乾杯）・名前と説明が `--photo-scrim` の地の上にあること・カードに影が無いことの確かめを足し、背景の写真のテストを「ビールと乾杯を使わない」から「使う」に戻した。カードのフォーカスの輪の確かめは、「outline か box-shadow のどちらかが `--ring`」から、`outline` が 2px・実線・offset 2px・`--ring` の色で、かつ box-shadow に地の色の広がり 2px がある（2色の輪）ことを両方確かめる形に強めた。contracts/screens.md の 3、`docs/design.md` の 5・9 と履歴、`public/images/README.md`、research.md の R-05（追記1行）、`docs/architecture.md` の 5 節の1行、`e2e/contrast.spec.ts` と `test/node/contrast.test.ts` のコメントを合わせた。E2E はこの環境では流していない（CI で流す）。
- T050〜T052（2026-12-15）: Nao の関門2の決定（FR-021、C-031）どおり、フッターをやめた。トップの `SiteFooter` を外して `app/components/site-footer.tsx`（`xShareUrl` も。ほかに使う所も単体テストも無かった）を消し、お問い合わせ・利用規約・プライバシーポリシーの3つのリンクを新しい部品 `app/components/legal-links.tsx`（名前 `legal_links.label`〈ja「サイトの情報」、en「Site information」。案〉の `<nav>` に、言語を保つ `LocaleLink` の3つ。写真の背景の上なので、ほかの枠と同じ `--photo-scrim` の地・角 20px・線に `--photo-foreground` の 13px の下線つきの文字、押せる高さ 24px 以上、中央寄せで折り返す）にして、`login.tsx` の一番下（写真の上の枠の下。枠は残りの高さの中で上下の中央）と `profile.tsx` の一番下（ログアウトのボタンの下）に置いた。どちらも `<main>` の中。辞書から `footer.title`・`footer.tag`・`footer.x_logo_alt` を外し、`footer.contact`・`footer.terms_of_use`・`footer.privacy_policy` はキーの名前のまま使い続ける。`public/images/x-logo.svg` は残した（`e2e/headers.spec.ts` が配信の型を見ている）。`--nav-offset`（T017）は値を変えていない: ナビの下の空きは `<body>` の下の余白1か所なので、フッターが無くても、トップの入口のカードとログインの画面・マイページの一番下のリンクはナビに隠れない。トップの外側の `<div>`（フッターを `<main>` の下に置くためのもの）をやめ、画面の高さいっぱいの class を `<main>` に移した。E2E: `e2e/top.spec.ts` のフッターの確かめを「`contentinfo`・X の共有のリンクと X のロゴ・©・今までの ©サイト名とタグの文字・3つのリンクがトップに無い」に替え、新しい `e2e/legal-links.spec.ts`（日英。`/login` は未ログイン、`/profile` は合成の新しい人でログイン。3つのリンクが本文の最後の3つの操作で、言語を保つ href、スマホの幅でいちばん下までスクロールしてもナビに隠れず、高さ 24px 以上、押すと言語を保って移る、X の共有と © が無い。`/login` は JavaScript なしでも）と共通の関数 `e2e/helpers/legal-links.ts` を足した。`e2e/head-and-analytics.spec.ts` の2か所は `/login` で開いてログインの画面のリンクを押す形に（page_view の数・gtag.js の読み込みの確かめは今のまま）、`e2e/bottom-nav.spec.ts` のフッターの確かめはログインの画面とマイページのリンク（マイページはログアウトのボタンも）がナビに隠れない確かめの2つに、`e2e/profile.spec.ts` の「ログアウトが main の最後」の3か所は「リンクの並びを除いた中でログアウトが最後、その後に3つのリンクだけが続く」に直した。`e2e/static-pages.spec.ts`・`errors.spec.ts` の `contentinfo` が無い確かめは残し、コメントだけ直した。`e2e/screenshots.spec.ts`・`e2e/helpers/f9-screens.ts` はフッターを見ておらず、型も通る。文書は contracts/screens.md（1・3・6・8・9）、`docs/design.md`（3・5・6 と履歴）、`docs/architecture.md`（5 節と、2 節の部品の一覧、冒頭の F9 の1行）、`public/images/README.md`、data-model.md の 3 を直した。この環境に Chromium が無いので E2E は流していない（型は通る。CI で流す）。T038 の撮影はやり直していない。
