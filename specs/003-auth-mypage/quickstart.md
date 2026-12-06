# Quickstart: 認証とマイページ（F3）の確かめ方

**Date**: 2026-12-06 | **Plan**: [plan.md](plan.md)

F3 が動くことを確かめる手順。1〜5 はマージの前（Claude と CI）、6 はマージの後（staging。Nao の実機）。中身の約束は [contracts/](contracts/) と [data-model.md](data-model.md) にあり、ここでは繰り返さない。実データの値は書かない（件数と合否だけ）。

## 1. 前提

- Node 26（クラウドのセッションは Node 22 で、`engines` の警告が出るが動く）と pnpm 12（`packageManager`）。
- 依存: `pnpm install`（`firebase` 13.4.0 が入る。R-24）。
- 手元の D1 を作り直し、合成データを入れる: `pnpm db:reset`（`pnpm dev` を止めてから。マイグレーション `0002_sessions.sql` も当たる）。
- Firebase の設定は手元に無くてよい（無いときは、ログインのボタンを押すと失敗の知らせが出る。テスト用ログインは E2E のビルドだけで、E2E のビルドには合成の設定が入っている）。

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
| 紐付け | テストで入れた合成の旧ユーザー（`synthetic-user-0001` など）は全員が同じ番号、新しい人は新しい番号。同時の初回ログインで1人。名前の無い新しい人は失敗。既にいる人のログインで `sqlite_sequence` が変わらない | session.md |
| セッション | 作成・読み取り・延長が1日1回・ログアウトでその行だけ消える・期限切れは未ログイン扱いで Cookie が消える。同じ名前の `Set-Cookie` が1つだけ（延長の要るセッションでのログアウト、読んでいないフラッシュのある要求での名前の更新） | session.md |
| 名前の更新 | 本人の行だけが変わる。他人の番号を送っても、未ログインでも、D1 の行が変わらない。空・空白だけ・51 書記素は 422。`inline=1` の成功は 200 `{ok:true}`、ふつうの POST の成功は 303 | http.md |
| 入口 | 他のオリジンの POST と、`Origin`・`Sec-Fetch-Site` の無い POST は 403 で D1 に届かない。`/auth/session` と `/logout` の方法ごとの応答（ほかは 404 のエラーページ）。`/__/auth/*` の中継の決まり（足すヘッダーと上書きしないヘッダー）。中継でログが出ない | http.md、logs-and-jobs.md |
| 戻り先 | 外のサイト・内部の口・`.data` で終わるパスはトップ | session.md |
| 定期の処理 | 期限切れの行だけが消える。1,000 行の上限。座標の更新が失敗しても動く | logs-and-jobs.md |
| ログ | トークン・セッション ID・合成の Google アカウントの ID・メールアドレスの形が出ない | logs-and-jobs.md |
| テスト用ログイン | `e2e` 以外の `APP_ENV` では 404。`app/routes.ts` は e2e のビルドでだけ経路を含む。e2e の Firebase の `vars` は合成の値で、どの環境にも `AIza` の形が無い | test-login.md |

## 4. E2E（Playwright。CI の `e2e` と同じ）

```sh
pnpm db:reset                                              # 手元の D1 にマイグレーションと合成データ（pnpm dev を止めてから）
pnpm test:e2e                                              # webServer が pnpm build:e2e でビルドして vite preview で開く
node scripts/check-build-artifacts.ts --expect-present     # そのビルドに目印がある（検査が素通りしない）
```

- このクラウドのセッションでは、`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium` を付けて流す（CLAUDE.md）。
- 名前を変えるテストと新しい人のテストは、テストごとに一意の `googleSub` を使う。既にいる合成のユーザーは読むだけ（並べて動くため。test-login.md）。
- ボタンやリンクを押す前に、画面が動き出した印（`<html data-hydrated>`）を待つ（contracts/screens.md）。
- 確かめる主なシナリオ（spec の US1〜US6）

| シナリオ | 期待 |
| --- | --- |
| ヘッダーから旧ユーザーでログイン（日本語・英語） | 押した画面に戻り、「Googleアカウントでログインしました」／「Logged in with Google account」が出て、ヘッダーが「マイページ」「ログアウト」になる。英語は英語のまま |
| 新しい人でログイン | 新しいユーザーができ、マイページにその名前 |
| 取り消し・SDK の失敗・401 | 取り消しは何も出ず、もう一度押せる。ほかは失敗の知らせ（401 は状態コードも確かめる）。エラーページにならない |
| 未ログインで `/profile`・`/profile/edit?locale=en` | `/login`（同じ言語）に移り、ログインすると開こうとした画面に戻る |
| `/oauth/google?locale=en` | `/login?locale=en` |
| マイページのその場の編集を3回 | 3回とも名前が変わり、知らせが出る。履歴が増えない。空・51 書記素は失敗の知らせで入力欄が残る |
| その場の編集で失敗してから、直して送る | 入力欄が閉じ、名前が変わり、成功の知らせだけが出る（失敗の知らせが残らない） |
| JavaScript を切って `/profile/edit` から名前を変える | `/profile` に移り、名前が変わり知らせが出る |
| JavaScript が動く `/profile/edit` で空の名前を送る | 422 で、入力した値のフォームと失敗の知らせが出る（フォームは `reloadDocument`） |
| ログアウト（日本語・英語） | トップに移り「ログアウトしました」／「Logged out」。前の Cookie を送っても未ログイン |
| 他のオリジンからの名前の更新・ログアウト（`e2e/headers.spec.ts` の他のオリジンの POST を 400 から 403 に直す） | 403。名前は変わらず、ログインは続く |
| `GET /logout`・`GET /auth/session` | 404 のエラーページ |
| アプリ内ブラウザ（X の利用者エージェント） | 押すと案内が出て、ログインは始まらない |
| Cookie の属性 | `__Host-session` に `Path=/`・HttpOnly・Secure・SameSite=Lax・`Max-Age=2592000` |
| `/__e2e/login` は e2e のビルドでだけ動く | E2E では確かめない。staging・本番のビルドに無いことは、ビルドの出力の検査（tasks T040・T044）、`app/routes.ts` の経路の一覧のテスト（T041・T045）、deploy.sh が検査を流す順序のテスト（T041・T047）で確かめる（test-login.md） |

- 画面の撮影（関門2）: `pnpm screenshots`（同じく Chromium のパスを付ける）。対象は contracts/screens.md の「画面の撮影」。合成データだけで撮る。

## 5. 本物の Google ログインは staging で試す

手元（`pnpm dev`）では、本物の Google ログインは試さない。

- Firebase の SDK は、ハンドラの URL をいつも `https://<authDomain>/__/auth/handler` で作る（research.md R-09）。手元は `http://localhost:5173` なので、中継を使う作り（authDomain に自サイトのホスト）では開けない。
- 手元だけ authDomain に本物の `<プロジェクト>.firebaseapp.com` を渡せば動くが、本番と違う道を通るので、確かめにならない。
- 本物のログインは、マージの後に staging で確かめる（6）。手元では、E2E のテスト用ログイン（4）で流れを確かめる。

## 6. マージの後の staging の確認（Nao の実機。結果は `docs/staging-checks.md` の F3）

**出す前**（Nao）:

- staging の Worker に secret `FIREBASE_API_KEY` を入れる（Cloudflare のダッシュボードか `wrangler secret put FIREBASE_API_KEY --env staging`。値はチャットに貼らない。S-03）。
- F3 はマイグレーション（`0002_sessions.sql`）を含むので、main に入れてから「Deploy staging」を動かす（CLAUDE.md）。
- Firebase の承認済みドメインと OAuth のリダイレクト URI は、T12 で staging のホストを入れてある（変えない）。
- Google Cloud のコンソールで、staging の Firebase の Web API キーに制限が付いていることを確かめる（憲法 III。Maps のブラウザ用キーと同じ考え）: アプリケーションの制限は HTTP リファラー（staging のホスト）、API の制限は Identity Toolkit API と Token Service API。付けた後に 1 のログインが通ることで、制限が中継の形に合っていることも分かる。

**確かめること**（合否と件数だけを書く。名前・メールアドレス・ID は書かない。期待から外れたものがあれば、Claude が Nao に知らせ、直す PR を出す。tasks T086）:

| # | 確かめること | 期待 |
| --- | --- | --- |
| 1 | iPhone の Safari と Android の Chrome で、トップと `/contact` から「Googleログイン」 | Google でアカウントを選ぶと、押した画面に戻り、知らせが出て、ヘッダーが変わる |
| 2 | 旧サイトでログインしていた Google アカウントでログインし、マイページを開く | 旧サイトの名前が出る（合否だけ） |
| 3 | ログアウトして `/profile?locale=en` を開き、ログインする | 英語の `/login` に移り、ログインの後に英語のマイページに戻る |
| 4 | マイページで名前を2回変え、元に戻す | 2回とも変わり、知らせが出る |
| 5 | ログアウトして、ブラウザの「戻る」 | ログイン中の画面が出ない（読み直される） |
| 5a | 「Googleログイン」を押し、Google の画面で取り消して（閉じる・戻るなど）サイトに戻る | 知らせが出ず、もう一度「Googleログイン」を押せる（FR-005） |
| 5b | 「Googleログイン」を押し、Google の画面でブラウザの「戻る」を押す | 元の画面に戻り、ボタンを押せる（bfcache で戻ったとき。R-09） |
| 5c | パソコンの Chrome でログインし、戻った画面で開発者ツールのコンソールに `document.referrer` を入れる | 空か、サイトのオリジンだけ（`/__/auth/` の URL やクエリが入らない。R-18） |
| 6 | Workers Logs で、ログインの間の行を見る | `/__/auth/` を含む行が無い。`type: "auth"` の行に番号・名前・ID・メールアドレスが無い |
| 7 | Workers Logs で、毎時 23 分の行を見る | `job: "session-cleanup"` の行が `ok: true` で出る（`deleted` は 0 でよい） |
| 8 | Workers の metrics で CPU 時間を見る | `POST /auth/session`、名前の更新（`POST /profile`）、ログイン中の画面が 10ms に収まる。当たるなら、Claude に知らせる（Free の上限。T7） |
| 9 | （できれば）X のアプリで staging の URL を開き、「Googleログイン」 | 外部のブラウザで開く案内が出る。Cloudflare Access の内側で開けなければ、公開の後に回す |
| 10 | iPhone の VoiceOver をオンにして、マイページで名前を2回続けて同じ名前に変える | 2回とも「プロフィールを更新しました」が読み上げられる（知らせごとの `key`。R-16） |

**本番**（P7 の前。T26）: 本番用の Firebase のプロジェクトを作り、`wrangler.jsonc` の本番の `vars`（プロジェクトの ID と authDomain）と secret（API キー）、承認済みドメイン、OAuth のリダイレクト URI を入れる。Web API キーには、本番のホストのリファラーと、Identity Toolkit API・Token Service API の制限を付ける。手順は P7 の手順書に足す。
