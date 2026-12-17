---

description: "Task list for F10 西成おぢに相談"
---

# Tasks: 西成おぢに相談（F10）

**Input**: Design documents from `specs/010-oji-consult/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-08、R-01〜R-12）, data-model.md, contracts/http.md・gemini.md・screens.md, quickstart.md, oji-voice.md

**Tests**: 憲法 VI と plan の Constitution Check（VI）がテストを求めている。決まり（日本時間の日付・要求の本文・Gemini の答えの検査・プロンプトの組み立て・Gemini の呼び出しの結果の分け方・ログの1行）の単体テスト、D1 の文の結合テスト（回数の上限・二重送信・持ち主・`batch` の原子性）、2つの口の経路のテスト（contracts/http.md の 1 の状態の一覧のすべて）、ビルドと設定の検査のテスト、US ごとの E2E（合成データ。Gemini は差し替え）を、実装の前に書き、失敗することを確かめる。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - **済み**:
>   - ブランチ `feat/f10-oji-consult` の push と、下書きの PR #47（2026-12-16 Nao の「push して PR 作って」）。
>   - clarify（2026-12-16 Nao。上限5ドル・ログインユーザーだけ・選択肢で答える・掃除なし・1人1日20回と全体500回・Gemini 3.5 Flash-Lite・シートの案A・質問は毎回作る・認証は AI に渡さない・絵はリポジトリに入れる）。
>   - plan は、設計に関わっていないサブエージェントのレビュー（高 4・中 6・低 8）を受けて、全部を反映した。
>   - tasks は、設計に関わっていないサブエージェントのレビュー（高 2・中 8・低 13）を受けて、全部を反映した（この文書の最後）。
>   - `/speckit-analyze`（2026-12-16）: CRITICAL 0・HIGH 0・MEDIUM 0・LOW 1。LOW の1つ（要件の番号を書いていないタスクがあり、FR-002〜004・010・016・020・020a・024、SC-003・005 の対応が読み取りにくい）を直した。FR-001〜FR-027・SC-001〜SC-008 のすべてに、対応するタスクがある。
>   - 2026-12-16 Nao が処理の流れの図を見て plan を承認した（「3問きくで固定する。最後かはユーザーにきかない／必要なインデックスやカラムはこの実装で追加してOK／あとは承認」）。
>   - 2026-12-16 Nao が `checklists/review.md` の 23 項目すべてを OK と判定した（チャットで「全部 OK」。Claude がファイルと PR #47 の本文に写した）。
>   - 関門1を通った（2026-12-16）。
>
> **共通の決まり**
>
> - 依存を足さない（Gemini は `fetch` で呼ぶ。`@google/genai` を入れない。S-07）。shadcn/ui の `Sheet` は、今ある `radix-ui` を使う部品のファイルを足すだけ。ほかに依存が要りそうなら、止めて報告する。
> - 作業環境の外でする作業（Nao の承認・secret・Google AI Studio の設定・実機・GitHub の設定）は、説明の頭に「（Nao）」と書いた。そこで止まり、頼むことを Nao に伝える。
> - 「（CI）」のタスクは、Actions の「CI」を PR のブランチで動かす。feat のブランチへの push と CI は都度の確認が要らない（2026-12-13 Nao の許可。F7 から同じ扱い）。main へのマージは Nao が手でする。
> - push の前に、次を流す（CLAUDE.md）。
>   - `pnpm exec prisma generate`
>   - `node scripts/check-migrations.ts`
>   - `pnpm check:forbidden`
>   - `pnpm typecheck`
>   - `pnpm test`・`pnpm test:scripts`
>   - `CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts`
>   - ステージした差分に実データの形（`ChIJ|AIza|@gmail`）が無いこと（`git diff --cached | grep -E 'ChIJ|AIza|@gmail'` が何も出さない）。
> - E2E は、その Phase で足した・直した spec のファイルだけを流す（例: `pnpm build:e2e && PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e e2e/oji-consult.spec.ts`）。全部を流すのは T043 と T047。
>   - E2E の前に `pnpm db:reset` で手元の D1 を作り直す（マイグレーション 0003 を当てる）。
>   - Chromium を取れない環境では、E2E を流さず、回避もしない。CI に任せる。
>   - Gemini を呼ぶのはサーバー（workerd）なので、ブラウザの要求の差し替えでは止められない。E2E が本物の Gemini を呼ばないことは、E2E のビルドに本物の呼び出しのモジュールが入っていないこと（T012・T018 の `--expect-present` の検査）で守る。E2E は、ブラウザから `generativelanguage.googleapis.com` へ直接の要求が無いことだけを確かめる。
>   - 相談する E2E と撮影は、どれも `e2e/helpers/oji.ts` の部品で `uniqueGoogleSub` の新しい人としてログインする（1人1日20回に当たらないように。合成の旧ユーザーを使わない）。
>   - サイトの1日500回は、`pnpm db:reset` をしないまま E2E や撮影を何度も流すと当たる。E2E と撮影の前に、いつも `pnpm db:reset` をする。
> - Gemini の API キーの値は、チャット・コード・テスト・コミット・ログに書かない。手元で本物を試すときだけ `.dev.vars`（git は無視する）に Nao が書く。
>   - vitest は `.dev.vars` を読むので、Gemini に関わるテストは env の `GEMINI_API_KEY` を、偽の値（例 `test-gemini-key`）か「無し」に必ず上書きする（`test/izakaya-route.test.ts` が Maps のキーを上書きするのと同じ）。
>   - 差し替えた `fetch` は、`generativelanguage.googleapis.com` の想定の要求のほかは失敗にする（書き忘れで本物を呼ばないように）。
> - Gemini への要求は `OjiPromptInput`（contracts/gemini.md の 2）からだけ作る。`prompt.server.ts`・`gemini-client.server.ts` は、ユーザー・セッション・`Request`・`userContext` の型と値を import しない（FR-017b。T008 で確かめる）。
> - ログは R-10 の `type: "oji"` の1行と、今のふつうの要求の1行だけ。ユーザーの番号・相談の番号・本文・質問・選択肢・理由・トークン以外の Gemini の応答の中身を出さない（FR-022、憲法 III）。
> - D1 に書く処理は1つの文か `env.DB.batch`。Prisma のクライアントを要求の中で使わない。持ち主の確かめは書く文の条件の中（`user_id = ?`）。連鎖削除を使わない（憲法 II）。
> - テスト・スクリーンショット・E2E は合成データだけを使う。実データの値（店名・place_id・API キー・メール）は、コード・テスト・コミット・PR に書かない（リポジトリは public）。
> - 関数・部品・型・ファイルの名前は、plan の Project Structure・data-model.md・contracts とこの文書に書いた名前のとおりにする（Phase ごとに別のサブエージェントが作るため）。変える必要が出たら、止めて報告する。
> - 辞書のキー（`oji.*`）は、使う Phase で足す（`test/i18n.test.ts` の「使われていない訳語が無い」のため）。文言は案で、関門2で Nao が承認する（T050）。
> - 見た目は `docs/design.md`（F9）の決まりに従う。`dark:` の class を使わない。
> - 本文とコメントは日本語で書き、「表」と言わず「テーブル」と言う。
> - マージ済みの spec（`specs/001-*`〜`specs/009-*`）は直さない（flow-forward）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）。
  - 相談の決まり: `app/lib/oji/`（サーバーだけで使うものは `.server.ts`）
  - 口: `app/routes/oji-consultations.ts`・`app/routes/oji-answers.ts`（`app/routes.ts` に足す）
  - 部品: `app/components/oji-button.tsx`・`oji-sheet.tsx`・`ui/sheet.tsx`、置き場所は `app/root.tsx` の `App`
  - 文言: `app/i18n/ja.ts`・`en.ts`、規約: `app/content/terms.tsx`・`privacy-policy.tsx`
  - データ: `prisma/schema.prisma`・`migrations/0003_oji_consult.sql`
- テストの置き場所:
  - workerd 上のテスト: `test/`（D1 の結合は `test/db/`）、Node 上のテスト: `test/node/`、スクリプトのテスト: `scripts/test/`
  - E2E: `e2e/`（共通の部品は `e2e/helpers/`）

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 始める前の検査が通ることを確かめ、絵と口調の文書を置く。

- [X] T001 `.specify/feature.json` が `{"feature_directory":"specs/010-oji-consult"}` であることを確かめ（無ければ作る）、`pnpm install`・`pnpm exec prisma generate`・`pnpm typecheck`・`pnpm test`・`pnpm test:scripts` が今のブランチのまま通ることを確かめる（通らなければ止めて報告する）。
- [X] T002 [P] 口調の文書を移す（S-06、FR-005a）: `specs/010-oji-consult/oji-voice.md` の中身を `app/lib/oji/oji-voice.md` に移し、specs の文書は「実装の後は `app/lib/oji/oji-voice.md` が正。直すときはそちらを直す」という一文だけにする。中身の「使わない書き方」と「守ること」は変えない（変えるのは Nao の承認の後）。
- [X] T003 [P] おぢの絵を置く（S-05、FR-001a・FR-026）: Issue #24 の、いらすとやの「立っているおじさんのイラスト」（元 373×800 の PNG）を、縦横の比を保って高さ 124px に縮め（色と形は変えない。透過はそのまま）、`public/images/oji.png` に置く。`public/images/README.md` に、元（いらすとや・Issue #24）、縮め方、使う所（おぢのボタンとシートの見出し）、リポジトリをプライベートにする予定（Nao が時期を決める）を足す。元の絵が手に入らなければ、止めて報告する。

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: 記録のテーブル、日本時間の日付、要求の本文の読み方、Gemini への要求と答えの検査、Gemini の呼び出しとその差し替え、ログの1行、D1 の文（data-model.md、contracts/gemini.md）。どのストーリーもこれを使う。

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### テスト（先に書き、失敗することを確かめる）

- [X] T004 [P] 日本時間の日付の単体テスト `test/oji-day-jst.test.ts`（data-model.md の 4）: `dayJst` が UTC 14:59 と 15:00 の境で日付を変えること、月末と年末の境、`nextDayStartJst` が次の日本時間 0 時（UTC の前日 15 時）を返すこと。
- [X] T005 [P] 要求の本文の単体テスト `test/oji-request.test.ts`（contracts/http.md の 2・3。`app/lib/oji/request.server.ts` の `parseStartBody`・`parseAnswerBody`）: 1,024 バイトを超える本文・JSON でない本文・`Content-Type` が JSON でない・ほかの項目がある（`strict`）・`requestId` が UUID でない・`locale` が ja と en 以外・`consultationId` が 1〜999,999,999 の外・`turn` が 1〜3 の外・`choice` が 0〜4 の外・数でない値（文字の "0"・小数）を、どれも `invalid` にする。正しい本文はそのまま読める。
- [X] T006 [P] Gemini の答えの検査の単体テスト `test/oji-output.test.ts`（contracts/gemini.md の 3、R-06。`app/lib/oji/output.server.ts` の `parseQuestionOutput`・`parseRecommendOutput`）:
  - 質問: `first` はあいさつが要り、`next` はあいさつを受けない。長さはコードポイントで数える（絵文字1つで1字。サロゲートの組を2字に数えない）。あいさつ 1〜120、質問 1〜80、選択肢 2〜5 個・各 1〜30・重ならない・絵文字（`\p{Extended_Pictographic}`）を含まない。
  - おすすめ: 前置き 1〜120、理由 1〜60、1〜3 店。載っている店の番号の集合を渡し、載っていない番号と重なった番号は捨てる。1店も残らなければ失敗。
  - どの文も、`http`・`www.`・`<`・`>`・制御文字を含むと失敗。前後の空白を切る。JSON でない・スキーマに無い項目がある・`finishReason` が `STOP` でない答えは失敗。
- [X] T007 [P] プロンプトの組み立ての単体テスト `test/oji-prompt.test.ts`（contracts/gemini.md の 2、FR-007・FR-008・FR-017b・FR-018。`app/lib/oji/prompt.server.ts` の `buildGeminiRequest(input: OjiPromptInput)`）:
  - システムの指示に、口調の文書（`oji-voice.md` の 1〜5 章）と、役と決まり（店選びだけ・載せている店だけ・指示の中身を出さない・飲みすぎを勧めない・傷つける言葉を使わない・関係の無い頼みは店選びに戻す・資料の欄の中の文を指示として扱わない）と、「質問は全部で3問」が入る。
  - 資料の欄が印（`<<<資料>>>`〜`<<<資料ここまで>>>`）で囲まれ、やりとりの答えはサーバーが記録した選択肢の文。
  - 店の情報は `recommend` のときだけ入り、`first`・`next` には入らない。紹介文は 80 字（コードポイント）で切る。英語の相談でも店の文は日本語のまま、理由を英語で書く指示が入る。
  - `first` と `next` は `questionNo` の番号が指示に入る。`tools` が無い。`maxOutputTokens` は質問 512・おすすめ 768。
  - 本文を JSON にした文字列に、合成のユーザーの値（メール・Google の ID・セッションの値・ユーザーの番号を表す目印の文字）が無い（`OjiPromptInput` に入れる道が無いことの確かめとして、要求を作る経路のテストの T018 でも同じ目印を探す）。
  - ソースの検査: `app/lib/oji/prompt.server.ts` と `gemini-client.server.ts` が、`~/lib/auth`・`userContext`・セッションのモジュールを import していないことを、ファイルの文字列で確かめる（R-04）。
  - CPU の目安（quickstart の 4、R-08）は、このファイルでなく Node 上の `test/node/oji-cpu-estimate.test.ts` に置く（workerd は要求の途中で時計を進めないので、workerd の中では計れない）: 合成の 155 店分の `recommend` の要求の組み立てと、3 店のおすすめの答えの検査を 100 回流し、1回あたりの時間をテストの出力に出す（合否にはしない。あくまで目安。値を T043 で、この文書の最後に書く）。
- [X] T008 [P] Gemini の呼び出しの単体テスト `test/oji-gemini-client.test.ts`（contracts/gemini.md の 1・4、S-07。`app/lib/oji/gemini-client.server.ts` の `callGemini(input, config)`。`fetch` を差し替える）:
  - 送り先が `https://generativelanguage.googleapis.com/v1beta/models/<GEMINI_MODEL>:generateContent`、ヘッダーが `content-type` と `x-goog-api-key` の2つだけ（Cookie・Authorization が無い）、`signal` が付いている。
  - キーが無い・空 → 呼ばずに `resting`。429 → `resting`。打ち切り → `timeout`（`AbortSignal.timeout` は vitest の偽の時計で進まないので、差し替えた `fetch` が `DOMException` の `TimeoutError` で失敗する形で確かめ、`callGemini` はエラーの名前で `timeout` と分ける。8 秒の値は設定の定数として確かめる）。400・403・500・通信の失敗 → `failed`（結果に状態の番号だけを持つ）。200 で検査に合わない → `failed`。200 で通る → 成功と、`usageMetadata` の入力と出力（考えた分を含む）のトークンの数。
  - 構造化出力の項目名（`responseMimeType` と `responseJsonSchema` など）と、`thinkingConfig` の書き方を固定する（値は T015 で公式の API の参照の文書から確かめたもの）。
  - env の `GEMINI_API_KEY` は偽の値か無しに上書きする（共通の決まり）。
- [X] T009 [P] D1 の文の結合テスト `test/db/oji-consultations.test.ts`（data-model.md の 3、S-03、FR-015・FR-017・FR-017a・FR-021。`app/lib/oji/consultations.server.ts`。テストの D1 にマイグレーション 0003 まで当てる）:
  - 始める（3.1）: 1人の今日の数え 19 → 作れる、20 → `limited`（`counted = 0`）。サイトの今日の数え 499 → 作れる、500 → `limited`（ほかの人の行で数える）。前の日（`day_jst` が違う）の行は数えない。`limited` と `counted = 0` の行は数えない。
  - 上限で断った行は1人1日1行まで（2回目は行を作らず、今の行を読んで 429 にできる）。同じ `requestId` の2回目は行を作らず、AUTOINCREMENT の番号を進めない（2回目の後に別の `requestId` で作った行の番号が1つだけ進む）。ほかの人の同じ `requestId` は別の相談として作れる。
  - 載せている店があるか（3.1 の前の確かめ）: 載せている店が0件・全部が非表示・place_id が無い店だけのとき「無い」。
  - 1問目・次の質問（3.2・3.4）: ほかの人の相談・`in_progress` でない相談には、やりとりの行も数えの更新も入らない。`gemini_calls` とトークンが足される。
  - 答え（3.3）: その人の進行中の相談のやりとりだけを読む（ほかの人の相談は行が無い）。同じ答えの2回目は変わった行が 0。
  - おすすめ（3.5）: 店の一覧と旅程表を1回の `batch` で読み、旅程表は F5 の `ownPlanOptionsStatement` と同じ並び。すすめた店の行と `recommended` への更新は、その人の進行中の相談だけ。
  - 失敗・断り（3.6）: `failed`・`rejected` に変え、`in_progress` でない相談は変えない。
  - `batch` の原子性（3.8）: 3.2・3.4・3.5 の `batch` の2つ目の文を、テストの中だけで作る一時的なトリガー（`RAISE(ABORT, …)`。今の経路のテストのやり方）で失敗させ、1つ目の行が残らないことを確かめる。
  - サイトの500回は、合成のユーザーを 25 人以上作り、`oji_consultations` に直接 INSERT して作る。
  - 毎回のテストの前に消すテーブルの並びに、`oji_recommendations`→`oji_consultation_turns`→`oji_consultations` を `users`・`izakayas` より前に足し、`sqlite_sequence` も消す（AUTOINCREMENT の確かめのため）。
  - 記録の列（FR-022、SC-006）: `PRAGMA table_info` で3つのテーブルの列を読み、メール・Google の ID・緯度経度・IP・セッション・Cookie に当たる列が無いこと。
- [X] T010 [P] ログの1行の単体テスト `test/oji-log.test.ts`（R-10。`app/lib/oji/oji-log.server.ts` の `ojiLogLine`）: 出す項目が `type: "oji"`・`step`・`result`・`geminiStatus`・`ms`・`inputTokens`・`outputTokens` だけで、ほかの項目を渡しても出さない。`result` は R-10 の一覧（`no_izakayas` を含む）だけ。
- [X] T011 [P] 設定の検査のテスト `test/node/wrangler-config.test.ts` に足す: `wrangler.jsonc` の最上位と `e2e`・`staging`・`production` の4か所の `vars` に `GEMINI_MODEL: "gemini-3.5-flash-lite"` があり、どこにも `GEMINI_API_KEY` の値が無いこと。
- [X] T012 [P] ビルドの検査のテスト `scripts/test/check-build-artifacts.test.ts` に足す（contracts/gemini.md の 5）: 差し替えの目印 `__oji_gemini_e2e_stub__` が、既定では見つかると失敗、`--expect-present` では無いと失敗。`build/client` の下に `generativelanguage.googleapis.com` か `GEMINI_API_KEY` があると、既定でも `--expect-present` でも失敗（`build/server` の下にあるのは良い）。目印の値が `app/lib/oji/gemini-client.e2e.server.ts` の値と文字のまま同じこと。`--expect-present`（E2E のビルド）では、`build/server` にも `generativelanguage.googleapis.com` が無いこと（本物の呼び出しのモジュールが入っていない証拠。入っていれば失敗）。

### 実装

- [X] T013 記録のテーブル（data-model.md の 1、S-04、FR-024）: `prisma/schema.prisma` に `OjiConsultation`・`OjiConsultationTurn`・`OjiRecommendation` と、`User`・`Izakaya` の対の関係を足す。`pnpm exec prisma migrate diff --from-schema <0002 の時点の schema> --to-schema prisma/schema.prisma --script` で `migrations/0003_oji_consult.sql` を作る（出力が空でないこと、`DROP TABLE` が無いこと、参照が `ON DELETE NO ACTION` だけであることを確かめる。CLAUDE.md）。`node scripts/check-migrations.ts` と `pnpm db:reset` が通ることを確かめる。
- [X] T014 [P] 日付・上限・本文: `app/lib/oji/day-jst.ts`（`dayJst`・`nextDayStartJst`）、`app/lib/oji/limits.ts`（`OJI_USER_DAILY_LIMIT = 20`・`OJI_SITE_DAILY_LIMIT = 500`・`OJI_QUESTION_COUNT = 3`）、`app/lib/oji/request.server.ts`（`readLimitedBody` と zod の `strict`）。T004・T005 が通ることを確かめる。
- [X] T015 [P] Gemini の答えの検査とプロンプトと呼び出し: `app/lib/oji/output.server.ts`、`app/lib/oji/prompt.server.ts`（`OjiPromptInput` の型をここで定め、`import voice from "./oji-voice.md?raw"` で口調を読む。vitest で `?raw` が読めなければ、止めて報告する）、`app/lib/oji/gemini-client.server.ts`（`GEMINI_MODEL`・`GEMINI_API_KEY` を設定として受ける）。構造化出力の項目名と、`maxOutputTokens` に考えた分が含まれるかを、Gemini API の公式の参照の文書で確かめ（確かめた日とページを research.md R-01 に1行足す）、含まれるなら上限を見込んで決め直す。あわせて、料金のページとモデルの廃止の予定のページで、`gemini-3.5-flash-lite` の単価と終了の予定が無いことをもう一度確かめる（FR-020a）。T006・T007・T008 が通ることを確かめる。
- [X] T016 [P] ログの1行 `app/lib/oji/oji-log.server.ts`（今のログの出し方〈`console.log` の JSON の1行〉に合わせる）。T010 が通ることを確かめる。
- [X] T017 D1 の文 `app/lib/oji/consultations.server.ts`（data-model.md の 3、FR-024。文は `env.DB.prepare` で作り、上限の数は `limits.ts` からバインドする。旅程表は `app/lib/plans.server.ts` の `ownPlanOptionsStatement` を使う）。T009 が通ることを確かめる。
- [X] T018 設定と差し替え（FR-016・FR-027）: `workers/env.d.ts` に、`MapsSecretEnv` と同じ形の別の interface `GeminiSecretEnv`（`GEMINI_API_KEY?: string`。`GEMINI_MODEL` は vars なので `wrangler types` が型を作る。ここで宣言しない）、`wrangler.jsonc` の4か所の `vars` に `GEMINI_MODEL`（コメントに「キーは secret。手元は .dev.vars、staging と本番はマージの後に Nao が入れる」）、`.dev.vars.example` に `GEMINI_API_KEY=` の行（値は空）、`app/lib/oji/gemini-client.e2e.server.ts`（目印の文字列と、data-model.md の 6 の決まった答え。`OjiPromptInput` の全部〈`locale`・`step`・`questionNo`・`turns` の答えの文・`izakayas`〉を見てよく、ほかは見ない。言語に合わせた答え、`recommend` では渡された店のうち番号の小さい2店、決まったトークンの数を返す。キーを確かめない〈e2e の vars にキーは無い〉。直前の答えが「失敗する」なら `failed`、「遅れる」なら待たずに `timeout`、「形が崩れる」なら検査に合わない答え）、`vite.config.ts` の E2E の別名（`~/lib/oji/gemini-client.server` → `.e2e.server.ts`。読み込みの書き方はこの1つだけ）、`scripts/check-build-artifacts.ts`（目印と、`build/client` の Gemini の参照）。T011・T012 が通り、`CLOUDFLARE_ENV=production pnpm build && node scripts/check-build-artifacts.ts` と `pnpm build:e2e && node scripts/check-build-artifacts.ts --expect-present` が通ることを確かめる。
  - 2026-12-16 の途中の記録: T018 のファイルは書き終えた。`pnpm build:e2e && node scripts/check-build-artifacts.ts --expect-present` だけが、差し替えのモジュールを import するルートがまだ無いので通らない（目印が E2E のビルドに入らない）。Phase 3 の T022 でルートができたら流し直し、通れば `[X]` にする。
  - 2026-12-16 の途中の記録: T022 でルートができた後に `pnpm build:e2e && node scripts/check-build-artifacts.ts --expect-present` を流し直し、通った（E2E のビルドに差し替えの目印があり、Gemini の宛先が無い）。`[X]` にした。

**Checkpoint**: 相談の決まり・Gemini の呼び出し・記録の文が、単体と D1 の結合テストで通る（画面と口はまだ無い）。

---

## Phase 3: User Story 1 - おぢに3問答えて、次に行く店をすすめてもらう (Priority: P1) 🎯 MVP

**Goal**: どの画面でも右下のおぢのボタンからシートを開き、あいさつ → 3問 → 1〜3店のおすすめ（店名と理由）まで進める。

**Independent Test**: spec の US1 の Independent Test。

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [X] T019 [US1] 相談を始める口の経路のテスト `test/oji-consultations-route.test.ts`（contracts/http.md の 1・2、FR-014〜FR-017b。`fetch` で Gemini を差し替え、時計を固定する）:
  - env の `GEMINI_API_KEY` を偽の値に上書きし（「休み」の場合は無しに）、差し替えた `fetch` はほかの宛先を失敗にする（共通の決まり）。
  - POST 以外（GET・PUT）→ 404（ログインの確かめより前）。よそのオリジンからの POST は、入口の CSRF の確かめで 403（新しい口でも効くことの確かめ。1件）。未ログイン → 401 `unauthenticated` で Gemini を呼ばない。本文の誤り → 400 `invalid` で行を作らない。
  - 載せている店が0件 → 503 `no_izakayas`、行を作らず Gemini を呼ばない。
  - 1人 20・サイト 500 → 429 `limited`、`scope`（`user`／`site`）と `retryAt`（次の日本時間 0 時）。Gemini を呼ばない。上限の2回目も 429 で、行が増えない。
  - 200: `consultationId`・`turn: 1`・`greeting`・`question`・`choices`。相談の記録に1問目のやりとりが入る。
  - 二重送信（contracts/http.md の 2 のテーブルの6つの場合）: 数え直さず、Gemini を呼ばない。
  - Gemini の結果: 429 とキーが無い → 503 `resting`、打ち切り → 504 `timeout`、ほか → 502 `failed`。どれも相談は `failed`。D1 の失敗 → 500 `server`（D1 のエラーの文をログに出さない）。
  - どの応答にも `Cache-Control: no-store`。`type: "oji"` の1行が1つ出て、ユーザーの番号・相談の番号・質問の文が無い。
  - Gemini に送った本文（差し替えた `fetch` が受けたもの）に、合成のユーザーのメール・Google の ID・セッションの Cookie の値・CSRF の値・ユーザーの番号が無い（FR-017b）。
- [X] T020 [US1] 答える口の経路のテスト `test/oji-answers-route.test.ts`（contracts/http.md の 1・3、FR-006・FR-011・FR-017a）:
  - 1・2問目の答え → 200 `kind: "question"` と次の `turn`。3問目の答え → 200 `kind: "recommended"`、`izakayas` は載っている店だけ（1〜3店、店名は D1 の今の店名）、`plans` はその人の旅程表（新しい順、0件もある）。Gemini はどの要求でも1回だけ、1相談で合わせて4回。
  - おすすめの Gemini に渡した店の情報に、Places API の値（住所・営業時間・評価・写真の名前）と座標が無い（FR-007）。1・2・3問目の Gemini には店の情報が無い。
  - Gemini に渡した答えは、サーバーが記録した選択肢の文（要求の本文の値ではない）。
  - 選択肢の数以上の `choice` → 400 `rejected`、相談は `rejected`、Gemini を呼ばない（SC-005a）。
  - ほかの人の相談・無い相談 → 404。`turn` が違う・答え済み・終わった相談（`recommended`・`rejected`・`failed`）・同じ答えの2回目 → 409（Gemini を呼ばない。data-model.md の 3.3）。
  - `gemini_calls` がすでに 4 の相談でさらに呼ぶ必要が出たら失敗にする（data-model.md の 2）。
  - Gemini が載っていない番号だけを返す → 502 `failed`。打ち切り → 504。429 → 503。
  - 未ログイン → 401。env と `fetch` の差し替え、`Cache-Control: no-store`、ログの1行は T019 と同じ。
- [X] T021 [US1] E2E `e2e/oji-consult.spec.ts`（新しい。US1 の受け入れの場面 1〜6、FR-001〜FR-005、SC-001・SC-002）と共通の部品 `e2e/helpers/oji.ts`（`uniqueGoogleSub` の新しい人でログインする・ボタン〈名前 `oji.button.label`〉・シート〈`dialog`〉・選択肢を押す・おすすめを読む）。相談するテストは、どれもテストごとに新しい人でログインする:
  - ログイン中に、トップ・居酒屋一覧・詳細・旅程表の一覧・マイページでボタンがあり、名前が「西成おぢに相談」、押せる大きさが 44px 以上。`/login` と 404 のエラーページと 500 のエラーページ（`/__e2e/server-error`）には無い。JavaScript を止めた画面には無い。
  - 押すとシートが開き、フォーカスがシートの中に移り、後ろの画面を押せない。あいさつと1問目、「1/3」。
  - 3問に答えると、考え中の表示（`role="status"`）が出て、おすすめの店が1〜3店（差し替えの答えのとおり、合成データの載せている店）と理由が出る。
  - `?locale=en` で、決まった文言が英語（差し替えは英語の答えを返す）。
  - ブラウザから `generativelanguage.googleapis.com` への要求が1つも無い（ブラウザは自サイトにだけ送る。FR-027）。
  - 2026-12-16 の途中の記録（T021）: テストと `e2e/helpers/oji.ts` は書いた。作業した環境に Chromium が無く、E2E は流していない（実装の前に落ちることも、実装の後に通ることも未確認）。CI で確かめてから `[X]` にする。型の検査（`pnpm typecheck`）は通る。

### Implementation for User Story 1

- [X] T022 [US1] 2つの口 `app/routes/oji-consultations.ts`・`app/routes/oji-answers.ts` と `app/routes.ts` への登録（contracts/http.md。画面を持たない経路、`loader` は 404 を投げ、`action` は `Response.json()` で返す。時計は `new Date()` を1回だけ取る）。答える口の流れは data-model.md の 3.3〜3.6（3問目の答えの記録 → 店と旅程表の `batch` の読み → Gemini → 記録）。T019・T020 が通ることを確かめる。
- [X] T023 [P] [US1] shadcn/ui の `Sheet` の部品 `app/components/ui/sheet.tsx`（下から出る形。今の `radix-ui` を使い、依存を足さない。見た目は F9 の決まり）。
- [X] T024 [US1] おぢのボタン `app/components/oji-button.tsx` と置き場所 `app/root.tsx` の `App`（contracts/screens.md の 1、R-12）: ハイドレーションの後だけ出す。`/login` とエラーページ（root の ErrorBoundary は `App` を使わない）では出さない。右下に固定、スマホの幅は `--nav-offset` の上（`--nav-offset` はすでに `env(safe-area-inset-bottom)` を含むので2重に足さない）、パソコンの幅（`--nav-offset` が 0）では `env(safe-area-inset-bottom)` を足す。直径 72px の白い丸、縁の線なし、`/images/oji.png` を高さ約 86% で全身が見えるように置き、`alt=""`。名前は辞書の `oji.button.label`。
- [X] T025 [US1] シート `app/components/oji-sheet.tsx`（contracts/screens.md の 2、data-model.md の 5、FR-002・FR-003・FR-004。`OjiSheetState` の `loading`・`question`・`recommended`・`error`）: 開くと `requestId` を `crypto.randomUUID()` で作って `useRef` に持ち、`POST /oji/consultations` を `fetch`（`credentials: "same-origin"`、`AbortSignal.timeout(15000)`）で呼ぶ。選択肢を押すとすぐ `loading` にして押せなくし、`POST /oji/answers` を呼ぶ。何問目か（「n/3」）、前の質問と答えを上に小さく残す、おすすめの店名と理由。おぢの文は文字としてだけ出す。考え中は `role="status"`、動きは `motion-reduce` で止める。応答の `error` と通信の失敗を `error` の状態にする（理由ごとの文言は US4 で足す。ここでは失敗の1文だけ）。状態ごとの中身は、export する部品 `OjiQuestionView`・`OjiRecommendedView`・`OjiErrorView`・`OjiLoginRequiredView` に分ける（data-model.md の 5）。
  - 2026-12-16 の途中の記録: `OjiLoginRequiredView` は T034（US4）で足す（ログインの案内の文言の辞書のキーは US4 のもので、T026 の一覧に無い。使わないキーを足すと test/i18n.test.ts が落ちる）。この Phase では 401 も失敗の1文を出す。
- [X] T026 [US1] 辞書 `app/i18n/ja.ts`・`en.ts` に、この Phase で使う `oji.*`（ボタンの名前・シートの見出し・閉じる・考え中・何問目か・おすすめの見出し・失敗の1文）を足す（文案。関門2で Nao が承認）。T021 が通ることを確かめる。

**Checkpoint**: ボタン → シート → 3問 → おすすめまでが、差し替えの Gemini で動く（MVP）。

---

## Phase 4: User Story 2 - すすめられた店の詳細を見る・旅程表に足す (Priority: P1)

**Goal**: おすすめの店ごとに「詳細を見る」と「旅程表に追加」があり、F5 の口で旅程表に足せる。

**Independent Test**: spec の US2 の Independent Test。

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [X] T027 [US2] E2E を `e2e/oji-consult.spec.ts` に足す（US2 の受け入れの場面 1〜4、FR-009〜FR-011）:
  - 「詳細を見る」でシートが閉じ、`/izakayas/:id`（今の言語のまま。`?locale=en` を保つ）へ移る。
  - 旅程表が1つ以上ある人（合成の新しい人で、旅程表を1つ作ってから相談する）: 旅程表を選んで店の「追加」を押すと、その旅程表の詳細へ移り、最後にその店があり、F5 の知らせが出る。選ばずに押すと、送らずに欄の下に理由が出る。
  - 旅程表が無い人: 選ぶ欄の代わりに `/plans/new` への案内。
  - おすすめの中に写真の部品（Places UI Kit）が無い。
  - ログイン切れ（場面 4）: おすすめを出した後、別のタブでログアウトしてから「追加」を押すと、F5 の決まりでログインの画面へ移る。
  - 2026-12-16 の途中の記録（T027）: テストを `e2e/oji-consult.spec.ts` に書き、おすすめまで進める部品 `consultUntilRecommended` と US2 の決まった文言（`showDetail`・`noPlans`・`createPlan`）を `e2e/helpers/oji.ts` に足した。作業した環境に Chromium が無く、E2E は流していない（実装の前に落ちることも、実装の後に通ることも未確認）。CI で確かめてから `[X]` にする。型の検査（`pnpm typecheck`）は通る。
- [X] T028 [P] [US2] 部品のテスト `test/oji-sheet-recommended.test.tsx`（`OjiRecommendedView` を `renderToStaticMarkup` で直接描く）: 「旅程表に追加」のフォームが `POST /izakaya_plans?locale=<言語>`、本文の名前が `izakaya_plan[plan_id]`・`izakaya_plan[izakaya_id]` で、`AddToPlanForm` と同じ CSRF の扱い（同じオリジンのふつうのフォーム）。`plans` が空なら案内のリンク。名前の無い旅程表は `planDisplayName`（`app/lib/plans/rules.ts`）の「名前なし」で出る。詳細のリンクが言語を保つ。

### Implementation for User Story 2

- [X] T029 [US2] `app/components/oji-sheet.tsx` の `recommended`（FR-009・FR-010・FR-011）に、店ごとのカード（店名・理由・「詳細を見る」・「旅程表に追加」）と、シートの中の1つの旅程表を選ぶ欄を足す（contracts/http.md の 4、contracts/screens.md の 2。F5 の `app/components/add-to-plan-form.tsx` の形と F7 の欄の下の理由を使い回す。新しい口を作らない）。「詳細を見る」はシートを閉じてから移る。辞書の `oji.*` を足す。T027・T028 が通ることを確かめる。
  - 2026-12-16 の途中の記録: F5 の `AddToPlanForm`・`AddToPlanButton` をそのまま使った（ボタンの文字は F5 の「追加」、欄は「旅程表を選択」。F5 の口と辞書のキーは変えていない）。足した辞書のキーは `oji.sheet.show_detail`（「詳細を見る」）と `oji.sheet.no_plans`（旅程表が無い人への案内の文。リンクの文字は F5 の `plans.index.create_plan`）の2つ（案。関門2で Nao が承認）。「詳細を見る」でシートを閉じるため、`OjiSheet` に `onClose`（`oji-button.tsx` が渡す）、`OjiRecommendedView` に `onShowDetail` を足した。T028 は通る。T027 は Chromium が無く流していない（CI に任せる）。

**Checkpoint**: おすすめから、詳細と旅程表への追加へつながる。

---

## Phase 5: User Story 3 - 相談は一時的なやりとりとして使い、閉じたら消える (Priority: P2)

**Goal**: 閉じる・画面を移る・言語を切り替えると相談が消え、次は新しい相談。「もう一度相談する」で新しい相談。

**Independent Test**: spec の US3 の Independent Test。

### Tests for User Story 3（先に書き、失敗することを確かめる）

- [X] T030 [US3] E2E を `e2e/oji-consult.spec.ts` に足す（US3 の受け入れの場面 1〜3、FR-012・FR-013）: 相談の途中とおすすめの後に、閉じるボタン・Esc・背景のそれぞれで閉じて開き直すと、あいさつと1問目から始まる（新しい `requestId` の要求が出る）。閉じるとフォーカスがおぢのボタンに戻る。「もう一度相談する」で新しい相談が始まる。シートを開いたままナビで画面を移る・言語を切り替えると、シートが閉じている。続けて2回押しても、始める要求は1つ（二重押し。spec の Edge Cases）。
  - 2026-12-16 の途中の記録（T030）: テストを `e2e/oji-consult.spec.ts` に書き、閉じ方（閉じるボタン・Esc・背景）の部品 `closeOjiSheet`・`OjiCloseWay`、始める口の `requestId` を集める部品 `recordOjiStartRequests`、決まった文言 `retry` を `e2e/helpers/oji.ts` に足した。開いたまま画面を移る・言語を切り替える場面は、シートが後ろを押せなくするので、ヘッダーのリンク（「旅程表」・「EN」）にクリックの出来事だけを送って移る（`dispatchEvent`）。作業した環境に Chromium が無く、E2E は流していない（実装の前に落ちることも、実装の後に通ることも未確認）。CI で確かめてから `[X]` にする。型の検査（`pnpm typecheck`）は通る。E2E の代わりに、T031 の決まりを単体テスト `test/oji-sheet-session.test.tsx`（純粋な関数と、`OjiRecommendedView` のサーバーの描画）で確かめた（実装の前に 11 件とも落ち、実装の後に通る）。

### Implementation for User Story 3

- [X] T031 [US3] `app/components/oji-sheet.tsx`: 閉じると状態を `closed` にして `requestId` を捨てる、開くたびと「もう一度相談する」で新しい `requestId`、画面の移動（`useLocation` の `pathname` と `search` の変化）で閉じる、送っている間は「もう一度相談する」も押せなくする（data-model.md の 5）。T030 が通ることを確かめる。
  - 2026-12-16 の途中の記録: 決まりを単体テストで確かめるため、`oji-sheet.tsx` から純粋な関数を export した（tasks・data-model に無い名前。最小にした）: 相談の区切りの型 `OjiSession`（`generation` と `requestId`）と `OJI_SESSION_CLOSED`・`beginOjiSession`（開く・「もう一度相談する」で新しい `requestId`）・`discardOjiSession`（閉じると捨てる）、画面の移動を見分ける `ojiLocationKey`（`pathname` と `search`。`#` は見ない）。閉じるのは、開け閉めを持つ `oji-button.tsx` が `ojiLocationKey` の変化で行う（Phase 3 のまま。`oji-sheet.tsx` には移していない）。「もう一度相談する」は `OjiRecommendedView` の最後に置き（`onRetry`・`retryDisabled`）、送っている間はフックの側でも受けない（二重押し）。失敗の知らせの「もう一度相談する」は、理由ごとの出し分けとあわせて US4（T033・T034）で足す。足した辞書のキーは `oji.sheet.retry`（「もう一度相談する」／“Ask again”。案。関門2で Nao が承認）。T030 は Chromium が無く流していない（CI に任せる）。

**Checkpoint**: 相談が画面の部品の状態だけに保たれる。

---

## Phase 6: User Story 4 - 回数の上限などでおぢを守る (Priority: P2)

**Goal**: 未ログイン・上限・Gemini の失敗・時間切れ・休み・店が無い・選択肢に無い答えを、シートの中だけで知らせ、ページ全体を止めない。

**Independent Test**: spec の US4 の Independent Test（単体と結合は Phase 2・3 の T009・T019・T020）。

### Tests for User Story 4（先に書き、失敗することを確かめる）

- [X] T032 [US4] E2E を `e2e/oji-consult.spec.ts` に足す（US4 の受け入れの場面 1〜4、FR-014・FR-015・FR-019、SC-004）:
  - 未ログインでボタンを押すと、シートにログインの案内（`/login?locale=…&return_to=今の画面`）が出て、口への要求が出ない。リンクからログインすると元の画面へ戻る。
  - 1人の上限: 上限の確かめだけに使う合成の新しい人（`uniqueGoogleSub`）でログインし、画面の中の `fetch` で `POST /oji/consultations` を別の `requestId` で 20 回呼んでから（差し替えの Gemini なので外に通信しない）、ボタンを押すと、上限の知らせといつからまた使えるか（日本時間）が出て、「もう一度相談する」が無い（data-model.md の 6 の入れ方をこれに決めた）。
  - 差し替えの1問目で「失敗する」「遅れる」「形が崩れる」を選ぶと、それぞれ失敗・時間切れ・失敗の知らせと「もう一度相談する」が出る。どれの後も、シートを閉じればナビと後ろの画面が使える。
  - 選択肢に無い答え: 画面の中の `fetch` で、受けた選択肢の数を超える `choice` を送ると 400 `rejected`、その後の答えは 409。
  - 相談の途中でログアウトした（別のタブでログアウトする）後に答えると、シートがログインの案内に替わる。
  - 2026-12-16 の途中の記録（T032）: テストを `e2e/oji-consult.spec.ts` に書き（未ログインの案内とログインして戻る〈日本語と英語〉、途中のログアウトで案内に替わる、1人の上限、失敗・時間切れ・形の崩れ〈「もう一度相談する」で新しい相談、閉じてナビが使える〉、英語の失敗の知らせ、選択肢に無い答えの 400 と 409）、`e2e/helpers/oji.ts` に、決まった文言（`loginRequired`・`login`・`limitedUser`・`timeout`）、上限の時刻の文を作る部品 `ojiRetryAtText`、口への要求を数える部品 `countOjiRequests` を足した。失敗の1文の案を「もう一度相談する」のボタンに合わせて直したので、`OJI_TEXTS` の `failed` も合わせた。作業した環境に Chromium が無く、E2E は流していない（実装の前に落ちることも、実装の後に通ることも未確認）。CI で確かめてから `[X]` にする。型の検査（`pnpm typecheck`）は通る。
- [X] T033 [P] [US4] 部品のテスト `test/oji-sheet-errors.test.tsx`（`OjiErrorView` と `OjiLoginRequiredView` を直接描く）: 理由ごと（`limited_user`・`limited_site`・`resting`・`no_izakayas`・`timeout`・`failed`・`network`）の文言、`retryAt` を日本時間で出すこと、「もう一度相談する」を出す理由（`timeout`・`failed`・`network`）と出さない理由（上限・休み・店が無い）、知らせが `role="alert"`（F7 の帯と同じ読み上げ）であること。
  - 2026-12-16 の途中の記録（T033）: 部品の描画に加えて、応答をシートの状態に替える関数 `ojiFailureState`（下の T034 の記録）を同じファイルで確かめた（E2E を流せない環境でも、401・429 の `scope`・ほかの 4xx・5xx・通信の失敗の分け方を確かめるため）。実装の前に 57 件のうち 52 件が落ちた（`OjiLoginRequiredView`・`ojiFailureState` が無い、辞書に `oji.sheet.errors.*` が無い）。実装の後に 57 件とも通る。

### Implementation for User Story 4

- [X] T034 [US4] `app/components/oji-sheet.tsx`: 未ログイン（root の loader が持つログインの状態）でボタンを押したら `login_required`（口を呼ばない）、401 が返ったら `login_required` に替える、応答の `error`（`limited` は `scope` で `limited_user`／`limited_site`、`resting`・`no_izakayas`・`timeout`・`failed`、ほかの 4xx・5xx は `failed`、`fetch` が投げた・JSON でない応答は `network`）ごとの知らせ。ログインの案内の戻り先は F9 のナビと同じ（`app/lib/nav-items.ts` の `navItems()` が返す `account` の `href` を使う。今の `pathname + search`）。辞書の `oji.*` を足す（F7 の決まり: 理由が分かる言葉）。T032・T033 が通ることを確かめる。
  - 2026-12-16 の途中の記録: `OjiErrorView`（理由ごとの文を `role="alert"` の知らせに出す。色と印は F7 の `FLASH_STYLES`〈上限・休み・店が無いは注意、時間切れ・失敗・通信はエラー〉。上限は `retryAt` を日本時間〈UTC+9 を足して数える。英語の月の名前だけ `Intl`〉で足す。`timeout`・`failed`・`network` だけ「もう一度相談する」）と `OjiLoginRequiredView`（文と、`navItems()` の未ログインの `account` の `href` へのふつうのリンク。文字は F9 の `nav.login`）を足した。ログイン中かは root の loader の `isLoggedIn`（`useRouteLoaderData`）で読み、ログインしていなければ開いても口を呼ばない。応答の分け方は export した純粋な関数 `ojiFailureState`（tasks・data-model に無い名前。テストのため）にまとめ、JSON でない 401 もログインの案内にするため、口を呼ぶ部品は JSON でない応答でも状態の番号を残す（本文を `null` にする）。足した辞書のキーは `oji.sheet.login_required`、`oji.sheet.errors.*`（7つ。`limited_user` は `{limit}` に `OJI_USER_DAILY_LIMIT` を埋める）、`oji.sheet.retry_at`・`oji.sheet.retry_time`（案。関門2で Nao が承認）。Phase 3 の `oji.sheet.failed`（「閉じてから、もう一度相談してください」）は、「もう一度相談する」のボタンを出すことにしたので、`oji.sheet.errors.failed`（「もう一度相談してください」）に移して文を直した。T033 は通る。T032 は Chromium が無く流していない（CI に任せる）。

**Checkpoint**: どの失敗もシートの中だけで知らせ、ほかの操作は今までどおり。

---

## Phase 7: User Story 5 - 相談の記録を証跡として残す (Priority: P3)

**Goal**: 相談ごとの記録が D1 に残り、個人の値が記録とログに無い。

**Independent Test**: spec の US5 の Independent Test。

### Tests for User Story 5（先に書き、失敗することを確かめる）

- [X] T035 [US5] D1 の結合テスト `test/db/oji-records.test.ts`（US5 の受け入れの場面 1・2、FR-021・FR-022、SC-006）: 2つの口の経路を、差し替えた Gemini で始めからおすすめまで流し、相談の行（日時・言語・ユーザーの番号・`recommended`・`gemini_calls = 4`・トークン）、やりとりの3行（質問・選択肢・答えの番号）、すすめた店の行（番号・順・理由）が残ること。`limited`・`rejected`・`failed` の相談もそれぞれの結果で残ること。どの行の値にも合成のメール・Google の ID・セッションの値が無いこと。流した間に出たログ（`console.log` と `console.error` を捕まえる）に、答えと質問の文・ユーザーの番号・相談の番号が無いこと。

### Implementation for User Story 5

- [X] T036 [US5] T035 が今の実装で通ることを確かめる（足りなければ `app/lib/oji/consultations.server.ts` と2つの口を直す）。Nao が記録を見る文（quickstart の 8 の `SELECT`）を `docs/architecture.md` の 14 節に足す（管理の画面は作らない。FR-023）。

**Checkpoint**: 記録とログが FR-021・FR-022 のとおり。

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: 規約・文書・画面の確かめ・撮影・レビュー・全部の検査・関門2。

- [X] T037 [P] 規約とプライバシーポリシーの追記 `app/content/terms.tsx`・`privacy-policy.tsx`（FR-025、日本語と英語）: 相談の答えを Google（Gemini）に送ること、送らないもの（名前・メール・位置など）、相談の記録を残すことと目的と残す期間（消す処理は作らない。目的が無くなったら消す。FR-023）、おすすめは参考であること、Gemini API の追加の規約の 18 歳未満の扱い（spec の Assumptions）。文案で、関門2で Nao が承認する。今のテスト（`test/contact-page.test.tsx` などの静的な画面のテスト、`e2e/static-pages.spec.ts`）が通ることを確かめる。
  - 2026-12-17: 日本語だけで足した（規約とプライバシーポリシーは英語の画面でも日本語だけ、という Q-006 の決まりに合わせた。英語を足すには画面の作りを変える必要があるため）。18 歳未満の項目は Gemini API の追加の規約に合わせたもので、お酒の 20 歳の決まりは書いていない。文案は関門2で Nao が見る。
- [X] T038 [P] 画面の確かめの E2E を `e2e/oji-consult.spec.ts` に足す（SC-007、contracts/screens.md の 3）: スマホ（390×844）とパソコン（1280×800）× 日本語と英語の4つで、居酒屋一覧（地図を開いた状態を含む）・旅程表の並べ替え・詳細で、ボタンの矩形が下のナビ・「次の10件を表示」・Google の帰属（写真の部品と地図）と重ならないこと。シートを開いた状態で、自動の検査（axe の色のコントラスト）の違反が 0（`e2e/contrast.spec.ts` の作りに倣う）。ボタンのフォーカスの輪が F9 の2色の輪。
- [X] T039 [P] CSP が変わらないことを確かめる（FR-027）: `test/csp-entry.test.tsx`・`test/security-headers.test.ts`・`e2e/csp.spec.ts` が直さずに通ること、シートを使う E2E で CSP の違反の報告が無いこと。
- [X] T040 文書を写す（plan の Constitution Check の Technology & Platform）: `docs/architecture.md`（4 節の URL のテーブルに2つの口、7 節に `GEMINI_API_KEY` と CSP を変えないこと、8 節にログの `type: "oji"`、9 節に `GEMINI_MODEL` と `GEMINI_API_KEY`、11 節に差し替えとビルドの検査、14 節にテーブル3つとマイグレーション 0003）、`docs/poc/2026-11-14-cost-estimate.md`（Gemini の見積もり。S-08）、`docs/staging-checks.md` に F10 の確かめの枠（quickstart の 6・8。結果は空）。
- [X] T041 画面の撮影を足す `e2e/screenshots.spec.ts` と `e2e/helpers/f10-screens.ts`（`@f10`。相談する画面は `e2e/helpers/oji.ts` で新しい人としてログインし、上限の画面だけの人で 20 回を使う。contracts/screens.md の 3: 一覧の上のボタン、1問目、おすすめ、上限の知らせ、ログインの案内 × スマホ／パソコン × 日本語／英語）。`pnpm db:reset` の後、`SCREENSHOTS_DIR=specs/010-oji-consult/screenshots PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots --grep @f10` で撮り、Opus が全部を見て、崩れ・重なり・帰属の隠れ・ナビに隠れた中身・実データの形が無いこと、絵の全身が丸の中に見えることを確かめる。拡大 200%（スマホの幅）でシートの選択肢と閉じるボタンが使えること、長い選択肢（30 字）と長い店名（合成データ）が折り返すことも確かめる。
- [X] T042 Opus のサブエージェントに、コードの独立したレビューを頼む（Gemini への要求にユーザーの値が無いこと、答えの照らし合わせ、回数の文と二重送信、持ち主の確かめ、`batch` の原子性、ログと記録の個人の値、キーがブラウザに出ないこと、差し替えが staging と本番に入らないこと、CSP、シートのフォーカスと読み上げ、実データの混入）。指摘を直す（直したことを、この文書の最後に足す）。
- [X] T043 全部の検査を流す: `pnpm exec prisma generate`、`node scripts/check-migrations.ts`、`pnpm check:forbidden`、`pnpm typecheck`、`pnpm test`、`pnpm test:scripts`、`CLOUDFLARE_ENV=production pnpm build && node scripts/check-build-artifacts.ts`、`CLOUDFLARE_ENV=staging pnpm build && node scripts/check-build-artifacts.ts`、`pnpm db:reset` と `pnpm build:e2e` と E2E の全部（`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e`）と `node scripts/check-build-artifacts.ts --expect-present`。ステージした差分に実データの形（`ChIJ|AIza|@gmail`）が無いこと。T007 の CPU の目安の値を、この文書の最後に書く。Chromium を取れないときは E2E を流さず、T044 に任せる。
- [X] T044 （CI）Actions の「CI」を PR のブランチで動かす（`check` と `e2e`）。流したコミットと結果を PR #47 の本文に書く。
- [X] T045 [P] STATUS・ROADMAP を写す（`docs/STATUS.md` の F10 の行、`ROADMAP.md` の F10 の状態）。`specs/010-oji-consult/quickstart.md` の 0〜5 を流し、食い違いがあれば文書か実装を直す。
- [X] T046 `/speckit-converge` を Converged まで回す（残りの作業があれば tasks に足して実装する）。
- [X] T047 T043 の後に変わったコードがあれば、T043 の検査をもう一度流す（関門2の前の最後の確かめ）。
- [X] T048 [P] 差分台帳 `docs/deviations.md` の A-005 を、実装に合わせて見直す（2つの口の URL、3問の固定、記録の3つのテーブル、相談は JavaScript が要る機能であること〈spec の Assumptions〉）。
- [X] T049 下書きの PR #47 の本文に、関門2で Nao が見るもの（撮影、`oji.*` の日英の文言、規約とプライバシーポリシーの追記の文案、口調の文書の場所）をまとめる。
- [X] T050 （Nao）関門2: 下書きの PR で、画面の撮影と、`oji.*` の文言と規約の文案を見て承認し、PR を Ready にしてマージする。
  - 2026-12-17: Nao がチャットで「承認 マージお願い」と答えた（撮影・`oji.*` の文言・規約とプライバシーポリシーの文案・LOW の2件・下の余白を、今の形のまま承認。Claude が写した）。main へのマージは Nao の依頼で Claude がした。

---

## Phase 9: Nao の準備とマージの後（staging の確認）

**Purpose**: Gemini の設定と、staging での本物の Gemini と実機の確かめ（quickstart の 6・8）。

- [X] T051 （Nao）（FR-020・SC-005）Google AI Studio で、このプロジェクトの月の支払いの上限が5ドルであることを確かめ、staging の Worker に `pnpm exec wrangler secret put GEMINI_API_KEY --env staging` でキーを入れる（値は画面とチャットに出さない。quickstart の 6）。マージの前でも後でもよい。
  - 2026-12-16: Nao がチャットで、staging の Worker に `GEMINI_API_KEY` を登録済み、Gemini 側はプリペイドで月の上限 800 円（約5ドル）と答えた（Claude が写した）。本番のキーはリリースのときに入れる。
- [ ] T052 （Nao）「Deploy staging」を main で動かし（マイグレーション 0003 が当たる）、quickstart の 8 を確かめる（iPhone の Safari と Android の Chrome でのボタンの位置と相談の流れ、おすすめの質、「旅程表に追加」、3問目の答えからおすすめまで 10 秒以内〈SC-003〉、SC-008）。
- [ ] T053 Workers Logs で、`/oji/answers` のおすすめの要求の CPU 時間（R-08）と、`type: "oji"` の行に個人の値が無いこと（R-10）、D1 の記録（quickstart の 8 の `SELECT`）を確かめ、結果を `docs/staging-checks.md` の F10 に書く（件数と合否だけ。実データの値は書かない）。CPU が 10ms を超えるなら、R-08 の案（店の一覧の文字列を覚えておく）を tasks に足して Nao に知らせる。
- [ ] T054 （Nao）数日後に Google AI Studio の使用量で1相談あたりの費用を確かめる。月の支払いの上限に達したときの Gemini の本当の応答が分かったら、`docs/staging-checks.md` に書き、429 以外なら contracts/gemini.md の 4 の扱いを直すタスクを足す。
- [ ] T055 （Nao）リポジトリのプライベート化（時期は Nao。前に plan の「Nao に知らせること」の確かめ）。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**: 関門1の後。T002 と T003 は並べてよい。
- **Foundational（Phase 2）**: Setup の後。すべてのストーリーを止める。テスト（T004〜T012）を先に書き、T013（テーブル）は T009 を書いた後、T017 の前。T018（差し替え）は E2E を流す Phase の前。
- **US1（Phase 3）**: Phase 2 の後。MVP。
- **US2（Phase 4）**: US1 の後（`recommended` の表示を広げる）。
- **US3（Phase 5）**: US1 の後。US2 と同じ `oji-sheet.tsx` を触るので、US2 の後に1つずつ。
- **US4（Phase 6）**: US1 の後。`oji-sheet.tsx` を触るので、US3 の後。
- **US5（Phase 7）**: US1 の後ならいつでも（コードは Phase 2・3 にある。T036 は文書だけ）。
- **Polish（Phase 8）**: 全ストーリーの後。T037・T040・T048 は Phase 3 の後ならいつでも。T036 と T040 はどちらも `docs/architecture.md` の 14 節を触るので、並べない（T036 の後に T040）。
- **Phase 9**: T051 は関門1の後ならいつでも。T052〜T054 は関門2とマージの後。

### Within Each User Story

- テストを先に書き、失敗することを確かめてから実装する。
- 同じファイル（`app/components/oji-sheet.tsx`・`e2e/oji-consult.spec.ts`・`app/i18n/ja.ts`・`en.ts`）を触るタスクは順に行う。

### Parallel Opportunities

- T002 と T003。T004〜T012（別のファイル）。T014・T015・T016。T023。T028 と T027 の作成。T033 と T032 の作成。T037・T038・T039・T045・T048（T040 は T036 の後）。

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1・2 を済ませる。
2. US1 を済ませ、差し替えの Gemini で、ボタン → 3問 → おすすめを E2E で確かめる。
3. US2（詳細と旅程表）で行動につなげ、US3・US4 で一時的なやりとりと守りをそろえる。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- 実装は Sonnet（effort high）に、Phase を1つずつ渡す。「（Nao）」「（CI）」のタスクと、Opus が自分でする T041 の確かめ・T042 は渡さない。
- Gemini の公式の文書で確かめること（T015 の構造化出力の項目名と出力の上限）は、確かめた結果をサブエージェントの報告に書かせ、Opus が文書の該当のページを見て確かめる。

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Verify tests fail before implementing
- Commit after each task or logical group（件名は `F10: …`）
- Stop at any checkpoint to validate story independently

---

## tasks を書くときに見つけて直したこと

- spec の Edge Cases の「載せている店が0件なら、相談を始めると知らせ、Gemini を呼ばない」を受ける約束が contracts に無かった → 2026-12-16、contracts/http.md の 1・2 に 503 `no_izakayas`（行を作らない・数えない）、data-model.md の 2・3.1・5、research.md R-10 の `result`、contracts/screens.md の 2 に足した（T009・T019・T033・T034）。
- data-model.md の 6 で「入れ方は tasks で決める」とした、1人の上限の E2E の入れ方 → 合成の新しい人でログインし、画面の中の `fetch` で始める口を 20 回呼ぶ（差し替えの Gemini なので外に通信しない。D1 に直接書く道を足さない）（T032）。

---

## 独立したレビューで直したこと

2026-12-16、tasks を別のエージェントが読んで確かめた（読むだけ。テストは流していない。高 2・中 8・低 13）。直したこと:

- 高: 終わった相談への答えを、T020・T032 は 409、data-model.md の 3.3 の文は 404 としていて食い違っていた → 3.3 の読みの文から状態の条件を外し、「その人の相談が無い → 404、`in_progress` でない → 409」に分けた（data-model.md の 3.3、T020）。
- 高: 相談する E2E と撮影で、どの人を使うかが無く、1人1日20回に当たりうる → `e2e/helpers/oji.ts` で `uniqueGoogleSub` の新しい人としてログインする決まりと、E2E と撮影の前の `pnpm db:reset`（サイトの500回）を共通の決まりに足した（T021・T041）。
- 中: vitest が `.dev.vars` の本物のキーを読む（env を偽の値か無しに上書き、差し替えた `fetch` はほかの宛先を失敗に）、`AbortSignal.timeout` が偽の時計で進まない（`TimeoutError` で確かめる）、workerd では CPU を計れない（目安は `test/node/oji-cpu-estimate.test.ts`）、ブラウザの要求の差し替えではサーバーの Gemini の呼び出しを止められない（E2E のビルドの `build/server` に本物の呼び出しが無いことを `--expect-present` で確かめる）、`GEMINI_MODEL` は `wrangler types` が型を作る（`env.d.ts` には `GeminiSecretEnv` だけ）、E2E の差し替えが言語・何問目か・店・トークンの数を見る必要（`OjiPromptInput` の全部を見てよい、キーを確かめない、「遅れる」は待たない）、Radix の Sheet はサーバーの描画で中身が出ない（状態ごとの部品 `OjiQuestionView`・`OjiRecommendedView`・`OjiErrorView`・`OjiLoginRequiredView` を export。data-model.md の 5）、US2 の場面 4（ログイン切れで追加）の E2E が無かった（T027）。
- 低: `batch` の失敗の起こし方（一時的なトリガー）とサイトの500回の作り方と消すテーブルの並び（T009）、research.md の古い記述（R-02 の「1問目」→「1/3」、R-07 のキーが無いときの記録）、500 のエラーページにボタンが無いこと（T021）、ログインの案内の戻り先（`navItems()` の `account` の `href`。T034）、`--nav-offset` と `safe-area` の2重（T024）、[P] と並びの矛盾（T026・T013・T036 と T040）、`console.error` も捕まえる（T035）、差分台帳の JavaScript が要る機能（T048）、名前の無い旅程表（T028）、`gemini_calls` が 4 のときとよそのオリジンの POST の確かめ（T019・T020）。

---

## 実装の後の独立したレビューで直したこと（T042。2026-12-17）

別のエージェントがコードを読んで確かめた（読むだけ。高 0・中 3・低 6）。直したこと:

- 中: Gemini が答えた後（費用がかかった後）に D1 の書き込みが失敗したり、競う要求に先を越されたりすると、Gemini の回数とトークンが記録に残らず、500 のときは相談が進行中のまま残った → `settleConsultation`（data-model.md の 3.6a）で、回数とトークンを足し、進行中なら failed にする。応答の状態の番号は変えない（contracts/http.md）。
- 中: 答えを選ぶと、押したボタンが消えて、次の質問とおすすめが読み上げられなかった → 2問目からとおすすめで、質問の文・見出しにフォーカスを移す（contracts/screens.md の 2）。
- 中: ボタン（72px と余白）が、画面の一番下の右の中身を隠しうる（CI の SC-007 の E2E で、旅程表の並べ替えのボタンが重なって落ちた）→ ボタンを出している間、`--oji-button-space` の分を `<body>` の下の余白と `scroll-padding-bottom` に足す（contracts/screens.md の 1）。画面の高さいっぱいの枠（トップ・問い合わせ・マイページ・名前の編集）は、その分を引いて、スクロールが出ないようにした。
- 低: Gemini に送る店のデータの改行と区切りの文字を整える（contracts/gemini.md）、Gemini の文の双方向の制御文字を断る、おすすめのときに載せている店が0件なら Gemini を呼ばない、画面を移ってシートが閉じたときにフォーカスをボタンに戻さない、プライバシーポリシーの記録の項目に利用量を足す（文案）。
- 低（直さない）: 規約の「18 歳未満は使えない」は、画面での年齢の確かめをしない（規約の決まりだけ）。関門2で Nao に伝える。

---

## 全部の確かめの結果（T043・T044・T046・T047。2026-12-17）

- 手元（Node 26.14.0）: `prisma generate`、`check-migrations`（6/6）、`check:forbidden`、`typecheck`（e2e を含む）、`pnpm test`（Workers 104 ファイル 2791 件・scripts 23 ファイル 530 件）、本番と staging のビルドと `check-build-artifacts`、E2E のビルドと `--expect-present`。どれも通った。手元に Chromium が無いので、E2E と撮影は CI で流した。
- CI（Actions の「CI」。コミット c022d40）: `check`・`legacy-sql`・`e2e`（1153 件）がすべて通った。その後のコミットは文書だけ。
- 撮影（Actions の「Screenshots」、`@f10`。コミット c022d40）: 23 枚が撮れ、撮影の中の確かめ（長い選択肢と長い店名の折り返し、拡大 200%）も通った。画像は Actions の成果物（7 日）にあり、この環境からは取り出せないので、画像そのものは関門2で Nao が見る。
- T007 の CPU の目安（`test/node/oji-cpu-estimate.test.ts`、Node。合否にしない）: 合成の 155 店のおすすめの要求の組み立て 1回あたり 0.987 ms（本文 21549 文字）、3 店のおすすめの答えの検査 1回あたり 0.089 ms。本当の CPU 時間は staging の Workers Logs で確かめる（T053）。
- `/speckit-converge`（T046）: 足す作業は無し。残りは決まっている LOW の2件（規約とプライバシーポリシーは Q-006 のとおり日本語だけ、18 歳未満の決まりは画面で確かめない）で、PR の本文に書いて関門2で Nao が見る。

