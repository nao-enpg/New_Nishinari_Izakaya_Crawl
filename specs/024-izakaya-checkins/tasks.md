---

description: "Task list for F24 居酒屋のチェックインと来店回数"
---

# Tasks: 居酒屋のチェックインと来店回数（F24）

**Input**: Design documents from `specs/024-izakaya-checkins/`

**Prerequisites**: plan.md, spec.md（Clarifications は壁打ちの決定の写し）, research.md（S-01〜S-04、文言の案、R-01〜R-17）, data-model.md, contracts/http.md・screens.md, quickstart.md

**Tests**: 憲法 VI と spec の FR-026 がテストを求めている。ドメインロジック（朝5時の日付・100m の判定・距離と日付の文・失敗の文の選び方）の単体テスト、ローカルの D1 の結合テスト（書く文の決まりと理由の分け方・回数の読み出し・本人だけ）、口の経路のテスト（contracts/http.md の状態のすべて）、サーバーの描画の単体テスト、US ごとの E2E（合成データ）を、実装の前に書き、失敗することを確かめる。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）: 済み（2026-12-25 Nao「その形で進めて」）**
>
> - [x] `/speckit-analyze` を、CRITICAL と HIGH が無くなるまで回す（2026-12-25。CRITICAL・HIGH 無し。MEDIUM の PR の進め方は Nao が「同じ PR で実装まで」と決めた）（ROADMAP の F24 の欄・差分台帳・`docs/architecture.md` も読み、対応表の抜け・承認されていない差分・architecture.md との食い違いを報告させる）。MEDIUM は直すか、見送る理由を下書きの PR の本文に書く。
> - [x] 設計に関わっていないサブエージェントのレビュー（plan と tasks）を反映する（2026-12-25 の別のレビューのタスク。直すべき2つ〈現在地を置き場に入れない・遠いときの距離の切り上げ〉とできればの4つを入れた）。
> - [x] （Nao）plan の選択 S-01〜S-04・文言の案（research.md）・「Nao に知らせること」を承認する（2026-12-25 Nao。S-01〜S-04 は A、文言は承認〈詳細の回数は「最終来店」に〉、「Nao に知らせること」は「この前提でよい」）。
> - [x] （Nao）`checklists/checkin.md` の 24 項目に印を付ける（2026-12-25 Nao の答え「その形で進めて」で、これまでの決定をもとに担当が付けた）。
> - [x] フェーズ3を始める時点の main で、タグの見出し分けのマイグレーションの番号を確かめ、`0007` が合わなければ data-model.md・plan・research.md・この文書の番号を直す（research.md R-16）。改善点のフェーズ1・2の変更（詳細・カード・一覧）が入った後の形に、contracts/screens.md の並びが合っているかを確かめる。（2026-12-25 に確かめた。main は 0006_tag_categories.sql まで、0007 のまま。詳細の並び〈店名とハート → タグ → 丸いボタンの列〉は contracts/screens.md の 1 と合う）
>
> **共通の決まり**
>
> - 依存を足さない・外さない（R-15）。依存が要りそうなら、止めて報告する。
> - マイグレーションは `migrations/0007_izakaya_checkins.sql` の1つだけ（足すだけ）。生成した SQL に `DROP` があったら止めて報告する（CLAUDE.md の「作業の分担」）。
> - D1 に書く処理は `createCheckin` の1つの `INSERT … SELECT`（`batch()` の2〜4つ目は読むだけ）。要求の中で Prisma の client を使わない（`env.DB` の文）。連鎖削除を使わない（憲法 II）。書く文が2つ以上になりそうなら、止めて報告する。
> - 現在地の座標・距離・位置の粗さを、要求（URL・本文）・応答・ログ・D1・ブラウザの保存に入れない（FR-004）。店の番号は本文で送る。チェックインの記録（店の番号とユーザーの組・日付）をログ（`console` の行）に出さない（FR-022）。
> - ほかの人の回数・日付・有無を、画面と応答のデータに入れない（FR-018）。確かめ方は research.md R-09（値の欄の一覧を `toStrictEqual` で固定し、合成の2人で比べる）。
> - 時刻は経路の関数が `new Date()` を1回だけ取り、朝5時の日付・作った日時・座標の有効の境に使う（テストで時刻を固定できるように）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- 各タスクの「読む:」は、そのタスクで読む契約・data-model・research の番号。「触る:」は作る・直すファイル。

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）。
  - チェックインの決まり: `app/lib/checkins/rules.ts`（純粋な関数。サーバーとブラウザの両方）、文: `app/lib/checkins.server.ts`、本文の読み方: `app/lib/checkins-request.server.ts`
  - 口: `app/routes/izakaya-checkins.tsx`（POST）。`app/routes.ts` に足す
  - 詳細: `app/routes/izakaya.tsx`、部品: `app/components/checkin-button.tsx`、カード: `app/components/izakaya-card.tsx`、紹介: `app/components/login-intro.tsx`
  - データ: `prisma/schema.prisma`・`migrations/0007_izakaya_checkins.sql`、合成データ: `scripts/seed/`
  - 文言: `app/i18n/ja.ts`・`en.ts`、プライバシーポリシー: `app/content/privacy-policy.tsx`
- テストの置き場所: workerd 上のテストは `test/`（D1 の結合は `test/db/`）、Node 上のテストは `test/node/`、合成データのテストは `scripts/seed/test/`、E2E は `e2e/`（共通の部品は `e2e/helpers/`）。

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 始める前の検査が今のブランチのまま通ることを確かめる。

- [x] T001 `.specify/feature.json` が `{"feature_directory":"specs/024-izakaya-checkins"}` であることを確かめ（無ければ作る）、`pnpm install`・`pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm typecheck`・`pnpm test`・`pnpm test:scripts` が通ることを確かめる（通らなければ止めて報告する）。

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: チェックインの決まり（純粋な関数）、テーブルとマイグレーション、D1 の文、詳細・一覧・マイページの loader の値、合成データ。US1〜US3 のすべてが使う。

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### テスト（先に書き、失敗することを確かめる）

- [x] T002 [P] ドメインロジックの単体テスト `test/checkins-rules.test.ts`（新しい）。読む: research.md の R-02・R-05・R-10・R-17、data-model.md の 6、S-02。触る: `test/checkins-rules.test.ts`。
  - `visitDayJst`: 日本時間の 4:59 は前の日・5:00 はその日（UTC の 19:59・20:00）、日本時間の 0:30 は前の日、月末（1月1日 4:59 は 12月31日）・年末の境。
  - `isWithinCheckinRadius`: 99.9・100 は真、100.1 は偽。
  - `formatCheckinDistance`: 10m 単位の切り上げ（100.1m・104.9m・109.9m は「約110m」、110m は「約110m」、234m は「約240m」）、切り上げて 1,000m 以上は km（990.1m は「約1.0km」、1,049m は「約1.1km」、1,234m は「約1.3km」。0.1km 単位で切り上げ）。100m より大きいどの値でも「約100m」以下にならない。英語も。
  - `formatVisitDay`: ja「12月24日」・en "Dec 24"、1月1日、年を出さない。
  - `checkinFailureNotice`: `denied`・`timeout`・`unavailable`・`unsupported` → S-02 の文のキー（A なら3つ。`timeout` と `unavailable` は同じキー）。
  - `isCheckinSubmission`: `POST` で `^/izakaya_checkins(\?|$)`（`?locale=` つき）は真、ほかの方法と経路は偽。
  - 定数（`CHECKIN_RADIUS_METERS`・`CHECKIN_DAILY_LIMIT`・`CHECKIN_DAY_START_HOUR_JST`・`CHECKIN_POSITION_OPTIONS`）の値。
- [x] T003 [P] D1 の文の結合テスト `test/db/izakaya-checkins.test.ts`（新しい。テストの D1 にマイグレーション 0007 まで当てる。`test/db/izakaya-reviews.test.ts` の作りに倣う）。読む: data-model.md の 1・3・7、research.md の R-04・R-05・R-09。触る: `test/db/izakaya-checkins.test.ts`。
  - 消すテーブルの並びに `izakaya_checkins` を `users`・`izakayas` より前に置き、`sqlite_sequence` も消す。
  - 書く（3.2）: 行の値（`visit_day` は朝5時区切りの日付、`created_at` は渡した時刻）、作ったときの `visits`（回数と最後の日）。同じ人・店・日の2回目は行を作らず `already` で、`visits` は1回目と同じ。朝5時の前と後は別の日で2行。その日（朝5時区切り）に 29 店なら 30 店目を作れ、30 店あれば `limited`。上限の日でも、済んだ店には `already`（上限より先）。前の日の行とほかの人の行は数えない。非表示の店・place_id の無い店・無い店は `not_found`。座標が無い店・`location_fetched_at` が無い店・取得から 30 日ちょうど（`isLocationValid` が偽になる境）の店は `no_location`、30 日より少し新しい店は作れる。
  - 回数（3.1）: 一覧・マイページの文は本人の店ごとの回数だけ（0回の店は無い、ほかの人の行は入らない）。詳細の文は本人のその店の `count`・`last_day`（0回なら `null`）・`today`（朝5時区切りの今日の有無）。
  - 列（FR-004・FR-019）: `PRAGMA table_info('izakaya_checkins')` に、緯度経度・距離・粗さ・IP・メール・Google の ID に当たる列が無い。`EXPLAIN QUERY PLAN` で、書く文の数え上げが `izakaya_checkins_user_id_visit_day_idx` を、一覧の文が一意の索引を使う。
- [x] T004 [P] 読み取りの結合テストに足す。読む: data-model.md の 3.1・4、research.md の R-07・R-08・R-09、contracts/http.md の 2〜4。触る: `test/db/izakaya-detail.test.ts`・`test/db/izakaya-list.test.ts`・`test/db/profile-favorites.test.ts`。
  - 詳細（`getIzakayaDetail`）: ログイン中は、店の有効な座標（期限切れ・無しは `null`）と本人の回数を返す。ログインしていない（0）ときは、回数の文を流さず座標も返さない。`batch()` は今の1回のまま。
  - 一覧（`listIzakayas`）: ログイン中は `visitCounts`（本人の1回以上の店だけ）。ログインしていないときは `{}` で文を足さない。「0 件」の印のときも `{}`。
  - マイページ（`listProfileFavorites` を広げたもの）: お気に入りの店の本人の回数。往復は1回（`batch()`）。
  - 合成の2人（A はある店に 3 回、B は 0 回）で、B と未ログインの値に A の回数が無い（R-09）。
- [x] T005 [P] loader の値のテストに足す。読む: data-model.md の 4、research.md の R-07・R-09。触る: `test/izakaya-route.test.ts`・`test/izakayas-route.test.ts`・`test/profile-page.test.tsx`（か今の profile の loader のテスト）。
  - 詳細: ログイン中は `checkin: { location, visits: { count, lastDay, today } }`、ログインしていないときは `checkin: null`。欄の名前の一覧を `toStrictEqual` で固定し、チェックインの番号・作った日時・ユーザーの番号の欄が無い。
  - 一覧・マイページ: `visitCounts` の形と、未ログインで `{}`。
  - loader の値を `JSON.stringify` した文字に、ほかの人の回数の組（合成の店の番号と回数）が無い。
- [x] T006 [P] 合成データのテスト `scripts/seed/test/synthetic.test.ts` と `test/db/seed.test.ts` に足す。読む: research.md の R-17 の「合成データ」。触る: `scripts/seed/test/synthetic.test.ts`・`test/db/seed.test.ts`。
  - 合成のチェックインに、E2E のユーザー本人（旧ユーザー `synthetic-user-0001`）の3回の店（日付を3日に分ける）と1回の店、ほかの合成のユーザーのチェックイン（本人がまだ来ていない店を含む）がある。座標の無い載せている店が1つ以上ある。日付は合成の値で、今日の日付に頼らない。
  - 合成データを2回入れても同じ結果（行の数・番号が変わらない。upsert）。`test/db/seed.test.ts` の `DATA_TABLES` に `izakaya_checkins` を足す。

### 実装

- [x] T007 テーブルとマイグレーション。読む: data-model.md の 1・2、CLAUDE.md の「D1 のマイグレーション」。触る: `prisma/schema.prisma`・`migrations/0007_izakaya_checkins.sql`。
  - `prisma/schema.prisma` に `IzakayaCheckin` を足し、`User` と `Izakaya` に `checkins IzakayaCheckin[]` を足す（一意の索引1つと索引1つ。参照は `onDelete: NoAction`。`updated_at` は持たない）。
  - 今の `prisma/schema.prisma` を一時のファイルに写してから直し、`pnpm exec prisma migrate diff --from-schema <写し> --to-schema prisma/schema.prisma --script > migrations/0007_izakaya_checkins.sql`。出力が空でない（`CREATE TABLE "izakaya_checkins"`・`CREATE INDEX` 1つ・`CREATE UNIQUE INDEX` 1つ）こと、`DROP` が無いこと、参照が `ON DELETE NO ACTION` だけであることを確かめる。`PRISMA_SCHEMA_ENGINE_BINARY` を付けない。
  - `pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm db:reset` が通る。作り直しは無いので `test/helpers/migrate-to.ts` のテストは足さない。`test/db/migrations.test.ts` が、テーブルの一覧や合成の行を持っていれば `izakaya_checkins` を足す（今の F23 の `izakaya_reviews` の扱いに倣う）。
- [x] T008 [P] チェックインの決まり `app/lib/checkins/rules.ts`（新しい）。読む: data-model.md の 6、research.md の R-02・R-05・R-10。触る: `app/lib/checkins/rules.ts`。T002 を通す。遠いときの距離は 10m 単位の切り上げ（R-10）、`dayJst` は `app/lib/oji/day-jst.ts` を使う。
- [x] T008a [P] 現在地を置き場に入れない引数。読む: research.md の R-02。触る: `test/current-position.test.ts`（先に足す。`store: false` で成功しても置き場が変わらない・省くと今どおり入る）・`app/lib/current-position.ts`（`requestCurrentPosition(options, { store })`。今の呼び出しは変えない）。
- [x] T009 D1 の文 `app/lib/checkins.server.ts`（新しい）。読む: data-model.md の 3.1・3.2、research.md の R-04。触る: `app/lib/checkins.server.ts`。T003 を通す。
  - `checkinCountsStatement`・`toVisitCounts`（一覧・マイページ）、`checkinVisitStatement`・`toVisitSummary`（詳細）、`createCheckin`（4文の `batch()`。結果の分け方は data-model.md の 3.2）。
  - `location_fetched_at` の比べ方は、今の行の保存の形を確かめて決める（`toDbDateTime` の文字で比べられなければ `julianday()`。data-model.md の 3.2 の注）。境のテスト（T003）が `isLocationValid` と合うこと。
- [x] T010 読み取りに足す。読む: data-model.md の 3.1・4、research.md の R-07・R-08。触る: `app/lib/izakaya-list.server.ts`・`app/lib/favorites.server.ts`・`app/routes/izakaya.tsx`（loader だけ）・`app/routes/izakayas.tsx`（loader だけ）・`app/routes/profile.tsx`（loader だけ）。T004・T005 を通す。
  - 詳細: 店の文に `lat, lng, location_fetched_at` を足し、ログイン中だけ回数の1文を足す。loader は時刻を1回取り、`checkin` を返す（ログインしていなければ `null`）。
  - 一覧: ログイン中だけ同じ `batch()` に回数の1文、`visitCounts` を返す。
  - マイページ: お気に入りの読み出しを `batch()` にして回数の1文。
- [x] T011 合成データ。読む: research.md の R-17。触る: `scripts/seed/`。T006 を通す。

**Checkpoint**: 決まり・テーブル・文・loader の値がそろい、画面はまだ変わらない。

---

## Phase 3: User Story 1 - 店の近くでチェックインする (Priority: P1) 🎯 MVP

**Goal**: 詳細のチェックインのボタンから、100m 以内なら記録され、帯と回数が出る。

**Independent Test**: E2E で、位置情報を許可して店の近く（50m）に置き、押すと帯と「来店 1回」が出て、要求に座標が無い。

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [x] T012 [P] [US1] 口のテスト `test/izakaya-checkins-route.test.ts`（新しい。`test/favorites-route.test.ts`・`test/izakaya-reviews-route.test.ts` に倣う）。読む: contracts/http.md の 0・1、research.md の R-03。触る: `test/izakaya-checkins-route.test.ts`。
  - 確かめる順: GET・HEAD は 404（loader）、POST でない方法は 404（未ログインでも）、`inline=1` が無いと 400（ログインの確かめより前。行を作らない）、未ログインは 401 の `{ ok: false, error: "unauthenticated" }`、番号の形が違う・本文に無いと 404 の `not_found`、クエリの `izakaya_id` は読まない（本文だけ）、本文の `lat`・`lng`・`user_id` は読まない（送っても行の持ち主はセッションのユーザー）、上限を超える本文は値が無いものとして扱う。
  - 応答: `created`（200）・`already`（200）・`not_found`（404）・`no_location`（409）・`limited`（429）の本文の欄の一覧を `toStrictEqual` で固定し、チェックインの番号・作った日時・座標が無い。
  - CSRF: よそのオリジンの POST は入口で 403（`test/csrf.test.ts` に `/izakaya_checkins` を1件足す）。
  - ログ（FR-022）: `console` を見張り、作った・済み・断られたのどの要求でも、店の番号・ユーザーの番号・日付を含む行が出ない（`test/oji-log.test.ts` の見張り方に倣う）。
- [x] T013 [P] [US1] ボタンのサーバーの描画のテスト `test/checkin-button.test.tsx`（新しい）。読む: contracts/screens.md の 2。触る: `test/checkin-button.test.tsx`。
  - ログインしていない: `<a>` で、href が `/login?locale=…&return_to=/izakayas/<番号>…`。回数の文が無い。
  - ログイン中・動き出す前: `<button disabled>`「チェックイン」。
  - 回数の文: 1回以上のときだけ「来店 n回・最終来店 M月D日」（英語の単数・複数）。
  - 済み（S-01 の A）: 「今日はチェックイン済み」で `disabled`。
- [x] T014 [P] [US1] E2E `e2e/checkins.spec.ts`（新しい。`e2e/nearby-distance.spec.ts` の位置情報の作りに倣う）。読む: research.md の R-17、quickstart の 2。触る: `e2e/checkins.spec.ts`。
  - US1 の場面 1〜3: ボタンの置き場所（タグの下・丸いボタンの列の上。S-03 の A）、50m で押すと帯「チェックインしました」・「来店 1回・最終来店 …」・済みの形、押している間は `aria-busy` で押せない。
  - 場面 4: 2つ目のタブ（同じ文脈）で開いておいた詳細で押すと「今日はチェックイン済みです」で回数は 1 のまま。読み直すと済みの形。
  - 置き場（2026-12-25 Nao）: チェックインした後に一覧でおぢのおすすめを開いても、店のカードに距離が出ない（近い10件を使っていないとき）。
  - 場面 6: `page.on("request")` でチェックインの要求を見張り、URL に `izakaya_id` が無く、本文が `izakaya_id` と `inline` だけで、座標の数（合成の緯度経度の文字）が無い。応答に座標が無い。

### Implementation for User Story 1

- [x] T015 [US1] 本文の読み方と口。読む: contracts/http.md の 1、research.md の R-03。触る: `app/lib/checkins-request.server.ts`（新しい。`favorites-request.server.ts` に倣い、1,024 バイトまで、`izakaya_id` と `inline` だけ）・`app/routes/izakaya-checkins.tsx`（新しい）・`app/routes.ts`。T012 を通す。
- [x] T016 [US1] 帯の文と失敗の種類。読む: contracts/screens.md の 3、research.md の R-10。触る: `app/lib/action-notice.ts`・`app/lib/action-failure.ts`（`no_location`）・`test/action-notice.test.ts`（先に足す）。操作 `checkin_create` の成功・済み・上限・店が無い・座標が無い・失敗の文のキー。ブラウザの中の失敗（位置情報・遠い）の文を同じ帯に出せる関数。
- [x] T017 [US1] チェックインのボタン `app/components/checkin-button.tsx`（新しい）。読む: contracts/screens.md の 2、research.md の R-01・R-02・R-06・R-11、data-model.md の 7。触る: `app/components/checkin-button.tsx`。T013 を通す。
  - 状態（data-model.md の 7）、`requestCurrentPosition(CHECKIN_POSITION_OPTIONS, { store: false })` → `walkingDistance`（取った現在地は判定の後に持ち続けない） → `useFetcher` の送信、応答で回数と済みの形を替える。投げる道を作らない（どの道でも状態は戻る）。
- [x] T018 [US1] 詳細に置く。読む: contracts/screens.md の 1、contracts/http.md の 5。触る: `app/routes/izakaya.tsx`・`app/root.tsx`・`test/izakaya-page.test.tsx`（並びのテストを先に足す）。
  - タグの下・丸いボタンの列の上に `CheckinButton`（S-03 の A）。`shouldRevalidate` でチェックインの送信の後は呼び直さない（詳細と root）。ログイン中は口の先読み（`ActionRoutePreload`）。
- [x] T019 [US1] 文言。読む: research.md の文言の案。触る: `app/i18n/ja.ts`・`app/i18n/en.ts`。`izakaya_checkins.*` と `flash.izakaya_checkins_*`。`pnpm test` の辞書のテスト（使われているキー・日英のそろい）が通る。

**Checkpoint**: US1 の E2E（T014）が通る。

---

## Phase 4: User Story 2 - 自分の来店回数を見る (Priority: P1)

**Goal**: 一覧（近い10件を含む）とマイページのカードに、1回以上のときだけ「来店 n回」。詳細に回数と最後の日。本人だけ。

**Independent Test**: 合成データの回数で、本人・ほかの人・未ログインのカードと詳細を比べる。

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [x] T020 [P] [US2] カードのサーバーの描画のテスト（`test/card-link-cards.test.tsx` に足すか、新しい `test/izakaya-card-visits.test.tsx`）。読む: contracts/screens.md の 4。`visitCount` が 1 以上のときだけ「来店 n回」（アイコンは `aria-hidden`）、0・渡さないときは無い、タグが無くても出る、カードを押して詳細へ移る動き（F18）の対象のまま。
- [x] T021 [P] [US2] E2E `e2e/checkins.spec.ts` に足す。US2 の場面 1〜5: 合成データの本人の3回の店が、ふつうの一覧・近い10件・マイページのお気に入りで「来店 3回」、詳細で「来店 3回・最終来店 …」、0回の店には無い、ほかの合成のユーザーでログインし直す・ログアウトすると出ない、`.data` の応答にほかの人の回数の組が無い、旅程表の詳細の店のカードに出ない。

### Implementation for User Story 2

- [x] T022 [US2] カードに `visitCount`。読む: contracts/screens.md の 4、research.md の R-11。触る: `app/components/izakaya-card.tsx`。T020 を通す。
- [x] T023 [US2] 一覧とマイページから渡す。触る: `app/routes/izakayas.tsx`・`app/routes/profile.tsx`。旅程表・おぢのシートは渡さない。T021 を通す。

**Checkpoint**: US2 の E2E（T021）が通る。

---

## Phase 5: User Story 3 - 押せないときに理由が分かる (Priority: P1)

**Goal**: 位置情報の失敗・遠い・座標の無い店・上限・ログインしていない・ログイン切れで、落ちずに理由が分かる。

**Independent Test**: E2E で、許可しない・遠い・座標の無い店・未ログインで押し、文と、回数が変わらず要求が出ないことを確かめる。

### Tests for User Story 3（先に書き、失敗することを確かめる）

- [x] T024 [P] [US3] ボタンの状態のテスト（`test/checkin-button.test.tsx` に足す。`requestCurrentPosition` と送信の結果を差し替える）。`denied`・`timeout`・`unavailable`・`unsupported` のそれぞれの文（S-02）、遠い（230m・1.2km）の文、どれも要求を出さず状態が「押せる」に戻る。座標の無い店は `disabled` と添え書き（`aria-describedby`）。送った結果の `limited`・`no_location`・`not_found`・`unauthenticated`・`network`・`server` の帯。
- [x] T025 [P] [US3] E2E `e2e/checkins.spec.ts` に足す。US3 の場面 1（`grantPermissions` を呼ばない文脈）・3（300m）・4（座標の無い合成の店）・6（未ログインで押すとログインの画面へ、ログインの後に同じ詳細へ）で、文と、回数が変わらず要求が出ないこと（場面 6 を除く）。場面 2（時間切れ）と 5（上限）は T024・T003 で確かめる。ログイン切れ（場面 7）は、今の帯の E2E の作り（`e2e/helpers/error-notices.ts`）で1本。

### Implementation for User Story 3

- [x] T026 [US3] 押せないときの見せ方。読む: contracts/screens.md の 2・3、research.md の R-10。触る: `app/components/checkin-button.tsx`・`app/lib/checkins/rules.ts`（文の選び方）。T024・T025 を通す。

**Checkpoint**: US1〜US3 の E2E がすべて通る。

---

## Phase 6: User Story 4 - ログインの紹介でチェックインを知る (Priority: P3)

**Goal**: ログインの紹介が5枚になり、4枚目がチェックイン。

**Independent Test**: `e2e/login-intro.spec.ts` を5枚に直して通す。

- [x] T027 [P] [US4] E2E の直し `e2e/login-intro.spec.ts`（先に直し、失敗することを確かめる）。読む: contracts/screens.md の 5、research.md の R-12。5枚・見出しの順（4枚目がチェックイン、5枚目がマイページ）・「n / 5」・前後のボタンの端・JavaScript が無いときの縦の5枚。紹介の文言の定数に4枚目を足す。
- [x] T028 [US4] 紹介の4枚目。読む: research.md の R-12、文言の案。触る: `app/components/login-intro.tsx`・`app/i18n/ja.ts`・`app/i18n/en.ts`（`login_intro.checkin.*`）。T027 を通す。

---

## Phase 7: 今のテストの直し

- [ ] T029 今の E2E と単体テストを流し、ボタンが1つ増えたことで変わる所（詳細の並びや要素の数を数える所。`e2e/izakaya-detail.spec.ts`・`e2e/detail-actions.spec.ts`・`test/izakaya-page.test.tsx`・`e2e/contrast.spec.ts`・`e2e/screenshots.spec.ts` の F23 の撮影など）だけを直す。確かめる中身は変えない（SC-006）。直したファイルと理由をこの文書の最後に書く。

---

## Phase 8: 文書と文案

- [x] T030 [P] プライバシーポリシーの「チェックイン」の節の文案。読む: research.md の R-13。触る: `app/content/privacy-policy.tsx`（頭のコメントに A-012 の追記であることと、関門2で承認する文案であること）。`test/` の今の静的ページのテストが通る。
- [x] T031 [P] 運営の手順書 `docs/operations/checkin-removal.md`（新しい）。読む: research.md の R-14、data-model.md の 3.3。`docs/operations/review-removal.md` の形に倣う。番号・メールアドレスを例に書かない。
- [x] T032 [P] `docs/architecture.md` の 2・3・4・5・7・8・14 節（plan の「architecture.md と design.md の変える所」）。
- [x] T033 [P] `docs/design.md` の 5 節（ボタン・回数の文・カードの「来店 n回」）。
- [x] T034 `docs/deviations.md` の A-012 に、関門1の決定（S-01〜S-04）と実装で決まった細部を書き足し、版の行を足す。
- [x] T035 `ROADMAP.md` の F24 の欄と `docs/STATUS.md` を、実装の後の形に直す。

---

## Phase 9: 確かめと関門2

> **関門2（マージの前）**
>
> - [ ] `/speckit-converge` が Converged（または残りが LOW だけで、その一覧と見送る理由を PR の本文に書いた）。
> - [ ] （CI）CI で、型チェック・禁止パターンの検査・テスト（E2E を含む）・ビルドが通った。
> - [ ] （Nao）実装の中で出した文案（プライバシーポリシーの追記、新しい文言）を承認した。
> - [ ] 独立したサブエージェントがコードをレビューし、（Nao）PR を承認した（PR の説明・CI の結果・主な画面の撮影を見る）。

- [ ] T036 手元の検査（quickstart の 1）を流し、変えた E2E のファイルを手元で流す。この作業環境でできる quickstart の 2 の確かめをする。
- [ ] T037 設計に関わっていないサブエージェント（Opus）にコードをレビューさせる（安全に関わる所〈口の確かめる順・持ち主・本文だけを読むこと・座標が要求と応答に無いこと・ほかの人の回数・ログ・CSRF〉は全部、ほかはテストと要所）。直したことをこの文書の最後に書く。
- [ ] T038 `/speckit-converge` を Converged まで回す（足す作業があればこの文書に足して実装する）。T036 の後にコードが変わったら T036 を流し直す。
- [ ] T039 （CI）PR の最後のコミットで、Actions の「CI」を1回動かす（Claude が gh で起こす。起こせなければ Nao に頼む）。流したコミットと run と結果を PR の説明に書く。
- [ ] T040 （CI）Actions の「Screenshots」を `@f24` で1回動かす（S-04）。T039 と同じコミット。
- [ ] T041 下書きの PR の本文に、関門2で Nao が見るもの（撮影、新しい文言の日英、プライバシーポリシーの文案、運営の手順書、converge の残り、「お客様から取得する情報」を直さない理由）をまとめる。
- [ ] T042 （Nao）関門2: 撮影・文言・プライバシーポリシーの文案を見て承認し、PR を承認する。マージの PR で `ROADMAP.md` の F24 の状態を完了にする。P7 の1日目と2日目の間ではないことを確かめてからマージする。

---

## Phase 10: マージの後（staging の確認）

**Purpose**: D1 のマイグレーションを含むので、main に入れてから staging に出す（CLAUDE.md の「デプロイ」）。

- [ ] T043 （Nao）「Deploy staging」を main で動かし（`0007` が staging の D1 に当たる）、quickstart の 3 の 1〜6 を確かめる（テーブルがある・iPhone の Safari で西成の店の中と前でチェックイン・100m に届かなかった軒数・詳細と一覧の CPU 時間〈1102 が0件・中央値 5ms 以下〉・手順書で合成のチェックインを消す・Workers Logs の URL に店の番号と座標が無い）。
- [ ] T044 T043 の結果を `docs/staging-checks.md` の F24 の節（新しい）と `docs/STATUS.md` に書く（件数と合否だけ。実データの値は書かない）。100m に届かないことが多ければ、位置の粗さの足切りを入れるかを Nao と決め直す（新しい行か小さな修正の PR）。

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 → Phase 2（決まり・テーブル・文・loader）→ Phase 3（US1）→ Phase 4（US2）・Phase 5（US3）・Phase 6（US4）→ Phase 7 → Phase 8 → Phase 9 → マージ → Phase 10。
- Phase 4 と Phase 6 は Phase 3 と別のファイルが多いが、文言（`ja.ts`・`en.ts`）と `e2e/checkins.spec.ts` を共有するので、1つずつ進める。Phase 5 は Phase 3 のボタンの上に作る。
- フェーズ3を始める前に、改善点のフェーズ2（タグの見出し分け・お気に入りから旅程表に追加）がマージされている（ROADMAP の依存。マイグレーションの番号とカードのタグの行が決まるため）。

### Within Each User Story

- テストを先に書き、失敗することを確かめてから実装する（憲法 VI）。
- 口と文（T012・T015、T003・T009）の差分は、Opus が全部読む（CLAUDE.md の「作業の分担」）。

### Parallel Opportunities

- Phase 2 のテスト（T002〜T006）は別々のファイルなので並べて書ける。実装は T007 → T008・T009 → T010 → T011。
- Phase 8 の T030〜T033 は別々のファイルなので並べて書ける。

---

## Implementation Strategy

### MVP First（User Story 1）

Phase 2 と Phase 3 で、チェックインが記録されて詳細に回数が出るところまでを先に通す。カード（US2）・押せないときの文（US3）・紹介（US4）はその上に足す。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- 実装は Sonnet（effort high）に、Phase を1つずつ渡す。「（Nao）」「（CI）」のタスクと、Opus が自分でする T037 の確かめ・T038 は渡さない。T031〜T035 の機械的な写しは Sonnet（effort medium）でよい。
- 安全に関わる所（T009・T010・T015・T017 の口と文と送信、座標を送らないこと、ほかの人の回数、ログ）は、Opus が差分を全部読む。

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Verify tests fail before implementing
- Commit after each task or logical group（件名は `F24: …`・`F24 US1: …`）
- Stop at any checkpoint to validate story independently

---

## 要件との対応

| 要件 | タスク |
| --- | --- |
| FR-001 | T013・T014・T018 |
| FR-002 | T013・T017・T025 |
| FR-003・FR-009 | T002・T008a・T014・T017 |
| FR-004・SC-002 | T003・T012・T014・T015 |
| FR-005 | T003・T009・T012・T015 |
| FR-006 | T002・T003・T008・T009 |
| FR-007・SC-001 | T013・T014・T016・T017 |
| FR-008 | T012・T013・T017 |
| FR-010 | T009（消す文を作らない）・T015 |
| FR-011〜FR-014・SC-003 | T016・T024・T025・T026 |
| FR-015・FR-017 | T004・T020・T021・T022・T023 |
| FR-016 | T005・T013・T017 |
| FR-018・SC-004 | T004・T005・T021 |
| FR-019 | T003・T007・T009 |
| FR-020 | T030・T042 |
| FR-021 | T031・T043 |
| FR-022 | T012・T037・T043 |
| FR-023 | T027・T028 |
| FR-024・SC-005 | T004・T010・T029 |
| FR-025 | T019・T028・T033 |
| FR-026・SC-006 | 各 Phase のテスト・T029 |
| SC-007 | T040・T042 |

---

## 実装の記録（2026-12-25）

- **T029（今のテストの直し）**: 単体と結合は、loader の値に `checkin`・`visitCounts` が増えたことで欄の一覧・`batch()` の文の数・消すテーブルの並びを直した（`test/izakaya-route.test.ts`・`test/izakayas-route.test.ts`・`test/db/izakaya-detail.test.ts`・`test/db/izakaya-list.test.ts`・`test/db/profile-favorites.test.ts`・`test/db/profile-update.test.ts`・`test/db/seed.test.ts`・`test/izakaya-page.test.tsx`・`test/izakayas-page.test.tsx`・`test/profile-page.test.tsx`・`test/action-notice.test.ts`）。確かめる中身は変えていない（数と欄の名前が増えただけ）。E2E は `e2e/login-intro.spec.ts` を5枚に直した。ほかの E2E（詳細の並び・要素の数）は、手元に Chromium が無いので CI の1回で確かめる。
- **T034（台帳）**: 版は v0.64 のまま、関門1の決定と実装の細部を A-012 に書き足した（同じ版のまま書き足す前例〈v0.52〉に倣う。#113・#114・#115 の後の版の番号を動かさないため）。
- **T036（手元の検査）**: `check-migrations`（6 項目）・`typecheck`・`pnpm test`（workers 145 ファイル 4,193 件・scripts 28 ファイル 734 件）・`check:forbidden`・`CLOUDFLARE_ENV=production pnpm build && pnpm check:build` が通った。`0007` に `DROP` は無い。E2E と撮影は、この作業環境に Chromium が無い（取りに行く先も閉じている）ので、CI の1回で流す。
- **T037（別の目のレビュー）**: 2026-12-25 Nao の決まり（PR を作ったら、実装と別のタスクでレビューする）で、メインのセッションが立てるレビューのタスクに任せる（このタスクの中で同じ役のサブエージェントを重ねない）。
- **T038（仕様との突き合わせ）**: FR-001〜FR-026 を実装とテストに当てて見た。足す作業は無し。実装で決めた細部: 済みの形と確かめている間は `disabled` でなく `aria-disabled`（押した後もフォーカスを残す。動き出す前と座標の無い店は `disabled`）、押したときの判定と応答の扱いを純粋な関数（`decideCheckin`・`checkinResponseEffect`）にして T024 をその単体テストで確かめた（workerd に DOM が無いため。画面の動きは E2E）。US2 の場面「`.data` の応答にほかの人の回数の組が無い」は、loader の値の単体と結合（R-09。`JSON.stringify` に入らない）で確かめ、E2E は画面に出ないことだけを見る。
- **別の目のレビューの直し（2026-12-25）**: (1) 詳細から別の店の詳細へ移ったとき、確かめている間・送っている間の状態と応答が移った先に残らないよう、`CheckinButton` に `key={shop.id}` を付けた（E2E「送っている間に別の店の詳細へ移ると…」。今の画面には詳細から別の詳細へのリンクが無いので、E2E はルーターの navigate で移る）。(2) 同じ人・店・日を同時に2回・5回送っても1行だけのテストを足した（一意の組と `ON CONFLICT DO NOTHING` で守れている）。(3) 1km 以上の距離も 0.1km 単位で切り上げにした（1,049m は「約1.1km」）。(4) 台帳の A-004 を紹介5枚に合わせ、A-012 の実装の細部とプライバシーポリシーの文案に「関門2で確認」と添えた。(5) プライバシーポリシーの文案に、保存する期間（消すまで残る）と、日付が朝5時区切りであることを足した。撮影は幅 320px の1枚を足して8枚。
