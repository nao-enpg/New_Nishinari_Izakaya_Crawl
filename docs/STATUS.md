# 進捗（2026-12-04 時点）

詳細な工程は [plan.md](plan.md)（v0.5）。このファイルは、作業を再開するときの入口。

## 今どこにいるか

| 工程 | 状態 |
| --- | --- |
| P0 環境準備 | 雛形・CI・デプロイの仕組みはできた。**Cloudflare の準備と staging への初回デプロイが残り** |
| P1 調査 | 台帳・差分台帳・技術検証の一部・費用の試算・旧 DB の調査は済み。**アカウントや実機が要る検証が残り** |
| P2 データ移行の準備 | 実データでの書き出しと移行データの作成は済んだ（Nao の Windows PC、件数は旧 DB の調査と一致）。**テイクアウトとの突き合わせ（CSV が作れなかった）と、place_id の付与（Places API）が残り** |
| P3〜P8 | 未着手 |

Actions の履歴（2026-12-04）: 旧 DB の調査は実行済み。デプロイは、まだ一度も実行していない。CI（検査）は、PR #1 のブランチの `b7577e4`（Node 26.14.0・pnpm 12.26.0・`ubuntu-26.04`）で成功し、そのまま main にマージした（`00986ba`）。

## 終わったこと

- **計画**: 工程計画 v0.5、独立レビュー2回（[review/](review/)）とその反映。
- **P0（一部）**
  - React Router v8 の雛形、版の固定、spec-kit、CLAUDE.md。
  - 道具を最新の安定版に更新（2026-12-04、PR #1）: Node 26.14.0 / pnpm 12.26.0 / TypeScript 6.0 / spec-kit 1.4.7 ほか。CI の Node も 26.14.0 に固定した。
  - 依存の依存にある既知の脆弱性 4件（cross-spawn・ws・effect。開発の道具の中だけ）を直した。ws と effect は `pnpm-workspace.yaml` の `overrides` による一時的な置き換え。`pnpm audit` は 0件
  - リポジトリは nao-enpg/New_Nishinari_Izakaya_Crawl（public）。
  - CI（`.github/workflows/ci.yml`）: 型チェック・禁止パターン・テスト・ビルド、旧 DB 用の SQL。**自動では動かない**（2026-12-04 から。Actions の画面から手動で実行する。デプロイの前には自動で呼ばれる）。
  - デプロイ: **staging も本番も Actions の画面から手動**（`deploy-staging.yml` / `deploy-production.yml`）。手順は `scripts/deploy.sh`（ビルド → D1 マイグレーション → デプロイ）。本番は main からだけ。
- **P1（一部）**
  - 現行仕様台帳（[legacy/](legacy/README.md)）と差分台帳（[deviations.md](deviations.md)、v0.3）
  - 技術検証 h の画面試作（ブランチ `poc/ui`）。配色は「藍」、ライト／ダークは OS の設定に合わせると決まった
  - ローカルの技術検証 a・b・c・f・g と、d のサーバー側（ID トークンの検証、公開鍵の取得、旧ユーザーとの紐付け、セッション、CSRF 対策、`/__/auth` の中継）。[poc/2026-11-14-local-poc.md](poc/2026-11-14-local-poc.md)。試作はブランチ `poc/local`
  - 旧 DB の調査（2026-12-04 実行。結果は [legacy/db-survey.md](legacy/db-survey.md)）: データは約 900 行で、重複・孤立・NULL の並び順は無い。ユーザー 18 人は全員 Google と紐付けられる（パスワードのユーザーは 0 人）。全角英字の検索（Q-009）は現行と差が無い。店 185 件すべての URL に CID がある。SQL と手順は [../scripts/legacy-db/README.md](../scripts/legacy-db/README.md)
  - 費用の試算 v0.2（[poc/2026-11-14-cost-estimate.md](poc/2026-11-14-cost-estimate.md)）: 月 500 PV 程度の見込みで、月額はほぼ Workers の $5
- **P2（一部）**: 移行の下準備の道具（[../scripts/migrate/README.md](../scripts/migrate/README.md)）
  - 旧 DB からの書き出し（`scripts/legacy-db/export.ts`。読み取り専用、必要な列だけ）
  - テイクアウトの保存済みリストとの突き合わせ（CID、なければ店名）。Nao が確認する表を作る
  - 移行データの作成（番号の引き継ぎ、並び順の振り直し、重複の除去、Google アカウントの ID の付与）
  - 合成データでのテスト。CI に旧 DB 用の SQL の検査（PostgreSQL 16 のコンテナ）を足した
  - PC で動かす道具を Node だけで動くようにした（psql・bash・python3 を使わない。Windows の PowerShell で動く）
  - **実データでの書き出しと移行データの作成**（2026-12-04、Nao の Windows PC）: 店 185・タグ 30・店とタグ 599・ユーザー 18（全員 Google の ID あり）・旅程表 6・旅程表の店 29・お気に入り 26。移さなかった行は無し。直したのは空の紹介文を NULL にした 96 件だけ。名前が空の旅程表が 2 件（D-015）。新しい番号は 店 211・ユーザー 19・タグ 31・旅程表 8・旅程表の店 35・お気に入り 29 から。どれも旧 DB の調査と一致した。出力（メールアドレスを含む）は Nao の PC の `.migration/` にだけある

## 決まったこと

| 日付 | 内容 | 記録 |
| --- | --- | --- |
| 2026-11-14 | 写真は Places UI Kit の Place Details Compact 要素を、そのままカードに入れる（店名は Google の表記、評価・営業中なども出る） | 費用の試算 v0.2、差分台帳 C-003 |
| 2026-11-14 | 写真の日次上限（Google のクォータ）は設けない | 費用の試算 v0.2 |
| 2026-11-14 | アクセスは月 500 PV 程度、ほぼ日本から（Nao の見込み） | 費用の試算 v0.2 |
| 2026-11-14 | nishinari-izakaya.net の DNS は、旧サイトのときから Cloudflare で管理している | plan.md 第4章 |
| 2026-11-16 | 日本以外からのアクセスを止める。WAF のカスタムルール `(ip.src.country ne "JP")` で Block を設定済み。**確認済みのボット（検索エンジン、SNS のプレビュー）の例外は当面付けない**ので、検索への掲載と X などのカード表示も止まる。公開（P7）の前に見直す | 差分台帳 C-017 |
| 2026-11-16 | staging は当面 workers.dev（Cloudflare Access で閉じる）。P6 で `staging.nishinari-izakaya.net` を付ける | plan.md P6 |
| 2026-11-16 | Worker はダッシュボードで作らず、初回の「Deploy staging」で作る。Cloudflare の「Connect GitHub」は使わない | ― |
| 2026-11-16 | デプロイは staging も本番も手動 | CLAUDE.md「デプロイ」 |
| 2026-12-04 | 見た目の配色は「藍」。ライト／ダークは OS の設定に合わせる（現行と同じ） | 差分台帳 C-008、技術検証 h |
| 2026-12-04 | 旧 DB からの書き出しと突き合わせは Nao の PC で行う（個人データを手元から出さない） | plan.md 第4章、scripts/migrate/README.md |
| 2026-12-04 | spec-kit の作業（憲法・ROADMAP・機能ごとのサイクル）は、Nao が指示するまで始めない | ― |
| 2026-12-04 | CI は自動で動かさない。必要なときに Actions の画面から手動で実行する（デプロイの前には自動で呼ばれる） | `ci.yml`、CLAUDE.md「デプロイ」 |
| 2026-12-04 | 道具を最新の安定版に上げる（Node 26 / pnpm 12 / TypeScript 6.0 / spec-kit 1.4.7）。TypeScript 7 は typescript-eslint が対応するまで見送る | CLAUDE.md「技術スタック」、plan.md「固定する主な版」 |
| 2026-12-04 | 開発はクラウドのセッションで続ける（PC への引っ越しはしない）。Nao の PC は Windows 10（x64）で、PC で動かす移行の道具は Node だけで動かす（psql・bash・python3 を使わない） | scripts/migrate/README.md |

## 終わっていないこと

### Nao さんの作業

**すぐできるもの**
- **P1 のレビュー**: [review/p1-review.md](review/p1-review.md) に、判断が要るところだけをおすすめ付きで集めた。「全部おすすめどおり」か、違うものだけを返事する。これで P1 が完了する。
- **保存済みリストの突き合わせ**: 下の 7。テイクアウトで CSV が作れなかった（2026-12-04）。何が起きたかを Claude に伝える。
- **PC を main の最新にする**: `git pull` のあと `pnpm install`（pnpm は 10.28 のままでも 12.26.0 に自動で切り替わる）。
- **GitHub のブランチの削除**: 下の 9。
- Maps Demo Key は今は作らない。Demo Key では利用者が投稿した写真とレビューが取れないので、カードの見た目の確認に使えない（Google の「Get a Maps Demo Key」のページ）。

**Cloudflare などの準備（後回し。1〜4 で P0 が終わる）**


1. **Cloudflare**
   - Workers の有料プランに入る。
   - D1 を2つ作る（`nishinari-staging` と `nishinari-production`、場所は Asia-Pacific）。
   - **Account API Token**（Manage Account → Account API Tokens。My Profile ではない）を作る。ひな形「Edit Cloudflare Workers」に「Account → D1 → Edit」を足し、対象をこのアカウントと nishinari-izakaya.net に絞る。IP の制限は付けない。
   - アカウント ID を控える。workers.dev のサブドメインがあるか確かめる。
2. **D1 の `database_id` を2つ Claude に伝える**（秘密情報ではない）。Claude が `wrangler.jsonc` の `TBD-staging` / `TBD-production` を置き換える。
3. **GitHub**: environment `staging` と `production` を作り、それぞれに secret `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を登録する。`production` の Deployment branches は main だけにする（required reviewers は任意）。
4. **Actions で「Deploy staging」を実行する**（Claude が結果を確認する）。そのあと staging の workers.dev を Cloudflare Access で自分だけに絞る。
5. ~~旧 DB の調査~~ **済み（2026-12-04）**。environment `legacy-db` の secret `LEGACY_DATABASE_URL` は、P2 の移行が終わるまで残す。
6. **Firebase**（Spark、Google ログイン、承認済みドメインに staging のホスト名）と **Google Cloud**（Places API (New)、Maps JS、Places UI Kit。ブラウザ用キーは HTTP リファラーと API で制限する。予算アラートは任意）。
7. 旧 DB の書き出しと移行データの作成は**済み（2026-12-04、Nao の Windows PC）**。残りは保存済みリストとの突き合わせ: Google テイクアウトで保存済みリストの CSV を作り、`pnpm migrate:local "<リストの CSV>"` を実行して、画面の内容と `.migration/izakaya-match.csv` を Claude に渡す。テイクアウトで CSV が作れなかったので、原因を確かめるところから。PC の準備は済んでいる（Node 26.14・pnpm 10.28.0。pnpm は `packageManager` を読んで 12.26.0 に自動で切り替わる。リポジトリは `~\New_Nishinari_Izakaya_Crawl`）。旧 DB の書き出しを DBeaver で行わない（形が違い、パスワードの列なども入る）
8. （任意）GA4 の数字。月 500 PV の見込みの確認用。
9. GitHub に残っているブランチ `p1/remaining`・`docs/legacy-db-survey`・`p2/prep`・`chore/toolchain-upgrade`・`claude/busy-turing-qetrqu` を消す（どれも main に取り込み済み。Claude の作業環境からは削除が拒否される）。

### Claude の作業

**P0・P1 の残り**

| 項目 | 待っているもの | 内容 |
| --- | --- | --- |
| P0: `wrangler.jsonc` に D1 の ID を書く、初回デプロイの確認 | 上の 2・4 | staging に Hello World が出れば P0 完了 |
| 技術検証 d の実機確認 | 4・6 | `/poc/auth`（`poc/local`）で、iPhone の Safari と Android の Chrome で、リダイレクト方式とポップアップ方式を比べる |
| 技術検証 e（Places API） | 6 | Text Search と、テイクアウトの URL の CID での照合。UI Kit の部品を藍の配色に合わせた本物の見た目も確かめる（Maps Demo Key でもよい） |
| staging での CPU 時間 | 4 | SSR＋Prisma の CPU 時間を測る |
| 技術検証 f（ドラッグ＆ドロップ） | 4 | 実機のタッチ操作でライブラリを選ぶ |

P1 は、Nao が台帳・差分台帳・技術検証・費用の試算をレビューして完了（[review/p1-review.md](review/p1-review.md) への返事）。

**依存の更新（日付待ち）**

- **2026-12-06 3:01（日本時間）以降**: @cloudflare/vite-plugin 1.72.1・wrangler 4.171.0・@cloudflare/vitest-plugin 1.10.3 が公開から1日を過ぎる（pnpm の `minimumReleaseAge`）。上げて、`pnpm-workspace.yaml` の ws の `overrides` を消し、`pnpm audit` が 0件のままか確かめる。
- effect の `overrides` は、Prisma（`@prisma/config`）が effect を 3.22.1 以降に上げたら消す。

**P2 以降**

- P2: 残りは、テイクアウトとの突き合わせ（CSV 待ち。旧サイトの停止後に増えた店・外した店を拾うため）、place_id の付与（技術検証 e の後。旧 DB の店は全件 URL に CID があるので、テイクアウトが無くても進められる見込み）、D1 への取り込み（F2 でスキーマが決まってから）
- P3: constitution（`.specify/memory/constitution.md` はまだひな形）、ROADMAP、F1 の plan。**spec-kit の作業（P3・P4）は、Nao が指示するまで始めない**（2026-12-04）
- P4: F1〜F6 を spec-kit のサイクルで1つずつ
- P5〜P8: 統合検証、staging での受け入れと公開リハーサル、本番公開（現行サイトは停止中なので新規公開）、運用

### まだ決まっていないこと（plan.md 第4章）

- ログインをリダイレクト方式とポップアップ方式のどちらにするか（d の実機確認の後）
- 多言語化とドラッグ＆ドロップのライブラリ
- 保存済みリストから外れた店のページの扱い（P2）
- メールアドレスをいつまで持つか、セッションの期間（F3）
- 公開前に、確認済みのボットの例外を WAF に付けるか（P7 の前）

## 再開のしかた

- **ブランチ**: `main`（本線）、`poc/local`（技術検証 a〜g・d の試作）、`poc/ui`（技術検証 h の画面試作）。試作のブランチは本線には入れない。`p1/remaining` は main に取り込み済みで、消してよい。
- **クラウドセッション**は environment「new_nishinari_izakaya_crawl」で始める（Google と Cloudflare の公式ドキュメント、Qiita、Zenn、shadcn のレジストリに届く）。CLAUDE.md の「この作業環境での注意」も読む。
- **この作業環境での注意**（CLAUDE.md に無いもの）
  - リポジトリは浅く clone され、main だけを追跡する。ほかのブランチを push・pull するときは、fetch の対象に足す。
  - GitHub のブランチの削除は、作業環境の通信の制限で拒否される（403）。GitHub の画面で消す。
  - GitHub の environment と secret は、`gh` から読めない（拒否される）。登録の確認は Nao が画面で行う。
  - 公式ドキュメントを読むときは、WebFetch ではなく curl を使う（WebFetch は許可したホストに届かないことがある）。
  - PostgreSQL 16 が入っている（旧 DB 用の SQL のテストに使える。起動のしかたは [../scripts/legacy-db/README.md](../scripts/legacy-db/README.md) の最後）。
  - Node は `--use-openssl-ca` 付きで動き、OS の証明書を信頼する。TLS の証明書の確認を試すときは `NODE_OPTIONS=` を付けて外す（Nao の PC の Node と同じ条件になる）。
  - Remote Control で Nao の PC のフォルダは使えない（2026-12-04 時点で、使えるフォルダは 0 件）。PC での作業は、Nao が実行して画面を貼る形で進める。
- 手元では `nishinari-next.bundle`（Nao さんに送付済み）からも復元できるが、2026-11-14 以降の作業は GitHub にだけある。
