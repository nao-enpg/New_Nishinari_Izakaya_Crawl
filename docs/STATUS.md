# 進捗（2026-12-04 時点）

詳細な工程は [plan.md](plan.md)（v0.5）。このファイルは、作業を再開するときの入口。

## 今どこにいるか

| 工程 | 状態 |
| --- | --- |
| P0 環境準備 | 雛形・CI・デプロイの仕組みはできた。**Cloudflare の準備と staging への初回デプロイが残り** |
| P1 調査 | 台帳・差分台帳・技術検証の一部・費用の試算・旧 DB の調査は済み。**アカウントや実機が要る検証が残り** |
| P2〜P8 | 未着手 |

Actions の履歴（2026-12-04）: 旧 DB の調査は実行済み。デプロイは、まだ一度も実行していない。main の CI（検査）は成功している。

## 終わったこと

- **計画**: 工程計画 v0.5、独立レビュー2回（[review/](review/)）とその反映。
- **P0（一部）**
  - React Router v8 の雛形、版の固定、spec-kit 1.4.0、CLAUDE.md。
  - リポジトリは nao-enpg/New_Nishinari_Izakaya_Crawl（public）。
  - CI（`.github/workflows/ci.yml`）: 型チェック・禁止パターン・テスト・ビルド。PR と main への push で自動。
  - デプロイ: **staging も本番も Actions の画面から手動**（`deploy-staging.yml` / `deploy-production.yml`）。手順は `scripts/deploy.sh`（ビルド → D1 マイグレーション → デプロイ）。本番は main からだけ。
- **P1（一部）**
  - 現行仕様台帳（[legacy/](legacy/README.md)）と差分台帳（[deviations.md](deviations.md)、v0.3）
  - 技術検証 h の画面試作（ブランチ `poc/ui`。配色は Nao の選択待ち）
  - ローカルの技術検証 a・b・c・f・g と、d のサーバー側（ID トークンの検証、公開鍵の取得、旧ユーザーとの紐付け、セッション、CSRF 対策、`/__/auth` の中継）。[poc/2026-11-14-local-poc.md](poc/2026-11-14-local-poc.md)。試作はブランチ `poc/local`
  - 旧 DB の調査（2026-12-04 実行。結果は [legacy/db-survey.md](legacy/db-survey.md)）: データは約 900 行で、重複・孤立・NULL の並び順は無い。ユーザー 18 人は全員 Google と紐付けられる（パスワードのユーザーは 0 人）。全角英字の検索（Q-009）は現行と差が無い。店 185 件すべての URL に CID がある。SQL と手順は [../scripts/legacy-db/README.md](../scripts/legacy-db/README.md)
  - 費用の試算 v0.2（[poc/2026-11-14-cost-estimate.md](poc/2026-11-14-cost-estimate.md)）: 月 500 PV 程度の見込みで、月額はほぼ Workers の $5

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

## 終わっていないこと

### Nao さんの作業（上から順に。1〜4 で P0 が終わる）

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
7. Google テイクアウトで保存済みリストを書き出す（P2 の店の突き合わせ用）。
8. （任意）GA4 の数字。月 500 PV の見込みの確認用。
9. GitHub に残っているブランチ `p1/remaining` を消す（中身は main と同じ。Claude の作業環境からは削除が拒否される）。

### Claude の作業

**P0・P1 の残り**

| 項目 | 待っているもの | 内容 |
| --- | --- | --- |
| P0: `wrangler.jsonc` に D1 の ID を書く、初回デプロイの確認 | 上の 2・4 | staging に Hello World が出れば P0 完了 |
| 技術検証 d の実機確認 | 4・6 | `/poc/auth`（`poc/local`）で、iPhone の Safari と Android の Chrome で、リダイレクト方式とポップアップ方式を比べる |
| 技術検証 e（Places API） | 6 | Text Search と、テイクアウトの URL の CID での照合 |
| staging での CPU 時間 | 4 | SSR＋Prisma の CPU 時間を測る |
| 技術検証 f（ドラッグ＆ドロップ） | 4 | 実機のタッチ操作でライブラリを選ぶ |
| 技術検証 h（shadcn/ui の画面試作） | Nao の選択 | **試作済み（2026-12-04、ブランチ `poc/ui`）**。配色3案×ライト／ダークから選んでもらう（[poc/2026-11-14-local-poc.md](poc/2026-11-14-local-poc.md) の「h. 画面試作」）。UI Kit の部品の本物の見た目は、Maps Demo Key があれば確かめられる |

P1 は、Nao が台帳・差分台帳・技術検証・費用の試算をレビューして完了。

**P2 以降**

- P2: データ移行（旧 DB と保存済みリストの突き合わせ、place_id の付与、upsert での取り込み）。テイクアウトの CSV を読む部分は、データが無くても先に作れる
- P3: constitution（`.specify/memory/constitution.md` はまだひな形）、ROADMAP、F1 の plan
- P4: F1〜F6 を spec-kit のサイクルで1つずつ
- P5〜P8: 統合検証、staging での受け入れと公開リハーサル、本番公開（現行サイトは停止中なので新規公開）、運用

### まだ決まっていないこと（plan.md 第4章）

- ログインをリダイレクト方式とポップアップ方式のどちらにするか（d の実機確認の後）
- 多言語化とドラッグ＆ドロップのライブラリ
- 見た目の方向性（h の後）
- 保存済みリストから外れた店のページの扱い（P2）
- 旧 DB から移行データを取り出す場所（P2）。メールアドレスを含むので、Nao の PC か、ログと成果物に行の値を残さず D1 へ直接入れる Actions か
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
- 手元では `nishinari-next.bundle`（Nao さんに送付済み）からも復元できるが、2026-11-14 以降の作業は GitHub にだけある。
