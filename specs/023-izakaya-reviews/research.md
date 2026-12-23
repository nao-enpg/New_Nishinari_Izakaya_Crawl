# Research: 居酒屋のクチコミと詳細の操作の整理（F23）

**Feature**: [spec.md](spec.md)　**Plan**: [plan.md](plan.md)　**Date**: 2026-12-22

## 今の形（2026-12-22 の main）

- **居酒屋の詳細**（`app/routes/izakaya.tsx`）: 上から、店名（h1）とタグ → 写真の部品（詳しい版。`--card` の地の枠） → 紹介文（あれば） → ログイン中だけ「旅程表に追加」の枠（F15 の `DetailAddToPlan`。見出し・旅程表を選ぶ欄・「追加」。旅程表が無い人には案内と「旅程表を作成」） → 「行き方を調べる」 → 「YouTubeで検索」の行（`ExternalRow`。1行ずつ、高さ 48px）。スマホの幅では、写真の部品（高さ およそ 500px）の下に操作が縦に並び、最初の画面に入らない（Nao の「渋滞している」）。
- **loader**: `getIzakayaDetail`（`batch()` の1回に店とタグの2文）と、ログイン中だけ自分の旅程表の1文（`ownPlanOptionsStatement`）を `Promise.all` で並べて読む。返す値は店・ボタンの URL（`izakayaLinks`）・Maps のブラウザ用キー・`isLoggedIn`・`plans`。店の追加の後は呼び直さない（`shouldRevalidate`）。
- **F15 の追加**（`app/components/add-to-plan-form.tsx`）: JavaScript が無ければふつうのフォームの送信（`POST /izakaya_plans`。失敗とログインの戻り先はその店の詳細。C-037）。動き出した後は `useAddToPlanSubmit` が `inline=1` を足して `useFetcher` で送り、画面を移らずに帯で知らせる（C-036）。
- **下から出るシート**: `app/components/ui/sheet.tsx`（Radix の Dialog。依存を足さずに F10 で作った）。おぢのシートとホーム画面に追加の手順が使う。フォーカスを中に閉じ込め、Esc・背景・閉じるボタンで閉じ、閉じたら開いたボタンへ戻す。高さはスマホで画面の 75% に固定。
- **確認の小窓**: `app/components/ui/alert-dialog.tsx` と `delete-button.tsx`（C-022。Issue #85 で画面の中の確認にした）。
- **残りの文字数**: `char-counter.tsx` と `app/lib/char-count.ts`（数え方は `app/lib/auth/name-rules.ts` の `countGraphemes`。書記素）。
- **日本時間の日付**: `app/lib/oji/day-jst.ts` の `dayJst`（F10 の1日の上限で使う）。
- **定期の処理**: `workers/app.ts` の `scheduled` が、`workers/scheduled.ts` の `runScheduledJobs` で座標の更新（`location-refresh`）と期限切れのセッションの削除（`session-cleanup`。1つの `DELETE` で 1,000 行まで）を順に呼ぶ（staging と本番の Cron、毎時 23 分 UTC）。
- モック（claude.ai の Design canvas「居酒屋のクチコミ機能のモック案（#99）」）の整理の案1を Nao が選び（2026-12-22「案1で！」）、ボタンの名前を「旅程表追加」「経路検索」「YouTube検索」「クチコミ X」に決めた。clarify の5つは「推しどおりでok」（spec の Clarifications）。

## Selections for Gate 1（関門1で Nao が承認するもの）

**関門1の決定（2026-12-23 Nao「推しどおりでok」）**: S-01 は B、S-02 は A、S-03 は D（物理削除。関門1のやりとりで足した案）、S-04 は A、S-05 は A。文言の案も承認（S-01 の B で使わなくなった行は外した）。S-01 と S-03 は、Nao の問い（spec の Clarifications の Session 2026-12-23）を受けて確かめ、推しを A・A' から改めた。下の比べたテーブルは記録として残す。

### S-01 JavaScript が無いとき（動き出す前を含む）の「旅程表追加」と「書く」（spec の Edge Cases、FR-005・FR-010）

シートは JavaScript で開くので、JavaScript が無いと開けない。今の F15 の詳細の追加は JavaScript が無くても送れる（C-037。E2E「JavaScript を切った文脈でも、詳細から足せる」がある）。

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| A（関門1の前のおすすめ） | 「旅程表追加」と「書く」を、サーバーの描画ではページの中のリンク（`#detail-add-to-plan`・`#review-write`）にする。JavaScript が無いとき（`@media (scripting: none)`）だけ、クチコミの節の下に、F15 の「旅程表に追加」の枠と同じフォームと、書くフォーム（シートの中と同じ部品）を出し、リンクはそこへ移る。動き出したら、2つのリンクはシートを開くボタンに描き替え、下の枠は描かない | 今の「JavaScript が無くても足せる」（C-037）を保ち、書くこともできる。フォームの部品はシートの中と同じものを使う | 部品の出し分けが増える。JavaScript が無いときに書いて失敗すると、入れた文字は残らない（Cookie の知らせで理由だけ。contracts/http.md の 1） |
| **B（決定）** | JavaScript が要る機能にする（A-005・C-022 と同じ）。動き出すまで「旅程表追加」と「書く」は押せない（`disabled`）。JavaScript が無いと、足すことも書くこともできない | 作りとテストが一番少ない | C-037 の「JavaScript が無くても足せる」をやめる（差分台帳を書き直す）。今の E2E の1本を外す |
| C | CSS の `:target` で、JavaScript が無くてもシートの形（下に貼り付いた枠）を出す。閉じるのは `#` へのリンク | JavaScript が無くても見た目がシートに近い | シートを2通りに作る。フォーカスを閉じ込められない・Esc で閉じない（キーボードと読み上げで迷う） |

動き出す前に A のリンクを押したときは、行き先の枠が隠れているので何も起きない（C-022 の「動き出すまで押せない」と同じ扱い。動き出せばシートが開く）。

**決定: B（2026-12-23 Nao「推しどおりでok」）**。

- 確かめたこと: Google のログインに JavaScript が要る（`e2e/auth.spec.ts`「JavaScript が無いと、ボタンは disabled で、<noscript> の案内が見える」）。JavaScript の無い人はそもそもログインできないので、ログインが要る「旅程表追加」と「書く」だけに JavaScript 無しの道を作っても使う人がいない。自分のクチコミの削除（C-022）・地図・近い10件も JavaScript が要る作り。
- JavaScript が無いとき（動き出す前を含む）は、「旅程表追加」と「書く」を `disabled` の `<button>` で描き、動き出したら（`useHydrated`）押せるボタン（`SheetTrigger asChild`）にする（R-01・R-02・contracts/screens.md の 7）。
- 作らないもの: JavaScript 無しの書き込みの口（`inline` の無い要求の 303 と Cookie の知らせ、`FIELD_FLASH_KEYS` の2つ、loader の `viewer.requestId`）、JavaScript が無いときの「旅程表に追加」の枠と書くフォームの枠、`@media (scripting: none)` の出し分け、JavaScript を切って書く・足す E2E。
- クチコミの口（書く・消す）は、`inline=1` の無い要求をログインの確かめより前に 400 で断る（contracts/http.md の 0）。旅程表に足す口（R17。`POST /izakaya_plans`）は変えない（おぢのシートなどが使う。今の `inline` の無い要求の 303 も残る。contracts/http.md の 4）。
- 今の「JavaScript が無くても詳細から旅程表に足せる」（C-037）はやめ、`e2e/plan-add.spec.ts` の JavaScript を切った1本は「JavaScript が無いと『旅程表追加』は押せない」に直す。差分台帳は C-037 を直さず（マージ済みの記録）、C-043 に書き足した。
- クチコミを読むのは JavaScript 無しでもできる（サーバーが描く。S-02 の決定のとおり 50 件まで）。

### S-02 最初に出す件数と「もっと見る」（FR-008、US3 の場面 4）

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 最初に新しい 5 件。「もっと見る」で 10 件ずつ足す。loader が新しい順に 50 件までを一度に渡し、「もっと見る」は要求を出さない（F8 の一覧と同じ考え）。50 件を超える店では、51 件目より古いものは出さず、節の最後に「新しい50件を表示しています」 | 続きを取る口とカーソルが要らない。他人のクチコミの番号を渡さずに済む（R-06）。押してすぐ出る | 50 件より古いものは読めない（月 500 PV の見込みでは、1店に 50 件を超えるのは先の話）。loader の値は 50 件分（約 35KB まで） |
| B | 最初に 5 件。「もっと見る」で、JSON の口（`GET /izakaya_reviews?izakaya_id=…&offset=…`）から 10 件ずつ取る。続きの位置は「何件目から」の数 | 古いものも全部読める。loader の値が小さい | 口が1つ増える。読む間に新しいクチコミが入ると、同じものが2回出る（番号を渡さないので重なりを見分けられない） |
| C | 詳細の URL に件数（`?reviews=15`）を付け、「もっと見る」はその URL へのリンク。loader が件数だけ読む（F8 の `shown` の形）。JavaScript があれば画面を移らずに読み直す | JavaScript が無くても続きを読める | 押すたびに loader の読み直し（D1 と CPU）。詳細の URL に新しいクエリが増える（計測・共有の URL に残る） |

番号をカーソルにする案（「このクチコミより古いもの」）は、他人のクチコミの番号を渡すことになるので比べる案から外した（R-06）。

**決定: A（2026-12-23 Nao「推しどおりでok」）**。50 件までにするのは、loader が一度に渡せて、続きを取る口とカーソルが要らず、他人のクチコミの番号を渡さずに済むため（上の A の良い点。loader の値は 50 件で約 35KB まで）。

JavaScript が無いときは、サーバーが描いた 50 件までを全部読める。6 件目からは、JavaScript があるときだけ CSS で隠し（`@media (scripting: enabled)`。display は `app/app.css` に書く）、動き出した後は「もっと見る」で出す（「もっと見る」は動き出してから出す。R-03）。

### S-03 消したクチコミの扱い（FR-014・FR-016・FR-017、Key Entities）

FR-014 は「消したクチコミも、その日の数に入れる」。数え方と両立させる。（関門1で、この決まりは specify で Claude が足したもので Nao の答えではなかったと分かり、FR-014 から消した。下の決定を見る）

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| A'（関門1の前のおすすめ） | A（下）に加えて、本人が消した行（`removed_by = 'author'`）のうち、投稿した日（`day_jst`）が前の日（日本時間）より前のものを、定期の処理（`workers/scheduled.ts` から呼ぶ新しい `workers/review-cleanup.ts`。毎時）で物理的に消す（R-18）。運営が消した行の扱いは、下の小さな選択で決める | 1日の数え方は A のまま（今日の行は消さないので、消した行も数えられる）。本人が消した行は、上限の確かめに要らなくなった後は DB に何も残らない | 定期の処理が1つ増える。本人が消した行は、すぐには消えない（多くて、投稿した日の翌々日〈日本時間〉の最初の回まで。消した日によってはもっと早い） |
| A | 行は残し、消した日時（`removed_at`）と誰が消したか（`removed_by`: `author`〈本人〉・`operator`〈運営〉）を入れ、本文を空・表示名を NULL にする。一覧と件数は消していない行だけ。1日の数は行の数（消した行も入る） | 1日の数が1つのテーブルの数え方のままで済む（上限の文が1つ）。本人が消した本文と名前は DB に残らない（「消した」と言える）。運営が消したものと本人が消したものを見分けられる | 消した行（ユーザー・店・日付・日時だけ）が残る。プライバシーポリシーにそう書く |
| B | 行は残して印だけ付ける（本文と名前も残す） | 運営が、消したクチコミの中身を後から調べられる | 本人が消した本文が DB に残る（本人の期待と違う。プライバシーポリシーに書く要る）。乱用の調べには、運営が消す前に手順書で写しを取れば足りる |
| C | 行を消し、1日の数は別のテーブル（ユーザー × 日本時間の日付 × 数）で数える。書く文で数を1つ足す | 消したものが何も残らない | テーブルが2つになり、書く `batch()` の2文（数を足す・行を作る）の片方だけが通る場合を考える要る。上限の文が複雑になる |
| **D（決定。関門1で足した）** | 本人が消しても運営が消しても、すぐ行ごと物理的に消す（`DELETE`）。1日10件は、その日（日本時間）に書いて残っている行の数で数える（消せば枠が戻る） | 消したものが何も残らない。消した印の列も、定期の処理も、別のテーブルも要らない（文が一番少ない） | 消して書き直せば、1日に10件より多く投稿できる（同時に残るのは10件まで） |

**決定: D（2026-12-23 Nao「推しどおりでok」）**。Nao の問い「消したクチコミはなぜ行残す？物理削除ではないということ？」を受けて、行を残す理由が「消したものも数える」（Nao の答えではない決まり）だけだったので、物理削除にした。`removed_at`・`removed_by` の列、消した行を空にする扱い、定期の処理（R-18）、下の小さな選択はやめた。運営の手順書（R-12）は `DELETE` で消し、乱用の調べに要るときだけ、消す前に件数と日付を記録する（本文を記録に写さない）。プライバシーポリシーの骨子（R-11）は「消したクチコミは行ごと消す」にした。

**S-03 の中の小さな選択（A' のとき。運営が消した行）** — 取り消し（S-03 は D に決まり、運営が消した行も残らない）

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| a（関門1の前のおすすめ） | 運営が消した行（`removed_by = 'operator'`）も、本文と名前を空にしたうえで残す（定期の処理では消さない。残す期間は決めない） | 誰が規約に反する投稿を繰り返したかを、後から調べられる（乱用の調べ。本文は残らない） | アカウント・店・日付・日時と「運営が消した」の印が残り続ける。プライバシーポリシーにそう書く |
| b | 本人が消した行と同じく、前の日より前のものを定期の処理で消す | 消したものが何も残らない | 乱用の調べには、運営が消す前に手順書で写しを取る要る（R-12 の 5） |

### S-04 シートの中で送った結果の失敗の知らせ（FR-005・FR-012、US2・US4 の場面 6）

spec は「今の帯（C-028）で知らせる」だが、シートを開いたままでは、画面の下の帯がシートと暗い地に隠れる。

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 成功はシートを閉じて画面の下の帯（「旅程表を見る」付き・「クチコミを投稿しました。」）。失敗（通信・サーバー・ログイン切れ・上限・追加に失敗）は、シートを開いたまま、送るボタンの上に帯と同じ見た目で出す（`InlineActionNotice`。ログイン切れはログインのボタン付き）。入れた文字はそのまま | おぢのシートの「追加」と同じ（F14 の R-08）。書きかけを残したまま、もう一度押せる | spec の「帯で」とは場所が違う（見た目と文は同じ） |
| B | 失敗でもシートを閉じて帯に出す。書きかけは部品の状態に残し、もう一度開くと戻る | spec の文のとおり、知らせは帯の1か所 | 閉じてから開き直す手間。開き直すまで書きかけがあることが見えない |

**決定: A（2026-12-23 Nao「推しどおりでok」）**。

### S-05 画面の撮影（関門2）

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | スマホの幅・日本語の5枚（詳細〈ログインしていない・丸いボタン3つ〉、詳細〈ログイン中・丸いボタン4つ〉、旅程表追加のシート、クチコミの節〈名前・匿名・自分の印と「…」を開いた〉、書くシート〈匿名を選んだ状態〉）、スマホの幅・英語の1枚（詳細〈ログイン中〉）、パソコンの幅・日本語の1枚（詳細〈ログイン中〉）。撮影のワークフロー（Screenshots）を `@f23` で1回 | 見た目が変わる所を全部見て関門2を判断できる（SC-006） | Actions の時間が数分増える |
| B | スマホの幅・日本語の3枚（詳細〈ログイン中〉、旅程表追加のシート、書くシート） | 早い | 英語とパソコンの幅は E2E の確かめだけ |

**決定: A（2026-12-23 Nao「推しどおりでok」）**。

### 文言の案（FR-021。ボタンの名前の日本語は Nao の決定どおり）

| 所（キーの案） | 日本語 | 英語 |
| --- | --- | --- |
| 丸いボタンの列の読み上げの名前（`izakayas.show.actions`） | この店の操作 | Actions for this izakaya |
| 旅程表追加（`izakayas.show.action_add_to_plan`） | 旅程表追加 | Add to plan |
| 経路検索（`izakayas.show.action_directions`） | 経路検索 | Directions |
| YouTube検索（`izakayas.show.action_youtube`） | YouTube検索 | YouTube |
| クチコミ X（`izakayas.show.action_reviews`。`{n}` は件数） | クチコミ {n} | Reviews {n} |
| 新しいタブの読み上げ（`izakayas.show.opens_new_tab`。見えない文字） | （新しいタブで開きます） | (opens in a new tab) |
| シートの閉じるボタン（`izakayas.show.sheet_close`） | 閉じる | Close |
| 旅程表追加のシートの見出し | 旅程表に追加（今の `izakayas.show.add_to_plan`） | Add to a plan（今のまま） |
| 節の見出し（`izakaya_reviews.heading`） | クチコミ | Reviews |
| 節の件数（`izakaya_reviews.count`） | {n}件 | {n} |
| 無いとき（`izakaya_reviews.empty`） | まだクチコミはありません | No reviews yet |
| もっと見る（`izakaya_reviews.more`） | もっと見る | Show more |
| 50 件を超えるとき（`izakaya_reviews.capped`。S-02 の A） | 新しい{n}件を表示しています | Showing the newest {n} |
| 書く（`izakaya_reviews.write`） | 書く | Write |
| ログインの案内（`izakaya_reviews.login_prompt`） | ログインするとクチコミを書けます | Log in to write a review |
| ログインのボタン | ログイン（今の `nav.login`） | Log in（今のまま） |
| 匿名の名前（`izakaya_reviews.anonymous`） | 匿名 | Anonymous |
| 自分の印（`izakaya_reviews.mine`） | 自分 | You |
| 「…」の読み上げの名前（`izakaya_reviews.actions`。`{date}` は日付） | {date}の自分のクチコミの操作 | Actions for your review on {date} |
| 削除 | 削除（今の `plans.index.delete`） | Delete（今のまま） |
| 削除の確認の題（`izakaya_reviews.confirm_delete`） | このクチコミを削除しますか？ | Delete this review? |
| 確認の取り消し | キャンセル（今の `plans.confirm_cancel`） | Cancel（今のまま） |
| 書くシートの見出し（`izakaya_reviews.form.title`） | クチコミを書く | Write a review |
| 本文の欄の名前（`izakaya_reviews.form.body`） | クチコミ | Review |
| 本文の決まりの説明（`izakaya_reviews.form.body_hint`。今の `CharCounter` の動き出す前の説明。書くシートはいつも動き出した後に開くので画面には出ないが、部品の引数に要る） | 必須・200文字まで | Required, up to 200 characters |
| 名前の出し方の見出し（`izakaya_reviews.form.display`） | 名前の出し方 | Show as |
| ユーザー名で出す（`izakaya_reviews.form.display_named`。`{name}` は今の名前） | ユーザー名で出す（{name}） | Show my name ({name}) |
| 匿名で出す（`izakaya_reviews.form.display_anonymous`） | 匿名で出す | Post anonymously |
| 匿名の説明（`izakaya_reviews.form.anonymous_note`） | 匿名で出すと、ほかの人には名前もアカウントも分かりません。匿名でも、運営には誰の投稿か分かります。 | If you post anonymously, other people can't see your name or account. The site operator can still tell who posted it. |
| 名前の案内（`izakaya_reviews.form.name_kept_note`。匿名の説明のすぐ下。関門2の前のセキュリティレビューの低2で、マイページで変えられることを足した） | 名前はマイページで変えられます。投稿したクチコミの名前は、投稿したときのまま残ります。 | You can change your name on My Page. Reviews you've posted keep the name you had when you posted. |
| 投稿する（`izakaya_reviews.form.submit`） | 投稿する | Post |
| 投稿した（`flash.messages.izakaya_reviews_create_success`） | クチコミを投稿しました。 | Review posted. |
| 上限（`flash.messages.izakaya_reviews_limited`） | 今日はもう書けません（1日10件まで）。明日またどうぞ。 | You've reached today's limit (10 reviews a day). Please try again tomorrow. |
| 書けなかった（`flash.messages.izakaya_reviews_create_failure`。店が無い・形が合わない） | 投稿できませんでした。 | Couldn't post the review. |
| 削除した（`flash.messages.izakaya_reviews_destroy_success`） | クチコミを削除しました。 | Review deleted. |
| すでに無い（`flash.messages.izakaya_reviews_destroy_not_found`） | このクチコミはすでにありません。 | This review no longer exists. |
| 欄の下: 空（`field_errors.review_body_blank`） | クチコミを入力してください。 | Please enter a review. |
| 欄の下: 長すぎ（`field_errors.review_body_too_long`。`{max}`） | {max}文字以内で入力してください。 | Please keep it within {max} characters. |

- やめる文言: `izakayas.show.direction_search`（行き方を調べる）、`izakayas.show.youtube_search`（YouTubeで検索）。`izakayas.show.add_to_plan` と `no_plans` は、シートの見出しと案内で使い続ける。`izakayas.show.google_map` は #64 で「コメントで残す」と決めた行のために残す（今のまま）。ほかで使っていないことを実装のときに確かめる（`test/i18n.test.ts`）。
- 英語のボタンの名前は、スマホの幅（390px）の1列4つで折り返さない長さにした（1つの幅は約 83px。13px の文字で "Add to plan" が約 72px）。`{n}` が4桁になると「クチコミ」は折り返しうる（月 500 PV の見込みでは先の話）。

## Decisions（作り方。Nao の判断が要らないもの）

### R-01 丸いボタンの列（US1。FR-001〜FR-004）

- 新しい部品 `DetailActions`（`app/components/detail-actions.tsx`）。`role="group"`・名前「この店の操作」の中に、等しい幅の列（ログイン中 4、ログインしていないとき 3。CSS の格子）で、丸いアイコン（直径 52px の `--button-surface` の丸、lucide のアイコン 24px・線 1.75・`--primary` の色。丸の地 `--button-surface` の上のアイコンの色の 3:1 を `test/node/contrast.test.ts` で確かめる。X2）と、その下の名前（13px、1行）を1つの押せる要素にする。押せる大きさは幅いっぱい × 高さ 76px 以上（44px 以上）。
- アイコン: 旅程表追加は `ListPlus`、経路検索は今の `Navigation`、YouTube検索は今の `SquarePlay`、クチコミは `MessageSquareText`。どれも読み上げない（`aria-hidden`）。名前は見える文字のまま読み上げの名前にする（WCAG 2.5.3）。
- 「経路検索」「YouTube検索」: `<a href target="_blank" rel="noopener noreferrer">`。URL は今の `izakayaLinks` の `directions`・`youtube`（C-004 の place_id から作る URL）。名前の後ろに見えない文字「（新しいタブで開きます）」（FR-003）。
- 「クチコミ X」: `<a href="#reviews">`（R-09）。X は loader の件数（50 件を超えても実際の件数）。読み上げは見える文字「クチコミ 3」のまま。
- 「旅程表追加」: ログイン中だけ。サーバーの描画と動き出す前は `<button type="button" disabled>`（JavaScript が無いときは押せない。S-01 の B）、動き出したら（`useHydrated`）押せる `<button type="button">`（`SheetTrigger asChild` で包む）に描き替え、押すとシートを開く（R-02）。押せないときは薄く出す（`disabled:opacity-50`。shadcn/ui の Button と同じ）。
- 写真の部品の上に置かない（店名とタグの下、写真の部品の上の行）。
- 今の `ExternalRow` と「旅程表に追加」の枠（`DetailAddToPlan` の section）は詳細から外す（`ExternalRow` は使う所が無くなるので消す。#64 でコメントにした「Googleマップで見る」の行のコメントは、`DetailActions` には移さず、詳細の画面のコメントとして残す）。

### R-02 旅程表追加のシート（US2。FR-005・FR-006）

- `DetailActions` がシートの開け閉め（`open`）と、送信の状態（`useAddToPlanSubmit` の `useFetcher`・選んだ旅程表・送っている間か）を持つ（U2。Radix はシートを閉じると中身を外すので、送信の状態を中身に置くと、送っている途中で閉じたときに結果を受け取れない）。`Sheet`（`ui/sheet.tsx`）の中に、F15 の `DetailAddToPlanForm`（中身だけ。状態は引数で受ける）を入れる（見出しはシートの題 `SheetTitle` の「旅程表に追加」）。旅程表が無い人には、今の案内と「旅程表を作成」。
- 開くボタン「旅程表追加」は、動き出した後は `SheetTrigger asChild` で包んだ `<button type="button">` にする（Radix が `aria-haspopup="dialog"`・`aria-expanded`・`aria-controls` を付け、閉じたら開いたボタンへフォーカスを戻す。U1）。
- シートの高さは中身に合わせる（`h-auto max-h-[75svh]`。今の 75% 固定は中身が少ないと空きが大きい）。閉じるボタン・背景・Esc で閉じ、閉じたら「旅程表追加」にフォーカスが戻る（Radix の決まり。FR-006）。開いている間はフォーカスを中に閉じ込める（Radix の決まり）。
- 送り方・二重送信の止め方・旅程表を選んでいないときの欄の下の理由・最初の値（1つならそれ）は、今の `useAddToPlanSubmit`・`initialPlanId` のまま。
- 送った結果（S-04 の A）:
  - シートが開いているときに成功の値が届いたら、シートを閉じ、**閉じ終えてから**今の帯（「旅程表に追加しました。」「旅程表を見る」）を出す（A1。閉じる動きの間は、Radix がシートの外に `aria-hidden` を付けていて、その間に出した帯は読み上げから外れる）。閉じ終えた合図は `SheetContent` の `onCloseAutoFocus`（中身が外れ、開いたボタンへフォーカスを戻す時）。
  - 失敗の値は、シートを開いたまま `InlineActionNotice`（おぢのシートで使う、帯と同じ見た目）に出す。
  - 送っている途中でシートを閉じたときは、送信を続け、結果（成功も失敗も）は帯に出す。選んだ旅程表は残り、開き直すと戻る（U2）。
  - `useAddToPlanSubmit` の `noticeIn` に、「シートが開いていれば、成功は閉じ終えてから帯・失敗は欄の下。閉じていれば、どちらも帯」の出し方を1つ足す（今の `bar`・`inline` に加える）。
- 詳細の loader は、足した後に読み直さない（今の `shouldRevalidate` のまま）。
- 今の `DetailAddToPlan` の section（JavaScript が無いときのふつうのフォームの枠）は詳細から外す（S-01 の B）。詳細が「旅程表を選んでいない」の Cookie の知らせ（`izakaya_plans_plan_required`）を読んで欄の下に出す道（`planRequiredFlashId`）もやめる（シートの中の欄の下の理由は、今の `useAddToPlanSubmit` の送る前の確かめと `inline` の 422 で出る）。旅程表に足す口（R17）は変えない（contracts/http.md の 4）。おぢのシートの `AddToPlanForm` の動きは変えない。

### R-03 クチコミの読み出し（US3。FR-007〜FR-009）

- 詳細の読み取り（`getIzakayaDetail` を広げる。名前は実装で決める）の `batch()` に、2文を足す（往復は増やさない。data-model.md の 3.1）: その店のクチコミの数（`COUNT(*)`）と、新しい順の 50 件（`LIMIT 50`）。見ている人がログイン中なら、その人の番号を文に渡し、自分の行の番号だけを返す（`CASE WHEN user_id = ?2 THEN id END`）。ログインしていなければ `0` を渡す（どの行にも当たらない）。
- 載せていない店（非表示・place_id なし）は、今どおり店の文が0行で 404（クチコミの文の結果は使わない）。
- 並びは番号の大きい順（`ORDER BY id DESC`。番号は書いた順に振られる。`created_at` を画面にも並びの鍵にも使わない）。
- 返す値は data-model.md の 4（`ReviewListData`）。S-02 の A のとき:
  - サーバーの描画は 50 件までを全部描き、6 件目より後の `<li>` に、JavaScript があるときだけ隠す class を付ける（`@media (scripting: enabled)` で `display: none`。display は `app/app.css` に書く。要素の class に Tailwind の display を書くと utilities の層が勝つため。U4）。JavaScript が無いときは、50 件まで全部読める。
  - 動き出した後は、部品の状態の件数（最初 5、「もっと見る」で 10 件ずつ。店が替われば戻す）だけを描く。動き出した最初の描画はサーバーと同じにし（描画の食い違いを起こさない）、`useHydrated` が真になってから件数で絞る。
  - 「新しい50件を表示しています」（`capped` のとき）は、JavaScript が無いときは一覧の後にいつも出し（50 件を全部出しているので）、あるときは全部を出し終えたときだけ出す（サーバーの描画では、6 件目より後と同じ class で隠す）。

### R-04 書く・消す口の形（US4・US5。FR-011・FR-012・FR-016）

| 案 | 中身 | 決めた理由 |
| --- | --- | --- |
| **採る: 画面の経路で action を持つ**（F14・F15・お気に入りと同じ） | `POST /izakaya_reviews`（`app/routes/izakaya-reviews.tsx`）と `DELETE /izakaya_reviews/:id`（`app/routes/izakaya-review.tsx`）。loader はいつも 404、部品は null。本文はフォーム。`inline=1` があれば値（JSON）で返し、無ければ、ログインの確かめより前に 400 を投げる（JavaScript 無しの書き込みの口は作らない。S-01 の B。contracts/http.md の 0）。`clientAction` は `runServerAction`（通信・サーバーの失敗を値にする） | JavaScript があるときの `useFetcher` の送信を、F14・F15 と同じ形で受けられる。帯の文（`noticeKeyFor`）・失敗の種類（`ActionFailure`）・先読み（`ActionRoutePreload`）・読み直しの止め方（`isFailedActionResult`）が今のまま使える |
| 採らない: JSON だけの口（F10 のおぢの形） | resource route に `fetch` で JSON を送る | `fetch` の結果は React Router の action の結果にならないので、F14・F15 の帯の文・失敗の種類・読み直しの決まりを使い回せない。F10 で `fetch` にしたのはシートの中の多段のやりとりのため（F10 の plan の Complexity Tracking）で、クチコミは1回の送信 |

- 名前は F5 の `izakaya_plans`（店の番号は本文で受ける）に合わせた。消す口は DELETE だけ（JavaScript が要る。C-022 と同じく、画面の中の確認を経ずに消さない）。
- 書いた・消した後は、詳細の loader を1回読み直して節を出し直す（今の既定の読み直し。新しいクチコミ・件数・自分の印がサーバーの値でそろう）。root は読み直さない（`isReviewSubmission` を root の `shouldRevalidate` に足す。F14 の店の追加と同じ）。読み直しは店・タグ・クチコミの `batch()` と、ログイン中の旅程表の1文で、写真の部品は作り直さない（`PlacePhoto` の `key` は `placeId`、効果の依存はキーの文字列）。送った結果が失敗の値なら読み直さない（今の `isFailedActionResult`）。
- 消す口の 404（`{ ok: false, error: "not_found" }`。ほかのタブなどで、もう消した）のときは、詳細の `shouldRevalidate` が `isGoneActionResult` で読み直す（C2。React Router は 4xx の action の後は既定で読み直さないので、消えたクチコミが画面に残る。F14 の旅程表一覧・詳細と同じ前例）。読み直すのは方法が `DELETE` の送信のときだけ（書く口の 404〈店を非表示にした〉では読み直さない。読み直すと詳細そのものが 404 になり、シートの中の「投稿できませんでした。」が消えるため）。root は読み直さない。
  - 比べた案: 応答に入れた1件を画面の状態で一覧の頭に足し、読み直さない（F15 の追加と同じ）。読み直しの要求が1回減るが、件数・ほかの人の新しいクチコミ・消したときの並びを画面の状態で合わせる作りが要る。書く・消すは1人1日10件までの少ない操作なので、サーバーの値で出し直す方を採った。

### R-05 1日の上限と二重送信（FR-014、Edge Cases の二重押し）

- `request_id`（UUID の形）は、書きかけ（本文・名前の出し方）と一緒に `ReviewSection` が持ち（シートの外。U2）、隠し欄で送る。作るのは `newReviewRequestId()`（`app/lib/reviews/rules.ts`）。`crypto.randomUUID` があればそれを使い、無いとき（`http:` で開いた手元の別の端末など、安全でない環境では `randomUUID` が無い）は `crypto.getRandomValues` の 16 バイトから版 4 の UUID の形（小文字）を作る（M1）。
  - 作り直すのは、成功したとき（書きかけを空にするのと同じ時）と、送った後に本文か名前の出し方を変えたとき（U6。通信の失敗の後に直した本文を同じ値で送ると、1回目が届いていたときは直す前の本文の成功が返ってしまうため）。本文も名前の出し方も同じまま送り直す（通信の失敗の後にもう一度押す）ときは同じ値を使う（届いていたら二重に作らない）。
- 書く文（data-model.md の 3.2）は、1つの `INSERT … SELECT` の条件に、載せている店であること・同じ人の同じ `request_id` の行が無いこと・その人のその日（日本時間）の行の数が 10 未満であること（残っている行の数。消したクチコミは行ごと無いので数えず、消せば枠が戻る。S-03 の D）を持つ。読んでから書く形にしない（D1 は文を1つずつ流すので、1つの文の中の数え上げと書き込みの間にほかの書き込みは入らない）。`(user_id, request_id)` の一意の索引と `ON CONFLICT DO NOTHING` は、同時に届いた2つのための守り。
- 行が作られなかったときは、同じ `batch()` の後ろの文の結果で理由を分ける: 同じ `request_id` の行がある（二重送信）→ 1回目と同じ成功の値（数え直さない）。店が載せていない → 404。ほかは上限 → 429。
- シートでは、送っている間「投稿する」を `aria-disabled` にし、`onSubmit` で2回目を止める（F14 と同じ）。送っている途中でシートを閉じても送信は続き（`useFetcher` はシートの外の `ReviewSection` にある）、結果は帯に出す（U2。research.md R-02 と同じ）。
- 日付は `app/lib/oji/day-jst.ts` の `dayJst` を使う（移さない。触る所を減らす）。経路が `new Date()` を1回だけ取り、日付と日時に渡す。

### R-06 画面と応答のデータに書いた人の値を出さない（FR-009、SC-004）

- loader・書く口の応答・エラーの値の型（data-model.md の 4・5）に、ユーザーの番号・Google の ID・セッションの値・作った日時の時刻を入れる欄を持たない。文は `user_id` を選ばない（自分の行かの真偽だけを文の中で決める）。
- **他人のクチコミの番号を渡さない**。番号は全部の店を通した書いた順の連番なので、名前で出したクチコミと匿名のクチコミの番号が隣り合えば、同じ人が続けて書いたと推し量れる（人ごとに同じ値ではないが、人を結び付ける手がかりになる）。番号は見ている本人のクチコミにだけ付け（消すのに要る）、他人のクチコミは番号の無い値にする。React の `key` は、本人の行は `m-<番号>`、ほかは `p-<並びの位置>` の文字にする（U3。2つの作り方の値が重ならないように）。
- 日付は日本時間の日まで（`day_jst` の文字）。時刻は画面にも値にも出さない（時刻も人を結び付ける手がかりになる）。
- 匿名のクチコミの値は名前の欄を持たない（`{ anonymous: true }`）。DB にも名前を保存しない（FR-015）。
- 自分の印（`mine`）は見ている本人のクチコミにだけ付け、ほかの人の値には「本人のものか」の欄自体を置かない（`mine: false` も入れない）。
- 書くフォームの「ユーザー名で出す（{name}）」の名前は、見ている本人の今の名前（`userContext` の名前。ログイン中だけ loader が返す）。本人の値なので FR-009 の例外の範囲。
- エラーの値は `{ ok: false, error, reason? }` だけ（書いた人・行の値を入れない）。他人のクチコミ・無い番号・消したクチコミを消そうとしたときは、どれも同じ 404（あるかどうかを明かさない）。
- 確かめ方（T1）:
  - **欄の一覧を固定する**: 経路と loader のテスト（`test/izakaya-route.test.ts`・`test/db/izakaya-detail.test.ts`・2つの口の経路のテスト）で、値の欄の名前の一覧を `toStrictEqual` で固定し、余分な欄が無いことを確かめる。`reviews` は `capped`・`items`・`total`、他人の `ReviewItem` は `author`・`body`・`date`（`mine` が無い）、本人の `ReviewItem` はそれに `mine`（中は `id` だけ）、`author` は `anonymous` だけか `anonymous`・`name`、`viewer` は `name` だけ、口の応答は `ok`・`error`（と `reasons`）だけ。他人として見たとき・匿名のクチコミ・本人として見たとき・ログインしていないときのそれぞれで確かめる。
  - **探す値を一意にする**: 合成データ（`scripts/seed/`）のクチコミを書く人は、合成データにすでにいるユーザー（合成ユーザー1〈旧ユーザー。名前と匿名〉、合成ユーザー2〈名前で出すだけ〉、合成ユーザー3〈匿名だけ〉）を使い、合成のクチコミの番号を 700001 から振る（ほかの合成データの番号〈店・タグ・旅程表・旧ユーザー〉と重ならない範囲）。匿名だけを書く人の名前（「合成ユーザー3」）は、どのクチコミの値にも無い。ユーザーの番号（1〜3）は小さく、ほかの値に紛れるので文字では探さない。その代わり、経路と loader のテスト（`test/izakaya-route.test.ts`・`test/izakaya-reviews-route.test.ts` など）の中で、一意の印を持つ人（番号 990001 から、Google の ID は `zz-review-author-sub-` で始まる形、匿名だけを書く人の名前は `zz-review-author-anon-` で始まる形）を作って書かせ、その値を探す（実装で決めた。2026-12-23）。
  - **探す**: 結合テストで、値の文字に、テストの中で作った人の番号（前後に数字が続かない形で探す。`(?<![0-9])990001(?![0-9])` など）・`zz-review-author-sub-`・`zz-review-author-anon-`・他人のクチコミの番号・`request_id` が無いことを確かめる。E2E で、詳細の HTML・`/izakayas/<番号>.data`・書く口の応答の文字に、合成のクチコミの番号（700001〜。前後に数字が続かない形）・合成のユーザーの Google の ID の印 `synthetic-user-`・匿名だけを書く人の名前「合成ユーザー3」が無いことを確かめる。旧ユーザー（`synthetic-user-0001`）として見たときは、その人の合成のクチコミの番号だけが出てよい（ほかの合成のクチコミの番号は無い）。
  - **本人の印と送信の値**: 他人として見た `.data` に、`"mine"` の文字と、書いた人が送った `request_id` が無いことを確かめる。
  - 合成データに高い番号のユーザーを足さない（ユーザーの番号は `AUTOINCREMENT` なので、足すと後でログインして作られるユーザーの番号が変わり、`test/db/login.test.ts` が落ちる）。テストの中で作る 990001〜 の人は、そのテストのファイルの中で消す。

### R-07 本文の整え方と長さ（FR-007・FR-011、Edge Cases）

`app/lib/reviews/rules.ts` の純粋な関数（`normalizeReviewBody`・`validateReviewForm`）。サーバーとブラウザ（残りの文字数と送る前の確かめ）で同じ関数を使う。順に:

1. 改行を `\n` にそろえる（`\r\n`・`\r`・行の区切り U+2028・段落の区切り U+2029 → `\n`）。
2. 文字の種類で除く（S1。一覧を手で並べず、Unicode の種類で決める）: `/[\p{Cc}\p{Cf}]/u` に当たる文字（制御文字と書式の文字。タブ・C1・ゼロ幅の空白 U+200B・単語をつなぐ文字 U+2060・BOM U+FEFF・ソフトハイフン U+00AD・文字の向きの制御〈U+200E・U+200F・U+202A〜U+202E・U+2066〜U+2069・U+061C。文字の並びを偽って見せられるため〉・注釈の文字 U+FFF9〜U+FFFB なども入る）を除く。ただし次は残す。
   - `\n`（1 でそろえた改行）。
   - ゼロ幅の接合子（ZWJ。U+200D）・非接合子（ZWNJ。U+200C）（家族の絵文字・ほかの文字の組み合わせを壊さない）。
   - 異体字セレクタ（U+FE00〜U+FE0F・U+E0100〜U+E01EF。種類は Mn で `\p{Cf}` に当たらないが、残すことをテストで決めておく）。
   - タグ文字（U+E0020〜U+E007F）は、黒旗 U+1F3F4 のすぐ後に続く旗の並び（U+E0020〜U+E007E が1つ以上続き、U+E007F で終わる。イングランドなどの旗）の中だけ残し、ほかの所のタグ文字は除く（見えない文字で中身を隠せるため）。
3. 各行の末尾の空白を除き、空白だけの行を空行にする。
4. 続く空行を2行までに詰める（`\n` が4つ以上続いたら3つに）。
5. 前後の空白と改行を除く（`String.prototype.trim`。全角の空白も除く）。

- 空かどうかは、整えた後に、空白（`\s`。全角の空白を含む）と、残した見えない文字（U+200C・U+200D・異体字セレクタ・旗の並びのタグ文字）と、見た目が空白の文字（ハングルの埋め字 U+3164・U+115F・U+1160・半角の U+FFA0、点字の空白 U+2800）を除いて何も残らなければ空（`blank`）。見た目が空白の文字は、空の判定でだけ見えない文字として扱い、ほかの文字と一緒なら除かずに保存する。
- 長さは整えた後の書記素の数（今の `app/lib/auth/name-rules.ts` の `countGraphemes`）で 200 まで（`too_long`）。書記素を数える前に UTF-16 の長さ 2,000 を超えたら `too_long`（結合文字を重ねた長い値で数え上げに時間を使わない。F5 の `exceeds` と同じ）。
- 保存するのは整えた後の文字。NFC などの正規化はしない（書いたとおりの文字を保つ）。
- 残りの文字数（`CharCounter`）は、整えた後の値で数える（サーバーと同じ数にする）。`maxLength` は付けない（F7 と同じ）。
- 画面では、本文を文字のまま `white-space: pre-line` で出す（`dangerouslySetInnerHTML` を使わない。URL もリンクにしない）。長い英数字の続きで枠からはみ出さないように `break-words`（`overflow-wrap: anywhere`）。

### R-08 名前の出し方（FR-010・FR-015）

- 送る値は `izakaya_review[display]` の `named` か `anonymous` だけ。ほかの値・無い値は `validation` の `display`（ふつうは届かない。ラジオの片方が必ず選ばれているため）。
- 書きかけが無いときにシートを開くと、「匿名で出す」を選んだ状態（Clarifications）。名前の出し方は、本文と同じく書きかけの状態として `ReviewSection` が持つ（U2。シートの外）。成功したら匿名に戻す。失敗の後や、本文を入れたまま閉じて開き直したときは、選んでいたものに戻す（書きかけを戻す）。本文が空のまま閉じたときは、匿名に戻す（「開いたときは匿名」の決まりを保つ）。
- 名前で出すことを選ぶ所の近くに「名前は投稿したときのまま残ります。」（文言の案の `izakaya_reviews.form.name_kept_note`。FR-015 を書く場所で伝える。D2）。
- `named` のときの表示名は、書く文の中で `users.name` から写す（同じ文の中なので、ほかの画面で名前を変えている途中でも、行に入るのはその時点の DB の名前）。`anonymous` のときは NULL（文で決める。要求の値の名前は読まない）。

### R-09 「クチコミ X」から節へ移る・シートのフォーカス（FR-004・FR-006）

- 節の見出し（h2「クチコミ」）に `id="reviews"`・`tabIndex={-1}`・貼り付くヘッダーに隠れない `scroll-margin-top`。
- JavaScript が無いとき: `#reviews` へのリンクとして、ブラウザが節へ移す（フォーカスは移らないが、次の Tab はそこから）。
- 動き出した後: 押したら既定の動き（URL の `#` の変更と履歴の1件）を止め、見出しを画面に入れ（`scrollIntoView`。動きを減らす設定ではすぐに）、見出しへ `focus({ preventScroll: true })` する。URL に `#reviews` を足さない（「戻る」を1回で前の画面へ戻すため）。
- シートは Radix の Dialog の決まりで、開いている間はフォーカスを中に閉じ込め、閉じたら開いたボタン（「旅程表追加」・「書く」）へ戻す（FR-006）。戻す先を Radix が知るように、動き出した後の2つのボタンは `SheetTrigger asChild` で包む（U1。`open` を自分で持つだけで Trigger を使わないと、閉じたときのフォーカスが body に落ちる）。開いたときのフォーカスは、旅程表追加のシートは旅程表を選ぶ欄、書くシートはシートそのもの（`onOpenAutoFocus` で移す。本文の欄にすると iPhone でキーボードが勝手に開いて表示が崩れたので、2026-12-23 に Nao の言葉で変えた）。
- 「もっと見る」の後は、足した最初のクチコミ（`<article tabIndex={-1}>`）へフォーカスを移す（F8 の「次の10件を表示」と同じ考え。最後に押してボタンが消えても、フォーカスが body に落ちない）。
- 書いた後（成功）はシートが閉じ、フォーカスは「書く」に戻り、閉じ終えてから帯を出す（A1。R-02 と同じ）。消した後（成功）は、消したクチコミがあった所に一番近いクチコミの「…」が無いので、節の見出しへ移す（F14 の S-03 の考え。カードの見出しの代わりに節の見出し）。

### R-10 日付の形（FR-007、Edge Cases の英語）

- `formatReviewDate(dayJst, locale)`（純粋な関数）: 日本語は「2026年12月22日」、英語は "Dec 22, 2026"（`Intl.DateTimeFormat("en-US", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" })` に、日付から作った UTC の 0 時を渡す）。時刻を使わないので、サーバーとブラウザで同じ文字になる（描画の食い違いが起きない）。
- `<time dateTime="2026-12-22">` で囲む。

### R-11 規約とプライバシーポリシーの追記（FR-018）

文案は実装の中で出し、関門2で Nao が承認する（A-008）。日本語だけ（Q-006）。骨子:

- **利用規約**: 新しい「第13条（クチコミ）」を第12条（西成おぢに相談）の後に足す。中身は、(1) ログインしたユーザーが居酒屋にクチコミを投稿でき、名前を出すか匿名かを選べること、(2) 投稿の内容の責任は投稿したユーザーにあり、第6条（ユーザー提供コンテンツ）と第7条（投稿を禁止するコンテンツ）が当てはまること、(3) 当社は第7条に当たる・不適切と判断したクチコミを予告なく削除できること、(4) クチコミは本サービスの中で誰でも読める形で表示すること、(5) 1日に投稿できる数に上限があること。第6条・第7条は現行の本文なので直さない。
- **プライバシーポリシー**: 新しい節「クチコミ」を「西成おぢに相談」の後に足す。中身は、(1) 保存するもの（本文、名前の出し方、名前で出すときは投稿したときの名前、店、投稿した日時、投稿したユーザーのアカウントとの結び付け）、(2) 匿名を選んでも当社は誰の投稿か分かること（ほかの利用者には名前もアカウントも示さない）、(3) 目的（表示、規約に反する投稿への対応、1日の上限の確認）、(4) 削除したときの扱い（S-03 の D）: 本人が削除しても当社が削除しても、そのクチコミ（本文・名前・アカウントとの結び付け・日時）をすぐに行ごと消すこと。ただし D1 の Time Travel（障害からの復元の記録。Workers Free で7日、Workers Paid で30日。Cloudflare の文書で確認）には最大30日残り、当社は障害の復旧のときだけ使うこと（関門2の前のレビューの指摘で足した）。当社が規約に反する投稿への対応のために、削除の前に、そのクチコミの日付と同じ投稿者のクチコミの件数を記録することがあること（本文は記録しない）、(5) Gemini（西成おぢ）など外部のサービスには渡さないこと。
- 「お客様から取得する情報」の一覧は、今の「入力履歴」に含まれるので直さない（文案のときに Nao と確かめる）。

### R-12 運営がクチコミを消す手順書（FR-017）

- 置き場所: `docs/operations/review-removal.md`（新しいディレクトリ。公開の後も使う運用の手順を置く所。今の `docs/p7/key-leak.md` は公開の準備の記録の中にあるので、クチコミの手順はそこに混ぜない）。`docs/architecture.md` の 14 節からリンクする。
- 中身の骨子:
  1. いつ使うか（規約の第7条に当たる・本人からの依頼・権利の侵害の申し立て）と、判断するのは Nao であること。
  2. 消すクチコミの見つけ方: 店の番号（詳細の URL の番号）と、本文の一部・日付で、`wrangler d1 execute DB --env production --remote --command "SELECT id, day_jst, display, substr(body, 1, 40) FROM izakaya_reviews WHERE izakaya_id = <店の番号> ORDER BY id DESC LIMIT 20"`。書いた人の値（`user_id`）は選ばない。
  3. 乱用の調べに要るときだけ、消す前に件数と日付を記録する: `SELECT day_jst, (SELECT COUNT(*) FROM izakaya_reviews WHERE user_id = r.user_id) AS author_reviews FROM izakaya_reviews r WHERE id = <番号>`（書いた人の番号そのものは選ばない）。記録するのはこの2つの値だけで、本文・名前は写さない。
  4. 消す文: `DELETE FROM izakaya_reviews WHERE id = <番号>`（行ごと消す。S-03 の D）。その人のその日の1日の数は1つ減る（残っている行で数えるため）。
  5. 確かめ: 詳細を開き直して消えたこと、件数が1つ減ったこと。
  6. 守ること: 見た本文・名前を PR・Issue・リポジトリの記録に写さない（件数と合否だけ。憲法 III）。3 の記録は Nao の手元にだけ置き、本文を写さない。staging で試すときは `--env staging`。
- 手順書そのものは実装のタスクで作り、Nao が確かめる。

### R-13 依存

足さない。シートは今の `ui/sheet.tsx`（Radix の Dialog）、確認は今の `ui/alert-dialog.tsx`、自分のクチコミの「…」は F22 の旅程表のカードと同じ `<details>`（R-15）、ラジオはブラウザの `<input type="radio">`（shadcn/ui の RadioGroup は今入っておらず、Default の environment では ui.shadcn.com に届かないので足さない）、文字数は今の `Intl.Segmenter`、日付は `Intl.DateTimeFormat`。

### R-14 テストの方針（FR-022。憲法 VI）

先に書いて、実装の前に失敗することを確かめる。

- **単体（ドメインロジック。`test/reviews-rules.test.ts`）**: `normalizeReviewBody`（改行〈U+2028・U+2029 を含む〉・`\p{Cc}`・`\p{Cf}` の文字〈ゼロ幅の文字・向きの制御・U+061C・U+FFF9 など〉・旗の並びの外のタグ文字・続く空行・前後の空白・家族の絵文字・国旗・イングランドの旗・異体字を壊さない）、`validateReviewForm`（空・空白だけ・見えない文字だけ・見た目が空白の文字〈U+3164・U+115F・U+1160・U+FFA0・U+2800〉だけ・200 と 201 書記素・UTF-16 の長さ・名前の出し方の値）、`newReviewRequestId`（`randomUUID` があるとき・無いとき〈`getRandomValues` だけの偽の `crypto` を渡す〉のどちらも小文字の UUID の形）、表示する名前（匿名は「匿名」）、`formatReviewDate`（ja・en・月末・年の境）、`isReviewSubmission`（POST と DELETE の送り先の形、`?locale=` つき、ほかの経路は偽）、件数の決まり（最初 5・10 ずつ・50 まで）。
- **結合（ローカルの D1。`test/db/izakaya-reviews.test.ts`）**: 一覧（新しい順・50 件まで・件数・載せていない店・自分の行だけ番号・`user_id` の列を選ばない）、書く（行の値・名前で出すと投稿したときの名前・あとで名前を変えても変わらない・匿名は NULL・載せていない店と無い店は0行・同じ `request_id` は1行だけで番号の記録を進めない・10件目は通り11件目は上限・1件消すとまた書ける〈残っている行で数える〉・日本時間の日の境・ほかの人の数は数えない）、消す（本人の行は行ごと無くなる・他人・無い番号・もう消した番号は0行）。
- **結合（口。`test/izakaya-reviews-route.test.ts`・`test/izakaya-review-route.test.ts`）**: 確かめる順（方法の 404 がログインより前・本文の上限・`inline` の無い要求は 400〈ログインより前。何も書かない〉・未ログインは 401・番号の形・検証の 422・上限の 429・載せていない店の 404・二重送信の 200）、読む名前（`user_id` などのほかの名前を読まない）、応答の欄の一覧（`toStrictEqual`）と、応答の文字に合成のユーザーの番号・Google の ID・匿名の名前が無いこと（R-06 の確かめ方）、ログに本文・名前が出ないこと（`console` を見る）。CSRF は入口のテスト（`test/csrf.test.ts`・`test/handler.test.ts`）が新しい経路にも当たることを1つ足す。
- **単体（サーバーの描画）**: `test/izakaya-page.test.tsx`（並び: 店名とタグ → 丸いボタン → 写真の部品 → 紹介文 → クチコミの節。ログインの前と後のボタンの数・名前・順・移動先、新しいタブの見えない文字、「旅程表に追加」の枠と2つの行が無い、動き出す前の「旅程表追加」と「書く」が `disabled`〈S-01 の B〉）、`test/detail-actions.test.tsx`、`test/review-section.test.tsx`（名前・匿名・日付・本文の改行と HTML のような文字・自分の印と「…」・無いとき・ログインの案内・最初の 5 件と「もっと見る」）、`test/add-to-plan-form.test.tsx`（シートの中身・成功と失敗の出し方）。
- **E2E**（新しい2本。合成データだけ）:
  - `e2e/detail-actions.spec.ts`: US1 の場面 1〜5（390px で1列・名前が折り返さない・44px 以上、拡大 200% ではみ出さない）、US2 の場面 1〜4（シートから足して帯・旅程表が無い人の案内・閉じるとフォーカスが戻る）、成功の帯が `aria-hidden` の中に無いこと（A1）、送っている途中で閉じても結果が帯に出ること（U2）、写真の部品を作った数が足した後も増えないこと。
  - `e2e/izakaya-reviews.spec.ts`: US3 の場面 1〜5、US4 の場面 1〜6、成功の帯が `aria-hidden` の中に無いこと（A1）、失敗の後に閉じて開き直すと書きかけが戻ること・送っている途中で閉じても結果が帯に出ること（U2）、画面の高さを縮めても（キーボードが出たときの代わり）シートの中を送って「投稿する」に届くこと（M1）、US4 の場面 1〜4 の中身（名前と匿名で書いて節の一番上に出る・空と長すぎ・ログインしていない人の案内とログインの後の戻り先）、US5 の場面 1〜3、`.data` の応答と口の応答に、R-06 の確かめ方の一意の値（合成のユーザーの番号・Google の ID の印・匿名の名前の印・他人のクチコミの番号）と、他人として見たときの `"mine"`・書いた人が送った `request_id` が無いこと（SC-004）、二重押しで1件、JavaScript を切った文脈で読め（50 件まで）、「書く」は押せない（S-01 の B）。上限（US4 の場面 5）は結合テストで確かめ、E2E は新しい人で、その場で口へ 10 件を送ってから11件目を書く1本（合成データの日付に頼らない。日付を確かめる所は口の結果だけで見て、画面の日付の文字は比べない。日本時間の日付の境〈UTC の 15 時〉をまたいでも、10 件と11件目が同じ日なら同じ結果になる作り）。
  - **並べて動かす決まり（E1）**: E2E は並べて動き、同じ D1 を使う。クチコミを書く E2E は、1本ごとにクチコミの無い合成の店を1つ割り当て（テストと店の対応のテーブルは tasks.md の「E2E の決まり」。書く E2E の数だけ用意し、足りなければ合成データに足す）、件数は書く前との差で、自分の行は本文に入れたテストごとに一意の印で確かめる（失敗のやり直し〈CI の retries〉で同じ店に2回書いても崩れない）。
- **今の E2E の直し**（確かめる中身は変えない。SC-005）: `plan-add.spec.ts`（詳細の枠から足す → 「旅程表追加」のシートから足す。JavaScript を切った1本〈JavaScript を切っても詳細から足せる〉は「JavaScript が無いと『旅程表追加』は押せない」に直す。S-01 の B。C-037 の JavaScript 無しの追加をやめる）、`izakaya-detail.spec.ts`（2つのボタンの名前と置き場所）、`opening-hours.spec.ts`（ボタンの名前の定数）、`in-page-actions.spec.ts`・`plan-journey.spec.ts`・`back-cache.spec.ts`・`contrast.spec.ts`・`error-notices.spec.ts`・`e2e/helpers/error-notices.ts`・`e2e/helpers/f5-screens.ts`（詳細から足す所をシートから）、`screenshots.spec.ts`（F15 の枠を撮る所をシートに。`@f23` の撮影を足す）。おぢのシートから足す E2E（`oji-*.spec.ts`）は変えない。
- **合成データ**（`scripts/seed/`）: 名前で出したクチコミ・匿名のクチコミ・旧ユーザー（`synthetic-user-0001`）本人のクチコミ（名前と匿名）・本文に改行と HTML のような文字・クチコミの無い店（書く E2E の数だけと、読むだけの「クチコミ 0」の店1つ）・50 件を超える店（S-02 の A の確かめ）。名前・本文は合成の値。クチコミを書く合成のユーザーの番号・クチコミの番号・Google の ID と名前の印は R-06 の確かめ方のとおり。
- **マイグレーション**: `node scripts/check-migrations.ts`（スキーマとの食い違い・参照の動作・作り直しの文が無いこと）。作り直しは無いので `test/helpers/migrate-to.ts` のテストは足さない。

### R-15 自分のクチコミの「…」と削除（US5。FR-016）

- 本人のクチコミだけ、名前と日付の行の右に「自分」の印（`--secondary` の地の小さな札。文字で示し、色だけに頼らない）と「…」（F22 の旅程表のカードと同じ `<details>` の `<summary>`。44×44px の丸、透明の地）。開くと本文の下に「削除」（削除のボタン）が入る（浮かせない）。
- 「削除」は今の `DeleteButton`（画面の中の確認。C-022）に操作 `review_destroy` を足して使う。送り先は `/izakaya_reviews/<番号>?locale=…`、本文は `inline=1`。動き出すまで押せない（JavaScript が無いと消せない。C-022 と同じ）。
- 消えた後のフォーカスは節の見出し（R-09）。`DeleteButton` の「次のカードの見出しへ」（`focusTargetAfterRemoval`）の代わりに、呼ぶ側がフォーカスの先を渡せるようにする。
- 他人のクチコミと、ログインしていない人には、印も「…」も無い（描かない。値にも番号が無い。R-06）。

### R-16 費用と CPU（Platform Constraints）

plan.md の Technical Context の Constraints に書いた。staging での確かめは quickstart.md の 3。

### R-17 CI の回数

E2E 込みの CI は PR を見せる前に1回（2026-12-20 Nao「ci減らして」の目安）。撮影は別のワークフロー（Screenshots）を `@f23` で1回。この作業環境には Playwright の版に合う Chromium が無いので、E2E と撮影は CI か、入っている Chromium（`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium`）で流す。D1 のマイグレーションを含むので、staging に出すのは main に入れた後（CLAUDE.md の「デプロイ」）。

### R-18 本人が消した行の定期の削除 — 取り消し（2026-12-23 関門1）

S-03 を D（本人が消しても運営が消しても、すぐ行ごと消す）に決めたので、消した行を後から消す定期の処理（`workers/review-cleanup.ts`・`cleanupRemovedReviews`・`workers/scheduled.ts` の仕事 `review-cleanup`）は作らない。今の Cron と定期の処理は変えない。
