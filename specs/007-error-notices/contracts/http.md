# Contract: HTTP の応答（F7）

F3〜F5 の contracts（`specs/003-auth-mypage/contracts/http.md`・`specs/004-izakaya/contracts/http.md`・`specs/005-plans/contracts/http.md`）に足すものと、変えるものだけを書く。経路・方法・読む項目・CSRF の確かめ・持ち主の確かめは変えない。状態コードと Set-Cookie は、spec の FR-012 の例外（Q5）として、1 の Set-Cookie と 2 の 401 だけを変える。値の形は [data-model.md](../data-model.md) の 7。

## 1. 要ログインの誘導（F3 の「要ログインの誘導」。R-04）

| 項目 | F3〜F5 | F7 |
| --- | --- | --- |
| GET・HEAD で未ログイン | 302 `/login?locale=<言語>&return_to=<戻り先>` | 変えない（Cookie のフラッシュは付けない） |
| POST・PATCH・PUT・DELETE で未ログイン（`inline` でない） | 302（同じ） | 302（同じ）に `Set-Cookie: flash=alert:session_expired; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60` を足す |
| 名前の更新で行が無い（`!updated`） | 302（同じ） | 上と同じく `session_expired` を足す |

- 戻り先（`return_to`）の決め方は変えない。ログインの画面は、Cookie のフラッシュをヘッダーの下に出す（F1 のフラッシュの決まりのまま）。
- 対象の経路: `POST /profile`（inline でない）・`POST /favorites`・`POST|DELETE /favorites/:id`（inline でない）・`POST /plans`・`PATCH|PUT|POST|DELETE /plans/:id`・`POST /izakaya_plans`・`DELETE /izakaya_plans/:id`。

## 2. 画面を移らない操作の未ログイン（R-05）

| 経路 | F3〜F5 | F7 |
| --- | --- | --- |
| `POST /favorites`（`inline=1`） | 302（`/login`） | **401** `{ "favoriteId": null, "error": "unauthenticated" }` |
| `POST|DELETE /favorites/:id`（`inline=1`） | 302（`/login`） | **401** `{ "favoriteId": null, "error": "unauthenticated" }` |
| `POST|PATCH|PUT /profile`（`inline=1`） | 302（`/login`） | **401** `{ "error": "unauthenticated" }` |
| `POST|PATCH|PUT /profile`（`inline=1`）で行が無い（`!updated`） | 302（`/login`） | **401** `{ "error": "unauthenticated" }` |
| `PATCH /izakaya_plans/:id/reorder` | 401 `{ ok: false, error: "unauthenticated" }` | 変えない |

- 確かめの順（お気に入り・名前）: 方法（受けない方法は 404。今のまま最初）→ **本文**（上限は今のまま。お気に入り 1,024 バイト、名前 8,192 バイト。上限を超える・読めない本文は `inline` なし）→ **ログイン** → 番号（お気に入り）→ 書く。今は「方法 → ログイン → 番号 → 本文」。
- 読む項目は今のまま（お気に入りは `inline` だけ、名前は `user[name]` と `inline` だけ）。未ログインのときは `inline` だけを使い、名前の値は使わずに捨てる。
- 本文が上限を超える未ログインの要求は、`inline` なしとして 302（今の扱いと同じ向き）。
- お気に入りは、番号の形が合わなくても、未ログインなら 401（番号の確かめより前）。店があるかを明かさない。

## 3. 名前の更新の 422（R-06）

| 項目 | F3 | F7 |
| --- | --- | --- |
| 本文 | `{ "error": "invalid_name", "name": "<入れた値>" }` | `{ "error": "invalid_name", "reason": "blank" \| "too_long", "name": "<入れた値>" }` |
| ふつうの POST のときの `flashContext`（`danger`・`profiles_update_danger`） | 入れる | 入れない（欄の下の理由に替わる。Q2） |

- `reason` は `validateNameUpdate` の値そのまま。本文が読めない・大きすぎて名前が無い（`name` が `null`）ときは `"reason": "blank"`、`"name": ""`（ふつうのブラウザの操作では起きない）。入れた値（`name`）は今どおり、この応答の画面のフォームにだけ使う（ログに出さない。FR-011）。

## 4. 店の追加の 303（R-08、S-02）

| 失敗 | F5 | F7 |
| --- | --- | --- |
| 旅程表が空（`izakaya_plan[plan_id]` が空・無い） | 303 `/izakayas?locale=<言語>`、`flash=alert:izakaya_plans_create_failure` | 303（同じ）、`flash=alert:izakaya_plans_plan_required`（S-02 の A。一覧の画面が欄の下に出す） |
| 番号の形が合わない（旅程表・店） | 同上 | 303（同じ）、`flash=danger:izakaya_plans_create_failure`（S-03 の A で種類だけ替える） |
| 無い・他人の旅程表、無い・載せていない店 | 同上 | 同上（区別しない。FR-004） |

- 本文が 1,024 バイトを超える（申告された長さが超える・数でない、または読みながら超えた）・フォームとして読めないときは、本文を読まず、旅程表の欄が無いのと同じ扱いで、旅程表が空と同じ 303 と `flash=alert:izakaya_plans_plan_required`（`readAddItemForm` が値を `null` にし、`parseAddItem` が `plan_required` にする。ふつうのブラウザの操作では起きない。T056 のレビューでコードを確かめて足した）。
- お気に入りの `inline` でない 303 で見つからないとき（`favorite.tsx`）の `flash=alert:favorites_not_found` も、S-03 の A で `flash=danger:favorites_not_found` にする（種類だけ）。
- `Cookie` の `flash` の値の形（`<種類>:<キー>`）と読み方（許したキーだけ）は F1 のまま。`izakaya_plans_plan_required` を許すキーに足す。

## 5. ほかの経路

- 404・403（CSRF）・409・400・500 の応答は変えない。500 のエラーページは今のキーのまま、文案だけを帯のサーバーの文と同じ形に合わせる（[screens.md](screens.md) の 6。文言は関門2）。
- ログの行（`workers/request-log`）の項目は変えない（FR-011）。
- `clientAction` が作る `{ ok: false, error: "network" | "server" }` などの値は、サーバーの応答ではない（ブラウザの中だけ）。
- フラッシュの middleware は、1 の Set-Cookie を消さない（応答に flash の Set-Cookie があれば消す Cookie を足さない、今の決まり）。ふつうの POST と `.data` の要求の両方で経路のテストに置く。
