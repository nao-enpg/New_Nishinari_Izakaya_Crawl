# Contract: HTTP（F24 居酒屋のチェックインと来店回数）

spec: [../spec.md](../spec.md)、data-model: [../data-model.md](../data-model.md)、research: [../research.md](../research.md) の R-03・R-04・R-06・R-07・R-09

## 0. 共通

- 状態を変える口は、入口（`workers/handler.ts` → `workers/csrf.ts`）の CSRF の確かめを先に通る。よそのオリジンからは 403 で、口まで届かない（今のまま）。
- 応答に、現在地の座標・距離・チェックインの番号・作った日時（時刻まで）・ユーザーの番号・ほかの人の値を入れない（FR-004・FR-018）。
- ログの項目を足さない。店の番号とユーザーの組・日付を、ログにも例外の文にも出さない（FR-022。値は `bind` で渡す）。D1 の失敗（例外）は捕まえずに投げる（F1 の 500 のエラーページ。`clientAction` がサーバーの失敗の値にする）。
- 店の番号は URL に入れず、本文で受ける（要求の URL を記録する Workers Logs に、どの店にいたかを残さない。FR-004。research.md R-03）。

## 1. `POST /izakaya_checkins`（チェックインする。US1・US3。FR-003〜FR-008・FR-014）

画面の経路（`app/routes/izakaya-checkins.tsx`）。loader はいつも 404 を投げ、部品は null。

### 受ける値

| 所 | 名前 | 中身 |
| --- | --- | --- |
| クエリ | `locale` | 言語（今の決まり。帯の文の言語に使うだけ） |
| 本文（フォーム。1,024 バイトまで） | `izakaya_id` | 店の番号（`^[1-9][0-9]{0,8}$` だけ。`parseId`） |
| 本文 | `inline` | `1` のときだけ受ける（JavaScript があるときの送信） |

ほかの名前（`user_id`・`lat`・`lng`・`visit_day` など）は読まない（憲法 III・D-024）。本文が上限を超える・読めないときは、どの値も無いものとして扱う。

### 確かめる順

1. 方法が POST でなければ 404 を投げる（ログインの確かめより前。未ログインでも 404）。
2. 本文を1回だけ読む（決めた2つの名前だけ。`readCheckinRequest`）。
3. `inline=1` が無ければ 400 を投げる（ログインの確かめより前。何も書かない・ログインの画面へ移さない。JavaScript 無しの口は作らない。FR-008）。
4. 未ログイン（切れた）は 401 の値 `{ ok: false, error: "unauthenticated" }`（ログインの画面へ移さない）。
5. 店の番号の形が合わなければ 404 の値 `{ ok: false, error: "not_found" }`（無い店と同じ応答）。
6. チェックインする（`createCheckin`。data-model.md の 3.2。1つの `batch()`）。今の時刻は経路が1回だけ取る。

### 応答（`inline=1`）

| 結果 | 状態 | 本文 |
| --- | --- | --- |
| 作った（`created`） | 200 | `{ ok: true, status: "created", visits: { count, lastDay } }` |
| その日もう済み（`already`） | 200 | `{ ok: true, status: "already", visits: { count, lastDay } }` |
| 未ログイン | 401 | `{ ok: false, error: "unauthenticated" }` |
| 店が無い・載せていない・番号の形が違う（`not_found`） | 404 | `{ ok: false, error: "not_found" }` |
| 店の座標が無い・期限切れ（`no_location`） | 409 | `{ ok: false, error: "no_location" }` |
| その日の上限（`limited`） | 429 | `{ ok: false, error: "limited" }` |

- `visits.count` と `visits.lastDay` は、書いた後のその人のその店の値（data-model.md の 3.2 の4文目）。
- 応答に `Set-Cookie`（flash）を使わない。303 も返さない。

### 応答（`inline` なし）

400 を投げる（F1 のエラーページ）。

## 2. 詳細の loader（`GET /izakayas/:id`。US1・US2・US3）

- 今の値に `checkin: CheckinDetail | null` を足す（data-model.md の 4.1）。ログインしていなければ `null`。
- `checkin.location` は有効な座標か `null`。`checkin.visits` は本人の値だけ。
- D1 の往復は今のまま（店の文に座標の列を足し、ログイン中だけ回数の1文を同じ `batch()` に足す）。

## 3. 一覧の loader（`GET /izakayas`。US2）

- 今の値に `visitCounts: Record<number, number>` を足す（data-model.md の 4.2）。ログインしていなければ `{}` で、文を流さない。
- D1 の往復は今のまま（同じ `batch()` に1文）。

## 4. マイページの loader（`GET /profile`。US2）

- 今の値に `visitCounts: Record<number, number>` を足す（data-model.md の 4.3）。今の1文を `batch()` にして回数の1文を足す（往復は1回のまま）。

## 5. 画面からの呼び方

- 詳細の `CheckinButton` が `useFetcher` で `fetcher.submit({ izakaya_id, inline: "1" }, { method: "post", action: "/izakaya_checkins?locale=<言語>" })`。送る前の判定（現在地と 100m）は research.md R-01。
- `clientAction` は `runServerAction`（通信・サーバーの失敗を `{ ok: false, error: "network" | "server" }` の値にする。F7）。
- 詳細の `shouldRevalidate` は、チェックインの送信（`isCheckinSubmission`）の後は呼び直さない（回数は応答で替える。research.md R-06）。root の `shouldRevalidate` も、チェックインの送信の後は読み直さない。
- 動き出す前に押せないので、先読み（`ActionRoutePreload`）を詳細に置き、通信が切れた後の最初の押しでもエラーページにしない（F7 の R-03。お気に入りと同じ）。
