# Quickstart: 認証とマイページ（F3）の確かめ方

**Date**: 2026-12-06 | **Plan**: [plan.md](plan.md)

F3 が動くことを確かめる手順。1〜5 はマージの前（Claude と CI）、6 はマージの後（staging。Nao の実機）。中身の約束は [contracts/](contracts/) と [data-model.md](data-model.md) にあり、ここでは繰り返さない。実データの値は書かない（件数と合否だけ）。

## 1. 前提

- Node 26（クラウドのセッションは Node 22 で、`engines` の警告が出るが動く）と pnpm 12（`packageManager`）。
- 依存: `pnpm install`（`firebase` 13.4.0 が入る。R-24）。
- 手元の D1 を作り直し、合成データを入れる: `pnpm db:reset`（`pnpm dev` を止めてから。マイグレーション `0002_sessions.sql` も当たる）。
- Firebase の設定は手元に無くてよい（無いときは、ログインのボタンを押すと失敗の知らせが出る。テスト用ログインは E2E のビルドだけ）。

## 2. 検査（push の前に Claude が流す。CI の `check` と同じ）

```sh
pnpm exec prisma generate
node scripts/check-migrations.ts          # 0002_sessions.sql とスキーマが食い違わない。作り直しが無い
pnpm check:forbidden                      # $transaction・Cascade が無い
pnpm typecheck
pnpm test                                 # workerd と Node の Vitest（下の 3）
CLOUDFLARE_ENV=production pnpm build
node scripts/check-build-artifacts.ts     # テスト用ログインの口と目印が無い（終了コード 0）
```

- `prisma migrate diff` で `0002_sessions.sql` を作ったときは、出力に `CREATE TABLE "sessions"` があることを確かめた（空の出力で正常終了することがあるため）。

## 3. Vitest で確かめること（主なもの）

| 対象 | 期待 | 契約 |
| --- | --- | --- |
| ID トークンの確かめ | 正しいものだけ通り、各項目をひとつずつ外したものは理由のコードつきで拒む。5分の境目 | session.md |
| 紐付け | 合成の旧ユーザー（`synthetic-user-0001`）は同じ番号、新しい人は新しい番号。同時の初回ログインで1人。名前の無い新しい人は失敗 | session.md |
| セッション | 作成・読み取り・延長が1日1回・ログアウトでその行だけ消える・期限切れは未ログイン扱いで Cookie が消える | session.md |
| 名前の更新 | 本人の行だけが変わる。他人の番号を送っても、未ログインでも、D1 の行が変わらない。空・空白だけ・51 書記素は 422 | http.md |
| 入口 | 他のオリジンの POST は 403 で D1 に届かない。`/__/auth/*` の中継の決まり。中継でログが出ない | http.md、logs-and-jobs.md |
| 定期の処理 | 期限切れの行だけが消える。1,000 行の上限。座標の更新が失敗しても動く | logs-and-jobs.md |
| ログ | トークン・セッション ID・合成の Google アカウントの ID・メールアドレスの形が出ない | logs-and-jobs.md |
| テスト用ログイン | `e2e` 以外の `APP_ENV` では 404。`app/routes.ts` は e2e のビルドでだけ経路を含む | test-login.md |

## 4. E2E（Playwright。CI の `e2e` と同じ）

```sh
pnpm build:e2e && node scripts/check-build-artifacts.ts --expect-present   # 目印がある（検査が素通りしない）
pnpm test:e2e
```

- このクラウドのセッションでは、`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium` を付けて流す（CLAUDE.md）。
- E2E の前に、手元の D1 に合成データを入れておく（`pnpm db:reset`）。
- 確かめる主なシナリオ（spec の US1〜US6）

| シナリオ | 期待 |
| --- | --- |
| ヘッダーから旧ユーザーでログイン（日本語・英語） | 押した画面に戻り、「Googleアカウントでログインしました」／「Logged in with Google account」が出て、ヘッダーが「マイページ」「ログアウト」になる。英語は英語のまま |
| 新しい人でログイン | 新しいユーザーができ、マイページにその名前 |
| 取り消し・SDK の失敗・401 | 取り消しは何も出ない。ほかは失敗の知らせ。エラーページにならない |
| 未ログインで `/profile`・`/profile/edit?locale=en` | `/login`（同じ言語）に移り、ログインすると開こうとした画面に戻る |
| `/oauth/google?locale=en` | `/login?locale=en` |
| マイページのその場の編集を3回 | 3回とも名前が変わり、知らせが出る。空・51 書記素は失敗の知らせで入力欄が残る |
| JavaScript を切って `/profile/edit` から名前を変える | `/profile` に移り、名前が変わり知らせが出る |
| ログアウト（日本語・英語） | トップに移り「ログアウトしました」／「Logged out」。前の Cookie を送っても未ログイン |
| 他のオリジンからの名前の更新・ログアウト | 403。名前は変わらず、ログインは続く |
| アプリ内ブラウザ（X の利用者エージェント） | 押すと案内が出て、ログインは始まらない |
| Cookie の属性 | `__Host-session` に `Path=/`・HttpOnly・Secure・SameSite=Lax・`Max-Age=2592000` |
| `/__e2e/login` は e2e のビルドでだけ動く | 手元のビルドを `vite preview` で開くと 404（別の小さな検査。test-login.md） |

- 画面の撮影（関門2）: `pnpm screenshots`（同じく Chromium のパスを付ける）。対象は contracts/screens.md の「画面の撮影」。合成データだけで撮る。

## 5. 手元で本物の Google ログインを試す（任意）

ふだんは要らない。Firebase の画面と Google Cloud の OAuth の設定を変えるので、Nao が決めたときだけ行う。

1. `.dev.vars` に、staging の Firebase の3つの値（`FIREBASE_PROJECT_ID`・`FIREBASE_AUTH_DOMAIN`・`FIREBASE_API_KEY`）を入れる（git が無視する）。
2. Firebase の承認済みドメインに `localhost` があることと、Google Cloud の OAuth のクライアントのリダイレクト URI に `http://localhost:5173/__/auth/handler` があることを確かめる（無ければ足す）。
3. `pnpm dev` で開き、「Googleログイン」を押す。

## 6. マージの後の staging の確認（Nao の実機。結果は `docs/staging-checks.md` の F3）

**出す前**（Nao）:

- staging の Worker に secret `FIREBASE_API_KEY` を入れる（Cloudflare のダッシュボードか `wrangler secret put FIREBASE_API_KEY --env staging`。値はチャットに貼らない。S-03）。
- F3 はマイグレーション（`0002_sessions.sql`）を含むので、main に入れてから「Deploy staging」を動かす（CLAUDE.md）。
- Firebase の承認済みドメインと OAuth のリダイレクト URI は、T12 で staging のホストを入れてある（変えない）。

**確かめること**（合否と件数だけを書く。名前・メールアドレス・ID は書かない）:

| # | 確かめること | 期待 |
| --- | --- | --- |
| 1 | iPhone の Safari と Android の Chrome で、トップと `/contact` から「Googleログイン」 | Google でアカウントを選ぶと、押した画面に戻り、知らせが出て、ヘッダーが変わる |
| 2 | 旧サイトでログインしていた Google アカウントでログインし、マイページを開く | 旧サイトの名前が出る（合否だけ） |
| 3 | ログアウトして `/profile?locale=en` を開き、ログインする | 英語の `/login` に移り、ログインの後に英語のマイページに戻る |
| 4 | マイページで名前を2回変え、元に戻す | 2回とも変わり、知らせが出る |
| 5 | ログアウトして、ブラウザの「戻る」 | ログイン中の画面が出ない（読み直される） |
| 6 | Workers Logs で、ログインの間の行を見る | `/__/auth/` を含む行が無い。`type: "auth"` の行に番号・名前・ID・メールアドレスが無い |
| 7 | Workers Logs で、毎時 23 分の行を見る | `job: "session-cleanup"` の行が `ok: true` で出る（`deleted` は 0 でよい） |
| 8 | Workers の metrics で CPU 時間を見る | `POST /auth/session`、名前の更新（`POST /profile`。Prisma）、ログイン中の画面が 10ms に収まる。名前の更新が当たるなら、Claude に知らせる（R-05 で `env.DB` に替える） |
| 9 | （できれば）X のアプリで staging の URL を開き、「Googleログイン」 | 外部のブラウザで開く案内が出る。Cloudflare Access の内側で開けなければ、公開の後に回す |

**本番**（P7 の前。T26）: 本番用の Firebase のプロジェクトを作り、`wrangler.jsonc` の本番の `vars`（プロジェクトの ID と authDomain）と secret（API キー）、承認済みドメイン、OAuth のリダイレクト URI を入れる。手順は P7 の手順書に足す。
