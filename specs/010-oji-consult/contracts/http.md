# Contract: 相談の口（HTTP）

**Spec**: [../spec.md](../spec.md) | **Plan**: [../plan.md](../plan.md)

どちらの口も、画面を描かない経路（F5 の並べ替えと同じ）。入口（`workers/app.ts`）の CSRF の確かめ（同じオリジン）とセッションの仕組みをそのまま通る。応答は JSON（`data()` で返し、投げない）。`loader` は、いつも 404。

共通:

- 方法: `POST` だけ。ほかは 404（ログインの確かめより前）。
- ログイン: `userContext` が null なら 401 `{ ok: false, error: "unauthenticated" }`（Gemini を呼ばない）。
- 本文: `Content-Type: application/json`。1,024 バイトまで（`readLimitedBody`）。超える・JSON でない・形が違う（zod の `strict`）なら 400 `{ ok: false, error: "invalid" }`。
- 誰の相談かは、セッションのユーザーの番号だけで決める。本文・クエリ・ヘッダーにユーザーの値を受けない（FR-017b）。
- ログは research.md R-10 の項目だけ。
- 応答に `Cache-Control: no-store`。

## 1. `POST /oji/consultations`（相談を始める）

要求の本文:

```json
{ "requestId": "<UUID>", "locale": "ja" }
```

- `requestId`: UUID の形だけ。`locale`: `ja` か `en`。

応答:

| 状態 | 本文 | いつ |
| --- | --- | --- |
| 200 | `{ ok: true, consultationId, turn: 1, greeting, question, choices: string[] }` | 1問目ができた |
| 200 | 二重送信: 1回目の相談が 1問目まで進んでいればその1問目。まだなら 409 | 同じ `requestId` の2回目 |
| 401 | `unauthenticated` | ログインしていない |
| 400 | `invalid` | 本文が合わない |
| 409 | `conflict` | 二重送信で、1回目がまだ終わっていない・すでに先へ進んだ |
| 429 | `{ ok: false, error: "limited", scope: "user" \| "site", retryAt: "<ISO 8601>" }` | 1人20回・サイト500回の上限（Gemini を呼ばない） |
| 503 | `resting` | Gemini の 429・キーが無い |
| 504 | `timeout` | 時間切れ |
| 502 | `failed` | Gemini の失敗・形の崩れ・検査に合わない |

## 2. `POST /oji/consultations/:id/answers`（答える）

- `:id` は `^[1-9][0-9]{0,8}$` だけ（ほかは 404）。

要求の本文:

```json
{ "turn": 1, "choice": 0 }
```

- `turn`: 1〜3 の整数。`choice`: 0〜4 の整数。ほかの項目は断る。

応答:

| 状態 | 本文 | いつ |
| --- | --- | --- |
| 200 | `{ ok: true, kind: "question", turn, question, choices }` | 次の質問ができた |
| 200 | `{ ok: true, kind: "recommended", intro, izakayas: [{ id, name, reason }] }` | おすすめができた（1〜3店。店名は D1 の今の店名） |
| 401 | `unauthenticated` | ログインしていない |
| 404 | `not_found` | その人の進行中の相談が無い（ほかの人の相談の番号も 404） |
| 409 | `conflict` | `turn` が最後の質問と違う・答え済み（二重送信） |
| 400 | `invalid` | 本文が合わない。`choice` が出した選択肢の数以上なら、相談を `rejected` にする（FR-017a） |
| 503・504・502 | `resting`・`timeout`・`failed` | 1 と同じ。相談は `failed` |

- 次の質問かおすすめかは、サーバーが決める（R-02）: 1つ目の答えの後は質問、2つ目の後は Gemini の判断（質問か十分か）、3つ目の後はおすすめ。
- おすすめの店の番号は、載っている店に絞ったもの（FR-006）。1店も残らなければ `failed`。

## 3. 画面からの呼び方

- シートの部品が `fetch`（同じオリジン、`credentials: "same-origin"`）で呼ぶ。`useFetcher` は使わない（root の loader を呼び直さないため。シートを開いたままで、ほかの画面の状態を変えない）。
- 通信の失敗は `{ error: "network" }` としてシートで知らせる。
- 「旅程表に追加」は F5 の口（`/izakaya_plans`）をそのまま使う（この契約に含めない）。
