---

description: "Task list for F3 認証とマイページ"
---

# Tasks: 認証とマイページ（F3）

**Input**: Design documents from `specs/003-auth-mypage/`

**Prerequisites**: plan.md, spec.md, research.md（S-01〜S-03、R-01〜R-25）, data-model.md, contracts/（http・session・logs-and-jobs・test-login・screens）, quickstart.md

**Tests**: 憲法 VI と spec の FR-032 がテストを求めている。Foundational の決まり（期限・戻り先・名前・CSRF・ID トークンの確かめ・公開鍵・紐付け・セッション）も、各ユーザーストーリーも、テストのタスクをその実装のタスクより前に置く。テストは先に書き、失敗することを確かめてから実装する。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）: 2026-12-06 に通った**
>
> - **済み**:
>   - 2026-12-06 に Nao が plan の選択 **S-01〜S-03** を全部おすすめどおり承認した。差分台帳 v0.12 に写した（C-001・C-013・D-029）。
>   - plan は、設計に関わっていないサブエージェントのレビュー（高 1・中 9・低 15）を受けて、全部を反映した。
>   - 下書きの PR（#18）、`/speckit-analyze`（2回目で CRITICAL 0・HIGH 0）、tasks の独立したレビュー（高 2・中 8・低 11）を済ませ、指摘を全部直した。
>   - 2026-12-06 に Nao が `checklists/review.md` の 22 項目を全部 ok にし（チャット。Claude が写した）、憲法 v1.0.3（中継の応答の `Referrer-Policy`。research.md R-18）を承認した。
>
> **共通の決まり**
>
> - 依存は `firebase` 13.4.0 だけを足す（T001。research.md R-24）。ほかに足す必要が出たら、止めて報告する。
> - 作業環境の外でする作業（Nao の PC・ダッシュボード、Nao の承認、CI の実行）は、説明の頭に「（Nao）」「（CI）」と書いた。そこで止まり、頼むことを Nao に伝える。
> - push の前に、次を流す（CLAUDE.md）。
>   - `pnpm exec prisma generate`
>   - `node scripts/check-migrations.ts`
>   - `pnpm check:forbidden`
>   - `pnpm typecheck`
>   - `pnpm test`
>   - `CLOUDFLARE_ENV=production pnpm build` と `node scripts/check-build-artifacts.ts`（T040 の後）
> - E2E は、その Phase で足した spec のファイルだけを流す（例: `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm test:e2e e2e/auth.spec.ts`）。全部を流すのは T080。
>   - `e2e/headers.spec.ts` の他のオリジンの POST（400 を期待している）は、T076 で 403 に直すまで失敗する。
>   - Playwright の `request` の要求には `Origin` も `Sec-Fetch-Site` も付かない（2026-12-06 に確かめた）。T028 の後は、E2E で GET・HEAD 以外を送るときに `Origin`（サイトのオリジン）を付ける。付けないと入口で 403 になる。
>   - E2E の前に `pnpm db:reset` で手元の D1 を作り直す（T023 のマイグレーションの後）。
> - 要求の中で Prisma の client を使わない。D1 は `env.DB` の文で読み書きする（research.md R-05）。`$transaction` と `onDelete: Cascade` を使わない。
> - ログと応答に、メールアドレス・Google アカウントの ID・セッション ID・Cookie・ID トークン・`/__/auth/*` の URL を出さない（contracts/logs-and-jobs.md）。
> - テストとスクリーンショットは合成データだけを使う（`synthetic-user-000N`、合成の名前）。`poc/staging` の `wrangler.jsonc` の API キーの値は、どこにも写さない。
> - ビルドに入るコード（`app/`・`workers/`）のうち、E2E のビルドだけのファイル（`app/routes/e2e-login.ts`・`app/lib/auth/test-login.server.ts`〈経路だけが読み込む処理。Phase 5 で分けた〉・`app/lib/auth/firebase-client.e2e.ts`）と `app/routes.ts`（ビルドの時に読むだけで、出力に入らない）の外には、`__e2e/login` の文字をコメントにも書かない（contracts/test-login.md）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）。
  - 認証の決まり: `app/lib/auth/`（サーバーだけは `*.server.ts`、ブラウザだけは `*.client.ts`、両方で使う純粋な関数は拡張子のまま）
  - 入口の前段（中継・CSRF・セッションを作る口・ログアウト）と定期の処理: `workers/`
  - 画面: `app/routes/`・`app/components/`、文言: `app/i18n/ja.ts`・`app/i18n/en.ts`
  - CI の検査の道具: `scripts/`
- テストの置き場所:
  - workerd 上のテスト（ローカルの D1）: `test/`（単体は `test/auth/`、D1 は `test/db/`）
  - Node 上のテスト: `test/node/` と `scripts/test/`
  - E2E: `e2e/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 依存、Firebase の設定と型の土台をそろえる

- [X] T001 `firebase` 13.4.0 を `package.json` の `dependencies` に足す（`^` を付けない。research.md R-24）。`pnpm install` で `pnpm-lock.yaml` を更新する。`firebase/app` と `firebase/auth` のほかは読み込まない。
- [X] T002 [P] Firebase の設定の約束のテストを先に足す `test/node/wrangler-config.test.ts`（data-model.md の 8、research.md S-03）。
  - staging の `vars` に `FIREBASE_PROJECT_ID` と `FIREBASE_AUTH_DOMAIN` があり、`FIREBASE_API_KEY` が無い。
  - 最上位と本番の `vars` には、3つとも無い（本番は T26 の後に足す）。
  - e2e の `vars` の3つは合成の値（`e2e-dummy`・`e2e-dummy.invalid`・`AIza` で始まらない値）。
  - `wrangler.jsonc` のどこにも `AIza` の形（`AIza` に続く英数字）が無い。
  - 実装（T003）の前に流し、失敗することを確かめる。
- [X] T003 `wrangler.jsonc` に Firebase の `vars` を足す（data-model.md の 8 の `FIREBASE_PROJECT_ID`・`FIREBASE_AUTH_DOMAIN`・`FIREBASE_API_KEY`）。
  - staging: `FIREBASE_PROJECT_ID` と `FIREBASE_AUTH_DOMAIN` だけ。値は `git show origin/poc/staging:wrangler.jsonc` の同じ名前の2つの値を写す。**API キーの値は写さない**。
  - e2e: 3つとも合成の値（`e2e-dummy`、`e2e-dummy.invalid`、`AIza` で始まらない合成の値）。
  - 冒頭のコメントに、API キーは secret（S-03）、e2e は合成の値であることを足す。
  - `pnpm exec wrangler types` で `worker-configuration.d.ts` を作り直す。T002 が通ることを確かめる。
- [X] T004 [P] secret の型と例を置く（data-model.md の 8 の「型」）。
  - `workers/env.d.ts` に `FirebaseSecretEnv`（`FIREBASE_API_KEY?: string`）を、`PlacesServerKeyEnv` と同じ形で足す。`vars` の2つは宣言しない（生成された型とぶつかるため）。
  - `.dev.vars.example` に `FIREBASE_API_KEY=` の行を足す（値は空）。

**Checkpoint**: 依存と設定がそろい、`pnpm typecheck` と `pnpm test` が通る

---

## Phase 2: Foundational（前半）: 決まりとログインの証明

**Purpose**: D1 を使わない決まり（期限・Cookie・戻り先・名前・CSRF）と、ID トークンの確かめ・公開鍵の持ち方を作る

**⚠️ CRITICAL**: No user story work can begin until Phase 2 and Phase 3 are complete

**渡し方**: サブエージェントには2回に分けて渡す。2a（D1 も鍵も使わない決まり）: T005〜T008・T011〜T014。2b（ログインの証明）: T009・T010・T015〜T017。

### Tests for Foundational（前半。先に書き、失敗することを確かめる）

- [X] T005 [P] セッションの決まりのテストを書く `test/auth/session-rules.test.ts`（research.md R-03、data-model.md の `sessions.id_hash`・`sessions.expires_at` と 3 の `__Host-session`）。
  - 定数: 30 日、延長の境目の 29 日、削除の 1,000 件、`login.pending` の 10 分。
  - セッション ID: 43 文字の base64url で、毎回違う。ハッシュは SHA-256 の16進の 64 文字。
  - Cookie の値の形 `^[A-Za-z0-9_-]{43}$` の判定（合わない値、長さの違う値、記号）。
  - 延長の要否: `expires_at` が「今 + 29 日」より前なら延ばす。境目の前と後。
  - Cookie の文字列: 作るとき（`Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`）と、消すとき（`Max-Age=0`）。
- [X] T006 [P] 戻り先の確かめのテストを書く `test/auth/return-to.test.ts`（contracts/session.md の「戻り先の確かめ」のテーブルの全部の行、research.md R-10）。`/profile.data?locale=en`、エンコードした `//`、2,048 文字の境目を含む。
  - ドット区間で `//` になる値（`/.//evil.example`・`/..//evil.example`・`/%2e//evil.example`・`/a/..//evil.example`）がトップになる（URL として正規化すると `//evil.example` になり、外のサイトへ移せるため）。
- [X] T007 [P] 名前の決まりのテストを書く `test/auth/name-rules.test.ts`（data-model.md の 7 の `users.name`、research.md R-15）。
  - 更新: 空・空白だけは失敗。保存する値（入力どおり。前後の空白も含む）が 50 書記素なら通り、51 なら失敗。前後の空白を含めて 51 になる値は失敗。
  - 家族の絵文字（ZWJ でつないだもの）と、「か」と結合する濁点を、それぞれ1と数える。
  - Google の名前から作るとき: 前後の空白を除き、空なら「名前が無い」、50 書記素を超えたら先頭の 50 書記素（書記素の途中で切らない）。
- [X] T008 [P] CSRF の確かめのテストを書く `test/csrf.test.ts`（contracts/http.md の「CSRF の確かめ」のテーブルの全部の行、research.md R-17）。GET・HEAD は確かめない。`Origin: null`、URL でない `Origin`、ポートの違うオリジンを含む。
- [X] T009 [P] 公開鍵の持ち方のテストを書く `test/auth/firebase-keys.test.ts`（contracts/session.md の「公開鍵の置き場」、research.md R-07）。`fetch` と時刻を差し替える。
  - 資料: `git show origin/poc/local:test/fixtures/firebase/google-securetoken-certs-2026-11-14.json` で、Google の公開の証明書（公開の値）だけを `test/fixtures/firebase/` に写す。試作の `test-key-*.pem`・`test-cert-*.pem`（テストだけの秘密鍵と証明書）は写さない（research.md R-21・R-23。鍵の組はテストの中で作る）。
  - `max-age` の間は取り直さない。`max-age` が無ければ 1 時間。
  - 同時の取得は1回にまとまる。
  - 知らない `kid` での取り直しは 60 秒に1回まで。
  - 5 秒の時間切れと取得の失敗は `keys_unavailable`。
- [X] T010 [P] ID トークンの確かめのテストを書く `test/auth/verify-id-token.test.ts`（contracts/session.md の「ID トークンの確かめ」のテーブル、research.md R-06・R-23、SC-002）。
  - 鍵の組はテストの中で作る（jose の `generateKeyPair("RS256")`）。確かめの関数には、`kid` から公開鍵を返す差し替えの置き場を渡す（T015 の置き場と同じ形）。その鍵で署名した合成のトークンを使う。
  - 正しいものが通り、`{ googleSub, name, authTime }` を返す。名前が空白だけなら `name` は `null`。`email` は返さない。
  - テーブルの項目をひとつずつ外したものを、それぞれの理由のコードで拒む。
  - `alg` の差し替え（`HS256`・`none`）、知らない `kid`、同じ `kid` で別の鍵、`aud` が配列、空の `sub`、未来の `iat` と `auth_time`（60 秒の境目）、`exp` の 60 秒の境目。
  - `maxAuthAgeSeconds` が 300 のときの `stale_login` の境目。
  - 失敗のエラーが理由のコードだけを持ち、トークンと jose の `payload` を持たない。

### Implementation for Foundational（前半）

- [X] T011 [P] セッションの決まりを作る `app/lib/auth/session-rules.ts`（T005 を通す。定数・延長の判定・ID とハッシュ〈WebCrypto〉・Cookie の文字列。data-model.md の `sessions.id_hash`・`sessions.expires_at`）。
- [X] T012 [P] 戻り先の確かめを作る `app/lib/auth/return-to.ts`（T006 を通す。サーバーとブラウザの両方で使う純粋な関数）。返す値（正規化した後のパスとクエリ）にも、`/` で始まり `//`・`/\` で始まらないことを当て直す。
- [X] T013 [P] 名前の決まりを作る `app/lib/auth/name-rules.ts`（T007 を通す。`Intl.Segmenter`。data-model.md の 7 の `users.name`）。
- [X] T014 [P] CSRF の確かめを作る `workers/csrf.ts`（T008 を通す。`isSameOriginRequest(request)`）。
- [X] T015 公開鍵の置き場を作る `app/lib/auth/firebase-keys.server.ts`（T009 を通す。試作 `origin/poc/local` の同じ名前のファイルを引き継いでよい）。
- [X] T016 ID トークンの確かめを作る `app/lib/auth/verify-id-token.server.ts`（T010 を通す。T015 の後）。jose の `jwtVerify` に、jose が確かめないもの（未来の `iat`・`auth_time`、`aud` が文字列、`sub` の長さ、`sign_in_provider`、`identities["google.com"][0]` の形）を足す。
- [X] T017 [P] Firebase の設定を読む関数を作る `app/lib/auth/firebase-config.server.ts`（data-model.md の 8 の `FIREBASE_PROJECT_ID`・`FIREBASE_AUTH_DOMAIN`・`FIREBASE_API_KEY`）。
  - 先にテスト `test/auth/firebase-config.test.ts` を書く: 3つがそろったときだけ設定を返し、1つでも欠けたら `null`。ブラウザに渡す値は、プロジェクトの ID と API キーだけ。
  - secret は `FirebaseSecretEnv`（T004）として読む。

**Checkpoint**: 決まりとログインの証明が単体テストで確かめられた

---

## Phase 3: Foundational（後半）: sessions テーブル・紐付け・セッション・入口の CSRF

**Purpose**: D1 のセッション、旧ユーザーとの紐付け、root の middleware、要ログインの判定、入口の 403

**渡し方**: サブエージェントには3回に分けて渡す。3a（テーブルと紐付け）: T018・T019・T023・T024。3b（セッションと要ログイン）: T020〜T022・T025〜T027。3c（入口の 403）: T028。

### Tests for Foundational（後半。先に書き、失敗することを確かめる）

- [X] T018 [P] sessions テーブルのテストを足す `test/db/migrations.test.ts`（data-model.md の sessions）。列（`sessions.id_hash`・`sessions.user_id`・`sessions.created_at`・`sessions.expires_at`）、索引2つ、`user_id` の参照が `ON DELETE NO ACTION`、`users` の列が変わらないこと。
- [X] T019 [P] 紐付けとセッションの作成のテストを書く `test/db/login.test.ts`（ローカルの D1。contracts/session.md の「紐付けとセッションの作成」、research.md R-01、SC-001）。
  - テストで入れた合成の旧ユーザー（`synthetic-user-0001` など3人）の全員が、それぞれ同じ番号でログインし、名前は変わらず、ユーザーの数も増えない（SC-001）。
  - 新しい人は新しい番号で、名前は Google の名前（T013 で切ったもの）。
  - 名前の無い新しい人は `no_name` で、ユーザーもセッションも残らない。名前の無い旧ユーザーはログインできる。
  - 既にいる人のログインの前と後で、`sqlite_sequence` の `users` の値が変わらない。
  - 同じ新しい `googleSub` で2つ同時に（`Promise.all`）ログインすると、ユーザーは1人、セッションは2つ、`newUser` が真なのは片方だけ。
  - 前のセッションの Cookie があれば、その行だけが消える（ほかのユーザーとほかの端末の行は残る）。
  - `batch()` の途中の文が失敗すると、ユーザーもセッションも残らない（テストだけの差し替えで文を壊して確かめる）。
  - D1 にセッション ID そのものが無く、ハッシュだけがある。
- [X] T020 [P] セッションの読み取りと延長のテストを書く `test/db/session.test.ts`（ローカルの D1。contracts/session.md の「セッションの読み取りと延長」のテーブルの全部の行、research.md R-03・R-04、SC-004）。
  - Cookie が無い・形が違うときは D1 に問い合わせない（`DB` を差し替えて数える）。
  - 行が無い・期限切れ・ユーザーが無いときは、ログインしていない扱いで、Cookie を消す。
  - 延長は「今 + 29 日」の境目で1回だけ書き、Cookie を付け直す。同時の2つの要求でも書くのは1回。
  - 延長の書き込みが失敗しても、ログインしたまま扱う。
  - 読み取りの文が失敗したとき（D1 の一時の失敗。テストだけの差し替えで起こす）は、ログインしていない扱いにするが、Cookie は消さない。`type: "error"` の行に D1 のエラーの文を出さない（contracts/session.md）。
  - ログアウトの削除が、その Cookie のハッシュの行だけを消す（FR-009）。
- [X] T021 [P] root の middleware のテストを書く `test/session-middleware.test.ts`（research.md R-04）。middleware の関数（T026 で `app/lib/auth/session-middleware.server.ts` と `app/lib/flash-middleware.server.ts` に置くもの）を直接呼び、`next()` を差し替える。
  - ログイン中なら `userContext` にユーザー（番号と名前）が入り、応答に `Cache-Control: private, no-store` が付く（既にあれば変えない）。
  - **同じ名前の `Set-Cookie` を重ねない**: `next()` の応答が `__Host-session` か `flash` の `Set-Cookie` を既に持っていれば、middleware はその名前を足さない。延長の要るセッションと、読んでいないフラッシュのある要求で確かめる。
- [X] T022 [P] 要ログインの判定のテストを書く `test/require-user.test.ts`（contracts/http.md の「要ログインの誘導」、research.md R-04、FR-010〜FR-012）。
  - ログイン中はユーザーを返す。
  - 未ログインの GET（`/profile?locale=en`）は、302 で `/login?locale=en&return_to=%2Fprofile%3Flocale%3Den`。
  - 状態を変える要求は、呼ぶ側が渡した画面の URL を戻り先にする。言語は要求の `?locale=`（無ければ日本語）。
  - 画面のデータの URL（`/profile.data?locale=en`）の要求でも、戻り先に `.data` が入らない（`/profile?locale=en` になる）。

### Implementation for Foundational（後半）

- [X] T023 sessions テーブルを足す（data-model.md の sessions の `sessions.id_hash`・`sessions.user_id`・`sessions.created_at`・`sessions.expires_at`、research.md R-02）。
  - `prisma/schema.prisma` に `Session`（`@@map("sessions")`、関係は `onDelete: NoAction, onUpdate: NoAction`）と `User.sessions` を足す。
  - `migrations/0002_sessions.sql` を `pnpm exec prisma migrate diff --from-schema <直前のスキーマ（git show HEAD:prisma/schema.prisma を一時のファイルに）> --to-schema prisma/schema.prisma --script` で作る。出力に `CREATE TABLE "sessions"` があることを確かめる（CLAUDE.md。空の出力で正常終了することがある）。
  - 出力に `DROP TABLE` があれば、止めて報告する（作り直しは無い見込み。research.md の実験 2）。
  - `node scripts/check-migrations.ts` と T018 が通ることを確かめる。`pnpm db:reset` で手元の D1 に当たることも確かめる。
- [X] T024 紐付けとセッションの作成を作る `app/lib/auth/login.server.ts`（T019 を通す。contracts/session.md の SQL のとおり、1つの `env.DB.batch()`。data-model.md の `users.name`・`users.google_sub`・`users.created_at`・`users.updated_at`・`sessions.*`）。日時は `app/lib/db-datetime.ts` の `toDbDateTime`。
- [X] T025 セッションの読み取り・延長・削除を作る `app/lib/auth/session.server.ts` と `app/lib/auth/user-context.ts`（T020 を通す。`userContext` は `{ id: number; name: string } | null`。data-model.md の 6）。
- [X] T026 root の middleware を直す `app/root.tsx`（T021 を通す）。
  - セッションの middleware を、フラッシュの middleware の前に置く。
  - 「同じ名前の `Set-Cookie` が無ければ足す」関数を `app/lib/set-cookie.server.ts` に置き、セッションとフラッシュの両方の middleware で使う（`Headers.getSetCookie()`）。
  - middleware の関数は `app/lib/auth/session-middleware.server.ts`（セッション）と `app/lib/flash-middleware.server.ts`（フラッシュ。今の root.tsx から移す）に置き、root.tsx はそれを並べるだけにする（T021 が直接呼ぶ）。
  - `flashContext` を root.tsx から `app/lib/flash-context.ts` に移して書き出す（T063 の action が失敗の知らせを入れるため）。
  - ログイン中の応答に `Cache-Control: private, no-store`。
  - root の loader に `isLoggedIn`（名前は返さない）を足す。
- [X] T027 要ログインの判定を作る `app/lib/auth/require-user.server.ts`（T022 を通す。`requireUser(context, request, returnTo?)`。F4・F5 も使う形）。
- [X] T028 入口に CSRF の確かめを足す `workers/handler.ts`（contracts/http.md の「Worker の入口の順序」の 3）。
  - 先にテスト `test/handler.test.ts` を書く（無ければ作る）: 他のオリジンの POST、`Origin: null`、`Origin` も `Sec-Fetch-Site` も無い POST、ルートの無い URL への POST が 403（`text/plain; charset=utf-8`、本文 `Forbidden`、セキュリティヘッダーと要求のログが付き、React Router を呼ばない）。同じオリジンの POST と GET は React Router に渡る。
  - 2（中継）と 4（入口の口）は US1 で足す。コメントの「F3 で足す」を、残りの分だけに直す。
  - F1 の `e2e/errors.spec.ts` の「GET・HEAD 以外は 405 ではなく 404」（`POST /contact` など5つ）に、`Origin`（サイトのオリジン。Playwright の `baseURL`）を付ける。あわせて、`Origin` も `Sec-Fetch-Site` も無い `POST /contact` が 403（本文 `Forbidden`）になる場合を足す。`pnpm test:e2e e2e/errors.spec.ts` を流して通ることを確かめる。

**Checkpoint**: セッションと入口の守りがそろい、ユーザーストーリーを始められる

---

## Phase 4: User Story 1 - Google でログインし、旧サイトのデータを引き継ぐ (Priority: P1) 🎯 MVP

**Goal**: ヘッダーの「Googleログイン」から Google でログインし、旧ユーザーは旧番号のユーザーになり、押した画面に戻る

**Independent Test**: `POST /auth/session` の結合テストで、正しいトークンからセッションと2つの Cookie ができ、確かめられないトークンでは何もできないこと。E2E は T043（テスト用ログインの後）

**渡し方**: 大きいので、サブエージェントには2回に分けて渡す。4a（サーバー）: T029・T030・T031・T033・T034・T035・T036・T037。4b（ブラウザ）: T032・T038・T039。

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [X] T029 [P] [US1] セッションを作る口のテストを書く `test/session-routes.test.ts`（ローカルの D1。contracts/http.md の「セッションを作る口」、research.md R-08）。確かめの関数と時刻を差し替えられる形で呼ぶ。
  - 415（`Content-Type` が JSON でない）、413（8,192 バイトを超える）、400（形が違う）。
  - 401 と理由のコード（`malformed` など）、名前の無い新しい人の `no_name`、公開鍵が取れないときの 503。D1 の失敗は 500 `{"error":"server_error"}` で、`type: "error"` の行に D1 のエラーの文を出さない。
  - 成功: 200 `{ redirectTo }`（T012 で確かめた戻り先。外のサイトと無効な値は、要求の `?locale=` の言語のトップ `/?locale=<言語>`）、`__Host-session` と `flash=success:oauth_login_success` の `Set-Cookie` が1つずつ、`Cache-Control: no-store`。
  - 前のセッションの Cookie の行が消える。
  - `GET`・`PUT /auth/session` と、Firebase の設定が無い環境の `POST` は、入口の口に当たらず React Router に渡る。
- [X] T030 [P] [US1] 中継のテストを書く `test/auth-proxy.test.ts`（contracts/http.md の「中継」のテーブルの全部の行、research.md R-18）。`fetch` を差し替える。
  - 中継先の URL（`..` で `/__/auth/` の外に出られない）、GET と HEAD だけ（ほかは 405 と `Allow: GET, HEAD`）。
  - 渡すヘッダーだけを渡す（Cookie と `authorization` は渡さない）。リダイレクトをたどらず、`Location` が authDomain なら自サイトに書き換える。
  - 落とすヘッダー、`Cache-Control: no-store`。中継先のセキュリティヘッダーは上書きせず、無いときだけ HSTS・`X-Frame-Options: SAMEORIGIN`・`X-Content-Type-Options: nosniff`・`Referrer-Policy: no-referrer` を足す（憲法 v1.0.3。2026-12-06 に Nao が承認）。
  - 10 秒の時間切れと届かないときの 502。設定が無い環境では中継しない。
- [X] T031 [P] [US1] ログのテストを書く `test/auth-logs.test.ts`（contracts/logs-and-jobs.md、FR-003・FR-026・SC-005）。
  - `type: "auth"` の `login`・`login_failed` の行の形（`newUser`・`via`・`reason`）。
  - 入口・セッションを作る口・中継を通した要求のログに、テストで使ったトークン、セッション ID、合成の Google アカウントの ID、`eyJ` で始まる3つの部分の文字列、`@` を含むメールアドレスの形が無い。
  - 中継の要求で、ログの関数が1回も呼ばれない。
- [X] T032 [P] [US1] ブラウザ側のログインの流れのテストを書く `test/auth/login-flow.test.ts`（contracts/session.md の「ブラウザ側のログインの流れ」、research.md R-09）。SDK・`sessionStorage`・`fetch`・移動を差し替える（SDK の代わりに、contracts/session.md の「firebase-client の形」の偽物を渡す）。
  - 始める: 設定が無ければ失敗の知らせ。メモリの中の印で2回目を無視する。`login.pending` を書いてから `signInWithRedirect` を呼ぶ。
  - 戻ったとき: 印が無ければ SDK を読み込まない。10 分より古い印は消すだけ。`firebase-client` の「結果を得る」の戻り値（contracts/session.md の「firebase-client の形」）が `credential` なら、その `endpoint` に `?locale=<表示中の言語>` を付け、本文に `returnTo` を足して POST する → 200 なら `location.replace(redirectTo)`、ほかは失敗の知らせ。`none`・`cancelled` は何も出さない。`error` は失敗の知らせ。どの場合も最後に `signOut` し、印を消す。
  - bfcache で戻ったとき（`pageshow` の `persisted`）: ボタンを押せる状態に戻し、メモリの印を消し、`login.pending` があれば戻ったときの処理を動かす。

### Implementation for User Story 1

- [X] T033 [P] [US1] ログの行を作る `app/lib/auth/auth-log.server.ts`（T031 の行の形。contracts/logs-and-jobs.md の `type: "auth"`）。
- [X] T034 [P] [US1] 中継を作る `workers/auth-proxy.ts`（T030 を通す。試作 `origin/poc/staging` の `app/lib/auth/auth-proxy.server.ts` を引き継いでよい。足すヘッダーと `Referrer-Policy` は research.md R-18 のとおりに変える。`Referrer-Policy: no-referrer` は憲法 v1.0.3。2026-12-06 に Nao が承認）。
- [X] T035 [US1] セッションを作る口を作る `workers/session-routes.ts`（T029 を通す。`/logout` は US2 で足す）。T016・T017・T024・T033 と F1 の `serializeFlash` を使う。
- [X] T036 [US1] 入口に中継とセッションを作る口をつなぐ `workers/handler.ts` と `workers/app.ts`（contracts/http.md の入口の順序の 2 と 4。T030・T031 の入口の分を通す）。
  - `HandleRequestOptions` に、入口の口と中継が使う `env`（`DB` と Firebase の設定）を足す。
  - 中継は、要求のログも失敗のログも出さない。
  - 先に `test/handler.test.ts` に足す: `handleRequest` を通した中継の応答で、中継先の `X-Frame-Options`・`Referrer-Policy` がそのまま残り、中継先に無いときは `no-referrer` になる（入口の 6 の自サイトのヘッダーで上書きしない。憲法 III）。設定が3つそろわない環境では、`/__/auth/x` が 404 のエラーページになる。
  - F1 の E2E（`e2e/errors.spec.ts` の 404 の一覧と、`e2e/headers.spec.ts` の 404 の一覧）から `/__/auth/x`・`/__/auth/handler?apiKey=x` を外す。E2E のビルドは合成の設定が3つそろうので、中継の口が開き、中継先の `.invalid` に届かず 502 になるため。「設定が無ければ 404」は上の Vitest で確かめる。外した理由をコメントに書く。
- [X] T037 [P] [US1] 文言を足す `app/i18n/ja.ts`・`app/i18n/en.ts`（data-model.md の 4 の `oauth_login_success`・`oauth_login_failure`、5 の `header.mypage`・`header.logout`）。`test/i18n.test.ts` の `LOOKED_UP_BY_KEY` に `/^flash\.messages\./` を、理由（フラッシュのキーで引く〈`t.flash.messages[key]`〉。`workers/` からも使う）を添えて足す。`test/i18n.test.ts`（F1 の「使われていない訳語が無い」を含む）は、ヘッダーで使う T039 の後に、Phase の終わりに通ることを確かめる。
- [X] T038 [US1] ブラウザ側の流れを作る（T032 を通す）。
  - `app/lib/auth/firebase-client.ts`: SDK の読み込み（`import()`）と、始める・結果を得る・`signOut` だけを持つ。形は contracts/session.md の「firebase-client の形」（「結果を得る」は `credential`〈`endpoint: "/auth/session"`、本文 `{ idToken }`〉・`none`・`cancelled`・`error` を返す）。`initializeAuth` は research.md R-09 のとおり（`authDomain` は `location.host`）。読み込みの書き方は `~/lib/auth/firebase-client` の1つだけにする。
  - `app/lib/auth/login-flow.client.ts`: 始める・戻ったとき・bfcache で戻ったとき（`login.pending` は data-model.md の 3）。
  - `app/lib/auth/client-flash.tsx`: `useClientFlash()`（渡せるのは種類と F3 の知らせのキーだけ。`location.key` が変わったら消す。research.md R-16）。
  - `app/components/flash-message.tsx`: ブラウザ側の知らせも出し、知らせごとに `key` を替えて出し直す（見た目は F1 のまま）。
- [X] T039 [US1] 画面をつなぐ（contracts/screens.md の「ヘッダー」、research.md R-04・R-09・R-12・R-18）。
  - `app/components/login-button.tsx`: `/login?locale=<言語>&return_to=<今の画面>` へのリンク。JavaScript が動いていれば、押したときにその場で始める。処理中の印、`pageshow` で戻す。
  - `app/components/site-header.tsx`: ログイン中は「マイページ」（`/profile?locale=<言語>`）と「ログアウト」（`<Form method="post" action="/logout?locale=<言語>" reloadDocument>`）。ログインしていなければ `login-button`。
  - `app/root.tsx`: loader に、ログインしていなくて設定がある環境だけ `firebase`（プロジェクトの ID と API キー）を足す。`App` で、`login.pending` があるときだけ戻ったときの処理を動かす。`useClientFlash` の口を置く。画面が動き出したら（`useEffect`）、`<html>` に `data-hydrated` を付ける（E2E が、動き出す前のリンクを押さないように待つ印。contracts/screens.md）。
  - `app/components/analytics.tsx`: `document.referrer` が自サイトの `/__/auth/` の URL なら、送る referrer をオリジンだけにする。判定は関数（`app/lib/analytics-referrer.ts`）に分け、先に単体テスト `test/analytics-referrer.test.ts` を書く（自サイトの `/__/auth/handler?…` はオリジンだけ、自サイトのほかの URL と外のサイトはそのまま、空はそのまま）。

**Checkpoint**: 入口と画面がつながった（本物の Google ログインはマージの後に staging で確かめる。E2E は T043）

---

## Phase 5: User Story 6 - 開発で、テスト用ログインを使ってログイン済みの画面を確かめる (Priority: P3)

**Goal**: E2E のビルドでだけテスト用ログインとブラウザ側の差し替えが動き、staging・本番のビルドには入らないことを毎回確かめる。US1 の E2E を通す

**Independent Test**: ビルドの出力の検査が、production のビルドで 0、E2E のビルドで `--expect-present` が 0。E2E のログインのシナリオが通る

**順番の理由**: spec の優先度は P3 だが、US1〜US5 の E2E がテスト用ログインを使うので、US1 の次に置く

### Tests for User Story 6（先に書き、失敗することを確かめる）

- [X] T040 [P] [US6] ビルドの出力の検査のテストを書く `scripts/test/check-build-artifacts.test.ts`（Node。contracts/test-login.md の「ビルドの出力の検査」と「テスト」）。一時のディレクトリで確かめる。
  - 既定: 目印の値があれば（`.map` を含む）1。`__e2e/login` が `.map` 以外にあれば 1。`.map` にだけあれば 0。どちらも無ければ 0。
  - `--expect-present`: 両方があれば 0、無ければ 1。
  - ディレクトリが無い・空なら 2。
  - 出力にファイルの名前とどの文字列かだけが出て、中身が出ない。
  - 目印の値が、`scripts/check-build-artifacts.ts` と E2E のビルドだけのファイル（T045・T046）で同じであること。
- [X] T041 [P] [US6] 経路の一覧のテストを書く `test/node/routes-config.test.ts`（Node）。`app/routes.ts` が、`CLOUDFLARE_ENV` が `e2e` のときだけ `__e2e/login` の経路を含み、`staging`・`production`・無しでは含まない。`test/node/wrangler-config.test.ts` に、`scripts/deploy.sh` が 1/4 のビルドの直後、2/4 の前に `pnpm check:build` を流すことを足す（偽の pnpm で deploy.sh を流す今のテストが、本物の `build/` を見ないように、`node` で直に呼ばない）。
- [X] T042 [P] [US6] テスト用ログインの口のテストを書く `test/e2e-login.test.ts`（ローカルの D1。contracts/test-login.md の「テスト用ログインの口」）。
  - `APP_ENV` の4つの値（`local`・`e2e`・`staging`・`production`）のうち `e2e` でだけ動き、ほかは 404。
  - POST 以外は 404。本文の形（`googleSub` の `^[0-9a-z-]{1,64}$`）が違えば 400。
  - 応答は `/auth/session` と同じ（200 `{ redirectTo }` と2つの Cookie、名前の無い新しい人は 401 `no_name`）。`auth` のログの `via` は `e2e`。
  - 本文の `marker` が目印の値と違えば 400。成功の応答にヘッダー `x-e2e-marker`（目印の値）が付く。
  - 戻り先が無効なら、要求の `?locale=` の言語のトップ（`/?locale=en` など）。
- [X] T043 [P] [US6] US1 の E2E を書く `e2e/auth.spec.ts` と `e2e/helpers/login.ts`（quickstart の 4 のテーブル、contracts/test-login.md の「ブラウザ側の差し替え」）。
  - `e2e/helpers/login.ts`: `localStorage` の `e2e.login` の指示を入れる関数（`page.addInitScript`）、テストごとに一意の `googleSub` を作る関数、画面が動き出すのを待つ関数（`<html data-hydrated>`。T039）。ボタンを押す前に、いつも待つ。
  - 旧ユーザー（`synthetic-user-0001`。読むだけ）で、トップと `/contact` からログイン（日本語・英語）: 押した画面に戻り、知らせが出て、ヘッダーが「マイページ」「ログアウト」になる。英語は英語のまま。
  - 新しい人（一意の `googleSub`）でログインできる。
  - 取り消し（`cancel`）は何も出ず、もう一度押せる。`sdk_error` は失敗の知らせ。`bad_token` は 401 と失敗の知らせ。エラーページにならない。
  - 失敗の知らせ（ブラウザ側）は、サイトの中の別の画面へ移ると消える（research.md R-16。`location.key` の変化）。
  - `__Host-session` の属性（`Path=/`・HttpOnly・Secure・SameSite=Lax・`Max-Age=2592000`）。
  - ログイン中の画面の HTML と、マイページの `.data` に、使った `googleSub`・`__Host-session` の値が入っていない（SC-005 の「画面に出ない」）。

### Implementation for User Story 6

- [X] T044 [US6] ビルドの出力の検査の道具を作る `scripts/check-build-artifacts.ts`（T040 を通す。`node scripts/check-build-artifacts.ts [--expect-present] [ディレクトリ]`）。`package.json` に `"check:build": "node scripts/check-build-artifacts.ts"` を足す（依存は足さない）。
- [X] T045 [US6] テスト用ログインの口を作る `app/routes/e2e-login.ts` と `app/routes.ts`（T041・T042 を通す）。
  - `app/routes.ts`: ビルドの時に `process.env.CLOUDFLARE_ENV === "e2e"` のときだけ `route("__e2e/login", …)` を足す。
  - `app/routes/e2e-login.ts`: 画面の部品の無い経路。型は手で書く（`+types` を読み込まない）。目印の値を置き、実行時に使う（成功の応答のヘッダー `x-e2e-marker` に入れる。使わない値は、ビルドで縮めるときに消えうるため）。
    - loader は、いつも 404 を投げる（loader が無いと GET が 400 になるため。research.md R-08 の実験）。
    - action は、`APP_ENV` が `e2e` でないか、方法が POST でなければ 404（action は PUT なども受けるため。R-08）。本文の形が違うか、`marker` が目印の値と違えば 400。T024 の同じ関数で紐付けとセッションの作成を行う。戻り先は T012 で確かめ、無効なら要求の `?locale=` の言語のトップ。
- [X] T046 [US6] ブラウザ側の差し替えを作る `app/lib/auth/firebase-client.e2e.ts` と `vite.config.ts`（contracts/test-login.md の指示のテーブル）。
  - `vite.config.ts`: `CLOUDFLARE_ENV === "e2e"` のときだけ、`resolve.alias` で `~/lib/auth/firebase-client` を `firebase-client.e2e.ts` に替える。
  - `firebase-client.e2e.ts`: T038 の `firebase-client.ts` と同じ形（contracts/test-login.md の指示のテーブル）。「始める」は、どの指示でも画面を読み直すだけ（`login.pending` は共有の流れが書く）。「結果を得る」は、`success` なら `credential`（`endpoint: "/__e2e/login"`、本文 `{ googleSub, name?, marker }`）、`bad_token` なら `credential`（`endpoint: "/auth/session"`、本文 `{ idToken: <JWT の形をしない値> }`。`malformed` の 401 になる）、`cancel` なら `none`、`sdk_error` なら `error` を返す。POST は共有の流れ（T038 の `login-flow.client.ts`）が行う。目印の値を置き、本文の `marker` で実行時に使う。
- [X] T047 [US6] 検査を CI とデプロイに置く（contracts/test-login.md の「検査の置き場」）。
  - `.github/workflows/ci.yml` の `check`: `pnpm build` を `CLOUDFLARE_ENV=production pnpm build` に替え、`node scripts/check-build-artifacts.ts` を足す。
  - `.github/workflows/ci.yml` の `e2e`: `pnpm test:e2e` の前に `pnpm db:reset`、後に `node scripts/check-build-artifacts.ts --expect-present`（webServer が作ったビルドを確かめる）。
  - `scripts/deploy.sh`: 1/4 のビルドの直後に `pnpm check:build`。失敗したら止まる（`node` で直に呼ばない。T041 の偽の pnpm のテストのため）。
  - 手元で `CLOUDFLARE_ENV=production pnpm build && node scripts/check-build-artifacts.ts`（0）と、`pnpm build:e2e && node scripts/check-build-artifacts.ts --expect-present`（0）を確かめる。
- [X] T048 [US6] `pnpm db:reset` の後に `e2e/auth.spec.ts` を流し、T043 が通ることを確かめる（Chromium のパスを付ける）。

**Checkpoint**: テスト用ログインで US1 の E2E が通り、staging・本番のビルドに口が無いことを毎回確かめられる

---

## Phase 6: User Story 2 - ログアウトする (Priority: P1)

**Goal**: 「ログアウト」でその端末のセッションだけを終え、トップに移って知らせを出す。期限切れのセッションの行を定期の処理で消す

**Independent Test**: `/logout` の結合テストで、その要求のセッションの行だけが消え、Cookie が1つだけ消える。E2E でログアウトした後の Cookie がログイン中にならない

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [X] T049 [P] [US2] ログアウトのテストを足す `test/session-routes.test.ts`（contracts/http.md の「ログアウト」、research.md R-14、FR-008・FR-009）。
  - POST と DELETE: 303 で `/?locale=<言語>`、`__Host-session` を消す `Set-Cookie` と `flash=success:user_sessions_logout_success` が1つずつ。
  - その要求のセッションの行だけが消え、同じユーザーのほかの端末の行と、ほかのユーザーの行は残る。未ログインでも同じ応答。
  - 延長の要るセッションでログアウトしても、`__Host-session` の `Set-Cookie` は「消す」1つだけ。
  - `GET`・`PUT /logout` は React Router に渡る。`logout` の行の `hadSession`。
- [X] T050 [P] [US2] 期限切れのセッションの削除のテストを書く `test/db/session-cleanup.test.ts`（ローカルの D1。contracts/logs-and-jobs.md の「定期の処理」、research.md R-20）。
  - 期限切れの行だけが消え、期限内の行が残る。1回に 1,000 行まで。
  - `job: "session-cleanup"` の行の形（`ok`・`deleted`・`ms`）。D1 のエラーの文を出さない。
  - `scheduled` で、座標の更新が例外を投げても削除が動き、逆も同じ。
- [X] T051 [P] [US2] ログアウトの E2E を足す `e2e/auth.spec.ts`。日本語と英語で、トップに移り「ログアウトしました」／「Logged out」が出る。前の Cookie を送っても未ログイン。ログアウトの後の「戻る」でログイン中の画面が出ない。

### Implementation for User Story 2

- [X] T052 [US2] ログアウトを作る `workers/session-routes.ts`（T049 を通す。POST と DELETE だけ。T025 の削除と T033 の行を使う）。
- [X] T053 [P] [US2] 期限切れのセッションの削除を作る `workers/session-cleanup.ts` と `workers/app.ts` の `scheduled`（T050 を通す。座標の更新と削除を順に呼び、それぞれ `try`/`catch`）。
- [X] T054 [P] [US2] 文言を足す `app/i18n/ja.ts`・`app/i18n/en.ts`（data-model.md の 4 の `user_sessions_logout_success`）。T051 を流して通ることを確かめる。

**Checkpoint**: ログインとログアウトがそろった

---

## Phase 7: User Story 3 - ログインが要るページから、ログインへ誘導される (Priority: P2)

**Goal**: `/login` のログインの画面と、旧 URL `/oauth/google` の転送を作る（要ログインの判定は T027）

**Independent Test**: `/login` と `/oauth/google` の応答のテスト。誘導からログインして戻る E2E は、`/profile` を作る US4 の T062 で確かめる

### Tests for User Story 3（先に書き、失敗することを確かめる）

- [X] T055 [P] [US3] `/login` と旧 URL のテストを書く `test/login-route.test.ts`（contracts/http.md の「経路の一覧」、research.md R-11）。loader を直接呼ぶ。
  - ログインしていなければ 200 の画面。ログイン済みなら 302 で、確かめた `return_to` か `/?locale=<言語>`。
  - `/oauth/google?locale=en` は 302 で `/login?locale=en`（ほかのクエリは捨てる）。
- [X] T056 [P] [US3] E2E を足す `e2e/auth.spec.ts`。`/oauth/google?locale=en` → `/login?locale=en`。`/login` の画面から旧ユーザーでログインすると、`return_to` の画面に戻る。`/oauth/callback`・`/oauth/twitter`・`POST /login`・`/users/new`・`/users`・`/sessions` は 404 のエラーページ（FR-027・FR-034）。

### Implementation for User Story 3

- [X] T057 [US3] `/login` と `/oauth/google` を作る `app/routes/login.tsx`・`app/routes/oauth-google.tsx`・`app/routes.ts`（T055 を通す。`caseSensitive: true`。contracts/screens.md の「ログインの画面」、research.md R-12）。
  - ボタンは画面が動き出すまで `disabled`。`<noscript>` の案内。押した後はヘッダーと同じ流れ（T039 の `login-button`）。
- [X] T058 [US3] `/login` の文言の文案を出す `app/i18n/ja.ts`・`app/i18n/en.ts` の `login.*`（見出し、短い説明、JavaScript が要る旨の案内、処理中の表示が要るならその文言）。日本語と英語の文案を報告に並べ、Nao の承認を待つ印をコメントに付ける。
- [X] T059 （Nao）T058 の `login.*` の文案を承認する（直すところがあれば、Claude が直す）。（2026-12-07 承認。説明は「Googleアカウントでログインします。旧サイトでGoogleログインを使っていた方は、そのまま引き継げます。」に直した〈旧サイトでメールとパスワードを使っていた人は引き継げないため〉。英語も合わせた）

**Checkpoint**: ログインの画面と旧 URL がそろった

---

## Phase 8: User Story 4 - マイページで自分の名前を見て、その場で変える (Priority: P2)

**Goal**: `/profile` で名前を見て、その場で何度でも変えられる。JavaScript が無いときは `/profile/edit` から変えられる

**Independent Test**: 名前の更新の結合テストで、本人の行だけが変わり、他人と未ログインでは1行も変わらない。E2E でその場の編集を3回続けられる

### Tests for User Story 4（先に書き、失敗することを確かめる）

- [X] T060 [P] [US4] 名前の更新のテストを書く `test/db/profile-update.test.ts`（ローカルの D1。contracts/http.md の「名前の更新」のテーブル、research.md R-15、FR-015〜FR-018、SC-003）。action を直接呼ぶ。
  - 本人の行の `name` と `updated_at` だけが変わる。フォームに他人の番号を足しても、他人の行は変わらない。未ログインでは 302 で、D1 は変わらない。
  - 空・空白だけ・51 書記素・値が無いときは 422 で、D1 は変わらない（ふつうの POST と `inline=1` の両方の形）。
  - 成功: ふつうの POST は 303 で `/profile?locale=<言語>`、`inline=1` は 200 `{ ok: true }`。どちらも `flash=success:profiles_update_success`。
  - POST・PATCH・PUT は受け、DELETE は 404。
  - loader のデータは `{ name }` だけで、番号・Google アカウントの ID・セッション ID を含まない（SC-005）。
  - （読んでいないフラッシュのある要求で成功したときに `flash` の `Set-Cookie` が1つだけになることは、middleware を通るので T021 で確かめる。）
- [X] T061 [P] [US4] マイページの E2E を書く `e2e/profile.spec.ts`（quickstart の 4。テストごとに一意の `googleSub`）。
  - その場の編集を3回続けて、3回とも名前が変わり、知らせが出て、履歴が増えない（SC-007）。
  - 空・51 書記素は失敗の知らせで、入力欄が入力した値のまま残る。失敗してから直して送ると、入力欄が閉じ、成功の知らせだけが出る。
  - JavaScript を切った `/profile/edit` から名前を変えると、`/profile` に移り、名前が変わり、知らせが出る。
  - JavaScript が動く `/profile/edit` で空の名前を送ると、422 で入力した値のフォームと失敗の知らせが出る（フォームは `reloadDocument`。T064）。
  - 日本語と英語の文言（`profiles.*`）。
  - マイページの `.data`（`/profile.data?locale=ja`）と HTML に、使った `googleSub` と `__Host-session` の値が入っていない（SC-005。T043 は、マイページができる前なのでトップの HTML と `/_.data` で確かめた）。
- [X] T062 [US4] 誘導の E2E を足す `e2e/profile.spec.ts`（US3 の受け入れシナリオ）。未ログインで `/profile?locale=en`・`/profile/edit?locale=en` を開くと英語の `/login` に移り、ログインすると開こうとした画面に戻る。

### Implementation for User Story 4

- [X] T063 [US4] マイページと名前の更新を作る `app/routes/profile.tsx`（T060 を通す。contracts/screens.md の「マイページ」、research.md R-15）。
  - loader: `requireUser`。名前を返す。
  - action: `requireUser`（戻り先は `/profile?locale=<言語>`）。`user[name]` と `inline` だけを読む。T013 で検証し、`UPDATE users SET name = ?, updated_at = ? WHERE id = ?` の1文（`env.DB`。data-model.md の `users.name`・`users.updated_at`）。0 行なら未ログインとして誘導する。
  - 画面: 「名前を編集」で入力欄と「更新」を出す（`useFetcher`、隠しの値 `inline=1`、送信中は押せない）。`{ ok: true }` で閉じ、ブラウザ側の失敗の知らせを消す。422 でブラウザ側の失敗の知らせ。JavaScript が無いときは「名前を編集」が `/profile/edit?locale=<言語>` へのリンクとして動く。入力欄に `maxlength` を付けない。
  - ふつうの POST の 422 は、`flashContext` に失敗の知らせを入れ、入力した値の入ったフォームを出す。
- [X] T064 [US4] 名前の編集の画面を作る `app/routes/profile-edit.tsx` と `app/routes.ts`（`profile` と `profile/edit`、`caseSensitive: true`。contracts/screens.md の「名前の編集の画面」）。フォームは `<Form method="post" action="/profile?locale=<言語>" reloadDocument>`（JavaScript が動いていても、ふつうの POST で送り、422 の画面に失敗の知らせを出すため。`flashContext` はページ全体の要求でだけ画面に届く）。
- [X] T065 [P] [US4] 文言を足す `app/i18n/ja.ts`・`app/i18n/en.ts`（data-model.md の 4 の `profiles_update_success`・`profiles_update_danger`、5 の `profiles.profile`・`profiles.edit_name`・`profiles.show.back`・`profiles.edit.submit`）。名前の入力欄の読み上げの見出しが要るなら、その文案を報告に出す（Nao の承認は T072）。T061・T062 を流して通ることを確かめる。

**Checkpoint**: マイページがそろい、誘導からログインして戻れる

---

## Phase 9: User Story 5 - アプリ内ブラウザで、外部のブラウザで開く案内を見る (Priority: P3)

**Goal**: X などのアプリ内ブラウザで「Googleログイン」を押すと、ログインを始めずに、外部のブラウザで開く案内を出す

**Independent Test**: 判定の単体テストと、X の利用者エージェントの E2E

### Tests for User Story 5（先に書き、失敗することを確かめる）

- [X] T066 [P] [US5] アプリ内ブラウザの判定のテストを書く `test/auth/in-app-browser.test.ts`（contracts/session.md の「アプリ内ブラウザの判定」のテーブル、research.md R-13）。対象ごとの合成の代表の文字列で真。iPhone の Safari、Android の Chrome、パソコンの Chrome・Edge・Firefox・Safari の代表の文字列で偽。
- [X] T067 [P] [US5] E2E を足す `e2e/auth.spec.ts`。Playwright の `userAgent` に X の文字列を与え、ヘッダーと `/login` の「Googleログイン」を押すと案内が出て、ログインが始まらない（`login.pending` が書かれない）。

### Implementation for User Story 5

- [X] T068 [US5] 判定と案内を作る `app/lib/auth/in-app-browser.ts`・`app/components/in-app-browser-notice.tsx`（T066 を通す）。`app/lib/auth/login-flow.client.ts` の「始める」の最初で判定し、案内を出して止める（`role="status"`。表示中の言語）。
- [X] T069 [US5] 案内の文案を出す `app/i18n/ja.ts`・`app/i18n/en.ts` の `in_app_browser.*`（外部のブラウザ〈Safari・Chrome など〉で開き直す案内。URL を写すボタンを付けるかの案も）。日本語と英語の文案を報告に並べる。T067 を流して通ることを確かめる。
- [X] T070 （Nao）T069 の `in_app_browser.*` の文案（と、URL を写すボタンを付けるか）を承認する。（2026-12-07 承認。URL を写すボタンは付けない）

**Checkpoint**: すべてのユーザーストーリーがそろった

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: 文書の写し、F1 の契約とテストの直し、画面の撮影、全部の検査、CI

- [X] T071 [P] 全体の設計を v0.4 にする `docs/architecture.md`（research.md R-25 のテーブルの 1・2・3・4・5・7・8・9・10・11・12・13・14 節。7 節には、Firebase の Web API キーの制限〈リファラーと API の種類〉と、中継の応答の `Referrer-Policy`〈中継先に無ければ `no-referrer`。憲法 v1.0.3〉も書く）。
- [X] T072 （Nao）承認を待つ文言の残り（T065 の入力欄の読み上げの見出しが要るなら、その文言）を承認する。T059・T070 と合わせて、新しい文言がすべて承認済みであることを確かめる。（2026-12-07 承認。T059・T070 と合わせ、新しい文言はすべて承認済み）
- [X] T073 [P] F1 の契約を直す `specs/001-foundation/contracts/http.md`（D-029 の行と、他のオリジンの要求の 400 の行を、入口の 403〈素の文字。C-013 の例外〉に。「F1 の画面への GET・HEAD 以外の要求は 404」の行に、`Origin` か `Sec-Fetch-Site: same-origin` があるときだけで、どちらも無ければ 403 であることを足す。research.md S-02）。
- [X] T074 [P] 400 についてのコメントを 403 に直す `workers/request-log.ts`・`test/request-log.test.ts`（S-02）。
- [X] T075 [P] よく使うコマンドに `node scripts/check-build-artifacts.ts` を足す `CLAUDE.md`（`--expect-present` の使い方も1行で）。
- [X] T076 [P] 他のオリジンの POST の期待を 400 から 403 に直す `e2e/headers.spec.ts`（S-02）。あわせて、他のオリジンからの名前の更新とログアウトが 403 で、名前が変わらずログインが続くこと、`GET /logout`・`GET /auth/session` が 404 のエラーページであることを足す（quickstart の 4）。
- [X] T077 画面の撮影とコントラストの検査に F3 の画面を足す `e2e/screenshots.spec.ts`・`e2e/contrast.spec.ts`（合成データのユーザー、テスト用ログイン）。
  - 撮影（contracts/screens.md の「画面の撮影」）: ログイン中のヘッダー（トップ）、`/login`、アプリ内ブラウザの案内、マイページ（表示・編集中・失敗）、`/profile/edit`、ログインの成功・ログアウト・名前の更新の成功の知らせ。
  - コントラスト（axe の `color-contrast`。F1 の `contrast.spec.ts` と同じく、ライト／ダーク × 日本語／英語）: `/login`、ログイン中のヘッダー（トップ）、マイページ（表示・編集中）、`/profile/edit`（D-019 はマイページの見出しと名前の入力欄が白地に白だった。architecture.md 11 節）。
  - 実装で見つけたこと: ライトで、写真の上の枠の中の outline のボタン（`/login` のボタン、マイページの「名前を編集」）が白地に白だった（比 1.01）。`app/components/ui/button.tsx` の outline に文字の色（`text-foreground`）を足して直した。撮影は `--grep @f3` で F3 の分だけを撮る（`e2e/screenshots.spec.ts` の冒頭）。
- [X] T078 画面を撮る: `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium pnpm screenshots`（ライト／ダーク × 日本語／英語。保存先は `specs/003-auth-mypage/screenshots/`）。合成データだけが写っていることを確かめる。
- [X] T079 quickstart の 2・3 の検査を全部流す（`pnpm exec prisma generate`、`node scripts/check-migrations.ts`、`pnpm check:forbidden`、`pnpm typecheck`、`pnpm test`、`CLOUDFLARE_ENV=production pnpm build`、`node scripts/check-build-artifacts.ts`）。
- [X] T080 quickstart の 4 の E2E を全部流す（`pnpm db:reset` → `pnpm test:e2e` → `node scripts/check-build-artifacts.ts --expect-present`。Chromium のパスを付ける）。
- [X] T081 [P] 進み具合を写す `docs/STATUS.md`・`ROADMAP.md`（F3 の実装が済んだこと、Nao の作業〈staging の secret、マージの後の確認、T26〉）。
- [X] T082 （CI）gh で CI の手動の実行を起こし、流したコミットと結果を PR の説明に書く（起こせなければ Nao に頼む）。

---

## Phase 11: マージの後（staging の確認）

**Purpose**: 本物の Google ログインと Workers Logs・CPU 時間を、staging で確かめる（quickstart の 6）。結果は `docs/staging-checks.md` の F3 に、合否と件数だけを書く

- [X] T083 （Nao）staging の Worker に secret `FIREBASE_API_KEY` を入れる（Cloudflare のダッシュボードか `wrangler secret put FIREBASE_API_KEY --env staging`。値はチャットに貼らない。S-03）。
  - あわせて、Google Cloud のコンソールで、その Web API キーに制限が付いていることを確かめる（憲法 III。quickstart の 6 の「出す前」）: アプリケーションの制限は HTTP リファラー（staging のホスト）、API の制限は Identity Toolkit API と Token Service API。
- [X] T084 （Nao）F3 を main に入れてから、Actions の「Deploy staging」を main で動かす（マイグレーション `0002_sessions.sql` を含むため。CLAUDE.md）。
- [X] T085 （Nao）quickstart の 6 の確かめ（1〜10、5a〜5c）を実機で行い、結果をチャットで伝える。
- [X] T086 結果を書く `docs/staging-checks.md` の F3（合否と件数だけ。名前・メールアドレス・ID は書かない）。CPU 時間が 10ms に当たるなど、外れたものがあれば Nao に知らせ、直す PR を出す。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**: すぐ始められる（関門1を通った後）。
- **Foundational（Phase 2・3）**: Setup の後。Phase 3 は Phase 2 の決まり（T011〜T017）を使う。すべてのユーザーストーリーを止める。
- **US1（Phase 4）**: Foundational の後。
- **US6（Phase 5）**: US1 の後（ブラウザ側の差し替えが T038 の `firebase-client.ts` の形に合わせる）。
- **US2〜US5（Phase 6〜9）**: US6 の後（E2E がテスト用ログインを使う）。US2・US3・US5 は互いに独立。US4 は US3 の `/login` を誘導先に使う（T062）。
- **Polish（Phase 10）**: すべてのユーザーストーリーの後。
- **マージの後（Phase 11）**: PR のマージの後。

### User Story Dependencies

- **US1（P1）**: Foundational だけに依る。
- **US6（P3）**: US1 の `login.server.ts`（T024）と `firebase-client.ts`（T038）に依る。優先度は低いが、ほかの E2E の土台なので先に置く。
- **US2（P1）**: US1 の `workers/session-routes.ts`（T035）に `/logout` を足す。
- **US3（P2）**: Foundational の `requireUser`（T027）と US1 の `login-button`（T039）に依る。
- **US4（P2）**: Foundational と US3（誘導先の `/login`）に依る。
- **US5（P3）**: US1 の `login-flow.client.ts`（T038）に依る。

### Within Each User Story

- テストを先に書き、実装の前に失敗することを確かめる（憲法 VI）。
- 決まり（`app/lib/auth/`）→ 入口（`workers/`）→ 画面（`app/routes/`・`app/components/`）→ 文言 → E2E の順。
- Phase の区切りで検査を流し、メインのセッションが確かめてからコミットして push する。

### Parallel Opportunities

- 同じ Phase の [P] のテストは、別々のファイルなので並べて書ける。
- 同じファイルを触るタスクは [P] にしていない: `app/i18n/ja.ts`・`app/i18n/en.ts`（T037・T054・T058・T065・T069）、`workers/session-routes.ts`（T035・T052）、`workers/handler.ts`（T028・T036）、`app/routes.ts`（T045・T057・T064）、`e2e/auth.spec.ts`（T043・T051・T056・T067）、`e2e/profile.spec.ts`（T061・T062）、`e2e/errors.spec.ts`・`e2e/headers.spec.ts`（T028・T036・T076）、`app/root.tsx`（T026・T039）、`test/session-routes.test.ts`（T029・T049）。
- 実装はサブエージェントに Phase を1つずつ渡す（CLAUDE.md の「作業の分担」）。同じファイルを触る Phase を並べて動かさない。

---

## Parallel Example: User Story 1

```text
# テストを並べて書く（別々のファイル）:
T029 test/session-routes.test.ts
T030 test/auth-proxy.test.ts
T031 test/auth-logs.test.ts
T032 test/auth/login-flow.test.ts

# 実装の [P]:
T033 app/lib/auth/auth-log.server.ts
T034 workers/auth-proxy.ts
T037 app/i18n/ja.ts・en.ts
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1（Setup）→ Phase 2・3（Foundational）
2. Phase 4（US1）: サーバーの口と画面
3. Phase 5（US6）: テスト用ログインで US1 の E2E を通す
4. **止めて確かめる**: ログインと、ビルドの検査が動く

### Incremental Delivery

1. Setup + Foundational → セッションと入口の守り
2. US1 + US6 → ログインと E2E の土台（MVP）
3. US2 → ログアウトと期限切れの削除
4. US3 → ログインの画面と旧 URL
5. US4 → マイページ
6. US5 → アプリ内ブラウザの案内
7. Polish → 文書・撮影・全部の検査・CI
8. 関門2: `/speckit-converge`（Converged まで）→ 独立したコードのレビュー（Opus のサブエージェント）→ 撮影と CI の結果を PR に載せ、Nao の承認 → マージ → Phase 11

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- 各ストーリーは、単独で確かめられる
- テストは先に書き、失敗を確かめてから実装する（憲法 VI）
- Phase の区切りで検査を流し、コミットして push する
- （Nao）（CI）のタスクで止まり、頼むことを Nao に伝える
- 実データの値（店名・メールアドレス・place_id・アカウント ID・API キー）を、コード・テスト・コミット・PR に書かない

---

## Phase 12: 独立したコードのレビューの指摘（2026-12-07）

関門2の前の、独立したコードのレビュー（Opus のサブエージェント。HIGH 0・MEDIUM 1・LOW 6）の指摘を直す。LOW-5（公開鍵の取り直しの失敗のときに前の鍵を使わない）と LOW-6（取得の途中の Promise の共有。推測）は、契約〈R-07〉に反せず、起きる見込みと影響が小さいので見送り、理由を PR の説明に書く。

- [X] T087 [US1] エラーページ（404・500）でも、Google から戻ったときの処理・bfcache の `pageshow`・`data-hydrated` が動くようにする `app/root.tsx`（今は root の `App` の副作用にあり、エラーページでは `App` の代わりに `ErrorBoundary` が描かれるので動かない。`Layout` の中〈`ClientFlashProvider` の内側〉に置く部品に移し、設定は `useRouteLoaderData("root")` で読む。page_view〈`Analytics`〉は `App` のまま）。先に E2E を足して失敗を確かめる `e2e/auth.spec.ts`（「404 の画面からヘッダーのボタンでログインすると、その 404 の画面に戻り、ログイン中のヘッダーと成功の知らせが出る」）。契約を直す `contracts/screens.md`（`data-hydrated` を付ける所）・`contracts/session.md`（戻ったときの処理の置き場）・`docs/architecture.md` 13 節の3。レビュー MEDIUM-1。
- [X] T088 [US4] 名前の更新の本文の大きさに上限を置く `app/routes/profile.tsx`（`request.formData()` の前に `Content-Length` を見て、無いか 8,192 バイトを超えたら、本文を読まずに「値が無い」と同じ 422 にする）。→ 確かめで直した: `Content-Length` が無い要求は断らず、読みながら 8,192 バイトで止める（`app/lib/read-limited-body.ts`。`/auth/session` と共有。本番の経路でヘッダーが落ちても名前の更新を壊さないため）。名前の検証に UTF-16 の長さ 1,000 までの上限を足す `app/lib/auth/name-rules.ts`（結合文字を重ねた値が、50 書記素のまま大きくなるのを防ぐ。超えたら `too_long`）。先にテストを足して失敗を確かめる（`test/auth/` の名前の決まりのテスト、`test/db/profile-update.test.ts` か `app/routes/profile.tsx` の action のテスト）。research.md R-15 に1行足す。レビュー LOW-1・LOW-2。
- [X] T089 [US3] `/login` の画面では、ヘッダーの「Googleログイン」も `return_to` の戻り先を使う `app/components/login-button.tsx`（今は「今の画面」〈`/login…`〉を戻り先にし、`/login` は拒む決まりなのでトップに落ちる。画面の中のボタンと同じ戻り先にする。戻り先の確かめは今の流れ〈`return-to.ts`〉に任せる）。先に E2E を足して失敗を確かめる `e2e/auth.spec.ts`。レビュー LOW-3。
- [X] T090 [US1] 戻ったときに設定が無い（別のタブでログイン済み）ときも、SDK の状態をタブに残さない `app/lib/auth/login-flow.client.ts`（SDK を読み込めないので、`sessionStorage` の `firebase:` で始まる値を消してから `login.pending` を消す）。先にテストを足して失敗を確かめる（`test/auth/` の login-flow のテスト）。`contracts/session.md` に1行足す。レビュー LOW-4。
- [X] T091 検査を流す（`pnpm typecheck`・`pnpm test`・`pnpm check:forbidden`・`CLOUDFLARE_ENV=production pnpm build` → `node scripts/check-build-artifacts.ts`・E2E の全部）。
