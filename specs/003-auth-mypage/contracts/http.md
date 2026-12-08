# Contract: HTTP の口・入口の順序・CSRF・中継

**Feature**: F3 | **Requirements**: FR-001・FR-004・FR-005・FR-008・FR-010〜FR-016・FR-020・FR-024・FR-025・FR-027・FR-033・FR-034 | **Decision**: research.md S-01・S-02・R-04・R-08・R-10・R-11・R-14・R-15・R-17・R-18

F1 の [specs/001-foundation/contracts/http.md](../../001-foundation/contracts/http.md) に足すもの。F1 の約束（セキュリティヘッダー、405 → 404、言語）はそのまま。

## Worker の入口の順序（`workers/handler.ts`。F3 の後）

```text
要求
 ├─ 1. http:// なら → https://（GET・HEAD は 301、それ以外は 308。localhost・127.0.0.1 は除く）
 ├─ 2. /__/auth/* で、Firebase の設定（3つ。data-model.md の 8）がそろっていれば → 中継（下の「中継」）。応答は中継の決まりで返し、6 を通さない
 ├─ 3. GET・HEAD 以外なら → CSRF の確かめ。通らなければ 403（素の文字 Forbidden）
 ├─ 4. POST /auth/session（Firebase の設定があるとき）、POST・DELETE /logout → 入口の口（workers/session-routes.ts。下の「セッションを作る口」「ログアウト」）
 ├─ 5. React Router（root の middleware〈セッション → フラッシュ〉→ action・loader → 描画）
 └─ 6. 応答（1 の転送、3 の 403、4 の応答を含む）にセキュリティヘッダーを付け、要求のログを1行出す
```

- 2 の中継は、要求のログも失敗のログも出さない（contracts/logs-and-jobs.md）。
- 3 の 403 は、React Router の他のオリジンの確かめ（D-029 の 400）より前に働く。S-02 の承認の後に、D-029・C-013 と F1 の契約を直す。
- 4 の口は React Router の経路にしない（research.md R-08・R-14）。4 に当たらない方法（`GET /logout`、`PUT /auth/session` など）は 5 に渡り、経路が無いので F1 の 404 のエラーページになる。4 の応答は root の middleware を通らない（Cookie を重ねない）。

## CSRF の確かめ（`workers/csrf.ts`。R-17）

| `Origin` | `Sec-Fetch-Site` | 結果 |
| --- | --- | --- |
| 要求の URL のオリジンと同じ | 何でも | 通す |
| ある（違うオリジン、`null`、URL でない） | 何でも | 403 |
| 無い | `same-origin` | 通す |
| 無い | ほか（`same-site`・`cross-site`・`none`）か、無い | 403 |

- 対象は GET・HEAD 以外のすべて（存在しない URL、`.data`、`/auth/session`、`/logout`、`/__e2e/login`、`/profile` を含む）。
- 403 の応答: `Content-Type: text/plain; charset=utf-8`、本文 `Forbidden`、セキュリティヘッダーつき。D1 にも React Router にも届かない。
- 現行の CSRF の拒否は 422（Rails のエラーページ）。素の文字の 403 は C-013 の例外（S-02。関門1で承認）。
- ルートの無い URL への要求（例 `POST /contact`）も、`Origin`・`Sec-Fetch-Site` が上のテーブルで通らなければ 403（ルートを見る前に確かめる。現行は 404）。
- ブラウザでない道具（`curl`、Playwright の `request`）は `Origin` も `Sec-Fetch-Site` も付けないので、GET・HEAD 以外は 403 になる。テストで F1 の「405 → 404」などを確かめるときは、`Origin` にサイトのオリジンを付けて送る（2026-12-06 に、Playwright の `request` が付けないことを確かめた）。

## 経路の一覧（F3 で足すもの）

| 方法 | URL | ログイン | 応答 | 要件 |
| --- | --- | --- | --- | --- |
| GET | `/login` | 不要 | 未ログイン: 200 のログインの画面。ログイン済み: 302 で `return_to`（確かめたもの）か `/?locale=<言語>` | FR-033、R-11 |
| GET 以外 | `/login` | — | 404 のエラーページ（現行の `POST /login`〈R34〉は作らない） | FR-027 |
| GET | `/oauth/google` | 不要 | 302 で `/login?locale=<言語>`（ほかのクエリは捨てる） | FR-034 |
| 何でも | `/oauth/<google 以外>`、`/oauth/callback` | — | 404 のエラーページ | FR-034 |
| POST | `/auth/session` | 不要 | 入口の口。下の「セッションを作る口」 | FR-020、R-08 |
| POST 以外 | `/auth/session` | — | React Router に渡り、404 のエラーページ | R-08 |
| POST・DELETE | `/logout` | 不要 | 入口の口。303 で `/?locale=<言語>`、Cookie を消す、フラッシュ `user_sessions_logout_success` | FR-008、R-14 |
| GET など | `/logout` | — | React Router に渡り、404 のエラーページ（現行の GET /logout も 404） | R-14 |
| GET | `/profile` | 要 | 200 のマイページ。未ログインは誘導 | FR-013 |
| POST・PATCH・PUT | `/profile` | 要 | 下の「名前の更新」 | FR-015〜FR-018 |
| DELETE | `/profile` | — | 404 のエラーページ（現行にルートが無い） | R-15 |
| GET | `/profile/edit` | 要 | 200 の名前の編集の画面。未ログインは誘導 | FR-014 |
| GET・HEAD | `/__/auth/*` | 不要 | 中継（下の「中継」）。設定の無い環境は 404 のエラーページ | FR-025 |
| GET・HEAD 以外 | `/__/auth/*` | — | 405（`Allow: GET, HEAD`、素の文字、自サイトのセキュリティヘッダーつき）。設定の無い環境は 404 | R-18 |
| POST | `/__e2e/login` | 不要 | e2e のビルドだけ。[test-login.md](test-login.md) | FR-028 |
| 何でも | `/users`、`/users/new`、`/sessions`、`/sessions/*` | — | 404 のエラーページ（作らない） | FR-027 |

- 「言語」は、要求の `?locale=`（F1 の決め方）。
- 404 のエラーページは F1 のもの（サイトの枠、表示言語）。
- `.data` の URL（`/profile.data` など）は、React Router の仕組みのまま応答する（S-02）。状態を変える `.data` も CSRF の確かめを通る。action のある `/profile` では、`POST /profile.data` が action を動かす（405 にならない）。

## 要ログインの誘導（`requireUser`。R-04）

| 要求 | 応答 |
| --- | --- |
| 未ログインで GET（`/profile?locale=en` など） | 302、`Location: /login?locale=en&return_to=%2Fprofile%3Flocale%3Den` |
| 未ログインで名前の更新（`POST /profile?locale=en`） | 302、`Location: /login?locale=en&return_to=%2Fprofile%3Flocale%3Den`。D1 は変わらない |
| 未ログインで `.data`（`/profile.data`） | React Router の転送の形で、上と同じ行き先 |
| セッションが期限切れ・無い・壊れている | 未ログインと同じ。応答で `__Host-session` を消す（`Max-Age=0`） |

- 406 にしない（D-010）。誘導の言語は要求の言語（D-023）。
- `return_to` は [session.md](session.md) の「戻り先の確かめ」を通したもの。

## セッションを作る口（`POST /auth/session`。R-08）

要求: `POST /auth/session?locale=<表示中の言語>`（ブラウザ側が付ける。無い・不正なら日本語。成功のときの戻り先が無効なら、この言語のトップ `/?locale=<言語>` にする）。

| 項目 | 決まり | 違うとき |
| --- | --- | --- |
| `Content-Type` | `application/json`（`; charset=utf-8` は可） | 415 `{"error":"unsupported_media_type"}` |
| 本文の大きさ | 8,192 バイトまで | 413 `{"error":"too_large"}` |
| 本文 | `{"idToken": string, "returnTo"?: string}` | 400 `{"error":"bad_request"}` |
| Firebase の設定 | 3つがそろっている | 入口の口に当たらず、React Router の 404 のエラーページ |

応答:

| 場合 | 状態 | 本文 | Cookie |
| --- | --- | --- | --- |
| 成功 | 200 | `{"redirectTo": "<確かめた戻り先>"}` | `__Host-session`（新しい ID）、`flash=success:oauth_login_success` |
| トークンを確かめられない | 401 | `{"error": "<理由のコード>"}`（`malformed`・`unsupported_alg`・`unknown_kid`・`bad_signature`・`expired`・`claim_invalid`・`not_google`・`stale_login`） | なし |
| 新しい人で、Google の名前が無い | 401 | `{"error":"no_name"}` | なし |
| 公開鍵が取れない | 503 | `{"error":"keys_unavailable"}` | なし |
| D1 の失敗（紐付け・セッションの作成の `batch()`） | 500 | `{"error":"server_error"}` | なし |

- どの応答にも `Cache-Control: no-store`。
- 理由のコードだけを返し、トークンの中身（名前・ID・メールアドレス）は返さない。
- 500 では `type: "error"` の行を出すが、D1 のエラーの文（Google アカウントの ID などの値を含みうる）は出さない（contracts/logs-and-jobs.md）。
- ブラウザ側は、200 以外ならどれでも失敗の知らせ（`oauth_login_failure`）を出す（session.md）。

## ログアウト（`/logout`。R-14）

- 入口の口（`workers/session-routes.ts`）。POST と DELETE だけ。
- フォーム: ヘッダーの `<Form method="post" action="/logout?locale=<言語>" reloadDocument>`（ボタン「ログアウト」）。ふつうのフォームの送信で、画面全体を読み直す（`.data` を使わない）。
- 応答: 303、`Location: /?locale=<言語>`、`Set-Cookie: __Host-session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`、`Set-Cookie: flash=success:user_sessions_logout_success; …`。
- D1: その要求の Cookie のセッションの行だけを消す。未ログインでも同じ応答。
- D1 の失敗（行を消せない）: 応答は成功と同じ（303 と2つの Cookie。端末の Cookie は消えるので、その端末はログアウトの状態になる）。`type: "error"` の行（D1 のエラーの文を出さない）を出し、`auth` の行は出さない。行は期限（30 日）か、定期の削除で消える。
- Firebase の設定が無い環境でも動く（設定で止めるのは `/auth/session` だけ）。どの応答にも `Cache-Control: no-store`。
- JavaScript が無くても動く（ふつうのフォームの POST）。

## 名前の更新（`/profile` の action。R-15）

要求: `user[name]` と、その場の編集だけが付ける隠しの値 `inline=1`（`application/x-www-form-urlencoded` か `multipart/form-data`）。ほかの値は読まない。

| 場合 | 状態 | 応答 | D1 |
| --- | --- | --- | --- |
| 未ログイン | 302 | 誘導（上のテーブル） | 変えない |
| 空・空白だけ・50 書記素を超える・値が無い（ふつうの POST） | 422 | 画面（入力した値の入ったフォーム） | 変えない |
| 同上（`inline=1`） | 422 | action のデータ `{ "error": "invalid_name", "name": <入力した値> }` | 変えない |
| 成功（ふつうの POST） | 303 | `Location: /profile?locale=<言語>`、`flash=success:profiles_update_success` | ログイン中のユーザーの行の `name` と `updated_at` だけ |
| 成功（`inline=1`） | 200 | action のデータ `{ "ok": true }`、`flash=success:profiles_update_success` | 同上 |

- 文は `UPDATE users SET name = ?, updated_at = ? WHERE id = ?`（`env.DB` の1文。R-05）。番号はログイン中のユーザーのもの。
- 422 の失敗の知らせ（`profiles_update_danger`）は、ふつうの POST では同じ応答の画面に、その場の編集ではブラウザ側で出す（R-16）。
- その場の編集（`useFetcher`）の 200 の後、React Router は画面全体を読み直さずに loader を読み直す。名前が変わり、フラッシュの Cookie から成功の知らせが出る。履歴は増えない。
- その場の編集を 303 にしない理由: React Router が同じ `/profile` を履歴に足し、`fetcher.data` に前の 422 の値が残って、失敗の後の成功を見分けられない（research.md R-15）。

## ログイン中の応答のキャッシュ（R-04）

| 応答 | `Cache-Control` |
| --- | --- |
| ログイン中（有効なセッション）の要求への応答（画面・`.data`・転送） | `private, no-store`（既に付いていれば変えない） |
| `/auth/session`・`/__e2e/login` | `no-store` |
| `/__/auth/*` の中継 | `no-store` |
| ログインしていない訪問者への応答 | F1 のまま |

## 中継（`/__/auth/*`。`workers/auth-proxy.ts`。R-18）

| 項目 | 約束 |
| --- | --- |
| 中継先 | `https://<FIREBASE_AUTH_DOMAIN>` の同じパス（`/__/auth/` の下に限る。`..` で外に出られない。パスに `%2e`・`%2f`・`%5c`〈大文字小文字を問わない〉か `\` があれば中継せず、React Router に渡す）とクエリ |
| 方法 | GET・HEAD だけ。ほかは中継先に送らず 405（`Allow: GET, HEAD`。自サイトが作る応答なので、自サイトのセキュリティヘッダーを付ける） |
| 要求のヘッダー | `accept`・`accept-language`・`user-agent`・`if-none-match`・`if-modified-since` だけ（Cookie・`authorization` は送らない） |
| リダイレクト | たどらない。`Location` が `https://<FIREBASE_AUTH_DOMAIN>` を指すときだけ、自サイトのオリジンに書き換える |
| 応答のヘッダー | `set-cookie`・`connection`・`keep-alive`・`transfer-encoding`・`alt-svc` を落とす。`Cache-Control: no-store` にする。中継先のセキュリティヘッダーは上書きしない。中継先に無いときだけ、HSTS・`X-Frame-Options: SAMEORIGIN`・`X-Content-Type-Options: nosniff` を足し、`Referrer-Policy` は `no-referrer` を足す（憲法 v1.0.3。research.md R-18）。staging では、中継先に無いときだけ `X-Robots-Tag: noindex, nofollow` も足す（F1 の S-04） |
| 本文 | そのまま流す |
| 時間切れ・届かない | 10 秒。502（素の文字。405 と同じく自サイトのセキュリティヘッダーを付ける） |
| ログ | 出さない（要求のログも、失敗のログも） |
| 設定が無い環境（3つがそろわない。手元〈`vars` が無い〉、secret を入れる前の staging） | 中継せず、React Router の 404 のエラーページ（F1 と同じ。Vitest で確かめる）。e2e は合成の3つがそろうので中継の口が開き、中継先の `.invalid` に届かず 502 になる。E2E は中継に要求しない（F1 の E2E の 404 の一覧から `/__/auth/*` を外す。tasks.md T036） |
