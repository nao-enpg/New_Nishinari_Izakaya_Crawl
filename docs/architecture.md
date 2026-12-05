# システム全体の設計（architecture）

**版**: 0.2.1（2026-12-05） | **状態**: F1 で確かめ済み（F1 の実装と突き合わせた。スキーマ・認証・CSRF は方針だけで、F2・F3 で確かめる）

この文書は、西成泥酔旅行 TS版のシステム全体の設計の正（憲法「Technology & Platform Constraints」）。

- F1 の plan（`specs/001-foundation/`）で決めたものを写した。中身の比較と理由は `specs/001-foundation/research.md`（S-xx・R-xx）を見る。
- F2 以降の plan は、これを読んで合わせる。変えるときは、同じ PR でこの文書を直す。
- 「方針だけ」の節（スキーマ・認証・CSRF）は、F2・F3 で確かめて書き足す。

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
| `app/lib/` | 共通の関数。サーバーだけのものは `*.server.ts` |
| `workers/` | Worker の入口（`app.ts`。順序は `handler.ts` の `handleRequest`）と、その周り（ヘッダー、ログ、中継） |
| `public/` | 静的ファイル（`_headers`・`robots.txt`・favicon・画像） |
| `prisma/`、`migrations/` | スキーマと D1 のマイグレーション（F2） |
| `test/` | Vitest（Workers 上）。`test/node/` は Node 上（設定・配色） |
| `e2e/` | Playwright（E2E と画面の撮影） |
| `scripts/` | デプロイ・検査・移行の道具（Node） |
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
- 定期の処理（F2）のログも同じ決まりに従う（件数と合否だけ。店名などの値は出さない）。

## 9. 環境と環境変数

| 環境 | 用途 | Worker の名前 | `APP_ENV` | `GA_MEASUREMENT_ID` | D1 |
| --- | --- | --- | --- | --- | --- |
| 最上位 | 手元の開発・Vitest | `nishinari-next-local` | `local` | 無し | ローカル |
| `e2e` | E2E のビルド（デプロイしない） | — | `e2e` | 偽物（E2E は Google への通信を止める） | ローカル |
| `staging` | 確認用 | `nishinari-next-staging` | `staging` | 無し | staging |
| `production` | 本番 | `nishinari-next` | `production` | `G-9MPR30BKGN` | 本番 |

- 環境はビルド時に `CLOUDFLARE_ENV` で決まる（`scripts/deploy.sh`）。wrangler の `env` は `vars` と `d1_databases` を引き継がないので、環境ごとに書く（`env.e2e` の D1 は最上位と同じ手元のもの）。`observability` は引き継ぐが、約束をテストで確かめやすいよう、すべての環境に明示する。
- E2E の環境でだけ効くもの（偽の測定 ID、`/__e2e/server-error`）は、staging と本番で効かないことをテストで確かめる（憲法 VI）。
- F3 以降で足す見込み: Firebase の設定（`vars`。Firebase のプロジェクトは staging と本番で分ける）、セッションの設定、Maps のブラウザ用キー（F4。Workers の secret `MAPS_BROWSER_KEY`。7 節）。足したらこの表を直す。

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
| Vitest | `test/` | workerd（`@cloudflare/vitest-plugin`）。D1 はローカル | 関数・部品・Worker の入口・D1 に触る処理（D1 はモックにしない） |
| Vitest | `test/node/`、`scripts/**/test/` | Node | 設定ファイルの約束、配色の計算、移行の道具 |
| Playwright | `e2e/` | E2E 用のビルドを `vite preview`（workerd）で動かし、Chromium | 受け入れシナリオ、HTTP の応答、コントラスト（axe） |
| 画面の撮影 | `e2e/screenshots.spec.ts` | 同上（`pnpm screenshots`） | `specs/<機能>/screenshots/`（`SCREENSHOTS_DIR` で変える）に、ライト／ダーク × 日本語／英語 |

- E2E では Google と Firebase への通信を止めるか差し替える。差し替えは e2e の環境だけで効かせる。
- 撮影は合成データで行う（実データを使わない）。
- CI: `check`（型・禁止パターン・Vitest・ビルド）、`legacy-sql`（移行の SQL の確認）、`e2e`（Playwright。F1 で足した。失敗したら報告を artifact に残す）のジョブ。どれも手動で動かす（デプロイの前には自動で呼ばれる）。
- 撮影では、見た目を正しく撮るため Google Fonts だけを本物に届ける（E2E では止める）。
- テストを書く順: ドメインのロジックのテストを、その実装より前に書く（憲法 VI）。

## 12. デプロイ

- staging も本番も、GitHub Actions の「Deploy staging」「Deploy production」を手動で動かす。中身は `scripts/deploy.sh`（ビルド → D1 のマイグレーション → デプロイ）。
- 本番は main からだけ。D1 のマイグレーションを含むブランチは、main に入れてから staging に出す。

## 13. 方針だけのもの（後の機能で確かめる）

### スキーマ（F2）

- Prisma 7（`prisma-client` ジェネレータ、`runtime = "cloudflare"`、`@prisma/adapter-d1`）と D1。
- 店・タグ・旅程表・ユーザーの番号は現行の番号を引き継ぐ。
- `$transaction` と `onDelete: Cascade` を使わない。原子性が要る処理は `env.DB.batch([...])` か1本の SQL。削除は子から親の順。
- Google の規約で保存してよいのは place_id、自前のデータ、取得から30日以内の座標だけ。写真・住所・営業時間は保存しない。
- マイグレーションは `prisma migrate diff` で作り、`migrations/` に置いて `wrangler d1 migrations apply` で当てる。

### 認証（F3）

- Firebase Authentication の Google ログインだけ（Spark プランのまま）。`/__/auth/*` を同じオリジンで中継する（中継先は設定の authDomain に固定、GET・HEAD だけ、`Cache-Control: no-store`、Cookie と認証ヘッダーを渡さない、中継先の Set-Cookie を返さない）。
- サーバーで ID トークンを `jose` と自前の確認で検証する（alg・kid・aud・iss・exp・iat・sub・auth_time・sign_in_provider）。
- D1 に自前のセッションを作る（Cookie は `__Host-session`、D1 にはハッシュだけ）。旧ユーザーとは Google アカウントの ID で紐付ける。

### CSRF（F3）

7 節のとおり。

## 変更の履歴

| 版 | 日付 | 内容 |
| --- | --- | --- |
| 0.1 | 2026-12-05 | F1 の plan から作成 |
| 0.2 | 2026-12-05 | F1 の実装と突き合わせた。入口の順序を `workers/handler.ts` に分けたこと、写真の背景の作り、計測の作り、CI の e2e、撮影の保存先を足した。独立したコードのレビューを受けて、他のオリジンからの要求の 400（D-029）、失敗のログに 4xx を出さないこと、言語の切り替えの `#`、計測の F4 への注意を足した |
| 0.2.1 | 2026-12-05 | P0 の外部の準備で決まったことを写した: Maps のブラウザ用キーは secret からサーバーが HTML に入れる、Firebase のプロジェクトは staging と本番で分ける（7 節・9 節）。F1 の staging での確認の結果: `console.log` の行に要求の URL が付くので、ログに残してはいけない値を URL に載せない（8 節）|
