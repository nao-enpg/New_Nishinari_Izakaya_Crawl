# Contract: 相談の口（HTTP）

**Spec**: [../spec.md](../spec.md) | **Plan**: [../plan.md](../plan.md)

どちらの口も、画面を持たない経路（resource route。`app/routes/oji-*.ts` に `loader` と `action` だけを置き、既定の部品を書き出さない）。`loader` は 404 を投げる（F5 の口と同じ）。応答は `Response.json()` で返す（投げない）。入口（`workers/app.ts`）の CSRF の確かめ（同じオリジン）とセッションの仕組みをそのまま通る。

F5 の並べ替え（`useFetcher` と `runServerAction`）と作りを変える理由は plan の Complexity Tracking。シートは `fetch` で呼び、root の `loader` を呼び直さない。

共通:

- 方法: `POST` だけ。ほかは 404（ログインの確かめより前）。
- 本文: `Content-Type: application/json`。1,024 バイトまで（`readLimitedBody`）。
- ログイン: `userContext` が null なら 401（Gemini を呼ばない）。相談の途中でも同じ（シートはログインの案内に替える）。
- 誰の相談かは、セッションのユーザーの番号だけで決める。本文・クエリ・ヘッダーにユーザーの値を受けない（FR-017b）。
- 相談の番号は本文で受け、URL のパスに載せない（要求のログの `path` と Cloudflare が付ける URL に残さない。R-10）。
- ログは research.md R-10 の1行（`type: "oji"`）と、ふつうの要求の1行だけ。
- 応答に `Cache-Control: no-store`。
- 1つの要求で呼ぶ Gemini は多くて1回（R-02）。

## 1. 応答の状態の一覧（両方の口で共通）

| 状態 | `error` | 相談の状態の変わり方 | シートの表示 |
| --- | --- | --- | --- |
| 200 | 無し（`ok: true`） | 1問目・次の質問・おすすめ（下の 2・3） | 質問・おすすめ |
| 400 | `invalid` | 変えない（本文が読めない・JSON でない・形が違う〈zod の `strict`〉・長すぎる） | 失敗（もう一度相談できる） |
| 400 | `rejected` | `in_progress` → `rejected`（選択肢の数以上の `choice`。FR-017a） | 失敗（もう一度相談できる） |
| 401 | `unauthenticated` | 変えない | ログインの案内（戻り先は今の画面） |
| 404 | `not_found` | 変えない（その人の進行中の相談が無い。ほかの人の相談も 404） | 失敗（もう一度相談できる） |
| 409 | `conflict` | 変えない（二重送信・答え済み・`turn` が違う・すでに終わった相談）。Gemini を呼んだ後に記録できなかった（ほかの要求が相談を終えた）ときは、状態を変えずに、使った Gemini の回数とトークンだけを足す（data-model.md の 3.6a） | 失敗（もう一度相談できる。シートは送っている間ボタンを止めるので、ふつうは届かない） |
| 429 | `limited` | 新しい行を作らないか `limited` の行（下の 2） | 上限（その人／サイト）といつからまた使えるか |
| 500 | `server` | 変えない（相談の行を作る前・答えを記録する前）か、`in_progress` → `failed`（行を作った・答えを記録した後。使った Gemini の回数とトークンも足す。data-model.md の 3.6a）。この後始末も失敗したら変えない | 失敗（もう一度相談できる） |
| 502 | `failed` | `in_progress` → `failed` | 失敗（もう一度相談できる） |
| 503 | `resting` | `in_progress` → `failed`（Gemini の 429・キーが無い） | おぢは休み |
| 503 | `no_izakayas` | 行を作らない（相談を始めるときに、載せている店が0件。Gemini を呼ばない。spec の Edge Cases） | 今はすすめられる店が無い（もう一度相談するは出さない） |
| 504 | `timeout` | `in_progress` → `failed` | 時間切れ（もう一度相談できる） |

- 500 は、経路が D1 の失敗を捕まえて返す（F5 の並べ替えと同じく `buildDetaillessErrorLog` の1行。D1 のエラーの文は出さない）。
- 429 の本文: `{ ok: false, error: "limited", scope: "user" | "site", retryAt: "<ISO 8601>" }`。

## 2. `POST /oji/consultations`（相談を始める）

要求の本文:

```json
{ "requestId": "<UUID>", "locale": "ja" }
```

- `requestId`: UUID の形だけ。シートを開いたとき（と「もう一度相談する」を押したとき）に1回作り、その相談の間は同じ値を使う（data-model.md の 5）。`locale`: `ja` か `en`。

成功（200）: `{ ok: true, consultationId, turn: 1, greeting, question, choices: string[] }`

同じ `requestId` の2回目（二重送信。数え直さない、Gemini を呼ばない）:

| 1回目の行 | 応答 |
| --- | --- |
| `in_progress` で1問目があり、まだ答えていない | 200 でその1問目 |
| `in_progress` で1問目がまだ無い・答え済み | 409 `conflict` |
| `limited` | 429 `limited`（今の時刻で `scope` と `retryAt` を出し直す） |
| `failed`・`rejected` | 502 `failed` |
| `recommended` | 409 `conflict` |
| 無い（その日の `limited` の行がすでにあって、新しい行を作らなかった） | 429 `limited` |

- 上限に当たった要求は、その人のその日の `limited` の行が無ければ1行作り、あれば作らない（data-model.md の 3.1）。どちらも 429。
- 回数の文より前に、載せている店が1つでもあるかを読む（data-model.md の 3.1）。0件なら行を作らず、Gemini を呼ばずに 503 `no_izakayas`（数えない）。

## 3. `POST /oji/answers`（答える）

要求の本文:

```json
{ "consultationId": 12, "turn": 1, "choice": 0 }
```

- `consultationId`: 1〜999,999,999 の整数。`turn`: 1〜3 の整数。`choice`: 0〜4 の整数。ほかの項目は断る（`invalid`）。

成功（200）:

| 答えた問 | 本文 |
| --- | --- |
| 1・2 | `{ ok: true, kind: "question", turn: 2 か 3, question, choices }` |
| 3 | `{ ok: true, kind: "recommended", intro, izakayas: [{ id, name, reason }], plans: [{ id, name }] }` |

- 次が質問かおすすめかは、答えた問の番号だけで決まる（R-02。1・2問目の後は次の質問、3問目の後はおすすめ）。
- `izakayas` は1〜3店。載っている店に絞ったもの（FR-006）。店名は D1 の今の店名。1店も残らなければ 502 `failed`。
- `plans` は、その人の旅程表の番号と名前（F5 の `ownPlanOptionsStatement` と同じ文。新しい順。0 件もある）。「旅程表に追加」の選び先（下の 4）。

## 4. 画面からの呼び方

- シートの部品が `fetch`（同じオリジン、`credentials: "same-origin"`、`AbortSignal.timeout(15000)`）で呼ぶ。15 秒で届かなければ通信の失敗（`network`）としてシートで知らせる（Gemini の 8 秒の打ち切りと D1 の時間を足しても届くはずの長さ）。
- 送っている間は選択肢と「もう一度相談する」を押せなくする（二重送信をシートでも止める）。
- 通信の失敗（`fetch` が投げた・JSON でない応答）は `network`、上の表の状態はその `error` として扱う。
- 「詳細を見る」は、シートを閉じて `/izakayas/:id`（今の言語のまま）へ移る。
- 「旅程表に追加」は、F5 の口（`POST /izakaya_plans?locale=<言語>`。本文の名前は `izakaya_plan[plan_id]` と `izakaya_plan[izakaya_id]`）へのふつうのフォームの送信（`AddToPlanForm` と同じ形）:
  - 成功: F5 のとおり、その旅程表の詳細へ 303 で移り、F5 の知らせが出る（シートは画面の移動で閉じる）。
  - 旅程表を選んでいない: 送らずに欄の下に理由を出す（F7 と同じ）。
  - 旅程表が 0 件（`plans` が空）: 選ぶ欄の代わりに、旅程表を作る画面（`/plans/new`）への案内を出す。
  - ログインが切れていた: F5 の口が F3 の決まりでログインの画面へ移す（戻り先は F5 のとおり居酒屋一覧）。
