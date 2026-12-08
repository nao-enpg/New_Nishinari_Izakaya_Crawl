# Contract: HTTP（F5）

F5 が足す経路。入口の順序・CSRF（他のオリジンの GET・HEAD 以外は 403）・要ログインの誘導は F3 のまま（`specs/003-auth-mypage/contracts/http.md`、architecture.md 3・7・13 節）。入口の 0 番（`lat`・`lng` を外す）は F4 のまま。経路はどれも `caseSensitive`。番号は数字だけの形（`^[1-9][0-9]{0,8}$`。S-10）。合わない番号は、どの行にも当たらない番号と同じ扱い。

`<言語>` は要求の `?locale=`（無ければ `ja`。D-023）。移り先は言語を保つ（D-008・FR-026）。

## 経路

| ID | 方法 | URL | 要ログイン | 応答 |
| --- | --- | --- | --- | --- |
| R10 | GET | `/plans` | いいえ | 200 の一覧（読むクエリは `locale` だけ） |
| R12 | POST | `/plans` | はい | 下の「作成」 |
| — | ほかの方法 | `/plans` | — | 404（action が投げる。ログインの確かめより前） |
| R11 | GET | `/plans/new` | はい | 200 の作成の画面。未ログインは 302 `/login?locale=<言語>&return_to=/plans/new?locale=<言語>`（F3 の `requireUser`） |
| R13 | GET | `/plans/:id` | いいえ | 200 の詳細。無い番号は 404 のエラーページ（表示中の言語。C-013）。**非公開で持ち主でない**（未ログインを含む）は 302 `/plans?locale=<言語>` と Cookie の知らせ（`alert`・`plans_public_false`。S-07・D-004） |
| R14 | GET | `/plans/:id/edit` | はい | 200 の編集の画面（持ち主だけ）。持ち主でない・無い番号は 404。未ログインは `/login` へ（戻り先はこの URL） |
| R15 | PATCH・PUT・POST | `/plans/:id` | はい | 下の「更新」 |
| R16 | DELETE | `/plans/:id` | はい | 下の「削除」 |
| — | ほかの方法 | `/plans/:id` | — | 404 |
| R17 | POST | `/izakaya_plans` | はい | 下の「店の追加」 |
| R18 | DELETE・POST | `/izakaya_plans/:id` | はい | 下の「店を外す」 |
| R19 | PATCH | `/izakaya_plans/:id/reorder` | はい | 下の「並べ替え」 |
| — | GET・HEAD・ほかの方法 | `/izakaya_plans`・`/izakaya_plans/:id`・`/izakaya_plans/:id/reorder` | — | 404（画面の経路。loader がいつも 404 を投げ、受けない方法は action が 404。F4 の `/favorites` と同じ。research.md R-01） |

- ログイン中の応答は F3 のとおり `Cache-Control: private, no-store`。
- 画面のデータの URL（`/plans.data` など）は React Router のまま。

## 作成（`POST /plans?locale=<言語>`）

1. 未ログイン: 何も作らずに 302 `/login?locale=<言語>&return_to=/plans/new?locale=<言語>`。
2. 本文（16,384 バイトまで。超えたら値が無いのと同じ扱い）から `plan[name]`・`plan[public]`・`plan[description]` だけを読む。
3. 検証に通らない（R-08）: 400 で作成の画面を描き直す（入れた値を残す。画面の上に失敗の知らせ。data-model.md の 4）。
4. 作る（持ち主はログイン中のユーザー）→ 303 `/plans/<新しい番号>?locale=<言語>` と Cookie の知らせ（`notice`・`plans_create_success`）。

## 更新（`PATCH /plans/:id?locale=<言語>`。JavaScript が無いフォームは POST）

1. 未ログイン: 何も変えずに 302 `/login`（戻り先は `/plans/<番号>/edit?locale=<言語>`）。
2. 持ち主でない・無い番号: 404 のエラーページ（何も変えない）。
3. 読む項目と検証は作成と同じ。通らなければ 400 で編集の画面を描き直す。
4. 更新 → 303 `/plans/<番号>?locale=<言語>` と知らせ（`notice`・`plans_update_success`）。

## 削除（`DELETE /plans/:id?locale=<言語>`）

1. 未ログイン: 何も消さずに 302 `/login`（戻り先は `/plans?locale=<言語>`）。
2. `deletePlan`（旅程表の店と旅程表を1つの `batch()`）。持ち主でない・無い番号は、何も消さずに 404 のエラーページ。
3. 消した → 303 `/plans?locale=<言語>` と知らせ（`success`・`plans_destroy_success`）。

## 店の追加（`POST /izakaya_plans?locale=<言語>`）

1. 未ログイン: 何も足さずに 302 `/login`（戻り先は `/izakayas?locale=<言語>`）。
2. 本文（1,024 バイトまで）から `izakaya_plan[plan_id]`・`izakaya_plan[izakaya_id]` だけを読む（現行のフォームの名前）。
3. 足す（data-model.md の 3）→ 303 `/plans/<旅程表の番号>?locale=<言語>` と知らせ（`notice`・`izakaya_plans_create_success`）。
4. 足せない（旅程表を選んでいない・番号の形が合わない・他人の旅程表・無い旅程表・無い店・載せていない店）: 何も足さずに 303 `/izakayas?locale=<言語>` と知らせ（`alert`・`izakaya_plans_create_failure`）。どれも同じ応答（S-05）。

## 店を外す（`DELETE /izakaya_plans/:id?locale=<言語>`。POST も同じ）

1. 未ログイン: 何も外さずに 302 `/login`（戻り先は `/plans?locale=<言語>`。行の旅程表は未ログインでは分からないため）。
2. 外す（持ち主の条件つきの1文）→ 303 `/plans/<旅程表の番号>?locale=<言語>` と知らせ（`notice`・`izakaya_plans_destroy_success`）。
3. 持ち主でない・無い番号: 何も外さずに 404 のエラーページ。
4. 本文は読まない（React Router のフォームが付ける値は無視する）。

## 並べ替え（`PATCH /izakaya_plans/:id/reorder?locale=<言語>`。research.md R-05）

- 本文: `Content-Type: application/json`、`{ "order": [<旅程表の店の番号>, …] }`（4,096 バイトまで）。`:id` は動かした店の行。読むのは `order` だけ。
- 未ログインでも、ログインの画面へは移さない（画面の中の要求のため）。

| 場合 | 応答 |
| --- | --- |
| 書き換えた | 200 `{ "ok": true }` |
| 未ログイン | 401 `{ "ok": false, "error": "unauthenticated" }` |
| 本文が JSON でない・大きすぎる・`order` の形が合わない（数字だけの形でない番号、重なり、0 件、201 件以上、`:id` を含まない） | 400 `{ "ok": false, "error": "invalid" }` |
| `:id` の行が無い・他人の旅程表の行 | 404 `{ "ok": false, "error": "not_found" }` |
| 送った番号の組が、今の旅程表の店の組と違う | 409 `{ "ok": false, "error": "conflict" }` |

- どの失敗も、何も変えない。応答は `data()` で返す（投げない。画面のエラーの境界に行かない）。
- 送信の後、詳細と root の loader は呼び直さない（`shouldRevalidate`）。409 のときだけ、画面が読み直す（R-06）。

## ログ

- 足す項目は無い（FR-030）。旅程表名・説明・X の投稿の本文・並べ替えの本文をログに出さない。F3 の要求のログの行（方法・パス・状態など）はそのまま。
