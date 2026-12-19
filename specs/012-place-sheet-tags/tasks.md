---

description: "Task list for F12 店の確認のテーブルでタグと紹介文を直し、タグを足す"
---

# Tasks: 店の確認のテーブルでタグと紹介文を直し、タグを足す（F12）

**Input**: Design documents from `specs/012-place-sheet-tags/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-06、R-01〜R-15）, data-model.md, contracts/places-table.md・migrate-import.md, quickstart.md

**Tests**: 憲法 VI と FR-023 がテストを求めている。ドメインロジック（欄の読み・名前の決まり・紹介文のそろえ方・SQL の文の作り・写し・見込み・突き合わせ）の Node の単体テストと、workerd のローカルの D1 の結合テスト（`batch()` の巻き戻し・2回流して変わらないこと）を、実装の前に書き、失敗することを確かめる。画面が無いので E2E は無い。データは合成だけ。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - **済み**:
>   - spec（2026-12-19。Nao が specify の前に形を決めた〈「1ですすめよう」「izakaya_tagsも追加必要なので、その想定で整理」「お願い！」〉ので clarify は無い）。
>   - plan・research・data-model・contracts・quickstart、`checklists/review.md`（16 項目）、この tasks（2026-12-19）。
>   - `/speckit-analyze`（2026-12-19）: CRITICAL 0。見つけた HIGH 1・MEDIUM 1・LOW 3 を直した（この文書の最後）。FR-001〜FR-024 と SC-001〜SC-005 のすべてに、対応するタスクがある（SC-006 はマージの後の T045・T046）。
> - **まだ**:
>   - 設計に関わっていないサブエージェントの独立したレビューを反映すること。
>   - Nao が plan の S-01〜S-06 を決める・承認すること。答えに関わるタスクは、答えに合わせて直してから始める: S-01（T024・T026・T027）、S-02（T019・T023）、S-03（T033〜T037）、S-04（T031）、S-05（T016）、S-06（T015・T020）。
>   - Nao が `checklists/review.md` の全項目に印を付けること。
>
> **共通の決まり**
>
> - CLAUDE.md と憲法を守る。本文とコメントは日本語で書き、「表」と言わず「テーブル」と言う。合成データだけを使う（実データの形〈place_id・API キー・メールアドレス。CLAUDE.md の「Opus が確かめること」の検査の形〉をテストにも文書にも入れない）。
> - 依存を足さない。DB のスキーマとマイグレーションを変えない。Worker のコード（`app/`）は変えない（`app/lib/auth/name-rules.ts` の `countGraphemes` と `app/lib/db-datetime.ts` を読むだけ）。
> - 画面に出すのは数・行の番号・店の番号・合否・理由だけ。テストに、合成の店名・紹介文・タグの名前が出力に無いことを確かめる行を入れる。
> - F2 の今のテスト（`scripts/migrate/test/`・`test/db/places-import.test.ts`・`test/db/import.test.ts`・`test/db/seed.test.ts`）は、直さずに通ること（FR-022）。F2 の振る舞いを変えるテストの直しが要るときは、止めて報告する。
> - 「（Nao）」「（CI）」のタスクはサブエージェントに渡さない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- 道具: `scripts/migrate/lib/`。CLI: `scripts/migrate/places.ts`・`import.ts`（変えない見込み）。
- Node のテスト: `scripts/migrate/test/`（`pnpm test:scripts`）。workerd のテスト: `test/db/places-import.test.ts`（`pnpm test`）。

---

## Phase 1: Setup (Shared Infrastructure)

- [ ] T001 ブランチ `feat/f12-place-sheet-tags` を main に合わせ、`pnpm install`・`pnpm typecheck`・`pnpm test` が今の状態で通ることを確かめる（依存は足さない）

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: どのストーリーも使う部品（CSV のテーブルの共通の読み、`tags.csv` の読み、取り込みに渡す形、紹介文のそろえ方、入力の行の数）。

### テスト（先に書いて失敗を確かめる）

- [ ] T002 [P] `scripts/migrate/test/places-table.test.ts` に足す: 見出しの一覧を受け取る共通の読みで、`tags.csv`（`data-model.md` の 1.2 `tags.csv.名前`）を BOM・CRLF で読めること、UTF-8 でないと止まること、見出し `名前` が無いと止まること、メモの列を読まないこと、空の行を読み飛ばすこと、ファイルが無いと null。店の確認のテーブルの今の読みのテストはそのまま通ること（research.md R-09）
- [ ] T003 [P] `scripts/migrate/test/places-sheet.test.ts`（新しい）: `normalizeDescription` が CRLF・CR を LF にし、前後の半角の空白・タブ・改行・全角の空白（U+3000）だけを除くこと（NBSP などは除かない）、空になれば空。`sheetCounts` が旧番号のタグ（うち `なし`）と紹介文（うち `なし`）の数を出し、値を出さないこと（research.md R-02・R-11、`data-model.md` の 2）

### 実装

- [ ] T004 `scripts/migrate/lib/places-table.ts`: テーブルの読み（UTF-8 の確かめ・見出し・見出しの無い列・空の行）を、見出しの一覧とファイルの名前を受け取る共通の関数にし、`readTagsFile`（`.migration/tags.csv`。無ければ null）を足す。店の確認のテーブルの読みと書き出しは今のまま（T002 を通す）
- [ ] T005 `scripts/migrate/lib/places-sheet.ts`: `PlacesSheet` に、旧番号の店の `tags`・`description`（`KeepOr`）と `tagsToAdd` を足し（`data-model.md` の 2）、`normalizeDescription`・`TAGS_PATH`・`TAG_NAME_MAX_GRAPHEMES`（20。S-06）を足し、`sheetCounts` を広げる（T003 を通す）。今の呼び手（`import-sql.ts`・`import-verify.ts`・`import-validate.ts`・テスト）は、`tags: { kind: "keep" }`・`description: { kind: "keep" }`・`tagsToAdd: []` で今と同じに動くこと

**Checkpoint**: `pnpm typecheck`・`pnpm test` が通り、取り込みの振る舞いはまだ変わらない。

---

## Phase 3: User Story 1 - 旧番号の店のタグを、テーブルで直して反映する (Priority: P1) 🎯 MVP

**Goal**: 旧番号の行の `タグ` が「空 = 変えない／書いた = そろえる／`なし` = 全部外す」で効く。店の行の知らない名前は止まる。

**Independent Test**: 合成の移行データを入れたローカルの D1 に、旧番号の行のタグの欄を「書いた・空・なし・知らない名前」にした合成のテーブルを取り込み、組と止まり方を確かめる。

### テスト（先に書いて失敗を確かめる）

- [ ] T006 [P] [US1] `scripts/migrate/test/import-validate.test.ts` に足す: 旧番号の行のタグの欄が、空 → `keep`、書いた → `set`（`、` で割り、前後の空白を除き、空と重なりを捨てる）、`なし` → `set` で空、`なし` と名前を混ぜる・区切りだけ → 行の番号と理由で止まる、NUL → 止まる。新しい店の行のタグは今のまま（FR-001・FR-002・FR-016）
- [ ] T007 [P] [US1] `scripts/migrate/test/import-sql.test.ts` に足す: `_sheet` の `tags_set` 列と `_sheet_old_tags` の行、旧番号の店の組の2文（消す・足す。`WHERE … ON CONFLICT DO NOTHING`）、`unknown_tag_names`・`tag_name_not_unique` が `_sheet_old_tags` も数えること、片付けで `_sheet_old_tags` を消すこと、1行1文、値の書き方（`'`・改行・`BEGIN TRANSACTION`）。旧番号の行のタグが全部 `keep` なら、`_sheet_old_tags` に行が無く、組の2文が何も変えない形であること（`data-model.md` の 4 の 2・5.2・5.5、`izakaya_tags`）
- [ ] T008 [US1] `test/db/places-import.test.ts` に足す（workerd のローカルの D1）: spec の US1 の受け入れシナリオ 1〜6（「B、C」でそろえる・空は変えない・`なし` で全部外す・知らない名前で何も書かれずに止まる〈タグも組も変わらない〉・2回目で変わる組が 0 件・新しい店は今のまま）、同じ名前のタグが2つで止まる、組を変えても店の `updated_at` が変わらない、旧番号の行のタグと紹介文の欄が全部空のテーブルの結果が F12 の前と同じ（SC-004）
- [ ] T009 [P] [US1] `scripts/migrate/test/import-verify.test.ts` に足す: `verifyPlaces` が `tags_set` の店の組の名前の集まりを欄と比べ、合わなければ行の番号で「不一致」。`--data --places` の `verifyImport` が、テーブルでタグを書いた旧番号の店の移行データの組を比べず、数だけを出すこと。`--data` だけは今のまま。`placesGuardHits` が `unknown_tag_names`・`tag_name_not_unique` で旧番号の行の行番号も出すこと（research.md R-04・R-05、contracts/migrate-import.md の 5・7）
- [ ] T010 [P] [US1] `scripts/migrate/test/import.test.ts` に足す: `--places` の入力の行に「旧番号のタグ N（なし N）」が出る、知らない名前で止まったときの「すること」の文が `tags.csv` を案内する、出力に合成のタグの名前が出ない（FR-017・FR-020）

### 実装

- [ ] T011 [US1] `scripts/migrate/lib/import-validate.ts`: 旧番号の行でタグの欄を読み、`PlacesSheet` の `tags` に入れる（research.md R-01。T006 を通す）
- [ ] T012 [US1] `scripts/migrate/lib/import-sql.ts`: `_sheet` の `tags_set`、`_sheet_old_tags`、旧番号の店の組の2文（`data-model.md` の 3 `izakaya_tags`。欄に無い組を消し、足りない組を足す。店の `izakayas.updated_at` は変えない）、検査の広げ、片付け（`data-model.md` の 4。T007・T008 を通す）
- [ ] T013 [US1] `scripts/migrate/lib/import-verify.ts`: `PLACES_VERIFY_QUERIES` にタグと組を足し、`verifyPlaces` と `formatVerifyAll` に「旧番号の店のタグ」の行、`verifyImport` に `--places` と一緒のときの組の外し、`placesGuardHits` の旧番号の行（T009 を通す）
- [ ] T014 [US1] `scripts/migrate/lib/import-main.ts`: 入力の行（`sheetCounts`）、`unknown_tag_names` の「すること」の文を「新しいタグが要るときは `.migration/tags.csv` に名前を書く」に直す、突き合わせに旧番号の店のタグの行（T010 を通す）

**Checkpoint**: US1 だけで、Nao は旧番号の店のタグを今あるタグの中で直せる。

---

## Phase 4: User Story 2 - 新しいタグを足す (Priority: P1)

**Goal**: `.migration/tags.csv` の名前のうち DB に無いものが、表示順の最後に足され、同じ取り込みで店に付く。表記違い・打ち間違いでは止まる。

**Independent Test**: ローカルの D1 で、`tags.csv` に新しい名前と既にある名前を並べ、その新しい名前を旧番号の行と新しい店の行に書いたテーブルを取り込み、タグ・表示順・組を確かめる。

### テスト（先に書いて失敗を確かめる）

- [ ] T015 [P] [US2] `scripts/migrate/test/import-validate.test.ts` に足す: `tags.csv` の名前の決まり（`data-model.md` の 1.2 `tags.csv.名前`、research.md R-10）の各理由（空・空白だけ・21 書記素〈20 は通る。結合文字と絵文字で書記素を数える〉・改行・タブ・NUL・`、`・`・`・`なし`・同じ名前・表記だけ違う名前〈全角と半角、大文字と小文字、空白〉）が「`tags.csv` の N 行目: 理由」で止まること、`--data` と一緒のとき移行データのタグと表記だけ違う名前で止まること、ある名前と同じ名前は通ること
- [ ] T016 [P] [US2] `scripts/migrate/test/import-sql.test.ts` に足す: `_tags_new` の行、タグを足す文が `--data` の行の後で `--places` の検査を数える文より前にあること、DB に同じ名前があれば足さない条件、表示順が最大値の続きを行の順に振ること（`data-model.md` の 3 `tags.sort_order`）、作成日時と更新日時が取り込みの時刻、`tagsToAdd` が空なら `_tags_new` とその文を作らないこと
- [ ] T017 [US2] `test/db/places-import.test.ts` に足す: spec の US2 の受け入れシナリオ 1・2・5・6（無い名前だけをファイルの順に最後へ足す・ある名前の名前と表示順は変わらない・同じ取り込みで旧番号の行と新しい店の行に付く・2回目で足されるタグが 0 件・ファイルから消しても DB のタグは消えない）、足したタグの番号が今の番号の続き（消した番号を使わない）、店の行のどれかで止まるとき足したタグも残らない（巻き戻し）、`--data --places` を空の DB に当てて移行データのタグの後に足されること
- [ ] T018 [P] [US2] `scripts/migrate/test/import-verify.test.ts` に足す: 突き合わせの「`tags.csv` 名前 N・DB にある N・足したタグ N」（作成日時が取り込みの時刻のタグを数える）、名前が DB に無ければ「不一致」（contracts/migrate-import.md の 7）
- [ ] T019 [US2] `scripts/migrate/test/import.test.ts` に足す: `--places` で `tags.csv` があれば読んで入力の2行目に「名前 N」、無ければ「無い（タグは足さない）」、`--data` だけでは読まない（S-02 の答えに合わせる）。`tags.csv` に名前があるとき、トークンの後・当てる前に DB のタグの名前を読む問い合わせが1回だけ流れ、表記だけ違えば当てずに止まる（wrangler の呼び出しの数と順で確かめる）。読めなければ止まる。出力に合成のタグの名前が出ない（research.md R-07、contracts/migrate-import.md の 2・4）

### 実装

- [ ] T020 [US2] `scripts/migrate/lib/import-validate.ts`: `validateTagsFile`（`data-model.md` の 1.2 `tags.csv.名前` の決まり: 空でない・20 書記素まで・制御文字と `、`・`・` を含まない・`なし` でない・そろえた名前が重ならない。`countGraphemes` と `normalizeName` を使う）と、移行データのタグとの表記違いの確かめ（T015 を通す）。`app/lib/auth/name-rules.ts` を読むのに要れば `tsconfig.scripts.json` の `include` に足す
- [ ] T021 [US2] `scripts/migrate/lib/import-sql.ts`: `_tags_new`、タグを足す文の位置と中身（`data-model.md` の 3 `tags.name`・`tags.sort_order`・`tags.created_at`・`tags.updated_at`: DB に無い名前だけ、表示順は最大値の続きを行の順に、日時は取り込みの時刻）、片付け（`data-model.md` の 4 の 2・4・7。T016・T017 を通す）
- [ ] T022 [US2] `scripts/migrate/lib/import-verify.ts`: `tags.csv` の突き合わせ（T018 を通す）
- [ ] T023 [US2] `scripts/migrate/lib/import-main.ts`: `--places` で `tags.csv` を読む（S-02）、入力の行、当てる前の DB のタグの名前の読みと表記違いの止まり方（T019 を通す）

**Checkpoint**: US1 と US2 で、Nao はタグを足して店に付けられる（Nao の「izakaya_tagsも追加必要」の全部）。

---

## Phase 5: User Story 3 - 旧番号の店の紹介文を直す (Priority: P2)

**Goal**: 旧番号の行の `紹介文` が「空 = 変えない／書いた = そろえた値が違えば書く／`なし` = S-01 の答え」で効き、書いた店の更新日時が取り込みの時刻になる。

**Independent Test**: ローカルの D1 で、旧番号の行の紹介文を「書いた・空・なし・改行の形だけ違う」にしたテーブルを取り込み、紹介文と更新日時を確かめる。

### テスト（先に書いて失敗を確かめる）

- [ ] T024 [P] [US3] `scripts/migrate/test/import-validate.test.ts` に足す: 旧番号の行の紹介文の欄が、空 → `keep`、書いた → `set`（`normalizeDescription` でそろえた値）、`なし` → `set` で null（S-01 の答えに合わせる）、空白と改行だけ → `keep`、NUL → 止まる。新しい店の行の紹介文は今のまま（`trim()` で読む）
- [ ] T025 [P] [US3] `scripts/migrate/test/import-sql.test.ts` に足す: `_sheet` の `description_set`・`description`、旧番号の店の紹介文の文（research.md R-02 の SQLite の式でそろえた DB の値と比べ、違うときだけ `izakayas.description` と `izakayas.updated_at` を書く。`data-model.md` の 3・4 の 5.4）、長い紹介文の行を `insertRows` が分けること
- [ ] T026 [US3] `test/db/places-import.test.ts` に足す: spec の US3 の受け入れシナリオ 1〜4（書き換え → 紹介文と更新日時、空 → 変わらない、DB が CRLF でテーブルが LF・前後に全角の空白 → 変わらない、`なし` → S-01 の答え）、2回目で変わる紹介文と更新日時が 0 件、紹介文を書いた後に同じ移行データで `--data` を流しても上書きされない（F2 の S-04）
- [ ] T027 [P] [US3] `scripts/migrate/test/import-verify.test.ts` と `import.test.ts` に足す: `verifyPlaces` の「旧番号の店の紹介文」（そろえて比べる。合わなければ行の番号）、入力の行の「旧番号の紹介文 N（なし N）」、出力に合成の紹介文が出ない（S-01 の答えに合わせる）

### 実装

- [ ] T028 [US3] `scripts/migrate/lib/import-validate.ts`: 旧番号の行の紹介文の読み（T024 を通す）
- [ ] T029 [US3] `scripts/migrate/lib/import-sql.ts`: `_sheet` の2列と紹介文の文（`data-model.md` の 3 `izakayas.description`・`izakayas.updated_at`: `description_set` で、そろえた値が違う店だけ、更新日時は取り込みの時刻）（T025・T026 を通す）
- [ ] T030 [US3] `scripts/migrate/lib/import-verify.ts`・`import-main.ts`: 紹介文の突き合わせ（`PLACES_VERIFY_QUERIES` の `izakaya_places` に `description`）と入力の行（T027 を通す）

**Checkpoint**: 旧番号の店の紹介文を、タグと同じ流れで直せる。

---

## Phase 6: User Story 4 - 今のタグと紹介文がテーブルに写っていて、直すだけでよい (Priority: P2)

**Goal**: `pnpm migrate:places` が、移行データがあるとき、旧番号の行の空の `タグ`・`紹介文` に今の値を写す。

**Independent Test**: 合成の移行データと合成のテーブルで道具を流し、写り方と出力を確かめる（Node）。

### テスト（先に書いて失敗を確かめる）

- [ ] T031 [US4] `scripts/migrate/test/places.test.ts` に足す: 空のタグの欄に移行データのタグが表示順（表示順、同じなら番号）に `、` で写ること、タグの無い店は空のまま、空の紹介文の欄にそろえた紹介文が写ること、紹介文が空・ちょうど「なし」なら写さない（数を出す）、書いた欄と `なし` の欄は変わらない、新しい店の行には写さない、移行データが無いとき旧番号の行の欄が書いてあるまま残る（S-04 の答えに合わせる）、探す店が無ければキーを聞かずに写しだけで書き出す（`.bak` を残す）、移行データの形にユーザー・旅程表の値があっても読まない（zod の形の外）、画面に「写した欄: タグ N・紹介文 N（写さなかった紹介文 N）」が出て、合成の店名・タグの名前・紹介文が出ない（FR-013〜FR-015、contracts/places-table.md の 3）

### 実装

- [ ] T032 [US4] `scripts/migrate/lib/places-main.ts`: `datasetShopsSchema` に `izakayas[].description`・`tags`・`izakayaTags` を足し、旧番号の行の写しと数の行を足す（research.md R-08。T031 を通す）

**Checkpoint**: Nao は今のタグと紹介文を見ながら直せる。

---

## Phase 7: User Story 5 - 取り込む前に、何がどれだけ変わるかを数で確かめる (Priority: P2)

**Goal**: `--check` が、テーブルと `tags.csv` があれば、書かずに見込みの数を出す。

**Independent Test**: Node で読むだけの問い合わせの結果を差し替えて出力と終了コードを、workerd で見込みと実際の一致を確かめる。

### テスト（先に書いて失敗を確かめる）

- [ ] T033 [P] [US5] `scripts/migrate/test/import-verify.test.ts` に足す: `previewPlaces` の数（`tags.csv` の名前・DB にある・足す・表記だけ違う、タグが変わる旧番号の店〈うち全部外す〉、紹介文が変わる旧番号の店〈うち消す〉、DB に無い旧番号の店、知らないタグの名前の行〈新しい店の行を含む〉）。「変わる」の決まりが取り込みの SQL と同じ（名前の集まり・そろえた紹介文）こと（research.md R-06。S-03 の答えに合わせる）
- [ ] T034 [P] [US5] `scripts/migrate/test/import.test.ts` に足す: `--check` の今の行が変わらないこと、その後の「取り込みの見込み」の行、contracts/migrate-import.md の 3 の場合ごとの出力と終了コード（テーブルが無い・DB の印が `migration` でない〈見込みを出さず、終了コードは今のまま〉・書く前の確かめの問題・止まる見込み・読めない・問題なし）、出力に合成の店名・タグの名前・紹介文が出ない（S-03 の答えに合わせる）
- [ ] T035 [US5] `test/db/places-import.test.ts` に足す: 同じ DB とテーブルと `tags.csv` で、見込みの問い合わせの結果から出した `previewPlaces` の数が、その後に取り込んだときの実際の変化（足したタグ・組が変わった店・紹介文が変わった店）と一致すること（SC-005）

### 実装

- [ ] T036 [US5] `scripts/migrate/lib/import-verify.ts`: 見込みの読むだけの問い合わせと `previewPlaces`（T033・T035 を通す）
- [ ] T037 [US5] `scripts/migrate/lib/import-main.ts`: `runCheck` で、テーブル（と `tags.csv`）があり DB の印が `migration` のとき、書く前の確かめと見込みを出し、終了コードを決める（T034 を通す）

**Checkpoint**: Nao の流れ（`--check` → `--places`）の1つ目で、書く前に変わる数が分かる。

---

## Phase 8: Polish & Cross-Cutting Concerns

- [ ] T038 [P] `scripts/migrate/README.md`: 「2. 店に place_id を付ける」に写し、「テーブルを Excel で直す」に旧番号の行のタグと紹介文（空・書いた・`なし`）・一度写った欄を空にしない注意・`tags.csv` の作り方、「3. D1 に取り込む」に `--check` の見込みと公開の後の流れ（`--check` → `--places`）、足したタグを `app/lib/oji/oji-topics.md` の「関わるタグ」に足すのは Nao、「新しいタグが要るときは Claude に頼む」を直す、片付けの残してよいものに `tags.csv`（FR-024、research.md R-13）
- [ ] T039 [P] `docs/architecture.md`: 14 節の「行を変える処理は、更新日時を今の時刻にする」の例外の箇条に、取り込みが旧番号の店の紹介文を書くときは取り込みの時刻にすること、タグの組は店の更新日時を変えないこと、取り込みがタグを足すこと（`tags.csv`）を足す。版の履歴に1行（FR-024）
- [ ] T040 検査を流す: `pnpm typecheck`・`pnpm test`（`pnpm test:scripts` を含む）・`pnpm check:forbidden`。ステージした差分と新しいファイルに `ChIJ[A-Za-z0-9_-]{5}`・`AIza[0-9A-Za-z_-]{10}`・`@gmail\.` が無いことを確かめる。FR-001〜FR-024 と SC-001〜SC-005 のそれぞれに、通ったテストがあることを見る
- [ ] T041 設計に関わっていないサブエージェント（Opus）にコードのレビューを頼み、反映する（画面に出す値・移行データから読む値・1つのまとまり・2回流して変わらないこと・F2 の振る舞いを変えていないことを重く見る。メインの Opus が依頼と反映をする）
- [ ] T042 （CI）PR の最後のコミットで CI を手動で起こし、型チェック・禁止パターン・テスト・ビルドが通ることを確かめ、結果を PR に書く
- [ ] T043 `/speckit-converge` を Converged まで回す（関門2）
- [ ] T044 （Nao）PR の説明と CI の結果を見て、関門2を承認する（画面の撮影は無い）

---

## Phase 9: マージの後（staging。spec の Assumptions・SC-006）

- [ ] T045 （Nao）Nao の PC で quickstart の 4・5 を行う: `pnpm migrate:places` → テーブルと `tags.csv` を直す → `pnpm migrate:import staging --check` → `pnpm migrate:import staging --places`。突き合わせが「すべて一致」になること
- [ ] T046 `docs/staging-checks.md` に F12 の節を足し、T045 の結果を件数と合否だけで書く（Nao の伝えた結果を写す。実データの値は書かない）
- [ ] T047 （Nao）本番に入れるときは、同じ手順で対象を `production` にする（時期は Nao が決める）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**: 関門1の後。
- **Foundational（Phase 2）**: Setup の後。すべてのストーリーを止める。T002・T003 を先に書く。
- **US1（Phase 3）**: Phase 2 の後。MVP。
- **US2（Phase 4）**: US1 の後（同じ `import-sql.ts`・`import-verify.ts`・`import-main.ts` と、`unknown_tag_names` の広げを使う）。
- **US3（Phase 5）**: Phase 2 の後ならいつでもよいが、同じファイルを触るので US2 の後に1つずつ。
- **US4（Phase 6）**: Phase 2 の後（`places-main.ts` だけ。T005 の `normalizeDescription` を使う）。US1〜US3 と並べてよい。
- **US5（Phase 7）**: US1〜US3 の後（見込みの決まりが、タグ・`tags.csv`・紹介文の取り込みの決まりと同じであるため）。
- **Polish（Phase 8）**: 全ストーリーの後。T038・T039 はいつでも。
- **Phase 9**: 関門2とマージの後。

### Within Each User Story

- テストを先に書き、失敗することを確かめてから実装する。
- 同じファイル（`import-sql.ts`・`import-verify.ts`・`import-main.ts`・`import-validate.ts`・`test/db/places-import.test.ts`）を触るタスクは順に行う。

### Parallel Opportunities

- T002・T003。T006・T007・T009・T010。T015・T016・T018。T024・T025・T027。T033・T034。T038・T039。US4（T031・T032）は US1〜US3 と並べてよい。

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1・2 を済ませる。
2. US1 を済ませ、ローカルの D1 で旧番号の店のタグを今あるタグの中で直せることを確かめる。
3. US2（タグを足す）で Nao の求めた全部になる。US3（紹介文）・US4（写し）・US5（見込み）で手間と守りを足す。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- 実装はサブエージェント（Sonnet、effort high）に Phase を1つずつ渡す。「（Nao）」「（CI）」のタスクと、T041 の独立したレビューの依頼と反映は渡さない。
- 渡す文書: tasks.md、plan.md、research.md（R-01〜R-12 と S の答え）、data-model.md、contracts の2つ、F2 の `specs/002-data-migration/contracts/izakaya-places-table.md`・`migrate-import.md`。

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Verify tests fail before implementing
- Commit after each task or logical group（件名は `F12: …`・`F12 US1: …`）
- Stop at any checkpoint to validate story independently

---

## `/speckit-analyze` の結果（2026-12-19）

spec・plan・tasks・data-model・contracts と憲法を突き合わせた（ファイルを読むだけの確かめ。設計に関わっていないサブエージェントのレビューは、この後に別に受ける）。

| ID | 種類 | 重さ | 場所 | 中身 | 直したこと |
| --- | --- | --- | --- | --- | --- |
| C1 | Coverage | HIGH | tasks.md の T012・T020・T021・T029 | data-model.md の制約のある列（`tags.csv.名前`・`tags.sort_order`・`izakaya_tags`・`izakayas.description`・`izakayas.updated_at`）が、テストのタスクにだけ引かれ、実装のタスクに明示の引用が無かった | 4つの実装のタスクに、data-model.md の節と列の名前と制約を書いた |
| B1 | Ambiguity | MEDIUM | research.md の R-06 | `--check` の見込みの問い合わせを、今の呼び出しにまとめるか2回目にするかを決めていなかった（plan の Performance Goals は「1回増える」） | 今の `CHECK_QUERIES` は変えず、テーブルがあって印が `migration` のときだけ2回目を流す、と決めた |
| U1 | Underspecification | LOW | tasks.md の T009 | 止まった後に行の番号を出す検査に `tag_name_not_unique` が無かった | 足した |
| U2 | Underspecification | LOW | contracts/migrate-import.md の 1 | `--places --rehearse-failure` で `tags.csv` を読むかが書かれていなかった | 読んで同じ文で当てる（足すタグも残らないことを確かめられる）と書いた |
| I1 | Inconsistency | LOW | spec の FR-022 と FR-018 | FR-022 の「`--check` の終了コードの決まりを変えない」と、FR-018 の見込みで終了コード 1 を足すことの言い方が食い違って読めた | FR-022 に「FR-018 の見込みで足す場合を除く」と書いた |

- 見送ったもの（LOW）: 「表記違い」と「表記だけ違う」の2つの言い方が文書に混じる（意味は同じ。research.md R-07 で定義）。
- 憲法との食い違い: 無し（I・II・III・VI の MUST に当たる要件とタスクがある。画面が無いので E2E の代わりに Vitest の結合テスト〈憲法 VI〉）。
- 数: 要件 24（FR）・測る基準 6（SC。うち SC-006 はマージの後）、タスク 47、要件の対応 100%、CRITICAL 0。
