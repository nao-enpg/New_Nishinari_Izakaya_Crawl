# システム全体の設計（architecture）

**版**: 0.3（2026-12-06） | **状態**: F2 で確かめ済み（F1・F2 の実装と突き合わせた。認証・CSRF は方針だけで、F3 で確かめる）

この文書は、西成泥酔旅行 TS版のシステム全体の設計の正（憲法「Technology & Platform Constraints」）。

- F1 の plan（`specs/001-foundation/`）と F2 の plan（`specs/002-data-migration/`）で決めたものを写した。中身の比較と理由は、それぞれの `research.md`（S-xx・R-xx）を見る。
- F2 以降の plan は、これを読んで合わせる。変えるときは、同じ PR でこの文書を直す。
- 「方針だけ」の節（認証・CSRF）は、F3 で確かめて書き足す。

## 1. 全体の構成

```text
ブラウザ
  │  HTTPS
  ▼
Cloudflare（nishinari-izakaya.net）
  ├─ WAF: 日本以外を止める（C-017。設定済み）
  ├─ 静的ファイル（public/ とビルドの /assets/*）: Worker を通らずに返す
  └─ Worker（workers/app.ts → workers/handler.ts）
       ├─ /__/auth/* → Firebase Authentication の authDomain へ中継（F3）
       └─ React Router（SSR）
            ├─ D1（F2 以降。Prisma と env.DB.batch()）
            └─ 定期の処理（Cron。座標の取り直し。F2）

ブラウザから直接: Google アナリティクス（本番だけ）、Google Fonts、Google フォーム（問い合わせの送信）、
                  Maps JavaScript API と Places UI Kit（F4）、Firebase Authentication（F3）
```

- 構成の部品と版の正は、憲法と `package.json`。
- Cloudflare のプラン: Workers Free（CPU 10ms／要求）。有料プランへの加入の時期は Nao が決める（STATUS.md T7）。Free の上限に当たりそうな機能は、その plan で Nao に知らせる。

## 2. ディレクトリ構成

| 場所 | 中身 |
| --- | --- |
| `app/root.tsx` | 共通の枠（`<html lang>`・`<head>`・ヘッダー・フラッシュ）、root の loader と middleware、エラーページ |
| `app/entry.server.tsx` | サーバーの描画の入口。失敗のログ（`handleError`・`onError`）と、405 を 404 にする（3節・8節） |
| `app/routes.ts`、`app/routes/` | 経路の表と各画面（React Router のフレームワークモード） |
| `app/components/` | 画面の部品。`ui/` は shadcn/ui（style `radix-nova`、アイコンは lucide） |
| `app/i18n/` | 型付き辞書（`ja.ts` が正、`en.ts` は同じ形）と言語の関数 |
| `app/content/` | 日本語だけの本文（利用規約・プライバシーポリシー） |
| `app/lib/` | 共通の関数。サーバーだけのものは `*.server.ts`。F2: 日時の形（`db-datetime.ts`）、店の表示と座標の決まり（`izakaya-rules.ts`）、Google の店の情報の呼び出し口（`google-places.ts`）、旅程表の削除（`plan-deletion.server.ts`）。14 節 |
| `workers/` | Worker の入口（`app.ts`。順序は `handler.ts` の `handleRequest`）と、その周り（ヘッダー、ログ、中継）、定期の処理（`location-refresh.ts`。14 節） |
| `public/` | 静的ファイル（`_headers`・`robots.txt`・favicon・画像） |
| `prisma/`、`migrations/` | スキーマと D1 のマイグレーション（14 節） |
| `test/` | Vitest（Workers 上）。`test/db/` は D1 に触るテスト、`test/helpers/` はテストの道具（マイグレーションを途中の版まで当てる）。`test/node/` は Node 上（設定・配色） |
| `e2e/` | Playwright（E2E と画面の撮影） |
| `scripts/` | デプロイ・検査（`check-migrations.ts`・`check-forbidden.sh`）・移行の道具（`legacy-db/`・`migrate/`）・合成データ（`seed/`）。どれも Node。14 節 |
| `specs/` | 機能ごとの spec-kit の成果物と画面の撮影 |

## 3. 要求の流れ（Worker の入口）

`workers/handler.ts` の `handleRequest` が、次の順に処理する（`workers/app.ts` は、`APP_ENV` と React Router をそれに渡すだけ）。

1. HTTP なら HTTPS へ。GET・HEAD は 301、それ以外は 308（現行の Rails 7.1 と同じ。`localhost`・`127.0.0.1` は除く）。ドメインの「Always Use HTTPS」でも転送する（P7 で確かめる。画像などの静的ファイルはこちらだけ）。
2. `/__/auth/*` は中継へ渡す（F3 で作る。F1 には無く、`/__/auth/*` も 404）。
3. 状態を変える要求（GET・HEAD 以外）は CSRF を確かめる（7 節。F3 で作る）。
4. React Router に渡す（root の middleware → loader・action → 描画）。
5. 応答（1 の転送、F3 の 403 を含む）にセキュリティヘッダーを付け（7 節）、要求のログを1行出す（8 節）。

- 入口の関数は `APP_ENV` を引数で受ける（テストで環境ごとの値を渡すため）。
- 経路は大文字と小文字を区別する（`caseSensitive`。現行の Rails と同じ）。画面に action が無い要求に React Router が返す 405 は、`app/entry.server.tsx` で 404 にする（現行の Rails と同じ）。他のオリジンからの GET・HEAD 以外の要求は、React Router が画面に渡す前に 400（素の文字）で拒む（D-029。F3 で入口の CSRF の確認と合わせて決め直す）。

- アプリの設定と束縛（D1 など）は `import { env } from "cloudflare:workers"` で読む。読むのはサーバーだけのコード（`*.server.ts` と `workers/`）。
- F1 の画面は D1 にも外部にも問い合わせない。loader は root の1つ（オリジン・測定 ID・フラッシュ）と、404 を投げる `*`、E2E の環境でだけ失敗を投げる `/__e2e/server-error` だけ。

## 4. URL の互換表

現行のすべての URL の扱い。`:id` は現行の番号のまま（憲法 I）。すべての画面は `?locale=ja|en` を受け、ほかのクエリは許可したものだけを読む。

| ID | 方法 | URL | 新しい扱い | 機能 |
| --- | --- | --- | --- | --- |
| R01 | GET | `/` | トップ | F1 |
| R02 | GET | `/contact` | 問い合わせ（送信は Google フォームへ直接） | F1 |
| R03 | GET | `/terms` | 利用規約（本文は日本語だけ） | F1 |
| R04 | GET | `/privacy_policy` | プライバシーポリシー（本文は日本語だけ） | F1 |
| R05 | GET | `/izakayas` | 一覧・検索（店名・タグ・近い10件。許可したパラメータだけ） | F4 |
| R06 | GET | `/izakayas/:id` | 詳細 | F4 |
| R07 | GET | `/izakayas/favorites` | 作らない（D-X02） | — |
| R08 | POST | `/favorites?izakaya_id=:id` | お気に入りの登録 | F4 |
| R09 | DELETE | `/favorites/:id` | お気に入りの解除（本人だけ） | F4 |
| R10 | GET | `/plans` | 旅程表の一覧 | F5 |
| R11 | GET | `/plans/new` | 作成の画面 | F5 |
| R12 | POST | `/plans` | 作成 | F5 |
| R13 | GET | `/plans/:id` | 詳細 | F5 |
| R14 | GET | `/plans/:id/edit` | 編集の画面（本人だけ） | F5 |
| R15 | PATCH/PUT | `/plans/:id` | 更新（本人だけ） | F5 |
| R16 | DELETE | `/plans/:id` | 削除（本人だけ） | F5 |
| R17 | POST | `/izakaya_plans` | 旅程表に店を追加（本人の旅程表だけ） | F5 |
| R18 | DELETE | `/izakaya_plans/:id` | 旅程表から外す（本人だけ） | F5 |
| R19 | PATCH | `/izakaya_plans/:id/reorder` | 並べ替え（本人だけ） | F5 |
| R20 | GET | `/profile` | マイページ | F3 |
| R21 | GET | `/profile/edit` | 名前の編集 | F3 |
| R22 | PATCH/PUT | `/profile` | 名前の更新 | F3 |
| R30 | GET | `/oauth/:provider` | Firebase の Google ログインに置き換え（C-001）。現行の URL を残すかは F3 で決める | F3 |
| R31 | GET/POST | `/oauth/callback` | 同上 | F3 |
| R32 | DELETE | `/logout` | ログアウト。303 で `/`、成功のフラッシュ「ログアウトしました」 | F3 |
| R33 | GET | `/login` | ログインの画面か Google ログインの開始（C-002） | F3 |
| R34〜R36 | — | `/login`（POST）、`/users`、`/sessions` | 作らない（D-X01） | — |
| R37 | GET | `/up` | 作らない（404。D-X07） | — |
| — | GET | `/robots.txt`、`/favicon.ico`、`/apple-touch-icon.png`、`/images/*`、`/assets/*` | 静的ファイル | F1 |
| — | GET | `/__e2e/server-error` | E2E の環境だけ 500、ほかは 404 | F1 |
| — | GET | `/__/auth/*` | Google ログインの中継 | F3 |
| — | — | そのほか | 404 のエラーページ | F1 |

細かい根拠は `specs/001-foundation/contracts/routes.md`。各機能で作ったら、その機能の PR でこの表を直す。

## 5. レイアウトとテーマ

- 共通の枠: 上に固定のヘッダー（背景つき。サイト名・JP/EN・ログイン）、その下にフラッシュ、本文。フッターはトップだけ（Q-003）。
- トップと問い合わせの写真は、画面に固定した層（`app/components/photo-background.tsx`）に敷き、ヘッダーの下にも続く。写真は AVIF と JPEG、トップは幅 1280 と 2560 を CSS の `image-set()` と画面の幅で選ぶ（`app/app.css`）。
- 配色は「藍」（C-008）。shadcn/ui の CSS 変数（`--background`・`--primary` など）に値を入れ、ライト／ダークは OS の設定だけで切り替える（`prefers-color-scheme`。サイトの切り替えボタンは無い）。
- どちらのモードでも、文字のコントラスト比は 4.5:1 以上（大きな文字は 3:1 以上）。写真の上の文字は半透明の地に載せ、写真が白でも黒でも足りる濃さにする。配色の計算（Node の Vitest）と axe（E2E）で確かめる。
- フォントは BIZ UDPGothic（Google Fonts、`display=swap`。読めなければ端末の日本語フォント）。Google Fonts の CSS は描画を止めない読み方にする（小さなスクリプトで `<link>` を足し、`<noscript>` にも置く）。アイコンは lucide。X と Google のロゴは公式の画像。
- フラッシュは4種類（success・danger・notice・alert）を、色・印・読み上げの役割で見分けられるようにする。

## 6. 多言語化（i18n）

- 表示言語は、要求の URL の `?locale=` だけで決める。小文字の `ja`・`en` だけが有効で、ほか（無し・空・大文字・未知）は日本語。重複は最後の値。
- サイト内のリンクは `LocaleLink` で作り、いつも `?locale=<表示言語>` を付ける。言語の切り替えは `locale` だけを置き換え、ほかのクエリと `#` を残す（`#` はサーバーに届かないので、ブラウザで動き出した後に付ける）。
- 訳語は自前の型付き辞書（`app/i18n/`）。`ja.ts` が正、`en.ts` は `satisfies Messages` で、キーの欠けは型エラー。画面では `useT()` で `t.header.login` のように読む。キーは現行の訳語のキーを引き継ぐ。
- 文言に値を差し込む必要が出たら、辞書の値に関数を許す（F3 以降で決める）。
- 日本語だけのもの: 規約・プライバシーポリシーの本文（`app/content/`）。英語の画面では本文を囲む要素に `lang="ja"` を付ける（逆に、日本語の画面の英語だけの文言には `lang="en"`）。店名・タグ・紹介文などのデータの扱いは Q-006 の決定に従う（F4・F5）。
- 辞書のキーは、すべて画面のコードで使われていること（使わない訳語を置かない）をテストで確かめる。

## 7. セキュリティ

### 応答のヘッダー

| ヘッダー | 値 | 範囲 |
| --- | --- | --- |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` | Worker の応答（コード）と静的ファイル（`public/_headers`） |
| `X-Frame-Options` | `SAMEORIGIN` | 同上 |
| `X-Content-Type-Options` | `nosniff` | 同上 |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | 同上 |
| `X-Robots-Tag` | `noindex, nofollow` | staging の Worker の応答だけ |

- 301・308 の転送と、F3 の 403 にも付ける。
- `/__/auth/*` の中継の応答（F3）では、中継先のセキュリティヘッダーを上書きしない（憲法 III）。中継先に無いものを足すかは、F3 で技術検証 d を見て決める。F1 には中継が無く、`/__/auth/*` も 404（ヘッダーつき）。
- CSP は付けない（現行に無い。付けるなら差分台帳に足して決める）。

### Cookie

| 名前 | 用途 | 属性 | 機能 |
| --- | --- | --- | --- |
| `flash` | 操作の結果の知らせ（種類と文言のキーだけ） | `Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60` | F1 |
| `__Host-session` | ログインのセッション（D1 にはハッシュだけ） | `Path=/; HttpOnly; Secure; SameSite=Lax`、期間は F3 で決める（C-009） | F3 |
| `_ga` など | 計測（本番だけ。GA が作る） | GA の既定 | F1 |

### CSRF（方針。F3 で作って確かめる）

- 状態を変える要求（GET・HEAD 以外）は、Worker の入口で、`Origin` がサイトのオリジンと一致すること、`Origin` が無いときは `Sec-Fetch-Site: same-origin` であることを確かめる。どちらでもなければ 403。
- セッションの Cookie の SameSite=Lax と合わせて二重に守る。セッションを作る口は、さらに JSON だけを受け、ログインから5分以内の ID トークンだけを受ける（技術検証 d）。
- 状態を変える操作は GET で作らない。

### 秘密情報

- サーバーだけが使う秘密は、Workers の secret（手元は git が無視する `.dev.vars`）か GitHub の environment の secret に置く。`VITE_` で始まる変数とリポジトリに入れない。
- 秘密ではない設定は `wrangler.jsonc` の `vars`（9 節）。Firebase の Web 設定は秘密ではなく、`vars` に置く。
- ブラウザ用の Maps API キーは、ブラウザに渡るので秘密ではないが、リポジトリに書かず Workers の secret（`MAPS_BROWSER_KEY`）に置き、サーバーが HTML に入れる（2026-12-05 の決定。セキュリティレビューの勧め。`VITE_` で始まる変数は使わない）。リファラーと API の種類の制限、日次クォータ（Maps JavaScript API の地図の読み込みと Places UI Kit）で守る。

## 8. ログ（Workers Logs）

- Cloudflare の自動の要求のログ（invocation logs）は切る（`observability.logs.invocation_logs: false`。すべての環境）。要求の URL とヘッダー（Cookie を含みうる）が残るため。
- **ただし、`console.log` で出した行にも、Cloudflare が付加情報（`$workers.event.request` の `url`・`search`）として要求の URL をクエリごと付ける**（2026-12-05 に staging で確かめた。`docs/staging-checks.md` の F1）。そのため、ログに残してはいけない値（下の「出さないもの」）は、URL（パスとクエリ）に載せない。差分台帳 C-015（F4）は「座標を URL に載せない」方式にする。行を出さない要求（`/__/auth/*` の中継など）は、URL も残らない見込み（F3 で確かめる）。
- Worker が要求ごとに1行の JSON を出す。項目は `type`（`request`）、`method`、`path`（クエリを除く）、`locale`、`status`、`ms`（壁時計。CPU 時間ではない。Workers の時計は I/O の間しか進まないので、I/O の無い要求では 0 になる）、`colo`、`country` だけ。
- サーバーの失敗は `type: "error"` の行で、`path`・`status` と、エラーの名前・メッセージ・スタック（`?` から後ろは `?…` に伏せる）を出す。React Router の 4xx（405 など）と他のオリジンからの要求の拒否（400）は、サーバーの失敗ではないので出さない（状態コードは要求のログに残る）。React Router の内部のエラーで 5xx のものは、メッセージに URL のクエリが入るので `status` だけ。出すのは `app/entry.server.tsx` の `handleError`・`onError` と Worker の入口。React Router の既定の `console.error` は使わない。
- 出さないもの（憲法 III）: クエリ、ヘッダー、本文、IP アドレス、メールアドレス、Google アカウントの ID、利用者の緯度経度、セッション ID、Cookie、ID トークン。項目を足すときは、この節を直し、禁止に当たらないことを plan で確かめる。
- 要求ごとの CPU 時間は、Workers の metrics の画面で見る。
- 定期の処理のログは、1回に1行の JSON（`type: "scheduled"`・`job: "location-refresh"`）。件数・合否・店の番号と `ms` だけで、座標・店名・place_id・キー・Google の応答の本文・D1 のエラーの文は出さない（14 節。項目は `specs/002-data-migration/contracts/location-refresh.md`）。

## 9. 環境と環境変数

| 環境 | 用途 | Worker の名前 | `APP_ENV` | `GA_MEASUREMENT_ID` | D1 |
| --- | --- | --- | --- | --- | --- |
| 最上位 | 手元の開発・Vitest | `nishinari-next-local` | `local` | 無し | ローカル（`.wrangler/state`。合成データは `pnpm db:seed`） |
| `e2e` | E2E のビルド（デプロイしない） | — | `e2e` | 偽物（E2E は Google への通信を止める） | ローカル |
| `staging` | 確認用 | `nishinari-next-staging` | `staging` | 無し | staging |
| `production` | 本番 | `nishinari-next` | `production` | `G-9MPR30BKGN` | 本番 |

- 環境はビルド時に `CLOUDFLARE_ENV` で決まる（`scripts/deploy.sh`）。wrangler の `env` は `vars` と `d1_databases` を引き継がないので、環境ごとに書く（`env.e2e` の D1 は最上位と同じ手元のもの）。`observability` は引き継ぐが、約束をテストで確かめやすいよう、すべての環境に明示する。
- E2E の環境でだけ効くもの（偽の測定 ID、`/__e2e/server-error`）は、staging と本番で効かないことをテストで確かめる（憲法 VI）。
- 定期の処理（Cron。`triggers.crons` の `23 * * * *`。毎時 23 分、UTC）は staging と本番だけに置く。`triggers` は `env` に引き継がれないので、環境ごとに書く（最上位と `e2e` には置かない。手元は `pnpm dev` の `/cdn-cgi/local/scheduled` で呼べる）。約束は `test/node/wrangler-config.test.ts`。
- サーバー用の Places API キーは Workers の secret `PLACES_SERVER_KEY`（staging は STATUS.md の T24、本番は T26。手元は `.dev.vars`。無くてよい）。無い環境では、定期の処理は 30 日を過ぎた座標を消すだけで終える（14 節）。
- F3 以降で足す見込み: Firebase の設定（`vars`。Firebase のプロジェクトは staging と本番で分ける）、セッションの設定、Maps のブラウザ用キー（F4。Workers の secret `MAPS_BROWSER_KEY`。7 節）。足したらこのテーブルを直す。

## 10. 計測

- 本番だけで Google アナリティクス 4 を読み込む（E2E の環境では、偽の測定 ID で読み込み、Google への通信を止めて回数を数える）。`send_page_view: false` にして、ページを開いたときとサイト内で移動したときに、自前で page_view を1回ずつ送る。エラーページでは読み込まず、送らない（現行どおり）。
- GA の管理画面の「ブラウザの履歴イベントに基づくページの変更」はオフにする（Nao。P7 の前）。
- 読み込めなくても画面は止まらない。
- 作り: `<head>` の `gtag.js` と設定は root の `Layout` が出し（エラーページでは出さない）、page_view は root の `App` の `Analytics`（`app/components/analytics.tsx`）が送る。最初に開いたのがエラーページでも、サイト内のリンクで移った先から送る（そのときは `Analytics` が gtag を用意する。React が足す `gtag.js` と重ならないよう、同じ `<script>` があれば足さない）。
- **F4 以降への注意**: page_view の `page_location` には、URL のクエリ全体を入れて Google に送る。検索語や利用者の緯度経度を URL に載せる画面では、送る前に、許可したクエリだけに絞る（憲法 III）。
- サイト内の移動のたびに、root の `loader` のために Worker への要求が1回ある（Free の1日 10 万件の枠に数える）。

## 11. テストの基盤

| 種類 | 置き場 | 動く場所 | 何を確かめるか |
| --- | --- | --- | --- |
| Vitest | `test/` | workerd（`@cloudflare/vitest-plugin`）。D1 はローカル（`DB` はマイグレーションを当て済み、`MIGRATION_TEST_DB` は当てていない） | 関数・部品・Worker の入口・D1 に触る処理（D1 はモックにしない）・取り込みと合成データの文・定期の処理・マイグレーション |
| Vitest | `test/node/`、`scripts/**/test/`、`scripts/test/` | Node | 設定ファイルの約束、配色の計算、移行の道具、合成データのコマンド、マイグレーションの検査 |
| Playwright | `e2e/` | E2E 用のビルドを `vite preview`（workerd）で動かし、Chromium | 受け入れシナリオ、HTTP の応答、コントラスト（axe） |
| 画面の撮影 | `e2e/screenshots.spec.ts` | 同上（`pnpm screenshots`） | `specs/<機能>/screenshots/`（`SCREENSHOTS_DIR` で変える）に、ライト／ダーク × 日本語／英語 |

- E2E では Google と Firebase への通信を止めるか差し替える。差し替えは e2e の環境だけで効かせる。
- 撮影は合成データで行う（実データを使わない）。
- CI: `check`（Prisma の版の確かめ・`prisma generate`・マイグレーションの検査〈`node scripts/check-migrations.ts`。14 節〉・禁止パターン・型・Vitest・ビルド）、`legacy-sql`（移行の SQL の確認）、`e2e`（Playwright。F1 で足した。失敗したら報告を artifact に残す）のジョブ。どれも手動で動かす（デプロイの前には自動で呼ばれる）。
- 撮影では、見た目を正しく撮るため Google Fonts だけを本物に届ける（E2E では止める）。
- テストを書く順: ドメインのロジックのテストを、その実装より前に書く（憲法 VI）。

## 12. デプロイ

- staging も本番も、GitHub Actions の「Deploy staging」「Deploy production」を手動で動かす。中身は `scripts/deploy.sh`（ビルド → D1 のマイグレーション → 参照の確かめ → デプロイ）。
- 参照の確かめ: マイグレーションを当てた後、コードを出す前に、遠隔の D1 で `PRAGMA foreign_key_check` を流し、1行でもあれば止まる（出すのはテーブルの名前と行の番号だけ）。
- 本番は main からだけ。D1 のマイグレーションを含むブランチは、main に入れてから staging に出す。

## 13. 方針だけのもの（後の機能で確かめる）

### 認証（F3）

- Firebase Authentication の Google ログインだけ（Spark プランのまま）。`/__/auth/*` を同じオリジンで中継する（中継先は設定の authDomain に固定、GET・HEAD だけ、`Cache-Control: no-store`、Cookie と認証ヘッダーを渡さない、中継先の Set-Cookie を返さない）。
- サーバーで ID トークンを `jose` と自前の確認で検証する（alg・kid・aud・iss・exp・iat・sub・auth_time・sign_in_provider）。
- D1 に自前のセッションを作る（Cookie は `__Host-session`、D1 にはハッシュだけ）。旧ユーザーとは Google アカウントの ID で紐付ける。

### CSRF（F3）

7 節のとおり。

## 14. データ（D1）

F2 で作って確かめた（`specs/002-data-migration/`。比較と理由は research.md の S-xx・R-xx）。テーブルと列の正は `prisma/schema.prisma` と `migrations/`、列ごとの根拠は `specs/002-data-migration/data-model.md`。

### テーブルと参照

| テーブル | 中身 |
| --- | --- |
| `izakayas` | 店（店名・紹介文・表示順・非表示・`place_id`・`sheet_place_id`・place_id の確認の結果・座標と取得日時・問い合わせ日時） |
| `tags`・`izakaya_tags` | タグと、店とタグの組 |
| `users` | ユーザー（名前・Google アカウントの ID）。メールアドレスは持たない（C-018） |
| `plans`・`plan_items` | 旅程表と、旅程表の店（並び順。同じ店を2回入れてよい） |
| `favorites` | お気に入り（ユーザーと店の組は一意） |
| `db_meta` | DB の印（`dataset` が `migration`〈取り込み〉か `synthetic`〈合成データ〉）。相手の印のある DB には書かない |

- 参照はすべて `ON DELETE NO ACTION ON UPDATE NO ACTION`。連鎖削除（`onDelete: Cascade`）は使わない（D1 では外部キーの強制を止められず、テーブルの作り直しで子の行が消えるため）。消すときは、子から親の順に1つの `batch()` で消す。
- `CHECK` の制約は使わない（Prisma のスキーマに書けず、作り直しで消えるため）。項目どうしの決まりは、書く処理とテストで守る。
- Prisma 7（`prisma-client` ジェネレータ、`runtime = "cloudflare"`、`@prisma/adapter-d1`）。`$transaction` とネストした書き込みは D1 では原子的でないので、原子性が要る処理（並べ替え・削除・取り込み・親子の同時作成）は `env.DB.batch([...])` か1本の SQL で書く。定期の処理は Prisma を読み込まず `env.DB` を直接使う（CPU を抑える）。

### 番号の振り方と日時の形

- 番号は `INTEGER PRIMARY KEY AUTOINCREMENT`。旧 DB の行は旧番号のまま、新しい行は番号の記録（`sqlite_sequence`）の続き。消した番号は使わない。取り込みは、番号の記録を旧 DB の続き（移行データのレポートの「新しい番号の振り始め」）まで上げる（S-04）。
- 日時は `+00:00` 付きの ISO 8601（ミリ秒まで。`app/lib/db-datetime.ts` の `toDbDateTime`。Prisma の D1 アダプターと同じ形）。同じ形なので、文字列の大小が時刻の前後と一致し、SQL の比べる条件に使える。旧 DB のマイクロ秒はミリ秒に切り捨てる。

### 書く処理の決まり（F3〜F6 も従う）

- **行を変える処理は、更新日時を今の時刻にする**（取り込みのやり直しが、新しいサイトで変えた行を上書きしないため。S-04）。例外は、取り込みが店の確認のテーブルから書く `place_id`・`sheet_place_id`・非表示と、定期の処理が書く自前の管理の値（座標・取得日時・問い合わせ日時・確認の結果）。
- **利用者の操作で行を変える・消す文は、子の文にも持ち主の条件を付ける**（D1 の `batch()` は、0 行しか変えない文があっても巻き戻さないので、親の文だけに条件を付けると、他人の子の行が変わるため。憲法 III）。手本は `app/lib/plan-deletion.server.ts` の `deletePlan`（旅程表の店 → 旅程表を1つの `batch()` で。どちらの文にも `plans.user_id` の条件）。
- 新しく作る行の持ち主は、ログイン中のユーザーにする。検索などのパラメータは許可したものだけを読む。店名検索は LIKE のワイルドカードをエスケープし、前後の空白を除く（CLAUDE.md）。
- 座標と取得日時（`lat`・`lng`・`location_fetched_at`）は、3つとも有るか3つとも無い。いつも1つの文で書くか消す（FR-005）。

### マイグレーション

- 作り方は CLAUDE.md の「D1 のマイグレーション」（`prisma migrate diff` は、失敗しても空の出力で正常終了することがあるので、出力に `CREATE`・`ALTER` などがあることを確かめる）。
- **テーブルの作り直し**（`DROP TABLE` を含むもの）には、`scripts/lib/redefine-guard.ts` の決まった文を付ける: 前に番号の記録を取っておく1文、後ろに番号の記録を戻す3文と、参照の壊れでマイグレーションごと失敗させる3文（R-04）。作り直しは番号の記録を「今ある最大の番号」に戻し、消した番号をもう一度使ってしまうため。
- CI の検査（`node scripts/check-migrations.ts`。R-03）: 道具が動くか、`migrations/` が一時の DB に当たるか、スキーマとマイグレーションの食い違い、参照の動作が `NO ACTION` か、`DROP TABLE` を含むファイルに決まった文がそろっているか。`scripts/check-forbidden.sh` は `$transaction`・`onDelete: Cascade`・`ON DELETE CASCADE` などを見つける。
- テスト: `test/helpers/migrate-to.ts` で作り直しの直前の版まで当て、合成の行（消した番号を含む）を入れてから残りを当て、行の数・子の行が指す親・`PRAGMA foreign_key_check`・番号の記録を確かめる（手本は `test/db/migrations.test.ts`）。
- デプロイは、マイグレーションの後に参照を確かめてから、コードを出す（12 節）。

### 店の表示と座標の決まり（`app/lib/izakaya-rules.ts`）

| 決まり | 中身 | 使う機能 |
| --- | --- | --- |
| 一覧などに出す店 | 非表示でなく、`place_id` がある | F4（一覧・地図・近い10件）、F5（旅程表に入った店の見せ方） |
| 座標が有効 | 取得から 30 日まで（過ぎた座標は、消える前でも無いものとして扱う） | F4（地図・近い10件）、定期の処理 |
| 座標を取り直す店 | `place_id` があり、座標が無いか取得から 20 日を過ぎ、前の問い合わせから1日たった | 定期の処理 |

- 日数と件数（30 日・20 日・1 日・1回 10 店）は、このファイルの1か所に置く。
- Google の規約: 無期限に保存するのは place_id と自前のデータだけ。座標は取得から 30 日まで。写真・住所・営業時間・Google が返す店名は保存もキャッシュもしない。

### `place_id` と `sheet_place_id`

- `sheet_place_id`: 店の確認のテーブルで Nao が選んだ place_id。取り込みだけが書く。テーブルの値がこれと違うときだけ、取り込みが `place_id` を書き直す（そのとき座標と確認の結果も消す）。新しい店（旧 DB に無い店）は、これをキーに同じ店と見なす（S-05）。
- `place_id`: 今使う ID。定期の処理が、Google が返す新しい ID に置き換える。ほかの店の `place_id` か `sheet_place_id` と同じになるときは置き換えず、`place_id_status` を `conflict` に、Google に無ければ `not_found` にする。Nao は `pnpm migrate:import <対象> --check` で、問題のある店の数と番号を見る。
- どちらも一意（NULL は何件でもよい）。

### 定期の処理（Cron）

- staging と本番だけ、毎時 23 分（UTC）。`workers/app.ts` の `scheduled` が `workers/location-refresh.ts` の `refreshLocations` を呼ぶ（9 節）。
- 1回の流れ: 30 日を過ぎた座標を消す（キーが無くても）→ キーが無ければ終える → 取り直す店を 10 店まで選ぶ（座標の無い店 → 取得の古い順 → 番号の順）→ 店ごとに順に Place Details (New)（項目は `id,location` だけ）→ 店ごとに1つの `UPDATE` で書く（`batch()` にまとめない。1つの店の失敗で、ほかの店の結果と問い合わせ日時を消さないため）。上限（quota）とキーの拒否（denied）では、その店から先を書かずに終える。
- 書く文は、選んだときの `place_id` のままの店だけに当たる（その間に取り込みが選び直した店に、前の店の座標を書かない）。
- Workers Free の上限: 1回に外部への問い合わせ 22 まで（Google 10・D1 12）、CPU は数 ms の見込み、Cron は2つ（R-11）。
- Google の呼び出し口は `app/lib/google-places.ts`（`getPlace`・`searchText`。要る項目だけを頼み、時間切れは 5 秒、やり直さない。結果にキー・応答の本文・URL を入れない）。

### 移行の道具と合成データ

| 場所 | 中身 |
| --- | --- |
| `scripts/legacy-db/` | 旧 DB の調査と書き出し（Nao の PC） |
| `scripts/migrate/` | 移行データを作る（`pnpm migrate:local`）、place_id の付与と店の確認のテーブル（`pnpm migrate:places`）、取り込み（`pnpm migrate:import <local\|staging\|production>`）。手順は `scripts/migrate/README.md` |
| `scripts/seed/` | 合成データ（`pnpm db:seed`・`pnpm db:reset`。手元の D1 だけ） |

- 取り込みは、Nao の PC で SQL のファイル（`.migration/` の下）を作り、`wrangler d1 execute --file` で1つのまとまりとして当てる（途中で失敗すれば何も残らない。S-02）。DB の状態に依る確かめは、同じファイルの中の検査のテーブル（`_import_guard`）で行う。staging と本番には、D1 の編集だけの期限つきの API トークンで書く（画面で入力し、保存しない。S-03）。
- 移行データと、それから作ったファイルは `.migration/` の下だけに置き、使い終わったら消す。画面とログには件数・番号・合否・理由だけを出す。
- 合成データは、取り込みと同じ関数で入れる（DB の印は `synthetic`）。F3〜F6 の E2E と画面の撮影の土台（S-07）。

## 変更の履歴

| 版 | 日付 | 内容 |
| --- | --- | --- |
| 0.1 | 2026-12-05 | F1 の plan から作成 |
| 0.2 | 2026-12-05 | F1 の実装と突き合わせた。入口の順序を `workers/handler.ts` に分けたこと、写真の背景の作り、計測の作り、CI の e2e、撮影の保存先を足した。独立したコードのレビューを受けて、他のオリジンからの要求の 400（D-029）、失敗のログに 4xx を出さないこと、言語の切り替えの `#`、計測の F4 への注意を足した |
| 0.2.1 | 2026-12-05 | P0 の外部の準備で決まったことを写した: Maps のブラウザ用キーは secret からサーバーが HTML に入れる、Firebase のプロジェクトは staging と本番で分ける（7 節・9 節）。F1 の staging での確認の結果: `console.log` の行に要求の URL が付くので、ログに残してはいけない値を URL に載せない（8 節）|
| 0.3 | 2026-12-06 | F2 の実装と突き合わせた。14 節（データ）を作り、13 節のスキーマを移した。2 節（ディレクトリ）、8 節（定期の処理のログ）、9 節（Cron と secret）、11 節（CI とテストの D1）、12 節（デプロイの参照の確かめ）を直した |
