---

description: "Task list for F11 西成おぢの質問と答えに変化を持たせる"
---

# Tasks: 西成おぢの質問と答えに変化を持たせる（F11）

**Input**: Design documents from `specs/011-oji-variety/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-07、R-01〜R-15）, data-model.md, contracts/http.md・gemini.md・screens.md, quickstart.md

**Tests**: 憲法 VI と FR-022 がテストを求めている。乱数と時刻を固定した純粋な関数の単体テスト（時の情報と祝日・題材とつまみの選び方・文書の読み解き・並びの混ぜ方・要求の組み立て・答えの検査）、D1 の結合テスト（前回の質問・持ち分の文・`batch` の原子性・足す列）、経路のテスト（contracts/http.md の状態の一覧のすべて）、US ごとの E2E（合成データ。Gemini は差し替え）を、実装の前に書き、失敗することを確かめる。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - **済み**:
>   - spec と clarify（2026-12-17 Nao。きまぐれは1問目の画面・近道は回数に数えない・考える量は最初から low・題材は店データにある軸だけ）。
>   - plan の決める点 S-01「出す」・S-02「祝日も入れる」（2026-12-17 Nao）。
>   - plan の S-03・S-05・S-06・S-07 を Nao が承認（2026-12-17「5列の中身をおしえて、あとはおけ」）。
>   - S-04（マイグレーション 0004 の5列）を Nao が承認（2026-12-17「承認」）。
>   - 設計に関わっていないエージェントの独立したレビュー（高 2・中 6・低 9）を受けて反映した（この文書の最後）。
>   - 1人1日の上限を20回から10回に下げる（2026-12-17 Nao「1日10回に下げる」。S-08・FR-021a）。
>   - `/speckit-analyze`（2026-12-17）: CRITICAL 0・HIGH 0。見つけた MEDIUM 2・LOW 3（FR-021 に古い上限の20回が残っていた、research.md R-11 の確かめの順が古いままだった、明示の番号が無い要件〈FR-003・FR-007〉、足す列の制約の明示の引用が無かった、「1問目の後だけ」の言い方の残り）を直した。FR-001〜FR-024（FR-008a・FR-021a を含む）と SC-001〜SC-007 のすべてに、対応するタスクがある。
>   - 2026-12-17 Nao が `checklists/review.md` の 16 項目すべてを OK と判定した（チャットで「全部OK」。Claude がファイルに写した）。
>   - 関門1を通った（2026-12-17）。実装に入るかどうかは、Nao に確かめてから決める。
>
> **共通の決まり**
>
> - F10 の tasks（`specs/010-oji-consult/tasks.md`）の「共通の決まり」をそのまま守る（依存を足さない、「（Nao）」「（CI）」の扱い、push の前に流す検査、E2E はその Phase で触った spec だけ、`uniqueGoogleSub` の新しい人でログインする、実データの形をステージした差分に入れない）。
> - E2E の spec のファイルは `e2e/oji-variety.spec.ts`。F10 の `e2e/oji-consult.spec.ts` は、変化を入れても通るように直す（固定の文で待たない）。
> - 乱数と時刻に触れる処理は純粋な関数にし、経路の関数だけが `new Date()` と乱数の関数を作って渡す（plan の Structure Decision）。
> - 口調の文書の「3. 使わない書き方」「4. 守ること」は変えない。新しい見本・近況のお題・題材・待つ間の一言・ボタンと知らせの文言は、案を Nao に見せて承認を得る（「（Nao）」のタスク）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- 経路: `app/routes/`。おぢの決まり: `app/lib/oji/`。画面: `app/components/oji-sheet.tsx`。辞書: `app/i18n/ja.ts`・`en.ts`。
- 単体と結合のテスト: `test/`（`test/oji-*.test.ts(x)`）。E2E: `e2e/`。

---

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 ブランチ `feat/f11-oji-variety` を main（cd3c489 以降）に合わせ、`pnpm install`・`pnpm db:reset`・`pnpm test` が今の状態で通ることを確かめる（依存は足さない）

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: どのストーリーも使う部品（乱数・時の情報・文書の読み解き・選び方・足す列・要求と答えの形）。

### テスト（先に書いて失敗を確かめる）

- [X] T002 [P] `test/oji-random.test.ts`: 種を固定した `mulberry32` の決まった列、重み付きの選び方（重み0を選ばない・除外）、Fisher–Yates の混ぜ方が並びを保ったまま全要素を含むこと（research.md R-02・R-07）
- [X] T003 [P] `test/oji-time-of-day.test.ts`: 日本時間の曜日（平日・土曜・日曜祝日）・時間帯の境目（4:59・5:00・10:59・11:00・15:59・16:00・17:59・18:00・22:59・23:00）・季節の境目、2026〜2028年の祝日の一覧（振替休日・国民の休日・春分と秋分を含む）との一致（FR-005、research.md S-02・R-04、data-model.md の 4）
- [X] T004 [P] `test/oji-voice-config.test.ts`: `oji-topics.md` と `oji-voice.md` の読み解き（題材・関わるタグ・時の重み、つまみの選べる値、「6. 近況のお題」）、重みが 0.5〜3 で 0 が無いこと、関西弁・半角カタカナ・長さに選ぶ値があれば落ちること、「5. 見本」に質問の見本が無いこと（FR-001・FR-008、research.md S-05）
- [X] T005 [P] `test/oji-variety.test.ts`: `planVariety` が題材を3つ重ならずに選ぶ・前回の1問目の題材を除く・選択肢の数が 2〜5（おまかせの問は 2〜4）・おまかせは問ごとに 1/3・つまみとお題を選ぶ、種を変えると結果が変わる、時の重みで題材が選ばれやすくなること（重みは 0 にしない）、1,000 回の偏り（FR-002〜FR-004・FR-008・FR-008a・FR-013、research.md R-03・R-04、data-model.md の 2 の `OjiVariety.topics`・`OjiVariety.choiceCounts`〈2〜5、おまかせの問は 2〜4〉・`OjiVariety.omakase`・`OjiVariety.knobs`・`OjiVariety.greetingTopic`・`OjiVariety.time`）
- [X] T006 [P] `test/oji-prompt.test.ts` に足す: 要求に時の情報・題材とタグ・選択肢の数・おまかせ・つまみ・近況のお題・前回の質問（資料の欄の中）が入ること、口調の見本の質問の文が入らないこと（SC-002）、考える量が `low`・出力の上限が質問 2,048・おすすめ 3,072、ユーザーの値を持てない型のまま（FR-005〜FR-007、contracts/gemini.md の 1〜3）
- [X] T007 [P] `test/oji-output.test.ts` に足す: `reaction` の検査（60 字・禁止の印・絵文字の決まり。合わなければ反応だけ null）、おまかせの文と重なる選択肢で落ちること、pick は1店・others は 0〜3 店で載っている店の番号だけ（contracts/gemini.md の 4、research.md R-06・R-09）
- [X] T008 [P] `test/db/oji-consultations.test.ts`（ローカル D1）に足す: 足す5列の既定値と F10 の行の読み、`variety_json` の記録、前回の質問の1回の読み（他人の相談・今の相談・断った相談・言語の違う相談を含まない）、きまぐれと「ほかの店も」の持ち分の文が同時の2回で1回分だけ取れること、「ほかの店も」の1回目と2回目が重なっても同じ店を2度記録せず `position` がぶつからず回数とトークンが両方残ること、きまぐれの相談の `endConsultation` が何も変えないこと、反応の `UPDATE` が他人と終わった相談に書かないこと、`batch` の途中の失敗で何も残らないこと（data-model.md の 3）
- [X] T009 [P] `test/oji-log.test.ts` に足す: `step` の pick・others と `result` の none・exhausted、1行に文が入らないこと（research.md R-13）

### 実装

- [X] T010 `prisma/schema.prisma` に5列を足し、`prisma migrate diff` で `migrations/0004_oji_variety.sql` を作る。中身が `ALTER TABLE … ADD COLUMN` の5つだけで、テーブルの作り直しが無いことを確かめる。`node scripts/check-migrations.ts` が通ること（data-model.md の 1 の `OjiConsultation.kind`〈既定 normal、値は normal・pick〉・`OjiConsultation.varietyJson`〈NULL 可〉・`OjiConsultation.othersCount`〈既定 0、0〜2〉・`OjiConsultationTurn.reaction`〈NULL 可〉・`OjiRecommendation.round`〈既定 0、0〜2〉）
  - 記録（2026-12-17、実装の作業）: `prisma migrate diff` の出力は、`oji_consultation_turns` の `reaction` だけが `ADD COLUMN` で、既定値つきの NOT NULL の4列（`kind`・`others_count`・`round`）のために `oji_consultations` と `oji_recommendations` の作り直し（RedefineTables）になった。止めて判断を待つ。代わりに `ALTER TABLE … ADD COLUMN` の5つだけを手で書いた案を `migrations/0004_oji_variety.sql` に置き（未承認）、`node scripts/check-migrations.ts` の6項目（スキーマとの食い違いが無いことを含む）が通ることと、`pnpm db:reset` で当たることを確かめた。採るかどうかは未決
  - 決定（2026-12-17、メインのセッション）: 手書きの案を採る。Nao が承認したのは「足すだけの5列、作り直し無し」（S-04）で、`prisma migrate diff` の出力（作り直し）はそれに反する。SQLite の `ADD COLUMN … NOT NULL DEFAULT` は既存の行に既定値が入り、`check-migrations.ts` の食い違いの検査で schema.prisma と一致することを確かめた。data-model.md・plan.md の「`prisma migrate diff` で作る」に、0004 は手で書いた旨を足した
- [X] T011 （T010 の後）`pnpm db:reset` で 0004 を当て、T008 の列のテストが列の分だけ通ることを確かめる
- [X] T012 [P] `app/lib/oji/random.ts`（乱数の関数・重み付きの選び方・混ぜ方）を作り、T002 を通す
- [X] T013 [P] `app/lib/oji/time-of-day.ts`（`timeOfDayJst`・`isJapaneseHoliday`）を作り、T003 を通す
- [X] T014 `app/lib/oji/oji-topics.md` の案と、`oji-voice.md` の「1. つまみ」の選ぶ値の列・「5. 見本」の書き換え・「6. 近況のお題」の案を書く（題材は research.md R-05 の6つ。「公衆トイレ」は入れない）
- [X] T015 （Nao）T014 の文書の案（新しい見本・近況のお題・題材の名前）を Nao に見せて承認を得る
  - 記録（2026-12-17）: Nao がチャットで「この文案でOK」と答えた（題材6つ・口調の見本・相談ごとに選ぶ値・近況のお題10個。3374e91 の文書のまま）
- [X] T016 `app/lib/oji/voice-config.ts`（`?raw` で読み、起動のとき1回だけ読み解く）を作り、T004 を通す
- [X] T017 `app/lib/oji/variety.ts`（`planVariety`・`parseVariety`。data-model.md の 2 の `OjiVariety` の各項目と制約）を作り、T005 を通す
- [X] T018 `app/lib/oji/prompt.server.ts`・`output.server.ts`・`gemini-client.server.ts` を contracts/gemini.md どおりに変える（mode・材料・low・上限・反応・pick・others の検査）。T006・T007 を通す（FR-007・FR-009・FR-010）。F10 のテストのうち、考える量 `minimal` と出力の上限 512・768 を確かめている `test/oji-prompt.test.ts` の箇所を、新しい値に直す
- [X] T019 `app/lib/oji/consultations.server.ts` に、前回の質問の読み・`variety_json` の記録・きまぐれと回の持ち分・反応と回の記録の文を足す（T011 の後）。T008 を通す
- [X] T020 [P] `app/lib/oji/oji-log.server.ts` と `request.server.ts`（pick・others の本文）を変え、T009 を通す
- [X] T020a [P] 1人1日の上限を10回にする（FR-021a）: 先に `test/db/oji-consultations.test.ts`・`test/oji-sheet-errors.test.tsx`・`test/db/oji-records.test.ts` の上限の値と、`e2e/helpers/oji.ts` の上限の知らせの文（「1人1日10回まで」「up to 10 times a day」）を直して失敗を確かめ、`app/lib/oji/limits.ts` の `OJI_USER_DAILY_LIMIT` を 10 にして通す
- [X] T021 `app/lib/oji/gemini-client.e2e.server.ts` に、mode ごとの差し替えの答え（`choiceCount` の数の選択肢で試しの答えを先頭・題材に応じた質問・反応・1店・0〜3店・0店）を足し、E2E のビルドだけで使う `app/lib/oji/variety.e2e.server.ts`（決まった組）を足す（data-model.md の 6）。E2E のビルドに本物の呼び出しと本物の乱数の選び方が入らず、staging と本番のビルドに差し替えが入らないことの検査が通ること

  - 記録（2026-12-17、実装の作業）: 差し替えの答え（`choiceCount` の数・試しの答えを先頭・題材の質問・反応・「反応を崩す」・pick の1店・others の2店）と `variety.e2e.server.ts`・別名を足し、`test/oji-e2e-stubs.test.ts` で確かめた。E2E のビルドの検査（`--expect-present`）は通った。残り: 「others の2回目は 0 店（none）」の目印（差し替えが見てよい材料に回の番号が無く、決め方が data-model.md に無い）と、このコンテナに Chromium が無くて E2E を流せていないこと
  - 決定（2026-12-17、メインのセッション）: 「0 店（none）」の目印は、回の番号ではなく3問目の試しの答え「ほかは無し」（英語 "No others"）にした（契約を変えないため）。3問目の選択肢は「反応を崩す」「ほかは無し」を先頭に置く。others で3問目の答えがそれなら 0 店を返す。ふつうのおすすめは変えない。`test/oji-e2e-stubs.test.ts` に2件足し、実装の前に失敗することを確かめた。data-model.md の 6 を直した。E2E は CI で流す
**Checkpoint**: 部品がそろう。F10 の単体・結合・E2E（`e2e/oji-consult.spec.ts`）は、T018 で直した値の箇所のほかは、そのまま通る。

---

## Phase 3: User Story 1 - 相談するたびに、違う質問と選択肢が出る (Priority: P1) 🎯 MVP

**Goal**: 相談の始めに選んだ題材・選択肢の数・おまかせ・つまみ・時の情報・前回の質問で、質問と選択肢が毎回変わる。

**Independent Test**: 経路のテストで、始める口と答える口が `planVariety` の結果と時の情報を要求に入れ、記録の `variety_json` を後の要求で読み直すことを確かめる。E2E で題材に応じた質問が順に出ることを確かめる。

- [X] T022 [P] [US1] `test/oji-consultations-route.test.ts` に足す: 始める口が前回の質問を回数の文より前に1回読み、`planVariety` の結果を記録し、二重送信では読んだ値を使わないこと（FR-002・FR-006、research.md R-08）
- [X] T023 [P] [US1] `test/oji-answers-route.test.ts` に足す: 答える口が記録の `variety_json` を読み直し（引き直さない）、要求の時の情報をその要求の時刻で計算し、おまかせの問ではサーバーが辞書の `oji.omakaseChoice` を最後に足すこと。形の合わない `variety_json` ではつまみ・題材なしの要求にすること（FR-004・FR-005、data-model.md の 2）
- [X] T024 [US1] `e2e/oji-variety.spec.ts` を作り、US1 の E2E（決まった組で、題材に応じた質問が順に出る・2問目におまかせの選択肢が最後に出る）を日本語と英語で書く
- [X] T025 [US1] `app/routes/oji-consultations.ts` と `app/routes/oji-answers.ts` を変え、`app/i18n/ja.ts`・`en.ts` に `oji.omakaseChoice` を足す（T045 で Nao が承認した文言）。答える口は `kind = 'pick'` の相談に、照らし合わせより前に 409 を返す。T022〜T024 を通す
- [X] T026 [US1] `e2e/oji-consult.spec.ts` を、質問と選択肢が変わっても通るように直す（固定の文でなく、役割と数で待つ）
  - 記録（2026-12-17、実装の作業）: T022・T023 を先に書き、実装の前に落ちることを確かめた（T022 は7件・T023 は5件）。経路のテストは `crypto.getRandomValues` を差し替えて乱数を決め（既定は 0.99 で、おまかせ無し・選択肢5個）、期待値は同じ乱数で `planVariety` を呼んで作る。T025 の後、`pnpm test`（`test/db/oji-records.test.ts` の `variety_json` の期待を文字列に直した）・`pnpm typecheck`・`pnpm check:forbidden`・両方のビルドの検査が通った。E2E の差し替えの選択肢は data-model.md の 6 の数（1問目5個・2問目3個＋おまかせ・3問目4個）に合わせて、ふつうの答え2つを先頭にした。`scripts/check-build-artifacts.ts` の `--expect-present` に、本物の `planVariety` だけが持つ文（「1問目の題材を選べない」）が E2E のビルドのサーバーの出力に無いことの確かめを足した（引数は変えていない）。このコンテナに Chromium が無いため、T024・T026 の E2E は流していない（型の確かめと読み合わせだけ）

**Checkpoint**: US1 だけで、相談ごとに違う流れの質問が出る。

---

## Phase 4: User Story 2 - 答えるたびに、おぢがひとこと反応する (Priority: P1)

**Goal**: 2問目・3問目・おすすめの答えに反応の一言が付き、次の質問の上に吹き出しで出る。

**Independent Test**: 経路のテストで反応が応答に入り、答えた問の行に記録され、合わない反応は捨てて相談が続くことを確かめる（SC-004）。E2E で吹き出しが出ることを確かめる。

- [X] T027 [P] [US2] 経路のテストに足す: 応答の `reaction`、捨てたときの null、記録の場所（FR-009〜FR-012、contracts/http.md の 2）
- [X] T028 [P] [US2] `test/oji-sheet-reaction.test.tsx`: 反応の吹き出しが次の質問の上に出る、null なら出ない、読み上げの順（contracts/screens.md）
- [X] T029a [US2] `e2e/oji-variety.spec.ts` に US2 の E2E（反応の吹き出し・捨てた反応で相談が続く）を足し、失敗を確かめる
- [X] T029 [US2] 経路と `app/components/oji-sheet.tsx` を変え、T027・T028・T029a を通す。`rounds` の形に変わる `test/oji-sheet-recommended.test.tsx` も直す
  - 記録（2026-12-17、実装の作業）: T027（`test/oji-answers-route.test.ts` に 23 件）と T028（`test/oji-sheet-reaction.test.tsx` の 11 件）を先に書き、実装の前に落ちることを確かめた（T027 は 23 件。今の答える口が反応を求めず、strict の形の検査で `reaction` の付いた答えが 502 になる・応答に `reaction` が無い。T028 は 10 件。吹き出しが無い・`ojiNextStateFrom` が無い・`rounds` が無い）。T029 で答える口が次の質問とおすすめでいつも反応を求め（`wantReaction`）、検査を通った反応を応答と答えた問の行に入れるようにした。おすすめの応答には contracts/http.md の 2 のとおり `othersLeft: 2`（`OJI_OTHERS_MAX` を `limits.ts` に足した）を入れた。シートは data-model.md の 5 の形（質問の `reaction`、おすすめの `consultationId`・`reaction`・`rounds`・`othersLeft`・`othersLoading`・`othersError`）にし、吹き出し（`data-oji-reaction`。おぢの小さな絵と文。`motion-safe` のときだけ動き、`motion-reduce:animate-none`）を質問の囲みの先頭とおすすめの見出しの後に置いた。おすすめは最初の回だけを描く（「ほかの店も」の回は US6）。辞書に文言は足していない。F10 の応答の期待（`reaction: null`・`othersLeft: 2`）と、シートのテストの状態の形（`oji-sheet-recommended`・`oji-sheet-focus`・`oji-sheet-session`）を直した。T029a の E2E（日英で、吹き出しの位置とフォーカス・「反応を崩す」で吹き出しが出ずに相談が続くこと）は、このコンテナに Chromium が無いため流していない（型の確かめと、差し替えの答え・画面の印との読み合わせだけ）。CI で流す

---

## Phase 5: User Story 3 - おすすめが一覧の先頭の店に偏らない (Priority: P2)

**Goal**: おすすめの要求に渡す店の並びを相談ごとに混ぜ、紹介文の無い店に印を付ける。

**Independent Test**: 要求の組み立ての単体テストで、種によって並びが変わり、全店が入り、紹介文の空の店に印が付くことを確かめる。偏りの大きさは staging で測る（SC-003）。

- [X] T030 [P] [US3] `test/oji-prompt.test.ts` に足す: 並びの混ぜ方と全店、紹介文が空の店の書き方（FR-014〜FR-016、research.md R-07）
- [X] T031 [US3] `app/lib/oji/prompt.server.ts` と答える口のおすすめの要求を変え、T030 を通す
  - 記録（2026-12-17、メインのセッション）: 並びを混ぜるのは答える口（乱数を作る経路）で、`shuffle(sources.izakayas, cryptoRandom())` を要求に渡す。テストは `test/oji-answers-route.test.ts` の「F11 US3」（乱数で並びが変わり全店が1回ずつ入る・次の質問では乱数を使わない。実装の前に並びが同じで失敗）と、`test/oji-prompt.test.ts` の紹介文が空の店の印（空白だけの紹介文に印が付かず失敗 → `trim` を足して通した）

---

## Phase 6: User Story 4 - 待つ間の一言が毎回変わる (Priority: P3)

**Goal**: 考えている間の表示を、辞書の束からブラウザで選ぶ。

- [X] T032 [P] [US4] `test/oji-sheet-thinking.test.tsx`: 待つたびに束の中の文が出る（乱数を差し替えて確かめる）、読み上げの文が束の文になる（FR-017、research.md R-14）
- [X] T033 [US4] `app/i18n/ja.ts`・`en.ts` に `oji.sheet.thinkingPhrases`（日英 6 文ずつ。T045 で Nao が承認した文言）を足し、`oji-sheet.tsx` を変えて T032 を通す
  - 記録（2026-12-17）: 考え中の状態に一言の番号（`phrase`）を持たせ、`ojiLoadingState` が入るたびに選ぶ（`OjiSheet` の `random`、ふだんは `Math.random`）。読み上げの欄は `OjiThinkingStatus` に分けた。束は配列なので、`test/i18n.test.ts` の「道筋を省略せずに書かなくてよいキー」に `oji.sheet.thinkingPhrases` を足した（日英の数と空でないことは T032 が確かめる）。E2E の考え中の確かめ（`e2e/oji-consult.spec.ts`）は、束のどれか1つとの一致に変えた。T032 は実装の前に、`thinkingPhrases` と `ojiLoadingState` が無いことで落ちるのを確かめた

---

## Phase 7: User Story 5 - 質問を飛ばして、おぢにおまかせで1軒すすめてもらう (Priority: P2)

**Goal**: 1問目の画面の「おぢのきまぐれ」で、質問を飛ばして1店をすすめる。回数に数えない。

**Independent Test**: 経路のテストで contracts/http.md の 3 の状態の一覧のすべて（使える時・二重送信・他人・未ログイン・1問目の後でない・Gemini の失敗）を確かめる。E2E でボタンから1店のおすすめと詳細・旅程表への追加を確かめる。

- [X] T034 [P] [US5] `test/oji-pick-route.test.ts`: contracts/http.md の 3 の状態の一覧のすべて（401 を含む）、回数に数えないこと、きまぐれにした相談に答える口が書き換えた答えでも 409 を返し相談を `rejected` にしないこと（FR-018・FR-019、research.md R-10）
- [X] T035 [P] [US5] `test/oji-sheet-pick.test.tsx`: ボタンが1問目の画面にだけ出る、送っている間に止まる、フォーカスの移り方（contracts/screens.md）
- [X] T036a [US5] `e2e/oji-variety.spec.ts` に US5 の E2E（1問目のきまぐれ → 1店 → 詳細と旅程表への追加）を足し、失敗を確かめる
- [X] T036 [US5] `app/routes/oji-pick.ts` を作り、`app/routes.ts` に足す。`oji-sheet.tsx` と辞書の `oji.pick.*`（T045 の文言）を足して T034・T035・T036a を通す
  - 記録（2026-12-19、実装の作業）: T034（`test/oji-pick-route.test.ts` の 44 件。前の試みの下書きを契約と読み合わせ、Gemini を2回差し替えたときに fetch の数が前の呼び出しを含む確かめだけを、Gemini の要求の数で確かめるように直した）と T035（`test/oji-sheet-pick.test.tsx` の 18 件）を先に書き、実装の前に落ちることを確かめた（T034 は `app/routes/oji-pick` が無くて読み込みで失敗、T035 は 17 件が `oji.pick` と `ojiPickStateFrom` が無くて失敗）。きまぐれの口は `claimPick` → 相談（言語・選んだ値）と店・旅程表を読む → Gemini（`recommend`・`pick`、やりとりは渡さない、店の並びは混ぜる、つまみは記録のもの）→ `recordRecommendations`（`round = 0`）の順。持ち分を取った後の相談は `kind = 'pick'` で `endConsultation` が変えないので、Gemini の失敗・載せている店が 0 件・記録の失敗の後始末は、kind で絞らない今の `settleConsultation` で `failed` にする（文は足していない）。載せている店が 0 件の確かめは持ち分を取った後（答える口と同じく `failed`。契約の一覧に無い場合なので、答える口に合わせた）。シートは1問目の選択肢の欄の後ろに、線で区切った副のボタン（outline・高さ 44px）を置き、押すと考え中（`step: "pick"`）にして `/oji/pick` を呼び、200 をおすすめの状態（`ojiPickStateFrom`。反応はいつも null）にして見出しへフォーカスを移す。辞書は `oji.pick.button`（「おぢのきまぐれ」／"Oji's pick"）だけを足した。T036a の E2E（日英でボタン → 1店・2問目と3問目に無い・詳細へ・旅程表に追加・口の 409／401／ほかの人の 404）は、このコンテナに Chromium が無いため流していない（型の確かめと、差し替えの答えとの読み合わせだけ）。CI で流す

---

## Phase 8: User Story 6 - おすすめの後に、ほかの店も見せてもらう (Priority: P2)

**Goal**: おすすめの後の「ほかの店も」で、すすめた店を除いた 1〜3 店を出す。1相談2回まで、回数に数えない。きまぐれの後も1店ずつ（S-01）。

**Independent Test**: 経路のテストで contracts/http.md の 4 の状態の一覧のすべて（recommended・none・exhausted・二重送信・失敗しても回を使う）を確かめ、すすめた店が出ないことをサーバーの側で確かめる（SC-005）。

- [X] T037 [P] [US6] `test/oji-others-route.test.ts`: contracts/http.md の 4 の状態の一覧のすべて（401 を含む）と確かめの順（`exhausted` は持ち主・状態・回の後）、使い切りは Gemini を呼ばずに 200、0 店は none、失敗しても回を使い状態は recommended のままで本文に `othersLeft`、きまぐれの後は1店ずつ、記録できた店だけを返すこと（FR-020・FR-021、research.md S-01・R-11）
- [X] T038 [P] [US6] `test/oji-sheet-others.test.tsx`: 前のおすすめを残したまま続きに出す、残りの回数、使い切りの知らせ、フォーカスの移り方（contracts/screens.md、data-model.md の 5）
- [X] T039a [US6] `e2e/oji-variety.spec.ts` に US6 の E2E（ふつうの相談で2回・使い切り・きまぐれの後の1店・0 店の知らせ）を足し、失敗を確かめる
- [X] T039 [US6] `app/routes/oji-others.ts` を作り、`app/routes.ts` に足す。`oji-sheet.tsx` と辞書の `oji.others.*`（T045 の文言）を足して T037・T038・T039a を通す
  - 記録（2026-12-19、実装の作業）: T037（`test/oji-others-route.test.ts` の 48 件）と T038（`test/oji-sheet-others.test.tsx` の 35 件）を先に書き、実装の前に落ちることを確かめた（T037 は `app/routes/oji-others` が無くて読み込みで失敗、T038 は 34 件が `oji.others` と `ojiOthersLoadingState`・`ojiNextOthersRound` が無くて失敗）。ほかの店もの口は、data-model.md の 3.4 の `readOthersSources`（相談・やりとり・すすめた店・載せている店とタグを1回の `batch` で読む。どの文も持ち主が条件。載せている店を読む2文は `readRecommendSources` と共通にした）→ 404・409 → 残りの店が 0 なら `exhausted` → `claimOthersRound` → Gemini → `recordOthers` の順。Gemini の失敗と、やりとりの答えが読めない（本来は起きない）ときは、`recordOthers` を店なしで呼んで回数とトークンだけを足す（状態は recommended のまま）。409 の本文の `othersLeft` は、状態や回が合わないときは読んだ `others_count` から、持ち分を取れなかったとき（重なった要求が先にその回を使った）はその回を使った後の残りにした。D1 が投げたときの 500 の本文にも、持ち分を取った後なら `othersLeft` を入れた。シートは、「ほかの店も」を送っている間もおすすめの状態のまま（`othersLoading`）で、待つ間の一言の番号はフックが持ち、ボタンの下の `role="status"` に出す。次に決めたこと: 回の見出しの `{n}` は回の並びの番号（失敗した回は数えない。サーバーの `round` ではない）。409 も失敗の知らせを出す（`othersLeft` に合わせてボタンを直す）。応答の無い失敗は、時間切れと通信の失敗を分けられないので、どちらも1減らす。最後の回が `exhausted` ならボタンを出さない（押しても同じ知らせになるため）。おすすめの見出しへ移すのは相談が替わったときだけにした（「ほかの店も」の描き直しで見出しへ戻さないため）。辞書は `oji.others.button`・`round_heading`・`exhausted`・`failed`（T045 の文言のまま）。T039a の E2E（日英でふつうの相談の2回と見出しへのフォーカス・2回でボタンが消える・きまぐれの後の1店ずつ・日英で 0 店の知らせ・口の 400／409／401／ほかの人の 404）は、このコンテナに Chromium が無いため流していない（型の確かめと、差し替えの答えとの読み合わせだけ）。CI で流す

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T040 [P] `docs/architecture.md` の 4 節（URL の表に2つの口・1人の上限10回）・7 節と 9 節（1人の上限10回）・8 節（ログの `step`・`result`）・11 節（E2E の選ぶものの差し替え）・14 節（足す列）を直す
  - 記録（2026-12-19、実装の作業）: 版を 0.12 にし、今のコードに合わせて直した。4 節は `POST /oji/pick`・`POST /oji/others` の行を足し、始める口と答える口の行に上限10回・おまかせの文・`reaction`・`othersLeft`・きまぐれの相談への 409 を足した。7 節は Gemini に足して送る値（時の情報の言葉・題材とタグ・選択肢の数・つまみ・近況のお題・同じ人の前回の質問の文）と、考える量 low・出力の上限 2,048／3,072・打ち切り 8 秒のまま・上限10回と近道を数えないこと、CSP を変えていないことを書いた。8 節は `step` の `pick`・`others` と `result` の `none`・`exhausted`、9 節は上限10回と「ほかの店も」の回数の定数、11 節は `variety.e2e.server.ts` の決まった組・差し替えの Gemini の目印の答え（「反応を崩す」「ほかは無し」）・ビルドの出力の検査の F11 の項目、14 節は足した5列・0004 を手で書いたこと・F11 の文の持ち主と持ち分の条件。冒頭の状態に、staging で確かめるもの（quickstart の 7）を足した
- [X] T041 [P] `docs/poc/2026-11-14-cost-estimate.md` を v0.5 にし、F11 の節（low の費用・近道の費用）を足す（FR-023）
  - 記録（2026-12-19、実装の作業）: 第3章に「西成おぢの変化（F11）」の節を足した。数値は spec の Clarifications・FR-021a・FR-023・SC-006 と research.md S-06〜S-08 にあるものだけ（2026-12-17 の staging の実測〈1相談 入力約14,000・出力約400〉、minimal のままなら約0.0057ドル、low で約0.0087ドル〈約575相談〉、きまぐれ約0.0045ドル、「ほかの店も」1回約0.0038ドル、最大約0.016ドル〈約310相談〉・きまぐれの相談の最大約0.012ドル、1回の最悪約0.0077ドル、上限10回で1人の月の最大約2.6〜4.8ドル）。呼び出しごとの内訳と、low の考える分の実際のトークンの数、近道1回の実際の費用は「未測定」として staging で確かめる（quickstart の 7）と書いた。F10 の節は、上限と考える量が F11 で変わった旨の注だけを足した
- [X] T042 [P] `docs/deviations.md` の A-005 と ROADMAP の F11 の欄を、決まったことに合わせる
  - 記録（2026-12-19、実装の作業）: 差分台帳を v0.32 にし、A-005 に、2つの口の URL・記録に足した5列（0004。足すだけ）・1人1日の上限10回（FR-021a）・きまぐれの後の「ほかの店も」は1店ずつ（S-01）・曜日に祝日を入れること（S-02）と、それぞれを決めた日と出典（plan の S-01〜S-08）を書き足した。ROADMAP の F11 の欄は、差分台帳を書き足したこと（v0.31・v0.32）と、文案の承認（T015・T045。2026-12-17）を書いた。状態は「作業中」のまま（マージの前）
- [ ] T043 `e2e/screenshots.spec.ts` に、反応の吹き出し・きまぐれ・「ほかの店も」の撮影を足し（390px とパソコン、日英）、`specs/011-oji-variety/screenshots/` に撮る（SC-007）
  - 記録（2026-12-19、実装の作業）: 撮影の spec は書いた。撮るのは残り（このコンテナに Chromium が無いため）。`e2e/screenshots.spec.ts` に `@f11` の撮影 16 枚（contracts/screens.md の撮影の4つ〈反応の吹き出しのある2問目 `reaction`・1問目のきまぐれのボタン `pick-button`・きまぐれのおすすめ `pick`・「ほかの店も」を1回押した後 `others`〉× スマホとパソコン × 日英。名前は `oji-<state>-<sp|pc>-<ja|en>.jpg`）を、F10 の撮影と同じ形で足し、状態を開く部品 `e2e/helpers/f11-screens.ts`（F10 の `openF10State` で1問目かおすすめまで開いてから操作する）を足した。`pnpm typecheck` が通り、`playwright test --project screenshots --list --grep @f11` で 16 件が並ぶことを確かめた。撮るのは撮影専用の CI（`.github/workflows/screenshots.yml`。手動で、撮るブランチに `feat/f11-oji-variety`、`grep` に `@f11` を渡す。画像は artifact `screenshots` に7日残る）か、手元の PC の `SCREENSHOTS_DIR=specs/011-oji-variety/screenshots pnpm screenshots --grep @f11`
- [X] T044 CPU の目安を手元で測る（quickstart の 4。おすすめの要求の組み立てが F10 から大きく増えていないこと。FR-024）
  - 記録（2026-12-19、実装の作業）: `test/node/oji-cpu-estimate.test.ts` に F11 の目安を足した（合否にしない）。合成の 155 店のおすすめの要求を、F10 の形（今の組み立ての関数に F10 と同じ材料を渡したもの。並びはそのまま・つまみなし・反応なし）と F11 の形（答える口と同じく `shuffle` で毎回並びを混ぜる・時の情報・つまみ3つ・反応の一言を求める）で交互に 100 回ずつ組み立て、JSON にするまでの時間を Node 26.14.0 で3回計った: F10 の形 0.530・0.450・0.753 ms、F11 の形 0.556・0.486・0.677 ms（比 1.05・1.08・0.90）。本文は 22,400 文字から 22,511 文字。大きくは増えていない。同じ実行の F10 の目安（組み立て 0.52〜0.62 ms、答えの検査 0.05〜0.06 ms）は、F10 の記録（0.987 ms・0.089 ms）と計った時と環境が違うので、比べるのは同じ実行の中の比だけ。本当の CPU 時間は、マージの後に staging の Workers Logs で確かめる（quickstart の 7、T050）
- [X] T045 （Nao）辞書に足す文言（おまかせ・待つ間の一言・2つのボタン・知らせ）の日英の案を Nao に見せて承認を得る。Phase 2 の T015 と一緒に聞き、T025 より前に済ませる
  - 記録（2026-12-17）: Nao がチャットで「この文案でOK」と答えた。承認した文言（日本語／英語）:
    - `oji.sheet.thinkingPhrases`: おぢが考え中…／おぢが、店の一覧をめくってるヨ…／おぢが、腕を組んで考えてるヨ…／おぢが、うーんと、うなってるヨ…／おぢが、思い出してるトコ…／おぢが、メモを見返してるヨ…。英語は同じ順で Oji is thinking… / Oji is flipping through the shop list… / Oji is mulling it over… / Oji is humming and hawing… / Oji is trying to remember… / Oji is checking the notes…
    - `oji.omakaseChoice`: おぢにおまかせ／Up to Oji
    - `oji.pick.button`: おぢのきまぐれ／Oji's pick
    - `oji.others.button`: ほかの店も／Show me others
    - 「ほかの店も」の回の見出し: ほかのおすすめ その{n}／More picks ({n})
    - `oji.others.exhausted`: おぢがすすめられる店は、もう全部出したヨ。／Oji has no more shops to suggest.
    - 「ほかの店も」の失敗: ほかの店を探せませんでした。前のおすすめは残っています。／Oji couldn't find more shops. Your earlier picks are still here.
- [X] T046 設計に関わっていないエージェントに、実装の差分を独立してレビューしてもらい、指摘を直す
  - 記録（2026-12-19）: 独立したレビュー（origin/main との差分の全部）の結果は、重大 0・中 0・軽微 4。直したもの: (1)「ほかの店も」を送っている間のボタンを `disabled` から `aria-disabled` に替えた（押したボタンからフォーカスがシートの外へ落ちないように。押しはフックが止める）。(4) contracts/http.md の 4 の none の行に、重なった回が先に記録したときはきまぐれの相談でも none になること（data-model.md の 3.5 のとおり）を書き足した。直さなかったもの: (2) フックの非同期の流れ（閉じた後の応答を捨てる・同時の押し）の単体テストは、E2E（CI）と純粋な関数のテストで確かめているので足さない。(3) 経路の「同時の2回」のテストが持ち分の文で負ける道を通らないことがある点は、test/db/oji-consultations.test.ts が文の重なりを直接確かめ、「ほかの店も」は Gemini の差し替えの中から同じ回を送るテストもあるので、足さない。あわせて、US6 で「ほかの店も」の下に2つ目の role=status ができ、F10 の E2E（考え中の欄）が2つに当たって落ちたので、シートの下の欄に目印 `data-oji-thinking` を付け、E2E はそれで選ぶようにした
- [X] T047 （CI）push の前の検査をすべて流し、全部の E2E を流して、feat のブランチの CI が通ることを確かめる
  - 記録（2026-12-19）: 18aa1e9 で push の前の検査（typecheck・forbidden・test・build と成果物の検査）がすべて通り、feat のブランチの CI（check・legacy-sql・e2e の全部）が通った。撮影（Screenshots の手動の実行、grep @f11）は 0af0566 で成功し、画像は Actions の成果物 screenshots にある（7日で消える）
- [X] T048 （Nao）関門2: 撮影と確かめの結果を見せて承認を得る。main へのマージは Nao が手でする
  - 記録（2026-12-19）: Nao がチャットで「承認」と答え、関門2を通した。main へのマージと staging の 0004 は、Nao が頼むまでしない

---

## Phase 10: Nao の準備とマージの後（staging の確認）

- [X] T049 （Nao）マージの後、staging の D1 にマイグレーション 0004 を当てる（戻せない。quickstart の 6）
  - 記録（2026-12-19）: Nao が main の `a2f8be0` で「Deploy staging」を動かし、成功した（run 50447300313）。0004 が staging の D1 に当たった
- [X] T050 （Nao）staging で quickstart の 7 を確かめる（SC-001・SC-003・SC-006・SC-006a、時間切れの増え方、CPU、費用）
  - 記録（2026-12-19）: Nao がチャットで「F11は確認OK」と伝えた。数値（件数・割合・時間・費用・CPU 時間）は伝えられていない
- [X] T051 T050 の結果を `docs/staging-checks.md` の F11 の節に写す。本番の 0004 はリリースのとき
  - 記録（2026-12-19）: `docs/staging-checks.md` の F11 の節に写した。費用と CPU 時間は、分かったら書き足す

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**: 関門1の後。
- **Foundational（Phase 2）**: Setup の後。すべてのストーリーを止める。テスト T002〜T009 を先に書く。T010・T011 は Nao の S-04 の承認の後。T015 は T014 の後、T016 の前。T019 は T011 の後。T021 は E2E を流す Phase の前。
- **US1（Phase 3）**: Phase 2 の後。MVP。
- **US2（Phase 4）**: US1 の後（答える口と `oji-sheet.tsx` を触る）。
- **US3（Phase 5）**: Phase 2 の後ならいつでも（`prompt.server.ts` を触るので、T018 の後）。
- **US4（Phase 6）**: Phase 2 の後。`oji-sheet.tsx` を触るので US2 の後に1つずつ。
- **US5（Phase 7）**: US1 の後。`oji-sheet.tsx` を触るので US4 の後。
- **US6（Phase 8）**: US5 の後（きまぐれの後の「ほかの店も」を確かめるため）。
- **Polish（Phase 9）**: 全ストーリーの後。T040〜T042 はいつでも。T045 は T015 と一緒に、T025 より前。
- **Phase 10**: 関門2とマージの後。

### Within Each User Story

- テストを先に書き、失敗することを確かめてから実装する。
- 同じファイル（`app/components/oji-sheet.tsx`・`e2e/oji-variety.spec.ts`・`app/i18n/ja.ts`・`en.ts`・`app/routes.ts`）を触るタスクは順に行う。

### Parallel Opportunities

- T002〜T009（別のファイル）。T012・T013。T020a。T022・T023。T027・T028。T034・T035。T037・T038。T040・T041・T042。

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1・2 を済ませる。
2. US1 を済ませ、差し替えの Gemini で、相談ごとに違う質問が出ることを E2E で確かめる。
3. US2（反応）と US3（偏り）で中身を、US5・US6 で近道を、US4 で待つ間を足す。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- 実装はサブエージェントに Phase を1つずつ渡す。「（Nao）」「（CI）」のタスクと、T046 の独立したレビューの依頼と反映は渡さない。
- 祝日の一覧（T003）は、内閣府の公表を Opus が見て確かめる。

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Verify tests fail before implementing
- Commit after each task or logical group（件名は `F11: …`）
- Stop at any checkpoint to validate story independently

---

## 独立したレビューで直したこと

2026-12-17、plan と tasks を、設計に関わっていないエージェントが読んで確かめた（読むだけ。高 2・中 6・低 9）。直したこと:

- **高**
  - 「ほかの店も」の2つの回が重なると、同じ店が2度出る・`position` がぶつかる・回数とトークンが残らない → 店の行は文の中で `position` を決め、同じ店を記録しない条件を足し、記録できた店だけを返す。回数とトークンは持ち主だけを条件に必ず残す（data-model.md の 3.4・3.5、T008・T037）。
  - E2E で乱数の選び方を決められず、F10 の E2E の試しの答えが消えることがある → E2E のビルドだけ、選ぶものを決まった組に差し替え、差し替えの Gemini は `choiceCount` に合わせて試しの答えを先頭に置く（data-model.md の 6、T021・T024）。
- **中**
  - 前回の質問に、断った相談と言語の違う相談が入りうる → 文の条件に足した（research.md R-08、T008）。
  - 選択肢の数の決まりが3か所で違った → 1つにそろえた（spec の FR-004、contracts/gemini.md の 4）。
  - 費用: 近道を使った相談が SC-006 の基準の外になることを明記し、きまぐれの見込みの違い（minimal と low）を書き分けた。1人が毎日上限まで使ったときの月の費用は Nao に確かめる。
  - 「ほかの店も」の確かめの順と、失敗の後の送り直し → 順を決め、失敗と 409 の本文に `othersLeft` を入れ、画面の合わせ方を書いた（contracts/http.md の 4）。
  - 書き換えた答えで、進行中のきまぐれの相談が `rejected` になりうる → 答える口がきまぐれの相談に先に 409 を返し、`endConsultation` に条件を足した（data-model.md の 3.3、T025・T034）。
  - F10 のテストの直しと、E2E を実装の前に書くことがタスクに無かった。文言の承認が実装より後だった → T018・T029 に直しを足し、T029a・T036a・T039a を分け、T045 を T025 より前にした。
- **低**: 列の数の書き違い（4列 → 5列）、承認の状態のずれ、spec の Key Entities と FR-013、テストのファイルの名前、差し替えのきまぐれの店の選び方、「1問目の後」の言い方、`variety_json` が読めないときのおまかせ、反応の `UPDATE` の条件、0004 の中身の確かめ・デプロイの手順の書き方・401 と英語の E2E・使わない旅程表の読み・止まったきまぐれの相談の扱い。
