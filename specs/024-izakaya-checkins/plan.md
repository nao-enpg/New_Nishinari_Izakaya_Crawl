# Implementation Plan: 居酒屋のチェックインと来店回数（F24）

**Branch**: `feat/f24-izakaya-checkins` | **Date**: 2026-12-25 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/024-izakaya-checkins/spec.md`（Parent roadmap: ROADMAP.md → entry F24。論点 Doc「西成泥酔旅行 チェックイン機能の論点」の11件と紹介の1枚。差分台帳 A-012）

## Summary

居酒屋の詳細の、店名とタグの下（丸いボタンの列の上）に横長の「チェックイン」を置く。ログイン中の人が押すと、ブラウザがその場で現在地を取り直し（高精度・15 秒・使い回さない）、店の座標から 100m 以内なら、店の番号だけを `POST /izakaya_checkins` に送る。サーバーは新しいテーブル `izakaya_checkins` に1回1行を作る（1店1日1回・日の区切りは日本時間の朝5時・1日30店。1つの `INSERT … SELECT` の条件で守る）。来店回数は本人だけに、一覧とマイページのカード（1回以上のときだけ「来店 n回」）と詳細（「来店 n回・最終来店 M月D日」）で見せる。ログインの紹介のスライドに4枚目としてチェックインを足し、5枚にする。プライバシーポリシーに「チェックイン」の節を足し、運営が消す手順書を置く。

作り方の要点（詳細は [research.md](research.md)）:

- **判定はブラウザで**（R-01・R-02）: 改善点のフェーズ1の `requestCurrentPosition`（失敗の理由を4つに分けて返し、投げない）と `walkingDistance` を使う。100m 以内のときだけ送る。座標・距離は送らない・保存しない。取った現在地は置き場（近い10件・おぢの距離）にも入れない（`store: false`）。
- **口**（R-03）: 画面の経路で action を持つ `POST /izakaya_checkins`（F14・F23・お気に入りと同じ形）。店の番号は URL ではなく本文で送る（Workers Logs の URL にどの店にいたかを残さない）。`inline=1` の無い要求は 400。
- **1つの文で守る**（R-04・R-05）: 載せている店・有効な座標・その日（朝5時区切り）の数が 30 未満を `INSERT … SELECT` の条件に、1店1日1回を一意の索引 `(user_id, izakaya_id, visit_day)` に持たせる。作らなかった理由（済み・店が無い・座標が無い・上限）は同じ `batch()` の後ろの文で分ける。
- **成功の後は読み直さない**（R-06）: 応答の新しい回数と最後の日で詳細の表示を替える。一覧とマイページは F19 の戻ったときの値が送信で捨てられるので、新しい値を読む。
- **回数の読み出し**（R-07・R-08）: 詳細・一覧・マイページとも、今の `batch()` に1文を足すだけ（往復は増やさない）。一覧とマイページは店ごとの `GROUP BY` を1文。
- **ほかの人の値を出さない**（R-09）: 回数はいつもセッションのユーザーの条件で読み、ログインしていなければ読まない。値の型にほかの人の値の欄を持たない。
- **押せないとき**（R-10）: 位置情報の失敗（理由ごと。S-02）・遠い（距離）・座標の無い店（押せない＋添え書き）・上限を、今の帯（`ActionNoticeBar`）で知らせる。どの道でも落ちない。
- **テスト**（R-17）: ドメインロジックの単体（朝5時の境・100m の境・文）、ローカルの D1 の結合（口と文・本人だけ）、サーバーの描画の単体、E2E（`context.setGeolocation` で店の近く・遠く・許可しない）。

## Technical Context

**Language/Version**: TypeScript 6.0。CI は Node 26

**Primary Dependencies**: React Router 8.5（loader・action・`clientAction`・`useFetcher`）、shadcn/ui の Button、lucide-react のアイコン、ブラウザの Geolocation API（今の `app/lib/current-position.ts`）。**依存は足さない**（R-15）

**Storage**: D1。新しいテーブル `izakaya_checkins` を1つ足す（`migrations/0007_izakaya_checkins.sql`。足すだけで、テーブルの作り直しは無い。番号はタグの見出し分けの `0006`〈main 入り済み〉の後。[data-model.md](data-model.md)）。要求の中は今までどおり `env.DB` の文だけ（Prisma の client は使わない）

**Testing**: Vitest 5.1（`@cloudflare/vitest-plugin` のローカルの D1 で、文と口の結合テスト。サーバーの描画の単体テスト）と Playwright（E2E のビルド。スマホの幅 390px とパソコンの幅。`context.grantPermissions(["geolocation"])` と `context.setGeolocation`）

**Target Platform**: Cloudflare Workers（Free）とスマホのブラウザ（iPhone の Safari を含む）

**Project Type**: ウェブアプリ（React Router のフレームワークモード、SSR）

**Performance Goals**: 詳細・一覧・マイページを開く要求の D1 の往復は今のまま（同じ `batch()` に1文足すだけ）。チェックインは要求1回（`batch()` 1回）で、読み直しは無い

**Constraints**:

- Workers Free（CPU 10ms／要求）。足すのは、詳細で1文（1店の `COUNT`・`MAX`）、一覧とマイページで1文（本人の行の `GROUP BY`。1人の行は多くて1日30件で、何年使っても数千行）と、カードの小さな文字。見積もりは暖まった状態で +0.5ms 以下。マージの後に staging で、CPU の上限を超えたエラー（1102）が0件、中央値 5ms 以下を確かめる（quickstart の 3）。
- D1 Free（1日に読み 500 万行・書き 10 万行・5GB）。チェックイン1回の書きは行1つと索引2つ。読みは1回あたり数行〜本人の行の数。月 500 PV の前提では、どちらも上限の 1% 未満。定期の処理は足さない。
- Google の SKU は増えない: Google の API を呼ばない（店の座標は D1 にあり、現在地はブラウザが取る）。写真の部品・地図は作り直さない（成功の後に詳細を読み直さないので、写真の部品はそのまま）。
- 写真の部品の上に見えるものを重ねない（憲法 IV）。ボタンと文は写真の部品の上の行。
- 現在地はブラウザの中だけ（F4 の FR-023・C-015）。チェックインの要求・応答・ログ・D1 に座標を入れない（FR-004）。チェックインの記録をログに出さない（FR-022）。
- 本番公開（P7）の1日目と2日目の間は main に入れない（`docs/p7/launch.md`）。マイグレーション `0007` は本番のデプロイで本番の D1 に当たる。

**Scale/Scope**: 詳細の画面（`app/routes/izakaya.tsx`）、新しい部品（チェックインのボタン）、カードの引数1つ、一覧とマイページの loader、新しい経路1つ、新しいドメインロジック（`app/lib/checkins/rules.ts`）と文（`app/lib/checkins.server.ts`）、マイグレーション1つ、辞書、ログインの紹介の1枚、プライバシーポリシーの追記、運営の手順書、合成データ、テストと E2E

## Constitution Check（設計の前）

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | チェックインと来店回数は現行に無い → 差分台帳 A-012（新しい。11件は 2026-12-24〜25 Nao の決定）。詳細（S03）・カード（S02・S07）・プライバシーポリシー（S10）・ログインの紹介（A-004）の変更は A-012 にまとめる。細部（S-01〜S-04・文言）は関門1で決め、A-012 に書き足す。マージ済みの F4・F9・F23 の spec は直さない（flow-forward） |
| II. Data Integrity on D1 | `$transaction` を使わない（書くのは1つの `INSERT … SELECT` を含む1回の `batch()`）。連鎖削除を使わない（参照は `ON DELETE NO ACTION`）。マイグレーションは `prisma migrate diff` で作り、足すだけ（1つ前の版のコードでも動く） |
| III. Security & Privacy | 記録の持ち主はセッションのユーザーだけ（要求の値から読まない）。CSRF は今の入口の確かめ。本文は許可した2つの名前だけを読む。未ログインで書けないことをテストする。利用者の緯度経度をサーバーに送らず、ログ・D1 に入れない（座標は要求に載らない）。店の番号を URL に入れない（Workers Logs）。ほかの人の回数を画面と応答に出さない（FR-018。R-09） |
| IV. Google の規約 | Google の API を呼ばない。店の座標は今の「30 日を過ぎる前に取り直し、過ぎたら消す」の値をそのまま読む（有効な座標だけを使い、保存し直さない）。写真の部品・地図は変えない。部品の上に何も重ねない |
| V. Bilingual | 新しい文言は日本語と英語を辞書に置く。日付の形は言語ごと（R-05）。プライバシーポリシーは日本語だけ（Q-006） |
| VI. Test Coverage | ドメインロジックのテストを実装より前に置く。D1 の文と口はローカルの D1 で確かめる。未ログインとほかの人の値が出ないことをテストする。US1〜US4 の主な場面に E2E を書く |
| Platform Constraints | 依存を足さない。Workers Free・D1 Free の見積もりは上の Constraints。フレームワークの機能（loader・action・`useFetcher`、shadcn/ui の部品）で作り、自前の層を足さない |

違反なし。

## Constitution Check（設計の後）

data-model.md・contracts/ を書いた後に照らし直した。

- II: 書く文（data-model.md の 3.2）は、載せている店・有効な座標・その日の数を1つの文の条件に持ち、1店1日1回は一意の索引が守る（読んでから書く形にしない）。`izakaya_checkins` を参照するテーブルは無いので、運営の `DELETE` で参照の壊れは起きない。
- III: 口の受ける値（contracts/http.md の 1）に座標の名前は無く、読まない。loader の値（data-model.md の 4）と応答（5）の型に、ほかの人の値・チェックインの番号・時刻まで・ユーザーの番号の欄が無い。回数の文はいつも `user_id = セッションのユーザー` の条件。
- IV・Platform: 成功の後に詳細を読み直さない（写真の部品は作り直さない）。
- 新しい違反なし。Complexity Tracking は無し。

## Selections for Gate 1

[research.md](research.md) の S-01〜S-04 と、文言の案。

- **S-01 その日もうチェックインした店の詳細のボタン**: **A（決定。2026-12-25 Nao「1 最初から押せなく」）**（開いた時点で済んでいれば「今日はチェックイン済み」の押せない形）／B（いつも押せて、押した後に済みを知らせる）
- **S-02 位置情報が使えないときの文の分け方**: **A（決定。2026-12-25 Nao「1 3つに分ける」）**（断られた・取れない／時間切れ・使えないブラウザの3つ。断られたときは設定で許可する案内）／B（1つの文にまとめる）
- **S-03 詳細の中のボタンの置き場所**: **A（決定。2026-12-25 Nao「1で」）**（店名とタグの下、丸いボタンの列の上）／B（店名のすぐ下、タグの上）
- **S-04 画面の撮影（関門2）**: **A（決定。2026-12-25 Nao「1 しっかり見る」）**（スマホ・日本語の5枚、スマホ・英語の1枚、パソコン・日本語の1枚）／B（スマホ・日本語の3枚だけ）
- **文言の案**: **承認（2026-12-25 Nao「この文言でよい」）**。research.md の「文言の案」のテーブル（紹介の4枚目の見出し・説明を含む）

### Nao に知らせること

**了承（2026-12-25 Nao「この前提でよい」）**。

- **店の座標を詳細に渡す**: 判定をブラウザでするので、ログイン中の詳細に店の座標（一覧で既に誰にでも渡している値と同じ）を渡す。今の詳細の loader は座標を返していない（要らなかったため）。
- **店の番号は本文で送る**: 論点 Doc は「店の番号だけ送る」。その番号も URL に入れず本文で送る（Cloudflare の Workers Logs は要求の URL を残すので、URL に番号があると「いつ、どの店にチェックインしたか」が記録に残る）。
- **チェックインで取った現在地**: その場の判定だけに使い、近い10件とおぢの距離の置き場には入れない（2026-12-25 Nao「1 使わない」）。`requestCurrentPosition` に置き場に入れない引数を足す（今の呼び方は変わらない）。
- **「最終来店 M月D日」の日付**: 朝5時区切りの日付を出す（12月25日の 1 時のチェックインは「最終来店 12月24日」）。ひと晩を1日として見せるため。
- **遠いときの距離**: 10m 単位で切り上げる（100.1m は「約110m」）。近い10件の距離と同じ四捨五入だと、100m を少し超えたときに「約100m離れています（100m 以内で…）」になるため。
- **日をまたいで開いたままの画面**: 「今日はチェックイン済み」の形は開いたときの値なので、朝5時を過ぎても読み直すまで押せない（S-01 の A のとき）。
- **規約**: 追記しない（ほかの人に見せる投稿ではないため）。プライバシーポリシーだけに「チェックイン」の節を足す（文案は関門2）。
- **計測**: チェックインを GA4 に送らない。
- **マイグレーションの番号**: `0007`（タグの見出し分けの `0006` は 2026-12-25 に main 入り）。
- **マージの時期**: マイグレーション `0007` は本番のデプロイで本番の D1 に当たる。P7 の1日目と2日目の間には main に入れない。

## Project Structure

### Documentation (this feature)

```text
specs/024-izakaya-checkins/
├── spec.md
├── plan.md              # この文書
├── research.md          # R-xx（決めたこと）・S-xx（関門1で選ぶ）・文言の案
├── data-model.md        # テーブル・マイグレーション・文・loader の値
├── quickstart.md        # 手元とマージの後の確かめ
├── contracts/
│   ├── http.md          # POST /izakaya_checkins、詳細・一覧・マイページの loader の値
│   └── screens.md       # 詳細の並び・ボタンの形・帯・カード・紹介の4枚目
├── checklists/
│   ├── requirements.md
│   └── checkin.md       # 関門1で Nao が印を付ける
└── tasks.md
```

### Source Code (repository root)

```text
prisma/schema.prisma                       # IzakayaCheckin を足す（User・Izakaya に対の関係）
migrations/0007_izakaya_checkins.sql       # 新しい: CREATE TABLE と索引2つ（足すだけ）
app/lib/checkins/rules.ts                  # 新しい: 半径・上限・取り方の引数・朝5時の日付・距離と日付の文・失敗の文のキー・送信の判定（純粋な関数）
app/lib/checkins.server.ts                 # 新しい: 回数の文（一覧・マイページ・詳細）・チェックインする（createCheckin）
app/lib/checkins-request.server.ts         # 新しい: 本文を決めた2つの名前だけ読む（1,024 バイトまで）
app/lib/current-position.ts                # requestCurrentPosition に置き場に入れない引数（{ store: false }）を足す
app/lib/izakaya-list.server.ts             # 一覧に回数の1文、詳細の店の文に座標の列と、ログイン中だけ回数の1文
app/lib/favorites.server.ts                # マイページのお気に入りの読み出しを batch() にして回数の1文
app/lib/action-failure.ts・action-notice.ts # 失敗の種類 no_location、操作 checkin_create、帯の文
app/routes.ts                              # izakaya_checkins を足す
app/routes/izakaya-checkins.tsx            # 新しい: POST（チェックイン）。loader は 404
app/routes/izakaya.tsx                     # チェックインのボタンを置く。loader に checkin。shouldRevalidate。先読み
app/routes/izakayas.tsx・profile.tsx       # カードに visitCount を渡す
app/root.tsx                               # shouldRevalidate: チェックインの送信の後は root を読み直さない
app/components/checkin-button.tsx          # 新しい: ボタン・状態・来店回数の文・座標の無い店の添え書き
app/components/izakaya-card.tsx            # 任意の visitCount（1以上のときだけ「来店 n回」）
app/components/login-intro.tsx             # 4枚目（チェックイン）と絵
app/i18n/ja.ts・en.ts                      # 新しい文言（izakaya_checkins.*・flash.izakaya_checkins_*・login_intro.checkin.*）
app/content/privacy-policy.tsx             # 「チェックイン」の節（文案は関門2）
scripts/seed/                              # 合成のチェックイン（本人の3回の店・1回の店、ほかの人のもの）と座標の無い店
docs/operations/checkin-removal.md         # 新しい: 運営がチェックインを消す手順書（R-14）
docs/architecture.md・docs/design.md        # 下の「変える所」
docs/deviations.md                         # A-012 に関門1の決定と版の行
test/checkins-rules.test.ts                # 新しい: ドメインロジック
test/db/izakaya-checkins.test.ts           # 新しい: 文（作る・済み・朝5時の境・上限・座標・回数・本人だけ）
test/izakaya-checkins-route.test.ts        # 新しい: 口（確かめる順・応答の欄・inline の無い要求の 400）
test/izakaya-route.test.ts・izakayas-route.test.ts・db/profile-favorites.test.ts  # loader の値（checkin・visitCounts）と本人だけ
test/checkin-button.test.tsx               # 新しい: ボタンの形（サーバーの描画と、結果の差し替えでの状態）
test/izakaya-page.test.tsx・card-link-cards.test.tsx  # 並び・カードの「来店 n回」
test/node/contrast.test.ts                 # 使う色の組が確かめた組に入っていること
e2e/checkins.spec.ts                       # 新しい: US1〜US3
e2e/login-intro.spec.ts                    # 5枚に直す（US4）
e2e/screenshots.spec.ts                    # @f24 の撮影（S-04）
```

**Structure Decision**: 今のフレームワークモードの1つのアプリのまま。新しい口は F14・F23 と同じ「画面の経路で action を持つ」形（R-03）。チェックインの決まりは F23 の `app/lib/reviews/rules.ts` に倣って `app/lib/checkins/rules.ts` に純粋な関数で置き、サーバー（朝5時の日付・上限）とブラウザ（半径・取り方・文）の両方が使う。

### architecture.md と design.md の変える所（tasks で写す）

| 文書と節 | 変える所 |
| --- | --- |
| architecture.md の 2 節 | 新しいファイル（経路1つ・部品1つ・`app/lib/checkins/`・`checkins.server.ts`・`checkins-request.server.ts`・手順書） |
| architecture.md の 3 節 | 詳細の loader の値に `checkin`（ログイン中だけ。店の有効な座標と本人の回数）。一覧とマイページの値に `visitCounts`。チェックインの送信の後は root も詳細も読み直さない（`isCheckinSubmission`） |
| architecture.md の 4 節（URL の互換表） | `POST /izakaya_checkins`（新しい。現行に無い。A-012） |
| architecture.md の 5 節 | 詳細の並び（タグの下にチェックインのボタン）、カードの「来店 n回」、ログインの紹介の5枚 |
| architecture.md の 7 節 | 未ログインの確かめの順に、チェックインの口（本文を読み、`inline=1` が無ければ 400、未ログインは 401）。現在地の決まり（C-015）にチェックインを足す（判定はブラウザ、送るのは本文の店の番号だけ） |
| architecture.md の 8 節 | 要求のログの項目は足さない。チェックインの記録をログに出さない。店の番号を URL に入れない理由 |
| architecture.md の 14 節 | `izakaya_checkins` のテーブルと参照、書く文（1店1日1回・朝5時・30店・座標）、回数の読み方、`0007` のマイグレーション、運営の手順書へのリンク、ユーザーを消す機能を作るときは先にその人のチェックインの行を消す要ること |
| design.md の 5 節 | チェックインのボタン（主なボタン・済みの副の形・幅いっぱい・高さ 48px）、来店回数の文、カードの「来店 n回」 |

CLAUDE.md の直しは要らない（新しい決まりは憲法と architecture.md の中で足りる）。

### CI に足すもの

無し（今の `check`・`e2e` に入る。マイグレーションは `node scripts/check-migrations.ts` が確かめる）。

## Complexity Tracking

無し。
