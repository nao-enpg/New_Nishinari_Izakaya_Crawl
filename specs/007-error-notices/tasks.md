---

description: "Task list for F7 エラーの知らせ"
---

# Tasks: エラーの知らせ（F7）

**Input**: Design documents from `specs/007-error-notices/`

**Prerequisites**: plan.md, spec.md, current-state.md, research.md（S-01〜S-04、R-01〜R-15）, data-model.md, contracts/（http・screens）, quickstart.md

**Tests**: 憲法 VI と spec の FR-014 がテストを求めている。決まり（失敗の分け方、帯のキーの選び方、欄の理由のキーと最初の誤りの欄、残りの文字数、ログインの理由を付けるか、店の追加の本文の読み方、ログインの失敗の分け方）の単体テストと、経路のテスト（loader・action を直接呼ぶ。401・422・302 の Set-Cookie・303）を、実装の前に書き、失敗することを確かめる。各ユーザーストーリーに E2E を置く。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - **関門1は 2026-12-13 に通った。**
> - **済み**:
>   - チェックリスト（`checklists/review.md`）の 21 項目: 2026-12-13 Nao がチャットで承認し、今回に限り Claude が代理で印を付けた（PR #35）。
>   - 2026-12-13 Nao が plan の選択 **S-01〜S-04** を承認した（4つともおすすめ）。差分台帳 v0.23 の C-026〜C-028 と spec の Assumptions・FR-007 に写した（T001）。
>   - `/speckit-analyze`（2026-12-13）: CRITICAL 0・HIGH 0・MEDIUM 2・LOW 3。MEDIUM の1つ（plan の部品の置き場所の古い書き方）と LOW 3 を直した。残りの MEDIUM（spec の FR-007 に S-04 がまだ無い）は、関門1の承認の後に T001 で spec に写した。
>   - tasks は、設計に関わっていない Opus のサブエージェントのレビュー（高 5・中 8・低 5）を受けて、全部を反映した（この文書の最後）。
>   - plan は、設計に関わっていない Opus のサブエージェントのレビュー（高 4・中 6・低 4）を受けて、全部を反映した（research.md の最後）。
>
> **共通の決まり**
>
> - 依存を足さない。足す必要が出たら、止めて報告する。shadcn/ui の部品も足さない（`button`・`input`・`label`・`textarea` は今ある）。
> - 作業環境の外でする作業（Nao の承認、CI の実行、staging、Node 26 などの入れ物の用意）は、説明の頭に「（Nao）」「（CI）」と書いた。そこで止まり、頼むことを Nao に伝える。
> - push の前に、次を流す（CLAUDE.md）。
>   - `pnpm exec prisma generate`
>   - `node scripts/check-migrations.ts`（F7 はマイグレーションを足さない）
>   - `pnpm check:forbidden`
>   - `pnpm typecheck`
>   - `pnpm test`
>   - `CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts`
> - E2E は、その Phase で足した・直した spec のファイルだけを流す。全部を流すのは T057。
>   - E2E の前に `pnpm db:reset` で手元の D1 を作り直す。
>   - Playwright の `request` で GET・HEAD 以外を送るときは、`Origin` を付ける（F3）。
>   - 通信の失敗は、画面が動き出した後に `context.setOffline(true)` で起こし、確かめの後に `setOffline(false)` で戻す（research.md R-14）。サーバーの失敗は `route.fulfill({ status: 500, contentType: "text/plain" })`。single fetch の URL は `.data` が付く（F5 の L7）。
>   - 合成のユーザー1（`LEGACY_GOOGLE_SUB`）のデータを変えない。変えるテストは `uniqueGoogleSub(testInfo)` で新しい人としてログインする。
>   - E2E は `maps.googleapis.com` への要求を止め、起きたら失敗にする（F4）。地図の読み込みの失敗は、偽の地図の部品の読み込みを失敗させて起こす。
> - 要求で読む項目・持ち主の確かめ・CSRF の確かめ・D1 の文を変えない（FR-012）。変えてよい応答は contracts/http.md の 1〜4 だけ。
> - ログに項目を足さない。理由の文・帯・エラーページに、入力した値・番号・エラーの文・スタックを出さない（FR-010・FR-011）。
> - 他人のもの・無いもの・載せていないものを区別しない（FR-004）。
> - テストとスクリーンショットは合成データだけを使う。
> - 関数・部品・型の名前は data-model.md と、この文書の各タスクに書いた名前のとおりにする（Phase ごとに別のサブエージェントが作るため）。変える必要が出たら、止めて報告する。
> - 辞書のキーは data-model.md の 5。各 Phase の終わりに `pnpm typecheck` と `test/i18n.test.ts`（「使われていない訳語が無い」）の両方が通るようにする（F5 の H1）。そのため、決まりの関数が返すキー（`flash.messages.*` の新しいキー、`field_errors.*`）は、その関数を作る Phase 2 のタスクで足し、`field_errors.*` は `test/i18n.test.ts` の `LOOKED_UP_BY_KEY` に理由つきで足す（キーで引くため）。画面のコードが道筋で書くキー（`char_count.*`・`action_notice.*`・`profiles.name_hint`・`errors.network_error.*`）は、その部品を作るタスクで足す。文言は案で、関門2で Nao が承認する。
> - 失敗の値の形は1つ: `clientAction`（`runServerAction`）が作る失敗は、どの経路も `{ ok: false, error: "network" | "server" }`。サーバーが返す 401 は contracts/http.md の 2 の形。部品の成功の判定は、`ok` が `true` か（名前・並べ替え）、`favoriteId` があるか（ハート）、で書き、`"ok" in data` の形の判定を使わない（data-model.md の 7）。
> - ブラウザで読み込む部品から `.server` のモジュールを値として読み込まない（ビルドが落ちる）。ブラウザでも使う定数と型は `app/lib/flash.ts` に置く。
> - 本文とコメントは日本語で書き、「表」と言わず「テーブル」と言う。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）。
  - 決まり（純粋な関数）: `app/lib/action-failure.ts`・`app/lib/action-notice.ts`・`app/lib/field-errors.ts`・`app/lib/char-count.ts`
  - 部品: `app/components/`、経路: `app/routes/`、文言: `app/i18n/ja.ts`・`app/i18n/en.ts`
- テストの置き場所:
  - workerd 上のテスト: `test/`（単体と経路。経路は loader・action を直接呼ぶ）
  - 部品のテスト: `test/*.test.tsx`（`test/flash.test.tsx`・`test/add-to-plan-form.test.tsx` に倣う）
  - E2E: `e2e/`（共通の部品は `e2e/helpers/`）

---

## Phase 1: Setup

**Purpose**: 関門1の決定を台帳に写し、作業環境を整え、React Router が投げる値の形を確かめる。

- [x] T001 （Nao の S-01〜S-04 の承認の後）`docs/deviations.md` の C-026〜C-028 に、承認した中身を書き足す（C-026: 失敗は赤・注意は黄、現在地は D-030 のまま黄。C-027: 店の追加で旅程表を選んでいないときも欄の下〈JavaScript が無いときも〉。C-028: ブラウザ側の知らせはすべて帯、ページを移る送信の通信とサーバーの失敗〈JavaScript があるとき〉も帯、帯のログインはログインの画面へのリンク、画面を移らない操作の未ログインは 401）。版を v0.23 にし、変更の記録に1行足す。spec の Assumptions に S の決定を写す。
- [x] T002 （Nao）作業環境に Node 26 と依存（`pnpm install`）を入れる許可をもらう。入れたら `pnpm exec prisma generate` と `pnpm test` が今のまま通ることを確かめる。
- [x] T003 React Router 8.5 の `clientAction` の `serverAction()` が投げる値の形を確かめ、`specs/007-error-notices/research.md` の R-03 に結果を書き足す（`node_modules/react-router` のソースと、手元の dev で、action が `redirect` を投げたとき・404 の `data()` を投げたとき・捕まえない `Error` を投げたとき・送信が通信の失敗になったとき・画面の移動で取り消されたとき）。research の分け方と違えば、止めて報告する。

**Checkpoint**: 台帳と spec に S の決定があり、R-03 の前提が確かめられている。

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: どのストーリーも使う決まりと部品（失敗の分け方、帯、欄の理由、残りの文字数、経路の先読み）。

**⚠️ CRITICAL**: この Phase が終わるまで、ストーリーの作業は始めない。

### テスト（先に書き、失敗することを確かめる）

- [X] T004 [P] `test/action-failure.test.ts`: `classifyThrown`（T003 で見た値の形を使う。リダイレクトの `Response`〈302・303〉と T003 で見たリダイレクトの値 → `rethrow`、404 のエラーの応答 → `rethrow`、500・503 → `server`、`new TypeError("Failed to fetch")` → `network`、`AbortError` の `DOMException` → `rethrow`、`new Error("Unexpected Server Error")` → `server`）、`runServerAction`（型は `runServerAction<T>(serverAction: () => Promise<T>): Promise<T | { ok: false; error: "network" | "server" }>`。返した値はそのまま、投げた値は分けて `{ ok: false, error }`、`rethrow` は投げ直す）、`isFailedActionResult`（`error` が `network`・`server`・`unauthenticated` の値〈`clientAction` の形、並べ替えの 401、お気に入りと名前の 401〉で真、成功・422・409 で偽、`undefined` で偽）。 **2026-12-13 済み**: R-03 の T003 の形（`cause` が `TypeError` の turbo-stream の `Error` → `network`、ほかの `cause`・無し → `server`、`redirect()` の 302・303 → `rethrow`、`ErrorResponseImpl` の 404 → `rethrow`・500・503 → `server`）も入れた。Error でない値（文字列など）は `server` にした。
- [X] T005 [P] `test/action-notice.test.ts`: `noticeKeyFor` の、research.md R-02 のテーブルのすべての組（`ActionOperation` × `ActionFailure`）。`not_found` と `invalid` が同じ値。`favorite_add` の `not_found`・`validation`・ページを移る送信の `unauthenticated` は `null`。`unauthenticated` は `login: true`。種類が S-03 のとおり（失敗は `danger`、ログインが切れたは `alert`、並べ替えの `conflict` は `notice`）。
- [X] T006 [P] `test/field-errors.test.ts`: `fieldErrorKey(form, reason)`（data-model.md の 3 のすべての組）と `firstInvalidField(form, reasons)`（旅程表は `name` → `description`、問い合わせは `email` → `message` の順。誤りが無ければ `null`）。
- [X] T007 [P] `test/char-count.test.ts`: `charCount`（空、50 ちょうど、51、家族の絵文字・結合文字を1つと数える〈F3・F5 と同じ例〉、`remaining` が負、`over`）。
- [X] T008 [P] `test/action-notice-bar.test.tsx`: `ActionNoticeProvider` と `ActionNoticeBar`（`show` で出る、文の要素にだけ `role`〈`danger`・`alert` は `alert`、`success`・`notice` は `status`〉、閉じるボタンとログインのリンクは役割の外、`login: true` のときだけリンク〈`/login?locale=<言語>&return_to=<今の画面>`〉、新しい `show` で置き換わり1つだけ、同じ知らせの `show` で `key` が替わる、閉じるボタンで消え、フォーカスが `returnFocusTo` へ戻る〈画面に無ければ `<main>` の見出し〉、`location.key` が替わると消える、`clear` で消える）。 **2026-12-13 済み（確かめ方を変えた）**: workerd に DOM が無く、依存を足さないので、状態の移り変わりを純粋な関数 `actionNoticeReducer`（show・置き換え・番号・clear）と `focusAfterClose`（偽の要素）で、役割・リンク・閉じるボタンをサーバーの描画（`ActionNoticeContext` に値を入れる）で確かめた。押したときの動き・移動で消えること・帯の高さの空きは E2E（T033）で確かめる。
- [X] T009 [P] `test/field-error.test.tsx`・`test/char-counter.test.tsx`: `FieldError`（印と文、`id`）。`CharCounter`（サーバーの描画では決まりの説明、動き出した後は残りの文字数、超えたら印と `over` の文、超えた瞬間だけ見えない `role="status"` に1回出る、戻ってまた超えるともう一度）。 **2026-12-13 済み（同じ理由で）**: 動き出した後の文は `CharCounterText` のサーバーの描画、超えた瞬間だけ読み上げる決まりは純粋な関数 `limitCrossed` で確かめた。

### 実装

- [X] T010 `app/lib/action-failure.ts`: `ActionFailure`・`classifyThrown`・`runServerAction`・`isFailedActionResult`（data-model.md の 1）。`app/lib/plans/rules.ts` の `PlanFailure` を `ActionFailure` の別名にする（F5 のテストがそのまま通ること）。T004 を通す。
- [X] T011 [P] `app/lib/action-notice.ts`: `ActionOperation`・`NoticeSpec`・`noticeKeyFor`（data-model.md の 2）。T005 を通す。`FlashKey`・`FlashType` と許すキーの一覧を `app/lib/flash.ts`（server 以外）に移し、`app/lib/flash.server.ts` はそこから読む（Cookie の読み書きは server に残す）。`noticeKeyFor` が返す新しいキー（`action_network_failure`・`action_server_failure`・`session_expired`・`plans_reorder_conflict`・`map_load_failure`）を、ここで `FlashKey` と辞書（日英。案）に足す。
- [X] T012 [P] `app/lib/field-errors.ts`・`app/lib/char-count.ts`（data-model.md の 3・4）。T006・T007 を通す。`fieldErrorKey` が返す `field_errors.*` のキーを辞書（日英。案）に足し、`test/i18n.test.ts` の `LOOKED_UP_BY_KEY` に `/^field_errors\./` を理由つきで足す。 **2026-12-13 済み**: `fieldErrorKey` のフォームは `profile`・`plan`・`contact`。問い合わせの理由は欄ごとに `email_blank`・`message_blank`。店の追加は field_errors に置かない（T024）ので、ここには入れない。理由 → 欄の `fieldOfReason` も足した。
- [X] T013 `app/lib/auth/client-flash.tsx` を `ActionNoticeProvider`（`show({ type, key, login? })`・`clear()`・`returnFocusTo`。data-model.md の 6）に作り替え、`app/components/action-notice-bar.tsx` を作る（research.md R-01・contracts/screens.md の 2: 下に貼り付く、`env(safe-area-inset-bottom)`、帯の高さを `ResizeObserver` で測って本文の最後の空きと `<html>` の `scroll-padding-bottom` に使う、44×44 の閉じるボタン）。`app/root.tsx` に置き、今の `useClientFlash` の呼び出し（`login-button.tsx`・`profile.tsx`・`favorite-button.tsx`・`plan-item-list.tsx`・`izakayas.tsx`）を `useActionNotice` に替える（この時点では文と種類は今のまま。場所だけ帯へ）。辞書に `action_notice.close`・`action_notice.login` を足す。T008 を通す。 **2026-12-13 済み**: 帯の外枠に `data-testid="action-notice"`（E2E の `actionNotice(page)` が探す）。
- [X] T014 [P] `app/components/field-error.tsx`・`app/components/char-counter.tsx`（research.md R-06・R-09）。T009 を通す。辞書に `char_count.*` を足す（案）。
- [X] T015 `app/components/action-route-preload.tsx`: `plan-item-list.tsx` の `ReorderRoutePreload` と見えない `<Form>` を、共通の部品 `ActionRoutePreload({ action, method, routeId })`（送り先の URL、見えないフォームの方法、経路の情報で当たったときに読む経路の ID。今の `REORDER_ROUTE_ID` と `method="patch"` を引数にする）にし、並べ替えはこれを使うように替える（research.md R-03。`e2e/plan-reorder.spec.ts` の T075 の3つの E2E がそのまま通ること）。 **2026-12-13 済み（T075 の E2E は CI で通った）**: 部品は動き出すまで何も描かず、見えない `<Form>` と `<link rel="modulepreload">` を body の直下へ出す（今の並べ替えの作りのまま）。`plan-reorder.spec.ts` の T075 の3つは、Chromium が無いため T016 と合わせて流す。
- [X] T016 E2E を流して、場所を帯に移したことで落ちる今の E2E（`profile`・`plan-reorder`・`izakayas`・`nearby`・`auth`・`favorites`）を、帯の場所で確かめるように直す（文言は今のまま）。`e2e/helpers/` に帯を探す部品（`actionNotice(page)`）を足す。 **2026-12-13 途中**: `e2e/helpers/action-notice.ts` を足し、ブラウザ側の知らせを確かめているところ（`profile` のその場の編集の失敗、`plan-reorder` の `FAILURE_FLASH`、`nearby` の現在地、`auth` のログインの失敗、`favorites` の見つからない）を帯の中で探すように直した（文言は今のまま。`izakayas` は直す所が無かった）。**この作業環境に Chromium が無い**（`/opt/pw-browsers` が無い）ため E2E を流せていない。流して確かめるのは残り。**2026-12-13 CI の手動の実行（b7fc960）で、E2E を含めて全部通った**。

**Checkpoint**: 決まりと部品ができ、ブラウザ側の知らせはすべて帯に出る（S-01 の A）。今のテストと E2E が通る。

---

## Phase 3: User Story 1 - 入力の誤りで、どの欄がなぜ通らなかったかが分かる (Priority: P1) 🎯 MVP

**Goal**: 名前・旅程表・店の追加・問い合わせで、理由は誤った欄の下だけに出し、最初の誤りの欄へ移る。残りの文字数を出す（Q2・Q3、C-027）。

**Independent Test**: JavaScript がある・無いの両方で、各フォームに空・51 文字・501 文字・選んでいないを送り、欄の下の理由、`aria-invalid`、`aria-describedby`、フォーカス、入れた値が残ること、フォームの上の知らせが無いことを確かめる。

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [X] T017 [P] [US1] `test/db/profile-update.test.ts`: 422 に `reason`（`blank`・`too_long`）が入る。本文に名前が無いとき `reason: "blank"`・`name: ""`。ふつうの POST の失敗で `flashContext` に知らせを入れない（contracts/http.md の 3）。今の期待（`toEqual({ error, name })` と `flashContext` の知らせ）を直す。 **2026-12-13 済み**: 実装の前は、422 に `reason` が無く、ふつうの POST の失敗で `flashContext` に `profiles_update_danger` が入っていたため失敗した。部品のテスト `test/profile-name-form.test.tsx`（欄の下の理由・`aria-describedby` の順・`autofocus`・決まりの説明 `profiles.name_hint`）も足した（T022 の確かめ。実装の前は `profiles.name_hint` と理由の描画が無く失敗）。
- [X] T018 [P] [US1] `test/plans-rules.test.ts`・`test/izakaya-plans-route.test.ts`: `parseAddItem`（`app/lib/plans/rules.ts`）が旅程表の空で `reason: "plan_required"`、形の誤りで `reason: "invalid"`。経路は、旅程表が空のときだけ `flash=alert:izakaya_plans_plan_required`、ほか（形の誤り・無い・他人の・載せていない）はどれも同じ 303 と `flash=danger:izakaya_plans_create_failure`（contracts/http.md の 4、FR-004）。今の期待（`parseAddItem` の戻り値、`alert` の Cookie、選んでいないも同じ Cookie）を直す。`test/flash.test.tsx`: `readFlash` が `izakaya_plans_plan_required` を許し、`FlashArea`（T024 で部品のファイルに出して export する）がこれを出さない（`FIELD_FLASH_KEYS`）。 **2026-12-13 済み**: 実装の前は、`parseAddItem` が `reason` を返さず、経路がどの失敗も `alert:izakaya_plans_create_failure` を返し、`app/components/flash-area.tsx` が無かったため失敗した。本文が 1,024 バイトを超える・クエリだけの要求は、本文を読まないので「旅程表の欄が無い」と同じ `plan_required` になる（`readAddItemForm` の今の読み方のまま）。
- [X] T019 [P] [US1] `test/add-to-plan-form.test.tsx` に足す: 旅程表が空で「追加」を押すと送らず、旅程表を選ぶ欄の下に理由、欄に `aria-invalid` とフォーカス。選ぶと理由が消える。サーバーから `izakaya_plans_plan_required` が来たとき、欄の下に理由と `autoFocus`。 **2026-12-13 済み（確かめ方を変えた）**: workerd に DOM が無いので、押したとき・選んだときの決まりは純粋な関数 `nextPlanRequired`（`app/components/add-to-plan-form.tsx`）で、欄の下の理由・`aria-invalid`・`aria-describedby`・`autofocus` はサーバーの描画（`planRequiredFlashId` を渡す）で確かめた。送らないこととフォーカスは E2E（T020）。実装の前は `nextPlanRequired` が無く、欄に `aria-invalid` が無かったため失敗した。
- [X] T020 [P] [US1] `e2e/error-notices.spec.ts` を作り、US1 の E2E を書く（日本語・英語、JavaScript がある・無い〈`javaScriptEnabled: false` のコンテキスト〉）: 名前のその場の編集と `/profile/edit`（空・51 文字）、旅程表の作成と編集（空・51・501・両方。両方の欄に理由、フォーカスは旅程タイトル）、店の追加（選んでいない）、問い合わせ（空、前後の空白だけ。JavaScript があるときだけ欄の下。無いときはブラウザ標準の確かめで送られないことだけ）。それぞれ欄の下の理由、`aria-invalid`、`aria-describedby` が理由と説明の id をこの順で指す、フォーカスの移り先、欄がヘッダーに隠れない（欄の上の端がヘッダーの下の端より下）、入れた値が残る、フォームの上の知らせが無い。旅程表の公開の印が残る（US1 のシナリオ 3）。理由を見て直し、1回の送り直しで保存できる（SC-003）。残りの文字数（51 文字で超過の文と印、送れてサーバーの理由が出る、JavaScript が無いときは決まりの説明）。 **2026-12-13 書いた（E2E は CI で確かめる。この作業環境に Chromium が無い）**: 名前（その場・`/profile/edit`・JavaScript なし）、旅程表（作成・編集・説明だけの誤り・JavaScript なし）、店の追加（幅 390 px で一覧の下のほうの「追加」・JavaScript なし）、問い合わせ（日英・JavaScript なし）。`pnpm typecheck` は通る。

### Implementation for User Story 1

- [X] T021 [US1] `app/routes/profile.tsx`: 422 に `reason`（`validateNameUpdate` の値。名前が無いときは `blank`）。ふつうの POST の失敗の `flashContext` をやめる。T017 を通す。 **2026-12-13 済み**。
- [X] T022 [US1] `app/components/profile-name-form.tsx`（その場）と `app/routes/profile-edit.tsx`（画面）と、`app/routes/profile.tsx` の 422 の画面を描く分岐（ふつうの POST の失敗）: `FieldError`・`CharCounter`・`aria-invalid`・`aria-describedby`、JavaScript があるときは結果が届いたら欄に `focus()`、無いときは `autoFocus`、欄に `scroll-margin-top`。`profiles_update_danger` の知らせを出さない。辞書に `profiles.name_hint` を足す（案）。 **2026-12-13 済み**: その場の編集の 422 は帯に出さず、`ProfileNameForm` の `reason`・`focusToken`（`fetcher.data`）で欄の下に出してフォーカスする。編集を閉じたら理由を消す。`/profile/edit` は部品のまま（決まりの説明が出る）。`profiles_update_danger` は使う所が無くなったので辞書から消した。
- [X] T023 [US1] `app/components/plan-form.tsx` と、`failureMessage` を渡している `app/routes/plans.tsx`・`app/routes/plan.tsx`: フォームの上の `failureMessage` の枠と引数をやめ、欄ごとの `FieldError`・`CharCounter`（タイトル 50・説明 500）、`firstInvalidField` の欄へフォーカス（JavaScript が無いときは `autoFocus`）。`plans_create_danger`・`plans_update_danger` の使う所が無くなったら消す。 **2026-12-13 済み**: `failureMessage` の引数をやめ、`plans_create_danger`・`plans_update_danger` を辞書から消した。テストは `test/plan-form.test.tsx`（実装の前は欄の下の理由・`autofocus`・`scroll-mt` が無く失敗）。
- [X] T024 [US1] `app/lib/plans/rules.ts`（`parseAddItem` の `reason`）・`app/routes/izakaya-plans.tsx`（`plan_required` のときだけ `izakaya_plans_plan_required`、ほかは `danger:izakaya_plans_create_failure`）・`app/lib/flash.ts`（キーと `FIELD_FLASH_KEYS`）・`app/root.tsx`（`FlashArea` を `app/components/flash-area.tsx` に出して export し、`FIELD_FLASH_KEYS` を除く）・`app/components/add-to-plan-form.tsx`（`onSubmit` の確かめ、欄の下の理由、フォーカス、サーバーからのキーで `autoFocus`）。欄の下の文は、ブラウザの確かめもサーバーからも `flash.messages.izakaya_plans_plan_required` の1つ（`field_errors.plan_required` は作らない）。辞書に `izakaya_plans_plan_required` を足す。T018・T019 を通す。 **2026-12-13 済み**: `FIELD_FLASH_KEYS` は `app/lib/flash.ts`。`app/routes/izakayas.tsx` が root の loader のフラッシュの `id` を `planRequiredFlashId` として渡す。辞書の文は案（日「追加する旅程表を選んでください。」）。
- [X] T025 [US1] `app/routes/contact.tsx`: 画面が動き出したら `noValidate`、送るときに空の欄を確かめ、欄の下の理由とフォーカス。通れば今どおり送る。無いときは `required` のまま（research.md R-07）。辞書に `field_errors.contact_*` を足す。 **2026-12-13 済み**: `test/contact-page.test.tsx` を足した（動き出す前は `required` のまま・`noValidate` が無い・理由が無い・`scroll-mt`。実装の前は `scroll-mt` が無く失敗）。動き出した後の確かめは E2E。
- [X] T026 [US1] T020 を通す。今の `e2e/profile.spec.ts`・`e2e/plans.spec.ts`・`e2e/plan-edit.spec.ts`・`e2e/plan-add.spec.ts`・`e2e/static-pages.spec.ts`（問い合わせ）で、フォームの上の知らせを確かめているところを、欄の下の理由に直す。撮影とコントラストの部品 `e2e/helpers/f3-screens.ts`・`e2e/helpers/f5-screens.ts` の、フォームの上の知らせを使うところも直す。 **2026-12-13 直した（E2E は CI で確かめる）**: `profile`・`plans`・`plan-edit`・`plan-add`・`static-pages` と `e2e/helpers/f3-screens.ts`・`f5-screens.ts` を、欄の下の理由（`aria-invalid`・`aria-describedby` の最初の id の文）と、役割の付いた知らせが無いことで確かめるように直した。`plans.spec.ts` の作成の画面の決まりの説明の確かめは、動き出した後は残りの文字数（R-09）に替わるので、JavaScript なしの文脈へ移し、JavaScript ありは残りの文字数を確かめるようにした。`static-pages.spec.ts` の空の欄の確かめは、動き出すのを待つ（JavaScript あり、欄の下の理由）と JavaScript なし（ブラウザ標準）の2つに分けた。 **2026-12-13 CI で E2E が通った（58c4c1e）**。CI で分かって直したこと: 写真の上の暗い面（マイページ・名前の編集・問い合わせ）の欄の下の文と残りの文字数が読める濃さでなかった → `FieldError`・`CharCounter` に `tone="photo"`（面の文字の色）を足した。店の追加で旅程表を選ぶと、更新の関数の中で `event.currentTarget`（もう null）を読んで一覧がエラーになっていた → 値を先に読む。

**Checkpoint**: 入力の誤りの出し方が4つのフォームでそろう。

---

## Phase 4: User Story 2 - 画面を移らない操作が失敗しても、見ていた画面を失わずに理由が分かる (Priority: P1)

**Goal**: ハート・名前のその場の編集・並べ替え・地図・現在地、と（S-04）旅程表の作成・編集・削除・店を外すの通信とサーバーの失敗を、エラーページにせず帯で知らせる。ログインが切れた理由を出す（Q4・Q5、C-028）。

**Independent Test**: 各操作で、画面が動き出した後に通信を切る・500 を返す・Cookie を消して押すと、画面が残り、見た目が戻り、帯に理由が出て、通信を戻すと通る。

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [X] T027 [P] [US2] `test/require-user.test.ts`: `shouldExplainLogin`（POST・PATCH・PUT・DELETE で真、GET・HEAD で偽）。`loginRedirect` が状態を変える要求で `Set-Cookie: flash=alert:session_expired; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60` を付け、GET では付けない。戻り先は今のまま。 **2026-12-13 済み**: 実装の前は `shouldExplainLogin` が無く、`loginRedirect` に Set-Cookie が無いため失敗した。
- [X] T028 [P] [US2] `test/session-middleware.test.ts`（フラッシュの middleware のテストがある所）: 経路が投げた 302 の `session_expired` の Set-Cookie が、フラッシュの middleware の消す Cookie で上書きされない。ふつうの POST と `.data` の要求の両方（contracts/http.md の 5）。 **2026-12-13 済み**: 合成の ServerBuild（root にフラッシュの middleware、子の経路の action が `requireUser`）を `createRequestHandler` で動かして確かめた。実装の前は 302 に消す Cookie だけが付いて失敗した。
- [X] T029 [P] [US2] `test/favorites-route.test.ts`: `inline=1` の未ログインは 401 `{ favoriteId: null, error: "unauthenticated" }`（`POST /favorites`、`POST|DELETE /favorites/:id`）。番号の形が合わなくても 401（番号の確かめより前）。`inline` でない未ログインは 302 と `session_expired`。本文が上限を超える未ログインは 302。受けない方法は今どおり 404。ログイン中の今のテストがそのまま通る。今の `inline` の未ログインの 302 の期待を直す。 **2026-12-13 済み**: 本文の上限を超える未ログイン（Content-Length の申告で超える・申告なしで超える）は 302 で、申告があるときは本文を読まない（`bodyUsed` が偽）。`favorites_not_found` の Cookie の期待は T041 で `danger` に直した。実装の前は 302 が返って失敗した。
- [X] T030 [P] [US2] `test/db/profile-update.test.ts`: `inline=1` の未ログインは 401 `{ error: "unauthenticated" }`。`inline=1` で行が無い（`!updated`）も 401。`inline` でないときは 302 と `session_expired`。未ログインで本文が上限を超えるときは 302 で、本文の名前を使わない。今の `inline` の未ログインの 302 の期待と、「ログインの確かめの後」の題名を直す。 **2026-12-13 済み**: 「上限の確かめは、ログインの確かめの後」は、未ログインで長さの分からない本文の inline=1 は 401・inline なしは 302、上限を超える本文は 302（申告があれば読まない）の2つに替えた。実装の前は 302 が返って失敗した。
- [X] T031 [P] [US2] `test/plans-revalidate.test.ts`・`test/izakayas-revalidate.test.ts` に足す（無い経路は `test/profile-revalidate.test.ts` などを作る）: 経路ごとに（`root.tsx`・`plan-new.tsx`・`plan-edit.tsx`・`plans.tsx`〈削除の後の旅程表一覧〉・`plan.tsx`〈店を外す〉・`profile.tsx`）、`shouldRevalidate` が、`actionResult` が失敗の値のとき `false`、成功・422 のとき今の値（research.md R-03）。 **2026-12-13 済み**: `test/plans-revalidate.test.ts` に root・plan-new・plan-edit・plans・plan を、`test/profile-revalidate.test.ts`（作った）に profile・root を足した。実装の前は失敗の値で既定のまま（真）を返して失敗した。
- [X] T032 [P] [US2] `test/plan-form.test.tsx`・`test/delete-button.test.tsx`（作る）: 動き出した後は `fetcher.Form` で送る。`fetcher.data` が `{ ok: false, error }` のとき、入れた値が欄に残り、帯に知らせ（`noticeKeyFor` の値）。`PlanForm` は動き出す前は今の `<Form>`（削除のボタンは今も動き出すまで押せない。C-022）。 **2026-12-13 済み**（確かめ方を変えた）: workerd に DOM が無いので、押した後の動きは E2E（T033）で確かめ、単体では、動き出す前の HTML（`<form method="post" action>`、作成・更新のボタンに disabled が無い、削除のボタンは disabled）と、帯の知らせを決める純粋な関数 `noticeForActionResult`（`app/lib/action-notice.ts`。`test/action-notice.test.ts` にも足した）を確かめた。実装の前は `noticeForActionResult` が無く失敗した。
- [X] T033 [US2] `e2e/error-notices.spec.ts` に US2 の E2E を足す（日本語・英語、幅 390 px と 1280 px）: **2026-12-13 書いた（E2E は CI で確かめる。この作業環境に Chromium が無い）**: ハート（入れる・外す）・名前のその場・並べ替え（上へ）・作成と編集・一覧の削除・店を外すの通信とサーバーの失敗（日英。送り先の経路の先読みの後の最初の送信で切る）、幅 390 px の帯（画面の中・ハートと Tab のフォーカスが隠れない・6 秒待っても残る・1つだけ・閉じるとハートへフォーカス・移動で消える）、ログインが切れた（ハート・名前は帯とログインのリンク、作成・削除はログインの画面のヘッダーの下、GET のマイページは理由なし）、削除と店を外すの後の履歴の数。並べ替えの下へ・401・409 は `e2e/plan-reorder.spec.ts`、地図は `e2e/map.spec.ts`、現在地は `e2e/nearby.spec.ts` で確かめる。US1 の作成・編集の 422 の後の URL を作成・編集の画面のままに直した。`pnpm typecheck` は通る。
  - ハート（入れる・外す）、名前のその場、並べ替え（上へ・下へ）、旅程表の作成と編集、削除（旅程表一覧のカード）、店を外す（詳細）のそれぞれで、通信の失敗（`setOffline`）とサーバーの失敗（500）: エラーページにならない、帯の文、ハートの形と並びが戻る、入れた値が残る、通信を戻してもう一度押すと通る。
  - 画面を開いて最初の送信で通信が切れても同じ（経路の先読み。ハート・名前・作成・削除・店を外す）。
  - 幅 390 px で一覧の下のほうのカードのハートを押したとき、帯が画面の中にあり、カードのボタンが帯に隠れない。Tab でフォーカスした要素が帯に隠れない。
  - 帯の閉じるボタン、閉じた後のフォーカス、次の操作・移動で消える、続けて失敗しても1つだけ、時間では消えない（数秒待っても残る）。
  - ログインが切れた（Cookie を消してから押す）: ハート・名前のその場・並べ替えは画面が移らず、帯に理由とログインのリンク（押すとログインの画面、ログインの後に元の画面）。旅程表の作成・削除はログインの画面に理由（ヘッダーの下）、ログインの後に元の画面（書きかけは戻らない）。GET でマイページを開いてログインの画面に移るときは理由が出ない。
  - 削除と店を外すの成功の後の移動で、履歴の数とスクロールの位置が今と同じ（戻るボタンで前の画面）。
  - 地図の読み込みの失敗が帯に出る。現在地の失敗が帯に出て、文と種類（黄）が今のまま。

### Implementation for User Story 2

- [X] T034 [US2] `app/lib/auth/require-user.server.ts`: `shouldExplainLogin` と、`loginRedirect` の状態を変える要求の Set-Cookie。`app/lib/flash.server.ts` に `session_expired`（`alert`）。辞書に `session_expired` を足す（案）。T027・T028 を通す。 **2026-12-13 済み**: `app/lib/flash.server.ts` と辞書は、キーが既にあったので変えていない。
- [X] T035 [US2] `app/routes/favorites.tsx`・`app/routes/favorite.tsx`・`app/lib/favorites-request.server.ts`: 確かめの順を「方法 → 本文 → ログイン → 番号 → 書く」にし、`inline` の未ログインは 401（contracts/http.md の 2）。`app/routes/profile.tsx`: 同じ順と 401、`!updated` の `inline` も 401。読む項目と上限は変えない。T029・T030 を通す。 **2026-12-13 済み**: 読む項目（`inline`・`user[name]`）と上限（1,024・8,192 バイト）は変えていない。`app/lib/favorites-request.server.ts` は変えていない。
- [X] T036 [US2] `app/routes/favorites.tsx`・`favorite.tsx`・`profile.tsx`・`plans.tsx`・`plan.tsx`・`izakaya-plan.tsx` に `clientAction`（`runServerAction`）を置き、`izakaya-plan-reorder.tsx` の `clientAction` を `runServerAction` に替える（`test/izakaya-plan-reorder-route.test.ts` の、`Error` と 404 を `network` と期待しているところを、`server` と投げ直しに直す）。T031 で挙げた経路の `shouldRevalidate` に `isFailedActionResult` を足す。T031 を通す。 **2026-12-13 済み**: 削除（`plan.tsx`）と店を外す（`izakaya-plan.tsx`）は `runServerActionOnSamePage`（`app/lib/action-failure.ts`）で、今の画面への転送に `X-Remix-Replace` を付ける（fetcher の転送は履歴を足すため。今の `<Form>` と同じ履歴の数にする。`replaceRedirectToSamePage` を `test/action-failure.test.ts` で確かめた）。
- [X] T037 [US2] `app/components/favorite-button.tsx`・`app/components/profile-name-form.tsx`（その場）・`app/components/plan-item-list.tsx`: 失敗の値を `noticeKeyFor` で帯に出す（`unauthenticated` はログインのリンク付き）。ハートは押す前の形に戻す（FR-008）。成功の判定を直す: 名前は `data.ok === true`（今の `"ok" in data` だと通信の失敗で編集が閉じる）、ハートは `"favoriteId" in data` のときだけ `setShownId`。並べ替えの `conflict` は `notice` の `plans_reorder_conflict`。帯を出す操作の開始で `clear()`。 **2026-12-13 済み**: 帯を出す操作の始めで `clear()`。名前の `!updated`・401 は帯にログインのリンク。
- [X] T038 [US2] `app/components/plan-form.tsx`・`app/components/delete-button.tsx`: 動き出した後は `useFetcher` の `fetcher.Form` で送り（成功の 303 は移る）、`network`・`server` は帯に、422 は欄の下に（T023 と同じ部品）。`PlanForm` は動き出す前は今の `<Form>`。T032 を通す。 **2026-12-13 済み**: `PlanForm`・`DeleteButton` はいつも `fetcher.Form`（動き出す前の HTML は `<Form>` と同じ）。引数 `operation` を足し、呼ぶ側（作成・編集の画面、`plans.tsx`・`plan.tsx` の 422、`plan-card.tsx`、`plan-item-list.tsx`）で渡す。
- [X] T039 [US2] `ActionRoutePreload`（T015）を、居酒屋一覧（ハートの送り先 `/favorites`・`/favorites/<番号>`）、作成と編集の画面（`/plans`・`/plans/<番号>`）、旅程表一覧（削除の `/plans/<番号>`）、詳細（店を外す `/izakaya_plans/<番号>`）に置く（ログインしているときだけ。research.md R-03）。マイページの名前は送り先が今の画面の経路（`/profile`）なので置かない。 **2026-12-13 済み**: 番号の入った送り先は、React Router が URL ごとに経路の情報を取りに行く（fog of war）ので、`ActionRoutePreload` に `discoverActions`（並べ替えのすべての行）を足し、ハートのフォームに `data-discover` を付けた。削除・店を外す・編集は `fetcher.Form` の `data-discover` で取る。E2E は CI で確かめる。
- [X] T040 [P] [US2] `app/components/izakaya-map.tsx`: 部品の読み込みの失敗を帯に（`map_load_failure`）。読み直しのボタンは付けない。現在地（`app/routes/izakayas.tsx` の近い10件）は文と種類を変えず帯に出ていることを確かめる。 **2026-12-13 済み**: 欄を開いていて読み込みに失敗しているときに帯に出す（開き直すたびに出す）。地図を開くとき・現在地の始めに `clear()`。現在地の文と種類は変えていない。E2E は CI で確かめる。
- [X] T041 [US2] S-03: `izakaya_plans_create_failure`・`favorites_not_found` を使う所で種類を `danger` に替える（`geolocation_*` は `alert` のまま）。`app/routes/favorite.tsx` の 303 の Set-Cookie も `danger` にする（contracts/http.md の 4）。今の `test/favorites-route.test.ts`・`e2e/favorites.spec.ts` の `alert:favorites_not_found` の期待を直す。`e2e/contrast.spec.ts` に帯の色（ライト・ダーク、種類ごと）と、欄の理由・残りの文字数の超過の色を足す。 **2026-12-13 済み**: `izakaya_plans_create_failure` は既に `danger` だった。`e2e/contrast.spec.ts` に F7 の帯（danger・alert・notice）と欄の下の理由・超過の文（作成の画面）を足した。E2E は CI で確かめる。
- [X] T042 [US2] T033 を通す。今の `e2e/plan-reorder.spec.ts`・`e2e/favorites.spec.ts`・`e2e/izakayas.spec.ts`・`e2e/map.spec.ts`・`e2e/nearby.spec.ts`・`e2e/plan-edit.spec.ts`・`e2e/plans.spec.ts` で、エラーページになることや、ログインの画面へ移ることを確かめていたところを直す。JavaScript があるとき 422 の後の URL が作成・編集の画面のままになる（`plans.spec.ts`・`plan-edit.spec.ts` の URL の確かめ）。`e2e/helpers/f5-screens.ts` の並べ替えの文も直す。 **2026-12-13 直した（E2E は CI で確かめる）**: `plan-reorder`（失敗の種類ごとの帯の文。401 のログインのリンク）、`favorites`（`danger`）、`map`（帯の文）、`plans`・`plan-edit`（422 の後の URL）、`e2e/helpers/f5-screens.ts`（並べ替えの 500 の文）。`izakayas`・`nearby` は直す所が無かった。帯の文は `e2e/helpers/action-notice.ts` の `ACTION_NOTICE_TEXTS` にまとめた。

**Checkpoint**: 画面を移らない操作と、JavaScript があるときのページを移る送信で、エラーページにならない。

---

## Phase 5: User Story 3 - ログインに失敗したとき、次に何をすればよいかが分かる (Priority: P2)

**Goal**: Google ログインの通信の失敗とサーバーの失敗を分けて帯で知らせ、取り消しは何も出さない（Q1、S-01 の A）。

**Independent Test**: テスト用のログインの差し替えで、取り消し・通信の失敗・確かめの失敗・サーバーの失敗のそれぞれを起こし、帯の文と、ログインのボタンをまた押せることを確かめる。

- [X] T043 [P] [US3] `test/auth/login-flow.test.ts`（今のログインの流れのテストに足す）: `postCredential` の戻り値（`fetch` の例外 → `network`、200 以外〈401・500〉→ `server`、200 → `ok`）。`start` の失敗（SDK の読み込みの例外 → `network`、設定が無い → `server`）。`getResult` の `error` が `network: true` → `network`、ほか → `server`、`cancelled`・`none` → 何もしない（research.md R-10 のテーブル）。 **2026-12-13 済み**: 末尾の「失敗の種類（F7）」。`postCredential` は流れの中の関数なので、`resume` の `onFailure` の引数で確かめた。200 で本文が読めない（JSON でない・`redirectTo` が無い）も `server`、`getResult` が投げた（ふつうは起きない）も `server` にした。実装の前は `onFailure` が引数なしで呼ばれて 13 件が失敗した。
- [X] T044 [US3] `app/lib/auth/login-flow.client.ts`・`app/lib/auth/firebase-client.ts`（`auth/network-request-failed` を `network: true`）・ログインの部品: 失敗の種類を `onFailure` に渡し、帯に `action_network_failure`・`action_server_failure`（`noticeKeyFor("login", …)`）。`oauth_login_failure` の使う所が無くなったら消す。T043 を通す。 **2026-12-13 済み**: 送る中身・送り先・本文の確かめは変えていない（分け方だけ）。呼ぶ所は `app/root.tsx`（`LoginFlowBridge`）と `app/components/login-button.tsx`。`oauth_login_failure` は使う所が無くなったので辞書（日英）から消した（`docs/architecture.md` の 13 節の記述は T052 で直す）。`login.pending` を書けない（sessionStorage が使えない）ときは、SDK の開始と同じ `try` の中なので、今のまま `network` になる。
- [X] T045 [US3] `app/lib/auth/firebase-client.e2e.ts`（F3 のテスト用の差し替え）の `LoginResult` の `error` に、本物と同じ `network` を足し、失敗の種類を選ぶ指示を足し、`e2e/auth.spec.ts` に、取り消し（何も出ない）・通信の失敗・確かめの失敗・サーバーの失敗（帯の文、ログインのボタンをまた押せる）を足す。`node scripts/check-build-artifacts.ts` が、差し替えが本番用のビルドに無いことを今のまま確かめていることを見る（FR-014 の4つ目）。 **2026-12-13 書いた（E2E は CI で確かめる。この作業環境に Chromium が無い）**: 指示 `{ result: "network_error" }`（結果は `error`・`network: true`）を足した（`e2e/helpers/login.ts` の `LoginInstruction` も）。`e2e/auth.spec.ts` の「ログインの失敗の種類（F7 US3）」: 日英で、Google から戻った結果の通信の失敗（押し直しでまた試せる）、結果の POST が届かない（`route.abort`）、500、確かめの失敗（`bad_token` の 401）と、通信が戻ってからの押し直しでログインできること。今の失敗の知らせの確かめ（`sdk_error`・`bad_token`・名前の無い新しい人・`/login`）はサーバーの失敗の文に直した。取り消しは今の「取り消し（cancel）は何も出さず」のまま。`CLOUDFLARE_ENV=production pnpm build` の後の `node scripts/check-build-artifacts.ts` が通り、差し替えの目印の値（成功の本文に入れる値）を今のまま探していることを見た。

**Checkpoint**: ログインの失敗の理由が分かる。

---

## Phase 6: User Story 5 - エラーページと画面の中の知らせが、同じ考え方でそろっている (Priority: P3)

**Goal**: エラーページの文を帯の文と同じ形にし、画面を移るときに通信が切れたら通信の文を出す（R-11）。

**Independent Test**: 500 のエラーページと、画面を移るときに通信を切ったときのエラーページの文とリンクを確かめる。

- [X] T046 [P] [US5] `test/error-page.test.tsx`（作る）: ブラウザの中の `ErrorBoundary` で、通信の失敗（`isNetworkError`: エラーの応答でない `TypeError` で、`navigator.onLine === false` か、文が `fetch` の失敗の決まった文〈Chrome・Safari・Firefox〉）のとき、状態コードの数字を出さず `errors.network_error.*` とトップへのリンク。ほかの `TypeError`（画面のバグ）とサーバーの描画は今のまま（500 の形）。404・500 は今の形とキー。エラーの文・スタックを出さない。 **2026-12-13 済み（確かめ方を変えた）**: workerd に DOM が無いので、ブラウザの中の選び方は純粋な関数 `isNetworkError(error, online)`（`online` に `navigator.onLine` を渡す）と、`ErrorPage` の通信の形（`<ErrorPage network />`）のサーバーの描画で確かめ、`ErrorBoundary` がブラウザで通信の形を選ぶことは E2E（T048）で確かめる。サーバーの描画は `fetch` の失敗の文の `TypeError` でも 500 の形。500 と通信の本文が帯のサーバー・通信の文と同じことも確かめる。実装の前は `isNetworkError` と `errors.network_error` が無く、本文が帯の文と違って 18 件が失敗した。応答の途中で切れたときの `Error("Unable to decode turbo-stream response", { cause: TypeError })`（R-03）も、帯の分け方（`classifyThrown`）と同じく通信の形にした（2026-12-13 に足した。テストは実装の前に失敗を確かめた）。
- [X] T047 [US5] `app/components/error-page.tsx`・`app/root.tsx` の `ErrorBoundary`: 通信の形を足す。辞書に `errors.network_error.title`・`body` を足し、`errors.server_error.body` の文案を帯のサーバーの文と同じ形に合わせる（案）。T046 を通す。 **2026-12-13 済み**: `RouteErrorPage({ error })`（`app/components/error-page.tsx`）を root の `ErrorBoundary` から呼ぶ。ブラウザで動き出した後か（`useSyncExternalStore`。サーバーの描画と hydration では偽）を見てから `isNetworkError` を使うので、サーバーの描画とその hydration は今のまま状態コードで決まり、動き出した後の移動のエラーページは最初から通信の形（500 の形が一瞬出ない）。文案（案）: 日「ページを開けませんでした」／本文は帯の通信の文と同じ、英「Could not open the page」。`errors.server_error.body` は帯のサーバーの文と同じ文にした（日「サーバーで問題が起きました。時間を置いて、もう一度お試しください。」、英「A problem occurred on the server. Please wait a moment and try again.」。「申し訳ありません」を除いた）。
- [X] T048 [US5] `e2e/error-notices.spec.ts` に足す: 500 のエラーページ（`/__e2e/server-error`）の文とトップへのリンク、居酒屋一覧で画面が動き出した後に通信を切って検索を送ったとき・詳細へのリンクを押したときの通信の文（「次の10件」は loader を呼ばないので使わない）（状態コードの数字が無い）。`e2e/errors.spec.ts` の今の確かめが通る。 **2026-12-13 書いた（E2E は CI で確かめる。この作業環境に Chromium が無い）**: 「エラーページ（US5）」日英で、500（数字・見出し・本文が帯のサーバーの文・トップへのリンク）、店名の検索（同じ経路の GET。`/izakayas.data` の取得が失敗）、店名のリンク。リンクは、まだ読んでいない経路の JavaScript の読み込みに失敗すると React Router がページを読み直す（`loadRouteModule`）ので、通信があるうちに一度詳細を開いて戻り、別の店の URL の経路の情報（`/__manifest`）が届いたのを待ってから通信を切って押す（ブラウザの HTTP のキャッシュに頼らないため別の店）。どれも通信を戻して「トップへ戻る」でトップに移れること。`e2e/errors.spec.ts` は見出しを変えていないので直す所が無い。`pnpm typecheck` は通る。

**Checkpoint**: エラーページの文がそろう。

---

## Phase 7: User Story 4 - 読み上げソフトの利用者にも、失敗と理由が同じように伝わる (Priority: P1)

**Goal**: すべての知らせが、役割・欄の印・理由の結び付き・フォーカスの決まりでそろっている（SC-004）。

**Independent Test**: 一覧のテストで、spec の冒頭のテーブルのすべての操作について、知らせの役割、欄の印、理由の結び付き、フォーカスの移り先を確かめる。

- [X] T049 [US4] `e2e/error-notices-a11y.spec.ts`: spec の冒頭のテーブルの操作（ログイン・名前・ハート・作成と編集・削除と店を外す・店の追加・並べ替え・地図・現在地・エラーページ）の一覧を1つのデータにし、各操作の失敗を起こして、知らせの要素の `role`（帯は文の要素にだけ）、種類の名前の読み上げ（D-020）、欄の `aria-invalid` と `aria-describedby`、フォーカスの移り先（帯はフォーカスを動かさない、欄の誤りは最初の欄）、残りの文字数の見えない `role="status"` を確かめる。日本語・英語。 **2026-12-13 書いた（E2E は CI で確かめる。この作業環境に Chromium が無い）**: 一覧 `A11Y_CASES` の 13 行 × 日英 = 26 件。操作ごとに代表の失敗を1つ（spec が許す範囲。ほかの種類は今の各 spec）: ログイン（`network_error`）、名前のその場（51 文字の欄の誤り／ログインが切れた〈帯・ログインのリンク〉）、ハート（500）、作成（空・501 文字の欄の誤り／ログインが切れた〈ログインの画面のヘッダーの下〉）、編集（500）、店を外す（500）、店の追加（選んでいない）、並べ替え（409。お知らせ〈`status`〉）、地図（部品の読み込みの失敗）、現在地（権限なし。注意）、エラーページ（500）。確かめは知らせの形ごとに共通: 帯は役割を持つ要素が文の要素の1つだけ・種類の名前（sr-only）が文の初め・リンクと閉じるボタンは役割の外・`alert` は画面に1つ・フォーカスが帯に移らず押した部品に残る、ヘッダーの下は同じ役割と種類の名前、欄は `aria-invalid`・`aria-describedby` の順・読み上げの説明（accessible description）・理由の要素に役割が無い・最初の誤りの欄にフォーカス・残りの文字数の見えない `role="status"`（超えると「◯文字までです」、上限以下で空、また超えるとまた出る）、エラーページは h1 が1つ・数字は `aria-hidden`・役割の付いた知らせが無い。通信を切らず、サーバーの失敗（`route.fulfill` の 500）と送り先の経路の先読みの待ち（`waitForActionRoute`）で起こす。共通の部品（ログイン・旅程表の作成・失敗の起こし方・経路の先読みの待ち方・文言）を `e2e/helpers/error-notices.ts` に移し、`e2e/error-notices.spec.ts` はそこから読む（動きは同じ）。`pnpm typecheck` は通る。
- [X] T050 [US4] T049 で見つかった食い違いを、該当の部品で直す（直す所が無ければ、このタスクは T049 が通ったことを書いて閉じる）。 **2026-12-13 途中（E2E は CI で確かめる）**: 部品（`action-notice-bar.tsx`・`flash-message.tsx`・`field-error.tsx`・`char-counter.tsx`・`profile-name-form.tsx`・`plan-form.tsx`・`add-to-plan-form.tsx`・`delete-button.tsx`・`favorite-button.tsx`・`plan-item-list.tsx`・`error-page.tsx`・居酒屋一覧の地図と現在地のボタン）を T049 と並べて読み、役割・種類の名前・欄の印と説明の順・フォーカス・残りの文字数の読み上げに食い違いは見つからなかった。判断待ちが1つ: 名前のその場の編集と旅程表の作成・編集の送信のボタンは、送っている間 `disabled`（F3 の contracts/screens.md「送信中は「更新」を押せなくする」、`e2e/profile.spec.ts` の `toBeDisabled()`）で、ブラウザによっては押したボタンからフォーカスが外れる（US4 のシナリオ 2。ハートは `aria-disabled` で外れない）。T049 はこの2つだけ「押したボタンか body」を許している。直すなら F3 の契約と今の E2E の確かめが変わるので、決めてから。CI で T049 が通り、判断が済んだら閉じる。 **2026-12-13 済み（E2E は CI で確かめる）**: Nao が「見た目だけ」に決めた。名前のその場の編集（`profile-name-form.tsx`）と旅程表の作成・編集（`plan-form.tsx`）の送信のボタンは、送っている間 `disabled` にせず `aria-disabled="true"`（見た目は `aria-disabled:opacity-50`。ハートと違い pointer-events は止めない。押し直してもフォーカスが外れないように）にし、送っている間の押しは `onSubmit` で止める（React Router の Form は止められた送信を送らない）。動き出す前の HTML は今のまま。単体（`test/profile-name-form.test.tsx`・`test/plan-form.test.tsx`）、E2E（`e2e/profile.spec.ts` の `toBeDisabled()` を `aria-disabled`・フォーカス・2回目の Enter で要求が1つに替え、`e2e/plans.spec.ts` に作成の同じ確かめを足した）、`e2e/error-notices-a11y.spec.ts` の「押したボタンか body」の例外を外した。F3 の `contracts/screens.md` は flow-forward で直さず、F7 の `contracts/screens.md` の 4a に置き換えを書いた（F5 の contracts には送信中のボタンの決まりが無い）。

**Checkpoint**: SC-004 を確かめる一覧のテストが通り、すべてのストーリーがそろう。

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T051 [P] 使わなくなった辞書のキーと部品（`profiles_update_danger`・`plans_create_danger`・`plans_update_danger`・`oauth_login_failure`、`ClientFlashProvider` の古い名前）を `grep` で探し、使う所が無ければ消す。`LOOKED_UP_BY_KEY` で確かめから外している `flash.messages.*`・`field_errors.*` は、キーごとに `grep` で使う所があるかを見る。`test/i18n.test.ts` が通る。 **2026-12-13 済み（消すものは無かった）**: 4つのキーは T022・T023・T044 で日英から消してあり、`app`・`test`・`e2e`・`scripts`・`workers` に使う所も文言も残っていない（`test/profile-name-form.test.tsx` のコメントの「今の」を「F7 の前の」に直しただけ）。`ClientFlashProvider`・`useClientFlash` の名前はコードに無い（ファイル名 `client-flash.tsx` は T013 のとおり残す。`docs/architecture.md` の古い名前は T052 で直した）。`flash.messages.*` の 20 個と `field_errors.*` の 7 個は、どれも `app`・`workers` のコード（`serializeFlash`・`show`・`noticeKeyFor`・`fieldErrorKey`）で使われている。F7 で変えた部品と決まりのファイルに、どこからも読まれないものは無かった。
- [X] T052 [P] `docs/architecture.md` の 5 節（知らせの2つの場所と欄の下）・6 節（辞書のキーの名前の付け方: `field_errors.*`・`char_count.*`）・7 節（お気に入りと名前で本文を読んでからログインを確かめる順と 401）・11 節（通信の失敗の E2E: `setOffline` と経路の先読み）・13 節（要ログインの誘導の理由）・14 節（`ActionFailure`）を直す（research.md R-15）。 **2026-12-13 済み**: 版を 0.9 にし、変更の履歴に1行足した。5 節（ヘッダーの下・画面の下の帯・欄の下、色の種類、送信中のボタンの `aria-disabled`〈T050〉）、6 節（キーの名前の付け方とキーで引くキーの確かめ）、7 節（「未ログインの要求の確かめの順」を足した）、11 節（`setOffline`、`waitForActionRoute`〈`window.__reactRouterManifest.routes`〉と `waitForDiscovered`、ログインの失敗の差し替え）、13 節（ログインの失敗の分け方、`session_expired` の誘導の理由、お気に入りの 401）、14 節（`ActionFailure`・`runServerAction`・読み直しを止める決まり・店の追加の分け方）。3 節・4 節（URL の互換のテーブルと F5 の経路の作り）にも F7 の前の書き方が残る（R08・R09・R12・R15・R19 の行、「422 は action を持つ経路の部品が描く」「並べ替えの `clientAction`」）が、R-15 の範囲の外なので直していない（Opus の判断待ち）。
- [X] T053 [P] `e2e/screenshots.spec.ts` に `@f7` の撮影を足し（contracts/screens.md の 7 の7つ。合成データ、幅 390 px、ライト／ダーク × 日本語／英語）、`SCREENSHOTS_DIR=specs/007-error-notices/screenshots pnpm screenshots --grep @f7` で撮る。 **2026-12-13 撮影のコードだけ済み（撮るのは残り）**: `e2e/helpers/f7-screens.ts`（`openF7State`）を足し、`e2e/screenshots.spec.ts` に `@f7` の7つの場面（`profile-inline-invalid`・`plan-new-field-errors`・`izakayas-plan-required`・`notice-network`・`notice-session-expired`・`login-session-expired`・`server-error`。スマホだけ × ライト／ダーク × 日英 = 28 枚。帯の2つは画面〈ビューポート〉だけを撮る）と、冒頭のコメントの撮り方を足した。F1 の除外は `--grep-invert "@f3|@f4|@f5|@f6|@f7|@f8"` に直した。作成の誤りの名前は F5 の `plan-new-invalid` と重ならないようにした。`pnpm typecheck` が通り、`playwright test --list --grep @f7` で 28 件が並ぶ。**この作業環境に Chromium が無い**ので撮れていない。撮るのは Chromium のある環境（`pnpm db:reset` の後、上のコマンド。この作業環境では `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium` を付ける）。 **2026-12-13 撮影済み**: Chromium のある環境で撮った 28 枚を 2552c74 で足した（7場面 × ライト／ダーク × 日英。合成データだけ。ほかのファイルは変えていない）。
- [X] T054 旅程表の作成の 422 と名前の 422 の描画の CPU を、F5 の R-12 と同じ手元の計り方で F7 の前と比べ、research.md R-12 に結果を書く（quickstart の 5）。 **2026-12-13 済み**: F5 の道具（本番用のビルドの Worker の入口を Node で動かし、D1 は `node:sqlite`）を作り直して（使い捨て。コミットしない）、F7 と `main` を Node 26・22 で3回ずつ計った。暖まった状態の中央値の増え方は、作成の 422 が +0.01〜0.17ms、名前の 422 が +0.02〜0.36ms（この道具の値。workerd では 0.1ms 未満の見込み）。R-12 の見込みのとおり。
- [X] T055 （Nao）足すキーと替えるキーの日英の文案を、PR の本文にテーブルで出し、関門2で承認を受ける。直しがあれば辞書だけを直す。 **2026-12-13 承認**: PR #35 の本文の「関門2: 文言の承認」のテーブルの文案で、Nao が「文言これでOK」と承認した（直しは無し）。
- [X] T056 設計と実装に関わっていない Opus のサブエージェントに、`main` からの差分とテストの独立したレビューを頼み、指摘と直したことをこの文書の最後に書く（CLAUDE.md「作業の分担」）。特に、FR-004（区別しない）・FR-011（値を出さない）・FR-012（読む項目と持ち主の確かめ）・未ログインの本文の読み方を見てもらう。 **2026-12-13 済み**: 指摘（中1・低2・気づき3）と直したことは、この文書の最後に書いた（ccdb244）。
- [X] T057 push の前の検査（共通の決まり）と、E2E の全部（`pnpm build:e2e && pnpm test:e2e`）を流す。F6 の営業時間の取得の失敗（`e2e/opening-hours.spec.ts`）と、持ち主・未ログインの今のテスト（F3〜F5）が変わらず通ること（FR-012・FR-013）を見る。Chromium を取れない環境では E2E を CI に任せる。 **2026-12-13 済み**: 検査は手元で通り、E2E は CI に任せた（この作業環境に Chromium が無い）。
- [X] T058 （CI）`check` と `e2e` のジョブが通ることを確かめる。手動の実行が要るときは、Nao の許可をもらう。 **2026-12-13 済み**: 手動の CI（Nao の許可）で `check`・`legacy-sql`・`e2e` が通った（run 49129906850。E2E 789 件）。

---

## Phase 9: マージの後（staging の確認）

- [X] T059 （Nao）実機（iPhone の Safari、Android の Chrome）で、帯の見え方（下の端・横向き・キーボードが開いているとき）、欄の下の理由と最初の欄へ移ること、残りの文字数を確かめる。 **2026-12-13 合格**（[staging-checks.md](../../docs/staging-checks.md) の F7）。
- [X] T060 （Nao）iPhone の VoiceOver で、帯の知らせ、欄の誤りと理由、残りの文字数の超過が読まれることを確かめる。 **2026-12-13 合格**（[staging-checks.md](../../docs/staging-checks.md) の F7）。
- [X] T061 （Nao）本物の Google ログインで、取り消したときに何も出ないことを確かめる。結果を `docs/staging-checks.md` に書く（Claude が写す）。 **2026-12-13 合格**（[staging-checks.md](../../docs/staging-checks.md) の F7）。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**: T001 は Nao の S の承認の後。T002 は Nao の許可の後。T003 は T002 の後。
- **Foundational（Phase 2）**: Setup の後。すべてのストーリーを止める。
- **US1（Phase 3）・US2（Phase 4）**: Foundational の後。T023（plan-form の欄の下）は T038（fetcher）より先。ほかは並べて進められるが、同じ部品（`profile-name-form.tsx`・`plan-form.tsx`）を両方が触るので、US1 → US2 の順を勧める。
- **US3（Phase 5）・US5（Phase 6）**: Foundational の後なら、ほかと並べて進められる。
- **US4（Phase 7）**: US1・US2・US3・US5 がすべて終わった後（一覧のテストがすべての操作を見るため。必須）。
- **Polish（Phase 8）**: 必要なストーリーが終わった後。

### User Story Dependencies

- **US1（P1）**: Foundational の後。ほかに頼らない。
- **US2（P1）**: Foundational の後。`plan-form.tsx` の欄の下（T023）を使う。
- **US4（P1）**: すべての操作の部品がそろった後に確かめる。
- **US3（P2）**: Foundational の後。ほかに頼らない。
- **US5（P3）**: Foundational の後。ほかに頼らない。

### Within Each User Story

- テストを書き、失敗することを確かめてから、実装する。
- 決まり（`app/lib/`）→ 経路 → 部品 → E2E。

### Parallel Opportunities

- T004〜T009 は別のファイルなので並べて書ける。
- T011・T012・T014 は並べて作れる。
- US3（Phase 5）と US5（Phase 6）は、US1・US2 と並べて進められる。

---

## Implementation Strategy

### MVP First（User Story 1 Only）

1. Phase 1・2 を終える（帯ができ、ブラウザ側の知らせが帯に移る）。
2. Phase 3（US1）を終え、入力の誤りの出し方がそろったことを確かめる。

### Incremental Delivery

1. Setup + Foundational → 帯（S-01）。
2. US1 → 入力の誤り（C-027）。
3. US2 → 画面を移らない操作の失敗とログイン切れ（C-028）。
4. US3・US5 → ログインの失敗とエラーページ。
5. US4 → 読み上げの一覧のテスト（最後）。
6. Polish → 文案の承認（関門2）、撮影、レビュー、CI。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- Phase ごとに Sonnet のサブエージェントに渡す。渡すもの: この文書の該当の Phase と「共通の決まり」、data-model.md、contracts/、research.md の該当の R。
- コードのレビュー（T056）は Opus のサブエージェント。

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- 各タスク（または Phase）の後でコミットする。コミットの件名は日本語で「F7: …」。
- どの Checkpoint でも、そのストーリーを独立して確かめられる。

## 独立したレビューで直したこと

2026-12-13 に、設計に関わっていない Opus のサブエージェントが、tasks.md を spec・plan・コードと突き合わせた（読むだけ）。安全とプライバシー（FR-004・FR-011・FR-012、本文を先に読む順）の設計の問題は無かった。高 5・中 8・低 5 を、すべて直した。

| ID | 指摘 | 直したこと |
| --- | --- | --- |
| H1 | 決まりの関数が返すキーを後の Phase で足すと、Phase 2 で型検査が落ちる | 新しい `flash.messages` のキーは T011、`field_errors.*` は T012、`char_count.*` は T014 で足す（共通の決まり） |
| H2 | キーで引く `field_errors.*` は「使われていない訳語」のテストに落ちる | `LOOKED_UP_BY_KEY` に理由つきで足し、T051 で `grep` で見る（data-model.md の 5） |
| H3 | 今の単体テスト（名前の経路、並べ替えの分け方、`parseAddItem`、店の追加とお気に入りの Cookie）が壊れるのに直すタスクが無い | T017・T018・T030・T036・T041 に直すことを書いた |
| H4 | 撮影とコントラストの部品（f3・f5）、お気に入りの Cookie、422 の後の URL の E2E が壊れる | T026・T041・T042 に足した |
| H5 | 失敗の値の形がそろっておらず、名前の成功の判定（`"ok" in data`）とハートの `favoriteId` に当たる | どの経路も `{ ok: false, error }` の1つにし、成功の判定の直し方を T037 に書いた（data-model.md の 7、research.md R-03） |
| M1 | `FIELD_FLASH_KEYS` を `.server` に置くとブラウザのビルドが落ちる。`FlashArea` が export されていない | 定数と型を `app/lib/flash.ts` に、`FlashArea` を部品のファイルに出す（T011・T024） |
| M2 | ファイルの場所の誤り（`parseAddItem`、名前の経路のテスト、middleware のテスト、422 の画面、`failureMessage`、詳細のハート） | それぞれ正しいファイルに直した |
| M3 | `shouldRevalidate` を足す経路があいまい | 経路の名前を挙げ、経路ごとのテストにした（T031） |
| M4 | US4 の一覧のテストが、後の Phase のログインとエラーページを確かめる | US4 を Phase 7（US3・US5 の後）に移し、タスクの番号を振り直した |
| M5 | 「次の10件」は loader を呼ばないので、通信を切ってもエラーページにならない | 検索の送信と詳細へのリンクに替えた（T048） |
| M6 | `TypeError` だけで通信の文にすると、画面のバグでも通信と出る | `navigator.onLine` と `fetch` の失敗の文に絞り、ほかは今の 500 の形（T046・research.md R-11） |
| M7 | お気に入りの 303 の Cookie の種類の変更が contracts に無い | contracts/http.md の 4 に足した |
| M8 | 先読みの部品が並べ替えの経路の ID と方法に頼っている。`/profile` は要らない | `ActionRoutePreload({ action, method, routeId })` にし、置く場所を直した（T015・T039） |
| L1 | `login-button.tsx` の `useClientFlash` が挙がっていない | T013 に足した |
| L2 | 削除のボタンは動き出すまで押せない（C-022） | 「動き出す前は `<Form>`」を `PlanForm` だけにした |
| L3 | 欄の理由と残りの文字数の色のコントラストのタスクが無い | T041 に足した |
| L4 | SC-003 と公開の印が残ることが E2E に無い | T020 に足した |
| L5 | 店の追加の欄の下の文が2つのキー。差し替えの `LoginResult` に `network` が無い | `izakaya_plans_plan_required` の1つにした（T024）。差し替えの型をそろえる（T045） |

## コードの独立したレビュー（T056）で直したこと

2026-12-13 に、設計と実装に関わっていない Opus のサブエージェントが、`main` からの差分とテストを読んだ。中 1・低 2・気づき 2 を、次のとおり直した（単体のテストは、直す前に失敗することを確かめた。E2E はこの作業環境で流せないので CI で確かめる）。

| 重さ | 指摘 | 直したこと |
| --- | --- | --- |
| 中 | `e2e/helpers/error-notices.ts` の `expectNoErrorPage` が、404・500 の見出しだけを見ていて、通信のエラーページが出ていても通る | 見出しに通信のエラーページ（`errors.network_error.title` と同じ文。日英）を足し、見出しを `ERROR_PAGE_TITLES` にまとめた |
| 低 | 名前のその場の編集で、422 の後に直した名前が通信・サーバーで失敗すると、欄の下に前の理由が残り、欄へフォーカスが移る（FR-009 に反する） | 欄の下の理由とフォーカスの合図を `app/lib/profile-inline.ts` の `inlineNameReducer` にした。送り始めと 422 でない結果で理由を消し、欄へ移るのは 422 の結果のときだけ。単体 `test/profile-inline.test.ts`、E2E `e2e/error-notices.spec.ts`「422 の後の通信・サーバーの失敗」 |
| 低（読み上げ） | 帯の `role="status"` の要素が中身ごと差し込まれるので、読み上げられないことがある | `role="status"` の文の要素を、知らせが無いときも中身の空のまま置き（見えず、場所を取らない）、中身だけを入れ替える。`role="alert"` は差し込みで読み上げられるので、知らせのときだけ置く（`alert` が無いことを確かめる今の E2E もそのまま）。帯の見た目・`data-testid`・ボタンは今どおり知らせのときだけ。単体 `test/action-notice-bar.test.tsx`、E2E `e2e/error-notices-a11y.spec.ts` の帯の役割の確かめ（中身のある役割の要素が1つ、`status` の場所が1つ）を直した。contracts/screens.md の 2 と `docs/architecture.md` の 5 節に1行足した |
| 気づき | 旅程表の作成・編集で、422 の後に通信の失敗が起きると、欄の下の理由が呼ぶ側が渡した理由に戻る | 名前と同じ決まりにした（`plan-form.tsx` の `planFormReasons`）。理由は最後の 422 の結果だけを映し、送っている間と 422 でない結果では出さない。まだ送っていないときだけ呼ぶ側の理由（JavaScript が無いときの 422 の画面）。単体 `test/plan-form.test.tsx`、E2E は名前と同じ describe |
| 気づき | 店の追加の本文が 1,024 バイトを超えたときの応答が contracts に無い | コード（`readAddItemForm` が値を `null` にし、`parseAddItem` が `plan_required`）を確かめ、contracts/http.md の 4 に1行足した（今のテスト `test/izakaya-plans-route.test.ts` が確かめている） |
