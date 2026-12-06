# Implementation Plan: 認証とマイページ（F3）

**Branch**: `feat/f3-auth-mypage` | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-auth-mypage/spec.md`（Parent roadmap: ROADMAP.md → entry F3）

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

Google でログインし、旧ユーザーは旧サイトの自分（番号・名前・旅程表・お気に入り）を引き継ぐ。ログイン済みのヘッダー、ログアウト、要ログインの誘導（`/login`）、マイページの枠と名前のその場の編集、アプリ内ブラウザの案内、E2E のためのテスト用ログインを作る。

作り方の要点:

- **ログインの方式**（S-01）: Firebase の **リダイレクト方式**。
  - Firebase の SDK（13.4.0。gzip で 34KB）は、押したときと Google から戻ったときにだけ読み込む。
  - Google から戻った画面で ID トークンをサーバーに送り、セッションを作り、元の画面（Q-005）に移る。
  - `/__/auth/*` は同じオリジンで Firebase に中継する（試作どおり）。
- **ログインの証明とセッション**（R-06・R-07・R-03）
  - ID トークンは jose と自前の確かめで、憲法 III の項目をすべて確かめる。Google の公開鍵は `max-age` に従って isolate のメモリに持つ。
  - セッションは D1 の `sessions` テーブル（新しいテーブル。作り直しは無い）に、ID のハッシュだけを置く。
  - Cookie は `__Host-session`。最後に使ってから 30 日で、延長の書き込みは条件つきの UPDATE で1日1回に抑える。
- **旧ユーザーとの紐付け**（R-01）
  - Google アカウントの ID（`users.google_sub`）だけで紐付け、`users` に列を足さない。
  - ユーザーの作成とセッションの作成を1つの `batch()` で行い、同時の初回ログインでも1人にする。
- **入口**（S-02・R-17・R-18）
  - 状態を変える要求は、React Router より前に `Origin`／`Sec-Fetch-Site` で確かめ、403 にする（D-029 の 400 を置き換える）。
  - セッションを作る口（`POST /auth/session`）とログアウト（`POST・DELETE /logout`）は、React Router の経路にせず入口で扱う（R-08・R-14）。ほかの方法は F1 の 404 のエラーページになり、Cookie も重ならない。
  - 中継はログの行を出さない（URL に Google の認可の値が載るため）。
- **マイページ**（R-15・R-16）
  - 名前のその場の編集は `useFetcher`。成功は 200 とフラッシュの Cookie で、React Router が loader を読み直す（履歴は増えない）。JavaScript が無いときのふつうの POST は 303 で移る。
  - 失敗（422）は、その場で知らせる（ブラウザ側の知らせの口を足す）。
  - 名前の更新は `env.DB` の1文（`UPDATE users SET name = ?, updated_at = ? WHERE id = ?`）。
  - 名前は書記素で 50 文字まで（C-020）。
- **テスト用ログイン**（R-21）: E2E のビルドにだけ入れ、3重に守る（ビルドの時の経路の一覧、実行時の `APP_ENV`、ビルドの出力の検査〈CI とデプロイ〉）。
- **期限切れのセッションの削除**（R-20）: F2 の定期の処理と同じ Cron（毎時 23 分）に同居させる。
- **Free プランと費用**: 上限に当たりそうなものは無い（R-22）。F3 は要求の中で Prisma の client を使わない（R-05。Worker の大きさと起動の時間を F4 の plan で見積もる）。Firebase は 0 円。

技術の比較と決定は [research.md](research.md)。**関門1の選択 S-01〜S-03 は、2026-12-06 に Nao が全部おすすめどおり承認した**（下の「Selections for Gate 1」）。

成果物は、Opus のサブエージェントの独立したレビュー（指摘は高 1・中 9・低 15）を反映した。指摘と直した先は research.md の最後の「レビューで直したこと」。

## Technical Context

**Language/Version**: TypeScript 6.0（`package.json` で固定）。実行は workerd（Worker と定期の処理）とブラウザ。CI の検査の道具は Node 26（クラウドのセッションは Node 22）

**Primary Dependencies**

- React Router 8.5（middleware・context・`useFetcher`）
- jose 6.2.19（既にある）
- **firebase 13.4.0（足す。ブラウザだけ。R-24）**
- Prisma 7.10.1（スキーマとマイグレーションの生成だけ。要求の中では使わない。R-05）

**Storage**: D1（`--location apac`）。`sessions` テーブルを足す（[data-model.md](data-model.md)）。`users` は列を変えない。ブラウザは Cookie（`__Host-session`・`flash`）と `sessionStorage`（`login.pending`、Firebase の途中の状態）

**Testing**

- Vitest 5.1 と `@cloudflare/vitest-plugin`（workerd のローカルの D1。D1 をモックにしない）
- Node の Vitest（設定の約束、ビルドの検査の道具、経路の一覧）
- Playwright（E2E のビルドで、テスト用ログインとブラウザ側の差し替え。R-21・R-23）

**Target Platform**: Cloudflare Workers（Free。CPU 10ms／要求）。スマホ（iPhone の Safari、Android の Chrome）とパソコンのブラウザ。Firebase Authentication（Spark）

**Project Type**: Web アプリ（SSR の1つのプロジェクト）

**Performance Goals**

- ログイン中の画面: セッションの読み取りで増える CPU は 1ms 未満。D1 の問い合わせは 1（1日1回は 2）。
- `POST /auth/session`: CPU 1〜5ms。
- 名前の更新: `env.DB` の1文で、CPU は 1ms 未満 + 画面の描画（R-22）。

**Constraints**

- Prisma の `$transaction` とネストした書き込みに頼らない（紐付けとセッションの作成は `batch()`）。`CASCADE` を使わない。
- ログと画面に、メールアドレス・Google アカウントの ID・セッション ID・Cookie・ID トークン・`/__/auth/*` の URL を出さない。
- 秘密を `VITE_` の変数に入れない。`AIza…` の値をリポジトリに書かない（S-03）。
- テスト用ログインを staging と本番のビルドに入れない。

**Scale/Scope**

- ユーザーは旧 18 人と新しい人（月 500 PV の見込み）。セッションは多くて数十〜数百行。
- 画面は、ヘッダー、`/login`、`/profile`、`/profile/edit`、案内の5か所。口は `/auth/session`、`/logout`、`/oauth/google`、`/__/auth/*`、`/__e2e/login`。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. Legacy Parity | 合格 | spec の Legacy Coverage で、F3 の台帳の項目と差分（C-001・C-002・C-009・C-018・C-020・D-003・D-008〈5〉・D-010・D-011・D-012・D-023・D-025・D-029・Q-005・D-X01・A-002）をすべて要件に対応させた。D-029 は S-02 で決め直す（承認の後に台帳を直す）。現行の訳語のキーと文言を引き継ぐ（data-model.md の 4・5）。現行の URL（R20〜R22・R30〜R36）の扱いを contracts/http.md に書いた。Google ログインに JavaScript が要ることを、C-001 に書き足した（R-12） |
| II. Data Integrity on D1 | 合格 | 紐付けとセッションの作成は1つの `batch()` で、途中の失敗で何も残らない（テストで確かめる。R-01）。`$transaction` とネストした書き込みは使わない。`sessions` の参照は `NO ACTION`。マイグレーションは `prisma migrate diff` で作り、作り直しが無いことを実験で確かめた（research.md の実験 2）。名前の更新は更新日時を今にする（architecture.md 14 節）。ユーザーを消すときの順番（`sessions` → `users`）を data-model.md に書いた |
| III. Security & Privacy | 合格 | 名前の更新・ログアウトは、ログイン中のユーザー自身の行・その要求のセッションだけを変える（要求の値で番号を指定させない）。新しいユーザーの持ち主は、確かめたトークンの Google アカウントの ID。CSRF は入口で `Origin`／`Sec-Fetch-Site` を確かめて 403（R-17）。ID トークンは憲法の項目をすべて確かめ、未来の iat・auth_time を拒む（R-06）。セッションを作る口は JSON だけ、5分以内だけ（R-08）。セッション ID は D1 にハッシュだけ、Cookie は `__Host-session`・HttpOnly・Secure・SameSite=Lax（R-03）。中継は authDomain に固定・GET と HEAD だけ・`no-store`・Cookie と認証ヘッダーを渡さない・Set-Cookie を返さない・中継先のセキュリティヘッダーを上書きせず、無いものだけ足す・`Referrer-Policy` は無ければ `no-referrer`（R-18。憲法 III の文言から外れるので、v1.0.3 の改定を PR で出し、Nao の承認を前提にする。承認されなければ `strict-origin-when-cross-origin`）。同じ名前の `Set-Cookie` を重ねず、ログアウトとログインの Cookie が上書きされない（R-04）。戻り先は外のサイト・内部の口・`.data`・正規化すると `//` になる値を受けない（R-10）。ログに禁じた値を出さず、中継はログの行を出さない（R-19）。メールアドレスを保存しない（C-018）。API キーはリポジトリに書かない（S-03）。撮影とテストは合成データだけ |
| IV. Google Terms & External APIs | 合格 | Google Maps Platform は使わない。Firebase（Spark）は無料で、Identity Platform にしない。Google と Firebase が失敗しても、ログインの失敗の知らせを出すだけで、画面のほかの部分は使える（FR-005）。公開鍵が取れないときは 503 で、ブラウザは失敗の知らせ |
| V. Bilingual ja/en | 合格 | F3 の文言は辞書の訳語（現行のキーを引き継ぐ。新しい文言は実装の中で日英の文案を出し、Nao が承認）。ログイン・ログアウト・誘導・名前の更新の後の言語を保つ（戻り先・フォームの `action` に `?locale=`。FR-031）。E2E で日本語と英語を確かめる |
| VI. Test Coverage | 合格 | ドメインロジック（確かめ・期限・戻り先・名前・アプリ内ブラウザ・CSRF・中継）の単体テストを実装より前に置く（tasks で）。紐付け・セッション・名前の更新・削除の処理は workerd のローカルの D1 で結合テストし、`batch()` の途中の失敗で巻き戻ることを確かめる。名前の更新とログアウトは、他人と未ログインで変わらないことを確かめる。US1〜US6 の主なシナリオごとに E2E。テスト用ログインが staging と本番のビルドに無いことを、検査の道具とそのテストと CI とデプロイで確かめる（R-21・R-23） |
| Technology & Platform | 合格 | 構成は憲法のテーブルのまま（Firebase Authentication と jose と D1 の自前のセッション）。依存は `firebase` 13.4.0 を足す（理由は R-24）。CPU・外部への問い合わせ・Worker の大きさを見積もった（R-22）。Workers Free の上限に当たりそうなものは無い。F3 は要求の中で Prisma の client を使わない（R-05。Worker の大きさは F4 の plan で見積もる）。architecture.md の直すところを R-25 に書いた（同じ PR で v0.4 にする） |
| Workflow & Gates | 判定待ち | spec の `Input` に ROADMAP の ID がある。関門1の選択（S-01〜S-03）は 2026-12-06 に Nao が承認した。チェックリスト（`checklists/review.md`）と tasks を作り、analyze と tasks の独立したレビューの指摘を直した。残りは Nao のチェックリストの印と、憲法 v1.0.3 の承認 |

**Post-design re-check（Phase 1 の後）**: 合格。contracts と data-model で新しく決めたことは、上の I〜VI の根拠に含めた。違反は無い。

- 新しく決めたこと: `sessions` の列と索引、口の名前（`/auth/session`・`/__e2e/login`）、理由のコード、`type: "auth"` と `job: "session-cleanup"` のログの行、フラッシュのキー、`login.pending`、ビルドの検査の道具。
- spec は直していない。spec が「plan で決める」とした項目の決定は、research.md の R-xx にある。
- 差分台帳 C-001 に、JavaScript が要ることを書き足した（R-12）。
- 独立したレビューの後の再確認: 合格。レビューで変えた決定（入口の口〈R-08・R-14〉、名前の更新を `env.DB` に〈R-05〉、その場の編集の 200〈R-15〉、Cookie を重ねない〈R-04〉、番号を進めない紐付けの文〈R-01〉、E2E の合成の設定〈S-03・R-21〉）は、I〜VI の根拠に合う。S-02 は C-013 の例外を含めて、承認を求める形に広げた。

## Selections for Gate 1

**2026-12-06 に Nao が全部おすすめどおり承認した**。中身と比べた案は [research.md](research.md)。承認を受けて、差分台帳（v0.12）の C-001・C-013・D-029 を直した。

| ID | 選択 | おすすめ |
| --- | --- | --- |
| S-01 | ログインの方式（T12 では両方式とも成功） | **リダイレクト方式**。Firebase の SDK を押したときに読み込んでも、ポップアップを止める仕組みに当たらない。スマホで新しいタブが開かない。ヘッダーのボタンを1回押すだけで済む。欠点は、Google から戻った画面が一度出てから、元の画面に移り直すこと |
| S-02 | D-029 の決め直し | (1) 他のオリジンからの GET・HEAD 以外の要求は、入口で **403**（素の文字 `Forbidden`）。React Router の 400 には届かなくなる（React Router の確かめは二重目の守りとして残す）。`Origin` も `Sec-Fetch-Site` も無い要求も 403（ルートの無い URL でも。現行は 404）。現行の CSRF の拒否は 422（Rails のエラーページ）なので、素の文字の 403 は **C-013（エラーページはサイトのデザインと表示言語）の例外**になる。ふつうの利用者の操作では出ない。(2) 画面のデータの URL（`.data`）は**そのまま**（ブラウザでの移動とその場の編集に要る）。action のある `/profile` では `POST /profile.data` が action を動かす（405 にならない）。承認の後に、差分台帳 D-029・C-013、F1 の契約、`e2e/headers.spec.ts`（400 → 403）を直す |
| S-03 | Firebase の設定の置き場 | **API キーは Workers の secret `FIREBASE_API_KEY`**（Maps のブラウザ用キーと同じ扱い。`AIza…` をリポジトリに書かない）。プロジェクトの ID と authDomain は `wrangler.jsonc` の `vars`。architecture.md 7 節・9 節を直す。staging の secret は、マージの後に Nao が入れる |

### 関門1で承認してほしいこと（S-01〜S-03 のほか）

- **憲法 v1.0.3**（言い回しの改定。3つ目の数字）: 原則 III の `Referrer-Policy` の MUST に、「`/__/auth/*` の中継の応答で、中継先に `Referrer-Policy` が無いときは `no-referrer` を足してよい」を足す（R-18）。案は F3 の PR の `.specify/memory/constitution.md` にあり、Sync Impact Report は PR の本文に載せる。承認されなければ、中継の応答にも `strict-origin-when-cross-origin` を足す（tasks T034）。

### Nao に知らせること（T7・憲法 IV）

- **Workers Free の上限**（R-22）
  - F3 で上限に当たりそうな機能は無い。
    - ログイン中の画面: セッションの読み取りで CPU は 1ms 未満増え、D1 の問い合わせが1つ増える。
    - ログインの口: CPU 1〜5ms、外部への問い合わせ 3 まで。
    - 定期の処理: 外部への問い合わせが 22 から 23 になる。Cron の数は変わらない。
  - マージの後に、staging の metrics で `/auth/session`・名前の更新・ログイン中の画面の CPU 時間を確かめる（quickstart の 6 の 8）。
- **F4 への申し送り（Prisma）**（R-05・R-22）
  - レビューの実験で、Prisma の client を読み込むと、Worker（gzip、ソースマップを除く）が約 0.2MB から約 1.4MB になり、ほかに wasm 約 3.3MB が入ることが分かった。大きさの上限には収まる（レビューの実験）が、起動の時間と、冷えた isolate の最初の問い合わせの CPU（Free の 10ms に数える）が増える。
  - そのため F3 は、名前の更新も `env.DB` の1文にし、要求の中で Prisma を使わない。
  - F4（お気に入り・検索。Prisma を多く使う見込み）の plan で、Worker の大きさ・起動の時間・冷えた状態の CPU を見積もり、上限に当たりそうなら知らせる。
- **費用**: Firebase Authentication（Spark）の Google ログインは 0 円。Google Maps Platform は使わない。
- **Nao の作業**
  - マージの後: staging の secret `FIREBASE_API_KEY` を入れ、その Web API キーにリファラーと API の種類の制限が付いていることを確かめる（S-03、憲法 III）。staging の実機の確認（quickstart の 6）。
  - 本番の前: T26（本番用の Firebase のプロジェクト）のときに、本番の `vars` と secret、Web API キーの制限、承認済みドメイン、OAuth のリダイレクト URI を入れる。
- **実装の中で文案を出し、Nao が承認するもの**: `/login` の見出しと説明、JavaScript が無いときの案内、処理中の表示（要るなら）、アプリ内ブラウザの案内（URL を写すボタンを付けるかも）、名前の入力欄の読み上げの見出し（要るなら）。

## Project Structure

### Documentation (this feature)

```text
specs/003-auth-mypage/
├── spec.md
├── plan.md              # この文書
├── research.md          # 比較と決定（S-01〜S-03、R-01〜R-25）と実験の結果
├── data-model.md        # sessions テーブル、状態、Cookie とブラウザの保存、キー、設定
├── quickstart.md        # 確かめ方（1〜5 はマージの前、6 はマージの後）
├── contracts/
│   ├── http.md          # 入口の順序、CSRF、経路の一覧、誘導、セッションを作る口、ログアウト、名前の更新、中継
│   ├── session.md       # ID トークンの確かめ、公開鍵、紐付け、セッションの読み取り、戻り先、ブラウザ側の流れ、アプリ内ブラウザ
│   ├── logs-and-jobs.md # ログの行と出さないもの、期限切れのセッションの削除
│   ├── test-login.md    # テスト用ログイン、ブラウザ側の差し替え、ビルドの検査
│   └── screens.md       # ヘッダー、ログインの画面、案内、マイページ、名前の編集、撮影
├── checklists/
│   ├── requirements.md  # spec の自己点検
│   └── review.md        # /speckit-checklist で作る（Nao が印を付ける）
├── screenshots/         # 関門2の画面の撮影（pnpm screenshots）
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
prisma/schema.prisma              # Session モデル（sessions）、User.sessions。関係は NoAction
migrations/0002_sessions.sql      # CREATE TABLE と索引2つ（作り直しなし）

app/
├── routes.ts                     # login・oauth/google・profile・profile/edit。__e2e/login は CLOUDFLARE_ENV=e2e のビルドだけ（/auth/session と /logout は入口）
├── root.tsx                      # セッション → フラッシュの middleware を並べるだけ（中身は lib/ の2つ。同じ名前の Set-Cookie を重ねない。R-04）、動き出したら <html data-hydrated>、loader に isLoggedIn と firebase、ブラウザ側の知らせの口、Google から戻ったときの処理
├── routes/
│   ├── login.tsx                 # /login（FR-033）
│   ├── oauth-google.tsx          # /oauth/google → /login（302）
│   ├── profile.tsx               # /profile の loader と名前の更新の action（R-15。env.DB の1文）
│   ├── profile-edit.tsx          # /profile/edit
│   └── e2e-login.ts              # POST /__e2e/login（e2e のビルドだけ。経路の型は手で書く。R-21）
├── components/
│   ├── site-header.tsx           # ログイン中の表示、ログインのボタン、ログアウトのフォーム（reloadDocument）
│   ├── login-button.tsx          # 押したときの流れ（アプリ内ブラウザ・二重押し・処理中・pageshow で戻す）
│   ├── in-app-browser-notice.tsx # A-002 の案内
│   ├── analytics.tsx             # document.referrer が /__/auth/ ならオリジンだけを送る（R-18）
│   └── flash-message.tsx         # ブラウザ側の知らせも出せるようにする。知らせごとの key（見た目は F1 のまま）
├── i18n/ja.ts・en.ts             # header.mypage・header.logout、profiles.*、login.*、in_app_browser.*、flash.messages の5つ
├── lib/
│   ├── flash-context.ts          # flashContext（root.tsx から移す。名前の更新の action が使う）
│   ├── flash-middleware.server.ts # フラッシュの middleware（root.tsx から移す）
│   ├── set-cookie.server.ts      # 同じ名前の Set-Cookie が無ければ足す（R-04）
│   └── analytics-referrer.ts     # 送る referrer を決める関数（R-18）
└── lib/auth/
    ├── verify-id-token.server.ts # R-06
    ├── firebase-keys.server.ts   # R-07
    ├── firebase-config.server.ts # 3つの設定がそろっているか、ブラウザに渡す値
    ├── login.server.ts           # 紐付けとセッションの作成（R-01。入口の /auth/session と、e2e の経路が使う）
    ├── session.server.ts         # Cookie、読み取り、延長、ログアウト（R-03）
    ├── session-middleware.server.ts # セッションの middleware（R-04）
    ├── session-rules.ts          # 30 日・1 日・1,000 行などの定数と判定
    ├── user-context.ts           # userContext
    ├── require-user.server.ts    # 要ログインの判定と誘導（R-04。F4・F5 も使う）
    ├── return-to.ts              # 戻り先の確かめ（R-10）
    ├── name-rules.ts             # 書記素の数え方、名前の検証と切り詰め（R-15）
    ├── in-app-browser.ts         # R-13
    ├── auth-log.server.ts        # type: "auth" の行（R-19）
    ├── client-flash.tsx          # useClientFlash（R-16）
    ├── login-flow.client.ts      # 始める・戻ったとき（login.pending。R-09）
    ├── firebase-client.ts        # Firebase の SDK（import() で読む。読み込みの書き方は ~/lib/auth/firebase-client の1つ）
    └── firebase-client.e2e.ts    # E2E のビルドだけ（vite の alias。R-21）

workers/
├── handler.ts                    # 2 中継、3 CSRF、4 入口の口。中継ではログを出さない
├── session-routes.ts             # POST /auth/session（R-08）、POST・DELETE /logout（R-14）。ほかの方法は React Router へ
├── auth-proxy.ts                 # R-18
├── csrf.ts                       # R-17
├── request-log.ts                # 400 についてのコメントを 403 に直す（S-02）
├── session-cleanup.ts            # R-20
├── app.ts                        # scheduled に期限切れのセッションの削除を足す
└── env.d.ts                      # FirebaseSecretEnv（secret の FIREBASE_API_KEY だけ。vars は wrangler types の型に任せる）

scripts/
├── check-build-artifacts.ts      # ビルドの出力の検査（contracts/test-login.md。package.json の check:build）
├── test/check-build-artifacts.test.ts
└── deploy.sh                     # 1/4 のビルドの直後に検査

test/                             # workerd の Vitest
├── auth/                         # 確かめ・公開鍵・戻り先・名前・アプリ内ブラウザ・期限の判定（単体）
├── db/                           # login・session・profile-update・session-cleanup（ローカルの D1）
├── csrf.test.ts
├── auth-proxy.test.ts
├── handler.test.ts               # 入口の順序、403、入口の口の方法ごとの応答、Set-Cookie を重ねない、中継でログが出ないこと（足す）
├── request-log.test.ts           # 400 についてのコメントを 403 に直す（S-02）
├── auth-logs.test.ts             # 禁じた値がログに出ないこと
├── e2e-login.test.ts             # APP_ENV の4つの値、POST 以外は 404
├── fixtures/firebase/google-securetoken-certs-2026-11-14.json   # Google の公開の証明書（試作のときに取った。公開の値。秘密鍵は置かず、鍵の組はテストの中で作る）
└── node/
    ├── wrangler-config.test.ts   # Firebase の vars の約束（e2e は合成の値、どこにも AIza の形が無い。足す）
    └── routes-config.test.ts     # e2e のときだけ /__e2e/login

e2e/
├── auth.spec.ts                  # US1・US2・US3（/login と旧 URL）・US5・US6
├── profile.spec.ts               # US4 と、誘導からログインして戻る（US3）
├── helpers/login.ts              # localStorage の e2e.login の指示、合成のユーザー、テストごとの一意の googleSub
├── headers.spec.ts               # 他のオリジンの POST の期待を 400 から 403 に（S-02）
├── errors.spec.ts                # 405 → 404 の要求に Origin を付ける。Origin の無い POST は 403
├── contrast.spec.ts              # F3 の画面を足す（D-019）
└── screenshots.spec.ts           # F3 の画面を足す

vite.config.ts                    # CLOUDFLARE_ENV=e2e のときだけ firebase-client の alias
wrangler.jsonc                    # staging の FIREBASE_PROJECT_ID・FIREBASE_AUTH_DOMAIN（本番は T26 の後）。e2e は3つとも合成の値
.dev.vars.example                 # FIREBASE_* の行（値は空）
package.json                      # firebase 13.4.0
.github/workflows/ci.yml          # check: production のビルドと検査。e2e: --expect-present の検査
docs/architecture.md              # v0.4（R-25）
docs/deviations.md                # C-001（JavaScript が要る。この plan で足した）、D-029・C-013（S-02 の承認の後）
specs/001-foundation/contracts/http.md   # D-029 の行と 403 の行（S-02 の承認の後）
docs/STATUS.md・ROADMAP.md        # F3 の進み具合、Nao の作業（secret、T26）
CLAUDE.md                         # よく使うコマンドに check-build-artifacts を足す
```

**Structure Decision**: 1つのプロジェクトのまま。

- 認証の決まりは `app/lib/auth/` にまとめる（サーバーだけのものは `*.server.ts`、ブラウザだけのものは `*.client.ts`、両方で使う純粋な関数は拡張子のまま）。
- 入口の前段（中継・CSRF・セッションを作る口・ログアウト）と定期の処理は、`workers/` に置く。
- F4・F5 は、`requireUser` と `userContext` を使う。

### CI に足すもの

- `check` のジョブ: `pnpm build` を `CLOUDFLARE_ENV=production pnpm build` に替え、`node scripts/check-build-artifacts.ts` を足す。
- `e2e` のジョブ: `pnpm test:e2e` の前に `pnpm db:reset`（手元の D1 にマイグレーションと合成データ）を、後に `node scripts/check-build-artifacts.ts --expect-present`（Playwright の webServer が作ったビルドを確かめる。ビルドを2回しない）を足す。
- `e2e` のジョブに `prisma generate` は要らない（F3 は要求の中で Prisma を使わない。R-05）。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反は無い。憲法の SHOULD（フレームワークにある機能で足りるものに、自前の層を足さない）と照らして、注記しておくもの:

| 項目 | なぜ要るか | より簡単な案を採らない理由 |
| --- | --- | --- |
| セッション・紐付け・名前の更新で Prisma を使わず `env.DB` を直接使う（R-05） | セッションの読み取りはすべての画面の要求で動くので、CPU を抑える。紐付けとセッションの作成を1つの `batch()` にする（`WHERE NOT EXISTS`・`ON CONFLICT DO NOTHING` と `INSERT … SELECT`）。Prisma の client と wasm を Worker に入れない | Prisma では1つのまとまりにできない（`$transaction` に原子性が無い）。Prisma の client を読み込むと Worker が約 1.4MB（gzip）と wasm 約 3.3MB になり、起動の時間と冷えた状態の CPU が増える（F4 の plan で見積もる） |
| セッションを作る口とログアウトを、React Router の経路でなく入口で扱う（R-08・R-14） | リソースルートにすると、GET が 400 の JSON になり（F1 の 404 のエラーページにならない）、PUT なども受け、root の middleware の `Set-Cookie` がログインとログアウトの Cookie に重なる（レビューの実験） | 画面の部品のある経路にすると、`/auth/session` の JSON の応答が文書の要求で HTML になる。入口の関数なら、方法と Cookie を1か所で決められ、テストも入口の関数だけで済む |
| ブラウザ側の知らせの口（`useClientFlash`。R-16） | 画面を移らない失敗（その場の編集の 422、ブラウザ側のログインの失敗）を、F1 の知らせの場所と見た目で出すため | 画面ごとに知らせを置くと、場所と見た目がそろわない（D-019・D-020）。Cookie では、移らない応答の後に読み直しが無いので出せない |
| テスト用ログインを3重に守る（経路の一覧・`APP_ENV`・ビルドの検査）と、ブラウザ側の差し替え（R-21） | staging と本番のビルドに口が無いことを確かめる（FR-029、憲法 VI）。E2E でボタンからの流れを本物と同じコードで通す | 実行時の `APP_ENV` だけでは、口がビルドに残る（FR-029 に合わない）。ブラウザ側を差し替えないと、ボタン・戻り先・知らせの流れを E2E で通せない |
| `/__/auth/*` の中継（R-18） | リダイレクト方式で、ブラウザの第三者の保存領域の制限に当たらないため（S-01） | 中継しないと、Safari などでリダイレクト方式が失敗する（Firebase の文書）。T12 はこの形で成功した |
