# Research: 保存・削除で画面を移らない土台（F14）

**Feature**: [spec.md](spec.md)　**Plan**: [plan.md](plan.md)　**Date**: 2026-12-20

画面を移らない送信の作りは、F4 のお気に入り（`inline=1` の本文で JavaScript があるときの応答を返す。`specs/004-izakaya/research.md` の R-09）と、F7 の帯（`specs/007-error-notices/` の R-01〜R-03、`noticeKeyFor`、`runServerAction`、`ActionRoutePreload`）がすでに持っている。F14 は、旅程表の3つの操作をこの形にそろえる。

## Selections for Gate 1（関門1で Nao が承認するもの）

**2026-12-20 Nao「推しどおりでOK」**: S-01〜S-03 は、どれも A（おすすめ）に決まった。

### S-01 追加した後の帯に、旅程表へのリンクを付けるか（FR-002）

今は、足すと旅程表の詳細へ移り、ヘッダーの下に「旅程表に追加しました。」が出る。F14 では移らないので、足した旅程表を見に行く道を帯に置くかを決める。

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 帯に「旅程表に追加しました。」と、ボタンの見た目のリンク「旅程表を見る」（足した旅程表の詳細へ）を出す。リンクは、帯のログインのボタンと同じ場所・見た目（高さ 44px） | 今までの「足したら旅程表を見られる」流れを1回押すだけで残せる。どの旅程表に足したかを確かめたい人に便利 | 帯の部品に「行き先のリンク」の決まりを1つ足す。文言が1つ増える（`action_notice.view_plan`。案） |
| B | 帯は「旅程表に追加しました。」だけ | 部品も文言も増えない | 足した旅程表を見るには、下のナビの「旅程表」から探して開く必要がある |

### S-02 旅程表の作成・編集の送った後（FR-006）

今は、作成・編集のフォームの画面で保存すると、旅程表の詳細へ移り、ヘッダーの下に知らせが出る。

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 今のまま。保存したら旅程表の詳細へ移る | フォームの画面は「書き終えたら結果を見る」ための画面で、留まっても続ける操作が無い。F7 の入力の検証・残りの文字数・書きかけの扱いを変えない | 作成・編集だけ「移る」形が残る（ほかの3つと違う） |
| B | 保存してもフォームの画面に留まり、帯で知らせる | 全部の保存が同じ形になる | 作成の後に同じフォームが残ると、もう1つ作ってしまいやすい。編集の後に詳細へ戻るのに、もう1回押す |

### S-03 外した・削除した後のフォーカス（FR-003）

「削除」を押したボタンは、カードごと画面から消える。フォーカスが消えた要素にあると、ブラウザは文書の先頭（body）へ戻し、キーボードと読み上げソフトの人は、今どこにいるかを見失う。

| 案 | 中身 | 良い点 | 弱い点 |
| --- | --- | --- | --- |
| **A（おすすめ）** | 消えたカードの次のカード（同じ位置に来たカード）の見出し（店名・旅程表名）へ移す。最後のカードを消したときは、前のカードの見出しへ。カードが1枚も無くなったら、本文の見出し（旅程表の詳細は旅程表名の h1。旅程表一覧は見出しが無いので「旅程表を作成」のボタン）へ | 続けて外す・見直す作業の場所が保たれる。スクロールの位置もほぼ変わらない | 決まりが少し長い |
| B | いつも本文の見出し（h1）へ移す | 決まりが短い | 長い旅程表では、外すたびに読み上げの位置とスクロールが一番上へ戻る（Issue #65 の不便が残る） |

フォーカスを移すのは、押したボタンにフォーカスがあったときだけ（タッチで押した人の画面を勝手に動かさない）。見出しには `tabindex="-1"` を付けてフォーカスを受けられるようにする（今の帯の閉じるボタンの後と同じ作り）。

## Decisions（Nao の判断が要らないもの）

### R-01 送り方（FR-001・FR-005・FR-010・FR-011）

- **追加**（`AddToPlanForm`・`AddToPlanButton`）: 今の共有のフォーム（`<form method="post" action="/izakaya_plans?locale=…">` とボタンの `form` 属性）はそのまま残す（JavaScript が無いときに今のまま動く）。動き出した後は、フォームの `onSubmit` で、旅程表を選んでいるか（F7 の `nextPlanRequired`）を確かめた後に `preventDefault()` し、`new FormData(form, submitter)` に `inline=1` を足して `useFetcher` で送る（押したボタンの名前と値＝店の番号が入る）。送っている間は、そのフォームのどの「追加」を押しても送らない（`aria-disabled="true"` と、`onSubmit` での無視。`disabled` にしないのは、フォーカスを失わないため）。
- **店を外す・旅程表の削除**（`DeleteButton`）: 今の `fetcher.Form method="delete"` の中に `<input type="hidden" name="inline" value="1">` を足す。送っている間はボタンを押せない（`aria-disabled` と、`onClick` での無視）。動き出すまで `disabled` は今のまま（C-022）。
- 経路の JavaScript を先に読んでおく（F7 の `ActionRoutePreload`）: 居酒屋一覧とおぢのシートで「追加」が出ているとき、`POST /izakaya_plans` の経路（`routes/izakaya-plans`）を先に読む。店を外す・旅程表の削除は、今すでに先に読んでいる。

### R-02 経路の応答（FR-002・FR-007〜FR-010）

本文の `inline` は、お気に入りと同じ `readInline` の決まり（1,024 バイトまで、`inline=1` だけを真）で読む。追加は今の `readAddItemForm` に `inline` を足して1回で読む（本文は1回しか読めないため）。

| 経路 | inline=1 の成功 | inline=1 の失敗 | inline なし |
| --- | --- | --- | --- |
| `POST /izakaya_plans` | 200 `{ ok: true, planId }`。Cookie の知らせは付けない | 未ログイン: 401 `{ ok: false, error: "unauthenticated" }`（何も足さない）。旅程表を選んでいない・形が合わない・他人の・無い・載せていない: 422 `{ ok: false, error: "validation" }` または 404 `{ ok: false, error: "not_found" }`（帯は同じ `izakaya_plans_create_failure`。中で分けて持つ。FR-031 of F5） | 今のまま（303 と Cookie の知らせ、未ログインは /login へ） |
| `DELETE /izakaya_plans/:id` | 200 `{ ok: true }`。Cookie の知らせは付けない | 未ログイン: 401（同上）。形が合わない・他人の・無い: 404 `{ ok: false, error: "not_found" }`（投げない。エラーページにしない） | 今のまま（303 と Cookie、404 を投げる） |
| `DELETE /plans/:id` | 200 `{ ok: true }`。同上 | 同上 | 今のまま |

- 方法の確かめ（受けない方法は 404）とログインの確かめの順は今のまま（方法 → 本文の `inline` → ログイン）。お気に入りと同じく、`inline=1` で未ログインのときだけ 401 の値を返し、`inline` なしは今の `requireUser`（/login へ）。
- 通信・サーバーの失敗は、各経路の `clientAction`（`runServerAction`。`POST /izakaya_plans` には新しく足す）が `{ ok: false, error: "network" | "server" }` にする（F7 のまま）。
- 旅程表を選んでいない（空）は、ふつうはブラウザで止める（F7 の S-02 の A）。止められずに届いたときは、`inline=1` では帯の `izakaya_plans_create_failure` で知らせる（欄の下の理由はブラウザで出すので、ここでは出さない）。

### R-03 帯の知らせ（FR-002・FR-007・FR-008）

- `ActionOperation` の `plan_destroy`・`plan_item_destroy` を、画面を移らない操作（`IN_PAGE`）に移し、新しく `plan_item_add`（追加）を足す。`noticeKeyFor` は次のとおり。

| 操作 | 成功 | network・server | unauthenticated | not_found・validation |
| --- | --- | --- | --- | --- |
| `plan_item_add` | notice・`izakaya_plans_create_success`（S-01 の A なら「旅程表を見る」のリンク付き） | danger・`action_*_failure` | alert・`session_expired`・ログインのボタン | danger・`izakaya_plans_create_failure` |
| `plan_item_destroy` | notice・`izakaya_plans_destroy_success` | 同上 | 同上 | danger・`izakaya_plans_destroy_not_found`（新しい。案「この店は、すでに旅程表にありません。」） |
| `plan_destroy` | success・`plans_destroy_success` | 同上 | 同上 | danger・`plans_destroy_not_found`（新しい。案「この旅程表は、すでにありません。」） |

- 成功の知らせを選ぶ関数（`noticeForActionSuccess`。新しい。純粋）を `action-notice.ts` に足す。成功の種類とキーは、今の Cookie の知らせと同じ。
- 帯の部品（`ActionNoticeBar`）の `NoticeSpec` に、行き先のリンク（`link?: { to: string; label: "view_plan" }`）を足す（S-01 の A のとき）。ログインのボタンと同じ場所と見た目で出す。行き先は、応答の `planId` から作る `/plans/<番号>?locale=<言語>`（サイトの中の道。`LocaleLink` で移る）。
- 新しい文言（ja・en。案で、関門2で Nao が承認する）: `flash.messages.izakaya_plans_destroy_not_found`・`flash.messages.plans_destroy_not_found`、S-01 の A なら `action_notice.view_plan`（「旅程表を見る」／「View plan」）。

### R-04 読み直し（FR-003・FR-004・FR-009）

- **追加**: 居酒屋一覧の `shouldRevalidate` に、`formAction` が `/izakaya_plans`（並べ替えでない POST）のときは呼び直さない決まりを足す（今のお気に入りと同じ）。root の `shouldRevalidate` にも同じ決まりを足す（root の値〈ログイン中の人・知らせ〉は足しても変わらないため）。これで足した後の `.data` の要求は出ない（SC-004）。
- **店を外す・旅程表の削除**: 既定のまま読み直す（詳細と一覧の loader が新しい値を返し、カードが消える）。失敗の値（network・server・unauthenticated）のときは今のまま読み直さない（`isFailedActionResult`）。not_found のときは読み直す（ほかの画面で消えたものを画面から外す）。
- 旅程表一覧のカードの写真の部品は、残ったカードの `key`（旅程表の番号）が変わらないので作り直されない（Places UI Kit の件数を増やさない）。E2E で、削除の後に写真の部品が作り直されないことを確かめる。

### R-05 帯とフォーカスの決まり（FR-003・FR-005）

- 帯は、送り始めたら消し（今の `clear()`）、結果が届いたら1回だけ出す（今の DeleteButton の `handled` の作り）。
- 追加の後は、フォーカスを動かさない（押した「追加」のボタンが残る）。
- 外した・削除した後は S-03 の決まり。店を外したときは、並べ替えの部品（`SortablePlanItems`）が、読み直した `items` で並びを作り直す所で、外した店の位置を覚えておき、新しい並びの同じ位置のカードの見出しへ移す。

### R-06 既にある E2E の直し方（FR-013）

追加の後に旅程表の詳細へ移ることを前提にした E2E（`plan-add.spec.ts`・`plan-journey.spec.ts`・`izakaya-list-more.spec.ts`・`oji-consult.spec.ts`・`oji-variety.spec.ts`・`e2e/helpers/f5-screens.ts`・`e2e/helpers/error-notices.ts`）は、次のように直す。

- 帯の「旅程表に追加しました。」を確かめ、URL が変わらないことを確かめる。旅程表の中身は、旅程表の詳細を自分で開いて確かめる。
- JavaScript を止めた画面からの追加の確かめ（F5 の US2）は、今のまま残す（303 で詳細へ移る）。
- 店を外す・旅程表の削除の E2E（`plans.spec.ts`・`plan-reorder.spec.ts`・`plan-edit.spec.ts`・`error-notices.spec.ts`）は、ヘッダーの下のフラッシュの確かめを帯の確かめに替える。F7 の「ページを移る送信でログインが切れたらログインの画面に理由」の確かめは、この3つの操作では帯のログインのボタンの確かめに替える（作成・編集は S-02 の A なら今のまま）。

### R-07 費用と CPU（Platform Constraints）

- 追加: 今は 303 の後に旅程表の詳細の loader（D1 の読み取り）が動く。F14 では、経路の action だけで、読み直しも無い。Workers の要求の数・CPU・D1 の読み取りは減る。
- 店を外す・旅程表の削除: 今の 303 の後の読み直しと同じ量（action と loader が1回ずつ）。
- Places UI Kit: 足した後の一覧を読み直さず、旅程表一覧のカードも作り直さないので、件数は増えない。

### R-08 おぢのシートの中の知らせ（FR-001・FR-002。実装の中で決めた）

おぢのシートは Radix の Dialog（モーダル）で、開いている間は画面の下の帯がシート（高さ 75svh。画面の下に貼り付く）とその下の暗い幕に隠れ、シートの外は読み上げからも外れる（Radix がシートの外に aria-hidden を付ける）。そのため、シートの中の「追加」の結果は、帯でなく、シートの中の旅程表を選ぶ欄の下に、帯と同じ見た目・読み上げの役割・リンク（「旅程表を見る」、ログイン切れのときはログイン）で出す（`InlineActionNotice`。閉じるボタンは無く、次の送信で消える）。帯には出さない（シートを閉じた後に古い知らせが残らないように）。居酒屋一覧のカードの「追加」は、今までどおり帯に出す。関門1の「結果は下の帯に出す」の範囲で、シートの中だけ出す場所を替えた（関門2で Nao に知らせる）。
