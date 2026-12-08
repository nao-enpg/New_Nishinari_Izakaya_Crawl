---

description: "Task list for F2 データ層と移行"
---

# Tasks: データ層と移行（F2）

**Input**: Design documents from `specs/002-data-migration/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-08、R-01〜R-16）, data-model.md, contracts/（migrate-import・izakaya-places-table・location-refresh・checks-and-seed）, quickstart.md

**Tests**: 憲法 VI と spec の FR-043〜FR-048 がテストを求めている。Foundational の決まり（検査・表示と座標の決まり・Google の呼び出し口・日時・合成データ）も、各ユーザーストーリーも、テストのタスクをその実装のタスクより前に置く。テストは先に書き、失敗することを確かめてから実装する。F2 は利用者の画面を作らないので、E2E と画面の撮影は無い。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）: 2026-12-06 に通過**
>
> - **済み**:
>   - 2026-12-06 に Nao が plan の選択 **S-01〜S-08** を全部おすすめどおり承認した。spec の FR-019・FR-050・Key Entities の変更も一緒に承認した。
>   - plan は、設計に関わっていないサブエージェントのレビューを受けて反映済み。
>   - `/speckit-analyze`（2026-12-06）: CRITICAL 0・HIGH 0。MEDIUM 5 件と LOW 4 件は直した（残りの LOW 4 件は、直さない理由を下書きの PR の本文に書いた）。
>   - 2026-12-06 に Nao が `checklists/review.md` の 22 項目を全部 ok にした（チャットで。Claude が印を写した）。
> - T001〜T003（T13 の残り）は、コードを書かず、S-05 の前提を確かめるだけなので、関門1の前に行ってよい。結果によっては plan を直してから進める。
>
> **共通の決まり**
>
> - 依存は足さない（research.md R-15）。足す必要が出たら、公開から1日以上たった版を選び、`package.json` に `^` なしで書く（CLAUDE.md）。
> - 作業環境の外でする作業（Nao の PC、Nao の承認、CI の実行）は、説明の頭に「（Nao）」「（CI）」と書いた。そこで止まり、頼むことを Nao に伝える。
> - push の前に、次を流す（CLAUDE.md）。
>   - `node scripts/check-migrations.ts`（T017 の後。それまでは `scripts/check-migrations.sh`）
>   - `pnpm check:forbidden`
>   - `pnpm typecheck`
>   - `pnpm test`
>   - `pnpm build`
> - テストに実データを使わない。旧 DB の特徴は合成データで再現する。
> - マージの後の staging の確認（T23・T24・T16・T17、定期の処理、CPU 時間）は、このファイルに入れない。quickstart.md の 6 を見る。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）。
  - アプリの決まり: `app/lib/`
  - 定期の処理: `workers/`
  - Nao の PC で動く道具: `scripts/migrate/`
  - 合成データ: `scripts/seed/`
  - CI の検査: `scripts/`
- テストの置き場所:
  - workerd 上のテスト（ローカルの D1）: `test/`
  - Node 上のテスト: `scripts/**/test/` と `test/node/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: S-05 の前提（T13 の残り）を確かめ、使わなくなった道具を消し、設定と型の土台をそろえる

- [X] T001 （Nao）T13 の残りのため、サーバー用の Places API キー（T24 と同じもの。Places API (New) だけに制限）を、Claude の作業環境の設定に入れる。
  - 入れる場所: セッションのタイトルバーのクラウド環境のメニュー → environment「new_nishinari_izakaya_crawl」の Edit → Network secrets。host は `places.googleapis.com`、ヘッダーは `X-Goog-Api-Key`。
  - Claude が出す登録のフォームは使えない（`Authorization: Bearer` 以外のヘッダーでは保存できない。2026-12-06 に確かめた）。
  - この environment は Nao 個人のもので、Places API のホストには今も届く（キーなしで Google の 403 が返ることを確かめた）。届く先を足す承認は要らない。
  - 値はチャットに貼らない。入れたら、チャットで知らせる（今のセッションで効かなければ、新しいセッションで T002 から続ける）。
  - 2026-12-06 済み。設定のヘッダーの名前は `X-Goog-Api-Key` にする（`Authorization` のままだと、Google は 401 を返した）。
- [X] T002 T13 の残り: 作業環境から Text Search (New) を数件呼び、候補の `googleMapsUri` に `cid=` が入るかを確かめる（quickstart.md の 5、research.md S-05）。
  - 範囲: 西成区とそのまわりの矩形（`locationRestriction`）。
  - `textQuery`: 「居酒屋」など一般の語（実データの店名は使わない）。
  - 項目: `places.id,places.googleMapsUri`。`pageSize` は 5。
  - 記録するのは、URL の形（`cid=` の有無と、パラメータの名前）だけ。応答の値（place_id・URL）は、リポジトリにも PR にも書かない。
- [X] T003 T002 の結果を書く。
  - research.md の S-05 と、docs/STATUS.md の T13 に書く。
  - コードのファイルは直さない（関門1の前なので。`scripts/migrate/lib/google-maps-url.ts` のコメントは T048 で直す）。
  - 結果（2026-12-06）: 入る。候補 10 件のすべてが `https://maps.google.com/?cid=<10 進の数字>&g_mp=<…>` の形。今の `extractCid` で取り出せる。plan は直さずに進める。
  - `cid=` が入らなかったら、ここで止まる。S-05 の代わり（全部の店を「要確認」にして候補とリンクを並べる）で進めてよいかを Nao に聞き、plan と contracts/izakaya-places-table.md を直してから Phase 4（US2）に進む。
- [X] T004 [P] テイクアウトの突き合わせの道具を消す（research.md S-08）。
  - 消すもの: `scripts/migrate/match-takeout.ts`・`scripts/migrate/lib/takeout.ts`・`scripts/migrate/lib/match.ts`・`scripts/migrate/test/takeout-and-match.test.ts`。
  - `scripts/migrate/run-local.ts` を直す: テイクアウトの CSV を受け取らず、旧 DB の書き出しと移行データの作成だけにする。
  - README は T066 で直す。
- [X] T005 [P] `prisma.config.ts` に `datasource.url` を足す（research.md R-02）。
  - 既定は `file:./prisma/dev.db`。環境変数 `PRISMA_DIFF_DATABASE_URL` があればそれを使う。
  - `.gitignore` に `prisma/dev.db*` を足す。
  - `pnpm exec prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script` の出力が空でないことを確かめる（CLAUDE.md）。
- [X] T006 [P] テストの設定に、マイグレーションを前もって当てない2つ目の D1 `MIGRATION_TEST_DB` を足す（research.md R-04）。
  - `vitest.config.ts` の miniflare の設定に足す。
  - `test/env.d.ts` に型を足す。
  - `test/apply-migrations.ts` は今のまま `DB` にだけ当てる。
- [X] T007 [P] サーバー用キーの型と例を置く（research.md R-09）。
  - `workers/env.d.ts` に `PLACES_SERVER_KEY?: string` を宣言する。
  - 実装で分かったこと: 生成された `Env` には足さず、別の型 `PlacesServerKeyEnv` にした（`.dev.vars` があると `wrangler types` が「必ずある文字列」として足し、ぶつかるため。research.md R-09）。
  - それが `tsconfig` の対象に入ることを確かめる。
  - `.dev.vars.example` に `PLACES_SERVER_KEY=` の行を置く（値は空。`.gitignore` は既に `!.dev.vars.example`）。

**Checkpoint**: S-05 の前提が分かり、設定と型の土台がそろった

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: すべてのストーリーが使う、スキーマ・最初のマイグレーション・CI の検査・表示と座標の決まり・Google の呼び出し口・日時の形・合成データ

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Tests for Foundational（先に書き、失敗することを確かめる）

- [X] T008 [P] マイグレーションの検査のテストを書く `scripts/test/check-migrations.test.ts`（Node。FR-047・SC-007。contracts/checks-and-seed.md の「テスト」）。一時のディレクトリのスキーマとマイグレーションで、次を確かめる。
  - 正しいもので通る。
  - スキーマだけを変えると、項目 4 で失敗する。
  - `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true` を付けると、項目 1（と 4）で失敗する。
  - `DROP TABLE` だけで決まった文が無いと、項目 6 で失敗する。参照の検査だけ、または番号の記録の文だけでも失敗する。
  - 決まった文がそろえば通る。
  - `ON DELETE CASCADE` があると、項目 5 で失敗する。
- [X] T009 [P] 禁止の検査のテストを書く `scripts/test/check-forbidden.test.ts`（Node）。`scripts/check-forbidden.sh` を一時のディレクトリで動かし、次を確かめる。
  - 失敗するもの: `migrations/*.sql` の `ON DELETE CASCADE`・`ON DELETE SET NULL`、スキーマの `onDelete:`・`onUpdate:` の `NoAction` 以外、`$transaction`。
  - `NoAction` だけなら通る（contracts/checks-and-seed.md）。
- [X] T010 [P] デプロイの手順のテストを足す `test/node/wrangler-config.test.ts`。`scripts/deploy.sh` について、次を確かめる（contracts/checks-and-seed.md の「デプロイの後の参照の確かめ」）。
  - D1 のマイグレーションの後、`wrangler deploy` の前に、`PRAGMA foreign_key_check` を `--remote --json` で流す。
  - 結果に行があれば止まる。
- [X] T011 [P] 表示と座標の有効の決まりのテストを書く `test/izakaya-rules.test.ts`（FR-004・FR-030、research.md R-10）。
  - 一覧などに出す店: `hidden` と `place_id` の組み合わせ。
  - 座標が有効: 取得日時の 30 日の境目の前と後、取得日時が無いとき。
  - 座標を取り直す店: 20 日、前の問い合わせから1日。
  - 定数の値（30 日・20 日・1日・10 店）。
  - Prisma の `where` の形と、1行の判定の関数が同じ結果になること。
- [X] T012 [P] Google の店の情報の呼び出し口のテストを書く `test/google-places.test.ts`（workerd。FR-036、research.md R-08、contracts/location-refresh.md の「呼び出し口」）。
  - 送るもの: 送り先の URL、`X-Goog-Api-Key`・`X-Goog-FieldMask` の値、`languageCode=ja`、`locationRestriction` と `locationBias`、`pageSize`。
  - 状態コードから結果の種類（`not_found`・`quota`・`denied`・`invalid`・`timeout`・`other`）への対応。
  - 5秒の時間切れ。
  - 差し替えた `fetch` を `this` なしで呼ぶこと。
  - 結果に、キー・応答の本文・URL が入らないこと。
- [X] T013 [P] 日時の往復のテストを書く `test/db/datetime.test.ts`（research.md R-01）。
  - D1 に書く日時の形: `+00:00` 付きの ISO 8601、ミリ秒まで。マイクロ秒の入力はミリ秒に切り捨てる。
  - Prisma（`app/lib/db.server.ts` の入口）で書いた日時と、SQL で書いた日時が、互いに読めて同じ値になる。
  - 文字列の大小が時刻の前後と一致する。
- [X] T014 [P] 合成データのテストを書く `scripts/seed/test/synthetic.test.ts`（Node。FR-040・FR-041。contracts/checks-and-seed.md の「合成データが含むもの」）。
  - 合成データが、移行データの形（`scripts/migrate/lib/dataset.ts` の `Dataset`）に合う。
  - FR-040 の特徴の行がすべてある。
  - Google アカウントの ID が `synthetic-user-0001` の形、place_id が `synthetic-place-0001` の形。
  - メールアドレスの欄は `example.invalid` の形だけ（実在の人の値が無い）。

### Implementation for Foundational

- [X] T015 スキーマを書く `prisma/schema.prisma`（research.md R-01・S-01）。
  - 仮の `Tag` のモデルを消す。
  - 次のテーブルと列を、data-model.md のとおりに書く（型・NULL・既定・一意・索引・`@@map`・`@map`）。
    - `izakayas`: `izakayas.id`・`izakayas.name`・`izakayas.description`・`izakayas.sort_order`・`izakayas.hidden`・`izakayas.place_id`・`izakayas.sheet_place_id`・`izakayas.place_id_status`・`izakayas.lat`・`izakayas.lng`・`izakayas.location_fetched_at`・`izakayas.location_checked_at`・`izakayas.created_at`・`izakayas.updated_at`
    - `tags`: `tags.id`・`tags.name`・`tags.sort_order`・`tags.created_at`・`tags.updated_at`
    - `izakaya_tags`: `izakaya_tags.izakaya_id`・`izakaya_tags.tag_id`
    - `users`: `users.id`・`users.name`・`users.google_sub`・`users.created_at`・`users.updated_at`
    - `plans`: `plans.id`・`plans.user_id`・`plans.name`・`plans.is_public`・`plans.description`・`plans.created_at`・`plans.updated_at`
    - `plan_items`: `plan_items.id`・`plan_items.plan_id`・`plan_items.izakaya_id`・`plan_items.position`・`plan_items.created_at`・`plan_items.updated_at`
    - `favorites`: `favorites.id`・`favorites.user_id`・`favorites.izakaya_id`・`favorites.created_at`
    - `db_meta`: `db_meta.key`・`db_meta.value`
  - 関係は、すべて `onDelete: NoAction, onUpdate: NoAction`。
  - `pnpm exec prisma generate` が通ることを確かめる。
- [X] T016 最初のマイグレーションを作る `migrations/0001_init.sql`（research.md R-02）。
  - `pnpm exec prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script -o migrations/0001_init.sql` で作る。
  - 確かめること:
    - 出力に `CREATE TABLE` がある。
    - `REFERENCES` がすべて `ON DELETE NO ACTION ON UPDATE NO ACTION`。
    - `AUTOINCREMENT` がある。
  - `pnpm exec wrangler d1 migrations apply DB --local` で当たることを確かめる。
- [X] T017 マイグレーションの検査を作る `scripts/check-migrations.ts`（research.md R-03・R-04、contracts/checks-and-seed.md の項目 1〜6）。
  - R-04 の決まった文は、このファイルに1つの定数として置く。
  - 実装で分かったこと: workerd のテスト（T062）も同じ定数を読み込めるように、外の部品を読み込まない `scripts/lib/redefine-guard.ts` に置き、このファイルはそれを読み込む（research.md R-04）。
  - 一時の DB は OS の一時のディレクトリに作り、終わったら消す。
  - T008 が通ることを確かめる。
- [X] T018 [P] 禁止の検査に足す `scripts/check-forbidden.sh`（T009 が通ること）。
  - `migrations/*.sql` の `ON DELETE CASCADE`・`ON DELETE SET NULL`。
  - スキーマの `onDelete:`・`onUpdate:` の `NoAction` 以外。
  - 実装で分かったこと: 今の検査は、`app`・`workers`・`scripts`・`test` のどれかが無いと、`$transaction` が見つかっても通っていた（grep が「無いディレクトリ」で終了コード 2 を返し、パイプの結果が偽になるため）。あるディレクトリだけを渡すように直した（T009 で見つけた）。
- [X] T019 CI を新しい検査に替える。
  - `.github/workflows/ci.yml` の `scripts/check-migrations.sh` の行を `node scripts/check-migrations.ts` にする（`prisma generate` の後）。
  - `scripts/check-migrations.sh` を消す。
  - ほかに `check-migrations.sh` を指すところ（CLAUDE.md など）は T067 で直す。
- [X] T020 [P] `scripts/deploy.sh` に、マイグレーションの後の参照の確かめを足す（T010 が通ること）。
  - 結果に行があれば、テーブルの名前と行の番号だけを出して止まる。
- [X] T021 [P] 表示と座標の有効の決まりを書く `app/lib/izakaya-rules.ts`（research.md R-10、T011 が通ること）。
  - 対象の列: data-model.md の `izakayas.hidden`・`izakayas.place_id`・`izakayas.location_fetched_at`・`izakayas.location_checked_at`。
  - 定数（30 日・20 日・1日・10 店）は、ここの1か所にだけ置く。
- [X] T022 [P] Google の店の情報の呼び出し口を書く `app/lib/google-places.ts`（`searchText` と `getPlace`。research.md R-08、T012 が通ること）。
  - 外の部品を読み込まない。
  - 受け取った `fetch` は、変数に取り出してから呼ぶ。
- [X] T023 [P] 日時の形の関数と、Prisma の入口を書く（T013 が通ること）。
  - `app/lib/db-datetime.ts`: D1 に書く日時の形にする関数。取り込み・合成データ・定期の処理が使う。research.md R-01。
  - `app/lib/db.server.ts`: 要求ごとに `PrismaClient` と `PrismaD1` を作る入口。F3〜F6 が使う。research.md R-14。
- [X] T024 [P] 合成データを書く `scripts/seed/synthetic.ts`（FR-040・FR-041、contracts/checks-and-seed.md。T014 が通ること）。
  - 中身: 移行データと同じ形の固定のデータと、合成データ専用の値（place_id・座標の取得日時の決め方・非表示）。
  - 座標の取得日時は、入れる時刻から決める（新しい・20 日を過ぎた・30 日を過ぎた）。
- [X] T025 マイグレーションを途中の版まで当てる道具を書く `test/helpers/migrate-to.ts`（research.md R-04、contracts/checks-and-seed.md の最後の節）。
  - `migrateTo(db, n)` と `migrateRest(db)` を作り、`MIGRATION_TEST_DB` に使う。
  - 道具のテストは US5 の T062 で書く。
- [X] T026 Foundational の区切りの検査を流す。
  - `node scripts/check-migrations.ts`・`pnpm check:forbidden`・`pnpm typecheck`・`pnpm test`・`pnpm build`。
  - コミットして push する。

**Checkpoint**: スキーマ・マイグレーション・検査・決まり・呼び出し口・合成データがそろい、ストーリーを始められる

---

## Phase 3: User Story 1 - 旧サイトのデータを、番号を変えずに新しい DB に移す (Priority: P1) 🎯 MVP

**Goal**: 移行データを、旧番号のまま、1つのまとまりで、何度流しても同じ結果になるように D1 に取り込み、移行データのレポートと突き合わせる（`pnpm migrate:import <対象> --data`）

**Independent Test**: 合成の移行データを手元の D1 に取り込み、件数・関連・並び順・番号がレポートと一致することを確かめる。もう一度取り込み、何も変わらないことを確かめる（quickstart.md の 3）

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [X] T027 [P] [US1] 移行データのレポートのテストを足す `scripts/migrate/test/dataset.test.ts`（research.md S-04）。
  - レポートの中身: 旧 DB の件数、移さなかった行（理由ごとの数）、テーブルごとの新しい番号の振り始め。
  - 件数と番号だけで、名前などの値を含まない。
- [X] T028 [P] [US1] 取り込みの SQL のテストを書く `scripts/migrate/test/import-sql.test.ts`（Node。research.md R-05、contracts/migrate-import.md の「テスト」）。
  - 文の順（R-05 の 1〜7）と、1行1文。
  - 文字列のエスケープ（`'`・改行・`;`・`--`・絵文字）。NUL の文字で止まる。数は整数だけ。
  - メールアドレスが、どの文にも無い。
  - `--data` の検査の列（`ids_collide_with_new_rows`・`deleted_rows_would_revive`・`db_has_rows_without_marker`・`db_is_synthetic`）。
  - 番号の記録を上げる文が、行を入れる文より前にあり、記録の行が無いときは `INSERT` になる。
  - 旧番号の行の更新が、`updated_at` の条件つきになる。
  - 店の `SET` に、座標・place_id・`sheet_place_id`・非表示・既にある表示順が無い。
  - `--rehearse-failure` で、最後に2つの文（番号の記録を同じ値で書き直す文と、わざと失敗する文）が足される。
- [X] T029 [P] [US1] 書く前の確かめのテストを書く `scripts/migrate/test/import-validate.test.ts`（Node。research.md R-06。US1 の 6）。
  - 確かめるもの: 移行データとレポートの形、必須の値、親の無い行、組の重複、旧番号の重複。
  - 外れたら、テーブルの名前・行の番号・理由だけを出して止まる。値は出さない。
- [X] T030 [P] [US1] wrangler を起こす部分のテストを書く `scripts/migrate/test/wrangler.test.ts`（Node。research.md R-07）。
  - 起こし方: 起こすコマンドが `process.execPath`（Node 自身）で、最初の引数が wrangler の JS の入口（`wrangler/package.json` の `bin.wrangler`）であること。shell を使わないこと（Windows の PowerShell でも同じに動くため）。
  - 引数: `local` は `--local --persist-to .migration/local-d1`、staging と production は `--env <対象> --remote`。
  - 子のプロセスにだけ渡す環境変数: `WRANGLER_LOG_PATH=.migration/logs`、`WRANGLER_SEND_METRICS=false`、トークンとアカウント ID。
  - 出力は `.migration/logs/` に残し、画面に出さない。
  - 出力から理由を取り出す: `CHECK` の列の名前、`UNIQUE`、`FOREIGN KEY`、権限が無い、届かない。
- [X] T031 [P] [US1] 突き合わせのテストを書く `scripts/migrate/test/import-verify.test.ts`（Node。research.md R-06、FR-021）。
  - 読むだけの問い合わせの結果（番号と数）とレポートを比べ、テーブルごとに「一致・不一致」を出す。
  - 旧 DB の件数との差が、移さなかった行の数だけであることを示す。
  - 問い合わせが名前や紹介文を `SELECT` しない。
- [X] T032 [P] [US1] 道具の入口のテストを書く `scripts/migrate/test/import.test.ts`（Node。wrangler を差し替える。contracts/migrate-import.md）。
  - `--data`・`--places` の指定（無い・片方・両方）と、使い方の誤り（終了コード 2）。
  - staging と production では、対象の名前を打ち直させる。
  - `--check` の項目（contracts/migrate-import.md の「呼び方」）。
  - `--rehearse-failure` の流れ（理由がわざと入れた検査であることと、当てる前と同じ件数であることの確かめ）。
  - 失敗のときに、理由と当たった番号を出す。
  - 突き合わせの出力の形と、終了コード 0・1。
  - 成功の後に、`import-<対象>.sql` と `logs/` を消すか聞く（既定は消す）。
  - 画面に値が出ない（FR-022・FR-048）。
- [X] T033 [P] [US1] 取り込みの結合テストを書く `test/db/import.test.ts`（workerd。T024 の合成データから作った移行データの文を `batch()` で当てる。research.md R-13 の「取り込み」）。
  - US1 の受け入れシナリオ 1〜8。
  - SC-001〜SC-003・SC-009、FR-045。
  - 止まる条件: 同じ番号で作成日時が違う行、生き返り、印の無い DB に行がある。
  - 新しいサイトで変えた行を上書きしない。
  - 途中の失敗で何も残らない（最後に失敗する文を足す）。
  - 番号の記録を上げる文が、記録の行の無いテーブルでも働く。
  - メールアドレスが入らない。
  - 取り込みの文に、旧の店のリンク（旧 URL）と CID が無い（FR-006）。
  - 旧 DB のマイクロ秒がミリ秒になる。
  - T031 の問い合わせを同じ D1 に流すと「一致」になる。
  - （実装メモ 2026-12-06）移行データの型を、何も読み込まない `scripts/migrate/lib/dataset-types.ts` に分けた（`dataset.ts` は再公開する）。`legacy-export.ts` が Node の部品を使うため、workerd のテストの型チェックに入れられないから。`tsconfig.test.json` に `allowImportingTsExtensions` と、workerd から読む scripts/ のファイルを足した。

### Implementation for User Story 1

- [X] T034 [US1] 移行データのレポートを `.migration/dataset-report.json` にも書き出す（T027 が通ること。research.md S-04）。
  - 直すファイル: `scripts/migrate/build-dataset.ts` と `scripts/migrate/lib/dataset.ts`。
  - 「新しい番号の振り始め」は、旧番号の最大値と旧 DB のシーケンスの値の大きい方の次。
- [X] T035 [US1] 取り込みの SQL を作る関数の `--data` の部分と共通の部分を書く `scripts/migrate/lib/import-sql.ts`（research.md R-05 の 2・3・4・6・7。T028 が通ること）。
  - 書く列（data-model.md）:
    - `tags.name`・`tags.sort_order`・`tags.created_at`・`tags.updated_at`
    - `izakayas.name`・`izakayas.description`・`izakayas.created_at`・`izakayas.updated_at`。`izakayas.sort_order` は最初だけ旧番号。
    - `users.name`・`users.google_sub`（メールアドレスは書かない。C-018）
    - `plans.user_id`・`plans.name`・`plans.is_public`・`plans.description`
    - `plan_items.plan_id`・`plan_items.izakaya_id`・`plan_items.position`
    - `favorites.user_id`・`favorites.izakaya_id`・`favorites.created_at`
    - `izakaya_tags` の組
    - `db_meta.value`（`migration`）
  - 日時は `app/lib/db-datetime.ts` で書く。
  - 外の部品を読み込まない（workerd のテストからも読む）。
  - （実装メモ 2026-12-06）ぶつかりと生き返りの検査は、DB の印が `migration` のときだけ数える（印の無い DB に行があるとき・合成データの DB のときに、理由が1つに決まるように）。
  - （実装メモ 2026-12-06、T040 で分かったこと）wrangler は `--local` の `--file` で、ファイル全体から最初の `BEGIN TRANSACTION;` と `COMMIT;` を、文字列の中かどうかを見ずに消す（4.171 の `trimSqlQuery`）。値の中のこの並びは、最後の1文字の前で文字列を分けて `||` でつなぐ（テストを足した）。
- [X] T036 [P] [US1] 書く前の確かめの移行データの部分を書く `scripts/migrate/lib/import-validate.ts`（zod。T029 が通ること）。
- [X] T037 [P] [US1] wrangler を起こす部分を書く `scripts/migrate/lib/wrangler.ts`（T030 が通ること）。
  - wrangler の JS の入口は `createRequire(import.meta.url).resolve("wrangler/package.json")` から求め、`spawn(process.execPath, [入口, …引数], { shell: false })` で起こす（research.md R-07）。
- [X] T038 [US1] 突き合わせを書く `scripts/migrate/lib/import-verify.ts`（T031 が通ること）。
- [X] T039 [US1] 道具の入口を書く `scripts/migrate/import.ts`（contracts/migrate-import.md。T032 と T033 が通ること）。
  - `package.json` に `migrate:import` を足す。
  - トークンとアカウント ID の入力は、`scripts/legacy-db/lib/secret-prompt.ts` を使う。
  - `local` では、`.migration/local-d1` にマイグレーションも当てる。
  - （実装メモ 2026-12-06）中身は `scripts/migrate/lib/import-main.ts`（`runImport(argv, deps)`。画面・問い・秘密の入力・wrangler を差し替えられる）に置き、`scripts/migrate/import.ts` は渡すだけにした。`--places` は US2 まで「まだ使えない」で終了コード 2。
- [X] T040 [US1] 合成の移行データを書き出す道具を書き、取り込みを手元で試す（quickstart.md の 3）。
  - 道具: `scripts/seed/write-synthetic-dataset.ts`（T024 の合成データを、`dataset.json` と `dataset-report.json` の形で書き出す）。
  - 試すこと: `pnpm migrate:import local --data` を2回流し、2回とも「一致」になる。
  - 試した後に、`.migration/` の `dataset.json`・`dataset-report.json`・`local-d1/`・`logs/` を消す。
  - （結果 2026-12-06）合成の移行データで `pnpm migrate:import local --data` を2回流し、2回とも「すべて一致」。2回目の前後で全テーブルの中身が同じ。扱いの難しい文字列（`'`・`;`・`--`・改行・CRLF・絵文字・`/* */`・`\`・`BEGIN TRANSACTION; COMMIT;`・`?1`・`$1`）が元の値のまま入る（`BEGIN TRANSACTION` は上の T035 の直しの後）。空の D1 で `--rehearse-failure` がわざと入れた検査で止まり、件数が当てる前と同じ。`--check` で `pragma_foreign_key_check` を読める。複数の文の `--command --json` が文ごとの結果を返す（手元。遠隔は T23 の `--check` で確かめる）。試した後に `.migration/` のファイルを消した。
  - 合成データのレポートを作る `syntheticDatasetReport()` を `scripts/seed/synthetic.ts` に足した（テストつき）。

**Checkpoint**: 合成の移行データで、取り込み・2回目・失敗・突き合わせが確かめられた（US1 だけで MVP）

---

## Phase 4: User Story 2 - 店に Google の店の ID（place_id）を付ける (Priority: P1)

**Goal**: `pnpm migrate:places` で店の確認のテーブルを作り、Nao が直したテーブルを `pnpm migrate:import <対象> --places` で取り込む（place_id・非表示・新しい店）

**Independent Test**: Google への通信を差し替えたテストで、確定・要確認（理由ごと）・取得の失敗に振り分けられることと、テーブルの取り込み（入れ替え・新しい店・テーブルに無くなった店・定期の処理が ID を置き換えた後の取り込み直し）を確かめる

**前提**: T003 で `cid=` の有無が分かっていること（無ければ、Nao の返事と plan の直しが済んでいること）

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [X] T041 [P] [US2] 店の確認のテーブルの読み書きのテストを書く `scripts/migrate/test/places-table.test.ts`（Node。contracts/izakaya-places-table.md の「テーブルの形」と「テスト」）。
  - BOM 付きの UTF-8 と CRLF。UTF-8 でなければ止まる。
  - 列の順が変わっても読める。知らない列は無視する。Nao の書いたところを残す。
  - `.bak` を残す。
  - Excel で開いたまま（書けない）のとき、何も変えずに「閉じてください」と出して止まる。
  - Excel が崩した数字の欄（`1.23457E+19` など）があっても読まない。
- [X] T042 [P] [US2] 照合と振り分けのテストを書く `scripts/migrate/test/places-match.test.ts`（Node。`fetch` を差し替える。research.md S-05）。
  - 振り分け: 確定・候補なし・CID が一致しない・一致が複数・取得の失敗・CID が無い・リンクから CID を取れない。
  - 矩形で候補が無いときに、寄せる指定でもう1回探す。
  - 上限（`quota`）の後の行が「取得の失敗」になる。
  - キーの拒否（`denied`）で止まる。
  - 短縮リンクの転送先から CID を取る。転送先の URL は保存も表示もしない。
  - 候補のリンクの形（Google の Maps URLs）。
- [X] T043 [P] [US2] place_id の付与の道具の入口のテストを書く `scripts/migrate/test/places.test.ts`（Node。contracts/izakaya-places-table.md の「呼び方」と「道具の振る舞い」）。
  - キーを画面で聞く（表示しない・保存しない）。環境変数 `PLACES_SERVER_KEY` があればそれを使う。
  - 2回目に、確定と Nao の書いたところを探し直さない（FR-027）。
  - 移行データが無いときは、新しい店の行だけを探す。
  - 画面には件数だけを出す。
  - 出力に、Google の店名・住所・座標が無い（FR-026・SC-006）。
  - 終了コード 0・1・2。
- [X] T044 [P] [US2] 書く前の確かめのテストに、テーブルの部分を足す `scripts/migrate/test/import-validate.test.ts`（research.md R-06）。
  - 見出し。
  - `番号` が移行データにあるか（移行データがあるときだけ）。
  - `非表示` の値。
  - `place_id` の形（空・`なし`・Google の ID の文字だけ）。
  - テーブルの中の place_id の重複（US2 の 4）。
  - 新しい店の `店名` と `place_id`。
- [X] T045 [P] [US2] 取り込みの SQL のテストに、`--places` の部分を足す `scripts/migrate/test/import-sql.test.ts`（research.md R-05 の 1・2・5）。
  - 一時のテーブル（`_sheet`・`_sheet_new`・`_sheet_tags`）。
  - `--places` の検査の列（`db_not_migrated`・`shops_missing_for_table`・`new_shop_place_id_taken`・`place_id_taken_by_other_shop`・`unknown_tag_names`・`tag_name_not_unique`）。
  - 選び直した店を先に NULL にしてから書く順。
  - テーブルに無くなった店を非表示にする文。
- [X] T046 [P] [US2] テーブルの取り込みの結合テストを書く `test/db/places-import.test.ts`（workerd。research.md R-13 の「店の確認のテーブルの取り込み」）。
  - US2 の受け入れシナリオ 3・4・7・8。
  - place_id・非表示・「なし」・空の行。
  - 選び直した店の座標・取得日時・問い合わせ日時・確認の結果が消える。
  - 2つの店の place_id の入れ替えが通る。
  - 新しい店が、2回の取り込みで1件だけ。
  - 同じテーブルで2回続けて取り込むと、2回目で値が変わる行が 0 件（SC-002。新しい店の `updated_at` も変わらない）。
  - 定期の処理が place_id を置き換えた後に同じテーブルを取り込んでも、古い ID に戻らず、新しい店も増えない。
  - 新しい店の place_id を直すと、前の店が非表示になる。
  - place_id の重複で止まる。旧番号の店が無いと止まる。
  - 知らないタグの名前、同じ名前のタグが2つ、移行データが無いときのタグの名前の確かめ。
  - `--data --places` を1つのまとまりで当てられる。

### Implementation for User Story 2

- [X] T047 [P] [US2] 店の確認のテーブルの読み書きを書く `scripts/migrate/lib/places-table.ts`（`scripts/migrate/lib/csv.ts` を使う。T041 が通ること）。
  - （実装の記録）列の名前と取り込みに渡す形（`PlacesSheet`）は `scripts/migrate/lib/places-sheet.ts` に置いた（Node の部品を読まないので、workerd のテストからも読める。`tsconfig.test.json` に足した）。
- [X] T048 [US2] 照合と振り分けを書く `scripts/migrate/lib/places-match.ts`（T042 が通ること）。
  - 使うもの: `app/lib/google-places.ts` の `searchText`、`scripts/migrate/lib/google-maps-url.ts` の CID の取り出し。
  - 西成区とそのまわりの矩形は、このファイルに定数として置く。
  - 短縮リンクの転送先は、CID を取り出した後に捨てる。
  - `scripts/migrate/lib/google-maps-url.ts` のコメント（`googleMapsUri` に `cid=` が入ると言い切っている行）に、T003 で確かめた日と形（`https://maps.google.com/?cid=<10 進>&g_mp=…`）を書き足す。
  - （実装の記録）店のリンクは、Google の場所（`maps.app.goo.gl`・`goo.gl`・`*.google.com`・`*.google.co.jp`）だけを、`redirect: "manual"` と Location のヘッダーで 5 回までたどる。リンクを読めない（届かない・時間切れ）ときは、店名で探さずに「取得の失敗」。たどっても CID が無いときは、店名で探して候補を並べ、「リンクから CID を取れない」にする。
- [X] T049 [US2] place_id の付与の道具の入口を書く `scripts/migrate/places.ts`（T043 が通ること）。
  - `package.json` に `migrate:places` を足す。
  - キーの入力は `scripts/legacy-db/lib/secret-prompt.ts` を使う。
  - （実装の記録）`scripts/migrate/places.ts` は薄い入口で、中身は `scripts/migrate/lib/places-main.ts`（画面・キーの入力・`fetch`・書けるかの確かめを差し替えてテストする）。Google に問い合わせる前に、テーブルを書けるか（Excel で開いたままでないか）を確かめる。
- [X] T050 [US2] 書く前の確かめに、テーブルの部分を足す `scripts/migrate/lib/import-validate.ts`（T044 が通ること）。
  - （実装の記録）取り込む行が1つも無いテーブル（メモだけの行は数えない）は「行が無い」で止める。
- [X] T051 [US2] 取り込みの SQL に、`--places` の部分を足す `scripts/migrate/lib/import-sql.ts`（research.md R-05 の 1・2・5。T045 と T046 が通ること）。
  - 旧番号の店に書く列（data-model.md）:
    - 全部の行: `izakayas.hidden`。
    - 選び直した行だけ: `izakayas.place_id`・`izakayas.sheet_place_id`。同じ文で、`izakayas.lat`・`izakayas.lng`・`izakayas.location_fetched_at`・`izakayas.location_checked_at`・`izakayas.place_id_status` を NULL にする。
    - `izakayas.updated_at` は変えない。
  - 新しい店:
    - `izakayas.sheet_place_id` をキーにして、`izakayas.name`・`izakayas.description`・`izakayas.hidden` を書く。
    - 足すときは、`izakayas.place_id`・`izakayas.sort_order`（今の最大値の続き）・`izakayas.created_at` も書く。
    - `izakayas.updated_at` は、足すときと、`izakayas.name`・`izakayas.description`・`izakayas.hidden` のどれかが変わったときだけ取り込みの時刻にする（data-model.md。2回目で値を変えない。SC-002）。
    - `izakaya_tags` の組を、テーブルのとおりにそろえる。
  - テーブルに無くなった店: `izakayas.hidden` を 1 にする。
  - （実装の記録）`--places` の検査は、`_import_guard` の行を入れた後（`--data` と一緒なら移行データの行を入れた後）に `UPDATE` で数える。空の DB に `--data --places` を1つのまとまりで当てられる（research.md R-05 の実装の記録）。新しい店の行に当たる DB の店は「番号がテーブルに無く、`izakayas.sheet_place_id` がその行の place_id の店」。
- [X] T052 [US2] 突き合わせに、テーブルの部分を足す `scripts/migrate/lib/import-verify.ts`（research.md R-06）。
  - 比べるもの: place_id を決めた店と非表示の数、新しい店の数、店の件数（移行データと新しい店の和）。
  - 出すもの: テーブルに無くなって非表示にした店の番号、place_id の確認で問題のある店（`izakayas.place_id_status`）の数と番号。
  - T032 と T046 を通し直す。
  - （実装の記録）突き合わせは `izakayas.sheet_place_id` と「`izakayas.place_id` が空かどうか」だけを読む。止まったときの調べ（`PLACES_DIAGNOSE_QUERIES`）は place_id とタグの名前を読むが、画面にはテーブルの行の番号と店の番号だけを出す（research.md R-07 の実装の記録）。
  - （実装の記録）`scripts/migrate/lib/import-main.ts` を、`--data` と `--places` のどちらか、または両方を扱う形にした（`--places` だけのときは移行データを読まない。S-02）。止まる理由に `tag_name_not_unique` を足した（contracts/migrate-import.md）。

**Checkpoint**: 店の確認のテーブルを作り、直して、取り込めるようになった（US1 と一緒に `--data --places` で当てられる）

---

## Phase 5: User Story 3 - 店の座標を、Google の規約どおりに保つ (Priority: P1)

**Goal**: 毎時の Cron で、1回 10 店まで座標を取り直し、30 日を過ぎた座標を消し、同じ問い合わせで place_id の変わりを確かめる

**Independent Test**: 日時と `fetch` を差し替えた結合テストで、期限の前・後、座標の無い店、place_id の無い店が、それぞれ取り直される・消される・そのままになることを確かめる

### Tests for User Story 3（先に書き、失敗することを確かめる）

- [X] T053 [P] [US3] 定期の処理の結合テストを書く `test/location-refresh.test.ts`（workerd。research.md R-13 の「定期の処理」、contracts/location-refresh.md の「テスト」）。
  - US3 の受け入れシナリオ 1〜8。SC-005。
  - 上限（11 店の対象で 10 店だけ）と並び順。1日に2回問い合わせない。
  - `not_found`・`quota`・`denied`・時間切れ。
  - place_id の置き換えと、ぶつかり（ほかの店の `place_id` とも `sheet_place_id` とも）。
  - `place_id_status` の値。`sheet_place_id` を変えない。
  - 1つの店の書き込みが失敗しても、ほかの店の結果が残る。
  - 処理の後、どの店も `izakayas.lat`・`izakayas.lng`・`izakayas.location_fetched_at` が「3つとも有る」か「3つとも無い」（FR-005。research.md R-01）。
  - ログ（1回に1行）に、座標・店名・place_id・キー・Google の応答の本文が無い。キーが無いときも同じ（FR-035・FR-048・SC-004）。
  - キーが無いとき（30 日を過ぎた座標だけを消し、`keyMissing` のログ）。
  - ログの項目（contracts/location-refresh.md の「ログ」）と、座標・店名・place_id・キーが無いこと（FR-035・FR-048）。
  - D1 への問い合わせが 12 以内（R-11）。
  - （実装の記録）書き込みの失敗は、テストの中だけで作るトリガー（店 2 の問い合わせ日時の更新を止める）で起こす。D1 に当てる文の数は、`prepare` を包んだものに数えさせる（`batch()` を使うと止まる）。
- [X] T054 [P] [US3] 設定の約束のテストを足す `test/node/wrangler-config.test.ts`（research.md R-09）。
  - `triggers.crons` が、`env.staging` と `env.production` だけに `23 * * * *` である。
  - 最上位と `env.e2e` には無い。

### Implementation for User Story 3

- [X] T055 [US3] 定期の処理を書く `workers/location-refresh.ts`（`refreshLocations({ db, apiKey, now, fetch })`。contracts/location-refresh.md の「1回の処理」。T053 が通ること）。
  - 書く列（data-model.md）: `izakayas.lat`・`izakayas.lng`・`izakayas.location_fetched_at`・`izakayas.location_checked_at`・`izakayas.place_id_status`、条件つきで `izakayas.place_id`。
  - `izakayas.sheet_place_id` は変えない。
  - D1 は `env.DB` を直接使う（Prisma を使わない）。
  - 定数と対象の決まりは `app/lib/izakaya-rules.ts`、日時は `app/lib/db-datetime.ts`、Google は `app/lib/google-places.ts` を使う。
  - （実装の記録）Google の答えに座標が無いときは、時間切れと同じく問い合わせ日時だけを書く（座標と取得日時を片方だけ書かない）。どの文も `WHERE "id" = ? AND "place_id" = ?` で、選んだときの place_id のままの店だけに当たる（その間に取り込みが選び直した店に、前の店の座標を書かない）。置き換えたか `conflict` かは、同じ文の `RETURNING "place_id_status"` で知る（D1 に当てる文を増やさない）。ログの番号は小さい順。
  - （実装の記録）取り直しと問い合わせの間隔の境目の日時は、`app/lib/izakaya-rules.ts` の `locationRefreshCutoff`・`locationRecheckCutoff` として出した（`needsLocationRefresh` と `locationRefreshWhere` も同じ関数を使う）。
- [X] T056 [US3] Worker の入口に `scheduled` を足す `workers/app.ts`（research.md R-09）。
  - `env.PLACES_SERVER_KEY` と今の時刻を渡す。
  - （実装の記録）キーは `placesServerKey(env)`（`workers/location-refresh.ts`）で、空でない文字列のときだけ使う。2026-12-06 に `pnpm dev` で `/cdn-cgi/local/scheduled`（と `/cdn-cgi/handler/scheduled`）を呼び、キーが無いときの1行のログが出ることを確かめた。
- [X] T057 [US3] `wrangler.jsonc` の `env.staging` と `env.production` に、`triggers.crons`（`"23 * * * *"`）を足す（T054 が通ること）。
  - `pnpm cf-typegen` で型を作り直す。
  - （実装の記録）`pnpm cf-typegen` を流した。生成される型は変わらない（Cron は型に現れない）。

**Checkpoint**: 定期の処理が、テストの上で取り直し・消去・確認・ログを満たす

---

## Phase 6: User Story 4 - 合成データで開発とテストをする (Priority: P2)

**Goal**: `pnpm db:seed`・`pnpm db:reset` で、手元の D1 にだけ合成データを入れる。2回入れても同じにする

**Independent Test**: 空の手元の D1 に合成データを入れ、FR-040 の特徴がそろい、2回目で変わらないことを確かめる

**前提**: US1 の `scripts/migrate/lib/import-sql.ts`（T035）を使う

### Tests for User Story 4（先に書き、失敗することを確かめる）

- [X] T058 [P] [US4] 合成データの結合テストを書く `test/db/seed.test.ts`（workerd。contracts/checks-and-seed.md の「テスト」）。
  - US4 の受け入れシナリオ 1〜3。SC-008。
  - 2回で同じ。座標の日時は2回目で変えない。
  - 合成の行を消したり変えたりしても戻る。
  - `migration` の印の DB と、印が無く行がある DB で止まる。
  - 合成データのどの店も、`izakayas.lat`・`izakayas.lng`・`izakayas.location_fetched_at` が「3つとも有る」か「3つとも無い」（FR-005。research.md R-01）。
  - （実装の記録）文は `scripts/seed/seed-sql.ts` の `buildSeedStatements(now)`（`pnpm db:seed` が書くファイルと同じ）。15 日後に入れると、古さの区分が変わった店（20 日を過ぎた店）だけ取得日時を入れ直すことも確かめる。仮の実装（合成データ専用の値を書かない）で、特徴・元に戻る・区分の3つのテストが落ちることを確かめた。
- [X] T059 [P] [US4] 合成データのコマンドのテストを書く `scripts/seed/test/seed.test.ts`（Node。US4 の 4）。
  - `--remote` を作らない。
  - `CLOUDFLARE_ENV` が `staging`・`production` なら止まる。
  - `db:reset` が消すのは、最上位（`nishinari-next-local`）の手元の D1 だけ。
  - （実装の記録）部品は `scripts/seed/lib/local-d1.ts`。コマンドを一時のディレクトリで起こし、引数と `CLOUDFLARE_ENV` で wrangler を起こす前に止まり、何も作らないことを確かめる。手元の D1 のファイルの名前（miniflare と同じ計算）と、消すのがそのファイルと `-wal`・`-shm` だけであることも確かめる。

### Implementation for User Story 4

- [X] T060 [US4] 取り込みの SQL に、合成データの扱いを足す `scripts/migrate/lib/import-sql.ts`（research.md S-07、R-05）。
  - `db_meta.value` は `synthetic`。
  - 生き返りとぶつかりの検査を外す。
  - 合成データ専用の値を書く: `izakayas.place_id`・`izakayas.hidden`・`izakayas.lat`・`izakayas.lng`・`izakayas.location_fetched_at`（data-model.md）。
  - （実装の記録）`ImportInput.synthetic`（`SyntheticShop`）。place_id をいったん NULL にしてから書き、`izakayas.sheet_place_id` も同じ値にし、`izakayas.place_id_status`・`izakayas.location_checked_at` を消す。座標は、緯度・経度が同じで取得日時が同じ古さの区分なら書かない（2回目で変えない）。合成データは店の表示順（`izakayas.sort_order`）も元に戻す。単体のテストは `scripts/migrate/test/import-sql.test.ts`。
- [X] T061 [US4] 合成データのコマンドを書く（T058 と T059 が通ること）。
  - `scripts/seed/seed.ts`（`pnpm db:seed`）: `.wrangler/tmp/seed.sql` に書いて、`wrangler d1 execute DB --local --file` で当てる。
  - `scripts/seed/reset.ts`（`pnpm db:reset`）: Node で書く（PowerShell でも動く）。
  - `package.json` に `db:seed` と `db:reset` を足す。
  - （実装の記録）wrangler を起こす部分は `scripts/seed/lib/run.ts`（Node 自身で wrangler の入口を起こす。shell を使わない）。子のプロセスから `CLOUDFLARE_ENV` とトークンを外し、いつも最上位の手元の D1 に書く。2026-12-06 に作業環境で `pnpm db:reset` → `pnpm db:seed`（2回目）を流し、件数と印、移行データの印の DB で止まることを確かめた。

**Checkpoint**: 手元の D1 に合成データを入れ直せる（F3〜F6 の E2E と撮影の土台）

---

## Phase 7: User Story 5 - 後の機能でスキーマを変えても、データが消えない (Priority: P2)

**Goal**: マイグレーションを当てても行と参照と番号の記録が変わらないこと、作り直しの決まった文が働くこと、親を消すときに子から1つのまとまりで消えることを確かめる

**Independent Test**: 検査が3つの場合で失敗すること（Phase 2 の T008・T017）と、合成データを入れた D1 にマイグレーションを当てても行の数と参照が変わらないことを確かめる

**注記**: US5 の受け入れシナリオ 1〜3（検査が失敗すること）は、Phase 2 の T008・T017 で満たす。ここでは 4・5 を扱う。

### Tests for User Story 5（先に書き、失敗することを確かめる）

- [X] T062 [P] [US5] マイグレーションの結合テストを書く `test/db/migrations.test.ts`（workerd。FR-046、research.md R-04・R-13 の「マイグレーション」）。
  - 合成データを入れた D1 に、すべてのマイグレーションを当てた後の件数と `foreign_key_check`。
  - `test/helpers/migrate-to.ts` で、決まった文を付けた試しの作り直し（テストの中だけの SQL）を当てる。行の数・子の行が指す親・番号の記録（消した番号を使わない）が保たれる。
  - 決まった文が無いと、番号の記録が戻る。参照の壊れがあると、決まった文で失敗する。
  - （実装の記録）試しの作り直しは、旅程表のテーブルを DB の今の定義（`sqlite_master`）から作り直す SQL（Prisma が作るのと同じ形）。決まった文は `scripts/lib/redefine-guard.ts` の定数を使う。Phase 2 で作った決まった文と道具で、書いたときから通った（F2 では作り直しのマイグレーションを足さないため）。
- [X] T063 [P] [US5] 旅程表の削除のテストを書く `test/db/plan-deletion.test.ts`（workerd。FR-044・SC-003、data-model.md の「関係（参照）」）。
  - 旅程表の店から旅程表の順に、1つのまとまりで消える。
  - 途中の失敗で何も残らない。
  - 持ち主でないユーザーの番号では、旅程表の店も旅程表も1件も消えない。
  - 注: 関数はユーザーの番号を必ず受け取るので、未ログインの場合はこの関数では起きない。未ログインで消せないことは、F5 の画面のテストで確かめる（憲法 VI）。
  - （実装の記録）途中の失敗は、テストの中だけのトリガー（旅程表 1 の削除を止める）で起こす。子の文に持ち主の条件が無い版で、持ち主でない番号のテストが落ちることを確かめた。

### Implementation for User Story 5

- [X] T064 [US5] 旅程表の削除を書く `app/lib/plan-deletion.server.ts`（`deletePlan(db, { planId, userId })`。T063 が通ること）。
  - 2つの文を1つの `batch()` で流す。
  - 両方の文に、持ち主の条件（data-model.md の `plans.user_id`）を付ける。
  - 旅程表の店の文は `plan_items.plan_id IN (SELECT id FROM plans WHERE id = ? AND user_id = ?)`。
  - （実装の記録）返す値は `{ deleted: boolean }`（旅程表の文が1行消したか）。番号が整数でなければ、文を流さずに止める。

**Checkpoint**: 後の機能がスキーマを変えるときの手順とテストの道具がそろった

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: 文書・全体の見直し・CI・記録

- [X] T065 [P] `docs/architecture.md` に、F2 で確かめた設計を写す（research.md R-16、FR-049）。
  - 「14. データ（D1）」を新しく作り、13 節の「スキーマ（F2）」を移す。
  - 書くもの:
    - テーブルと参照の動作
    - テーブルの作り直しの手順と決まった文
    - 番号の振り方
    - 日時の形
    - 行を変える処理は更新日時を今の時刻にする決まり
    - 利用者の操作で行を変える・消す文は、子の文にも持ち主の条件を付ける決まり
    - 座標の有効期限と表示の決まり
    - `place_id` と `sheet_place_id` の役割
    - 定期の処理
    - 取り込みの道具の場所
  - ほかの節も直す: 2 節（ディレクトリ構成）、8 節（定期の処理のログは件数・合否・店の番号）、9 節（Cron と secret）、11 節（CI のジョブ）、12 節（デプロイ: マイグレーションの後に参照の確かめ〈`PRAGMA foreign_key_check`〉で止まること。T020）。
  - 版を 0.3 にする。
  - 実装: 0.3（2026-12-06）。14 節「データ（D1）」を新しく作り（テーブルと参照・番号の振り方と日時の形・書く処理の決まり・マイグレーション・店の表示と座標の決まり・`place_id` と `sheet_place_id`・定期の処理・移行の道具と合成データ）、13 節からスキーマを外した。2・8・9・11・12 節も直した。
- [X] T066 [P] `scripts/migrate/README.md` を書き直す（research.md S-02・S-03・S-08）。
  - 流れ: 書き出し → 移行データ → place_id → 取り込み。
  - T23 の API トークン（D1 の編集だけ・期限つき）の作り方。
  - PowerShell の手順。保存したら Excel を閉じること。
  - `dataset-report.json` は P7 まで残してよい。
  - 片付け。
  - 実装: テイクアウトとの突き合わせ（`match-takeout.ts`）の説明を外し、`pnpm migrate:local`（引数なし）・`pnpm migrate:places`・`pnpm migrate:import` の順に書き直した。トークンの作り方（D1 の編集だけ・期限つき）、テーブルを Excel で直す手順、片付けのテーブル、うまくいかないときのテーブルを足した。
- [X] T067 [P] CLAUDE.md を直す（research.md R-04）。
  - 「D1 のマイグレーション」の節を、作り直しの決まった文の手順にする。
  - 「よく使うコマンド」に、`node scripts/check-migrations.ts`・`pnpm migrate:import`・`pnpm migrate:places`・`pnpm db:seed`・`pnpm db:reset` を足す。
  - `scripts/check-migrations.sh` を指す行を直す。
  - 実装: 「D1 のマイグレーション」を、決まった文（`scripts/lib/redefine-guard.ts` の `withRedefineGuard()`）・`node scripts/check-migrations.ts`・`test/helpers/migrate-to.ts` の手順にした。CLAUDE.md には `check-migrations.sh` を指す行が無かった（CI は T017 で直した）。
- [X] T068 値を出さないことと、現行との違いを見直す（FR-022・FR-026・FR-035・FR-039・FR-048、憲法 III・IV）。
  - 道具と Worker の画面とログの出力（`console.*` と書き出すファイル）を検索し、件数・番号・合否・理由だけであることを確かめる。
  - Google の応答から place_id 以外を保存していないことを確かめる。
  - 旧版の Places API (Legacy) と、現行の rake・geocoder・google_places・jbuilder を移植していないことを確かめる（FR-039、D-X04）。
  - `docs/deviations.md` に無い現行との違いを作っていないかを見直す。見つかったら、差分台帳に足して Nao に聞く。
  - 見直しの結果（2026-12-06）:
    - 道具の画面の出力（`console.*` と `print`）は、件数・番号・合否・理由・ファイルの場所だけ。例外の文（`ImportSqlError`・`PlacesTableError`・移行データの警告）も、テーブルの名前と番号と理由だけで、店名・メールアドレス・place_id の値を入れない。
    - 例外: 旧 DB への接続の失敗（`scripts/legacy-db/export.ts`）は、PostgreSQL の文をそのまま出す。DB のユーザー名やホスト名が入ることがあるので、README の「うまくいかないとき」に、Claude に貼る前に `***` に置き換えると書いた（行の値は入らない。P2 から変えていない）。
    - Worker のログは、要求のログ（F1）と定期の処理の1行（件数・店の番号・止まった理由・ミリ秒）だけ。D1 の例外の文は出さない。
    - Google に頼む項目は、Place Details が `id,location`、Text Search が `places.id,places.googleMapsUri` だけ。保存するのは place_id と座標（30 日まで）だけで、`googleMapsUri` と短縮リンクの転送先は照合に使って捨てる。店の確認のテーブルのリンクは、自前の店名と place_id・CID から作る。
    - Places API (Legacy)・rake・geocoder・google_places・jbuilder は無い（`maps/api/place`・`geocod`・`jbuilder` などで検索して 0 件）。
    - 店の表示と座標の決まり（place_id の無い店を出さない、30 日・20 日）は C-007・C-019 のとおり。台帳に無い違いは見つからなかった。
- [X] T069 quickstart.md の 1〜4 を流す。
  - 1: 検査の5つ。
  - 2: `pnpm db:reset`・`pnpm db:seed`。
  - 3: 合成の移行データで `pnpm migrate:import local --data`。
  - 4: `pnpm dev` と `/cdn-cgi/local/scheduled`。
  - 結果（件数と合否だけ）を PR の本文に書く。F2 は画面が無いので、撮影の代わりに、取り込みと件数の確認の結果を載せる（docs/plan.md 第2章）。
  - 実施（2026-12-06、作業環境の Node 22）:
    - 1: `check-migrations.ts` は6項目とも OK、`check:forbidden`・`typecheck`・`build` は成功、`test` は workerd 270・Node 353（ask-line の3件を足す前）がすべて通った。
    - 2: `db:reset`・`db:seed` とも成功（店 7・タグ 5・店とタグの組 7・ユーザー 3・旅程表 3・旅程表の店 5・お気に入り 2）。DB の印は synthetic、`PRAGMA foreign_key_check` は空。
    - 3: 合成の移行データで `migrate:import local --data` を2回。2回とも突き合わせはすべて一致。`--check`（違反 0・問題のある店 0）と `--rehearse-failure`（わざと入れた検査で止まり、件数は前と同じ）も通った。試した後に `.migration/` のファイルを消した。
    - 4: `pnpm dev` で `/cdn-cgi/local/scheduled` を呼ぶと、`keyMissing: true`・`cleared: 1` のログが1行出て、座標のある店が 5 から 4 になった。ログに座標・place_id は出ない。
    - 見つけて直したこと: quickstart の 3 の `write-synthetic-dataset.ts` の引数（`.migration` を渡すと使い方の表示で止まる。引数なしで `.migration/` に書く）。取り込みの道具の問い（対象の名前・消すか）が、入力が閉じると待ったままになり終了コード 13 で落ちた。`scripts/migrate/lib/ask-line.ts` で、閉じたら空の答え（Enter と同じ）を返すようにした（テスト `scripts/migrate/test/ask-line.test.ts` を先に書いた）。
- [X] T070 ROADMAP.md の F2 の行と、docs/STATUS.md を更新する。
  - STATUS.md: P4 の行、T13・T16・T17・T23・T24 の手順。マージの後は quickstart.md の 6 を指す。
  - ROADMAP の「状態」は、マージの PR で完了にする。
  - 実装: STATUS.md の P4 の行・「今すぐできる」・T23・T24 を直した（T16・T17 は既に quickstart.md の 6 を指していた）。ROADMAP の F2 の「終わったときに見せられるもの」に、マージの前の分を quickstart の 1〜4 で確かめたことを書いた（「状態」は作業中のまま）。quickstart.md の 6 の 3 の期待を、`--check` の実際の画面の形に合わせた。
- [X] T071 （CI）gh で CI の手動の実行を起こす（ワークフロー「CI」、このブランチ）。
  - 流したコミットと結果（check・e2e・legacy-sql）を PR の説明に書く。
  - 起こせなければ、Nao に Actions の画面での実行を頼む。
  - 実施: 2026-12-06 に gh で起こした（実行 47628963780、コミット e44ac9a）。check・e2e・legacy-sql の3つとも成功。結果は PR #13 の本文の9。

---

## Dependencies & Execution Order

### Phase Dependencies

- **T001〜T003**（T13 の残り）は、関門1の前に行ってよい。
- 関門1の残り（analyze とチェックリストの印）→ **Setup の T004〜T007** → **Foundational（Phase 2）** → ユーザーストーリー（Phase 3〜7）→ **Polish（Phase 8）**。
- Phase 2 の中:
  - テスト（T008〜T014）を、実装（T015〜T025）より前に書く。
  - T016（マイグレーション）は T015（スキーマ）の後。T017（検査）は T016 の後。T019 は T017 の後。
  - T013 の Prisma の部分は、T015 の `prisma generate` の後に通る。
- Phase 2 は Phase 1 に依存する: T005（`datasource.url`）、T006（`MIGRATION_TEST_DB`）、T007（型）。

### User Story Dependencies

- **US1（P1）**: Phase 2 の後に始められる。ほかのストーリーに依存しない。
- **US2（P1）**: T003 の結果と、US1 の `import-sql.ts`・`import-validate.ts`・`import-verify.ts`・`import.ts`（T035〜T039）に依存する（同じファイルに `--places` を足すため）。
- **US3（P1）**: Phase 2 の後に始められる。US1・US2 と独立（テストは自分で行を入れる）。
- **US4（P2）**: US1 の `import-sql.ts`（T035）に依存する。
- **US5（P2）**: Phase 2 の後に始められる。合成データ（T024）を使う。US1〜US4 と独立。

### Within Each User Story

- テスト（Node と workerd）を先に書いて、失敗を確かめる → 純粋な関数（SQL を作る関数・確かめ・照合）→ 道具の入口 → 手元で試す。
- 同じファイルを直すタスク（`import-sql.ts` の T035・T051・T060、`import-validate.ts` の T036・T050、`import-verify.ts` の T038・T052、`wrangler-config.test.ts` の T010・T054）は、並べずに順に行う。

### Parallel Opportunities

- Phase 1: T004〜T007 は別のファイルなので並べられる。
- Phase 2 のテスト: T008〜T014 はすべて並べられる。実装では T018・T020〜T024 を並べられる（T015〜T017 は順）。
- 各ストーリーのテストは並べられる。US1 は T027〜T033、US2 は T041〜T046、US3 は T053・T054、US4 は T058・T059、US5 は T062・T063。
- Phase 2 の後、US1・US3・US5 は並べられる（US2 と US4 は US1 の後）。

---

## Parallel Example: User Story 1

```text
# テストを同時に書く:
T027 scripts/migrate/test/dataset.test.ts
T028 scripts/migrate/test/import-sql.test.ts
T029 scripts/migrate/test/import-validate.test.ts
T030 scripts/migrate/test/wrangler.test.ts
T031 scripts/migrate/test/import-verify.test.ts
T032 scripts/migrate/test/import.test.ts
T033 test/db/import.test.ts

# 純粋な関数は別のファイル:
T036 scripts/migrate/lib/import-validate.ts
T037 scripts/migrate/lib/wrangler.ts
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. T001〜T003 で、T13 の残りを確かめる。
2. 関門1の残り（analyze、チェックリストの印）を済ませる。
3. Phase 1（Setup）と Phase 2（Foundational）を終える。
4. Phase 3（US1）を終え、合成の移行データで取り込みと2回目と突き合わせを確かめる。
5. ここで止めて見てもよい（F2 は1つの PR なので、マージは全部の後）。

### Incremental Delivery

1. Setup と Foundational → スキーマ・検査・決まり・呼び出し口。
2. US1 → 移行データの取り込み（MVP）。
3. US2 → 店の確認のテーブルと place_id。
4. US3 → 座標の定期の更新（US2 と並べてもよい）。
5. US4 → 合成データのコマンド。
6. US5 → マイグレーションと削除の安全の確かめ。
7. Polish → 文書・CI・関門2（`/speckit-converge`、サブエージェントのレビュー、Nao の承認）。

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- 各ストーリーは、単独で確かめられる
- テストは先に書き、失敗を確かめてから実装する（憲法 VI）
- Phase の区切りで検査を流し、コミットして push する
- （Nao）（CI）のタスクで止まり、頼むことを Nao に伝える
- マージの後の確認（staging）は quickstart.md の 6

---

## Phase 9: Convergence

- [X] T072 `scripts/migrate/README.md` に、本番（P7）の取り込みの流す順（`--check` → `--rehearse-failure` → 取り込み。対象の名前の打ち直し、トークンの作り直し、取り込みの前の移行データの作り直し）を書く per FR-023 (partial)
  - 実装: README の 3 に「流す順（本番。P7）」を足した（移行データの作り直し・テーブルの使い回し・トークンの作り直し・`--check` → `--rehearse-failure` → 取り込み・印の無い DB に行があるときの扱い・片付け）。2回目の converge で残りは 0 件（Converged）。

## Phase 10: 独立したコードのレビューへの対応（関門2）

2026-12-06 に、作っていないサブエージェントがコードをレビューした（HIGH 0、MEDIUM 1、LOW 7）。結果と対応は PR の本文に書く。テストを先に書き、失敗を確かめてから直す。

- [X] T073 テーブルに無い表示中の店があると、取り込みを止める（MEDIUM-1。一部だけのテーブルで、旧番号の店がまとめて非表示になり、突き合わせが「すべて一致」で終わった）: テスト `scripts/migrate/test/import-validate.test.ts`（`--data --places` で、移行データの店の行がテーブルに無い）・`scripts/migrate/test/import-sql.test.ts`（検査の列 `visible_shops_not_in_table` と `--hide-missing`）・`scripts/migrate/test/import.test.ts`（`--hide-missing` の引数、止まったときの店の番号と「すること」）・`test/db/places-import.test.ts`（一部のテーブルで止まって何も変わらない、`--hide-missing` で非表示、新しい店の選び直し）→ `scripts/migrate/lib/import-validate.ts`・`import-sql.ts`・`import-verify.ts`・`import-main.ts`、`contracts/migrate-import.md`・`contracts/izakaya-places-table.md`・`research.md` の S-05・`data-model.md` の izakayas、`scripts/migrate/README.md`、`quickstart.md` の 7
  - 済み（2026-12-06）: 検査の列 `visible_shops_not_in_table`（表示中で、テーブルの番号にも新しい店の place_id にも無い店の数）を足した。`--places --hide-missing` のときだけ外し、非表示にする。`--data --places` では、移行データの店の行がテーブルに無いと、SQL を作る前に止める（`checkDatasetShopsInTable`。番号は 20 件まで出す）。止まったときは店の番号と「すること」（`pnpm migrate:places` で行を戻す・非表示に 1 を書く・`--hide-missing`）を出す。古い `import-sql.ts` に戻すと、`test/db/places-import.test.ts` の新しいテストが3件失敗することを確かめた
- [X] T074 新しいサイトで変えた旅程表・旅程表の店（DB の `updated_at` が移行データより新しい行）を、`--data` の流し直しの突き合わせで不一致にしない（LOW-3。取り込みは正しく上書きしないのに、突き合わせが不一致で終了コード 1 になった）: テスト `scripts/migrate/test/import-verify.test.ts` → `scripts/migrate/lib/import-verify.ts`、`contracts/migrate-import.md`
  - 済み（2026-12-06）: 突き合わせで、旅程表と旅程表の店の `updated_at` も読み、DB のほうが新しい行は「新しいサイトで変えた行」として数え、不一致にしない（画面には「新しいサイトで変えた行 N。上書きしていない」と出す）
- [X] T075 staging・本番には、合成の移行データ（`scripts/seed/write-synthetic-dataset.ts` で書いたもの）を取り込まない（LOW-7）: テスト `scripts/migrate/test/import.test.ts` → `scripts/migrate/lib/import-validate.ts`・`import-main.ts`、`contracts/migrate-import.md`
  - 済み（2026-12-06）: ユーザーの Google の ID が `synthetic-` で始まる移行データは、staging・本番には取り込まず、終了コード 1 で止める（手元の D1 には取り込める）
- [X] T076 取り込みが失敗したときも、`.migration/import-<対象>.sql` と `logs/` に名前などの値が入っていて、使い終わったら消すことを画面に出す（LOW-6）: テスト `scripts/migrate/test/import.test.ts` → `scripts/migrate/lib/import-main.ts`
  - 済み（2026-12-06）: 失敗・突き合わせの不一致・練習のどれで終わっても、SQL のファイルと `.migration/logs/` に名前などの値が入っていて、使い終わったら消すことを画面に出す
- [X] T077 止まったときの「すること」を直す（LOW-4・LOW-5）: `new_shop_place_id_taken` は「テーブルの place_id は最初に選んだ ID のままにする」、テーブルから消した新しい店の place_id を旧番号の店に付けたいときは Claude に相談（`scripts/migrate/lib/import-main.ts`、`scripts/migrate/README.md` の「うまくいかないとき」、`contracts/migrate-import.md`）
  - 済み（2026-12-06）: `new_shop_place_id_taken` の「すること」に「place_id は最初に選んだ ID のままにする」を、`place_id_taken_by_other_shop` に「テーブルから消した新しい店の ID を旧番号の店に付けたいときは Claude に相談」を足した。README の「うまくいかないとき」に5行足した
- [X] T078 [P] 定期の処理が店を選んだ後に place_id が変わった店（取り込みが選び直した店）には、何も書かないことのテストを足す（LOW-1。`SAME_SHOP` の条件）: `test/location-refresh.test.ts`（条件を外すと失敗することを確かめる）
  - 済み（2026-12-06）: 問い合わせの間に place_id が変わる合成の場合を足した。`SAME_SHOP` から place_id の条件を外すと失敗することを確かめた
- [X] T079 [P] 取り込みの SQL のファイルを、本物の `wrangler d1 execute --local --file` に当て、引用符・`;`・`--`・`/* */`・改行（CRLF）・絵文字・`BEGIN TRANSACTION`・`COMMIT;` を含む値が、そのまま入ることのテストを足す（LOW-2）: `scripts/migrate/test/wrangler-file.test.ts`
  - 済み（2026-12-06）: 一時のディレクトリに D1 を作り、本物の wrangler でマイグレーション → `--data --places` の SQL のファイル → 読み戻し。改行の無い `BEGIN TRANSACTION;` と `COMMIT;` を入れたので、wrangler が消す並びを分けない書き方に戻すと「several transactions」で失敗することを確かめた（約 12 秒）
- [X] T080 （CI）gh で CI の手動の実行を起こし、流したコミットと結果を PR の説明に書く
  - 済み（2026-12-06）: 実行 47652666168（コミット 81ea892）。check・e2e・legacy-sql のすべてが成功。PR の説明の 9 に書いた
