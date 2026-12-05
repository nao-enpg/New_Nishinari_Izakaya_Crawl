# Contract: HTTP の応答・ヘッダー・Cookie・ログ

**Feature**: F1 | **Requirements**: FR-017、FR-022、FR-026、FR-027 | **Decision**: research.md S-04・S-07・R-02・R-03・R-08・R-11・R-17

## Worker の入口の順序（`workers/app.ts`）

```text
要求
 ├─ 1. http:// なら → 301 https://（同じパスとクエリ）。localhost・127.0.0.1 は除く
 ├─ 2. /__/auth/* なら → Google ログインの中継（F3）。応答はそのまま返す（3・4 を通さない）
 ├─ 3. React Router（root の middleware → loader → 描画）
 └─ 4. 応答にセキュリティヘッダーを付け、要求のログを1行出す
```

- 静的ファイル（`public/` とビルドが作る `/assets/*`）は、Cloudflare が Worker より先に返す（Worker は動かない）。
- CSRF の確認（R-17）は、2 と 3 の間に入る（F3 で作る。F1 には状態を変える要求が無い）。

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
- `/__/auth/*` の中継の応答には付けない（中継先のヘッダーを変えない。憲法 III）。
- 手元（`http://localhost`）でも付ける（HSTS は HTTP では無視されるので害が無い）。

## 状態コード

| 場面 | 状態コード | 本文 |
| --- | --- | --- |
| F1 の画面 | 200 | 画面 |
| HTTP で開いた | 301 | なし（`Location` が https） |
| 存在しない URL（`/up`、F4・F5 の前の `/izakayas`・`/plans` を含む） | 404 | サイトの枠のエラーページ（表示言語） |
| サーバーの失敗 | 500 | サイトの枠のエラーページ（表示言語、詳細なし） |
| `/__e2e/server-error`（e2e） | 500 | 同上 |
| `/__e2e/server-error`（e2e 以外） | 404 | 404 のエラーページ |

- どんな `?locale=` でも 500 にしない（SC-004）。

## Cookie

| 名前 | 中身 | 属性 | 作る | 読む・消す |
| --- | --- | --- | --- | --- |
| `flash` | `<種類>:<文言のキー>`（例 `success:flash.logout`） | `Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60` | 操作の後の応答（F3 以降） | 次の要求の root の middleware。同じ応答で `Max-Age=0` にして消す |

- 種類は `success`・`danger`・`notice`・`alert` だけ。キーは辞書の `flash` の下にあるものだけ。それ以外の値は無視する（表示しない、失敗にしない）。
- 手元（`http://localhost`）でも `Secure` を付ける（ブラウザは localhost を安全なものとして扱う）。
- F3 で足す Cookie: `__Host-session`（R-17）。計測の Cookie（`_ga` など）は GA が作る（本番だけ）。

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
| `ms` | `3` | 処理時間（壁時計） |
| `colo` | `"KIX"` | Cloudflare の拠点 |
| `country` | `"JP"` | |

- サーバーの失敗のときは、別の行で `type: "error"`、エラーの名前・メッセージ・スタック、`path` を出す。
- 出しては **いけない** もの（憲法 III）: クエリ、要求と応答のヘッダー（Cookie・Authorization を含む）、本文、IP アドレス、利用者の緯度経度、メールアドレス、Google アカウントの ID、セッション ID、ID トークン。
- ログを作る関数はテストで確かめる（クエリと Cookie を含む要求を渡しても、出力に出ないこと）。

## robots.txt

どの環境でも同じ（S-04）:

```text
User-agent: *
Allow: /
```

サイトマップは作らない（現行に無い）。
