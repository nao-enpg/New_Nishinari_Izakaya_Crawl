# Implementation Plan: 西成おぢに相談（F10）

**Branch**: `feat/f10-oji-consult` | **Date**: 2026-12-16 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/010-oji-consult/spec.md`（Parent roadmap: ROADMAP.md → entry F10。Issue #24）

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

どの画面にも右下に、いらすとやのおぢの絵の丸いボタン（白い丸、直径 72px、縁の線なし）を置く。押すと下から出るシートで、おぢ（Gemini 3.5 Flash-Lite）があいさつし、3問の質問を選択肢で聞き（3問で固定。2026-12-16 Nao）、今一覧に載っている店から1〜3店を理由つきですすめる。使えるのはログインしている人だけで、1人1日20回・サイト全体で1日500回まで。質問と選択肢は相談のたびに Gemini が作る（2026-12-16 Nao）。

作り方の要点:

- **呼び方**（S-02）: ブラウザは自サイトの2つの口（相談を始める・答える）にだけ送る。サーバーが Gemini を1回の相談でいつも4回呼ぶ（1問目・2問目・3問目・おすすめ）。1つの要求で呼ぶのは1回だけで、次に何をするかは問の番号だけで決める（Gemini にも利用者にも「これで最後か」を聞かない）。店の情報を渡すのは、おすすめの1回だけで、その要求でその人の旅程表の一覧も返す（「旅程表に追加」の選び先）。
- **認証は横から付ける**（S-02・R-04。FR-017b）: 誰の相談かは、サーバーがセッション（`userContext`）で確かめ、D1 の文の条件に入れる。Gemini への要求は、ユーザーに関わる値を持てない型（`OjiPromptInput`）からだけ作る。Gemini の答えで、誰の相談か・何をしてよいかを決めない。
- **答えの照らし合わせ**（R-05。FR-017a）: ブラウザが送るのは、何問目かと選択肢の番号だけ。サーバーが記録した選択肢の数の中の番号でなければ、Gemini を呼ばずに断る。Gemini に渡す答えは、サーバーが記録した選択肢の文。
- **Gemini の答えの検査**（R-06。FR-017）: 決めた形（JSON の構造化出力）と長さを zod で確かめ、合わないもの・リンクや HTML の印を含むもの・載っていない店の番号は捨てる。画面には文字としてだけ出す。
- **回数**（S-03）: 相談を始めるときに、1つの SQL の文で「その人の今日の数 < 20 かつ サイトの今日の数 < 500」を確かめて行を作る。日は日本時間の日付（`day_jst`）で数える。
- **記録**（S-04）: 新しいテーブル3つ（相談・やりとり・すすめた店）。マイグレーション `0003`。
- **口調**（S-06）: `oji-voice.md` を `app/lib/oji/oji-voice.md` に移し、`?raw` で読んでシステムの指示に入れる。
- **Gemini の呼び出し**（S-07）: SDK を足さず、`fetch` で REST の `generateContent` を呼ぶ。E2E のビルドでは、決まった答えを返す差し替えのモジュール（vite の別名）にする。
- **費用**（S-08）: 1回の相談で約0.009ドル。5ドルで月に約550回。

技術の比較と決定は [research.md](research.md)。**関門1の選択 S-01〜S-08** は、下の「Selections for Gate 1」。

## Technical Context

**Language/Version**: TypeScript 6.0（`package.json` で固定）。実行は workerd（Worker）とブラウザ。CI の検査の道具は Node 26

**Primary Dependencies**

- React Router 8.5（画面を持たない経路〈resource route〉の `action`。`Response.json()` で返し、シートは `fetch` で呼ぶ。F5 の並べ替えと作りが違う理由は Complexity Tracking）
- shadcn/ui の `Sheet`（radix-ui 1.8.1 の Dialog を使う。`radix-ui` は既にあるので、部品のファイルを足すだけ）
- zod 4.6.7（既にある。要求の本文と Gemini の答えの検査）
- Gemini API（REST `generateContent`、`gemini-3.5-flash-lite`）。**依存は足さない**（`@google/genai` を入れない。S-07）

**Storage**: D1。新しいテーブル `oji_consultations`・`oji_consultation_turns`・`oji_recommendations`（data-model.md）。マイグレーション `migrations/0003_oji_consult.sql` は `prisma migrate diff` で作る。ブラウザの保存は使わない（やりとりは画面の部品の状態だけ。FR-012）

**Testing**

- Vitest と `@cloudflare/vitest-plugin`: 純粋な関数（日本時間の日付、要求の本文の読み方、Gemini の答えの検査、プロンプトの組み立て）、D1 の文（回数の上限、上限で断った行が1人1日1行、二重送信、持ち主の確かめ、`batch` の途中の失敗で何も残らないこと）、経路の関数（`fetch` を差し替えて Gemini の失敗・時間切れ・形の崩れ、状態の一覧〈contracts/http.md の 1〉のすべて）
- `scripts/test/check-build-artifacts.test.ts`・`test/node/wrangler-config.test.ts`: 差し替えの目印と `GEMINI_MODEL` の設定
- Playwright: E2E のビルドで Gemini を差し替え（`gemini-client.e2e.server.ts`）、相談の流れ・上限・失敗・未ログイン・フォーカス・コントラスト・ボタンの位置

**Target Platform**: Cloudflare Workers（Free。CPU 10ms／要求）。スマホ（iPhone の Safari、Android の Chrome）とパソコンのブラウザ

**Project Type**: Web アプリ（SSR の1つのプロジェクト）

**Performance Goals**

- 3問目の答えからおすすめまで 10 秒以内（SC-003）。1つの要求で呼ぶ Gemini は1回だけで、8 秒で打ち切る（R-02・R-07）。ブラウザは 15 秒で待つのをやめ、通信の失敗として知らせる。
- CPU: Gemini を待つ時間は CPU に数えない。1つの要求で使う CPU は、本文と JSON の読み書きと D1 の文だけで、10ms に収まる見込み。マージの後に staging の Workers Logs で計る（R-08）。
- サブリクエスト: 1つの要求で Gemini 1回と D1 数回（Free の 50 回より十分少ない）。

**Constraints**

- CSP（A-003）を変えない。ブラウザは自サイトにだけ送る（FR-027）。
- Gemini への要求に、名前・メール・Google の ID・位置・セッション・Cookie・CSRF の値・Firebase のトークン・ユーザーの番号を入れない（FR-008・FR-017b）。
- ログに、答えの本文・質問の文・理由の文・ユーザーの番号を出さない（FR-022、憲法 III）。
- Places API の応答の値を Gemini に渡さない（FR-007、憲法 IV）。
- 撮影とテストは合成データと差し替えた Gemini だけ。

**Scale/Scope**

- staging の載せている店は 155 店。1日最大 500 相談、1相談でいつも4回の呼び出し。
- 足す画面の部品はボタンとシートの2つ。足す経路は2つ（画面は足さない）。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. Legacy Parity | 合格 | 現行（Rails 版）に相談の機能は無い。新しい機能として差分台帳 A-005（specify で足した）に書き、spec の Legacy Coverage で要件に対応させた。現行の URL と画面は変えない |
| II. Data Integrity on D1 | 合格 | 書く処理はすべて1つの文か `env.DB.batch`（`$transaction` を使わない）。回数の確かめと行の作成は1つの `INSERT … SELECT … RETURNING`（R-03）。持ち主の確かめは書く文の条件の中（`user_id = ?`）。参照は `ON DELETE NO ACTION`（連鎖削除なし。店とユーザーを消す処理はどこにも無い）。マイグレーションは `prisma migrate diff` から |
| III. Security & Privacy | 合格 | API キーは Workers の secret `GEMINI_API_KEY`（Nao が入れる）。`VITE_` とリポジトリに入れない。入口の CSRF の確かめ（`workers/csrf.ts`）をそのまま通る。要求の本文は 1,024 バイトまで（`readLimitedBody`）。Gemini への要求はユーザーの値を持てない型から作る（R-04）。記録とログに個人の値を入れない（R-10）。Gemini の答えは文字としてだけ出す |
| IV. Google Terms & External APIs | 合格 | Gemini の失敗・時間切れ・上限は相談のシートの中だけで知らせる（R-07）。Places API の応答の値を渡さない。費用の見積もり（S-08）と月の上限5ドル（Nao が設定）。追加規約の 18 歳未満の決まりは spec の Assumptions のとおり規約の文案で扱う |
| V. Bilingual ja/en | 合格 | 決まった文言は辞書に日英で足す（文案は実装の中で出し、Nao が承認）。おぢの文は相談を始めたときの言語で作らせる（言語を切り替えると相談は消える。FR-012） |
| VI. Test Coverage | 合格 | 回数の上限・二重送信・持ち主・選択肢に無い答え・Gemini の答えの検査・要求にユーザーの値が無いこと・`batch` の原子性の単体と結合テストを、tasks で実装の前に置く。E2E は Gemini を差し替えたビルドで、US ごとの主なシナリオ |
| Technology & Platform | 合格 | 構成は憲法のテーブルのまま。依存を足さない（S-07）。CPU は staging で計る（R-08）。architecture.md の 4 節（URL の表に2つの口）・7 節（秘密と CSP）・8 節（ログの `type: "oji"`）・9 節（環境変数）・11 節（テスト）・14 節（D1）と費用の見積もりを実装の PR で直す |
| Workflow & Gates | 合格（関門1の途中） | spec の `Input` に ROADMAP の ID（F10）がある。clarify は 2026-12-16 に Nao が決めた。plan の独立したレビュー（2026-12-16）の指摘を反映し、同じ日に Nao が処理の流れの図を見て plan を承認した。残りは tasks の独立したレビュー、analyze（CRITICAL・HIGH が無い）、チェックリスト（`checklists/review.md`）の印 |

**Post-design re-check（Phase 1 の後）**: 合格（2026-12-16、レビューの指摘と3問の固定を反映した後に見直した）。data-model と contracts で決めたこと（3つのテーブル、回数の1つの文、2つの口の形、Gemini への要求の型と答えの形、差し替えのモジュール、絵の置き場所の案）は、上の I〜VI の根拠に含めた。違反は無い。

## Selections for Gate 1

**2026-12-16 Nao の plan の承認**: 処理の流れの図（3つの図: 相談を始める・質問に答える・おすすめを作る）を見て、「3問きくで固定する。最後かはユーザーにきかない／必要なインデックスやカラムはこの実装で追加してOK／あとは承認」。3問の固定を S-02・R-02 と contracts に写した。

**2026-12-16 Nao の答え**: S-01（毎回作る）・S-02（店の一覧はおすすめの1回だけ。「さっき回答した」）・S-05（「入れる。最終的にプライベート repo にする」）を Nao が決めた。S-03・S-04・S-06・S-07・S-08 は、データの持ち方とコードの書き方で、これまでの Nao の答え（回数・記録・口調の md・モデル・5ドルの上限）から決まるものとしておすすめのとおりにした（Nao には「これまでの答えで決まり」と伝え、異論は無かった。PR #47 のレビューで Nao が確かめる）。中身と比べた案は [research.md](research.md)。決定は spec の Assumptions に写した。

| ID | 選択 | おすすめ | 台帳 |
| --- | --- | --- | --- |
| S-01 | 質問と選択肢の作り方 | **毎回 Gemini が作る**（2026-12-16 Nao が決めた。決まった質問の文にする案は退けた） | A-005 |
| S-02 | 呼び方と回数 | **自サイトの口2つ**（`POST /oji/consultations`・`POST /oji/answers`）。質問は3問で固定し（Nao）、Gemini は1相談でいつも4回、1つの要求で1回。店の情報はおすすめの1回だけに渡す。認証はサーバーがセッションで付け、Gemini には渡さない | A-005 |
| S-03 | 回数の数え方 | **相談の記録の行を数える**。始めるときに1つの `INSERT … SELECT … WHERE` で上限を確かめて行を作る。日は日本時間の日付の列 `day_jst`。上限で断った相談も記録する（数えない） | 無し |
| S-04 | 記録のテーブル | **3つのテーブル**（相談・やりとり・すすめた店）。消す処理は作らない（FR-023） | 無し |
| S-05 | おぢの絵の置き場所 | **`public/images/oji.png` としてリポジトリに入れる**（2026-12-16 Nao。リポジトリは最終的にプライベートにする）。手元・E2E・撮影も本物の絵 | 無し |
| S-06 | 口調の文書の置き場所 | **`app/lib/oji/oji-voice.md` に移し、`?raw` で読む**。specs の文書は移した先を指す一文にする | 無し |
| S-07 | Gemini の呼び方 | **SDK を足さず `fetch` で REST を呼ぶ**。構造化出力・考える量は minimal・出力の上限・8 秒の打ち切り | 無し |
| S-08 | 費用の見積もり | **1相談 約0.009ドル、5ドルで月に約550回**。500回の日が続くと月の途中で Google の上限で止まり、シートで「休み」を知らせる | 無し |

### Nao に知らせること

- **絵の置き場所**（S-05）: Nao の決定でリポジトリに入れる。プライベートにするまでの間は、公開リポジトリから素材を取り出せる（いらすとやの再配布の禁止との関係は Nao が承知の上）。プライベートにするのは Nao の手の作業（時期は Nao が決める）。
- **リポジトリをプライベートにする前に確かめること**（Nao の作業。2026-12-16 時点の GitHub の料金表は確かめていない）: Actions の実行時間の無料枠（公開リポジトリは数えないが、プライベートは月の上限がある。CI の check・e2e・撮影・デプロイが毎回使う）、ブランチの保護やルールセットが今のプランでプライベートでも使えるか、コードスキャンなど公開リポジトリだけ無料の機能を使っていないか。
- **月の途中で止まりうる**（S-08）: サイト全体の 500 回を毎日使い切ると月に約15,000回で、5ドルを超える。そのときは Google の上限で止まり、月が替わるまでおぢは休む（spec の Assumptions のとおり）。
- **「おぢは休み」は月の上限のほかでも出る**: Gemini の 429 は、月の支払いの上限のほか1分あたりの回数の上限でも返り、どちらも「おぢは休み」と出す。月の上限に達したときの本当の応答は staging で確かめる（quickstart の 8）。
- **Gemini の generateContent は「旧来の」API と書かれている**: 後継として Interactions API が案内されているが、終わる日は出ていない（2026-12-16 確かめ）。終わる予定が出たら ROADMAP に切り替えを足す（FR-020a と同じ扱い）。
- **Nao の作業**: マージの後に、staging の Workers の secret に `GEMINI_API_KEY` を入れる、Google AI Studio で月の上限5ドルを確かめる、staging で本物の相談を確かめる（quickstart の 6・8）。リポジトリのプライベート化（時期は Nao）。規約とプライバシーポリシーの追記の文案の承認（FR-025）。

## Project Structure

### Documentation (this feature)

```text
specs/010-oji-consult/
├── spec.md
├── plan.md              # この文書
├── research.md          # 比較と決定（S-01〜S-08、R-01〜R-12）
├── data-model.md        # 3つのテーブル、回数の文、相談の状態の移り方、画面の状態
├── quickstart.md        # 確かめ方（1〜5 はマージの前、6〜8 はマージの後）
├── oji-voice.md         # 口調の決まり（実装で app/lib/oji/ に移し、ここは移した先を指す）
├── contracts/
│   ├── http.md          # 2つの口の要求と応答
│   ├── gemini.md        # Gemini への要求の作り方、答えの形と検査、差し替え
│   └── screens.md       # ボタン・シート・状態ごとの表示・フォーカス・撮影
├── checklists/
│   ├── requirements.md  # spec の自己点検
│   └── review.md        # /speckit-checklist で作る（Nao が印を付ける）
├── screenshots/         # 関門2の画面の撮影
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
app/
├── routes.ts                            # oji/consultations と oji/answers を足す
├── routes/
│   ├── oji-consultations.ts             # POST 相談を始める（画面を持たない経路。loader は 404）
│   └── oji-answers.ts                   # POST 答える（同上）
├── components/
│   ├── oji-button.tsx                   # 右下の丸いボタン（ハイドレーションの後だけ出す）
│   ├── oji-sheet.tsx                    # 下から出るシートと相談の状態
│   └── ui/sheet.tsx                     # shadcn/ui の Sheet（radix-ui の Dialog）
├── root.tsx                             # App にボタンとシートを置く（Layout には置かない。エラーページと /login では出さない）
├── content/terms.tsx・privacy-policy.tsx # 規約とプライバシーポリシーの追記（FR-025。文案は Nao が承認）
├── i18n/ja.ts・en.ts                    # oji.* の決まった文言
└── lib/oji/
    ├── oji-voice.md                     # 口調の決まり（specs から移す。S-06）
    ├── limits.ts                        # 1人 20・サイト 500 の定数
    ├── prompt.server.ts                 # システムの指示と要求の組み立て（OjiPromptInput だけを受ける）
    ├── gemini-client.server.ts          # fetch で generateContent（S-07）
    ├── gemini-client.e2e.server.ts      # E2E のビルドの差し替え（決まった答えと目印の文字列）
    ├── output.server.ts                 # 答えの検査（zod・長さ・リンクの印・絵文字・店の番号）
    ├── request.server.ts                # 要求の本文の読み方（1,024 バイト、zod）
    ├── oji-log.server.ts                # type: "oji" の1行（R-10）
    ├── day-jst.ts                       # 日本時間の日付と次に使える時刻
    └── consultations.server.ts          # D1 の文（回数つきの作成、答えの記録、次のやりとり、おすすめ、失敗）
prisma/schema.prisma                     # OjiConsultation・OjiConsultationTurn・OjiRecommendation
migrations/0003_oji_consult.sql          # prisma migrate diff で作る
public/images/oji.png                    # いらすとやの絵を高さ 124px に縮めたもの（S-05）
public/images/README.md                  # oji.png の元と使う所を足す
workers/env.d.ts                         # GEMINI_API_KEY?: string
wrangler.jsonc                           # vars に GEMINI_MODEL（gemini-3.5-flash-lite）。上と e2e・staging・production の4か所全部（vars は環境に引き継がれない）
vite.config.ts                           # e2e のビルドで gemini-client.server を差し替える別名
scripts/check-build-artifacts.ts         # 目印と Gemini の参照の確かめ（下の CI）
scripts/test/check-build-artifacts.test.ts
test/node/wrangler-config.test.ts        # GEMINI_MODEL が4か所にあること
test/                                    # 単体と D1 の結合
e2e/oji-consult.spec.ts                  # 相談の流れ・上限（上限だけに使う E2E のユーザー）・失敗・未ログイン・フォーカス
docs/architecture.md                     # 4・7・8・9・11・14 節
docs/staging-checks.md                   # F10 の staging の確かめ（CPU 時間・月の上限の応答など）
docs/poc/2026-11-14-cost-estimate.md     # Gemini の見積もり
```

**Structure Decision**: F1〜F9 と同じ1つのプロジェクト（React Router のフレームワークモード、`app/` と `workers/`）。相談の決まりは `app/lib/oji/` に置き、サーバーだけで使うものは `.server.ts` にする（ブラウザ向けの出力に入らないことをビルドで確かめる）。2つの口は画面を持たない経路にする。入口（`workers/app.ts`）の CSRF とセッションの仕組みはそのまま使う。

### CI に足すもの

- 足すジョブは無い。`check` と `e2e` が F10 のテストを流す。
- `scripts/check-build-artifacts.ts` に2つ足す（contracts/gemini.md の 5）: ブラウザ向けの出力（`build/client`）に `generativelanguage.googleapis.com` と `GEMINI_API_KEY` の名前が無いこと。差し替えの目印が staging と本番のビルドに無く、E2E のビルド（`--expect-present`）に有ること。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反は無い。憲法の SHOULD と照らして、注記しておくもの:

| 項目 | なぜ要るか | より簡単な案を採らない理由 |
| --- | --- | --- |
| Gemini を SDK でなく `fetch` で呼ぶ（S-07） | 依存を足さない（憲法）。Workers の Free の CPU とバンドルの大きさを増やさない | `@google/genai` は便利だが、使うのは1つの呼び出しだけで、依存を足す理由にならない |
| 1相談で Gemini をいつも4回呼ぶ（S-02） | 質問を毎回作る（Nao の決定）。店の情報をおすすめの1回だけに渡して量を減らす | 1回で全部を作ると、答えを照らし合わせられない（FR-017a） |
| 2つの口を画面を持たない経路にし、シートが `fetch` で呼ぶ（F5 の並べ替えは `useFetcher` と `runServerAction`） | `useFetcher` の送信の後は root の `loader` が呼び直され、シートを開いたまま後ろの画面の状態が変わる。`fetch` なら、通信の失敗（`network`）とサーバーの答え（状態の一覧）を分けて知らせられ、15 秒で待つのをやめられる | `useFetcher` と root の `shouldRevalidate` で呼び直しを止める案は、root の決まりを F10 のために変えることになり、ほかの画面への影響を確かめる量が増える |
