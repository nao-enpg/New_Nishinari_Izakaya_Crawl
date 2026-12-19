---

description: "Task list for F12 店の確認のテーブルでタグと紹介文を直し、タグを足す"
---

# Tasks: 店の確認のテーブルでタグと紹介文を直し、タグを足す（F12）

**Input**: Design documents from `specs/012-place-sheet-tags/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-08、R-01〜R-15）, data-model.md, contracts/places-table.md・migrate-import.md, quickstart.md

**Tests**: 憲法 VI と FR-023 がテストを求めている。ドメインロジック（欄の読み・名前の決まり・紹介文のそろえ方・SQL の文の作り・写し・見込み・突き合わせ）の Node の単体テストと、workerd のローカルの D1 の結合テスト（`batch()` の巻き戻し・2回流して変わらないこと）を、実装の前に書き、失敗することを確かめる。画面が無いので E2E は無い。データは合成だけ。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - **済み**:
>   - spec（2026-12-19。Nao が specify の前に形を決めた〈「1ですすめよう」「izakaya_tagsも追加必要なので、その想定で整理」「お願い！」〉ので clarify は無い）。
>   - plan・research・data-model・contracts・quickstart、`checklists/review.md`（18 項目）、この tasks（2026-12-19）。
>   - 設計に関わっていないサブエージェントの独立したレビュー（2026-12-19。HIGH 1・MEDIUM 3・LOW 12）を全部反映した（見込みの行の番号、写しを列ごとに最初の1回に〈関門1の S-07〉、`dataset.json` を消す順、止まった後の行の番号、P6・P7 の文書、欄が全部空なら F12 の前と同じ文、空と NULL の扱い、見込みの言い方、Excel の書き換え、名前の決まりの NFKC と `|`、写さない店、タグを消す前の `tags.csv`、名前が空の行、`--data --places` の外し方、新しい店の行の `なし`〈関門1の S-08〉、ROADMAP、突き合わせと見込みの絞り込み）。
>   - `/speckit-analyze`（2026-12-19。2回）: CRITICAL 0。1回目の HIGH 1・MEDIUM 1・LOW 3 と、レビューを反映した後の2回目の指摘を直した（この文書の最後）。FR-001〜FR-024 と SC-001〜SC-005 のすべてに、対応するタスクがある（SC-006 はマージの後の T046・T047）。
>   - 関門1（2026-12-19）: Nao がチャットで「全部おすすめどおり」と答えた。plan の S-01〜S-08 はおすすめどおり（タスクは今の書き方のまま）、`checklists/review.md` の 18 項目も OK。
> - **まだ**:
>   - 下書きの PR を開くこと（Claude のメインのセッション）。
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

- [X] T001 ブランチ `feat/f12-place-sheet-tags` を main に合わせ、`pnpm install`・`pnpm typecheck`・`pnpm test` が今の状態で通ることを確かめる（依存は足さない）。続けて、コードを変える前に、今の `buildImportStatements` の出力を基準として `scripts/migrate/test/fixtures/import-sql-baseline.json` に保存する（合成の入力だけ: `--places` だけと `--data --places`、旧番号の行と新しい店の行を含む合成のテーブル、決まった取り込みの時刻。作り方を同じファイルの横に書くか、作るスクリプトをテストの中に置く。FR-022・SC-004・research.md R-03）
  - 記録（2026-12-19、実装の作業）: `pnpm typecheck` と `pnpm test`（3196 + 544 件）が F12 の前の 1dbfbe5 で通ることを確かめた。基準は `scripts/migrate/test/fixtures/import-sql-baseline.json`（入力と作り方の1行は横の `import-sql-baseline-input.ts`。作り直さない）。

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: どのストーリーも使う部品（CSV のテーブルの共通の読み、`tags.csv` の読み、取り込みに渡す形、紹介文のそろえ方、入力の行の数）。

### テスト（先に書いて失敗を確かめる）

- [X] T002 [P] `scripts/migrate/test/places-table.test.ts` に足す: 見出しの一覧を受け取る共通の読みで、`tags.csv`（`data-model.md` の 1.2 `tags.csv.名前`）を BOM・CRLF で読めること、UTF-8 でないと止まること、見出し `名前` が無いと止まること、メモの列を読まないこと、すべての欄が空の行を読み飛ばすこと、`名前` が空でメモの列に何か書いてある行は行の番号で止まること、ファイルが無いと null。店の確認のテーブルの今の読みのテストはそのまま通ること（research.md R-09）
- [X] T003 [P] `scripts/migrate/test/places-sheet.test.ts`（新しい）: `normalizeDescription` が CRLF・CR を LF にし、前後の半角の空白・タブ・改行・全角の空白（U+3000）だけを除くこと（NBSP などは除かない）、空になれば空（呼び手は空を NULL と同じに扱う。research.md R-02）。`sheetCounts` が旧番号のタグ（うち `なし`）と紹介文（うち `なし`）の数を出し、値を出さないこと（research.md R-02・R-11、`data-model.md` の 2）

### 実装

- [X] T004 `scripts/migrate/lib/places-table.ts`: テーブルの読み（UTF-8 の確かめ・見出し・見出しの無い列・空の行）を、見出しの一覧とファイルの名前を受け取る共通の関数にし、`readTagsFile`（`.migration/tags.csv`。無ければ null）を足す。店の確認のテーブルの読みと書き出しは今のまま（T002 を通す）
- [X] T005 `scripts/migrate/lib/places-sheet.ts`: `PlacesSheet` に、旧番号の店の `tags`・`description`（`KeepOr`）と `tagsToAdd` を足し（`data-model.md` の 2）、`normalizeDescription`・`TAGS_PATH`・`TAG_NAME_MAX_GRAPHEMES`（20。S-06）を足し、`sheetCounts` を広げる（T003 を通す）。今の呼び手（`import-sql.ts`・`import-verify.ts`・`import-validate.ts`・テスト）は、`tags: { kind: "keep" }`・`description: { kind: "keep" }`・`tagsToAdd: []` で今と同じに動くこと
  - 記録（2026-12-19、実装の作業）: `PlacesSheet` の旧番号の店の `tags`・`description` と `tagsToAdd` は、data-model.md の 2 の型と同じ意味のまま、項目を省けるようにした（無いときは keep・空と同じ）。F2 のテストが作る `PlacesSheet` の値と、`validatePlacesTable` の結果を `toEqual` で比べるテストを、直さずに通すため（FR-022）。書く前の確かめも、欄が空の行には項目を付けない。`sheetCounts` の「旧番号のタグ」「旧番号の紹介文」は、書いた行があるときだけ足す（無ければ F12 の前と同じ文で、F2 のテストの入力の行の文字がそのまま合う）。

**Checkpoint**: `pnpm typecheck`・`pnpm test` が通り、取り込みの振る舞いはまだ変わらない。

---

## Phase 3: User Story 1 - 旧番号の店のタグを、テーブルで直して反映する (Priority: P1) 🎯 MVP

**Goal**: 旧番号の行の `タグ` が「空 = 変えない／書いた = そろえる／`なし` = 全部外す」で効く。店の行の知らない名前は止まる。

**Independent Test**: 合成の移行データを入れたローカルの D1 に、旧番号の行のタグの欄を「書いた・空・なし・知らない名前」にした合成のテーブルを取り込み、組と止まり方を確かめる。

### テスト（先に書いて失敗を確かめる）

- [X] T006 [P] [US1] `scripts/migrate/test/import-validate.test.ts` に足す: 旧番号の行のタグの欄が、空 → `keep`、書いた → `set`（`、` で割り、前後の空白を除き、空と重なりを捨てる）、`なし` → `set` で空、`なし` と名前を混ぜる・区切りだけ → 行の番号と理由で止まる、NUL → 止まる。新しい店の行のタグは今のまま（FR-001・FR-002・FR-016）
- [X] T007 [P] [US1] `scripts/migrate/test/import-sql.test.ts` に足す: `_sheet` の `tags_set` 列と `_sheet_old_tags` の行、旧番号の店の組の2文（消す・足す。`WHERE … ON CONFLICT DO NOTHING`）、`unknown_tag_names`・`tag_name_not_unique` が `_sheet_old_tags` も数えること、片付けで `_sheet_old_tags` を消すこと、1行1文、値の書き方（`'`・改行・`BEGIN TRANSACTION`）。旧番号の行の欄が全部 `keep` で `tagsToAdd` が空なら、作る文が T001 の基準（`import-sql-baseline.json`）と文字どおり同じこと（F12 の列・一時のテーブル・文を1つも作らない。SC-004）。タグを書いた行だけがあるときは、紹介文の列と文を作らないこと（`data-model.md` の 4 の 2・5.2・5.5、`izakaya_tags`、research.md R-03）
- [X] T008 [US1] `test/db/places-import.test.ts` に足す（workerd のローカルの D1）: spec の US1 の受け入れシナリオ 1〜6（「B、C」でそろえる・空は変えない・`なし` で全部外す・知らない名前で何も書かれずに止まる〈タグも組も変わらない〉・2回目で変わる組が 0 件・新しい店は今のまま）、同じ名前のタグが2つで止まる、組を変えても店の `updated_at` が変わらない、旧番号の行のタグと紹介文の欄が全部空のテーブルの結果が F12 の前と同じ（SC-004）
- [X] T009 [P] [US1] `scripts/migrate/test/import-verify.test.ts` に足す: `verifyPlaces` が `tags_set` の店の組の名前の集まりを欄と比べ、合わなければ行の番号で「不一致」。`--data --places` の `verifyImport` が、欄のタグの名前の集まりが移行データのその店の集まりと違う旧番号の店の組だけを比べず、数だけを出すこと（欄が移行データと同じ店〈写しただけの店〉は今までどおり比べ、組が足りなければ「不一致」）。`--data` だけは今のまま。`placesGuardHits` が `unknown_tag_names`・`tag_name_not_unique` で旧番号の行の行番号も出すこと。`unknown_tag_names` では `sheet.tagsToAdd` の名前も「ある」と数え、DB に無い `tags.csv` の名前だけを書いた行（旧番号の行も新しい店の行も）を出さないこと（research.md R-04・R-05・R-07、contracts/migrate-import.md の 5・7）
- [X] T010 [P] [US1] `scripts/migrate/test/import.test.ts` に足す: `--places` の入力の行に「旧番号のタグ N（なし N）」が出る、知らない名前で止まったときの「すること」の文が `tags.csv` を案内する、出力に合成のタグの名前が出ない（FR-017・FR-020）

### 実装

- [X] T011 [US1] `scripts/migrate/lib/import-validate.ts`: 旧番号の行でタグの欄を読み、`PlacesSheet` の `tags` に入れる（research.md R-01。T006 を通す）
- [X] T012 [US1] `scripts/migrate/lib/import-sql.ts`: `_sheet` の `tags_set`、`_sheet_old_tags`、旧番号の店の組の2文（`data-model.md` の 3 `izakaya_tags`。欄に無い組を消し、足りない組を足す。店の `izakayas.updated_at` は変えない）、検査の広げ、片付け（`data-model.md` の 4。タグを書いた旧番号の行があるときだけ作る。research.md R-03。T007・T008 を通す）
- [X] T013 [US1] `scripts/migrate/lib/import-verify.ts`: `PLACES_VERIFY_QUERIES` にタグ（`id`・`name`）と組を足し、`verifyPlaces` と `formatVerifyAll` に「旧番号の店のタグ」の行、`verifyImport` に `--places` と一緒のときの組の外し（欄のタグの集まりが移行データと違う店だけ）、`placesGuardHits` の旧番号の行と、`unknown_tag_names` で `sheet.tagsToAdd` の名前を「ある」と数えること（T009 を通す）
  - 記録（2026-12-19、実装の作業）: `PLACES_VERIFY_QUERIES` は店の行（`description` を足した）・タグ・組の3つにし、`placesVerifyQueries(sheet)` が、旧番号の店のタグも `tags.csv` の名前も無いときは店の行だけを返す（F12 の前と同じ問い合わせの数。F2 の差し替えの wrangler は知らない問い合わせで止まるため）。`parsePlacesRows` は渡した問い合わせの順で読み、`description` の列が無い行は NULL と読む。
- [X] T014 [US1] `scripts/migrate/lib/import-main.ts`: 入力の行（`sheetCounts`）、`unknown_tag_names` の「すること」の文を「新しいタグが要るときは `.migration/tags.csv` に名前を書く」に直す、突き合わせに旧番号の店のタグの行（T010 を通す）

**Checkpoint**: US1 だけで、Nao は旧番号の店のタグを今あるタグの中で直せる。

---

## Phase 4: User Story 2 - 新しいタグを足す (Priority: P1)

**Goal**: `.migration/tags.csv` の名前のうち DB に無いものが、表示順の最後に足され、同じ取り込みで店に付く。表記違い・打ち間違いでは止まる。

**Independent Test**: ローカルの D1 で、`tags.csv` に新しい名前と既にある名前を並べ、その新しい名前を旧番号の行と新しい店の行に書いたテーブルを取り込み、タグ・表示順・組を確かめる。

### テスト（先に書いて失敗を確かめる）

- [X] T015 [P] [US2] `scripts/migrate/test/import-validate.test.ts` に足す: `tags.csv` の名前の決まり（`data-model.md` の 1.2 `tags.csv.名前`、research.md R-10）の各理由（空・空白だけ・21 書記素〈20 は通る。結合文字と絵文字で書記素を数える〉・改行・タブ・NUL・`、`・`・`・`|`・`なし`・同じ名前・表記だけ違う名前〈全角と半角、大文字と小文字、空白〉）が「`tags.csv` の N 行目: 理由」で止まること、使えない文字と `なし` を NFKC でそろえた形でも確かめること（半角の `､`〈U+FF64〉・`･`〈U+FF65〉・全角の `｜` で止まる）、DB に書く名前は NFKC にしないこと、`--data` と一緒のとき移行データのタグと表記だけ違う名前で止まること、ある名前と同じ名前は通ること
- [X] T016 [P] [US2] `scripts/migrate/test/import-sql.test.ts` に足す: `_tags_new` の行、タグを足す文が `--data` の行の後で `--places` の検査を数える文より前にあること、DB に同じ名前があれば足さない条件、表示順が最大値の続きを行の順に振ること（`data-model.md` の 3 `tags.sort_order`）、作成日時と更新日時が取り込みの時刻、`tagsToAdd` が空なら `_tags_new` とその文を作らないこと
- [X] T017 [US2] `test/db/places-import.test.ts` に足す: spec の US2 の受け入れシナリオ 1・2・5・6（無い名前だけをファイルの順に最後へ足す・ある名前の名前と表示順は変わらない・同じ取り込みで旧番号の行と新しい店の行に付く・2回目で足されるタグが 0 件・ファイルから消しても DB のタグは消えない）、足したタグの番号が今の番号の続き（消した番号を使わない）、店の行のどれかで止まるとき足したタグも残らない（巻き戻し）、`--data --places` を空の DB に当てて移行データのタグの後に足されること
- [X] T018 [P] [US2] `scripts/migrate/test/import-verify.test.ts` に足す: 突き合わせの「`tags.csv` 名前 N・DB にある N」、名前がすべて DB にあれば「一致」、1つでも無ければ行の番号で「不一致」。足したタグの数は数えない（contracts/migrate-import.md の 7、research.md R-05）
- [X] T019 [US2] `scripts/migrate/test/import.test.ts` に足す: `--places` で `tags.csv` があれば読んで入力の2行目に「名前 N」、無ければ「無い（タグは足さない）」、`--data` だけでは読まない（S-02 の答えに合わせる）。`tags.csv` に名前があるとき、トークンの後・当てる前に DB のタグの名前を読む問い合わせが1回だけ流れ、表記だけ違えば当てずに止まる（wrangler の呼び出しの数と順で確かめる）。読めなければ止まる。出力に合成のタグの名前が出ない（research.md R-07、contracts/migrate-import.md の 2・4）

### 実装

- [X] T020 [US2] `scripts/migrate/lib/import-validate.ts`: `validateTagsFile`（`data-model.md` の 1.2 `tags.csv.名前` の決まり: 空でない・20 書記素まで・制御文字と `、`・`・`・`|` を含まない・`なし` でない〈使えない文字と `なし` は NFKC でそろえた形でも確かめる〉・そろえた名前が重ならない。`countGraphemes` と `normalizeName` を使う）と、移行データのタグとの表記違いの確かめ（T015 を通す）。`app/lib/auth/name-rules.ts` を読むのに要れば `tsconfig.scripts.json` の `include` に足す
- [X] T021 [US2] `scripts/migrate/lib/import-sql.ts`: `_tags_new`、タグを足す文の位置と中身（`data-model.md` の 3 `tags.name`・`tags.sort_order`・`tags.created_at`・`tags.updated_at`: DB に無い名前だけ、表示順は最大値の続きを行の順に、日時は取り込みの時刻）、片付け（`data-model.md` の 4 の 2・4・7。T016・T017 を通す）
- [X] T022 [US2] `scripts/migrate/lib/import-verify.ts`: `tags.csv` の突き合わせ（T018 を通す）
- [X] T023 [US2] `scripts/migrate/lib/import-main.ts`: `--places` で `tags.csv` を読む（S-02）、入力の行、当てる前の DB のタグの名前の読みと表記違いの止まり方（T019 を通す）
  - 記録（2026-12-19、実装の作業）: 当てる前の読むだけの問い合わせは `PREVIEW_QUERIES`（タグ・組・店の紹介文。タグと組の文は突き合わせと同じ文）で、表記違いの確かめと US5 の見込みで1回だけ流す。local ではマイグレーションの後に流す。入力の2行目（`tags.csv` の名前の数か「無い」）は `--places` のとき、テーブルを読めたら必ず出す。

**Checkpoint**: US1 と US2 で、Nao はタグを足して店に付けられる（Nao の「izakaya_tagsも追加必要」の全部）。

---

## Phase 5: User Story 3 - 旧番号の店の紹介文を直す (Priority: P2)

**Goal**: 旧番号の行の `紹介文` が「空 = 変えない／書いた = そろえた値が違えば書く／`なし` = S-01 の答え」で効き、書いた店の更新日時が取り込みの時刻になる。

**Independent Test**: ローカルの D1 で、旧番号の行の紹介文を「書いた・空・なし・改行の形だけ違う」にしたテーブルを取り込み、紹介文と更新日時を確かめる。

### テスト（先に書いて失敗を確かめる）

- [X] T024 [P] [US3] `scripts/migrate/test/import-validate.test.ts` に足す: 旧番号の行の紹介文の欄が、空 → `keep`、書いた → `set`（`normalizeDescription` でそろえた空でない値）、`なし` → `set` で null（S-01 の答えに合わせる）、空白と改行だけ → `keep`、NUL → 止まる。新しい店の行の紹介文は今のまま（`trim()` で読み、`なし` は文として入る。S-08 の答えに合わせる）
- [X] T025 [P] [US3] `scripts/migrate/test/import-sql.test.ts` に足す: `_sheet` の `description_set`・`description`、旧番号の店の紹介文の文（research.md R-02 の SQLite の式でそろえて `NULLIF(…, '')` で包んだ DB の値と `IS NOT` で比べ、違うときだけ `izakayas.description` と `izakayas.updated_at` を書く。`data-model.md` の 3・4 の 5.4）、紹介文を書いた行が無ければ紹介文の列と文を作らないこと、長い紹介文の行を `insertRows` が分けること
- [X] T026 [US3] `test/db/places-import.test.ts` に足す: spec の US3 の受け入れシナリオ 1〜4（書き換え → 紹介文と更新日時、空 → 変わらない、DB が CRLF でテーブルが LF・前後に全角の空白 → 変わらない、`なし` → S-01 の答え）、DB の紹介文が空文字・空白だけの店に `なし` → 紹介文も更新日時も変わらない（空と NULL を同じに扱う）、2回目で変わる紹介文と更新日時が 0 件、紹介文を書いた後に同じ移行データで `--data` を流しても上書きされない（F2 の S-04）
- [X] T027 [P] [US3] `scripts/migrate/test/import-verify.test.ts` と `import.test.ts` に足す: `verifyPlaces` の「旧番号の店の紹介文」（そろえて比べる。合わなければ行の番号）、入力の行の「旧番号の紹介文 N（なし N）」、出力に合成の紹介文が出ない（S-01 の答えに合わせる）

### 実装

- [X] T028 [US3] `scripts/migrate/lib/import-validate.ts`: 旧番号の行の紹介文の読み（T024 を通す）
- [X] T029 [US3] `scripts/migrate/lib/import-sql.ts`: `_sheet` の2列と紹介文の文（`data-model.md` の 3 `izakayas.description`・`izakayas.updated_at`: `description_set` で、そろえた値〈空は NULL〉が違う店だけ、更新日時は取り込みの時刻。紹介文を書いた行があるときだけ作る）（T025・T026 を通す）
- [X] T030 [US3] `scripts/migrate/lib/import-verify.ts`・`import-main.ts`: 紹介文の突き合わせ（`PLACES_VERIFY_QUERIES` の `izakaya_places` に `description`）と入力の行（T027 を通す）

**Checkpoint**: 旧番号の店の紹介文を、タグと同じ流れで直せる。

---

## Phase 6: User Story 4 - 今のタグと紹介文がテーブルに写っていて、直すだけでよい (Priority: P2)

**Goal**: `pnpm migrate:places` が、移行データがあるとき、旧番号の行の `タグ`・`紹介文` に今の値を、列ごとに、その列の欄がすべて空のときの1回だけ写す（S-07）。

**Independent Test**: 合成の移行データと合成のテーブル（列の欄が全部空・1つだけ書いた）で道具を流し、写り方と出力を確かめる（Node）。

### テスト（先に書いて失敗を確かめる）

- [X] T031 [US4] `scripts/migrate/test/places.test.ts` に足す: 旧番号の行の `タグ` の欄がすべて空なら移行データのタグが表示順（表示順、同じなら番号）に `、` で写ること、タグの無い店は空のまま、`紹介文` の欄がすべて空ならそろえた紹介文が写ること、紹介文が空・ちょうど「なし」なら写さない（数を出す）、`タグ` の列に書いた欄か `なし` の欄が1つでもあれば `タグ` の列はどの行も変わらず（空の欄も空のまま）「写さなかった列: タグ」が出ること、`紹介文` の列は `タグ` の列と別に決まること（S-07 の答えに合わせる）、同じ回に足された旧番号の行が判定に影響しないこと、タグの名前に `、` がある店・移行データで同じ名前のタグが2つ以上あるタグが付いた店は写さず数だけを出すこと、新しい店の行には写さない、移行データが無いとき旧番号の行の欄が書いてあるまま残る（S-04 の答えに合わせる）、探す店が無ければキーを聞かずに写しだけで書き出す（`.bak` を残す）、移行データの形にユーザー・旅程表の値があっても読まない（zod の形の外）、画面に「写した欄: タグ N・紹介文 N（写さなかった店: タグ N・紹介文 N）」が出て、合成の店名・タグの名前・紹介文が出ない（FR-013〜FR-015、contracts/places-table.md の 3、research.md R-08）

### 実装

- [X] T032 [US4] `scripts/migrate/lib/places-main.ts`: `datasetShopsSchema` に `izakayas[].description`・`tags`・`izakayaTags` を足し、列ごとに写すかを決め（S-07）、旧番号の行の写し（写さない店を含む）と数の行・写さなかった列の行を足す（research.md R-08。T031 を通す）

**Checkpoint**: Nao は今のタグと紹介文を見ながら直せる。

---

## Phase 7: User Story 5 - 取り込む前に、何がどれだけ変わるかを数で確かめる (Priority: P2)

**Goal**: `--check` が、テーブルと `tags.csv` があれば、書かずに見込み（タグと紹介文の変わる数と行の番号）を出す。`--places` も、当てる前に同じ見込みを出す。

**Independent Test**: Node で読むだけの問い合わせの結果を差し替えて出力と終了コードを、workerd で見込みの数と行の番号と実際の一致を確かめる。

### テスト（先に書いて失敗を確かめる）

- [X] T033 [P] [US5] `scripts/migrate/test/import-verify.test.ts` に足す: `previewPlaces` の数と行の番号（`tags.csv` の名前・足す、タグが変わる旧番号の店〈うち全部外す〉と足す組・外す組、紹介文が変わる旧番号の店〈うち消す〉、タグと紹介文それぞれの変わる行の番号〈テーブルの行の番号と店の番号。テーブルの行の順〉）。「変わる」の決まりが取り込みの SQL と同じ（名前の集まり・そろえた紹介文・空と NULL を同じに扱う）こと、知らない名前・表記違い・DB に無い店は数えないこと、比べる先を DB の値と移行データのどちらでも渡せること（research.md R-06。S-03 の答えに合わせる）
- [X] T034 [P] [US5] `scripts/migrate/test/import.test.ts` に足す: `--check` の今の行が変わらないこと、その後の「取り込みの見込み」の行（数・変わる行の番号・見ていない検査の行。「このまま取り込める」と出ないこと）、contracts/migrate-import.md の 3 の場合ごとの出力と終了コード（テーブルが無い・DB の印が `migration` でない〈見込みを出さず、終了コードは今のまま〉・書く前の確かめの問題・読めない・それ以外）。`--places` で、旧番号の行の欄に書いたものか `tags.csv` の名前があるとき、トークンの後・当てる前の読むだけの問い合わせが1回だけ流れ、同じ形の見込みが出てから当てること、`--data` と一緒のときは移行データと比べたと出ること、どちらも無いときは問い合わせが流れないこと（contracts/migrate-import.md の 1・2）。出力に合成の店名・タグの名前・紹介文が出ない（S-03 の答えに合わせる）
- [X] T035 [US5] `test/db/places-import.test.ts` に足す: 同じ DB とテーブルと `tags.csv`（取り込みが止まらない入力）で、見込みの問い合わせの結果から出した `previewPlaces` の数と行の番号が、その後に取り込んだときの実際の変化（足したタグ・組が変わった店と足した組・外した組・紹介文が変わった店）と一致すること（SC-005）

### 実装

- [X] T036 [US5] `scripts/migrate/lib/import-verify.ts`: 見込みの読むだけの問い合わせと `previewPlaces`、見込みの行の形（数・行の番号・見ていない検査の行）（T033・T035 を通す）
- [X] T037 [US5] `scripts/migrate/lib/import-main.ts`: `runCheck` で、テーブル（と `tags.csv`）があり DB の印が `migration` のとき、書く前の確かめと見込みを出し、終了コードを決める。`--places` の当てる前の読むだけの問い合わせ（T023）を、旧番号の行の欄に書いたものがあるときにも流し、見込みを出してから当てる（`--data` と一緒のときは移行データと比べる）（T034 を通す）
  - 記録（2026-12-19、実装の作業）: `--places --rehearse-failure` でも、当てる前の読むだけの問い合わせと見込みを流す（同じ文で当てる。contracts/migrate-import.md の 1）。`--check` の見込みの各場合の文は、今の `--check` の行にそろえて3字下げで出す（見込みを出すときだけ `== 取り込みの見込み（…）` の見出し）。テーブルを読めないときは「見込みを出せない（書く前の確かめで問題あり）」と理由で終了コード 1。

**Checkpoint**: Nao の流れ（`--check` → `--places`）の1つ目で、書く前に変わる数と行の番号が分かり、`--places` でも当てる前に同じものが出る。

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T038 [P] `scripts/migrate/README.md`: 「2. 店に place_id を付ける」に写し（列ごとに最初の1回だけで、その後はテーブルがその2列の正・空の欄は「変えない」・列を全部空にしたときだけ写り直る。S-07 の答えに合わせる）と、`dataset.json` を消す前に最初の写しを流すこと（P6 の移行のリハーサルの 7 で消したら `pnpm migrate:local` で作り直す）。「テーブルを Excel で直す」に旧番号の行のタグと紹介文（空・書いた・`なし`）と、旧番号の行と新しい店の行の `なし` の違いを横に並べたテーブル（S-08 の答えに合わせる）、Excel が値を変えること（先頭の `=`・`+`・`-`・`@`、日付に見える文字。見込みの行の番号で気づく）、`tags.csv` の作り方。「3. D1 に取り込む」に `--check` と `--places` の見込み（タグと紹介文だけで、取り込み全体の合否ではない）と公開の後の流れ（`--check` → `--places`）、**`--data` だけを流すとテーブルで外した組が戻ること**（目立つところに。流す順のすぐ上）、DB のタグを消す・名前を変える（Claude に頼む）前に `tags.csv` からその名前を消すこと、足したタグを `app/lib/oji/oji-topics.md` の「関わるタグ」に足すのは Nao、「新しいタグが要るときは Claude に頼む」を直す。片付けの残してよいものに `tags.csv`（FR-024、research.md R-13）
- [X] T039 [P] `docs/p6/migration-rehearsal.md` と `docs/STATUS.md`: リハーサルの手順書の「取り込みの道具（`scripts/migrate/`）はその日から変わっていない」の行を、F12 のマージで道具が変わったことに直し、リハーサルの結果が F12 の道具（旧番号の行のタグと紹介文・`tags.csv`）を含むのは F12 のマージの後に行ったときだけと書く。7 の片付けの前に「F12 の最初の写し（`pnpm migrate:places`）を済ませてから `dataset.json` を消す。消した後は `pnpm migrate:local` で作り直す」の注意を足す。STATUS の P6（移行のリハーサル）と P7 の行と、未定の 30 店の行に、F12 の後の流れ（最初の写し → テーブルを直す → `--check` → `--places`。P7 の最初の取り込みの `--data --places` で、テーブルのタグと紹介文も入る。`--data` だけは流さない）を足す（FR-024、research.md R-13）
  - 記録（2026-12-19）: 手順書は「道具はその日から F12 のマージまでは変わっていない」に直し、F12 で変わるもの・結果が F12 の道具を含むのはマージの後に行ったときだけを足した。7 に最初の写しと作り直しの注意、残すものに `tags.csv`、「P7 で違うところ」に `--data --places` で入ること・`--data` だけは流さないことを足した。STATUS は P6・P7・未定の 30 店の行に F12 の後の流れを足し、日付と P4 の行（F10・F11 完了、PR #49、F12 作業中、F13 予定）も今に合わせた。
- [X] T040 [P] `docs/architecture.md`: 14 節の「行を変える処理は、更新日時を今の時刻にする」の例外の箇条に、取り込みが旧番号の店の紹介文を書くときは取り込みの時刻にすること、タグの組は店の更新日時を変えないこと、取り込みがタグを足すこと（`tags.csv`）を足す。版の履歴に1行（FR-024）
  - 記録（2026-12-19）: 14 節の書く処理の決まりを箇条に分け、例外（組は店の更新日時を変えない）と取り込みの補足（旧番号の店の紹介文は更新日時を取り込みの時刻に・`tags.csv` のタグを足す）を足した。移行の道具のテーブルに F12 で足したものを書き、版を 0.13 に上げて履歴に1行。
- [X] T041 検査を流す: `pnpm typecheck`・`pnpm test`（`pnpm test:scripts` を含む）・`pnpm check:forbidden`。ステージした差分と新しいファイルに `ChIJ[A-Za-z0-9_-]{5}`・`AIza[0-9A-Za-z_-]{10}`・`@gmail\.` が無いことを確かめる。FR-001〜FR-024 と SC-001〜SC-005 のそれぞれに、通ったテストがあることを見る
  - 記録（2026-12-19）: 3d4428a で typecheck・forbidden・test（3215 件と 690 件）・マイグレーションの検査・本番のビルドと成果物の検査がすべて通った
- [X] T042 設計に関わっていないサブエージェント（Opus）にコードのレビューを頼み、反映する（画面に出す値・移行データから読む値・1つのまとまり・2回流して変わらないこと・F2 の振る舞いを変えていないことを重く見る。メインの Opus が依頼と反映をする）
  - 記録（2026-12-19、独立したコードのレビュー）: 重大 0・中 0・軽微 6。6つともテストを先に書いて直した。(1) `pnpm migrate:places` の写しで、タグの名前がちょうど `なし`・前後に空白がある・空白を除くと空のタグが付いた店も写さない（数だけ出す）。(2) 旧番号の行の紹介文が JS の `trim()` で消える空白だけ（NBSP など）なら「変えない」（SQL の比べ方はそのまま）。(3) 旧番号の行のタグ・紹介文と新しい店の行の紹介文が、ちょうど Excel のエラーの値（`#NAME?` など9つ）なら、行の番号と「Excel が値を変えた可能性」で止める（値は出さない）。(4) workerd のテストに、見込みと実際の後の突き合わせ（`placesVerifyQueries`・`verifyPlaces`）と、空の DB への `--data --places` で移行データと比べた見込みが実際と合うことを足した。(5) 当てる前と `--check` の見込みの読むだけの問い合わせの後に、`.migration/logs/` に値が入ること・人に渡さないことを1行出し（止まるときも）、README の片付けに `--check` の後も `logs/` を消すことを足した。(6) README の P7 に、最初の写しの後に旧 DB の紹介文・タグが変わったら列を全部空にして写し直すことを足した。
- [X] T043 （CI）PR の最後のコミットで CI を手動で起こし、型チェック・禁止パターン・テスト・ビルドが通ることを確かめ、結果を PR に書く
  - 記録（2026-12-19）: 3d4428a で CI（run 50467789419）の check・legacy-sql・e2e がすべて通った
- [X] T044 `/speckit-converge` を Converged まで回す（関門2）
  - 記録（2026-12-19、converge の1回目。`3d4428a`）: **Converged**（残りの作業 0。Convergence の Phase は足していない）。spec の FR-001〜FR-024、SC-001〜SC-005（SC-006 はマージの後の T046・T047 なので外した）、US1〜US5 の受け入れシナリオ 24、plan の S-01〜S-08 と作りの要点（欄が全部空なら F12 の前と同じ文・当てる前の読むだけの問い合わせ・写しは列ごとに最初の1回）、contracts の2つ、T001〜T042 を、`scripts/migrate/lib/` の7つの部品とテスト（`scripts/migrate/test/`・`test/db/places-import.test.ts`）と文書（README・architecture.md・移行のリハーサルの手順書・STATUS）に突き合わせた。憲法 I〜VI と Technology・Workflow の MUST に食い違いは無い（スキーマ・マイグレーション・`app/` は変えていない、1つのまとまりで当てる、画面に値を出さない）。見つけたもの（missing・partial・contradicts・unrequested）は 0。同じ時に T041 の検査も流した: `pnpm typecheck`、`pnpm test`（3215 件と 690 件）、`pnpm check:forbidden` が通り、main からの差分に `ChIJ`・`AIza`・`@gmail.` の形は無い（T041 の印はメインのセッションが付ける）。`scripts/migrate/sheet-editor.html`（とそのテスト）は、Nao の「specとか不用でサクッと」で spec の外に作った手元用の画面なので、この突き合わせの対象にしていない。
- [X] T045 （Nao）PR の説明と CI の結果を見て、関門2を承認する（画面の撮影は無い）
  - 記録（2026-12-19）: Nao が結果の報告（道具・画面・検査・CI・まだ確かめていないこと）を見て「承認」と答えた。関門2を通過。PR とマージは Nao が頼むまでしない

---

## Phase 9: マージの後（staging。spec の Assumptions・SC-006）

- [ ] T046 （Nao）Nao の PC で quickstart の 4・5 を行う: （`dataset.json` があるうちに）`pnpm migrate:places` → テーブルと `tags.csv` を直す → `pnpm migrate:import staging --check`（見込みの数と変わる行の番号を見る） → `pnpm migrate:import staging --places`。突き合わせが「すべて一致」になること
- [ ] T047 `docs/staging-checks.md` に F12 の節を足し、T046 の結果を件数と合否だけで書く（Nao の伝えた結果を写す。実データの値は書かない）
- [ ] T048 （Nao）本番に入れるときは、同じ手順で対象を `production` にする（時期は Nao が決める）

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
- **Polish（Phase 8）**: 全ストーリーの後。T038〜T040 はいつでも（T038 は S-07・S-08 の答えの後）。
- **Phase 9**: 関門2とマージの後。

### Within Each User Story

- テストを先に書き、失敗することを確かめてから実装する。
- 同じファイル（`import-sql.ts`・`import-verify.ts`・`import-main.ts`・`import-validate.ts`・`test/db/places-import.test.ts`）を触るタスクは順に行う。

### Parallel Opportunities

- T002・T003。T006・T007・T009・T010。T015・T016・T018。T024・T025・T027。T033・T034。T038・T039・T040。US4（T031・T032）は US1〜US3 と並べてよい。

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1・2 を済ませる。
2. US1 を済ませ、ローカルの D1 で旧番号の店のタグを今あるタグの中で直せることを確かめる。
3. US2（タグを足す）で Nao の求めた全部になる。US3（紹介文）・US4（写し）・US5（見込み）で手間と守りを足す。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- 実装はサブエージェント（Sonnet、effort high）に Phase を1つずつ渡す。「（Nao）」「（CI）」のタスクと、T042 の独立したレビューの依頼と反映は渡さない。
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

## `/speckit-analyze` の結果（2回目。2026-12-19、独立したレビューの反映の後）

設計に関わっていないサブエージェントのレビュー（HIGH 1・MEDIUM 3・LOW 12）を、spec・plan・research・data-model・contracts・quickstart・tasks・チェックリスト・ROADMAP に反映した後に、同じ突き合わせをもう一度行った（ファイルを読むだけの確かめ）。

| ID | 種類 | 重さ | 場所 | 中身 | 直したこと |
| --- | --- | --- | --- | --- | --- |
| I2 | Inconsistency | MEDIUM | tasks.md の Phase 6 の Goal と Independent Test | 「旧番号の行の空の欄に写す」のままで、FR-013・FR-014（列ごとに、欄がすべて空のときの1回だけ。S-07）と食い違っていた | Goal と Independent Test を S-07 の形に直した |
| I3 | Inconsistency | LOW | tasks.md の Phase 7 の Goal・Independent Test・Checkpoint | 見込みの「行の番号」と、`--places` の当てる前の見込み（FR-017）が書かれていなかった | 足した |
| U3 | Underspecification | LOW | data-model.md の 4 の 7 | 片付けで新しい一時のテーブルを必ず消すと読め、「要るものだけ作る」（R-03・SC-004）と食い違って読めた | 「作ったときは消す」にした |
| U4 | Underspecification | LOW | contracts/migrate-import.md の 4 の 2 | 「2 の見込み」が、同じ箇条の番号か節の番号か分かりにくかった | 「この契約の 2 の『当てる前の見込み』」にした |

- 見送ったもの（LOW）: spec の Clarifications の 1・3 は、Nao が承認した「空なら写す」の言葉のまま残した（決めたことの記録なので）。S-07 がそれを狭めることは、spec の Assumptions と plan の S-07 に書き、関門1で Nao が決める。
- data-model.md の制約のある列（`tags.csv.名前`・`tags.name`・`tags.sort_order`・`tags.created_at`・`tags.updated_at`・`izakaya_tags`・`izakayas.description`・`izakayas.updated_at`）は、実装のタスク（T012・T020・T021・T029）が引いたまま。`tags.csv.名前` の決まりに足した `|` と NFKC の確かめは、data-model.md の 1.2 と T015・T020 で同じ。
- 憲法との食い違い: 無し（行の番号と店の番号は FR-020 が出してよいとするもので、値は出さない〈III〉。足す文は今までどおり1つのまとまり〈II〉）。
- 数: 要件 24（FR）・測る基準 6（SC。うち SC-006 はマージの後の T046・T047）、タスク 48、要件の対応 100%、CRITICAL 0・HIGH 0、MEDIUM 1・LOW 3 を直した。関門1の選択は S-01〜S-08、チェックリストは 18 項目。
