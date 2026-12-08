# Contract: HTTP の応答・ヘッダー・Cookie・ログ

**Feature**: F1 | **Requirements**: FR-017、FR-022、FR-026、FR-027 | **Decision**: research.md S-04・S-07・R-02・R-03・R-08・R-11・R-17

## Worker の入口の順序（`workers/handler.ts`。`workers/app.ts` が呼ぶ）

```text
要求
 ├─ 1. http:// なら → https://（同じパスとクエリ）へ。GET・HEAD は 301、それ以外は 308。localhost・127.0.0.1 は除く
 ├─ 2. /__/auth/* なら → Google ログインの中継（F3 で作った。F1 にはこの分岐が無く、3 で 404 になる。F3 の入口の順序は specs/003-auth-mypage/contracts/http.md を正とする）
 ├─ 3. React Router（root の middleware → loader → 描画）
 └─ 4. 応答（1 の転送、3 の応答、F3 の 403 を含む）にセキュリティヘッダーを付け、要求のログを1行出す
```

- 静的ファイル（`public/` とビルドが作る `/assets/*`）は、Cloudflare が Worker より先に返す（Worker は動かない）。
- 転送の状態コードは、現行の Rails 7.1 の `force_ssl` と同じ（GET・HEAD 以外は方法と本文を保つ 308）。
- CSRF の確認（R-17）は、2 と 3 の間に入る（F3 で作った。F1 には状態を変える要求が無い）。GET・HEAD 以外のすべての要求が対象で、通らなければ 403（素の文字 Forbidden）。その 403 の応答も 4 を通す。中身は specs/003-auth-mypage/contracts/http.md の「CSRF の確かめ」（research.md S-02）。
- 入口の関数は `APP_ENV` を引数で受ける（テストで local・e2e・staging・production の値を渡すため）。
- React Router の中の失敗（loader・描画）は、`app/entry.server.tsx` の `handleError` が失敗のログを出す。入口で捕まえた失敗も同じ形で出し、500 を返す（下の「要求のログ」）。

## 応答のヘッダー

| ヘッダー | 値 | 付ける応答 |
| --- | --- | --- |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` | Worker の応答と静的ファイル（全環境） |
| `X-Frame-Options` | `SAMEORIGIN` | 同上 |
| `X-Content-Type-Options` | `nosniff` | 同上 |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | 同上 |
| `X-Robots-Tag` | `noindex, nofollow` | staging の Worker の応答だけ（S-04） |

- 4 つのヘッダーは、Worker の応答では `workers/` のコードで、静的ファイルでは `public/_headers`（`/*`）で付ける。
- React Router などが同じ名前のヘッダーを付けていたら、上の値で上書きする。
- 301・308 の転送にも付ける（SC-005 の「すべての応答」）。
- `/__/auth/*` の中継の応答（F3）では、中継先のセキュリティヘッダーを上書きしない（憲法 III）。中継先に無いときだけ、HSTS・`X-Frame-Options`・`X-Content-Type-Options` を足し、`Referrer-Policy` は `no-referrer` を足す（F3 で決めた。specs/003-auth-mypage/contracts/http.md の「中継」、research.md R-18）。F1 には中継が無く、`/__/auth/*` も 404 のエラーページ（ヘッダーつき）になる。
- 手元（`http://localhost`）でも付ける（HSTS は HTTP では無視されるので害が無い）。

## 状態コード

| 場面 | 状態コード | 本文 |
| --- | --- | --- |
| F1 の画面 | 200 | 画面 |
| HTTP で開いた（GET・HEAD） | 301 | なし（`Location` が https） |
| HTTP で開いた（それ以外） | 308 | 同上 |
| 存在しない URL（`/up`、`/__/auth/*`、F4・F5 の前の `/izakayas`・`/plans` を含む） | 404 | サイトの枠のエラーページ（表示言語） |
| 大文字と小文字が違う URL（`/Contact` など） | 404 | 同上（現行の Rails は区別する。経路は `caseSensitive`） |
| F1 の画面への GET・HEAD 以外の要求（`POST /contact` など） | 404（F3 から、`Origin` がサイトと同じか、`Origin` が無く `Sec-Fetch-Site: same-origin` のときだけ。どちらも無い、または他のオリジンなら、ルートを見る前に入口が 403） | 同上（現行の Rails はルートが無く 404。React Router の 405 を `app/entry.server.tsx` で 404 にする。R-11）。ブラウザでない道具（`curl`、Playwright の `request`）は `Origin` も `Sec-Fetch-Site` も付けないので、確かめるときは `Origin` にサイトのオリジンを付けて送る |
| 他のオリジンからの GET・HEAD 以外の要求（`Origin` がこのサイトと違う、`null`、または URL でない） | 403（F1 では 400） | 素の文字「Forbidden」（入口の CSRF の確かめが React Router より前に拒む。セキュリティヘッダーは付く。D-029 を F3 の research.md S-02 で決め直した。サイトの枠のエラーページ〈C-013〉の例外）。F1 の 400「Bad Request」（React Router の `throwIfPotentialCSRFAttack`）は、入口が先に止めるので、ふつうは届かない二重の守りとして残る |
| 画面のデータの URL（`/<画面>.data`。React Router がブラウザでの移動に使う） | GET は 200。GET・HEAD 以外は、入口の CSRF の確かめを先に通る（通らなければ 403）。通った後、action の無い画面は 405 のまま。action のある画面（F3 の `/profile`）は action を動かす（405 にならない） | React Router の仕組み（D-029。F3 で決め直した。specs/003-auth-mypage/contracts/http.md の「経路の一覧」、research.md S-02） |
| 書き込みの拒否（CSRF。現行の 422 に当たる）: `Origin` も `Sec-Fetch-Site: same-origin` も無い GET・HEAD 以外の要求 | 403 | 素の文字「Forbidden」（F3 で決めた。サイトの枠のエラーページ〈C-013〉の例外。上の他のオリジンの行と同じ確かめ。specs/003-auth-mypage/contracts/http.md の「CSRF の確かめ」） |
| サーバーの失敗 | 500 | サイトの枠のエラーページ（表示言語、詳細なし） |
| `/__e2e/server-error`（e2e） | 500 | 同上 |
| `/__e2e/server-error`（e2e 以外） | 404 | 404 のエラーページ |

- どんな `?locale=` でも 500 にしない（SC-004）。

## Cookie

| 名前 | 中身 | 属性 | 作る | 読む・消す |
| --- | --- | --- | --- | --- |
| `flash` | `<種類>:<文言のキー>`（例 `success:logout`） | `Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60` | 操作の後の応答（F3 以降） | 次の要求の root の middleware。同じ応答で `Max-Age=0` にして消す |

- 種類は `success`・`danger`・`notice`・`alert` だけ。キーは辞書の `flash.messages` の下にあるものだけ（F1 では空なので、どの値も無視される）。それ以外の値は無視する（表示しない、失敗にしない）。
- 手元（`http://localhost`）でも `Secure` を付ける（ブラウザは localhost を安全なものとして扱う）。
- F3 で足した Cookie: `__Host-session`（R-17。specs/003-auth-mypage/contracts/session.md）。計測の Cookie（`_ga` など）は GA が作る（本番だけ）。

## 要求のログ（Workers Logs）

- Cloudflare の自動の要求のログ（invocation logs）は切る（`observability.logs.invocation_logs: false`）。`observability.enabled` は続ける（Worker が出すログとエラーを残す）。
- Worker は、要求ごとに1行、次の項目だけの JSON を出す。

| 項目 | 例 | 備考 |
| --- | --- | --- |
| `type` | `"request"` | |
| `method` | `"GET"` | |
| `path` | `"/contact"` | クエリと `#` を除く |
| `locale` | `"en"` | 表示言語 |
| `status` | `200` | |
| `ms` | `3` | 壁時計のミリ秒（入出力の待ちを含む。CPU 時間ではない。Workers は計算の間は時計が進まないので、入出力の無い F1 の画面ではほぼ 0） |
| `colo` | `"KIX"` | Cloudflare の拠点 |
| `country` | `"JP"` | |

- サーバーの失敗のときだけ、別の行（data-model.md の `ErrorLog`）を出す: `type: "error"`、`path`（クエリを除く）、`status`。React Router の 4xx（405 など）と、他のオリジンからの要求の拒否（入口の 403。React Router の 400 に届いた場合も）は、要求の側の誤りなので出さない（状態コードは要求のログの行に残る）。React Router の内部のエラー（`isRouteErrorResponse`）で 5xx のものは、メッセージに URL のクエリが入るので、`status` だけを出す。それ以外の失敗は、エラーの名前・メッセージ・スタックも出し、メッセージとスタックの中の `?` から後ろ（空白・引用符・改行の前まで）を `?…` に伏せる。
- React Router の既定の失敗のログ（`console.error(error)`）は使わない。`app/entry.server.tsx` の `handleError` と、描画の `onError` で置き換える。
- 出しては **いけない** もの（憲法 III）: クエリ、要求と応答のヘッダー（Cookie・Authorization を含む）、本文、IP アドレス、利用者の緯度経度、メールアドレス、Google アカウントの ID、セッション ID、ID トークン。
- ログを作る関数はテストで確かめる（クエリと Cookie を含む要求、クエリを含む 405 のエラー、メッセージに URL を含むエラーを渡しても、出力にクエリと Cookie が出ないこと）。
- invocation logs を切っても、`console.log` の行の付加情報に要求の URL が付かないかは、マージの後に staging で確かめる（quickstart.md の5）。付くなら、F4 の前に C-015 の方式を決め直す。

## robots.txt

どの環境でも同じ（S-04）:

```text
User-agent: *
Allow: /
```

サイトマップは作らない（現行に無い）。
