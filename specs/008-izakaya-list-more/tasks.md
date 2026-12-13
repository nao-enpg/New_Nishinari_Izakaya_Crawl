---

description: "Task list for F8 居酒屋一覧の段階表示"
---

# Tasks: 居酒屋一覧の段階表示（F8）

**Input**: Design documents from `specs/008-izakaya-list-more/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-03、R-01〜R-10）, data-model.md, contracts/（http・screens・head）, quickstart.md

**Tests**: 憲法 VI と spec の FR-015 がテストを求めている。決まり（`shown` の読み方、URL の作り、ボタンと件数の文の選び方、canonical、page_view を送るか）の単体テストを実装の前に書き、失敗することを確かめる。各ユーザーストーリーに E2E（偽の Google、計測の偽物、要求の数え方は F1・F4 のまま）を置く。D1 の文は変えないので、D1 の結合テストは足さない（合成データの並びを直に持つものだけを直す）。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - **済み**:
>   - plan は、設計に関わっていないサブエージェントのレビュー（高 2・中 4・低 6）を受けて、全部を反映した（research.md の最後）。
>   - tasks は、設計に関わっていないサブエージェントのレビュー（高 3・中 5・低 5）を受けて、全部を反映した（この文書の最後）。
>   - `/speckit-analyze`（2026-12-12）: CRITICAL 0・HIGH 0・MEDIUM 2・LOW 1。MEDIUM の2つ（タスクから FR-002・FR-005・FR-013・SC-003〜SC-005 への参照が無い、撮影の組み合わせが spec〈ライト／ダーク × 日本語／英語〉と contracts〈スマホ／パソコン × 日本語／英語〉で違う）を直した。LOW の1つ（architecture.md の直す節が spec は 4・5・7・10、plan は 3 も足す）は、plan のほうが広く、食い違いではないので直さない。
>   - ブランチ `feat/f8-izakaya-list-more` の push と、下書きの PR #31（2026-12-12 Nao が許可）。
>   - plan の選択 **S-01〜S-03** は、すべておすすめの A で承認（2026-12-12 Nao。チャットで答え、Claude が代理で PR #31 の本文に記入）。
>   - `checklists/review.md` の 20 項目は、すべて OK（2026-12-12 Nao。チャットで答え、今回に限り Claude が代理で PR #31 の本文に印を付けて写した）。
>   - 関門1を通った（2026-12-12）。
>
> **共通の決まり**
>
> - 依存を足さない。必要が出たら、止めて報告する。shadcn/ui の部品も足さない（`Button` は既にある）。
> - 作業環境の外でする作業（Nao の承認・実機、CI の実行）は、説明の頭に「（Nao）」「（CI）」と書いた。そこで止まり、頼むことを Nao に伝える。CI を手で動かす前は、Nao に聞く。
> - push の前に、次を流す（CLAUDE.md）。
>   - `pnpm exec prisma generate`
>   - `node scripts/check-migrations.ts`（F8 はマイグレーションを足さない）
>   - `pnpm check:forbidden`
>   - `pnpm typecheck`
>   - `pnpm test`・`pnpm test:scripts`
>   - `CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts`
> - E2E は、その Phase で足した・直した spec のファイルだけを流す（例: `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e e2e/izakaya-list-more.spec.ts`）。全部を流すのは T031。
>   - E2E の前に `pnpm db:reset` で手元の D1 を作り直す（T004 の合成データの後）。
>   - Chromium を取れない環境では、E2E を流さず、回避もしない。GitHub Actions の CI に任せる（その前に Nao に聞く）。
>   - E2E は `maps.googleapis.com` への要求を止め、起きたら失敗にする（F4 の contracts/google.md）。
> - loader と D1 の文を変えない。`shown` は loader で読まない（research.md R-02）。
> - root と一覧の `shouldRevalidate` を変えない。押下の `navigate` に `defaultShouldRevalidate: false` を渡す（research.md S-01）。
> - `shown` は計測に送らない。ログに項目を足さない。
> - テストとスクリーンショットは合成データだけを使う。実データの値（店名・place_id・API キー）は、コード・テスト・コミット・PR に書かない。
> - 関数の名前と型は、data-model.md の 2 と、この文書の各タスクに書いた名前のとおりにする（Phase ごとに別のサブエージェントが作るため）。変える必要が出たら、止めて報告する。
> - 辞書のキーは、使う Phase で足す（`test/i18n.test.ts` の「使われていない訳語が無い」のため）。
> - 本文とコメントは日本語で書き、「表」と言わず「テーブル」と言う。
> - マージ済みの spec（`specs/001-foundation/`・`specs/004-izakaya/`・`specs/005-plans/`）と、その撮影の画像は直さない（flow-forward）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）。
  - 画面: `app/routes/izakayas.tsx`・`app/components/`、文言: `app/i18n/ja.ts`・`app/i18n/en.ts`
  - 決まり（純粋な関数）: `app/lib/izakaya-search.ts`・`app/lib/izakaya-list-more.ts`・`app/lib/analytics-location.ts`・`app/lib/meta.ts`
  - 合成データ: `scripts/seed/synthetic.ts`
- テストの置き場所:
  - workerd 上のテスト: `test/`（D1 は `test/db/`）
  - Node 上のテスト: `scripts/seed/test/`
  - E2E: `e2e/`（共通の部品は `e2e/helpers/`）

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 始める前の検査が通ることを確かめる。

- [X] T001 `.specify/feature.json` が `{"feature_directory":"specs/008-izakaya-list-more"}` であることを確かめ、`pnpm install`・`pnpm exec prisma generate`・`pnpm typecheck`・`pnpm test`・`pnpm test:scripts` が main のまま通ることを確かめる（通らなければ止めて報告する）。

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: 合成データ（S-02）と、どのストーリーも使う決まりの関数（data-model.md の 2）。

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### テスト（先に書き、失敗することを確かめる）

- [X] T002 [P] 合成データのテストを直す `scripts/seed/test/synthetic.test.ts`（data-model.md の 6）: 載せている店が 25、番号 19〜28 が載せている店で座標とタグが無いこと、座標のある載せている店の数とタグごとの件数が今と同じこと。「新しい店はどれも fresh」を、座標のある 9〜18 に絞る。`SYNTHETIC_DATASET`・`SYNTHETIC_IZAKAYA_EXTRAS` の件数のテストは変えない。
- [X] T003 [P] 決まりの関数の単体テスト（FR-002・FR-005・FR-008・FR-015） `test/izakaya-search.test.ts`（足す）と `test/izakaya-list-more.test.ts`（新しい）:
  - `parseShown`: 無い・`abc`・`0`・`-1`・`1e3`・`010`・10 桁・`5`・`10`・`11`・`15`・`20`・複数（最後の値）・`%31%30`（data-model.md の 1、spec の Edge Cases）。
  - `withoutShown`・`withShown`・`izakayasMoreHref`: `shown` だけが変わり、ほかのクエリは元の文字と順のまま。言語の指定なし（`""`）、旧サイトの `utf8=%E2%9C%93&commit=…`、`q%5Bname_cont%5D=+a+`、空の `q%5Btags_id_all%5D%5B%5D=`、`shown` が2つ、`shown` のキーを %-エンコードしたもの（`sh%6Fwn`）。
  - `izakayasHref`: 検索・検索解除・タグ・絞り込み解除の出力に `shown` が無い（今の URL に `shown` があっても。FR-008・FR-015）。
  - `listMoreState`: 全件 0・9・10・11・20・25 と `shown` 10・20・30・40（残りがちょうど10件で「次の10件」、9件で「残りの9件」、全件10で件数の文なし、全件11で件数の文あり、全部を出した後もある）。

### 実装

- [X] T003a [P] loader を呼ばない条件の単体テスト `test/izakayas-revalidate.test.ts`（新しい。`test/plans-revalidate.test.ts` の形。FR-015）: `shown` だけが変わった送信の無い移動で、`defaultShouldRevalidate: false` のとき、root と一覧の `shouldRevalidate` がどちらも `false` を返す（S-01。経路の関数は変えないので、今のコードで通るはず。通らなければ止めて報告する）。
- [X] T004 合成データを足す `scripts/seed/synthetic.ts`（data-model.md の 6）: `SYNTHETIC_SEED_DATASET.izakayas` に番号 19〜28、`SYNTHETIC_SEED_EXTRAS` に同じ10店（`placeId(n)`・`hidden: false`・`location: null`）。店名は、店名検索のテストの語（data-model.md の 6）に当たらないもの。注（`SYNTHETIC_SEED_EXTRAS` の説明など）を直す。T002 が通ることを確かめる。
- [X] T005 合成データの並びを直に持つ単体テストを直す `test/izakayas-route.test.ts`・`test/db/izakaya-list.test.ts`（番号 1〜18 の並び。research.md R-10）。`pnpm test` が通ることを確かめる。
- [X] T006 決まりの関数を作る `app/lib/izakaya-search.ts`（`parseShown`・`withoutShown`・`withShown`・`izakayasMoreHref`）と `app/lib/izakaya-list-more.ts`（`listMoreState`）。`parseIzakayaSearch`・`izakayasHref` は変えない。T003 が通ることを確かめる。

**Checkpoint**: 合成データと決まりの関数がそろった。画面はまだ変わらない（既にある E2E は通るまま）。

---

## Phase 3: User Story 1 - 一覧を10件で始め、見たい人が10件ずつ足す (Priority: P1) 🎯 MVP

**Goal**: 最初は10件と、件数の文と「次の10件を表示」。押すと10件ずつ足す（loader を呼ばない、前のカードを作り直さない、フォーカスと読み上げ）。

**Independent Test**: spec の US1 の Independent Test。

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [X] T007 [US1] E2E `e2e/izakaya-list-more.spec.ts`（新しい。spec の US1 の 1〜6、FR-001〜FR-003・FR-005・FR-006・FR-013〜FR-015、SC-001・SC-004・SC-005、contracts/screens.md）:
  - 開くと番号 1・2・4・5・6・9〜13 の10件、件数の文「25件中10件を表示」、ボタン「次の10件を表示」。サーバーの HTML のカードも10件（`request` で取った本文を数える）。
  - 押すと 14〜23 が下に足され、URL が `shown=20`（`#` なし）、`history.length` が変わらない、`.data` の要求が無い、件数の文が「25件中20件を表示」、ボタンが「残りの5件を表示」、`window.scrollY` が 0 に戻らない。前の10件の `<article>` と写真の要素が同じ要素のまま（押す前に印の属性を付けて確かめる）。ハートの最後の応答（F4 の E2E の形）が残る。
  - 押した後のフォーカスが番号 14 のカードの見出しのリンク。件数の文が `role="status"`。
  - もう一度押すと 24〜28、ボタンが消え、件数の文が「25件中25件を表示」、フォーカスが番号 24 の見出しのリンク。
  - 素早く2回押す（`locator.evaluate((a) => { a.click(); a.click(); })` で、描画の前に2回）と、30件・`shown=30` になり、同じ店が重ならない（spec の Edge Cases。`.data` の要求も無い）。20件が出るのを待ってから押すと30件になる、も確かめる。
  - キーボード（Tab でボタンに移り Enter）でも押せる。
  - Ctrl（macOS は ⌘）を押しながら押すと、新しいページが開き（`context.waitForEvent("page")`）、元のページの件数は変わらない。中ボタンの押下も止めない（`click({ button: "middle" })` の後に元のページの URL と件数が変わらない）。
  - `shown=abc`・`shown=200` で応答が 200、URL が変わらない（`abc` は10件、`200` は25件でボタンが無い）。
  - 足したカード（番号 14）のハートを押すと、F4 のとおり動く。
  - どの押下も、画面が動き出すのを待ってから（`e2e/helpers/login.ts` の `waitForHydration`）。
  - 言語の指定の無い `/izakayas` で開いて押しても、URL は `/izakayas?shown=20` で、`.data` の要求が無い。
  - 10 件以下（タグで絞った一覧）ではボタンも件数の文も無い。0 件（店名で当たらない検索）ではカードもボタンも無い。
  - 英語（`?locale=en`）で "Showing 10 of 25"・"Show next 10"・"Show remaining 5"。
  - ログイン中で旅程表のある人は、足したカードの「追加」が動く（C-024。F5 の `e2e/plan-add.spec.ts` の形）。
  - 写真の要素（SC-001）: スマホの幅（390×844）で最後までスクロールしても 10 個以下、1回押して最後までスクロールしても 20 個以下。

### Implementation for User Story 1

- [X] T008 [P] [US1] カードに任意の `anchorId` を足す `app/components/izakaya-card.tsx`（`<article id>` と、貼り付くヘッダーに隠れないための `scroll-margin-top`。data-model.md の 4。マイページのカードは渡さない）。
- [X] T009 [P] [US1] 件数の文とボタンの部品 `app/components/izakaya-list-more.tsx`（新しい。contracts/screens.md の「件数の文とボタン」）と、辞書のキー `izakayas.index.show_more`・`show_remaining`・`shown_count` を `app/i18n/ja.ts`・`app/i18n/en.ts` に足す（data-model.md の 5。`fillMessage` で差し込む）。押下の扱いは T010 から受け取る（部品はリンクを描くだけ）。リンクは React Router の `<Link>` でなく、ふつうの `<a>`（research.md R-03）。
- [X] T010 [US1] 一覧の部品を直す `app/routes/izakayas.tsx`（research.md R-02・R-03）:
  - `useLocation().search` から `parseShown`。近い10件でないとき、カードは `shops.slice(0, visible)`。
  - 近い10件でないとき、カードの並びの直後に T009 の部品（`listMoreState`）。
  - 押下: 修飾キー・中ボタンでなければ `preventDefault` し、`navigate(withShown(今の search, 次の件数), { replace: true, preventScrollReset: true, defaultShouldRevalidate: false })`。次の件数は「頼んだ件数」の `useRef`（無ければ今出している件数）+ 10。`location.search` の `shown` が頼んだ件数に追いついたら ref を空にする（research.md R-03）。
  - フォーカス: 最後の押下で足した最初の店の番号を `useRef` に持ち、その店のカードが出た後の `useEffect` で見出しのリンクに `focus()`。移したら ref を空にする。
  - 地図のピン: 近い10件でないときは `useMemo(() => toMapMarkers(shops), [shops])`（全店。出す件数に頼らない）。近い10件のときは今のまま（research.md R-02。今は `visibleShops` から作っているので、カードを切ると同時に直さないと `e2e/map.spec.ts` の `expectMarkers(page, LISTED_IDS)` が落ちる）。
  - `shouldRevalidate` と loader は変えない。
- [X] T011 [US1] 全店が1ページに出ることを前提にしていた E2E を直す（research.md R-10）。まず `e2e/` の全体で `expectCards(page, LISTED_IDS)`・`LISTED_IDS.length`・カードと写真の要素の数を grep し、残らず直す。見つかっている箇所: `e2e/izakayas.spec.ts`（102・172・239 行のあたり、写真の要素の数、JavaScript を止めたとき、許可していないパラメータ）、`e2e/nearby.spec.ts`（255・312・411・446・465・492・514・526・544 行のあたり）、`e2e/map.spec.ts`（215・288 行のあたり）、`e2e/helpers/f4-screens.ts`（176・202 行のあたりの `toHaveCount(LISTED_IDS.length)`）。確かめたいことを変えずに、最初の10件か、`shown=30` で全店を開く形にする。**地図のピンの確かめ（`expectMarkers(page, LISTED_IDS)`）は直さない**（ピンは全店のまま。T010）。直したファイルの E2E を流す。
- [X] T012 [US1] T007 と T011 の E2E を流し、通ることを確かめる。`pnpm test` も通ること。

**Checkpoint**: US1 だけで、写真の部品の件数が10件に収まる（MVP）。

---

## Phase 4: User Story 2 - 戻る・読み直し・条件の変更でも、件数が分かりやすく保たれる (Priority: P1)

**Goal**: 「戻る」・読み直し・言語の切り替えで件数（と位置）が残り、検索・タグ・解除で10件に戻る。JavaScript が無くても動く。

**Independent Test**: spec の US2 の Independent Test。

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [X] T013 [US2] E2E を足す `e2e/izakaya-list-more.spec.ts`（spec の US2 の 1〜5、FR-004・FR-007・FR-008、SC-003、contracts/http.md の「一覧の中の移り方」）:
  - スマホの幅で、押して20件にし、番号 20 のカードまでスクロールして店名のリンクで詳細へ移り、「戻る」で20件と、スクロールの位置（`window.scrollY` が前の値の ±100px）が戻る。
  - 「戻る」の後に「進む」で詳細へ、もう一度「戻る」で20件（FR-007）。
  - `shown=20` で読み直すと20件。
  - `shown=20` から、店名の検索・検索解除・タグ・絞り込み解除で移った先の URL に `shown` が無く、10件。
  - `shown=20` から JP / EN で、`shown=20` が残り、20件（地図を開く前と、地図を開いた後〈文書の読み込み直し〉の両方）。
  - JavaScript を止めた一覧（`javaScriptEnabled: false` の新しい context）で押すと、URL が `shown=20#izakaya-14` になり、番号 14 のカードの見出しが画面に入っていて、貼り付くヘッダーに隠れていない。
- [X] T013a [P] [US2] 入口の 0 番（`lat`・`lng` を外す 302）で `shown` が残る単体テストを `test/legacy-location.test.ts` に1件足す（contracts/http.md の R05）。

### Implementation for User Story 2

- [X] T014 [US2] T013 で落ちたところを直す（見込み: 直すところは無い。`<ScrollRestoration />`・`LocaleSwitcher`・`izakayasHref` は今のままで足りるはず〈research.md R-04・R-05〉。落ちたら原因を調べ、直し方が research.md と違うなら止めて報告する）。T013 が通ることを確かめる。

**Checkpoint**: US1 と US2 で、段階表示が使える形になる。

---

## Phase 5: User Story 3 - 地図と近い10件は、出している件数に左右されない (Priority: P2)

**Goal**: 地図のピンは条件に合う全店（押しても立て直さない）。近い10件は今のまま。

**Independent Test**: spec の US3 の Independent Test。

### Tests for User Story 3（先に書き、失敗することを確かめる）

- [X] T015 [US3] E2E を足す `e2e/izakaya-list-more.spec.ts`（spec の US3 の 1〜3、FR-009・FR-010。偽の地図は F4 の `e2e/map.spec.ts` の形）:
  - 10件の一覧で地図を開くと、座標のある載せている店すべてのピン（`shown` によらない）。押して20件にしても、ピンを立て直さない（押す前に `[data-testid="e2e-marker"]` の要素に JS の印を付け、押した後も同じ要素が残っていること。`e2e/izakayas.spec.ts` の写真の印と同じ形。偽の地図〈`app/lib/google/maps-loader.e2e.ts`〉は変えない）。
  - `shown` なし（10件）で「現在地から近い10件」を押すと、最初の10件に入っていない店（14〜18 のどれか）を含む、全店から近い順の10件が出る。
  - `shown=20` で「現在地から近い10件」を押すと、ボタンと件数の文が無い、ピンはその10件。
  - 近い10件から「戻る」で、`shown=20` の20件に戻る。

### Implementation for User Story 3

- [X] T016 [US3] T015 と `e2e/map.spec.ts`・`e2e/nearby.spec.ts` が通ることを確かめる（ピンを全店から作る実装は T010 で済んでいる）。落ちたら原因を調べて直す。

**Checkpoint**: 地図と近い10件は F4 のまま。

---

## Phase 6: User Story 4 - 計測と検索エンジンには、件数の違いを持ち込まない (Priority: P2)

**Goal**: 押しても page_view を送らない。canonical と og:url に `shown` を入れない。

**Independent Test**: spec の US4 の Independent Test。

### Tests for User Story 4（先に書き、失敗することを確かめる）

- [X] T017 [P] [US4] 単体テスト（contracts/head.md）: `test/analytics-location.test.ts` に `shouldSendPageView`（前が `null`、絞った URL が同じ・違う、`shown` だけ違う、`return_to` だけ違う、`#` だけ違う）。`test/meta.test.ts` に `buildMeta` の canonical・og:url（`shown` を除く、ほかのクエリの文字と順を残す、`shown` だけなら `?` なし、`shown` が2つ）。
- [X] T018 [P] [US4] E2E を足す `e2e/head-and-analytics.spec.ts`（spec の US4 の 1〜3、FR-011・FR-012、SC-002）: 一覧で押しても page_view の数が増えない（2回押す）。その後タグを押すと1回増える。`/izakayas?shown=20&locale=ja` の canonical と og:url が `…/izakayas?locale=ja`。今ある page_view の回数のテストがそのまま通ること。

### Implementation for User Story 4

- [X] T019 [US4] T017 が失敗することを確かめた後に、`shouldSendPageView` を足す `app/lib/analytics-location.ts`、`Analytics` の比べ方を替える `app/components/analytics.tsx`（research.md R-06。許可リストは変えない）。
- [X] T020 [US4] T017 が失敗することを確かめた後に、canonical と og:url から `shown` を除く `app/lib/meta.ts`（`withoutShown`。research.md R-07）。
- [X] T021 [US4] T017・T018 が通ることを確かめる。

**Checkpoint**: すべてのユーザーストーリーがそろった。

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: 文書・撮影・コントラスト・CPU・レビュー・全部の検査。

- [X] T022 画面の撮影を足す `e2e/screenshots.spec.ts` と `e2e/helpers/f8-screens.ts`（`@f8`。contracts/screens.md の「撮影」。ボタンの出た状態を開く部品は T023 も使う）。冒頭の注の F1 の撮影の命令 `--grep-invert "@f3|@f4|@f5"` に `@f8` を足し、F8 の撮影の命令を書く。F4・F5 の撮影のテストは、F8 の画面を撮ることになっても、その画像をコミットしない（flow-forward）。
- [X] T023 `e2e/contrast.spec.ts` に、ボタンと件数の文が出た状態（最初の10件、残りの5件）を、ライト／ダーク × 日本語／英語で足す（C-008 の 4.5:1。research.md R-10。T022 の部品を使う）。
- [X] T024 T022 の後、`pnpm db:reset` の後、`SCREENSHOTS_DIR=specs/008-izakaya-list-more/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f8` で撮り、Opus が見て、崩れ・重なり・帰属の隠れ・実データの形が無いことを確かめる。
  - 記録（2026-12-12）: 24 枚（3 画面 × pc・sp × ja・en × light・dark）を撮った。代表の 6 枚を見て、崩れ・重なり・文字のはみ出しは無く、件数の文とボタン（「次の10件を表示」「残りの5件を表示」、全件では無し）も正しい。`ChIJ|AIza|@gmail` の形は画像のバイト列に無い（JPEG なので文字列の検索は参考）。カードの空白は合成データの写真・営業中・帰属の部品の文字。
  - 確認（2026-12-12、Opus）: 24 枚すべてを見た（パソコンは画面ごと、スマホは上・件数の文とボタンの周り・全件の画像の全体）。崩れ・重なり・はみ出しは無く、件数の文とボタンの文字は日本語・英語とも正しく、ライトとダークで読める。店名と place_id は合成の値だけ。
- [X] T025 [P] `docs/architecture.md` を直す（plan.md の Constitution Check の Technology & Platform、quickstart の 5）: 3 節（loader を呼ばない移動に「次の10件を表示」）、4 節（R05 の `shown`）、5 節（一覧のカードと写真の要素の数）、7 節（日次の上限。2026-12-05 の決定と F8 に合わせる）、10 節（page_view を送る時、canonical と og:url）。変更の履歴に足す。
- [X] T026 [P] `docs/poc/2026-11-14-cost-estimate.md` の一覧の写真の部品の見積もりを、段階表示に合わせて直す（research.md R-09。Issue #30 の目安）。
- [X] T027 一覧の CPU を手元で計る（SC-005、research.md R-08、quickstart の 4。F5 の R-12 と同じ計り方）。`shown` なしと `shown=30` を、F4 の全店の一覧と比べ、下がったかを research.md の R-08 に書く（Opus）。上がっていたら止めて報告する。
- [X] T028 `specs/008-izakaya-list-more/quickstart.md` の 1〜5 を流し、食い違いがあれば文書か実装を直す。
- [X] T029 [P] STATUS・ROADMAP を写す（Sonnet、effort medium）。`docs/STATUS.md` の F8 の行と「今すぐできる」、`ROADMAP.md` の F8 の状態。
- [X] T030 Opus のサブエージェントに、コードの独立したレビューを頼む（押下とフォーカスと2回押し、`shown` の読み方と URL、loader を呼ばないこと、page_view と canonical、ピンを立て直さないこと、写真の部品を作り直さないこと、合成データ、実データの混入）。指摘を直す（直したことを、この文書の最後に足す）。
- [X] T031 全部の検査を流す: `pnpm exec prisma generate`、`node scripts/check-migrations.ts`、`pnpm check:forbidden`、`pnpm typecheck`、`pnpm test`、`pnpm test:scripts`、`CLOUDFLARE_ENV=production pnpm build && node scripts/check-build-artifacts.ts`、`pnpm db:reset` と E2E の全部（`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e`）と `node scripts/check-build-artifacts.ts --expect-present`。ステージした差分に実データの形（`ChIJ|AIza|@gmail`）が無いことを確かめる。Chromium を取れないときは E2E を流さず、T032 に任せる。
- [X] T032 （CI）Nao に聞いてから、Actions の「CI」を PR のブランチで手動で動かす（`check` と `e2e`）。流したコミットと結果を PR の本文に書く。
- [X] T033 `/speckit-converge` を Converged まで回す（残りの作業があれば tasks に足して実装する）。
- [X] T034 （Nao）関門2: 下書きの PR で、画面の撮影と T027 の CPU の結果を見て承認し、PR を Ready にしてマージする。
  - 2026-12-12: Nao が PR #31 を Ready にし、マージした（`44849e2`）。関門2の前に、差分台帳の C-003 を日次クォータの設定に合わせて直すことも承認した（v0.21）。

---

## Phase 8: マージの後（staging の確認）

**Purpose**: 実機と本物の Google で確かめる（quickstart の 6、spec の Assumptions）。

- [X] T035 （Nao）「Deploy staging」を main で動かし（マイグレーションは無い）、quickstart の 6 を確かめる（iPhone の Safari と Android の Chrome での「次の10件を表示」・詳細から「戻る」の位置と件数・読み直し・言語の切り替え、写真の要素の数、Places UI Kit の件数、一覧の CPU〈F4 の S-08 の基準〉）。
  - （2026-12-12）Nao が「Deploy staging」を main（`44849e2`。run 48997796009）で動かし、実機の操作・読み上げ・写真の部品の数と Places UI Kit の件数は合格（Nao）。一覧の CPU（F4 の S-08 の基準）も、同じ日に合格した（Nao）。
- [X] T036 結果を `docs/staging-checks.md` の F8 に書く（件数と合否だけ。実データの値は書かない）。
  - （2026-12-12）1〜5 の結果を `docs/staging-checks.md` の F8 に書いた。6（一覧の CPU）も同じ日に合格と書き足した。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**: すぐ始められる（関門1の後）。
- **Foundational（Phase 2）**: Setup の後。すべてのストーリーを止める。
- **US1（Phase 3）**: Phase 2 の後。MVP。
- **US2（Phase 4）**: US1 の後（ボタンと `shown` を使う）。
- **US3（Phase 5）**: US2 の後（T013 と T015 が同じ E2E のファイルを触るため）。
- **US4（Phase 6）**: US3 の後（サブエージェントに Phase を1つずつ渡すため。T017・T019・T020 は Phase 2 の後ならいつでも書けるが、順に行う）。
- **Polish（Phase 7）**: 全ストーリーの後。
- **マージの後（Phase 8）**: 関門2とマージの後。

### Within Each User Story

- テストを先に書き、失敗することを確かめてから実装する。
- 同じファイル（`app/routes/izakayas.tsx`・`e2e/izakaya-list-more.spec.ts`）を触るタスクは順に行う。

### Parallel Opportunities

- T002・T003・T003a。T008 と T009。T013 と T013a。T017 と T018（その後に T019 と T020）。T025・T026・T029。

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1・2 を済ませる。
2. US1 を済ませ、E2E で確かめる（写真の部品が10件に収まる）。
3. US2 を足す（「戻る」で件数が戻らないと使いにくいので、MVP の直後に続ける）。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- 実装は Sonnet（effort high）に、Phase を1つずつ渡す。「（Nao）」「（CI）」のタスクと、Opus が自分でする T024 の確かめ・T027・T030 は渡さない。

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Verify tests fail before implementing
- Commit after each task or logical group（件名は `F8: …`）
- Stop at any checkpoint to validate story independently

---

## 独立したレビューで直したこと

2026-12-12、tasks を別のエージェントが読んで確かめた（読むだけ。テストは流していない）。直したこと:

- **高**: ピンを全店から作る実装を T016 から T010 に移した（カードを切ると同時に直さないと、地図の E2E が落ち、テストのほうを直してしまうおそれ）。T011 に「ピンの確かめは直さない」と書いた。
- **高**: 素早い2回押しの決まりが spec（2回目は1回目で増えた件数から足す）と contracts（無視する）で違った。spec にそろえ、research.md R-03・contracts/screens.md・T007・T010 を直した。E2E は結果が決まる形（描画の前の2回は `evaluate` の中で2回押す）。
- **高**: 実装（T019・T020）の [P] を外し、テストの後に行うと書いた。
- **中**: T011 の直す E2E に漏れ（`e2e/izakayas.spec.ts` の 102 行、`e2e/nearby.spec.ts` の 514・526・544 行）。grep で残らず直すと書いた。
- **中**: 偽の地図にピンの作り直しの数え方が無い。要素に印を付けて確かめる形にした（T015）。
- **中**: FR-015 の単体テスト2つ（loader を呼ばない条件、検索・タグ・解除の URL に `shown` が無い）を T003a・T003 に足した。
- **中**: US3 を US2 の後、US4 を US3 の後にした（同じファイル、1つずつ渡す決まり）。
- **中**: 撮影（T022）を先、コントラスト（T023）を後にした。F1 の撮影の命令に `@f8` を足す。
- **低**: 押す前に `waitForHydration`。「進む」・Enter・中ボタン・足したカードのハート・`shown=abc`・`shown=200`・入口の 0 番を足した。近い10件が全店から選ぶことを `shown` なしで確かめる。`parseShown` の引数をそろえた。ボタンはふつうの `<a>`。貼り付くヘッダーに隠れないよう `scroll-margin-top`。

2026-12-12、実装のコードを別のエージェント（Opus）が読んで確かめた（読むだけ）。高 0・中 2・低 6。直したこと:

- **中**: 現在地の取得を待つ間に「次の10件を表示」を押すと、URL の `shown` だけが変わったのに条件の変更とみなし、近い10件を捨てていた。比べる URL から `shown` を除き、近い10件へ移るときは今の URL（`shown` を含む）を使うようにした。E2E を足した（`e2e/izakaya-list-more.spec.ts` の US3 の 2・3）。
- **中**: 2回押しの決まりの書き方が、`shown` の無い URL（最初の10件）から押す場合にずれていた。contracts/http.md と research.md R-03 を直し、`?locale=ja` から `&shown=30` になる単体テストを足した。
- **低**: 条件が変わったとき、2回押しの件数とフォーカスの行き先を両方とも捨てる。
- **低**: quickstart の 6 に、スクリーンリーダー（VoiceOver・NVDA）で件数の読み上げを確かめる行を足した。
- **低**: Ctrl の E2E で、Shift と中ボタンも新しいページで開き、この一覧の件数が変わらないことを確かめる。
- **低**: research.md R-03 に、Space では `<a>` が押されないことを書いた。
- **低**: analytics-location.ts の ALLOWED_KEYS の近くに、画面の中身を変えるクエリを後で足すときはここにも足すこと（足さないと page_view が出ない）を書いた。
- **低**: 10 件という数を `LIST_MORE_STEP` 1つにまとめた。
