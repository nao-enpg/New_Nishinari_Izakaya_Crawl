# Contract: 相談の口（HTTP。F11 で変える・足すところ）

**Spec**: [../spec.md](../spec.md) | **Plan**: [../plan.md](../plan.md) | 元の約束: `specs/010-oji-consult/contracts/http.md`（ここに書かないところはそのまま）

F10 の共通の決まり（POST だけ、JSON の本文 1,024 バイトまで、`userContext` で 401、ユーザーの値を受けない、相談の番号は本文、`Cache-Control: no-store`、1つの要求で Gemini は多くて1回、`type: "oji"` のログの1行）は、足す2つの口にもそのまま当てはまる（FR-018）。状態の一覧（F10 の 1）も同じで、下に足すものだけを書く。

## 1. `POST /oji/consultations`（相談を始める。変えるところ）

- 要求の本文は変えない。回数の数え方も変えない（きまぐれは、ここで数えた1回だけ。FR-021）。
- 成功（200）: F10 の形のまま。`choices` には、おまかせの問ならサーバーが足したおまかせの文が最後に入る（画面は特別な扱いをしない。答えは番号で送る）。

## 2. `POST /oji/answers`（答える。変えるところ）

- 要求の本文は変えない。答えの照らし合わせは、記録した選択肢（おまかせを含む）の数で行う（F10 のまま）。
- 成功（200）に `reaction` を足す:

| 答えた問 | 本文 |
| --- | --- |
| 1・2 | `{ ok: true, kind: "question", turn: 2 か 3, reaction: string \| null, question, choices }` |
| 3 | `{ ok: true, kind: "recommended", reaction: string \| null, intro, izakayas: [{ id, name, reason }], plans: [{ id, name }], othersLeft: 2 }` |

- きまぐれにした相談（`kind = 'pick'`）への答えは 409 `conflict`。

## 3. `POST /oji/pick`（おぢのきまぐれ。新しい。FR-019）

要求の本文: `{ "consultationId": 12 }`（1〜999,999,999 の整数。ほかの項目は `invalid`）

| 場合 | 応答 |
| --- | --- |
| その人の進行中のふつうの相談で、1問目に答える前 | Gemini（`recommend`・`pick`）→ 200 `{ ok: true, kind: "recommended", reaction: null, intro, izakayas: [{ id, name, reason }]（1店）, plans, othersLeft: 2 }`。相談は `recommended` |
| 相談が無い・ほかの人の相談 | 404 `not_found` |
| 二重送信・1問目に答えた後・終わった相談 | 409 `conflict`（Gemini を呼ばない） |
| Gemini の失敗・時間切れ・休み・検査に合わない | F10 と同じ 502・504・503（相談は `failed`） |

- 回数に数えない（FR-021）。日の上限に当たっていても、始めた相談なら使える（始めるときに数えたため）。
- ログの `step` は `pick`。

## 4. `POST /oji/others`（ほかの店も。新しい。FR-020・FR-021・S-01）

要求の本文: `{ "consultationId": 12, "round": 1 }`（`round` は 1 か 2。ほかは `invalid`）

| 場合 | 応答 |
| --- | --- |
| その人の `recommended` の相談で、`round` がまだ使っていない次の回 | Gemini（`recommend`・ふつうの相談は `others`、きまぐれの相談は `pick`）→ 200 `{ ok: true, kind: "recommended", round, intro, izakayas: [...], othersLeft }`（ふつうは1〜3店、きまぐれは1店） |
| 同上で、Gemini が 0 店を返した（ふつうの相談だけ）。または、重なった回が同じ店を先に記録して、記録できた店が 0 になった（きまぐれの相談でも。data-model.md の 3.5） | 200 `{ ok: true, kind: "none", round, intro, othersLeft }` |
| 残りの店（載せている店 − すすめた店）が 0 | 200 `{ ok: true, kind: "exhausted", othersLeft }`（Gemini を呼ばない。回を使わない） |
| 相談が無い・ほかの人の相談 | 404 `not_found` |
| `recommended` でない相談・二重送信・すでに使った回・前の回を飛ばした回 | 409 `conflict`（Gemini を呼ばない） |
| Gemini の失敗・時間切れ・休み・検査に合わない | 502・504・503。本文は F10 の失敗の形に `othersLeft` を足す。相談は `recommended` のまま、回は使ったものとして数える（research.md R-11） |
| ログインしていない | 401 `login_required`（F10 と同じ） |

- 確かめの順は、本文 → ログイン → 相談の持ち主（404）→ 状態と回（409）→ 残りの店（`exhausted`）→ 持ち分（data-model.md の 3.4）。`exhausted` は、持ち主と状態と回を確かめた後にだけ返す。
- `othersLeft` は `2 − others_count`。0 になったら画面はボタンを出さない。3回目はここに届いても 400（`round` が 1〜2 でない）か 409。409 の本文にも、読めたときは `othersLeft` を入れる。
- 画面は次に送る `round` を `3 − othersLeft` で決める（失敗の後も、応答の `othersLeft` に合わせる）。409 を受けたら、その本文の `othersLeft` に合わせてボタンを直し、前のおすすめは残す。時間切れで応答が無いときは、回を1つ使ったものとして `othersLeft` を1減らす（送り直しが 409 になるのを避ける）。
- 回数に数えない（FR-021）。
- ログの `step` は `others`、`result` に `none`・`exhausted` を足す。
- `intro` と `izakayas[].reason` は検査を通ったおぢの文。`izakayas[].name` は D1 の今の店名。

## 5. 画面からの呼び方

- F10 の 4 のまま（`fetch`、15 秒、送っている間はボタンを押せなくする）。
- `/oji/pick` と `/oji/others` も同じ `postJson` で呼ぶ。`/oji/others` の失敗は、シート全体の失敗にせず、前のおすすめの下に知らせる（contracts/screens.md）。
