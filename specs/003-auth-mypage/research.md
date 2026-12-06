# Research: 認証とマイページ（F3）

**Date**: 2026-12-06 | **Plan**: [plan.md](plan.md) | **Spec**: [spec.md](spec.md)

F3 の plan で決めることを、比べた案と理由つきで並べる。

- **S-01〜S-03**（選択）は、関門1で Nao が承認するもの。おすすめを付けた。
  - S-01 は spec の Assumptions の「plan で比べて、関門1で Nao が承認」に当たる（ログインの方式）。
  - S-02 も同じ（D-029 の決め直し）。
  - S-03 は、`docs/architecture.md` 7 節の決まり（Firebase の Web 設定は `vars` に置く）を変えるので、ここに入れた。
- **R-01〜R-25**（技術の決定）は、Nao の判断が要らないもの。変えるときは、この文書と `docs/architecture.md` を同じ PR で直す。

調べた資料と実験（2026-12-06 時点）:

- **技術検証 d の試作**
  - `poc/local` の `test/auth.test.ts` と `app/lib/auth/*`: ID トークンの確かめ、公開鍵の持ち方、紐付け、セッション、CSRF、中継。
  - `poc/staging` の `/poc/auth`: Firebase の SDK の使い方と、中継。
  - 試作の作りは、F3 で引き継ぐもの（確かめの項目、公開鍵の持ち方、中継の決まり、セッション ID の作り方）と、変えるもの（`users` に `firebase_uid` を足さない〈R-01〉、参照の動作を `NO ACTION` に〈R-02〉、期限の延長〈R-03〉）に分けた。
- **T12 の結果**（`docs/staging-checks.md`。2026-12-05）: iPhone の Safari と Android の Chrome で、リダイレクト方式もポップアップ方式も成功した（サーバーでの ID トークンの確かめが 200）。確かめていないのは、Cloudflare Access の外と、X などのアプリ内ブラウザ。
- **npm の版**（2026-12-06 に取得）:
  - `firebase` の最新は 13.4.0（2026-11-16 公開）。
  - `jose` の最新は 6.3.0（2026-12-05 公開）。今入っている 6.2.19 のままにする（R-24）。
- **実験**（`scratchpad`。このリポジトリには残さない）
  1. **Firebase の SDK の大きさ**: ログインに使う関数だけを esbuild 0.25 でブラウザ向けに束ねた。
     - 使った関数: `initializeApp`・`initializeAuth`（`browserSessionPersistence`・`browserPopupRedirectResolver`）・`GoogleAuthProvider`・`signInWithRedirect`・`getRedirectResult`・`signOut`。
     - 大きさ: 縮めて 170KB、gzip で 34KB、brotli で 30KB。
  2. **sessions テーブルを足すマイグレーション**: `prisma migrate diff --from-schema prisma/schema.prisma --to-schema <sessions を足したもの> --script` の出力を見た。
     - 出力は `CREATE TABLE "sessions"`（参照は `ON DELETE NO ACTION ON UPDATE NO ACTION`）と、索引2つの `CREATE INDEX` だけ。
     - **テーブルの作り直し（`DROP TABLE`）は無い**。`users` に関係のフィールド（`sessions Session[]`）を足しても、`users` は変わらない。
  3. **workerd（`@cloudflare/vitest-plugin`）での文字の数え方**:
     - `Intl.Segmenter`（書記素）が使える。家族の絵文字（ZWJ でつないだもの）を1文字、「が」と結合文字を1文字と数えた。
     - `crypto.subtle.digest("SHA-256")` も使える。

## Selections for Gate 1（関門1で Nao が承認するもの）

### S-01 ログインの方式（リダイレクト方式かポップアップ方式か）

- **おすすめ**: **リダイレクト方式**（`signInWithRedirect`）。流れは次のとおり（細部は R-09）。
  1. 「Googleログイン」を押すと、その画面から Google のアカウントの選択に移る。
  2. 選ぶと、Google ログインを始めた画面に戻る。
  3. 戻った画面のブラウザ側のコードが、ID トークンをサーバーに送ってセッションを作る。
  4. 戻り先（Q-005）に移り、成功の知らせが出る。
- **理由**
  - **押した後のブラウザの制限に当たらない**。
    - Firebase の SDK（gzip で 34KB）は、すべての画面で読み込むと重い。押したときに読み込む（R-09）。
    - ポップアップ方式で、押してから SDK を読み込むと、窓を開くのが押した操作の直後でなくなる。そのため、Safari などのポップアップを止める仕組みに止められうる。止められないようにするには、SDK を前もって読み込んでおく必要がある。
    - リダイレクト方式は画面を移るだけなので、読み込みを待ってからでも止められない。
  - **スマホで使いやすい**。
    - 利用者はスマホが多い見込み（西成で飲み歩くときに使う）。
    - ポップアップ方式は、スマホでは新しいタブが開く。戻るときにタブが残るなど、慣れない人には分かりにくい。
    - Firebase の文書も、スマホではリダイレクト方式を勧めている。
  - **T12 で両方式とも動いた**ので、使い勝手と作りの簡単さで選べる。
    - リダイレクト方式で要る「第三者の保存領域の制限」への対策（同じオリジンの `/__/auth/*` の中継）は、F3 で作る（FR-025）。
    - 中継は Firebase の文書のリダイレクト方式の勧め（"Best practices for using signInWithRedirect"）の3つ目の方法に当たる。
  - **SC-009 を満たす**: ヘッダーの「Googleログイン」を1回押し、Google でアカウントを選ぶだけで済む。
- **欠点**
  - 画面を2回移る（Google へ行き、戻る）。戻った画面が一度出てから、戻り先へ移り直す。
    - 移り直すまでの間（1秒ほどの見込み）は、処理中の表示を出す。文言が要るなら、実装の中で出して Nao が承認する。
  - Google の画面で取り消して戻ったときも、画面を1回読み直す。
- **比べた案**
  - **ポップアップ方式**（`signInWithPopup`）
    - 今の画面のまま進み、作りの流れ（押す → 窓 → トークン）が単純。
    - ただし、上の止められる心配を避けるために、SDK をすべての画面（ログインしていない訪問者）で前もって読み込むことになる。
    - スマホではタブが開く。
  - **両方の併用**（パソコンはポップアップ、スマホはリダイレクト）: 2つの流れを作ってテストすることになる。得られるものが少ない。
  - **ログインの画面（`/login`）を必ず通す**（ヘッダーのボタンは `/login` へ移るだけにし、`/login` で SDK を前もって読み込んでポップアップを開く）: 押す回数が2回になり、SC-009 に合わない。

### S-02 D-029 の決め直し（入口の 403 と、F1 の 400、画面のデータの URL）

D-029 は、F1 で React Router の仕組みにより現行と違う振る舞いになった2点。

- (1) 他のオリジンからの GET・HEAD 以外の要求を、画面に渡す前に 400（素の文字）で拒む。
- (2) 画面のデータの URL（`/<画面>.data`。ブラウザでの移動に使う）が応答する。GET は 200、GET・HEAD 以外は 405。

- **おすすめ**
  - **(1) は入口の 403 に置き換わる**（FR-024）。
    - 入口の CSRF の確かめ（R-17）が React Router より前に働く。そのため、`Origin` がサイトと違う要求は、入口で 403（素の文字、セキュリティヘッダーつき）になる。React Router の 400 には届かない。
    - React Router の確かめ（`throwIfPotentialCSRFAttack`）は、そのまま二重目の守りとして残す。設定で外さない。
    - `Origin` があってサイトと同じ要求は、React Router の確かめも通る。
    - 403 の本文は素の文字（`Forbidden`）にする。
      - F1 の `specs/001-foundation/contracts/http.md` は「サイトの枠、表示言語」を見込んでいた。ただし、確かめは React Router より前に行うので、画面を描かない（今の 400 と同じ扱い）。
      - ふつうの利用者の操作では出ない（他のサイトから送らせたときだけ）。
  - **(2) はそのまま**にする。
    - 画面のデータの URL は、React Router がブラウザでの移動と、その場の編集の送信（`useFetcher`）に使う。止めるとサイトの中の移動が壊れる。
    - F3 から、状態を変える要求の `.data`（例: `POST /profile.data`）も、入口の CSRF の確かめを通る。
    - ログイン中だけに見せるデータ（マイページの名前）は、`.data` でも、そのセッションの Cookie が無ければ返さない（ログインへの誘導になる）。
    - ログイン中の応答には `Cache-Control: private, no-store` を付ける（R-04）。
  - 差分台帳 D-029 を、関門1の承認の後に、次のとおり直す。
    - (1): 「他のオリジンからの GET・HEAD 以外の要求は、入口で 403（F3 から。F1 は 400）」。
    - (2): 「`.data` の URL はそのまま応答する」。
    - あわせて、F1 の `specs/001-foundation/contracts/http.md` の該当の行と、`docs/architecture.md` 3 節も直す。
- **理由**
  - 憲法 III と architecture.md 7 節が決めた CSRF の守り（Origin と Sec-Fetch-Site で 403）を、そのまま入口に置ける。
  - (1) の 400 と 403 の違いは、ふつうの利用者には見えない（他のサイトのフォームから送らせたときだけ）。状態コードを 1 つにそろえられる。
  - (2) を止める手段（入口で `.data` を 404 にする）は、React Router の仕組みを壊す。現行に無い URL が応答すること自体は害が無い（中身は同じ画面のデータ）。
- **比べた案**
  - **入口の 403 を置かず、React Router の 400 だけに頼る**
    - React Router の確かめは、`Origin` が無い要求（古いブラウザ、一部の拡張機能）を通す。
    - `/__e2e/login`・`/auth/session` など、画面の経路の外の口には効かない。
    - architecture.md 7 節の `Sec-Fetch-Site` の確かめも無い。
  - **React Router の確かめを設定で外し、入口の 403 だけにする**: 守りが1つ減るだけで、得るものが無い。
  - **root の middleware で確かめ、403 をサイトの枠のエラーページ（表示言語）で出す**: React Router の確かめが middleware より前に働くと、`Origin` の違う要求は今の 400 のままになり、状態コードがそろわない。入口の1か所で確かめるほうが、漏れが無く、テストも入口の関数だけで済む。
  - **`.data` の URL を入口で 404 にする**: サイトの中の移動とその場の編集が動かなくなる。

### S-03 Firebase の設定の置き場（API キーを secret に）

Firebase の設定は3つある。

| 値 | 中身 | 秘密か |
| --- | --- | --- |
| プロジェクトの ID | ID トークンの aud と iss の確かめ（サーバー）と、ブラウザの SDK に渡す | 秘密ではない |
| authDomain | 中継先（`<プロジェクト>.firebaseapp.com`）。サーバーだけが使う。ブラウザの SDK には自サイトのホストを渡す | 秘密ではない |
| Web の API キー（`AIza…`） | ブラウザの SDK に渡す | 秘密ではない（Firebase の文書） |

- **おすすめ**
  - **API キーは Workers の secret `FIREBASE_API_KEY`** に置き、サーバーが HTML に入れる。Maps のブラウザ用キー（`MAPS_BROWSER_KEY`。2026-12-05 の決定）と同じにする。
    - staging は、マージの後に Nao が Cloudflare のダッシュボードか `wrangler secret put` で入れる。手元は `.dev.vars`（無くてよい）。
  - **プロジェクトの ID と authDomain は `wrangler.jsonc` の `vars`**（環境ごと）に置く。
    - staging の値は、試作のブランチ `poc/staging` の `wrangler.jsonc` と同じ。
    - 本番は、T26 で本番用の Firebase のプロジェクトを作ってから足す。
    - 値が無い環境では、ログインの口（`/auth/session`）と中継（`/__/auth/*`）は 404 になる。ボタンを押すと失敗の知らせが出る（R-09）。
  - architecture.md 7 節の「Firebase の Web 設定は `vars` に置く」と 9 節を、この形に直す。
- **理由**
  - API キーは、ブラウザに渡るので秘密ではない。ただし、public のリポジトリに `AIza…` の形の値を書くと、次の困りごとがある。
    - GitHub の秘密情報の検査が警告を出す。
    - CLAUDE.md の「ステージした差分に `AIza` が無いことを確かめる」と食い違う。
  - Maps のキーと扱いをそろえると、決まりが1つで済む（「`AIza…` はリポジトリに書かない」）。
  - プロジェクトの ID と authDomain は、ログインの証明の確かめに要る値で、テスト（`test/node/wrangler-config.test.ts`）で約束を確かめやすい。
- **比べた案**
  - **3つとも `vars`**（architecture.md 7 節の今の決まり。試作の `poc/staging` はこれ）: 手順はいちばん少ない。ただし、上の検査の警告と、決まりの食い違いが残る。
  - **3つとも secret**: 秘密でない値まで secret になり、wrangler の設定から読めない。テストで約束を確かめにくい。

## Technical Decisions（Nao の判断が要らないもの）

### R-01 旧ユーザーとの紐付けと、新しいユーザーの作成（FR-002・FR-003・FR-005）

- **紐付けは Google アカウントの ID（`users.google_sub`）だけで行う**。`users` に列を足さない（`firebase_uid` を持たない）。
  - Google アカウントの ID は、ID トークンの `firebase.identities["google.com"][0]`（数字だけ。`^[0-9]{1,64}$` を確かめる）から取る。
  - Firebase の利用者の番号（`sub`）は、Firebase のプロジェクトごとに違う。staging と本番でプロジェクトを分けるので、同じ人でも違う値になる。Google アカウントの ID は、プロジェクトに依らず同じ。
  - 試作（`poc/local`）は `firebase_uid` の列を足したが、作り直しが要らないとはいえ、要らない列を足さない。
- **作りの文**（1つの `batch()`。R-05）
  1. `INSERT INTO users (name, google_sub, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (google_sub) DO NOTHING`
     - 名前は、Google のアカウントの名前（トークンの `name`）の先頭の 50 文字（書記素で数える。R-15）。
     - 既にいるユーザーの名前は変えない（現行も2回目以降は取り直さない）。
  2. `INSERT INTO sessions (id_hash, user_id, created_at, expires_at) SELECT ?, id, ?, ? FROM users WHERE google_sub = ?`
  3. （ログインの前のセッションの Cookie があれば）`DELETE FROM sessions WHERE id_hash = ?`
  - 2 が 1 行を作らなかったら、ログインの失敗にする（起きない見込み）。
  - 1 で同じ `google_sub` がぶつかっても、2 が既にいるユーザーにセッションを作る。同時の初回ログインでもユーザーは1人だけになる（SC-001）。D1 は書き込みを1つずつ順に行う。
- **Google のアカウントの名前が無い・空白だけのとき**: 1 の文を除いて、2 と 3 だけを流す。
  - 旧ユーザーなら、そのままログインする（名前は D1 のもの）。
  - 新しい人なら、2 が 0 行になるので、ログインの失敗にする（spec の Edge Cases）。
- **メールアドレス**: トークンの `email` は読まない。どこにも保存せず、ログにも出さない（C-018、FR-003）。
- **新しいユーザーの番号**: `AUTOINCREMENT` の番号の記録（F2 の取り込みが旧番号の続きまで上げた）の続きになる。

### R-02 sessions テーブル（FR-021〜FR-023、data-model.md）

| 列 | 型 | 中身 |
| --- | --- | --- |
| `id_hash` | TEXT の主キー | セッション ID の SHA-256（16進の 64 文字） |
| `user_id` | INTEGER、`users.id` を参照（`NO ACTION`） | 持ち主 |
| `created_at` | DATETIME（`+00:00` の ISO 8601） | 作った日時 |
| `expires_at` | DATETIME（同上） | 有効期限 |

- 索引: `user_id`（ユーザーを消すときに要る。消す機能は今は無い）、`expires_at`（期限切れの削除）。
- メールアドレス・IP アドレス・利用者エージェント・ID トークンは持たない（憲法 III）。
- マイグレーションは `migrations/0002_sessions.sql`。`prisma migrate diff --from-schema <直前> --to-schema prisma/schema.prisma --script` で作る。
  - 実験 2 のとおり、作り直しは無い（決まった文は要らない）。
  - CLAUDE.md の注意どおり、出力に `CREATE TABLE` があることを確かめる。
- 試作の `migrations/0002_sessions.sql` は、参照が `RESTRICT`、日時が INTEGER だった。F2 の決まり（`NO ACTION`、ISO の文字列）に合わせて作り直す。

### R-03 セッション ID・Cookie・期限の延長（FR-021・FR-022、C-009）

- **セッション ID**
  - `crypto.getRandomValues` の 32 バイトを base64url にする（43 文字。試作と同じ）。
  - D1 には `SHA-256(セッション ID)` の16進だけを入れる。
  - Cookie の値が `^[A-Za-z0-9_-]{43}$` でなければ、D1 に問い合わせずにログインしていないものとし、Cookie を消す。
- **Cookie**: `__Host-session=<セッション ID>; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`（30 日）。
  - 手元（`http://localhost`）でも `Secure` を付ける（F1 のフラッシュの Cookie と同じ。Chromium は localhost を安全なものとして扱う）。
- **期限の延長**（最後に使ってから 30 日、書き込みは1日に1回まで）
  - 読み取り（R-04）で、`expires_at` が「今 + 29 日」より前なら（前に延ばしてから1日を過ぎていれば）、延ばす。
  - 文は `UPDATE sessions SET expires_at = ? WHERE id_hash = ? AND expires_at < ?`（`?` は「今 + 30 日」、ハッシュ、「今 + 29 日」）。
    - 同じ時に2つの要求が来ても、条件つきなので書くのは1回。
    - 列を足さずに、1日に1回に抑えられる。
  - 延ばしたときは、同じ応答で Cookie も `Max-Age=2592000` で付け直す（Cookie の期間を D1 の期限に合わせる）。
- **無効なセッション**（期限切れ、D1 に無い、ユーザーの行が無い）: ログインしていない訪問者として扱い、応答で Cookie を消す（`Max-Age=0`）。エラーにしない。
- **ログインのたびに新しい ID**: 前のセッションの Cookie があれば、その行を消す（R-01 の文 3）。

### R-04 セッションの読み取りと、要ログインの判定（FR-007・FR-010〜FR-012）

- **root の middleware で毎回読む**。
  - Cookie → 形の確かめ → ハッシュ → `SELECT users.id, users.name, sessions.expires_at FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.id_hash = ? AND sessions.expires_at > ?`。
  - 結果（ログイン中のユーザーの番号と名前、または無し）を、React Router の context（`userContext`）に入れる。
  - 延長（R-03）も、この middleware が行う。
  - フラッシュの middleware（F1）と同じく、`next()` の後に応答へ `Set-Cookie` を足す。
- **root の loader** は、ヘッダーのために「ログイン中か」を返す（名前は返さない）。
  - ログインしていないときは、ブラウザの Firebase の設定（プロジェクトの ID と API キー。S-03）も返す。秘密ではない。
- **要ログインの判定**: `app/lib/auth/require-user.server.ts` の `requireUser(context, request, returnTo?)`。
  - ログイン中ならユーザーを返す。
  - そうでなければ、`/login?locale=<言語>&return_to=<戻り先>` への 302 を投げる。
  - 戻り先: GET なら要求のパスとクエリ。状態を変える要求なら、呼ぶ側が画面の URL（例: `/profile?locale=en`）を渡す（FR-011）。
  - F4・F5 の経路も同じ関数を使う（FR-012）。
- **ログイン中の応答のキャッシュ**: ログイン中（context にユーザーがいる）の応答に、`Cache-Control: private, no-store` を付ける（既に付いていれば変えない）。
  - 共有の端末で、ログアウトの後に「戻る」で前のログイン中の画面を出さないため。
  - 現行の Rails の既定（`private, max-age=0, must-revalidate`）より強い。HTTP のヘッダーの細部なので、差分台帳には足さない。
- ログインしていない訪問者の画面（F1 の画面）の応答は、今のまま。

### R-05 D1 の読み書きの道具（`env.DB` と Prisma の使い分け）

- **セッションと紐付けは `env.DB` を直接使う**（`app/lib/auth/session.server.ts`・`link-user.server.ts`）。
  - セッションの読み取りは、すべての画面の要求で動く。CPU 10ms の枠を、F4 以降の画面の描画に残すため、Prisma を読み込まない。F2 の定期の処理と同じ理由。
  - 紐付けとセッションの作成は、1つの `batch()` にまとめる（R-01。`INSERT … ON CONFLICT … DO NOTHING` と `INSERT … SELECT` は Prisma で書けない）。
- **名前の更新は Prisma を使う**（`app/lib/db.server.ts` の `createDb`）。
  - 文は `user.updateMany({ where: { id: <ログイン中のユーザー> }, data: { name, updatedAt: <今> } })`。
  - 1 行の更新で、Prisma で素直に書ける。更新日時を今にする（architecture.md 14 節）。
  - **F3 は、要求の中で Prisma を使う最初の機能**。マージの後に staging で、名前の更新の要求の CPU 時間を Workers の metrics で見る（quickstart の 6）。
    - F4・F5 は画面の多くで Prisma を使う予定なので、早く測っておく。
    - 10ms に当たるなら、名前の更新を `env.DB` に替え（小さな変更）、F4 の plan に申し送る。
- 日時は `app/lib/db-datetime.ts` の `toDbDateTime`（`+00:00` の ISO 8601）で書く。文字列の大小で期限を比べる。

### R-06 ID トークンの確かめ（FR-019・FR-020、憲法 III）

`app/lib/auth/verify-id-token.server.ts`（試作の `poc/local` の作りを引き継ぐ）。

- **jose の `jwtVerify`** で署名と主な項目を確かめる。
  - `algorithms: ["RS256"]`。ヘッダーの `kid` で公開鍵を選ぶ（R-07）。知らない `kid` は拒む。
  - `audience`: プロジェクトの ID。
  - `issuer`: `https://securetoken.google.com/<プロジェクトの ID>`。
  - `requiredClaims`: `exp`・`iat`・`sub`・`auth_time`。
  - `clockTolerance`: 60 秒（時計のずれ）。
- **jose が確かめないものを、自前で確かめる**。
  - `iat` と `auth_time` が数値で、「今 + 60 秒」より後でない（未来の値を拒む）。
  - `sub` が 1〜128 文字の文字列。
  - `firebase.sign_in_provider` が `google.com`。
  - `firebase.identities["google.com"][0]` が `^[0-9]{1,64}$`（R-01）。
- **ログインから5分以内**: セッションを作る口（R-08）は、さらに `auth_time` が「今 − 300 秒」より後であることを確かめる（FR-020）。
  - 確かめの関数は `maxAuthAgeSeconds` を引数で受け、テストで境目を確かめる。
- **失敗の種類**（理由のコード）: `malformed`・`unsupported_alg`・`unknown_kid`・`bad_signature`・`expired`・`claim_invalid`・`not_google`・`stale_login`・`keys_unavailable`。
  - 応答とログには、理由のコードだけを出す（R-19）。トークン・本文の値・jose のエラーの `payload` は出さない。
- 時刻は引数で渡す（テストで差し替える）。

### R-07 Google の公開鍵の持ち方（FR-019）

`app/lib/auth/firebase-keys.server.ts`（試作と同じ作り）。

- **取得元**: Firebase の文書のとおり、`https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com`（X.509 の証明書。jose の `importX509` で読む）。
- **持ち方**: Worker の実行単位（isolate）のメモリに、`kid` → 鍵の対応で持つ。
  - 応答の `Cache-Control` の `max-age` の間は取り直さない（文書の指示）。
  - 同時の取得は1回にまとめる。
  - 知らない `kid` が来たら取り直すが、取り直しは 60 秒に1回まで（でたらめな `kid` で Google へ取りに行かせ続けられないように）。
  - 取得の時間切れは 5 秒。取れなければ `keys_unavailable`。
- **Cloudflare の Cache API や D1 には置かない**。
  - ログインは少なく、isolate ごとに1回取るだけで足りる。
  - 共有の置き場を作ると、書き換えられたときの守りまで考えることになる。
- **比べた案**
  - JWK の URL（`…/service_accounts/v1/jwk/securetoken@…`）と jose の `createRemoteJWKSet`: 証明書を読む手間が省ける。ただし、文書が示すのは X.509 の URL で、`createRemoteJWKSet` は `max-age` に従わない。
  - D1 に置く: 要求のたびに D1 を読み、書き換えの守りが要る。

### R-08 セッションを作る口（`POST /auth/session`。FR-020・FR-021）

- **URL**: `/auth/session`。
  - 現行の `/sessions`（R35・R36。作らない）、`/login`（R33）とぶつからない名前にした。
  - 中継の `/__/auth/*` とは別。
- **受けるもの**
  - `Content-Type: application/json` だけ。ほかは 415（他のサイトのフォームから送れる形式を受けない）。
  - 本文は 8,192 バイトまで（超えたら 413）。
  - 本文: `{ "idToken": string, "returnTo"?: string }`。形が違えば 400。
- **流れ**: 確かめ（R-06。5分以内）→ 紐付けとセッションの作成（R-01 の `batch()`）→ 応答。
- **応答**
  - 成功は 200 `{ "redirectTo": "<確かめた戻り先>" }`。
    - `Set-Cookie` を2つ付ける: セッションと、成功のフラッシュ（`oauth_login_success`。R-16）。
    - `Cache-Control: no-store` を付ける。
  - 失敗は 401 `{ "error": "<理由のコード>" }`。
    - 鍵が取れないときは 503。
    - ブラウザ側は、どれでも失敗の知らせを出す（R-09）。
- **GET など、POST 以外**: 404 のエラーページ（現行に無い URL と同じ）。
- **Firebase の設定が無い環境**: 404。
- **CSRF**: 入口の確かめ（R-17）を通る。JSON だけを受けることと、5分以内のログインだけを受けることで、さらに守る（architecture.md 7 節）。

### R-09 ブラウザ側のログインの流れ（FR-001・FR-004・FR-005、S-01）

- **SDK**: `firebase` 13.4.0 の `firebase/app` と `firebase/auth` だけ（R-24）。
  - `app/lib/auth/firebase-client.ts` に閉じ込め、押したとき（と、Google から戻ったとき）にだけ `import()` で読み込む。ふつうの画面の最初の JavaScript には入れない。
  - `initializeAuth(app, { persistence: browserSessionPersistence, popupRedirectResolver: browserPopupRedirectResolver })`。
  - `authDomain` には自サイトのホスト（`location.host`）を渡す（中継を使う。試作と同じ）。
- **始める**（ヘッダーのボタン、`/login` のボタン）
  1. アプリ内ブラウザなら、案内を出して止める（R-13）。
  2. Firebase の設定が無ければ、失敗の知らせを出して止める。
  3. 二重押しを防ぐ: ボタンを押せなくし、`sessionStorage` の印 `login.pending`（戻り先と始めた時刻）がもう新しくあれば何もしない。
  4. 印を書き、SDK を読み込み、`GoogleAuthProvider`（`prompt: "select_account"`）で `signInWithRedirect` する。
     - `prompt: "select_account"` は、共有の端末でログアウトした後に、別のアカウントを選べるようにするため。
- **戻ったとき**（root の `App` の副作用。印があるときだけ SDK を読み込む）
  1. 印が 10 分より古ければ、消して何もしない。
  2. `getRedirectResult` の結果で、次のとおりに分ける。
     - **結果がある**: `getIdToken()` → `POST /auth/session`。
       - 成功なら `location.replace(redirectTo)`（画面全体を読み直す。成功の知らせはフラッシュの Cookie で出る）。
       - 失敗なら、失敗の知らせ（R-16）。
     - **結果が無い**（Google の画面で取り消して戻ったなど）: 何もしない（FR-005。知らせを出さない）。
     - **SDK のエラー**: 取り消しの種類（`auth/user-cancelled`・`auth/redirect-cancelled-by-user` など）なら何もしない。ほかは失敗の知らせ。
  3. どの場合も、最後に `signOut` し、印を消す。
     - Firebase の側にログインを残さない。持つのは D1 のセッションだけ。
     - `browserSessionPersistence` なので、タブを閉じれば Firebase の保存も消える。
- **処理中の表示**: 戻ってから移り直すまで、ボタンの場所に処理中の印を出す。文言が要るなら、実装の中で出して Nao が承認する。
- **言語**: 戻り先に `?locale=` が入っているので、移った先はログインを始めたときの言語（FR-004）。

### R-10 戻り先の確かめ方（FR-004、Q-005）

`app/lib/auth/return-to.ts`（サーバーとブラウザの両方で使う純粋な関数）。

- **受け付ける**: `/` で始まり、`//` と `/\` で始まらず、`\` と制御文字を含まない文字列。
  - 長さは 2,048 文字まで。
  - さらに、`new URL(値, サイトのオリジン)` のオリジンがサイトのオリジンと同じであること。
- **返す**: パスとクエリだけ（`#` から後ろは捨てる）。
- **受け付けないもの**（トップの `/?locale=<言語>` にする）
  - 上の形に合わないもの。
  - `/login`・`/auth/`・`/__/`・`/__e2e/`・`/logout` で始まるもの（ログインの繰り返しと、内部の口へ移さないため）。
- **パラメータの名前**: `return_to`（`/login?return_to=%2Fprofile%3Flocale%3Den&locale=en`）。
- テスト: ほかのサイト、`//evil.example`、`/\evil.example`、`javascript:`、エンコードした `//`（`%2F%2F`）、制御文字、長すぎる値、内部の口、正しい値。

### R-11 `/login` と旧 URL（FR-033・FR-034、C-002）

- `/login`（GET）
  - ログインしていなければ、ログインの画面を出す（見出し・短い説明・「Googleログイン」。文言は実装の中で出し、Nao が承認）。
  - ログイン済みなら、`return_to`（R-10 で確かめたもの）か、トップ（`/?locale=<言語>`）へ 302 で移す（spec の Edge Cases）。
- `/login` の GET 以外（現行の `POST /login`。R34）: 作らない。404 のエラーページ（D-X01。F1 の 405 → 404 の仕組み）。
- `/oauth/google`（GET）: `/login?locale=<言語>` へ 302 で移す（FR-034）。
  - 302 にするのは、現行の URL が「ログインを始める」操作の口で、ずっと残す資源ではないため。ブラウザに覚えさせない。
  - ほかのプロバイダー（`/oauth/twitter` など）は 404。現行にも設定が無い。
- `/oauth/callback`: 作らない。GET も POST も 404 のエラーページ。

### R-12 JavaScript が無いときのログインのボタン（spec の Edge Cases）

- ヘッダーの「Googleログイン」は、`/login?locale=<言語>&return_to=<今の画面>` への**リンク**にする。
  - JavaScript が動いていれば、押したときにリンクの移動を止めて、その場で Google ログインを始める（R-09。SC-009 の1回）。
  - JavaScript が無ければ（まだ動き出していないときも）、`/login` に移る。
- `/login` の画面
  - ボタンは、画面が動き出すまで押せない（`disabled`）。
  - `<noscript>` で「ログインには JavaScript が要る」旨の短い案内を出す（文言は実装の中で出し、Nao が承認）。
- 差分台帳 C-001 に「Google ログインには JavaScript が要る（現行の GET のリンクは JavaScript なしで動いた）」を書き足す（spec の Assumptions。この plan で足した）。

### R-13 アプリ内ブラウザの判定（FR-006、A-002）

`app/lib/auth/in-app-browser.ts`（ブラウザ側で `navigator.userAgent` を見る純粋な関数）。

- **対象**（利用者エージェントの文字列に、次のどれかを含む）
  - X: `Twitter`
  - LINE: ` Line/`
  - Instagram: `Instagram`
  - Facebook: `FBAN`・`FBAV`・`FB_IAB`
  - TikTok: `BytedanceWebview`・`musical_ly`
  - Android の WebView 一般: `; wv)`
- **iOS の WebView 一般**（`Safari/` を含まない、など）は対象にしない。
  - ホーム画面に置いたサイトなどを誤って止めるおそれがある。
  - 見逃しても、Google のエラーの画面が出るだけで、今より悪くならない。誤って止めるとログインできなくなる。
- 押したときに判定する（サーバーでは判定しない。描画の食い違いを作らない）。案内は、ボタンの近くに、表示中の言語で出す。
- 一覧は1か所に置き、単体テストで代表の文字列を確かめる（合成の文字列。実在の人の値ではない）。
- マージの後に、Nao のスマホの X のアプリで staging を開けるなら、案内が出るかを見る（quickstart の 6。Cloudflare Access の内側なので、できなければ公開の後に回す）。

### R-14 ログアウト（FR-008・FR-009、R32）

- **口**: `/logout`。POST（ヘッダーの `<Form method="post">`）と DELETE（現行の R32）を受ける。GET は 404 のエラーページ（状態を変える操作を GET で作らない）。
- **流れ**
  1. その要求の Cookie のセッションの行を消す（`DELETE FROM sessions WHERE id_hash = ?`）。ほかの端末・ほかのユーザーのセッションは変えない。
  2. Cookie を消す。
  3. 成功のフラッシュ（`user_sessions_logout_success`）を付ける。
  4. `/?locale=<言語>` へ 303 で移す。
  - ログインしていないときも同じ（1 は何もしない）。
- **Firebase の側**: ログインの直後に `signOut` しているので（R-09）、ログアウトで Firebase に触らない。Google のアカウント自体のログイン（accounts.google.com）は、このサイトでは終えない（ほかのサイトに影響するため）。
- 言語は、ヘッダーのフォームの `action` に今の言語を付けて渡す（`/logout?locale=en`）。

### R-15 マイページと名前の更新（FR-013〜FR-018、C-020）

- **経路**
  - `/profile`（GET の loader と、名前の更新の action）
  - `/profile/edit`（GET。名前の編集のフォームだけの画面。JavaScript が無いとき用）
  - どちらも `requireUser`（R-04）。
- **その場の編集**: `/profile` の画面の中で、「名前を編集」を押すと入力欄と「更新」を出す。
  - 送信は `useFetcher` の `<fetcher.Form method="post" action="/profile?locale=<言語>">`。
  - 成功すると action が 303 で `/profile?locale=<言語>` に移す。
    - React Router が、画面全体を読み直さずに、loader を読み直す。
    - 名前が変わり、フラッシュの Cookie から成功の知らせが出る。
  - 移った後は、入力欄を閉じて表示に戻す。何度でも続けられる（D-012）。
- **JavaScript が無いとき**: `/profile/edit` のフォームが、同じ action へ送る（ふつうの POST）。成功すれば 303 で `/profile` に移る。
- **action が受けるもの**
  - 方法は POST・PATCH・PUT（R22 は PATCH/PUT。HTML のフォームは POST）。ほか（DELETE など）は 404。
  - 値は `user[name]` だけを読む（ほかの値は読まない。番号などでユーザーを指定できない。FR-018）。
- **検証**
  - 前後の空白を除いて空なら失敗。
  - 書記素の数（`Intl.Segmenter`。実験 3）が 50 を超えたら失敗（C-020）。
  - 保存するのは、入力どおりの値（前後の空白も含む。現行と同じ）。
- **失敗**: 422。入力した値の入ったフォームをもう一度出し、失敗の知らせ（`profiles_update_danger`。R-16）を出す。
- **更新の文**（R-05）: ログイン中のユーザーの行だけ。更新日時を今にする。
  - 0 行なら（ユーザーの行が無い）、ログインしていないものとして誘導する。
- **文字の数え方を書記素にした理由**
  - 利用者が見る「1文字」と合う。家族の絵文字や結合文字を、途中で切らない。
  - Google の名前を 50 文字で切るときも、書記素の切れ目で切る。
- **入力欄に `maxlength` を付けない**: ブラウザの `maxlength` は UTF-16 の数で数え、書記素の数と合わない。上限はサーバーの検証で守る。
- 失敗の理由を知らせに出すことは、Issue #17 で後で考える。

### R-16 フラッシュの出し方（FR-004・FR-005・FR-008・FR-015・FR-016、D-003）

- **足すキー**（`app/i18n` の `flash.messages`。現行の訳語のキーを、`.` を `_` に替えた名前で引き継ぐ。F1 の Cookie のキーは `[a-z0-9_]` だけ）

  | キー | 種類 | 日本語 | 英語 | 現行のキー |
  | --- | --- | --- | --- | --- |
  | `oauth_login_success` | success | Googleアカウントでログインしました | Logged in with Google account | `oauth.login_success` |
  | `oauth_login_failure` | danger | Googleアカウントでのログインに失敗しました | Failed to log in with Google account | `oauth.login_failure` |
  | `user_sessions_logout_success` | success | ログアウトしました | Logged out | `user_sessions.logout_success` |
  | `profiles_update_success` | success | プロフィールを更新しました | Profile updated successfully | `profiles.update.success`（日本語は誤記の `plofiles`。D-003） |
  | `profiles_update_danger` | danger | プロフィールの更新に失敗しました | Failed to update profile | `profiles.update.danger` |

- **画面を移るとき**（ログインの後、ログアウトの後、名前の更新の成功）: F1 の Cookie（`flash`）で、移った先の画面に出す。
- **画面を移らないとき**: Cookie では出せないので、root の知らせの場所に、その場で出す。
  - 該当するのは、名前の更新の失敗（422）と、ブラウザ側のログインの失敗（R-09）。
  - **ふつうの POST の 422**: action が、F1 の `flashContext` に失敗の知らせを入れる。同じ要求で root の loader が返すので、そのまま出る。
  - **その場の編集の 422** と **ブラウザ側のログインの失敗**: root の `App` に、ブラウザ側の知らせを1つ渡す口（React の context。`useClientFlash()`）を足す。
    - 渡せるのは、上の種類とキーだけ（型で縛る）。
    - 次にサイトの中で移動したら消す。
- 知らせの見た目と読み上げは、F1 の `FlashMessage` をそのまま使う（D-019・D-020）。

### R-17 CSRF の確かめ（FR-024、architecture.md 3 節・7 節）

`workers/csrf.ts` の `isSameOriginRequest(request)`。入口（`workers/handler.ts`）の、中継の後・React Router の前で呼ぶ。

- 対象: GET・HEAD 以外のすべての要求（`.data`、`/auth/session`、`/logout`、`/__e2e/login`、存在しない URL も含む）。
- 通す条件
  - `Origin` があるとき: `Origin` が要求の URL のオリジン（`new URL(request.url).origin`）と同じこと。`Origin: null` は通さない。
  - `Origin` が無いとき: `Sec-Fetch-Site` が `same-origin` であること。
- どちらでもなければ、403（素の文字 `Forbidden`）を返す。応答は入口の 5（セキュリティヘッダーと要求のログ）を通す。
- サイトのオリジンを設定（`SITE_ORIGIN`）でなく、要求の URL から取る。
  - 手元（`localhost:5173`）、E2E（`localhost:4173`）、staging、本番で同じに動き、設定の値が1つ減る。
  - Workers の要求の URL のホストは、Cloudflare が経路を決めたホストなので、利用者のブラウザから偽れない。
- HTTP の要求は、入口の 1 で先に HTTPS へ転送される（308）。
- 状態を変える操作は GET で作らない（ログアウトも POST・DELETE。R-14）。

### R-18 `/__/auth/*` の中継（FR-025、architecture.md 7 節）

`workers/auth-proxy.ts`（試作 `poc/staging` の `auth-proxy.server.ts` を引き継ぐ）。入口の 2 で、CSRF の確かめより前に呼ぶ。

- **中継先**: `https://<FIREBASE_AUTH_DOMAIN>/__/auth/<残りのパス>?<クエリ>`。
  - パスを正規化した後も `/__/auth/` の下であることを確かめる（`..` で外に出させない）。
- **方法**
  - GET と HEAD だけを中継する。
  - ほかは 405（`Allow: GET, HEAD`。素の文字）を返し、中継先に送らない。
    - 自サイトが作る応答なので、自サイトのセキュリティヘッダーを付ける。
    - 404 にしない。現行に無い新しい口で、現行との同等性の対象でないため。
- **要求のヘッダー**: `accept`・`accept-language`・`user-agent`・`if-none-match`・`if-modified-since` だけを渡す。Cookie と認証ヘッダーは渡さない。
- **リダイレクト**: たどらない（`redirect: "manual"`）。`Location` が authDomain を指すときだけ、自サイトのオリジンに書き換える。
- **応答のヘッダー**
  - `set-cookie`・`connection`・`keep-alive`・`transfer-encoding`・`alt-svc` を落とす。
  - `Cache-Control: no-store` を付ける。
  - **中継先のセキュリティヘッダーは上書きせず、自サイトのセキュリティヘッダーも足さない**（試作と同じ。T12 で動いた形）。
- **時間切れ**: 10 秒。中継先に届かなければ 502（素の文字）。
- **ログを出さない**: 要求のログの行も、失敗のログの行も出さない。
  - Cloudflare は、`console.log` の行に、要求の URL をクエリごと付ける（architecture.md 8 節）。
  - 中継の URL のクエリには、Google の認可の値（`code` など）が入る。
- **Firebase の設定（authDomain）が無い環境**: 中継せず、React Router に渡す（F1 と同じ 404）。

### R-19 ログ（FR-003・FR-026、architecture.md 8 節）

- **要求のログ**（F1 の `type: "request"`）
  - 項目は変えない（`path` はクエリを除く）。
  - `/__/auth/*` だけは出さない（R-18）。
- **ログインとログアウトの行**（足す）: `{"type":"auth","event":"login"|"login_failed"|"logout","reason"?: <理由のコード>,"newUser"?: boolean}`。
  - 番号・名前・Google アカウントの ID・メールアドレス・セッション ID・トークンは出さない。
  - staging でログインが失敗したときに、理由のコードで原因を絞るため。
- **定期の処理の行**（足す）: `{"type":"scheduled","job":"session-cleanup","ok":boolean,"deleted":<件数>,"ms":<壁時計>}`。
- **出さないもの**（憲法 III。テストで確かめる）: メールアドレス、Google アカウントの ID、セッション ID、Cookie、ID トークン、トークンの本文、`/__/auth/*` の URL。
  - 確かめの失敗の詳細（jose のエラーの `payload` など）は、ログにも応答にも渡さない。理由のコードに替える。
- ログの文字列の中に、トークンの形（`eyJ` で始まる3つの部分）と、テストで使ったセッション ID・合成の Google アカウントの ID が無いことを、テストで確かめる。

### R-20 期限切れのセッションの削除（FR-023、C-009）

- **同居させる**: F2 の定期の処理と同じ Cron（staging と本番、毎時 23 分 UTC）で動かす。
  - Cron の数（アカウントで5つまで）を増やさない。
  - `workers/app.ts` の `scheduled` が、座標の更新（`refreshLocations`）と削除（`workers/session-cleanup.ts` の `cleanupSessions`）を順に呼ぶ。
  - 片方が失敗しても、もう片方は動かす（それぞれ `try`/`catch`）。
- **文**: `DELETE FROM sessions WHERE id_hash IN (SELECT id_hash FROM sessions WHERE expires_at <= ? ORDER BY expires_at LIMIT 1000)`（1回に 1,000 件まで。D1 の問い合わせ1つ）。
  - 期限切れが 1,000 件を超えることは、今の利用者数では起きない見込み。超えても、次の回に続きを消す。
- Places のキーが無くても、削除は動く（座標の処理が早く終わるだけ）。
- 手元では `pnpm dev` の `/cdn-cgi/local/scheduled` で呼べる。

### R-21 テスト用ログインと、ビルドの検査（FR-028・FR-029、憲法 VI）

- **口**: `POST /__e2e/login`。
  - 本文は JSON `{ "googleSub": string, "name"?: string, "returnTo"?: string }`。
  - ID トークンの確かめだけを飛ばし、ふつうのログインと**同じ関数**で紐付けとセッションの作成を行う（R-01・R-03）。
  - 応答も `/auth/session` と同じ（`{ redirectTo }`、セッションとフラッシュの Cookie）。
  - これで、旧ユーザー（合成データの `googleSub`）と新しい人の両方を E2E で通せる。
- **ビルドに入れない**（3重に守る）
  1. **経路の表**（`app/routes.ts`）は、ビルドの時に `process.env.CLOUDFLARE_ENV === "e2e"` のときだけ、この経路を足す。ほかのビルドには、経路のファイルが入らない。
  2. **経路の中**でも `APP_ENV` が `e2e` でなければ 404 にする（F1 の `/__e2e/server-error` と同じ）。
  3. **ビルドの出力の検査**（`scripts/check-build-artifacts.ts`。Node）
     - `build/` の下のすべての文字のファイルに、目印（`__e2e/login` と、E2E 用のブラウザ側の部品の目印の文字列）が無いことを確かめる。
     - 見つかれば、ファイルの名前だけを出して失敗する。
- **ブラウザ側の差し替え**
  - E2E のビルドでだけ、Vite の `resolve.alias` で、`firebase-client.ts`（ID トークンを得るところ）を E2E 用の部品に差し替える。
  - E2E 用の部品は、Playwright が `localStorage` に入れた指示（ログインする合成のユーザー、取り消し、失敗）に従う。
    - 成功の指示なら、`/__e2e/login` に送る。
    - 失敗の指示なら、でたらめなトークンを本物の `/auth/session` に送る（401 の経路を通す）。
  - そのほか（ボタン、二重押し、アプリ内ブラウザ、印、戻り先、移動、知らせ）は、本物と同じコードを通る。
- **検査の置き場**
  - CI の `check` のジョブ: 今の `pnpm build` を `CLOUDFLARE_ENV=production pnpm build` に替え、その後に検査を流す。
  - CI の `e2e` のジョブ: E2E のビルドの後に、同じ検査を「目印がある」ことを確かめる向きで流す。目印の名前がずれて、検査が素通りになるのを防ぐ。
  - `scripts/deploy.sh`: ビルド（1/4）の直後に流し、見つかればマイグレーションの前に止まる（staging と本番の実際のビルドを毎回確かめる）。
- 鍵（テスト用の署名の鍵）は作らない。ID トークンの確かめは、Vitest で、テストの中で作った鍵の組を確かめの関数に渡して確かめる（R-23）。

### R-22 Workers Free の上限と CPU の見積もり（T7、憲法 Technology & Platform Constraints）

| 要求 | CPU の見積もり | 外部への問い合わせ（上限 50） |
| --- | --- | --- |
| ログイン中の画面（セッションの読み取り） | 今の画面 + 1ms 未満（SHA-256 は WebCrypto で µs。D1 の待ちは CPU に数えない） | D1 1〜2（読み取りと、1日1回の延長） |
| `POST /auth/session` | 1〜5ms（JSON、RS256 の確かめは WebCrypto。公開鍵を取り直したときだけ `importX509` の証明書の読み込みに 1〜3ms） | 公開鍵 0〜2、D1 1（`batch()`） |
| `/__/auth/*` の中継 | 1ms 未満（本文はそのまま流す） | 1 |
| 名前の更新（Prisma） | **分からない**（Prisma の読み込みと文の組み立て。F3 で初めて要求の中で使う。R-05） | D1 1〜2 |
| 定期の処理（1回） | 数 ms（F2）+ 1ms 未満 | F2 の 22 + 1 = 23 |

- **上限に当たりそうなもの**: 名前の更新の Prisma だけが分からない。マージの後に staging の metrics で確かめ、当たるなら `env.DB` に替える（R-05）。
- **1日の要求の数**（Free は 10 万）: ログイン1回で、中継に 5〜8 回、`/auth/session` に1回。月 500 PV の見込みでは、ほぼ増えない。
- **Worker の大きさ**: サーバー側に足すのは jose（既に依存にある）と自前のコード。Firebase の SDK は静的ファイル（ブラウザ）で、Worker の大きさに入らない。
- **Firebase の費用**: Spark（無料）の Google ログインに、利用者の数の上限は無い（Identity Platform にしない）。0 円。
- **Google Maps Platform**: F3 は呼ばない。

### R-23 テストの作り（FR-032、憲法 VI）

- **単体（workerd の Vitest）**
  - ID トークンの確かめ: 正しいもの、各項目をひとつずつ外したもの、alg の差し替え、知らない kid、同じ kid で別の鍵、5分の境目。テストの中で鍵の組を作る。本物の公開鍵の読み込みは、試作のときに取った証明書を固定の資料として置く（公開の値）。
  - 公開鍵の持ち方: `max-age`、同時の取得、知らない kid の取り直しの間隔。`fetch` を差し替える。
  - セッション ID と Cookie の形、期限と延長の判定、戻り先の確かめ、名前の検証（書記素の数・空白）、アプリ内ブラウザの判定、CSRF の確かめ、中継の決まり。
- **結合（workerd のローカルの D1。D1 をモックにしない）**
  - 紐付け: 旧ユーザー、新しい人、名前が無いとき。同時の初回ログイン（`Promise.all` で2つ）で1人。
  - セッション: 作成、読み取り、延長が1日1回、ログアウトでその行だけが消える、期限切れの削除（1,000 件の上限）。
  - 名前の更新: 本人の行だけ。他人の行と未ログインでは変わらない（SC-003）。
  - 入口（`handleRequest`）: 403 の CSRF、中継、ログに出す行。
  - `batch()` の原子性: 紐付けとセッションの作成の途中の失敗で、何も残らないこと。
- **Node の Vitest**
  - `wrangler.jsonc` の約束: Firebase の `vars` が staging にあり、e2e と最上位に無いこと。API キーが `vars` に無いこと。
  - `app/routes.ts` が e2e のときだけテスト用ログインを含むこと。
  - ビルドの検査（`scripts/check-build-artifacts.ts`）。
- **E2E（Playwright）**: US1〜US6 の主な受け入れシナリオごとに1つ以上。
  - テスト用ログインと、ブラウザ側の差し替え（R-21）を使う。
  - 文言（訳語）・URL・状態コード・Cookie の属性・日本語と英語を確かめる。
  - アプリ内ブラウザは、Playwright の `userAgent` で与える。
- **合成データ**: E2E の前に `pnpm db:reset` の合成データ（`synthetic-user-000N`）を手元の D1 に入れる。E2E は合成データだけを使う。
- tasks.md では、ドメインロジックのテストのタスクを、その実装のタスクより前に置く。

### R-24 依存

- **足す**: `firebase` 13.4.0（`dependencies`。`^` を付けない）。
  - 理由: 憲法が決めた Firebase Authentication の Google ログインを、ブラウザで行うため。自前で OAuth を書くと、中継・トークンの取り回し・保存の扱いを自分で守ることになる。
  - 公開から1日以上たった最新の版（2026-11-16 公開）。試作（`poc/staging`）と同じ版で、T12 で動いた。
  - 大きさ: 使う関数だけで、gzip 34KB・brotli 30KB（実験 1）。押したとき（と戻ったとき）にだけ読み込むので、ふつうの画面の最初の読み込みは増えない。
  - `firebase/app` と `firebase/auth` だけを読み込む（ほかの Firebase の部品は束ねない）。
- **そのまま**: `jose` 6.2.19（憲法が決めたもの。既にある）。6.3.0（2026-12-05 公開）に上げる理由は無い。
- ほかは足さない（Prisma・React Router・wrangler はそのまま）。

### R-25 `docs/architecture.md` と差分台帳への写し

F3 の PR で、architecture.md を v0.4 にする。

| 節 | 直すこと |
| --- | --- |
| 2 | `app/lib/auth/` を足す |
| 3 | 入口の順序の 2（中継）と 3（CSRF）を「F3 で作る」から作ったものに。D-029 の 400 は 403 に置き換わる |
| 4 | R20〜R22・R30〜R33 を作ったものに。`/auth/session`・`/__e2e/login`・`/__/auth/*` の行 |
| 7 | Cookie の期間（30 日、1日1回の延長）。CSRF を「方針」から作ったものに。中継の応答に自サイトのヘッダーを足さないこと。秘密情報に `FIREBASE_API_KEY`（S-03） |
| 8 | `/__/auth/*` は行を出さない。`type: "auth"` の行と、`job: "session-cleanup"` の行 |
| 9 | Firebase の `vars`（`FIREBASE_PROJECT_ID`・`FIREBASE_AUTH_DOMAIN`）と secret（`FIREBASE_API_KEY`）。e2e にテスト用ログイン |
| 11 | テスト用ログインと、ビルドの出力の検査（CI の `check`・`e2e`） |
| 12 | `scripts/deploy.sh` のビルドの直後の検査 |
| 13 | 「方針だけ」から外し、認証の節（流れ、ID トークンの確かめ、公開鍵、セッション、要ログイン）にする |
| 14 | `sessions` テーブル。定期の処理に期限切れのセッションの削除 |

差分台帳の写し:

- **C-001**: 「Google ログインには JavaScript が要る（現行の GET のリンクは JavaScript なしで動いた）」と、ログインの方式（S-01）を書き足す（この plan で写す）。
- **D-029**: 関門1の承認の後に、S-02 のとおり直す。
- F1 の `specs/001-foundation/contracts/http.md` の D-029 の行も直す（F3 の PR）。

## Open Questions

- 無し。マージの後に staging で確かめること（本物の Google ログイン、旧ユーザーの名前、`/__/auth/*` の URL がログに残らないこと、CPU 時間、X のアプリ内ブラウザ）は quickstart の 6。
