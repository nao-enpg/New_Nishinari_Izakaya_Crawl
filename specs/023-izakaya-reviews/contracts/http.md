# Contract: クチコミの口と詳細の loader（HTTP）

**Spec**: [../spec.md](../spec.md) | **Plan**: [../plan.md](../plan.md) | **Data model**: [../data-model.md](../data-model.md)

S-01〜S-04 がおすすめ（S-03 は A'、ほかは A）のときの形で書く。

## 0. 共通

- どちらの口も、画面の経路（loader・action・何も描かない部品）。loader はいつも 404 を投げる（F5 の `izakaya_plans` と同じ。GET で React Router の 400 の JSON を出さないため）。部品は null。
- 入口（`workers/handler.ts`）の CSRF の確かめ（`workers/csrf.ts`。`Origin` が要求のオリジンと同じか、無ければ `Sec-Fetch-Site: same-origin`）を先に通る。通らなければ 403（素の文字 `Forbidden`）で、ここまで届かない。
- 誰が書く・消すかは、セッションのユーザー（`userContext`）だけで決める。本文・クエリ・ヘッダーのユーザーの値（`user_id` など）は読まない（憲法 III）。
- 本文はフォーム（`application/x-www-form-urlencoded` か `multipart/form-data`）。決めた名前だけを読み、ほかの名前は捨てる（D-024 の考え）。申告された長さ（`Content-Length`）が上限を超える・数でないときは読まずに、値が無いのと同じ扱い。長さが無ければ読みながら上限で止める（今の `readLimitedBody`）。
- `inline=1`（JavaScript があるときの画面を移らない送信。F14 と同じ）があれば値（JSON）で返し、無ければ 303 と Cookie の知らせ（`flash`）で返す。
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

クエリは `locale` だけを読む（戻り先と言語）。

### 確かめる順

1. 方法が `POST` でなければ 404 を投げる（ログインの確かめより前。未ログインでも 404）。
2. 本文を1回だけ読む（上の名前だけ。上限を超える・読めない本文は、どの値も無いものとして扱う）。
3. 戻り先を決める: `izakaya_review[izakaya_id]` が `parseId` の形に合えば `/izakayas/<番号>?locale=<言語>`、合わなければ `/izakayas?locale=<言語>`（F15 の R-04 と同じ。店が載せているかは見ない）。
4. ログイン: `inline` で未ログインなら 401 `{ ok: false, error: "unauthenticated" }`（何も書かない）。`inline` でなければ `requireUser`（302 で `/login?locale=<言語>&return_to=<3 の戻り先>`。ログインの画面に「ログインが切れました」〈状態を変える要求なので F7 の決まり〉）。
5. 店の番号の形: 合わなければ `validation` ではなく `not_found`（無い店と同じ応答。あるかどうかを明かさない）。
6. `request_id` の形: 合わなければ `invalid`（JavaScript が無いときのフォームも loader の値を入れるので、ふつうは届かない）。
7. 本文と名前の出し方の検証（`validateReviewForm`）: 通らなければ `validation`（理由は `blank`・`too_long`・`display`）。
8. 書く（data-model.md の 3.2。1つの `batch()`）: 結果で分ける（下の応答）。

### 応答（`inline=1`）

| 状態 | 本文 | いつ |
| --- | --- | --- |
| 200 | `{ ok: true }` | 作った・同じ `request_id` の二重送信（1回目と同じ。数え直さない） |
| 400 | `{ ok: false, error: "invalid" }` | `request_id` の形が違う |
| 401 | `{ ok: false, error: "unauthenticated" }` | 未ログイン（切れた） |
| 404 | `{ ok: false, error: "not_found" }` | 店の番号の形が違う・無い店・載せていない店 |
| 409 | `{ ok: false, error: "conflict" }` | 同じ `request_id` で違う店か、消したクチコミ（作らない） |
| 422 | `{ ok: false, error: "validation", reasons: ["blank" \| "too_long" \| "display", …] }` | 本文が空・長すぎ、名前の出し方の値が違う |
| 429 | `{ ok: false, error: "limited" }` | その日（日本時間）に 10 件書いた（消したものも数える） |

- 応答に `Cache-Control` は付けない（画面の経路の action の既定のまま。値に個人の値は無い）。
- 画面は 200 を受けたらシートを閉じ、閉じ終えてから帯に「クチコミを投稿しました。」を出し、詳細の loader を1回読み直す（root は読み直さない。`isReviewSubmission`）。422 は欄の下に理由（`reasons` が `display` だけなら「投稿できませんでした。」）、ほかの失敗はシートの中に帯と同じ見た目で出す（S-04 の A。contracts/screens.md の 5）。送っている途中でシートを閉じていたら、結果はどれも帯に出す。失敗の値のときの知らせのキーは data-model.md の 5 のテーブル。

### 応答（`inline` なし。JavaScript が無いときのフォーム。S-01 の A）

| いつ | 応答 |
| --- | --- |
| 作った・二重送信 | 303 で `/izakayas/<番号>?locale=<言語>`、Cookie の知らせ `notice:izakaya_reviews_create_success`（ヘッダーの下に出す） |
| 本文が空・長すぎ（`reasons` に `blank` か `too_long` がある。`display` が重なっていても、こちらを先に出す） | 303 で同じ詳細、Cookie の知らせ `alert:izakaya_reviews_body_blank` か `alert:izakaya_reviews_body_too_long`（`FIELD_FLASH_KEYS` に足し、書くフォームの欄の下に出して欄に `autofocus`。F7 の店の追加と同じ形）。**入れた文字は残らない**（Cookie の知らせはキーだけを持つ） |
| 上限 | 303 で同じ詳細、`danger:izakaya_reviews_limited` |
| 形が違う（`request_id` の形が違う〈`invalid`〉と、名前の出し方の検証だけが通らない〈`reasons` が `display` だけ〉を含む）・無い店・載せていない店・食い違い | 303 で 3 の戻り先、`danger:izakaya_reviews_create_failure`（失敗の種類は分けない。I5） |
| 未ログイン | 302 で `/login`（上の 4） |

- 戻った詳細は、移った先なので URL に `#` は付けない（クチコミの節へは移らない。知らせはヘッダーの下）。
- JavaScript が無いときに本文が大きすぎる（本文全体が `REVIEW_FORM_MAX_BYTES` を超える）と、2 のとおりどの値も無いものとして扱うので、店の番号も無く、居酒屋一覧へ戻って「投稿できませんでした。」になる（U5。200 書記素の本文なら上限に届かないので、ふつうは起きない。JavaScript があるときは送る前に `too_long` で止まる）。

## 2. `DELETE /izakaya_reviews/:id`（本人が消す。US5。FR-016）

### 受ける値

- パスの `:id`（`parseId` の形だけ）。
- 本文: `inline` だけ（`REVIEW_DESTROY_MAX_BYTES` = 1,024 バイトまで。お気に入りの `readInline` と同じ決まり）。クエリは `locale` だけ。

### 確かめる順

1. 方法が `DELETE` でなければ 404 を投げる（`POST` も 404。JavaScript が無いと消せない。C-022 と同じく、画面の中の確認を経ずに消さない）。
2. 本文の `inline` を読む。
3. ログイン: `inline` で未ログインなら 401 `{ ok: false, error: "unauthenticated" }`。`inline` でなければ `requireUser`（戻り先は居酒屋一覧。どの店のクチコミかを明かさない）。
4. 番号の形: 合わなければ `not_found`。
5. 消す（data-model.md の 3.3。持ち主の条件は文の中）。

### 応答

| 状態 | 本文（`inline=1`） | `inline` なし |
| --- | --- | --- |
| 200 | `{ ok: true }` | 303 で `/izakayas?locale=<言語>`、`success:izakaya_reviews_destroy_success` |
| 401 | `{ ok: false, error: "unauthenticated" }` | （302 で `/login`） |
| 404 | `{ ok: false, error: "not_found" }`（他人の・無い・もう消した。区別しない） | 404 を投げる（エラーページ） |

- 画面は 200 を受けたら帯に「クチコミを削除しました。」を出し、節の見出しへフォーカスを移し（research.md R-09）、詳細の loader を1回読み直す。404 は帯に「このクチコミはすでにありません。」を出し、詳細の loader を1回読み直す（ほかのタブなどで消したクチコミを画面から外す。React Router は 4xx の後は既定で読み直さないので、詳細の `shouldRevalidate` が `isGoneActionResult` で真を返す。C2。research.md R-04）。

## 3. 詳細の loader（`GET /izakayas/:id`。US1・US3）

- 今の確かめ（`parseId`・載せている店でなければ 404）と値はそのまま。値に `reviews`（`ReviewListData`）と `viewer`（ログイン中だけ。`{ name, requestId }`）を足す（data-model.md の 4）。
- D1 の往復は今のまま: 店・タグ・クチコミの件数・クチコミの一覧の4文を1つの `batch()`、ログイン中だけ自分の旅程表の1文を並べて（`Promise.all`）。
- `shouldRevalidate`: 店の追加（`isAddItemSubmission`）の後は呼び直さない（今のまま）。クチコミの送信（`isReviewSubmission`）の後は呼び直す（既定のまま。送った結果が失敗の値〈`isFailedActionResult`〉なら root と同じく呼び直さない）。消す口（方法が `DELETE`）の 404 の値（`isGoneActionResult`）のときは呼び直す（C2）。書く口の 404・409・422・429 は呼び直さない（既定のまま）。
- root の `shouldRevalidate`: クチコミの送信の後は呼び直さない（`isReviewSubmission` を足す）。
- 画面のデータの URL（`/izakayas/<番号>.data`）の応答にも、FR-009 の値が無いこと（E2E で確かめる）。

## 4. 画面からの呼び方

- **書く（JavaScript あり）**: 書くシートのフォーム（`<form method="post" action="/izakaya_reviews?locale=<言語>">`）の `onSubmit` で、送る前に `validateReviewForm` を流し（通らなければ送らずに欄の下に理由、欄へフォーカス）、通れば `preventDefault()` して `FormData` に `inline=1` を足し、`useFetcher` で送る。送っている間は「投稿する」を `aria-disabled` にし、2回目は送らない。送り先の経路は先に読んでおく（`ActionRoutePreload`。`routes/izakaya-reviews`）。
  - `useFetcher` と書きかけ（本文・名前の出し方・`request_id`）はシートの外の `ReviewSection` が持つ（U2）。送っている途中でシートを閉じても送信は続く。
  - `request_id` は、本文も名前の出し方も前に送ったときと同じなら同じ値で送り直し、どちらかを変えたら作り直す（U6）。成功したら作り直す（research.md R-05）。
- **書く（JavaScript なし。S-01 の A）**: 節の下の書くフォームから、ふつうのフォームの送信（同じ送り先、`inline` なし。`request_id` は loader の値）。
- **消す**: 自分のクチコミの「…」の中の「削除」（`DeleteButton` に操作 `review_destroy`）。画面の中の確認の「削除」で、`fetcher.Form method="delete"`（本文は `inline=1`）を送る。動き出すまで押せない。
- **旅程表追加**: 今の F15 の口（`POST /izakaya_plans`）のまま。シートの中から `useAddToPlanSubmit` で送る（contracts/screens.md の 3）。
