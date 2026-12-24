# Contract: ログインの証明・セッション・ブラウザ側のログインの流れ

**Feature**: F3 | **Requirements**: FR-001〜FR-006・FR-009・FR-019〜FR-022 | **Decision**: research.md S-01・R-01・R-03・R-06・R-07・R-09・R-10・R-12・R-13

## ID トークンの確かめ（`app/lib/auth/verify-id-token.server.ts`。R-06）

入力: トークンの文字列、プロジェクトの ID、公開鍵の置き場、今の時刻、`maxAuthAgeSeconds`（セッションを作る口は 300）。

| 項目 | 決まり | 違うときの理由のコード |
| --- | --- | --- |
| 形 | JWS のコンパクトな形（3つの部分） | `malformed` |
| `alg` | `RS256` だけ | `unsupported_alg` |
| `kid` | 公開鍵の置き場にある | `unknown_kid` |
| 署名 | `kid` の公開鍵で正しい | `bad_signature` |
| `exp` | 今より後（60 秒のずれを許す） | `expired` |
| `iat` | 数値で、今 + 60 秒より後でない（jose は未来の値を通すので自前で確かめる） | `claim_invalid` |
| `aud` | 文字列で、プロジェクトの ID と同じ（配列は拒む。jose は配列でも通すので自前で確かめる） | `claim_invalid` |
| `iss` | `https://securetoken.google.com/<プロジェクトの ID>` | `claim_invalid` |
| `sub` | 1〜128 文字の文字列（空を拒む。jose の `requiredClaims` は項目があるかだけを見る） | `claim_invalid` |
| `auth_time` | 数値で、今 + 60 秒より後でない | `claim_invalid` |
| `auth_time`（セッションを作る口） | 今 − `maxAuthAgeSeconds` より後 | `stale_login` |
| `firebase.sign_in_provider` | `google.com` | `not_google` |
| `firebase.identities["google.com"][0]` | `^[0-9]{1,64}$` | `not_google` |

出力: `{ googleSub, name, authTime }`。`name` は前後の空白を除いて空なら `null`。`email` は読まない。

- 失敗は `IdTokenError`（理由のコードだけを持つ）。jose のエラーの `payload` やトークンを持ち回らない。
- 公開鍵が取れないときは `keys_unavailable`。

## 公開鍵の置き場（`app/lib/auth/firebase-keys.server.ts`。R-07）

- 取得元: `https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com`（`{ kid: 証明書の PEM }`）。jose の `importX509`（RS256）で読む。
- isolate のメモリに持つ。`Cache-Control` の `max-age` の間は取り直さない（`max-age` が無ければ 1 時間）。
- 同時の取得は1回にまとめる。知らない `kid` での取り直しは 60 秒に1回まで。
- 取得の時間切れは 5 秒。`fetch` と時刻は引数で差し替えられる（テスト）。

## 紐付けとセッションの作成（`app/lib/auth/login.server.ts`。R-01・R-03）

入力: `{ googleSub, name }`（確かめたトークンか、テスト用ログインから）、前のセッションの Cookie（あれば）、今の時刻。

1. 新しいセッション ID（32 バイトの乱数の base64url）と、そのハッシュ（SHA-256 の16進）を作る。
2. 名前（前後の空白を除き、空でなければ先頭の 50 書記素）があれば、次の文を入れる。既にいる人のログインでは行を作らず、番号の記録（`sqlite_sequence`）も進めない。
   ```sql
   INSERT INTO users (name, google_sub, created_at, updated_at)
     SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM users WHERE google_sub = ?)
     ON CONFLICT (google_sub) DO NOTHING
   ```
3. `INSERT INTO sessions (id_hash, user_id, created_at, expires_at) SELECT ?, id, ?, ? FROM users WHERE google_sub = ?`（期限は今 + 30 日）を入れる。
4. 前のセッションの Cookie が正しい形なら、`DELETE FROM sessions WHERE id_hash = <前のハッシュ>` を入れる。
5. 2〜4 を1つの `batch()` で流す。3 の変えた行の数が 1 でなければ、`{ ok: false, reason: "no_name" }`（新しい人で名前が無い）。
6. 成功なら `{ ok: true, sessionId, newUser }`（`newUser` は 2 で行ができたか）。

- 途中で失敗したら、`batch()` が巻き戻り、ユーザーもセッションも残らない（テストで確かめる）。
- 既にいる人のログインの前と後で、`sqlite_sequence` の `users` の値が変わらない（テストで確かめる）。
- 呼ぶのは入口の `/auth/session`（`workers/session-routes.ts`）と、e2e のビルドの `/__e2e/login` だけ。

## セッションの読み取りと延長（root の middleware。`app/lib/auth/session.server.ts`。R-03・R-04）

| Cookie の状態 | D1 | context | 応答の `Set-Cookie` |
| --- | --- | --- | --- |
| 無い | 問い合わせない | `null` | なし |
| 形が違う | 問い合わせない | `null` | `__Host-session` を消す |
| 正しい形で、行が無い・期限切れ・ユーザーが無い | 読む（1文） | `null` | `__Host-session` を消す |
| 有効で、`expires_at` が今 + 29 日と同じか後 | 読む（1文） | `{ id, name }` | なし |
| 有効で、`expires_at` が今 + 29 日より前 | 読む（1文）＋延長（1文） | `{ id, name }` | `__Host-session`（同じ ID、`Max-Age=2592000`） |

- 読み取りの文: `SELECT users.id, users.name, sessions.expires_at FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.id_hash = ? AND sessions.expires_at > ?`。
- 延長の文は条件つき（`AND expires_at < <今 + 29 日>`）で、同時の要求でも書くのは1回。
- 延長の失敗（D1 の一時の失敗）は、要求を失敗にせず、ログインしたまま扱う（次の要求でもう一度延ばす）。
- 読み取りの文の失敗（D1 の一時の失敗）は、要求を失敗にせず、ログインしていない扱い（context は `null`）にする。Cookie は消さない（次の要求で読み直す）。`type: "error"` の行を出すが、D1 のエラーの文（値を含みうる）は出さない。
- **同じ名前の `Set-Cookie` を重ねない**: この middleware と F1 のフラッシュの middleware は、`next()` の後の応答が同じ名前の `Set-Cookie` を既に持っていれば（`Headers.getSetCookie()`）、足さない（後ろの値が勝つため。research.md R-04）。
  - 例: 読んでいないフラッシュのある要求で名前を更新したとき、成功のフラッシュが残り、「消す」が足されない。
  - ログインとログアウトは入口の口で扱い、この middleware を通らない（contracts/http.md）。

## 戻り先の確かめ（`app/lib/auth/return-to.ts`。R-10）

| 入力 | 結果 |
| --- | --- |
| `/profile?locale=en` | `/profile?locale=en` |
| `/izakayas/3?locale=ja#map` | `/izakayas/3?locale=ja`（`#` から後ろを捨てる） |
| 無い・空 | トップ（`/?locale=<言語>`） |
| `https://evil.example/`、`//evil.example`、`/\evil.example`、`javascript:alert(1)` | トップ |
| `%2F%2Fevil.example`（エンコードしたもの。デコードした後の値で確かめる） | トップ |
| 制御文字・`\` を含む、2,048 文字を超える | トップ |
| `/login…`、`/logout…`、`/auth/…`、`/__/…`、`/__e2e/…` | トップ |
| パスが `.data` で終わる（`/profile.data?locale=en` など。React Router の画面のデータの URL） | トップ |
| `/.//evil.example`、`/..//evil.example`、`/%2e//evil.example`、`/a/..//evil.example`（ドット区間を除くと `//` で始まる） | トップ |

- 確かめは、デコードした値と、自サイトのオリジンで `new URL` にして正規化した後のパスとクエリの両方に当てる。正規化した後の値も `/` で始まり、`//`・`/\` で始まらないこと（`new URL("/.//evil.example", origin).pathname` は `//evil.example` になり、そのまま `Location` や `location.replace` に渡すと外のサイトへ移るため）。返すのは正規化した後の値。
- サーバー（`/login` の loader、`/auth/session`、`/__e2e/login`）と、ブラウザ（ヘッダーのボタンが今の画面を戻り先にするとき）で同じ関数を使う。最後に確かめるのはサーバー。

## ブラウザ側のログインの流れ（S-01・R-09）

```text
[押す]（ヘッダーの「Googleログイン」か /login のボタン）
 ├─ JavaScript が動いていない → リンクで /login?locale=…&return_to=… へ（R-12）
 ├─ アプリ内ブラウザ → 案内を出して終わり（R-13）
 ├─ Firebase の設定が無い → 失敗の知らせ（oauth_login_failure）
 ├─ ページのメモリの中の印がある（押した後）→ 何もしない（二重押し）
 └─ メモリの印を立て、ボタンを押せなくする → login.pending = { returnTo, startedAt } を書く → SDK を import() → signInWithRedirect（prompt: select_account）
       ↓ Google でアカウントを選ぶ（/__/auth/handler の中継を通る）
[戻る]（始めた画面がもう一度開く。root の `Layout` の中の部品 `LoginFlowBridge` の副作用。エラーページでも動く）
 ├─ login.pending が無い → 何もしない（SDK を読み込まない）
 ├─ login.pending が 10 分より古い → 消して何もしない
 ├─ Firebase の設定が無い（別のタブでログイン済みになったなど）→ SDK を読み込めないので、sessionStorage の `firebase:` で始まる値だけを消し、そのあと login.pending を消して、何もしない
 └─ SDK を import() → getRedirectResult
       ├─ 結果がある（credential）→ POST <endpoint>?locale=<表示中の言語> { ...body, returnTo }
       │     ├─ 200 で、待ちの間に画面を移っていない → location.replace(redirectTo)（成功の知らせは Cookie で次の画面に出る）
       │     ├─ 200 で、待ちの間にナビなどで別の画面へ移った（resume の始めと終わりで、パスとクエリ、または移っている途中かが違う）
       │     │     → 移らない。押せる状態に戻し、戻る・進むの前の結果（F19）を捨てて、その画面を読み直す（移っている途中なら、移り終わってから）。
       │     │       ナビはログイン中になり、成功の知らせは Cookie で出る（2026-12-24 Nao の選択）
       │     └─ ほか・通信の失敗 → 失敗の知らせ（ブラウザ側）
       ├─ 結果が無い（none。取り消して戻った）→ 何もしない
       ├─ 取り消しのエラー（cancelled。auth/user-cancelled・auth/redirect-cancelled-by-user など）→ 何もしない
       └─ ほかのエラー（error）→ 失敗の知らせ（ブラウザ側）
      どの場合も最後に signOut し、login.pending を消す（成功のときも、location.replace の前に済ませる）
[先読み]（root のモジュールを読み込んだ時点。画面が動き出す前。ブラウザだけ）
 └─ login.pending があるときだけ、SDK（firebase/app・firebase/auth）の取得を始め、apis.google.com へ先に接続する（preconnect）。作る（initializeAuth）のは [戻る] のまま
[bfcache で戻る]（Google の画面から「戻る」。pageshow の persisted が真）
 └─ ボタンを押せる状態に戻し、メモリの印を消す → login.pending があれば [戻る] の処理（結果が無いので、消して終わる）
```

- `returnTo` は、ヘッダーからは今の画面のパスとクエリ（今の画面が `/login` のときは、その `return_to` の値。無ければ、その言語のトップ）、`/login` の画面の中のボタンからは `return_to` の値（どちらもブラウザで一度確かめ、サーバーでもう一度確かめる）。
- 戻ってから移り直すまで、ボタンの場所に処理中の印を出し、押せなくする。
- `login.pending` は「Google から戻ったか」の判定にだけ使う。二重押しはメモリの中の印で防ぐ（`login.pending` で防ぐと、bfcache で戻ったときや、取り消して戻ったときに、ボタンを押し直せなくなる）。
- SDK は呼んだ画面の URL（`location.href`）に戻り、ハンドラの URL はいつも `https://<authDomain>/__/auth/handler`（Firebase 13.4.0 のソース）。
- SDK の初期化: `initializeApp({ apiKey, projectId, authDomain: location.host })`、`initializeAuth(app, { persistence: browserSessionPersistence, popupRedirectResolver: browserPopupRedirectResolver })`。
- `?locale=` は、サーバーが成功・失敗のフラッシュと、戻り先が無効なときのトップの言語を決めるのに使う（contracts/http.md）。

### firebase-client の形（`app/lib/auth/firebase-client.ts`。E2E のビルドでは `firebase-client.e2e.ts` に替わる）

共有の流れ（`app/lib/auth/login-flow.client.ts`）が使うのは次の3つだけ。E2E の部品も同じ形にする（contracts/test-login.md）。

| 関数 | 返す値 |
| --- | --- |
| 始める（`start(config)`） | なし（Google へ移る。E2E の部品は、どの指示でも画面を読み直すだけ）。`login.pending` は、呼ぶ前に共有の流れが書く |
| 結果を得る（`getResult(config)`） | `{ kind: "credential", endpoint, body }`・`{ kind: "none" }`・`{ kind: "cancelled" }`・`{ kind: "error" }` のどれか |
| 終える（`signOut()`） | なし（失敗しても投げない） |

- 本物の `credential` は `endpoint: "/auth/session"`、`body: { idToken }`（`getIdToken()` の値）。
- `error` には、SDK のエラーの中身（メールアドレスを含みうる）を入れない。
- POST は共有の流れが行い、`returnTo` を本文に足す。部品は `fetch` しない。

## アプリ内ブラウザの判定（`app/lib/auth/in-app-browser.ts`。R-13）

| 対象 | 利用者エージェントに含む文字列 |
| --- | --- |
| X | `Twitter` |
| LINE | ` Line/` |
| Instagram | `Instagram` |
| Facebook | `FBAN`・`FBAV`・`FB_IAB` |
| TikTok | `BytedanceWebview`・`musical_ly` |
| Android の WebView 一般 | `; wv)` |

- 判定はブラウザ側で、押したときに行う。
- 案内（`in_app_browser.*`。文言は実装の中で出し、Nao が承認）は、ボタンの近くに、表示中の言語で出す。Google ログインは始めない。
- ふつうのブラウザ（iPhone の Safari、Android の Chrome、パソコンの Chrome・Edge・Firefox・Safari）の代表の文字列では、案内を出さないことを単体テストで確かめる。

## ログアウト（R-14）

- サーバーだけで終える（contracts/http.md の「ログアウト」）。Firebase の SDK は読み込まない（ログインの直後に `signOut` 済み）。
