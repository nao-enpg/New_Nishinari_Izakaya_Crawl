# Contract: クチコミの口と詳細の loader（HTTP）

**Spec**: [../spec.md](../spec.md) | **Plan**: [../plan.md](../plan.md) | **Data model**: [../data-model.md](../data-model.md)

関門1の決定（2026-12-23 Nao「推しどおりでok」。S-01 は B、S-03 は D〈物理削除〉、S-02・S-04 は A）の形で書く。

## 0. 共通

- どちらの口も、画面の経路（loader・action・何も描かない部品）。loader はいつも 404 を投げる（F5 の `izakaya_plans` と同じ。GET で React Router の 400 の JSON を出さないため）。部品は null。
- 入口（`workers/handler.ts`）の CSRF の確かめ（`workers/csrf.ts`。`Origin` が要求のオリジンと同じか、無ければ `Sec-Fetch-Site: same-origin`）を先に通る。通らなければ 403（素の文字 `Forbidden`）で、ここまで届かない。
- 誰が書く・消すかは、セッションのユーザー（`userContext`）だけで決める。本文・クエリ・ヘッダーのユーザーの値（`user_id` など）は読まない（憲法 III）。
- 本文はフォーム（`application/x-www-form-urlencoded` か `multipart/form-data`）。決めた名前だけを読み、ほかの名前は捨てる（D-024 の考え）。申告された長さ（`Content-Length`）が上限を超える・数でないときは読まずに、値が無いのと同じ扱い。長さが無ければ読みながら上限で止める（今の `readLimitedBody`）。
- どちらの口も、JavaScript があるときの画面を移らない送信（`inline=1`。F14 と同じ）だけを受け、値（JSON）で返す。JavaScript 無しの書き込みの口は作らない（S-01 の B。JavaScript が無いと「書く」と「削除」は押せない）。
- **`inline=1` の無い要求**は、本文を読んだすぐ後、ログインの確かめより前に 400 を投げる（`throw new Response(null, { status: 400 })`。何も書かない・消さない・ログインの画面へ移さない。未ログインでも 400）。値の 400（`{ ok: false, error: "invalid" }`）とは形が違う。利用者の画面からは届かず、作った要求かフォームを無理に送ったときだけ届く（フォームの送信なら今のエラーページ「エラーが発生しました」）。303 と Cookie の知らせ（`flash`）は使わない。
- 未ログイン（切れた）は 401 の値（`{ ok: false, error: "unauthenticated" }`）で、`requireUser` でログインの画面へは移さない（画面の中の要求なので。F5 の並べ替えの口〈R19〉と同じ）。
- `clientAction` は `runServerAction(serverAction)`（通信とサーバーの失敗を `{ ok: false, error: "network" | "server" }` の値にする。F7）。
- ログの項目は足さない。本文・表示名・番号・`request_id` をログに出さない（要求の1行の `path` には `/izakaya_reviews/<番号>` が残るが、クチコミの番号は書いた人を示さない値。消す口は本人のクチコミの番号だけを受ける）。D1 の失敗は捕まえずに投げる（F5 と同じ。`handleError` の `type: "error"` の行。値は `bind` で渡すので、エラーの文に本文は入らない）。
- 応答に、書いた人のユーザーの番号・Google の ID・セッションの値・作った時刻・他人のクチコミの番号を入れない（FR-009。research.md R-06）。

## 1. `POST /izakaya_reviews`（書く。US4。FR-010〜FR-015）

### 受ける値（本文。`REVIEW_FORM_MAX_BYTES` = 32,768 バイトまで）

| 名前 | 中身 |
| --- | --- |
| `izakaya_review[izakaya_id]` | 店の番号（`parseId` の形だけ） |
| `izakaya_review[body]` | 本文（整えてから確かめる。research.md R-07） |
| `izakaya_review[display]` | `named` か `anonymous` |
| `izakaya_review[request_id]` | UUID（小文字。data-model.md の 6） |
| `inline` | `1` のときだけ真 |

クエリは `locale` だけを読む（言語）。

### 確かめる順

1. 方法が `POST` でなければ 404 を投げる（ログインの確かめより前。未ログインでも 404）。
2. 本文を1回だけ読む（上の名前だけ。上限を超える・読めない本文は、どの値も無いものとして扱う）。
3. `inline=1` が無ければ 400 を投げる（0 の決まり。何も書かない。本文全体が上限を超えて読めないときも、`inline` が無いのと同じく 400。200 書記素の本文なら上限に届かず、画面は送る前に `too_long` で止める）。
4. ログイン: 未ログインなら 401 `{ ok: false, error: "unauthenticated" }`（何も書かない。ログインの画面へは移さない）。
5. 店の番号の形: 合わなければ `validation` ではなく `not_found`（無い店と同じ応答。あるかどうかを明かさない）。
6. `request_id` の形: 合わなければ `invalid`（画面は書きかけごとに作った値を送るので、ふつうは届かない）。
7. 本文と名前の出し方の検証（`validateReviewForm`）: 通らなければ `validation`（理由は `blank`・`too_long`・`display`）。
8. 書く（data-model.md の 3.2。1つの `batch()`）: 結果で分ける（下の応答）。

### 応答（`inline=1`）

| 状態 | 本文 | いつ |
| --- | --- | --- |
| 200 | `{ ok: true }` | 作った・同じ `request_id` の二重送信（1回目と同じ。数え直さない） |
| 400 | `{ ok: false, error: "invalid" }` | `request_id` の形が違う |
| 401 | `{ ok: false, error: "unauthenticated" }` | 未ログイン（切れた） |
| 404 | `{ ok: false, error: "not_found" }` | 店の番号の形が違う・無い店・載せていない店 |
| 409 | `{ ok: false, error: "conflict" }` | 同じ `request_id` で違う店（作らない） |
| 422 | `{ ok: false, error: "validation", reasons: ["blank" \| "too_long" \| "display", …] }` | 本文が空・長すぎ、名前の出し方の値が違う |
| 429 | `{ ok: false, error: "limited" }` | その日（日本時間）に書いて残っているクチコミが 10 件ある（消したクチコミは行ごと無いので数えない。消せば枠が戻る） |

- 応答に `Cache-Control` は付けない（画面の経路の action の既定のまま。値に個人の値は無い）。
- 画面は 200 を受けたらシートを閉じ、閉じ終えてから帯に「クチコミを投稿しました。」を出し、詳細の loader を1回読み直す（root は読み直さない。`isReviewSubmission`）。422 は欄の下に理由（`reasons` が `display` だけなら「投稿できませんでした。」）、ほかの失敗はシートの中に帯と同じ見た目で出す（S-04 の A。contracts/screens.md の 5）。送っている途中でシートを閉じていたら、結果はどれも帯に出す。失敗の値のときの知らせのキーは data-model.md の 5 のテーブル。

### 応答（`inline` なし）

- 400 を投げる（確かめる順の 3。何も書かない。JavaScript 無しの書く口は作らない。S-01 の B）。

## 2. `DELETE /izakaya_reviews/:id`（本人が消す。US5。FR-016）

### 受ける値

- パスの `:id`（`parseId` の形だけ）。
- 本文: `inline` だけ（`REVIEW_DESTROY_MAX_BYTES` = 1,024 バイトまで。お気に入りの `readInline` と同じ決まり）。クエリは `locale` だけ。

### 確かめる順

1. 方法が `DELETE` でなければ 404 を投げる（`POST` も 404。JavaScript が無いと消せない。C-022 と同じく、画面の中の確認を経ずに消さない）。
2. 本文の `inline` を読む。
3. `inline=1` が無ければ 400 を投げる（0 の決まり。何も消さない）。
4. ログイン: 未ログインなら 401 `{ ok: false, error: "unauthenticated" }`（ログインの画面へは移さない）。
5. 番号の形: 合わなければ `not_found`。
6. 消す（data-model.md の 3.3。行ごと消す。持ち主の条件は文の中）。

### 応答

| 状態 | 本文（`inline=1`） |
| --- | --- |
| 200 | `{ ok: true }`（行ごと消した） |
| 401 | `{ ok: false, error: "unauthenticated" }` |
| 404 | `{ ok: false, error: "not_found" }`（他人の・無い・もう消した。区別しない） |

- `inline` の無い要求は 400 を投げる（確かめる順の 3。値の応答ではない）。

- 画面は 200 を受けたら帯に「クチコミを削除しました。」を出し、節の見出しへフォーカスを移し（research.md R-09）、詳細の loader を1回読み直す。404 は帯に「このクチコミはすでにありません。」を出し、詳細の loader を1回読み直す（ほかのタブなどで消したクチコミを画面から外す。React Router は 4xx の後は既定で読み直さないので、詳細の `shouldRevalidate` が `isGoneActionResult` で真を返す。C2。research.md R-04）。

## 3. 詳細の loader（`GET /izakayas/:id`。US1・US3）

- 今の確かめ（`parseId`・載せている店でなければ 404）と値はそのまま。値に `reviews`（`ReviewListData`）と `viewer`（ログイン中だけ。`{ name }`）を足す（data-model.md の 4）。今の「旅程表を選んでいない」の Cookie の知らせ（`izakaya_plans_plan_required`）を詳細が読んで欄の下に出す道はやめる（JavaScript が無いときの枠をやめるため。4）。
- D1 の往復は今のまま: 店・タグ・クチコミの件数・クチコミの一覧の4文を1つの `batch()`、ログイン中だけ自分の旅程表の1文を並べて（`Promise.all`）。
- `shouldRevalidate`: 店の追加（`isAddItemSubmission`）の後は呼び直さない（今のまま）。クチコミの送信（`isReviewSubmission`）の後は呼び直す（既定のまま。送った結果が失敗の値〈`isFailedActionResult`〉なら root と同じく呼び直さない）。消す口（方法が `DELETE`）の 404 の値（`isGoneActionResult`）のときは呼び直す（C2）。書く口の 404・409・422・429 は呼び直さない（既定のまま）。
- root の `shouldRevalidate`: クチコミの送信の後は呼び直さない（`isReviewSubmission` を足す）。
- 画面のデータの URL（`/izakayas/<番号>.data`）の応答にも、FR-009 の値が無いこと（E2E で確かめる）。

## 4. 旅程表に足す口（`POST /izakaya_plans`。R17。変えない）

- 口そのもの（確かめる順・`inline=1` の値の応答・`inline` の無い要求の 303 と Cookie の知らせ・戻り先）は、今の F14・F15 のまま変えない（おぢのシートなどが使い、今の経路のテストと E2E〈`e2e/plan-add.spec.ts` の口へ直に送る確かめ〉もそのまま）。
- 詳細の画面からは、シートの中から `inline=1` で送るだけになる（S-01 の B。JavaScript が無いときのふつうのフォームの送信はやめる。C-037 の JavaScript が無いときの追加をやめる）。
- そのため、`inline` の無い要求の 303（店の詳細へ）は利用者の画面からは届かない。作った要求で旅程表を選ばずに送ったときの欄の下の知らせ（`alert:izakaya_plans_plan_required`。`FIELD_FLASH_KEYS`）は、詳細に欄が無いのでどこにも出ない（ヘッダーの下の知らせも `FIELD_FLASH_KEYS` は出さない）。ほかの失敗と成功の Cookie の知らせは、今どおりヘッダーの下に出る。

## 5. 画面からの呼び方

- **書く**: 書くシートのフォーム（`<form method="post" action="/izakaya_reviews?locale=<言語>">`）の `onSubmit` で、送る前に `validateReviewForm` を流し（通らなければ送らずに欄の下に理由、欄へフォーカス）、通れば `preventDefault()` して `FormData` に `inline=1` を足し、`useFetcher` で送る。送っている間は「投稿する」を `aria-disabled` にし、2回目は送らない。送り先の経路は先に読んでおく（`ActionRoutePreload`。`routes/izakaya-reviews`）。
  - `useFetcher` と書きかけ（本文・名前の出し方・`request_id`）はシートの外の `ReviewSection` が持つ（U2）。送っている途中でシートを閉じても送信は続く。
  - `request_id` は、本文も名前の出し方も前に送ったときと同じなら同じ値で送り直し、どちらかを変えたら作り直す（U6）。成功したら作り直す（research.md R-05）。
- **消す**: 自分のクチコミの「…」の中の「削除」（`DeleteButton` に操作 `review_destroy`）。画面の中の確認の「削除」で、`fetcher.Form method="delete"`（本文は `inline=1`）を送る。動き出すまで押せない。
- **旅程表追加**: 今の F15 の口（`POST /izakaya_plans`）のまま。シートの中から `useAddToPlanSubmit` で送る（contracts/screens.md の 3）。
