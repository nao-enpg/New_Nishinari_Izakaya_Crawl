# Contract: URL と経路（URL の互換表）

**Feature**: F1 | **Source**: `docs/legacy/routes.md`（R01〜R37）、`docs/deviations.md`

現行のすべての URL を、新しいサイトでどう扱うかを決める。F1 で作るのは「F1」の行だけ。ほかの行は、その機能で作るまで 404（エラーページ）になる。
この表は `docs/architecture.md` に写し、以後はそこを正として直す。

## 共通の約束

- すべての画面は `?locale=ja|en` を受ける（[locale.md](locale.md)）。ほかのクエリは、その画面が許可したものだけを読む（憲法 III、D-024）。
- 経路の番号（`:id`）は、現行の番号をそのまま使う（憲法 I）。
- 状態を変える要求（GET・HEAD 以外）は、CSRF の確認を通す（research.md R-17。F3 で作る）。
- 応答のヘッダーは [http.md](http.md)。

## 現行の URL（R01〜R37）

| ID | 方法 | URL | 新しい扱い | 機能 | 根拠 |
| --- | --- | --- | --- | --- | --- |
| R01 | GET | `/` | トップ。200 | **F1** | screens.md S01 |
| R02 | GET | `/contact` | 問い合わせ。200。送信は Google フォームへ直接 POST（このサイトを通さない） | **F1** | screens.md S08、D-026 |
| R03 | GET | `/terms` | 利用規約（本文は日本語だけ）。200 | **F1** | screens.md S09、C-010、Q-006 |
| R04 | GET | `/privacy_policy` | プライバシーポリシー（本文は日本語だけ）。200 | **F1** | screens.md S10、C-010、Q-006 |
| R05 | GET | `/izakayas` | 一覧・検索。許可したパラメータだけ読む | F4 | D-024、C-015 |
| R06 | GET | `/izakayas/:id` | 詳細。無い番号は 404 | F4 | |
| R07 | GET | `/izakayas/favorites` | 作らない（現行は常に 500） | — | D-X02 |
| R08 | POST | `/favorites?izakaya_id=:id` | お気に入りの登録（2回押しても1件） | F4 | D-013 |
| R09 | DELETE | `/favorites/:id` | お気に入りの解除（本人だけ） | F4 | |
| R10 | GET | `/plans` | 旅程表の一覧 | F5 | |
| R11 | GET | `/plans/new` | 作成の画面（要ログイン） | F5 | D-010 |
| R12 | POST | `/plans` | 作成（持ち主はログイン中のユーザー） | F5 | D-015 |
| R13 | GET | `/plans/:id` | 詳細。非公開で本人以外は一覧へ転送して知らせる | F5 | D-004 |
| R14 | GET | `/plans/:id/edit` | 編集の画面（本人だけ） | F5 | D-001 |
| R15 | PATCH/PUT | `/plans/:id` | 更新（本人だけ） | F5 | D-001 |
| R16 | DELETE | `/plans/:id` | 削除（本人だけ。中の店も `batch()` で消す） | F5 | D-001 |
| R17 | POST | `/izakaya_plans` | 旅程表に店を追加（本人の旅程表だけ） | F5 | D-002、D-014 |
| R18 | DELETE | `/izakaya_plans/:id` | 旅程表から店を外す（本人だけ） | F5 | D-002 |
| R19 | PATCH | `/izakaya_plans/:id/reorder` | 並べ替え（本人だけ。`batch()`） | F5 | D-002、D-018 |
| R20 | GET | `/profile` | マイページ（要ログイン） | F3 | |
| R21 | GET | `/profile/edit` | 名前の編集 | F3 | D-012 |
| R22 | PATCH/PUT | `/profile` | 名前の更新 | F3 | D-003、D-011 |
| R30 | GET | `/oauth/:provider` | Firebase の Google ログインに置き換え。現行の URL は残すか F3 で決める | F3 | C-001 |
| R31 | GET/POST | `/oauth/callback` | 同上 | F3 | C-001 |
| R32 | DELETE | `/logout` | ログアウト。303 で `/`、成功のフラッシュ「ログアウトしました」（フラッシュの仕組みは F1） | F3 | routes.md R32 |
| R33 | GET | `/login` | ログインの画面か、Google ログインの開始に置き換え | F3 | C-002、D-010 |
| R34 | POST | `/login` | 作らない（メールとパスワードのログイン） | — | D-X01 |
| R35 | GET/POST | `/users/new`、`/users` | 作らない | — | D-X01、D-025 |
| R36 | GET/POST/DELETE | `/sessions/...` | 作らない | — | D-X01 |
| R37 | GET | `/up` | 作らない（404） | — | D-X07 |

R23〜R29 は routes.md に無い番号（欠番）。

## 新しいサイトで足す URL

| URL | 扱い | 機能 | 根拠 |
| --- | --- | --- | --- |
| `/robots.txt` | 静的ファイル。全許可（どの環境も同じ） | **F1** | external.md「SEO」、S-04 |
| `/favicon.ico` | 静的ファイル。現行の絵 | **F1** | C-014 |
| `/apple-touch-icon.png` | 静的ファイル。180×180 | **F1** | C-014、S-06 |
| `/images/*` | 静的ファイル（背景・カード・OGP・ロゴ） | **F1** | FR-025 |
| `/assets/*` | ビルドが作る JS と CSS（静的ファイル） | **F1** | |
| `/__e2e/server-error` | `APP_ENV=e2e` のときだけ 500 を起こす。ほかの環境では 404 | **F1** | research.md R-11、憲法 VI |
| `/__/auth/*` | Google ログインの中継（Worker の入口で処理） | F3 | 技術検証 d、憲法 III |
| （そのほかすべて） | 404 のエラーページ | **F1** | FR-017 |

## F1 の経路の定義（`app/routes.ts`）

| 経路 | ファイル | loader | 備考 |
| --- | --- | --- | --- |
| （root） | `app/root.tsx` | あり（オリジン、測定 ID、フラッシュ） | `Layout`・`ErrorBoundary`・`middleware`（フラッシュ） |
| `/` | `app/routes/home.tsx` | なし | フッターはこの画面だけ |
| `/contact` | `app/routes/contact.tsx` | なし | |
| `/terms` | `app/routes/terms.tsx` | なし | 本文は `app/content/terms.tsx` |
| `/privacy_policy` | `app/routes/privacy-policy.tsx` | なし | 本文は `app/content/privacy-policy.tsx` |
| `/__e2e/server-error` | `app/routes/e2e-server-error.tsx` | あり（e2e なら投げる、ほかは 404） | |
| `*` | `app/routes/not-found.tsx` | あり（404 を投げる） | 最後に置く |

- パスのある経路は、すべて `caseSensitive: true`（現行の Rails と同じ。`/Contact` は 404）。
- どの画面も action を持たない。GET・HEAD 以外の要求には React Router が 405 を返し、`app/entry.server.tsx` が 404 にする（現行の Rails はルートが無く 404。research.md R-11）。
- `/__/auth/*` は、F1 では `*` に当たって 404（中継は F3 で Worker の入口に作る）。
