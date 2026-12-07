# Data Model: 認証とマイページ（F3）

**Date**: 2026-12-06 | **Plan**: [plan.md](plan.md) | **Research**: [research.md](research.md)

F3 で足すデータと、使う既存のデータ。テーブルと列の正は `prisma/schema.prisma` と `migrations/`（実装で作る）。比較と理由は research.md の R-xx・S-xx。

## 1. D1 のテーブル

### sessions（足す。R-02）

| 列 | 型 | NULL | 中身 |
| --- | --- | --- | --- |
| `id_hash` | TEXT（主キー） | 不可 | セッション ID の SHA-256（16進の 64 文字）。セッション ID そのものは持たない |
| `user_id` | INTEGER | 不可 | 持ち主。`users.id` を参照（`ON DELETE NO ACTION ON UPDATE NO ACTION`） |
| `created_at` | DATETIME | 不可 | 作った日時（`+00:00` の ISO 8601、ミリ秒まで。`toDbDateTime`） |
| `expires_at` | DATETIME | 不可 | 有効期限（同じ形）。文字列の大小で比べる |

- 索引: `sessions_user_id_idx`（`user_id`）、`sessions_expires_at_idx`（`expires_at`）。
- 持たないもの: メールアドレス、IP アドレス、利用者エージェント、ID トークン、Firebase の利用者の番号（憲法 III）。
- Prisma のモデル名は `Session`（`@@map("sessions")`）。`User` に `sessions Session[]` を足す（`users` の列は変わらない）。関係は `onDelete: NoAction, onUpdate: NoAction`。
- マイグレーション: `migrations/0002_sessions.sql`（`prisma migrate diff --from-schema <0001 の時点のスキーマ> --to-schema prisma/schema.prisma --script`）。
  - 中身は `CREATE TABLE` 1つと `CREATE INDEX` 2つ。作り直しは無い（research.md の実験 2）。
  - 出力が空でないことを確かめる（CLAUDE.md）。
- 書く処理（どれも `env.DB`。R-05）

  | 処理 | 文 | まとまり |
  | --- | --- | --- |
  | ログイン | `INSERT INTO users … SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM users WHERE google_sub = ?) ON CONFLICT (google_sub) DO NOTHING`（名前があるときだけ）→ `INSERT INTO sessions … SELECT ?, id, ?, ? FROM users WHERE google_sub = ?` →（前の Cookie があれば）`DELETE FROM sessions WHERE id_hash = ?` | 1つの `batch()`（R-01）。2つ目の文の `meta.changes` が 1 でなければ失敗（名前の無い新しい人） |
  | 延長 | `UPDATE sessions SET expires_at = <今+30日> WHERE id_hash = ? AND expires_at < <今+29日>` | 1文 |
  | ログアウト | `DELETE FROM sessions WHERE id_hash = ?` | 1文 |
  | 期限切れの削除 | `DELETE FROM sessions WHERE id_hash IN (SELECT id_hash FROM sessions WHERE expires_at <= <今> ORDER BY expires_at LIMIT 1000)` | 1文（定期の処理。R-20） |

- 持ち主の確かめ: セッションの行は、セッション ID を持つ人（Cookie を送った人）だけが消せる。ログアウトの文は、その要求の Cookie のハッシュだけを条件にする（ほかの行に当たらない。FR-009）。
- ユーザーを消す機能は無い。作るときは、`sessions` → （F4・F5 の子のテーブル）→ `users` の順に1つの `batch()` で消す（憲法 II）。

### users（F2 で作った。列は変えない）

| 列 | F3 で読む | F3 で書く |
| --- | --- | --- |
| `id` | セッションの持ち主 | 新しいユーザーは番号の記録の続き（`AUTOINCREMENT`）。既にいる人のログインでは番号を使わない（`WHERE NOT EXISTS`。R-01） |
| `name` | ヘッダーには出さない。マイページに出す | 新しいユーザーの作成（Google の名前の前後の空白を除き、先頭の 50 書記素）、名前の更新 |
| `google_sub` | 紐付けのキー（一意） | 新しいユーザーの作成（ID トークンの `firebase.identities["google.com"][0]`） |
| `created_at` | — | 新しいユーザーの作成 |
| `updated_at` | — | 新しいユーザーの作成、名前の更新（今の時刻。architecture.md 14 節） |

- 名前の更新の文（`env.DB` の1文。R-05・R-15）: `UPDATE users SET name = ?, updated_at = ? WHERE id = ?`。番号はログイン中のユーザーのもので、要求の値で番号を指定させない（FR-018）。0 行なら、ログインしていないものとして扱う。
- F3 は、要求の中で Prisma の client を使わない（Worker の大きさと起動の時間。R-05）。Prisma のスキーマは、テーブルの正とマイグレーションを作るために使う。
- メールアドレスの列は無い（C-018）。

## 2. セッションの状態の移り変わり

```text
（無い）──ログイン（/auth/session か /__e2e/login）──▶ 有効（expires_at = 作成 + 30 日）
有効 ──ログイン中の要求（前の延長から1日を過ぎた）──▶ 有効（expires_at = 今 + 30 日、Cookie も付け直す）
有効 ──ログアウト──▶ 行を消す（無い）
有効 ──同じブラウザでもう一度ログイン──▶ 前の行を消し、新しい行を作る
有効 ──expires_at を過ぎる──▶ 期限切れ（ログインしていない訪問者として扱う。Cookie を消す）
期限切れ ──定期の処理（毎時）──▶ 行を消す（無い）
```

- 「ログイン中」と扱うのは、`expires_at > 今` で、ユーザーの行があるときだけ。
- 期限切れの行は、消える前でも、読み取りの文の条件（`expires_at > ?`）で当たらない。

## 3. Cookie とブラウザの保存

| 名前 | 置き場 | 中身 | 属性・期間 | 作る | 消す |
| --- | --- | --- | --- | --- | --- |
| `__Host-session` | Cookie | セッション ID（base64url の 43 文字） | `Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000` | ログイン、延長 | ログアウト、無効なセッションを読んだとき（`Max-Age=0`） |
| `flash` | Cookie（F1） | `種類:キー`（4. のキー） | F1 のまま（60 秒） | ログイン・ログアウト・名前の更新の成功 | 次の画面で読んだとき |
| `login.pending` | `sessionStorage` | `{ "returnTo": string, "startedAt": number }`（戻り先と始めた時刻） | タブを閉じると消える。10 分を過ぎたら無視して消す。「Google から戻ったか」の判定にだけ使う（二重押しはメモリの中の印で防ぐ。R-09） | ログインを始めたとき | 戻って処理を終えたとき（bfcache で戻ったときを含む） |
| Firebase の保存 | `sessionStorage`（`browserSessionPersistence`） | Firebase の SDK が持つ、リダイレクトの途中の状態とログイン | タブを閉じると消える | SDK | ログインの直後の `signOut`（R-09） |

## 4. フラッシュのキー（R-16）

`app/i18n` の `flash.messages` に足す（F1 の `FLASH_MESSAGE_KEYS` に入る）。文言は現行の訳語を引き継ぐ（日本語の `profiles_update_*` は、現行の誤記で出ていなかった訳。D-003）。

| キー | 種類 | ja | en | 出す時 | 出し方 |
| --- | --- | --- | --- | --- | --- |
| `oauth_login_success` | success | Googleアカウントでログインしました | Logged in with Google account | ログインの成功 | Cookie（移った先） |
| `oauth_login_failure` | danger | Googleアカウントでのログインに失敗しました | Failed to log in with Google account | ログインの失敗 | ブラウザ側（`useClientFlash`） |
| `user_sessions_logout_success` | success | ログアウトしました | Logged out | ログアウト | Cookie（トップ） |
| `profiles_update_success` | success | プロフィールを更新しました | Profile updated successfully | 名前の更新の成功 | Cookie（マイページ） |
| `profiles_update_danger` | danger | プロフィールの更新に失敗しました | Failed to update profile | 名前の更新の失敗（422） | ふつうの POST は `flashContext`、その場の編集は `useClientFlash` |

## 5. 画面の文言（訳語のキー）

| キー | ja | en | 出典 |
| --- | --- | --- | --- |
| `header.mypage` | マイページ | My Page | 現行 |
| `header.logout` | ログアウト | Logout | 現行 |
| `profiles.profile` | プロフィール | Profile | 現行 |
| `profiles.edit_name` | 名前を編集 | Edit Name | 現行 |
| `profiles.show.back` | トップページに戻る | Back to Top Page | 現行 |
| `profiles.edit.submit` | 更新 | Update | 現行 |
| `login.*`（見出し・説明・JavaScript が無いときの案内・処理中の表示） | 実装の中で出し、Nao が承認 | 同左 | 新しい（FR-033、R-09、R-12） |
| `in_app_browser.*`（アプリ内ブラウザの案内） | 実装の中で出し、Nao が承認 | 同左 | 新しい（A-002、R-13） |

- 「Googleログイン」のボタンは、F1 の `header.login` を、ヘッダーと `/login` の両方で使う。
- 名前の入力欄の見出し（読み上げ用）が要るなら、`profiles.profile` か `activerecord` の `user.name` に当たる訳を、実装の中で出し、Nao が承認する。
- 辞書のキーは、すべて画面のコードで使う（F1 のテスト）。

## 6. サーバーの中のデータの形

| 名前 | 置き場 | 形 | 使う所 |
| --- | --- | --- | --- |
| `userContext` | React Router の context（root の middleware が入れる。R-04） | `{ id: number; name: string } \| null` | `requireUser`、マイページの loader、名前の更新の action、root の loader |
| root の loader のデータ（足すもの） | `app/root.tsx` | `isLoggedIn: boolean`、`firebase: { projectId: string; apiKey: string } \| null`（ログインしていなくて、設定がある環境だけ）、`flash` の `id`（Cookie から読んだ回ごとに変わる値。知らせを出し直す `key` に使う。R-16） | ヘッダー、ログインのボタン、フラッシュ |
| `GoogleIdentity` | 確かめの関数の結果（R-06） | `{ googleSub: string; name: string \| null; authTime: number }` | 紐付け（R-01）。テスト用ログインも同じ形を作る |
| ログインの結果 | 紐付けとセッションの作成の関数 | `{ ok: true; sessionId: string; newUser: boolean } \| { ok: false; reason: "no_name" }` | `/auth/session`、`/__e2e/login` |

- `userContext` の名前は、マイページだけが使う。ヘッダーには出さない（現行どおり）。
- メールアドレス・Google アカウントの ID・セッション ID は、loader のデータ（ブラウザに渡るもの）に入れない。

## 7. 決まり（検証）

| 対象 | 決まり | 根拠 |
| --- | --- | --- |
| 名前（更新） | 前後の空白を除いて空なら失敗。保存する値（入力どおり。前後の空白も含む）の書記素の数（`Intl.Segmenter`）が 50 を超えたら失敗 | FR-016、C-020、R-15 |
| 名前（新しいユーザー） | Google の名前。前後の空白を除いて空なら「名前が無い」。前後の空白を除いた値が 50 書記素を超えたら、先頭の 50 書記素 | FR-002、C-020、R-01 |
| Google アカウントの ID | `^[0-9]{1,64}$`（ID トークンの `firebase.identities["google.com"][0]`）。E2E のビルドのテスト用ログインだけは、合成の値（`synthetic-user-000N` など）を受けるため `^[0-9a-z-]{1,64}$`（contracts/test-login.md） | R-06、R-21 |
| セッション ID（Cookie の値） | `^[A-Za-z0-9_-]{43}$`。合わなければ D1 に問い合わせない | R-03 |
| 戻り先（`return_to`） | サイトの中のパスとクエリだけ。内部の口と、`.data` で終わるパスを除く。合わなければトップ | FR-004、R-10 |
| `/auth/session` の本文 | JSON、8,192 バイトまで、`idToken` は文字列 | FR-020、R-08 |

## 8. 設定（環境変数）

| 名前 | 置き場 | 中身 | 環境 |
| --- | --- | --- | --- |
| `FIREBASE_PROJECT_ID` | `wrangler.jsonc` の `vars` | Firebase のプロジェクトの ID（ID トークンの aud・iss、ブラウザの SDK） | staging（試作と同じ値）、本番（T26 の後）、e2e（合成の値 `e2e-dummy`）。最上位には置かない |
| `FIREBASE_AUTH_DOMAIN` | 同上 | 中継先（`<プロジェクト>.firebaseapp.com`）。サーバーだけが使う | staging、本番（T26 の後）、e2e（合成の値 `e2e-dummy.invalid`。中継先へは要求しない） |
| `FIREBASE_API_KEY` | Workers の secret（手元は `.dev.vars`）。e2e だけは `vars` の合成の値（`AIza` で始まらない） | Web の API キー。サーバーが HTML（root の loader）に入れる | staging（マージの後に Nao）、本番（T26 の後）、e2e。S-03 |

- 3つがそろっていない環境では、ログインの口（`/auth/session`）と中継（`/__/auth/*`）は 404 で、ログインのボタンを押すと失敗の知らせが出る（R-09）。
- e2e の合成の値は、E2E が本物と同じ「始める」の段を通るためのもの（R-21）。`test/node/wrangler-config.test.ts` で、合成の値であることと、どの環境の `vars` にも `AIza` の形が無いことを確かめる。
- 型: `vars` の2つ（と e2e の API キー）は `wrangler types` が作る型に任せる（同じ名前を `workers/env.d.ts` で宣言すると、生成された型とぶつかる）。secret の `FIREBASE_API_KEY` は、F2 の `PlacesServerKeyEnv` と同じく、`workers/env.d.ts` に別の型（`FirebaseSecretEnv`。`FIREBASE_API_KEY?: string`）として宣言し、読む側で確かめる。設定を読む関数（`app/lib/auth/firebase-config.server.ts`）が、3つを `string | undefined` にそろえて返す。
- セッションの期間（30 日・1日）は設定にせず、`app/lib/auth/session-rules.ts` の定数に置く（F2 の `izakaya-rules.ts` と同じ）。
