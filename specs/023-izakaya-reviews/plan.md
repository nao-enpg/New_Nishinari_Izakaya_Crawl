# Implementation Plan: 居酒屋のクチコミと詳細の操作の整理（F23）

**Branch**: `feat/f23-izakaya-reviews` | **Date**: 2026-12-22 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/023-izakaya-reviews/spec.md`（Parent roadmap: ROADMAP.md → entry F23。Issue #99。差分台帳 C-043・A-008）

## Summary

居酒屋の詳細を、店名とタグ → 丸いボタンの列（ログイン中は「旅程表追加」「経路検索」「YouTube検索」「クチコミ X」、ログインしていないときは後ろの3つ） → 写真の部品 → 紹介文 → クチコミの節、の並びにする。旅程表への追加と、クチコミを書くのは、下から出るシート（今の `ui/sheet.tsx`）。クチコミは新しいテーブル `izakaya_reviews` に保存し、誰でも読め、ログインした人が名前か匿名で書け、本人だけが消せる。画面と応答のデータには、書いた人を示す値（ユーザーの番号・Google の ID・人ごとに同じになる値・匿名の人の名前）を出さない。

作り方の要点（詳細は [research.md](research.md)）:

- **丸いボタンの列**（R-01）: 新しい部品 `DetailActions`。「経路検索」「YouTube検索」は今の URL への新しいタブのリンク、「クチコミ X」は同じ画面の節へのリンク（押したら節の見出しへフォーカス。R-09）、「旅程表追加」はシートを開くボタン。
- **旅程表追加のシート**（R-02）: F15 のフォーム（`useAddToPlanSubmit`）をシートの中に入れる。送り方・帯・二重送信の止め方は F14・F15 のまま。成功したらシートを閉じて帯、失敗はシートの中に帯と同じ見た目で出す（S-04）。
- **JavaScript が無いとき**（S-01）: 推しは、丸いボタンと「書く」をページの中のリンクにし、JavaScript が無いときだけ節の下に F15 の枠と書くフォームを出す（C-037 の「JavaScript が無くても足せる」を保つ）。
- **クチコミの読み出し**（R-03・S-02）: 詳細の loader の `batch()` に2文（件数と、新しい順の 50 件まで）を足す。往復は増やさない。最初に 5 件を描き、「もっと見る」は要求を出さずに 10 件ずつ足す（推し）。他人のクチコミには番号を渡さない（R-06）。
- **書く・消す口**（R-04・R-05）: 画面の経路で action を持つ `POST /izakaya_reviews`（書く）と `DELETE /izakaya_reviews/:id`（消す）。F14 と同じ `inline=1` と `useFetcher`、`clientAction`（`runServerAction`）。1日の上限・載せている店・二重送信（シートごとの `request_id`）は、1つの `INSERT … SELECT` の文の条件で守る。
- **消したクチコミ**（S-03）: 推しは、行を残して「消した」の印を付け、本文と名前を空にする（消したものも1日の数に入る。FR-014）。運営が消すのも同じ文で、印の値だけ違う。手順書は `docs/operations/review-removal.md`（R-12）。
- **本文の整え方**（R-07）: 改行の統一、制御文字・ゼロ幅の文字・向きの制御文字の除去、前後の空白、続く空行を2行まで。長さは今の書記素の数え方で 200 まで（UTF-16 で 2,000 まで）。
- **テスト**（R-14）: ドメインロジックの単体、ローカルの D1 の結合（口と文）、サーバーの描画の単体、E2E（新しい2本と、F15 の追加・詳細の E2E の直し）。

## Technical Context

**Language/Version**: TypeScript 6.0。CI は Node 26

**Primary Dependencies**: React Router 8.5（loader・action・`clientAction`・`useFetcher`）、shadcn/ui の Sheet（Radix の Dialog）・AlertDialog・Button、lucide-react のアイコン、`Intl.Segmenter`（今の書記素の数え方）。**依存は足さない**（R-13）

**Storage**: D1。新しいテーブル `izakaya_reviews` を1つ足す（`migrations/0005_izakaya_reviews.sql`。足すだけで、テーブルの作り直しは無い。[data-model.md](data-model.md)）。要求の中は今までどおり `env.DB` の文だけ（Prisma の client は使わない）

**Testing**: Vitest 5.1（`@cloudflare/vitest-plugin` のローカルの D1 で、文と口の結合テスト。サーバーの描画の単体テスト）と Playwright（E2E のビルド。スマホの幅 390px とパソコンの幅）

**Target Platform**: Cloudflare Workers（Free）とスマホのブラウザ（iPhone の Safari を含む）

**Project Type**: ウェブアプリ（React Router のフレームワークモード、SSR）

**Performance Goals**: 詳細を開く要求の D1 の往復は今のまま（ログイン中 2、ログインしていないとき 1）。書く・消すは要求1回と、詳細の loader の読み直し1回（root は読み直さない）

**Constraints**:

- Workers Free（CPU 10ms／要求）。詳細の loader が足すのは、件数1文と 50 行までの読み出しと、最初の 5 件の描画。見積もりは暖まった状態で +0.5ms 以下（50 件 × 本文 200 字の JSON でも約 35KB）。マージの後に staging で、CPU の上限を超えたエラー（1102）が0件、中央値 5ms 以下を確かめる（quickstart の 3。F4 と同じ基準）。
- D1 Free（1日に読み 500 万行・書き 10 万行・5GB）。月 500 PV の前提で、詳細1回の読みは今の店とタグの数行に、件数（その店のクチコミの数）と一覧（50 行まで）を足して多くて約 110 行。月に約 5.5 万行（1日の上限の 1% 未満）。書きは1件ごとに行1つと索引3つ（D1 は索引の更新も書きの行に数える）で、多くて1人1日 10 件。大きさは1件 1KB 未満。
- Google の SKU は増えない: 丸いボタンは今と同じ URL のリンク（API の呼び出しではない）。シートは写真の部品も地図も作らない。書いた・消した後の詳細の loader の読み直しでは、写真の部品（`key` が `placeId`、効果の依存がキーの文字列）は作り直されない（E2E で、作った要素の数が増えないことを確かめる）。
- 写真の部品の上に見えるものを重ねない（憲法 IV）。丸いボタンの列は写真の部品の上の行で、重ならない。シートは開いている間だけページ全体を暗い地で覆う画面の中の小窓（おぢのシート〈A-005〉・ホーム画面に追加の手順〈A-006〉と同じ）で、写真の部品に貼り付けて置くものではない（Nao に知らせること）。
- 本文と名前と書いた人を、ログと Workers Logs に出さない（FR-019）。Gemini に渡さない。

**Scale/Scope**: 詳細の画面（`app/routes/izakaya.tsx`）、新しい部品（丸いボタンの列・旅程表追加のシート・クチコミの節・書くフォーム・クチコミの1件）、新しい経路2つ、新しいドメインロジック（`app/lib/reviews/rules.ts`）と文（`app/lib/reviews.server.ts`）、マイグレーション1つ、辞書、規約とプライバシーポリシーの追記、運営の手順書、合成データ、テストと E2E

## Constitution Check（設計の前）

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | 詳細の並びと操作（screens.md の S03）が変わる → 差分台帳 C-043（承認）。クチコミは現行に無い → A-008（承認）。規約とプライバシーポリシーの追記（S09・S10） → A-008（文案は関門2で Nao が承認）。JavaScript が無いときの形（S-01）・件数（S-02）・消したクチコミ（S-03）は関門1で決め、C-043・A-008 に書き足す。マージ済みの F15（C-037）・C-033 の spec は直さない（flow-forward） |
| II. Data Integrity on D1 | `$transaction` を使わない（書くのは1つの `INSERT … SELECT` を含む1回の `batch()`、消すのは1つの `UPDATE`）。連鎖削除を使わない（参照は `ON DELETE NO ACTION`）。マイグレーションは `prisma migrate diff` で作り、足すだけ（1つ前の版のコードでも動く） |
| III. Security & Privacy | 書く人と消す人はセッションのユーザーだけ（要求の値から読まない）。消す文は文の中に持ち主の条件を持つ。CSRF は今の入口の確かめ（`workers/csrf.ts`）。本文は許可した名前だけを読む。他人と未ログインで消せないことをテストする。ログに本文・名前・番号を出さない。画面と応答に、書いた人のユーザーの番号・Google の ID・人ごとに同じになる値・匿名の人の名前を出さない（FR-009。R-06） |
| IV. Google の規約 | 写真の部品・地図は変えない。部品の上に何も重ねない（シートの扱いは上の Constraints）。SKU は増えない |
| V. Bilingual | 新しい文言は日本語と英語を辞書に置き、使わなくなった文言を外す。クチコミの本文と名前は書いた人の言葉のまま（`lang` を付けない）。日付の形は言語ごと（R-10） |
| VI. Test Coverage | ドメインロジックのテストを実装より前に置く。D1 の文と口はローカルの D1 で確かめる。持ち主の確かめ（消す）は他人と未ログインをテストする。US1〜US5 の主な場面に E2E を書く |
| Platform Constraints | 依存を足さない。Workers Free・D1 Free の見積もりは上の Constraints。フレームワークの機能（loader・action・`useFetcher`、shadcn/ui の部品）で作り、自前の層を足さない |

違反なし。

## Constitution Check（設計の後）

data-model.md・contracts/ を書いた後に照らし直した。

- II: 書く文（data-model.md の 3.2）は、1日の上限・載せている店・同じ `request_id` の行が無いことを1つの文の条件に持つ（読んでから書く形にしない）。消す文（3.3）は `user_id` の条件を持つ1文。消した行を物理的に消さないので、子のテーブルは無く、参照の壊れは起きない。
- III: loader の値（data-model.md の 4）と応答（contracts/http.md）の型に、`user_id`・`created_at`（時刻まで）・他人のクチコミの番号を入れる欄が無い。匿名のクチコミは名前の欄自体を持たない。持ち主の印（`mine`）と番号は、見ている本人のものにだけ付く。
- IV・Platform: 書いた後の読み直しは詳細の loader だけ（写真の部品は作り直さない）。
- 新しい違反なし。Complexity Tracking は無し。

## Selections for Gate 1

[research.md](research.md) の S-01〜S-05 と、文言の案。

- **S-01 JavaScript が無いとき（動き出す前を含む）の「旅程表追加」と「書く」**: A（おすすめ。ページの中のリンクにし、JavaScript が無いときだけ節の下に F15 の枠と書くフォームを出す）／B（JavaScript が要る機能にする。JavaScript が無いと押せない）／C（CSS の `:target` でシートの形を出す）
- **S-02 最初に出す件数と「もっと見る」**: A（おすすめ。最初 5 件、「もっと見る」で 10 件ずつ。loader が新しい 50 件までを渡し、押しても要求を出さない）／B（最初 5 件、「もっと見る」で口から 10 件ずつ取る〈何件目からの数で〉）／C（詳細の URL に件数を付け、loader が読み直す〈F8 の形〉）
- **S-03 消したクチコミの扱い**: A（おすすめ。行を残して印を付け、本文と名前を空にする）／B（行を残して印だけ付ける〈本文も残る〉）／C（行を消し、1日の数は別のテーブルで数える）
- **S-04 シートの中で送った結果の失敗の知らせ**: A（おすすめ。シートを開いたまま、欄の下に帯と同じ見た目で出す〈おぢのシートと同じ〉）／B（シートを閉じて画面の下の帯に出し、書きかけはもう一度開くと戻る）
- **S-05 画面の撮影（関門2）**: A（おすすめ。スマホ・日本語の5枚、スマホ・英語の1枚、パソコン・日本語の1枚）／B（スマホ・日本語の3枚だけ）
- **文言の案**: research.md の「文言の案」のテーブル（ボタンの名前の日本語は Nao の決定どおり）

### Nao に知らせること

- **シートと写真の部品**: シートは、開いている間ページ全体を暗い地で覆う画面の中の小窓なので、そのときは写真の部品（と Google の帰属）も暗い地の後ろになる。おぢのシート・ホーム画面に追加の手順と同じ扱いで、閉じれば元に戻る。spec の Edge Cases の「シートは写真の部品の上に重ならない」は、「シートや丸いボタンの列を写真の部品に貼り付けて置かない」の意味として作る。違う意味なら教えてほしい。
- **失敗の知らせの場所**（S-04）: spec の US4 の場面 6 は「帯（C-028）で知らせる」だが、シートを開いたままでは画面の下の帯がシートに隠れる。推しの A は、F14 のおぢのシートと同じく、シートの中に帯と同じ見た目（ログイン切れはログインのボタン付き）で出す。
- **匿名の説明**: 書くシートの説明に「匿名でも、運営には誰の投稿か分かります。」を足す案にした（プライバシーポリシーの追記と同じ中身を、書く場所でも伝えるため）。要らなければ外す。
- **書いた後の読み直し**: 書いた・消した後は、詳細の loader を1回読み直して節を出し直す（R-04。写真の部品は作り直さない）。root は読み直さない。
- **英語のボタンの名前**: スマホの幅で折り返さない短さにした（"Add to plan" など。文言の案）。
- 差分台帳 C-043・A-008 に、関門1の決定（S-01〜S-04）を tasks で書き足す。`docs/architecture.md`・`docs/design.md` の直しは下の「architecture.md と design.md の変える所」。

## Project Structure

### Documentation (this feature)

```text
specs/023-izakaya-reviews/
├── spec.md
├── plan.md              # この文書
├── research.md          # R-xx（決めたこと）・S-xx（関門1で選ぶ）・文言の案
├── data-model.md        # テーブル・マイグレーション・文・loader の値
├── quickstart.md        # 手元とマージの後の確かめ
├── contracts/
│   ├── http.md          # POST /izakaya_reviews、DELETE /izakaya_reviews/:id、詳細の loader の値
│   └── screens.md       # 詳細の並び・丸いボタン・シート・クチコミの節・文言
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks が作る
```

### Source Code (repository root)

```text
prisma/schema.prisma                       # IzakayaReview を足す（User・Izakaya に対の関係）
migrations/0005_izakaya_reviews.sql        # 新しい: CREATE TABLE と索引3つ（足すだけ）
app/lib/reviews/rules.ts                   # 新しい: 本文の整え方と検証・名前の出し方・表示する名前・日付の形・上限と件数の定数・送信の判定（純粋な関数）
app/lib/reviews.server.ts                  # 新しい: 一覧と件数の文（詳細の batch に入れる）・書く・消す
app/lib/reviews-request.server.ts          # 新しい: 書く・消すの本文を、決めた名前だけ読む（上限のバイト数）
app/lib/izakaya-list.server.ts             # 詳細の読み取りに、クチコミの2文を足す（同じ batch）
app/lib/action-failure.ts・action-notice.ts # 失敗の種類 limited、操作 review_create・review_destroy、帯の文
app/lib/flash.ts                           # 書くフォーム（JavaScript が無いとき）の欄の下の知らせのキー
app/routes.ts                              # izakaya_reviews と izakaya_reviews/:id を足す
app/routes/izakaya-reviews.tsx             # 新しい: POST（書く）。loader は 404
app/routes/izakaya-review.tsx              # 新しい: DELETE（消す）。loader は 404
app/routes/izakaya.tsx                     # 並びを変える。loader にクチコミ・自分の名前・request_id。shouldRevalidate
app/root.tsx                               # shouldRevalidate: クチコミの送信の後は root を読み直さない
app/components/detail-actions.tsx          # 新しい: 丸いボタンの列（旅程表追加のシートの開け閉めを持つ）
app/components/add-to-plan-form.tsx        # DetailAddToPlan をシートの中身と JavaScript が無いときの枠に分ける
app/components/review-section.tsx          # 新しい: クチコミの節（見出し・件数・一覧・もっと見る・書く／ログインの案内）
app/components/review-form.tsx             # 新しい: 書くフォーム（シートの中と、JavaScript が無いときの枠で同じ）
app/components/review-item.tsx             # 新しい: クチコミの1件（名前・日付・本文・自分の印と「…」）
app/components/delete-button.tsx           # 操作に review_destroy を足し、消えた後のフォーカスの先を渡せるようにする
app/app.css                                # JavaScript が無いときだけ見せる class（`@media (scripting: none)`）
app/i18n/ja.ts・en.ts                      # 新しい文言を足し、使わない文言（行き方を調べる・YouTubeで検索の行など）を外す
app/content/terms.tsx・privacy-policy.tsx  # 第13条（クチコミ）と「クチコミ」の節の追記（文案は関門2）
scripts/seed/                              # 合成のクチコミ（名前・匿名・E2E のユーザー本人のもの・消したもの・50 件を超える店）
docs/operations/review-removal.md          # 新しい: 運営がクチコミを消す手順書（R-12）
docs/architecture.md・docs/design.md        # 下の「変える所」
docs/deviations.md                         # C-043・A-008 に関門1の決定と版の行
test/reviews-rules.test.ts                 # 新しい: ドメインロジック
test/db/izakaya-reviews.test.ts            # 新しい: 文（一覧・件数・書く・上限・二重送信・消す・持ち主）
test/izakaya-reviews-route.test.ts         # 新しい: 書く口（確かめる順・応答・JavaScript が無いとき）
test/izakaya-review-route.test.ts          # 新しい: 消す口
test/izakaya-route.test.ts                 # 詳細の loader の値（FR-009 の欄が無いこと）
test/izakaya-page.test.tsx・detail-actions.test.tsx・review-section.test.tsx・add-to-plan-form.test.tsx  # サーバーの描画
e2e/detail-actions.spec.ts                 # 新しい: US1・US2
e2e/izakaya-reviews.spec.ts                # 新しい: US3〜US5、応答にユーザーの情報が無いこと
e2e/*.spec.ts・e2e/helpers/*               # F15 の詳細の追加・2つの行を使う E2E の直し（research.md R-14）
e2e/screenshots.spec.ts                    # @f23 の撮影（S-05）
```

**Structure Decision**: 今のフレームワークモードの1つのアプリのまま。新しい口は F14・F15 と同じ「画面の経路で action を持つ」形（R-04）。クチコミの決まりは F5 の `app/lib/plans/rules.ts` に倣って `app/lib/reviews/rules.ts` に純粋な関数で置き、サーバーとブラウザ（残りの文字数・送る前の確かめ）の両方が使う。

### architecture.md と design.md の変える所（tasks で写す）

| 文書と節 | 変える所 |
| --- | --- |
| architecture.md の 2 節 | 新しいファイル（経路2つ・部品4つ・`app/lib/reviews/`・`reviews.server.ts`・`reviews-request.server.ts`・手順書） |
| architecture.md の 3 節 | `/izakayas/:id` の loader の値にクチコミ（件数・50 件まで・自分の印）と、ログイン中だけ自分の名前と `request_id`。クチコミの送信の後は root を読み直さず、詳細だけ読み直す（`isReviewSubmission`） |
| architecture.md の 4 節（URL の互換表） | `POST /izakaya_reviews`・`DELETE /izakaya_reviews/:id`（新しい。現行に無い。A-008） |
| architecture.md の 5 節 | 居酒屋の詳細の並び・丸いボタンの列・2つのシート・クチコミの節・JavaScript が無いときの枠（S-01） |
| architecture.md の 6 節 | クチコミの本文と名前は `lang` を付けない。日付の形 |
| architecture.md の 7 節 | 未ログインの確かめの順に、書く・消すの口（本文を読んでからログインを確かめ、`inline=1` は 401） |
| architecture.md の 8 節 | ログの項目は足さない。本文・名前・番号を出さない。D1 の失敗は捕まえずに投げる（F5 と同じ） |
| architecture.md の 14 節 | `izakaya_reviews` のテーブルと参照、読み書きの文、1日の上限、消したクチコミの扱い（S-03）、`0005` のマイグレーション、運営の手順書へのリンク |
| design.md の 4 節 | 丸いボタンのアイコンの丸（丸い）、クチコミの1件の枠（20px） |
| design.md の 5 節 | 丸いボタンの列（大きさ・アイコン・名前の文字）、シート（高さを中身に合わせる）、クチコミの1件、「自分」の印、ラジオの見た目 |

CLAUDE.md の直しは要らない（新しい決まりは憲法と architecture.md の中で足りる）。

### CI に足すもの

無し（今の `check`・`e2e` に入る。マイグレーションは `node scripts/check-migrations.ts` が確かめる）。

## Complexity Tracking

無し。
