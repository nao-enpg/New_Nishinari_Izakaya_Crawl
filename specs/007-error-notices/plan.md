# Implementation Plan: エラーの知らせ（F7）

**Branch**: `feat/f7-error-notices` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/007-error-notices/spec.md`（Parent roadmap: ROADMAP.md → entry F7。Issue #17）

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

F3〜F5 の失敗の知らせに理由を出し、スマホで見える場所に出し、画面ごとの出し方をそろえる（Nao の3つの条件。spec の `## Clarifications` の Q1〜Q5、差分台帳 C-026〜C-028）。今の出し方の洗い出しは [current-state.md](current-state.md)。

作り方の要点:

- **知らせの場所は2つだけ**（S-01・R-01）: 画面を移った先の知らせ（Cookie のフラッシュ）は今のままヘッダーの下。画面を移らずに出す知らせ（ブラウザ側のフラッシュ）は、すべて画面の下の帯（新しい部品 `ActionNoticeBar`）に出す。帯は画面の下に貼り付き、閉じるボタンを持ち、次の操作・画面の移動まで残る。知らせは1つだけで、積み重ならない。
- **失敗の種類を1つの型に**（R-02）: F5 の `PlanFailure` を、F3・F4 の操作にも使う `ActionFailure` に広げる（`app/lib/action-failure.ts`）。並べ替えの `clientAction` の包み方を共通の関数にし（届かない `TypeError` だけを `network`、500 以上と中身を消した例外は `server`、リダイレクトと 404 は投げ直す）、ハート・名前のその場の編集・旅程表の作成と編集・削除・店を外す、にも使う。失敗の後の読み直しを止め（`shouldRevalidate`）、経路の情報と JavaScript を先に読んでおく（F5 の T075 を共通の部品に）。ページ全体がエラーページに替わる失敗を無くす（FR-007）。
- **ページを移る送信も、JavaScript があるときは帯で**（S-04・R-03）: 旅程表の作成・編集・削除（旅程表一覧のカード）・店を外す（詳細）は、画面が動き出した後は `useFetcher` で送り、通信とサーバーの失敗は、エラーページにせず、フォームと入れた値を残して帯で知らせる。JavaScript が無いときは今のまま（ブラウザの画面・500 のエラーページ）。
- **ログインが切れた**（R-04・R-05）: 状態を変える要求（POST・PATCH・PUT・DELETE）でログインしていなければ、ログインの画面への 302 に、理由の知らせ（`session_expired`。Cookie のフラッシュ）を付ける。画面を移らない操作（`inline=1`・並べ替え）は 401 の JSON を返し、帯に理由とログインの画面へのリンクを出す。この2つは spec の FR-012 に、Q5 のための例外として書いた。そのため、お気に入りと名前の更新では、本文（上限は今のまま）を読んでからログインを確かめる。GET でログインの画面に移るとき（初めから未ログイン）は理由を出さない。
- **入力の誤りは欄の下だけ**（R-06・R-07）: 名前・旅程表・店の追加・問い合わせで、誤った欄に `aria-invalid` と理由の文（`aria-describedby`）を付け、最初の誤りの欄へ移ってフォーカスする。JavaScript が無いときは、ページの HTML の `autofocus` で同じ欄へ移る。フォームの上の知らせは無くす。名前の更新の 422 に理由（`blank`・`too_long`）を足す。
- **店の追加で旅程表を選んでいない**（S-02・R-08）: JavaScript があれば送らずに、一覧の上の旅程表を選ぶ欄へ移って理由を出す。JavaScript が無ければ、今の 303 のまま、知らせを欄の下に出す（その知らせだけヘッダーの下に出さない）。
- **残りの文字数**（R-09）: 名前・旅程タイトル・説明の下に「残り◯文字」を出し、超えたら誤りの見た目と読み上げにする。数え方はサーバーと同じ `countGraphemes`。JavaScript が無いときは今の決まりの説明。
- **ログインの失敗**（R-10）: 通信の失敗とサーバーの失敗を分けて知らせる（戻り値の形を変え、Firebase の `auth/network-request-failed` を通信の失敗にする）。取り消しは何も出さない（今のまま）。
- **色の種類と文言**（S-03・R-11）: 失敗は赤（danger）、注意は黄（alert）にそろえる（現在地は D-030 のとおり黄のまま）。エラーページは今の形とキーのまま、帯の文と「何が起きたか＋次にできること」の同じ形にし、画面を移るときに通信が切れたときの文を足す。文言は実装の中で文案を出し、関門2で Nao が承認する。
- **費用と Free プラン**（R-12）: D1 の問い合わせと Google の SKU は増えない。描画が少し増えるだけで、CPU は今と同じ程度（実装の中で手元で計る）。

技術の比較と決定は [research.md](research.md)。**関門1の選択 S-01〜S-04** は、下の「Selections for Gate 1」。

## Technical Context

**Language/Version**: TypeScript 6.0（`package.json` で固定）。実行は workerd（Worker）とブラウザ。CI の検査の道具は Node 26

**Primary Dependencies**

- React Router 8.5（`clientAction` の `serverAction()`、`useFetcher`、`useActionData`、`isRouteErrorResponse`）
- shadcn/ui（`Button`・`Input`・`Textarea`・`Label`。既にある）、lucide-react（印。既にある）
- `Intl.Segmenter`（書記素の数え方。`app/lib/auth/name-rules.ts` の `countGraphemes`。サーバーとブラウザで同じ関数）
- **依存は足さない**

**Storage**: D1。テーブル・列・文を変えない（マイグレーションなし）。ブラウザの保存は使わない（書きかけは残さない。Q5）

**Testing**

- Vitest 5.1 と `@cloudflare/vitest-plugin`（純粋な関数: 失敗の分け方、理由のキーの選び方、残りの文字数、ログインの理由を付けるか。経路の関数: 401・422 の応答の形、302 の Set-Cookie）
- Playwright（通信の失敗は画面が動き出した後の `context.setOffline(true)`、サーバーの失敗は `route.fulfill({ status: 500 })`。新しいテスト用の経路は足さない。ログインの失敗だけは、F3 のテスト用の差し替え（E2E のビルドだけ）に失敗の種類の指示を足す）

**Target Platform**: Cloudflare Workers（Free。CPU 10ms／要求）。スマホ（iPhone の Safari、Android の Chrome）を優先し、パソコンのブラウザでも同じ動き

**Project Type**: Web アプリ（SSR の1つのプロジェクト）

**Performance Goals**

- 応答: 今と同じ（D1 の往復の数は変えない）。未ログインのお気に入り・名前の更新は、本文（1,024・8,192 バイトまで）を読む分だけ増える
- ブラウザ: 帯と残りの文字数の描画だけ。残りの文字数は入力のたびに書記素を数える（上限の 1,000・10,000 コード単位までの文字列）

**Constraints**

- 失敗の詳細（エラーの文・スタック・状態コード）を画面に出さない。理由の文に入力した値を入れない。ログに項目を足さない（FR-010・FR-011）
- 他人のもの・無いもの・載せていないものを区別しない（FR-004）。404 と 403 の応答と文言は今のまま
- 要求で読む項目・CSRF の確かめ・持ち主の確かめを変えない（FR-012）。足す応答の形は [contracts/http.md](contracts/http.md) のものだけ
- D-030 の文言・F6 の営業時間の取得の失敗の見せ方を変えない（FR-013）
- 撮影とテストは合成データだけ

**Scale/Scope**

- 変える画面: ヘッダー（ログイン）、ログインの画面、マイページ、名前の編集、旅程表の作成・編集・詳細、居酒屋一覧（ハート・店の追加・地図・近い10件）、問い合わせ、エラーページ
- 辞書のキー: 足すのは十数個（[data-model.md](data-model.md) の 5）。今の失敗のキー（`profiles_update_danger` など）は、使わなくなるものは消し、意味の合うものは文言を替えて使い続ける

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. Legacy Parity | 合格（S-01〜S-04 の承認が条件） | 現行と違う文言・振る舞いは C-026〜C-028（2026-12-13、Nao が clarify で承認）の範囲で、S-01〜S-04 はその範囲を広げる中身なので、関門1の承認を受けて台帳に写す。D-030 の文言と種類（黄）・C-013（CSRF の 403）・C-020（名前の上限）は変えない。現行の URL と、要求で読む項目は変えない。spec の Legacy Coverage で差分を要件に対応させた |
| II. Data Integrity on D1 | 合格 | テーブル・列・文を変えない。書く処理の順番と中身も変えない（ログインの確かめを本文の読み取りの後にするのは、書く前の確かめの順だけ。R-05） |
| III. Security & Privacy | 合格 | 未ログインの要求で読む本文は、今の上限のまま（お気に入り 1,024・名前 8,192 バイト）。401 の JSON は決まった値だけ。理由の文に入力した値・番号・エラーの文を入れない。ログの項目は足さない。他人のもの・無いものは今のまま区別しない（research.md R-02 のテーブル） |
| IV. Google Terms & External APIs | 合格 | 地図・写真・Places の呼び出しを増やさない。地図の読み込みの失敗を帯で知らせるだけ（読み直しのボタンは付けない。R-01）。ログインは Firebase の今の流れのまま |
| V. Bilingual ja/en | 合格 | 理由の文言は辞書のキーとして日英で持つ（data-model.md の 5）。文案は実装の中で出し、関門2で Nao が承認する。問い合わせのブラウザ標準の吹き出し（端末の言語）を、JavaScript があるときはサイトの言語の文に替える（R-07） |
| VI. Test Coverage | 合格 | 失敗の分け方・理由のキーの選び方・残りの文字数・ログインの理由を付けるかの単体テストを、tasks で実装の前に置く。US1〜US5 の主なシナリオごとに E2E（JavaScript がある・無い、日本語・英語、通信の失敗・サーバーの失敗、帯の位置とスクロール、フォーカスの移り先、aria の結び付き）。テスト用の差し替えは、F3 のログインの差し替えに失敗の種類を足すだけ（E2E のビルドだけに入ることを今の確かめで見る） |
| Technology & Platform | 合格 | 構成は憲法のテーブルのまま。依存を足さない。D1 と Google の呼び出しを増やさない（R-12）。architecture.md の 5 節（フラッシュ）・6 節（辞書）・7 節（本文を読んでからログインを確かめる順と 401）・11 節（通信の失敗の E2E）・13 節（要ログインの誘導）・14 節（失敗の種類）を実装の PR で直す |
| Workflow & Gates | 合格（関門1の前） | spec の `Input` に ROADMAP の ID（F7）がある。clarify は Q1〜Q5 を 2026-12-13 に Nao が決め、読み上げとログは憲法から既定で決めた（spec の Assumptions）。関門1で、S-01〜S-04 の承認、plan の独立したレビュー、analyze（CRITICAL・HIGH が無い）、チェックリスト（`checklists/review.md`）の印を受ける |

**Post-design re-check（Phase 1 の後）**: 合格。contracts と data-model で新しく決めたこと（帯の部品、`ActionFailure`、401 と 422 の応答の形、`session_expired` の Cookie のフラッシュ、欄の下に出すフラッシュ、辞書のキー）は、上の I〜VI の根拠に含めた。違反は無い。

## Selections for Gate 1

中身と比べた案は [research.md](research.md)。S-01・S-02・S-04 は clarify の答え（Q2・Q4）を、答えで決めていなかった所に広げるもの。S-03 は洗い出しの 12（色の種類がそろっていない）への対処。どれも C-026〜C-028（承認済み）の範囲に入るように書き、承認を受けたら差分台帳の該当の行と spec の Assumptions に決定を写す。

| ID | 選択 | おすすめ | 台帳 |
| --- | --- | --- | --- |
| S-01 | 画面の下の帯に出す知らせの範囲 | **ブラウザ側で出す知らせは、すべて帯**（Q4 の操作に加えて、Google ログインの失敗も）。ヘッダーの下は、画面を移った先の知らせだけにする。「どこに出るか」を「画面を移ったか」だけで決められ、例外が無い | C-028 |
| S-02 | 店の追加で旅程表を選んでいないとき（JavaScript が無いとき） | **今の 303 のまま、知らせを一覧の上の旅程表を選ぶ欄の下に出し、その欄にフォーカス**（ヘッダーの下には出さない）。JavaScript があるときは送らずに同じ欄へ移る | C-027 |
| S-03 | 知らせの色の種類 | **失敗は赤（danger）、注意は黄（alert）にそろえる**。今の黄の失敗（「追加に失敗しました」「お気に入りが見つかりませんでした」）を赤にする。「この旅程表は非公開です」と、現在地を取れない知らせ（D-030 で警告として承認済み）は黄のまま。成功の緑は今のまま | C-026 |
| S-04 | ページを移る送信（旅程表の作成・編集、旅程表一覧での削除、詳細で店を外す）が、JavaScript があるときに通信やサーバーで失敗したとき | **エラーページにせず、フォームと入れた値を残して、画面の下の帯で知らせる**（今は、エラーページになり入れた値が消える）。JavaScript が無いときは今のまま | C-028 |

### Nao に知らせること

- **答えから広げたところ**: Q4 は「画面を移らない操作」の出し方を決めた。S-04 は、ページを移るはずの送信が通信やサーバーで失敗して「結果として画面を移れなかった」ときも同じ帯に出す提案（入れた値が消えなくなる）。S-01 は、Google ログインの失敗もブラウザ側の知らせなので帯にする提案。
- **ログインが切れたときの応答を2つ変える**（R-04・R-05）: Q5 で理由を出すため、ハートと名前のその場の編集は、ログインの画面へ移らずに 401 を返し、帯にログインの画面へのリンクを出す。ページを移る送信のログインの画面への 302 には、理由の知らせの Cookie を付ける。spec の FR-012（応答を変えない）に、この2つだけの例外として書いた。
- **ログインが切れたと言う時**（R-04）: ボタンや送信（状態を変える要求）でログインしていなかったときだけ「ログインが切れた」と出す。ブックマークなどからマイページを開いてログインの画面に移るとき（初めからログインしていない）は、今のまま理由を出さない。
- **JavaScript が無いときに今のまま残るもの**: 通信の失敗（ブラウザの画面）、サーバーの失敗（500 のエラーページ）、問い合わせのブラウザ標準の吹き出し（送り先が外の Google フォームで、サーバーで確かめられない）。どれもスマホのふつうのブラウザでは JavaScript が動くので、まれ。名前の編集の画面（JavaScript があってもふつうの POST）も、通信とサーバーの失敗は今のまま。
- **店の追加は、JavaScript があっても、通信やサーバーの失敗は今のまま**（ふつうの HTML のフォームで、ブラウザが画面ごと移るため）。直すなら追加を画面を移らない操作に作り替えることになり、F7 の範囲を超えるので、別に扱う（R-08）。
- **現在地を取れない知らせは黄のまま**（S-03）: D-030 で「警告」として承認済みで、許可の設定を見直してほしい知らせでもあるため。
- **ハートを入れようとした店が消えていたとき**（洗い出しの 5）: 載せる店が減るのは管理の作業のときだけで、まれ。今のまま何も出さず、ハートを入っていない形に戻す（FR-004 で、無いことと権限を区別しないため、専用の文も作らない）。
- **文言**: 理由の文言（日英）は、実装の中で文案を出し、関門2で承認をもらう。差し替える今の文言（「プロフィールの更新に失敗しました」など）も、そのとき一緒に見てもらう。
- **Nao の作業**: マージの後に staging で、スマホの実機の帯の見え方（iPhone の下の端・横向き）、VoiceOver の読み上げ、本物の Google ログインの取り消しを確かめる（quickstart の 6）。新しい設定や secret は無い。

## Project Structure

### Documentation (this feature)

```text
specs/007-error-notices/
├── spec.md
├── current-state.md     # 今のエラーの出し方の洗い出し（clarify の材料）
├── plan.md              # この文書
├── research.md          # 比較と決定（S-01〜S-04、R-01〜R-15）、レビューで直したこと
├── data-model.md        # ActionFailure、知らせの2つの場所、欄の誤り、残りの文字数、辞書のキー
├── quickstart.md        # 確かめ方（1〜5 はマージの前、6 はマージの後）
├── contracts/
│   ├── http.md          # 401 の JSON、422 の理由、ログインの画面への 302 の Set-Cookie、店の追加の 303
│   └── screens.md       # 帯、欄の誤り、フォーカス、残りの文字数、エラーページ、撮影
├── checklists/
│   ├── requirements.md  # spec の自己点検
│   └── review.md        # /speckit-checklist で作る（Nao が印を付ける）
├── screenshots/         # 関門2の画面の撮影（pnpm screenshots）
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
app/
├── root.tsx                          # ヘッダーの下に FlashArea、本文の後に ActionNoticeBar を置く。ErrorBoundary に通信の形
├── lib/
│   ├── action-failure.ts             # ActionFailure、classifyThrown（TypeError→network、500 以上・ほかの Error→server、リダイレクト・4xx・AbortError→投げ直す）、runServerAction、isFailedActionResult（shouldRevalidate で使う）
│   ├── action-notice.ts              # 操作と失敗の種類→辞書のキー（noticeKeyFor。純粋）
│   ├── field-errors.ts               # 欄の誤りの理由→辞書のキー、最初の誤りの欄（純粋）
│   ├── char-count.ts                 # 残りの文字数（remaining・over。countGraphemes を使う。純粋）
│   ├── flash.ts                      # FlashKey・FlashType・許すキー・欄の下に出すキー（FIELD_FLASH_KEYS）。ブラウザでも読む（server から移す）
│   ├── flash.server.ts               # Cookie の読み書き（キーと型は flash.ts から読む）
│   ├── favorites-request.server.ts   # readInline を、ログインの確かめの前に呼ぶ（変えるのは呼ぶ順だけ）
│   ├── plans/rules.ts                # PlanFailure を ActionFailure の別名に
│   └── auth/
│       ├── client-flash.tsx          # → 帯の状態（ActionNoticeProvider。show・clear・ログインのリンクの印）に作り替え
│       ├── require-user.server.ts    # 状態を変える要求の 302 に session_expired の Set-Cookie
│       ├── login-flow.client.ts      # postCredential の戻り値を ok・failure に。onFailure に失敗の種類（network・server）を渡す
│       └── firebase-client.ts        # getResult の error に network（auth/network-request-failed）
├── components/
│   ├── flash-area.tsx                # root から出す: ヘッダーの下の知らせ（Cookie のフラッシュだけ。FIELD_FLASH_KEYS は除く）
│   ├── action-notice-bar.tsx         # 新しい部品: 画面の下の帯（文にだけ role、閉じるボタン、ログインの画面へのリンク、scroll-padding-bottom）
│   ├── action-route-preload.tsx      # 新しい部品: 送り先の経路の情報と JavaScript を先に読む（F5 の ReorderRoutePreload を共通に）
│   ├── field-error.tsx               # 新しい部品: 欄の下の理由の文（欄が aria-describedby で指す）
│   ├── char-counter.tsx              # 新しい部品: 残りの文字数（JavaScript が無いときは決まりの説明）
│   ├── favorite-button.tsx           # 失敗で元に戻し、帯に出す
│   ├── profile-name-form.tsx         # 欄の下の理由、残りの文字数、フォーカス
│   ├── plan-form.tsx                 # フォームの上の知らせを無くし、欄の下の理由、残りの文字数、フォーカス
│   ├── add-to-plan-form.tsx          # 選んでいないときの確かめ、欄の下の理由
│   ├── plan-item-list.tsx            # 並べ替えの失敗を帯に（失敗の種類ごとの文）
│   ├── delete-button.tsx             # 動き出した後は fetcher.Form に替え、失敗は今の画面（旅程表一覧・詳細）のまま帯に（R-03）
│   ├── izakaya-map.tsx               # 読み込みの失敗を帯に
│   └── error-page.tsx                # 今の形とキーのまま。ブラウザの中の TypeError は通信の文（errors.network_error）
├── routes/
│   ├── favorites.tsx・favorite.tsx   # 本文→ログインの確かめ。inline の未ログインは 401 の JSON。clientAction
│   ├── profile.tsx                   # 422 に reason。inline の未ログインは 401 の JSON。clientAction
│   ├── plans.tsx・plan.tsx・izakaya-plan.tsx  # clientAction（通信・サーバーの失敗を返す。リダイレクトと 404 は投げ直す）、shouldRevalidate
│   ├── izakaya-plan-reorder.tsx      # clientAction を共通の関数に
│   ├── izakayas.tsx                  # 近い10件の現在地の失敗を帯に。店の追加の欄の下の知らせ
│   └── contact.tsx                   # JavaScript があるときは欄の下の理由（noValidate）、無いときはブラウザ標準のまま
└── i18n/ja.ts・en.ts                 # 理由の文言（data-model.md の 5）

test/                                 # action-failure・action-notice・field-errors・char-count・require-user・favorites・profile の単体と経路
e2e/                                  # error-notices.spec.ts を足す。profile・plans・plan-reorder・izakayas・auth・contact・screenshots を直す（research.md R-14）
docs/architecture.md                  # 5 節（知らせの2つの場所）・6 節（辞書）・7 節（本文→ログインの順と 401）・11 節（setOffline と経路の先読み）・13 節（要ログインの誘導の理由）・14 節（ActionFailure）
docs/deviations.md                    # C-026〜C-028（clarify で足した。v0.22）。S の承認を受けて中身を足す
```

**Structure Decision**: F1〜F8 と同じ1つのプロジェクト（React Router のフレームワークモード、`app/` と `workers/`）。決まり（失敗の分け方、理由のキーの選び方、残りの文字数）は `app/lib/` の純粋な関数にし、画面の部品と経路から使う。Worker の入口（`workers/`）と D1 の文は変えない。

### CI に足すもの

- 足すジョブは無い。`check` と `e2e` が F7 のテストを流す。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反は無い。憲法の SHOULD（フレームワークにある機能で足りるものに、自前の層を足さない）と照らして、注記しておくもの:

| 項目 | なぜ要るか | より簡単な案を採らない理由 |
| --- | --- | --- |
| 各経路の `clientAction`（R-03） | `useFetcher` と `<Form>` は、投げた失敗を経路の ErrorBoundary に出し、画面がエラーページに替わる（FR-007 に反する） | 経路ごとの ErrorBoundary では、元の画面（入れた値・一覧の位置）を残せない。共通の関数（`runServerAction`）1つにして、経路には数行だけ置く |
| 欄の下に出す Cookie のフラッシュ（S-02） | JavaScript が無いときの店の追加は、別の経路（`/izakaya_plans`）から一覧へ 303 で戻るので、一覧の画面が理由を知る手段が Cookie のフラッシュしか無い | クエリ（`?error=`）にすると URL に残り、読み直しや共有でまた出る。計測の許可リストにも関わる |
| ハートと名前のその場の編集の未ログインの 401、ページを移る送信の 302 の Set-Cookie（R-04・R-05） | Q5 で「ログインが切れた」理由を出すには、画面を移らない操作は移らずに知らせ、移る操作は移った先で知らせる必要がある | 今の 302 のまま `useFetcher` に移らせると、理由を出す前に画面が替わる。spec の FR-012 に、この2つだけの例外として書いた |
| 失敗の後の `shouldRevalidate` と、経路の先読みの部品（R-03） | 電波が無いと、失敗の後の読み直しと、初めての送信の経路の情報の取得が失敗し、結局エラーページになる | 読み直しを止める判断は1つの純粋な関数、先読みは F5 の T075 の部品を共通にするだけ |
