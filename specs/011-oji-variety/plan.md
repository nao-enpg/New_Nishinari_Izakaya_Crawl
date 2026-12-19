# Implementation Plan: 西成おぢの質問と答えに変化を持たせる（F11）

**Branch**: `feat/f11-oji-variety` | **Date**: 2026-12-17 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/011-oji-variety/spec.md`（Parent roadmap: ROADMAP.md → entry F11。元の機能は F10）

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

F10 の相談の流れ（あいさつ → 3問 → おすすめ）と守り（ログイン・回数・照らし合わせ・記録）はそのままにして、毎回の中身に変化を持たせ、入口と出口に2つの近道を足す。

作り方の要点:

- **相談の始めにサーバーが選ぶ**（R-03）: 3問の題材（店のデータにある軸だけ。前回の1問目の題材を除く）、各問の選択肢の数とおまかせの問、口調のつまみ、近況のお題。乱数は外から渡せる関数で、選んだ値の名前を相談の記録（`variety_json`）に残す。後の要求は引き直さず記録を読む。
- **時の情報**（R-04・S-02）: 日本時間の曜日（祝日も計算で入れる）・時間帯・季節を、各要求で計算して要求に入れる。題材は時の重みで選ぶ。
- **前回の質問**（R-08）: 同じ人の最新の相談の質問の文を、1回の D1 の読みで取り、1問目の要求の資料の欄に入れる。
- **口調の見本の質問を外す**（FR-001）と、考える量を **low** にする（S-06。出力の上限を上げ、打ち切りは 8 秒のまま）。
- **反応の一言**（R-09）: 2問目・3問目・おすすめの答えの形に `reaction` を足す。合わなければ反応だけ捨てて続ける。答えた問の行に記録し、画面は次の質問の上に吹き出しで出す。
- **おすすめの偏りを減らす**（R-07）: 店は全件のまま、並びを相談ごとに混ぜ、紹介文が空の店に印を付ける。
- **待つ間の一言**（R-14）: 辞書の束からブラウザで選ぶ。Gemini は使わない。
- **2つの近道**（S-03）: 新しい口 `POST /oji/pick`（1問目を見ていて、まだ答えていない間だけ。1店）と `POST /oji/others`（おすすめの後。1相談2回まで。すすめた店はサーバーが除く。きまぐれの後も1店ずつ。S-01）。どちらも回数に数えず、1つの文で持ち分を取って二重送信を止める。
- **記録**（S-04）: マイグレーション 0004 で5列を足すだけ。

技術の比較と決定は [research.md](research.md)。**関門1の選択 S-01〜S-07** は、下の「Selections for Gate 1」。

## Technical Context

**Language/Version**: TypeScript 6.0。実行は workerd（Worker）とブラウザ。CI の検査の道具は Node 26

**Primary Dependencies**: React Router 8.5（画面を持たない経路を2つ足す）、zod 4.6.7、Gemini API（REST `generateContent`、`gemini-3.5-flash-lite`）。**依存は足さない**（祝日の計算も自前。S-02）

**Storage**: D1。`oji_consultations` に `kind`・`variety_json`・`others_count`、`oji_consultation_turns` に `reaction`、`oji_recommendations` に `round`（data-model.md）。マイグレーション `migrations/0004_oji_variety.sql` は足すだけ（`prisma migrate diff` がテーブルの作り直しを出したため、`ADD COLUMN` の5つを手で書き、`check-migrations.ts` で schema.prisma との一致を確かめた。tasks.md T010 の記録）。変化の元は文書 `app/lib/oji/oji-topics.md`・`oji-voice.md` と辞書

**Testing**

- Vitest: 乱数の種と時刻を固定した純粋な関数（`variety.ts`・`time-of-day.ts`・文書の読み解き・要求の組み立て・答えの検査）、workerd のローカル D1（前回の質問、記録、2つの近道の持ち分、`batch` の原子性）、経路の関数（`fetch` を差し替えて状態の一覧のすべて）
- Playwright: E2E のビルドで Gemini を差し替え、US1〜US6、390px とパソコンの幅、日本語と英語、コントラスト

**Target Platform**: Cloudflare Workers（Free。CPU 10ms／要求）。スマホとパソコンのブラウザ

**Project Type**: Web アプリ（SSR の1つのプロジェクト）

**Performance Goals**

- 最後の答えからおすすめまで 10 秒以内（SC-006a）。考える量 low で待ちが延びるので、Gemini の打ち切りは 8 秒のまま、ブラウザは 15 秒のまま。staging で測る（quickstart の 7）。
- CPU: 足すのは文書の読み解き（起動のとき1回）、乱数、155 店の並びの混ぜ方、前回の質問の1回の読み。F10 のおすすめの要求より小さい（R-12）。
- サブリクエスト: 始める口で D1 の読みが1回増えるだけ。

**Constraints**

- F10 の決まりをすべて守る（Gemini にユーザーの値を渡さない、ログに文を出さない、CSP を変えない、Places API の値を渡さない）。
- 口調の「3. 使わない書き方」と「4. 守ること」は変えない。関西弁・半角カタカナ・長さは揺らさない（2026-12-17 Nao）。
- ふつうの相談の Gemini の呼び出しは4回のまま（FR-023）。
- 店のテーブルに列を足さない。距離・現在地は使わない。

**Scale/Scope**

- staging の載せている店は 155 店（紹介文あり 73 店）。タグは 30 種（2026-12-17）。
- 足す経路は2つ、足す文書は1つ（`oji-topics.md`）、変える部品はシート1つ。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. Legacy Parity | 合格 | 現行（Rails 版）に当たる機能は無い。差分台帳 A-005 に F11 で足すものを書き足した（v0.31。spec の Legacy Coverage）。現行の URL と画面は変えない |
| II. Data Integrity on D1 | 合格 | 書く処理は1つの文か `env.DB.batch`。きまぐれと「ほかの店も」の持ち分は1つの `UPDATE … WHERE` の条件で取る（二重送信は変わった行の数で分かる。data-model.md の 3.3・3.4）。持ち主の確かめは文の条件（`user_id = ?`）。マイグレーション 0004 は足すだけの `ADD COLUMN` 5つ（diff が作り直しを出したため手で書き、`check-migrations.ts` の食い違いの検査で確かめる） |
| III. Security & Privacy | 合格 | 2つの口は F10 と同じく CSRF・ログイン・本文の大きさ・zod の strict を通る。Gemini への要求はユーザーの値を持てない型のまま（足すのはサーバーが選んだ名前と、同じ人の前回の質問の文だけ。番号・日時は渡さない）。前回の質問は資料の欄に入れ、指示として扱わせない。記録の `variety_json` は選んだ値の名前だけ。ログに文を出さない。他人と未ログインで近道を使えないことをテストする |
| IV. Google Terms & External APIs | 合格 | 考える量 low の費用を見積もった（S-07。月5ドルの上限の中）。ふつうの相談の呼び出しは4回のまま。近道は1相談2回までに抑えた。Gemini の失敗はシートの中だけで知らせる |
| V. Bilingual ja/en | 合格 | 足す決まった文言（待つ間の一言・おまかせ・2つのボタン・知らせ）は辞書に日英で置く（文案は Nao が承認）。おぢの文は相談の言語で作らせる |
| VI. Test Coverage | 合格 | FR-022 のテストを tasks で実装の前に置く: 乱数と時刻を固定した単体、ローカル D1 の結合、Gemini を差し替えた E2E（US1〜US6、4つの幅と言語） |
| Technology & Platform | 合格 | 構成は変えない。依存を足さない。architecture.md の 4 節（URL の表に2つの口）・8 節（ログの `step`・`result`）・14 節（足す列）と費用の見積もり（v0.5）を実装の PR で直す |
| Workflow & Gates | 合格（関門1。2026-12-17） | spec の `Input` に ROADMAP の ID（F11）がある。clarify は 2026-12-17 に Nao が4つ決めた。plan の S-01〜S-07 は 2026-12-17 に Nao が決めた・承認した。analyze は CRITICAL・HIGH 0、チェックリストの16項目は Nao が全部 OK と判定（どちらも 2026-12-17）。関門1を通った。独立したレビューは受けて反映した（tasks.md の最後） |

**Post-design re-check（Phase 1 の後）**: 合格（2026-12-17）。data-model と contracts で決めたこと（足す5列、持ち分の文、2つの口の形、要求の材料と答えの形、画面の状態）は上の根拠に含めた。違反は無い。

## Selections for Gate 1

**2026-12-17 Nao の答え**: S-01「出す」（きまぐれの後にも「ほかの店も」を出し、おまかせで1店ずつ）、S-02「祝日も入れる」（祝日を計算で入れる）。S-03・S-05・S-06・S-07 は 2026-12-17 に Nao が承認（「5列の中身をおしえて、あとはおけ」）。S-04 は5列の中身を説明した後に Nao が承認（2026-12-17「承認」）。中身と比べた案は [research.md](research.md)。

| ID | 選択 | おすすめ・決定 | 台帳 |
| --- | --- | --- | --- |
| S-01 | きまぐれの後の「ほかの店も」 | **出す**。まだすすめていない店から、おまかせで1店ずつ。1相談2回まで、数えない（2026-12-17 Nao） | A-005 |
| S-02 | 祝日の扱い | **祝日も計算で入れる**（振替休日・国民の休日まで。依存は足さない。2026-12-17 Nao） | 無し |
| S-03 | 2つの近道の口 | **新しい口を2つ**（`POST /oji/pick`・`POST /oji/others`）。F10 の口と同じ守り。持ち分は1つの文で取る | A-005 |
| S-04 | 記録の列 | **足すだけの5列**（`kind`・`variety_json`・`others_count`・`reaction`・`round`）。マイグレーション 0004。索引は足さない | 無し |
| S-05 | 変化の元の置き場所 | 題材は **新しい文書 `oji-topics.md`**、つまみと近況のお題は **`oji-voice.md`**（「1. つまみ」に選ぶ値の列、「6. 近況のお題」の章）、待つ間の一言は **辞書** | 無し |
| S-06 | 考える量 low の上限と時間切れ | 出力の上限を **質問 2,048・おすすめ 3,072** に上げる（考えた分を含むため。費用は使った分だけ）。打ち切りは **8 秒のまま** | 無し |
| S-07 | 費用 | **1相談 約0.0087ドル（月5ドルで約575相談）**、「ほかの店も」を2回使った相談は最大約0.016ドル | 無し |
| S-08 | 1人1日の上限 | **20回 → 10回に下げる**（1人の月の最大 約2.6ドル、「ほかの店も」を毎回2回で約4.8ドル。全体500回は変えない。2026-12-17 Nao「1日10回に下げる」） | 無し |

### Nao に知らせること

- **マイグレーション 0004 も戻せない**（S-04）: 足すだけなので、F10 のコードのまま 0004 を入れても動く。staging にはマージの後、本番にはリリースのときに入れる（quickstart の 6）。
- **考える量 low で待ちが延びる**（S-06）: 打ち切りは 8 秒のままにしたので、待ちが延びすぎると時間切れの知らせが増える。staging で測り（quickstart の 7）、増えたら打ち切りか考える量を見直す相談をする。
- **「ほかの店も」が失敗しても、その回は使ったものとして数える**（research.md R-11）: Gemini を呼んだ費用がかかっているため。前のおすすめは消えない。
- **文案の承認**: 口調の文書の新しい見本（質問の見本を外した後のあいさつ・反応など）、近況のお題の一覧、題材の文書、待つ間の一言、ボタンと知らせの文言。実装の中で出す。
- **題材の候補はタグから作った6つ**（research.md R-05）: エリア・呑み方・呑む時間・料理・店の雰囲気・呑んだ後のお楽しみ。「公衆トイレ」は入れていない。Nao がタグを足したら、`oji-topics.md` に行を足せば題材が増える。
- **1人の上限を10回に下げる**（S-08）: F10 で決めた20回を変える。上限の知らせの文も「10回まで」になる。staging と本番の両方に、デプロイした時点で効く。
- **祝日の計算は法律が変わったら直す**（S-02）: 新しい祝日ができたら、`time-of-day.ts` とテストを直す。

## Project Structure

### Documentation (this feature)

```text
specs/011-oji-variety/
├── spec.md
├── plan.md              # この文書
├── research.md          # 比較と決定（S-01〜S-07、R-01〜R-15）
├── data-model.md        # 足す列、variety_json、文、時の情報、画面の状態
├── quickstart.md        # 確かめ方（1〜5 はマージの前、6〜7 はマージの後）
├── contracts/
│   ├── http.md          # 変える2つの口と足す2つの口
│   ├── gemini.md        # 要求の材料・文・答えの形の変更
│   └── screens.md       # 反応の吹き出し・きまぐれ・ほかの店も・待つ間の一言
├── checklists/
│   ├── requirements.md  # spec の自己点検
│   └── review.md        # /speckit-checklist で作る（Nao が印を付ける）
├── screenshots/         # 関門2の画面の撮影
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
app/
├── routes.ts                            # oji/pick と oji/others を足す
├── routes/
│   ├── oji-consultations.ts             # 前回の質問の読み、variety の選択と記録、first の要求に足す
│   ├── oji-answers.ts                   # variety の読み、反応、おまかせ、kind = 'normal' だけ
│   ├── oji-pick.ts                      # POST きまぐれ（新しい。画面を持たない経路）
│   └── oji-others.ts                    # POST ほかの店も（新しい。同上）
├── components/oji-sheet.tsx             # 反応の吹き出し・きまぐれ・ほかの店も・待つ間の一言
├── i18n/ja.ts・en.ts                    # oji.sheet.thinkingPhrases・oji.omakaseChoice・oji.pick.*・oji.others.*
└── lib/oji/
    ├── oji-voice.md                     # 「1. つまみ」に選ぶ値の列、「5. 見本」から質問の見本を外す、「6. 近況のお題」
    ├── oji-topics.md                    # 題材の候補・関わるタグ・時の重み（新しい）
    ├── voice-config.ts                  # 2つの文書の読み解き（新しい。?raw）
    ├── variety.ts                       # 相談の始めに選ぶもの（新しい。純粋な関数）
    ├── time-of-day.ts                   # 曜日（祝日）・時間帯・季節（新しい。純粋な関数）
    ├── random.ts                        # 乱数の関数と並びの混ぜ方（新しい）
    ├── prompt.server.ts                 # 材料と文の追加、low、出力の上限
    ├── output.server.ts                 # reaction・pick・others の検査、おまかせの重なり
    ├── gemini-client.server.ts          # mode に合わせた検査の呼び分け
    ├── gemini-client.e2e.server.ts      # 差し替えの答えを足す
    ├── limits.ts                        # 1人1日の上限を 20 → 10（S-08）
    ├── request.server.ts                # pick と others の本文
    ├── oji-log.server.ts                # step（pick・others）と result（none・exhausted）
    └── consultations.server.ts          # 前回の質問、きまぐれと回の持ち分、記録の文の変更
prisma/schema.prisma                     # 5列を足す
migrations/0004_oji_variety.sql          # ADD COLUMN の5つ（手で書き、check-migrations.ts で確かめる）
test/                                    # 単体と D1 の結合（FR-022）
e2e/oji-variety.spec.ts                  # US1〜US6
docs/architecture.md                     # 4・8・14 節
docs/poc/2026-11-14-cost-estimate.md     # v0.5、F11 の節
docs/staging-checks.md                   # F11 の節（マージの後）
```

**Structure Decision**: F10 と同じ1つのプロジェクト。F11 の決まりは `app/lib/oji/` に足し、乱数と時刻に触れる処理は純粋な関数に分けて、経路の関数が `new Date()` と乱数の関数を1回だけ作って渡す。

### CI に足すもの

- 足すジョブも検査も無い。`check` と `e2e` が F11 のテストを流す。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反は無い。注記しておくもの:

| 項目 | なぜ要るか | より簡単な案を採らない理由 |
| --- | --- | --- |
| 選んだ値を `variety_json` の1列にまとめる（S-04） | 題材・つまみは Nao が文書で増減する。列にすると、増やすたびにマイグレーションが要る | 1つずつの列は、検索はしやすいが、SC-001 の数えは `json_extract` で足りる |
| 祝日を自前で計算する（S-02） | 依存を足さない（憲法）。祝日の一覧を毎年入れる作業を無くす | 祝日のライブラリは便利だが、使うのは1つの関数だけで、依存を足す理由にならない |
| 近道の口を2つ足す（S-03） | 口ごとに使える時と二重送信の決まりが違う | `/oji/answers` に混ぜると、答えの照らし合わせ（FR-017a）の分かれ道が増える |
