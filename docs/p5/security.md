# セキュリティの確認（P5）

2026-12-14、main の `5c1703e` のコードとテストを読んで確かめた。決まりの正は憲法 III と [../architecture.md](../architecture.md) 7・8・13・14 節。

**結果: 直すべき問題は見つからなかった。**

## 確かめたこと

| 観点 | 確かめたこと | 結果 |
| --- | --- | --- |
| 他人の旅程表・お気に入りを操作できない | 行を書く・消す文（`app/lib/plans.server.ts`・`plan-deletion.server.ts`・`favorites.server.ts`・`auth/profile.server.ts`）は、どれも文の中に持ち主の条件（ログイン中のユーザーの番号）を持つ。先に読んで確かめてから書く形は無い。並べ替えは、動かした行の旅程表の持ち主を文の中で確かめ、本文の並びがその旅程表の店とちょうど同じときだけ書く。持ち主は本文やクエリの値で指させない | 問題なし。他人・未ログインのテストは `test/plans-route`・`favorites-route`・`izakaya-plan-route`・`izakaya-plan-reorder-route`・`izakaya-plans-route` と E2E の `plan-edit`・`plan-reorder`・`plan-add`・`plans`・`profile` にある |
| 非公開の旅程表 | 持ち主でない人には中身を返さずに一覧へ移す（R13。D-004）。編集の画面は持ち主でなければ 404（存在を明かさない） | 問題なし（`plans` の E2E と `test/plans-route`） |
| CSRF | 状態を変える要求は、入口で `Origin`・`Sec-Fetch-Site` を確かめる（`workers/csrf.ts`）。セッションの Cookie は `SameSite=Lax`。状態を変える操作を GET で作っていない（`/logout` も POST・DELETE だけ） | 問題なし（`test/csrf.test.ts`、E2E の `plans-csrf`） |
| XSS | 利用者が入れる値（旅程表名・説明・名前・検索語）は React の文字として出す。`dangerouslySetInnerHTML` は2か所だけで、中身は固定の文字と設定の値（フォントの CSS の URL、GA の測定 ID）を `JSON.stringify` で入れたもの。利用者の値は入らない。X の共有の URL は `URLSearchParams` で組む。`target="_blank"` の3か所はどれも `rel="noopener noreferrer"` | 問題なし |
| 戻り先（`return_to`）の悪用 | ログインの戻り先は確かめた値だけを使う | 問題なし（`test/auth/return-to.test.ts`） |
| セキュリティヘッダー | Worker の応答と静的ファイル（`public/_headers`）に HSTS・`X-Frame-Options`・`X-Content-Type-Options`・`Referrer-Policy`。staging だけ `X-Robots-Tag` | 問題なし（`test/security-headers.test.ts`、E2E の `headers`、staging の F1 の 2） |
| セッション | セッション ID は 43 文字の乱数で、D1 には SHA-256 のハッシュだけ。`__Host-` の Cookie で `HttpOnly; Secure`。期限切れの行は定期の処理で消す | 問題なし（`test/session-middleware`・`session-routes`） |
| 秘密情報 | `VITE_` で始まる変数に秘密を入れていない。リポジトリに API キー・秘密鍵の形の文字列が無い（`test/fixtures/firebase/` の Google の公開の証明書だけ）。ブラウザ用の Maps キーと Firebase の Web API キーは Workers の secret に置き、サーバーが HTML に入れる | 問題なし |
| ログ | 許可した項目だけを出す（メールアドレス・Google の ID・緯度経度・セッション ID・Cookie・ID トークンを出さない）。座標は URL に載せない（C-015） | 問題なし（`test/request-log`・`auth-logs`、staging の F1 の 4・F3） |
| テスト用ログイン | E2E のビルドにだけあり、staging・本番のビルドに入らない | 問題なし（`scripts/check-build-artifacts.ts`。CI の `check`） |
| 依存の既知の脆弱性 | lockfile の全 807 版（738 の名前）を、npm の公式の照会の口（`pnpm audit` が使うもの）に問い合わせた | **0 件**（2026-12-14）。GitHub の Dependabot の通知は、このリポジトリでは切ってある |

## 付けていないもの（決まっていること・任意）

- **CSP と `Permissions-Policy`**: 付けていない。現行に無く、[../architecture.md](../architecture.md) 7 節で「付けるなら差分台帳に足して決める」とした。React が値を文字として出すので、今のところ XSS の入り口は見つかっていないが、付ければもう一段守れる。Google の地図・写真の部品、Firebase、GA、Google Fonts の読み込み先があるので、付けるなら staging で確かめながら足す。P7 の前に Nao が決める（任意）。
- **`pnpm audit` を CI に**: 今は CI に無い。足すと、新しい脆弱性が出た日に CI が止まるので、止める段階（`--audit-level`）と合わせて Nao が決める（任意）。
- **要求の数の制限**: 入れていない（現行にも無い）。日本以外からのアクセスは WAF で止めている（C-017）。Google の費用は日次クォータと予算アラートで守る（C-003）。
