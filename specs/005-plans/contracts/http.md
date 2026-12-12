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
| R18 | DELETE | `/izakaya_plans/:id` | はい | 下の「店を外す」（POST は受けない。JavaScript の無いフォームの POST で確認なしに外れないように。research.md S-03） |
| R19 | PATCH | `/izakaya_plans/:id/reorder` | はい | 下の「並べ替え」 |
| — | GET・HEAD・ほかの方法 | `/izakaya_plans`・`/izakaya_plans/:id`・`/izakaya_plans/:id/reorder` | — | 404（画面の経路。loader がいつも 404 を投げ、受けない方法は action が 404。F4 の `/favorites` と同じ。research.md R-01） |

- ログイン中の応答は F3 のとおり `Cache-Control: private, no-store`。
- 画面のデータの URL（`/plans.data` など）は React Router のまま。

## 作成（`POST /plans?locale=<言語>`）

1. 未ログイン: 何も作らずに 302 `/login?locale=<言語>&return_to=/plans/new?locale=<言語>`。
2. 本文（131,072 バイトまで。超えたら値が無いのと同じ扱い）から `plan[name]`・`plan[public]`・`plan[description]` だけを読む。`plan[public]` は最後の値（R-08）。
3. 検証に通らない（R-08）: 何も作らずに **422**。`/plans` の経路の部品（一覧）が、actionData の失敗を受けて作成のフォームを描く（入れた値を残す。フォームの上に失敗の知らせ。data-model.md の 4）。URL は `/plans?locale=<言語>` のまま（現行の Rails の `render :new` と同じ）。読み直すと一覧になる。
4. 作る（持ち主はログイン中のユーザー）→ 303 `/plans/<新しい番号>?locale=<言語>` と Cookie の知らせ（`notice`・`plans_create_success`）。

## 更新（`PATCH /plans/:id?locale=<言語>`。JavaScript が無いフォームは POST）

1. 未ログイン: 何も変えずに 302 `/login`（戻り先は `/plans/<番号>/edit?locale=<言語>`）。
2. 持ち主でない・無い番号: 404 のエラーページ（何も変えない）。
3. 読む項目と検証は作成と同じ。通らなければ何も変えずに **422**。`/plans/:id` の経路の部品（詳細）が、actionData の失敗を受けて編集のフォームを描く（URL は `/plans/<番号>?locale=<言語>` のまま。読み直すと詳細になる）。
- 順: 方法 → ログイン → 番号の形と持ち主（読む文1つ。無い・他人は 404）→ 検証 → 書く文（持ち主の条件つき。0 行なら 404）。
4. 更新 → 303 `/plans/<番号>?locale=<言語>` と知らせ（`notice`・`plans_update_success`）。

## 削除（`DELETE /plans/:id?locale=<言語>`）

1. 未ログイン: 何も消さずに 302 `/login`（戻り先は `/plans?locale=<言語>`）。
2. `deletePlan`（旅程表の店と旅程表を1つの `batch()`）。持ち主でない・無い番号は、何も消さずに 404 のエラーページ。
3. 消した → 303 `/plans?locale=<言語>` と知らせ（`success`・`plans_destroy_success`）。

## 店の追加（`POST /izakaya_plans?locale=<言語>`）

1. 未ログイン: 何も足さずに 302 `/login`（戻り先は `/izakayas?locale=<言語>`）。
2. 本文（1,024 バイトまで）から `izakaya_plan[plan_id]`・`izakaya_plan[izakaya_id]` だけを読む（現行のフォームの名前）。
3. 足す（data-model.md の 3）→ 303 `/plans/<旅程表の番号>?locale=<言語>` と知らせ（`notice`・`izakaya_plans_create_success`）。
4. 足せない（旅程表を選んでいない・番号の形が合わない・他人の旅程表・無い旅程表・無い店・載せていない店）: 何も足さずに 303 `/izakayas?locale=<言語>` と知らせ（`alert`・`izakaya_plans_create_failure`）。どれも同じ応答（S-05）。コードの中では、選んでいない・番号の形が合わない（`validation`）と、文が0行（`not_found`）を分けて持つ（FR-031）。
5. D1 の失敗: 何も足さずに、F1 の 500 のエラーページ（作成・更新・削除・外すも同じ）。

## 店を外す（`DELETE /izakaya_plans/:id?locale=<言語>`）

1. 未ログイン: 何も外さずに 302 `/login`（戻り先は `/plans?locale=<言語>`。行の旅程表は未ログインでは分からないため）。
2. 外す（持ち主の条件つきの1文）→ 303 `/plans/<旅程表の番号>?locale=<言語>` と知らせ（`notice`・`izakaya_plans_destroy_success`）。
3. 持ち主でない・無い番号: 何も外さずに 404 のエラーページ。
4. 本文は読まない（React Router のフォームが付ける値は無視する）。

## 並べ替え（`PATCH /izakaya_plans/:id/reorder?locale=<言語>`。research.md R-05）

- 本文: `Content-Type: application/json`（`; charset=utf-8` などの付け足しは許す。種類が違えば 400）、`{ "order": [<旅程表の店の番号>, …] }`（65,536 バイトまで。件数の上限は設けない。research.md R-05）。`:id` は動かした店の行。読むのは `order` だけ。
- 未ログインでも、ログインの画面へは移さない（画面の中の要求のため）。

| 場合 | 応答 |
| --- | --- |
| 書き換えた | 200 `{ "ok": true }` |
| 未ログイン | 401 `{ "ok": false, "error": "unauthenticated" }` |
| 本文が JSON でない・大きすぎる・`order` の形が合わない（数字だけの形でない番号、重なり、0 件、`:id` を含まない） | 400 `{ "ok": false, "error": "invalid" }` |
| `:id` の行が無い・他人の旅程表の行 | 404 `{ "ok": false, "error": "not_found" }` |
| 送った番号の組が、今の旅程表の店の組と違う | 409 `{ "ok": false, "error": "conflict" }` |
| D1 の失敗 | 500 `{ "ok": false, "error": "server" }`（action が捕まえる。ログは F3 の `type: "error"` の行。D1 のエラーの文と本文の値を出さない） |

- どの失敗も、何も変えない。応答は `data()` で返す（投げない）。
- 上のテーブルの本文は、action が返す値の形。画面の fetcher には、React Router の画面のデータの形（`/izakaya_plans/<番号>/reorder.data`）で届く。`.data` を付けない直の PATCH は、React Router が文書の要求として扱うので、状態は同じでも本文は HTML になる（2026-12-12 に E2E で確かめた。本文の形は経路のテスト `test/izakaya-plan-reorder-route.test.ts` で確かめる）。
- 並べ替えの経路は `clientAction` を持ち、`serverAction()` を try/catch で包む。投げた失敗（React Router のエラーの応答で 500 以上）は `{ ok: false, error: "server" }`、通信の失敗などほかの例外は `{ ok: false, error: "network" }` として画面に返す（画面のエラーの境界に行かない。research.md R-05）。
- 送信の後、詳細と root の loader は呼び直さない（`shouldRevalidate`。`formMethod` が `PATCH` で `formAction` が `^/izakaya_plans/[1-9][0-9]*/reorder(\?|$)` のときだけ `false`）。409 のときだけ、画面が読み直す（`revalidate()`。止めない。R-06）。

## ログ

- 足す項目は無い（FR-030）。旅程表名・説明・X の投稿の本文・並べ替えの本文をログに出さない。F3 の要求のログの行（方法・パス・状態など）はそのまま。
